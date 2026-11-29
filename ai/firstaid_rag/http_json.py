"""Bound JSON downloads without logging or retaining provider/user payloads."""
import json
import time


def read_json(client, method, url, *, max_bytes, deadline=None, **kwargs):
    with client.stream(method, url, **kwargs) as response:
        response.raise_for_status()
        chunks, size = [], 0
        for chunk in response.iter_bytes():
            if deadline is not None and time.monotonic() > deadline:
                raise ValueError('Request budget exceeded')
            size += len(chunk)
            if size > max_bytes:
                raise ValueError('JSON response exceeds limit')
            chunks.append(chunk)
        return json.loads(b''.join(chunks))


async def async_json_response(response, *, max_bytes):
    chunks, size = [], 0
    async for chunk in response.aiter_bytes():
        size += len(chunk)
        if size > max_bytes:
            raise ValueError('JSON response exceeds limit')
        chunks.append(chunk)
    return json.loads(b''.join(chunks))
