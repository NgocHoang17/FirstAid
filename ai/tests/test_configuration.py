import importlib.util
import json
from pathlib import Path

import httpx
import pytest

spec = importlib.util.spec_from_file_location('ai_configure', Path(__file__).resolve().parents[1] / 'tools/configure.py')
configure = importlib.util.module_from_spec(spec)
spec.loader.exec_module(configure)


def test_configuration_keeps_key_outside_json_and_validates_model(tmp_path, monkeypatch):
    monkeypatch.setattr(configure, 'ROOT', tmp_path)
    monkeypatch.setattr(configure.getpass, 'getpass', lambda _: 'test-secret-key')
    settings = configure.configure('grounded', 'test-model', set_key=True)
    config = tmp_path / '.local/generation.json'
    assert json.loads(config.read_text()) == settings
    assert 'test-secret-key' not in config.read_text()
    assert (tmp_path / '.local/gemini-key.txt').read_text() == 'test-secret-key'
    before = config.read_text()
    with pytest.raises(ValueError):
        configure.configure('grounded', '../bad-model')
    assert config.read_text() == before


def test_provider_metadata_check_is_not_mistaken_for_verified_generation():
    calls = []
    def respond(request):
        calls.append(request)
        assert request.method == 'GET' and request.headers['x-goog-api-key'] == 'test-only-key'
        assert 'test-only-key' not in str(request.url)
        return httpx.Response(200, json={'name': 'models/test-model', 'supportedGenerationMethods': ['generateContent']})
    result = configure.provider_check('test-model', 'test-only-key', transport=httpx.MockTransport(respond))
    assert result == {'model_access': 'ready', 'model': 'test-model', 'generation_tested': False}
    assert len(calls) == 1


def test_cloud_smoke_rejects_extractive_fallback(library, artifact):
    cloud_spec = importlib.util.spec_from_file_location('ai_cloud_smoke', Path(__file__).resolve().parents[1] / 'tools/cloud_smoke.py')
    cloud = importlib.util.module_from_spec(cloud_spec)
    cloud_spec.loader.exec_module(cloud)
    from firstaid_rag.models import Query
    from firstaid_rag.engine import Engine
    engine = Engine(artifact)
    def respond(request):
        if request.method == 'GET':
            return httpx.Response(200, json={'data': library})
        body = json.loads(request.content)
        reply = engine.query(Query(request_id=body['client_request_id'], message=body['message'], age_group=body['age_group'], context_mode='learning'))
        return httpx.Response(200, json={'data': reply.model_dump(mode='json')})
    with httpx.Client(base_url='https://example.test/api/v1', transport=httpx.MockTransport(respond)) as client:
        report = cloud.evaluate(client)
    assert report['passed'] is False
    assert [r['passed'] for r in report['results']] == [False, False, False, True]
