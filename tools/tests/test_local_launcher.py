import json
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import run_local


def test_existing_content_starts_without_reusing_the_initial_admin_password(monkeypatch, tmp_path):
    calls = []
    def handle(request):
        path = request.url.path
        calls.append(path)
        if path.endswith('/offline-snapshot'):
            if request.headers.get('If-None-Match'):
                return httpx.Response(304)
            return httpx.Response(200, json={'data': {'articles': [], 'categories': [], 'sources': []}}, headers={'etag': '"fixture"'})
        if path.endswith('/auth/csrf'):
            return httpx.Response(200, json={'data': {'header_name': 'X-CSRF-TOKEN', 'token': 'fixture'}})
        if request.method == 'POST':
            return httpx.Response(403)
        if path.endswith('/auth/me'):
            return httpx.Response(401)
        return httpx.Response(200, json={'data': {'items': []}})
    client = httpx.Client
    monkeypatch.setattr(run_local.httpx, 'Client', lambda **kwargs: client(**kwargs, transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(run_local, 'LOCAL', tmp_path)
    run_local.verify({'admin_username': 'changed-user', 'admin_password': 'obsolete-seed-password'}, {}, compare_seed=False)
    report = json.loads((tmp_path / 'verification.json').read_text(encoding='utf-8'))
    assert report['snapshot_304'] and report['csrf_write_protection']
    assert report['admin_login_logout'] is None
    assert not any(path.endswith(('/auth/login', '/auth/logout', '/auth/password')) for path in calls)
