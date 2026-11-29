"""Refresh the in-memory search index from the public educational snapshot."""
import asyncio
import logging
from datetime import datetime, timezone

import httpx

from .corpus import compile_corpus, write_artifact, MAX_INPUT_BYTES
from .engine import Engine
from .http_json import async_json_response

log = logging.getLogger(__name__)


async def refresh(client, url, etag, app, path, review_days):
    async with client.stream('GET', url, headers={'If-None-Match':etag} if etag else {}) as response:
        if response.status_code == 304:
            return etag
        response.raise_for_status()
        payload = await async_json_response(response, max_bytes=MAX_INPUT_BYTES)
        next_etag = response.headers.get('etag')
    artifact = await asyncio.to_thread(compile_corpus, payload)
    current = app.state.engine
    if current.version != artifact['corpus_version']:
        replacement = await asyncio.to_thread(Engine, artifact, review_days, current.generator)
        await asyncio.to_thread(write_artifact, artifact, path)
        app.state.engine = replacement
    return next_etag


async def watch(url, app, path, review_days, interval=30):
    etag = None
    async with httpx.AsyncClient(timeout=8,trust_env=False,follow_redirects=False) as client:
        while True:
            try:
                etag = await refresh(client,url,etag,app,path,review_days)
                app.state.snapshot_sync.update(status='ready', last_success_at=datetime.now(timezone.utc).isoformat())
            except (httpx.HTTPError, OSError, ValueError, TypeError, KeyError):
                app.state.snapshot_sync['status'] = 'unavailable'
                log.warning('Public snapshot refresh failed')
            await asyncio.sleep(interval)
