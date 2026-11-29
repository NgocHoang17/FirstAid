import asyncio
import json
from functools import partial
from types import SimpleNamespace
from uuid import uuid4, UUID

import httpx
import pytest
from fastapi.testclient import TestClient

from firstaid_rag.app import create_app
from firstaid_rag.corpus import write_artifact
from firstaid_rag.engine import Engine
from firstaid_rag.generation import GeminiGenerator
from firstaid_rag.image_query import classify
from firstaid_rag.snapshot_sync import refresh, watch
from test_api import TOKEN, HEADERS, body
from test_gemini import provider, ask


def test_internal_limits_authentication_and_correlated_headers(tmp_path, artifact):
    path = tmp_path / 'corpus.json'
    write_artifact(artifact, path)
    with TestClient(create_app(token=TOKEN, index_path=path)) as client:
        assert client.get('/health/live').json() == {'status': 'alive'}
        request_id = str(uuid4())
        response = client.post('/internal/v1/query', headers={**HEADERS, 'X-Trace-Id': request_id}, json=body())
        assert response.status_code == 200
        assert response.headers['X-Trace-Id'] == request_id
        assert response.headers['Cache-Control'] == 'no-store'
        assert client.post('/internal/v1/query', headers=HEADERS, content='{}').status_code == 415
        large = b'{"message":"private message"' + b' ' * 70000 + b'}'
        denied = client.post('/internal/v1/query', content=large, headers={'Content-Type': 'application/json'})
        assert denied.status_code == 401
        response = client.post('/internal/v1/query', content=large, headers={**HEADERS, 'Content-Type': 'application/json', 'X-Trace-Id': 'bad'})
        assert response.status_code == 413 and 'private message' not in response.text
        UUID(response.headers['X-Trace-Id'])
        assert client.get('/health', headers=HEADERS).json()['snapshot_sync']['status'] == 'disabled'


def test_untrusted_provider_types_and_large_response_use_source_fallback(artifact):
    generator, calls = provider(change=lambda draft: draft.update(supported='true'))
    response = ask(artifact, generator)
    assert response.status == 'answered' and response.generation_mode == 'extractive'
    assert len(calls) == 1
    generator = GeminiGenerator('test-model', 'test-only-secret', transport=httpx.MockTransport(
        lambda request: httpx.Response(200, content=b' ' * (300 * 1024))))
    response = ask(artifact, generator)
    assert response.status == 'answered' and response.generation_mode == 'extractive'
    assert 'test-only-secret' not in response.model_dump_json()


def test_large_evidence_is_not_partially_sent_to_provider(artifact):
    generator, calls = provider()
    document = {**artifact['documents'][0], 'paragraphs': ['large' * 10000]}
    assert generator.generate(None, document, [], []) is None
    assert calls == []


def test_image_provider_honors_shared_slot():
    generator = GeminiGenerator('test-model', 'test-only-secret')
    generator.slot.acquire()
    async def busy():
        with pytest.raises(ValueError, match='busy'):
            await classify(generator, b'image', {'FA11': 'Lesson'})
    asyncio.run(busy())
    generator.slot.release()


def test_image_rest_contract_is_structured_and_credential_is_only_a_header(monkeypatch):
    generator = GeminiGenerator('test-model', 'test-only-secret')
    calls = []
    def respond(request):
        calls.append(request)
        assert request.headers['x-goog-api-key'] == 'test-only-secret'
        assert 'test-only-secret' not in str(request.url) and b'test-only-secret' not in request.content
        payload = json.loads(request.content)
        assert payload['generationConfig']['responseJsonSchema']['enum'] == ['FA11', 'OTHER', 'UNCLEAR']
        assert payload['contents'][0]['parts'][0]['inlineData']['mimeType'] == 'image/jpeg'
        return httpx.Response(200, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': '"FA11"'}]}}]})
    original = httpx.AsyncClient
    monkeypatch.setattr('firstaid_rag.image_query.httpx.AsyncClient', partial(original, transport=httpx.MockTransport(respond)))
    assert asyncio.run(classify(generator, b'image', {'FA11': 'Lesson'})) == 'FA11'
    assert len(calls) == 1


def test_image_slot_releases_on_provider_failure(monkeypatch):
    generator = GeminiGenerator('test-model', 'test-only-secret')
    original = httpx.AsyncClient
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json={'promptFeedback': {'blockReason': 'SAFETY'}}))
    monkeypatch.setattr('firstaid_rag.image_query.httpx.AsyncClient', partial(original, transport=transport))
    async def blocked():
        with pytest.raises(ValueError):
            await classify(generator, b'image', {'FA11': 'Lesson'})
    asyncio.run(blocked())
    assert generator.slot.acquire(blocking=False)
    generator.slot.release()


def test_snapshot_size_limit_does_not_replace_good_engine(tmp_path, artifact):
    app = SimpleNamespace(state=SimpleNamespace(engine=Engine(artifact)))
    async def run():
        # Producing chunks stops when the bounded downloader rejects the body.
        produced = []
        class Large(httpx.AsyncByteStream):
            async def __aiter__(self):
                for _ in range(30):
                    produced.append(1)
                    yield b' ' * (1024 * 1024)
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=Large()))) as client:
            previous = app.state.engine
            with pytest.raises(ValueError, match='exceeds limit'):
                await refresh(client, 'https://example.test/snapshot', None, app, tmp_path / 'index.json', 180)
            assert app.state.engine is previous
            assert len(produced) < 30
    asyncio.run(run())


def test_snapshot_watcher_recovers_after_backend_failure(tmp_path, artifact, library, monkeypatch):
    app = SimpleNamespace(state=SimpleNamespace(engine=Engine(artifact), snapshot_sync={'status': 'pending', 'last_success_at': None}))
    requests = []
    def respond(request):
        requests.append(request)
        if len(requests) == 1:
            return httpx.Response(503)
        if request.headers.get('If-None-Match') == '"ready"':
            return httpx.Response(304)
        return httpx.Response(200, json=library, headers={'ETag': '"ready"'})
    original = httpx.AsyncClient
    monkeypatch.setattr('firstaid_rag.snapshot_sync.httpx.AsyncClient', partial(original, transport=httpx.MockTransport(respond)))
    async def run():
        task = asyncio.create_task(watch('https://example.test/snapshot', app, tmp_path / 'index.json', 180, .01))
        try:
            for _ in range(100):
                if len(requests) >= 3:
                    break
                await asyncio.sleep(.01)
            assert len(requests) >= 3
            assert app.state.snapshot_sync['status'] == 'ready'
            assert app.state.snapshot_sync['last_success_at']
            assert requests[2].headers['If-None-Match'] == '"ready"'
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    asyncio.run(run())
