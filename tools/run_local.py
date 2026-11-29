"""Start the local PostgreSQL, Node.js, RAG and Admin stack with reviewed data."""
import argparse
import hashlib
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql

from build_app_data import ROOT, build, OUTPUT

LOCAL = ROOT / '.local'
STATE_FILE = LOCAL / 'services.json'
CONFIG_FILE = LOCAL / 'credentials.json'
PG_VERSION = '16.16-1'
PG_ROOT = ROOT / '.local-tools/postgresql-16.16'
PG_DATA = LOCAL / 'postgres-data'
API = 'http://127.0.0.1:8080/api/v1'
CREATE_FLAGS = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


def run(command, *, cwd=ROOT, env=None, log=None):
    if log:
        with log.open('ab') as stream:
            subprocess.run(command, cwd=cwd, env=env, stdout=stream, stderr=stream,
                           check=True, creationflags=CREATE_FLAGS)
    else:
        subprocess.run(command, cwd=cwd, env=env, check=True, creationflags=CREATE_FLAGS)


def start(command, name, *, cwd=ROOT, env=None, state):
    with (LOCAL / f'{name}.log').open('ab') as stream:
        process = subprocess.Popen(command, cwd=cwd, env=env, stdout=stream, stderr=stream,
                                   creationflags=CREATE_FLAGS)
    state[name] = process.pid
    save(STATE_FILE, state)
    return process


def listening(port):
    with socket.socket() as sock:
        return sock.connect_ex(('127.0.0.1', port)) == 0


def wait_http(url, *, headers=None, process=None):
    deadline = time.monotonic() + 90
    with httpx.Client(trust_env=False, timeout=3) as client:
        while time.monotonic() < deadline:
            if process is not None and process.poll() is not None:
                raise RuntimeError(f'Service exited during startup. Check logs in {LOCAL}')
            try:
                response = client.get(url, headers=headers)
                if response.status_code == 200:
                    return response
            except httpx.TransportError:
                pass
            time.sleep(.5)
    raise RuntimeError(f'Service did not become ready at {url}. Check logs in {LOCAL}')


def postgres_tools(config):
    configured = os.environ.get('FIRSTAID_PG_BIN') or config.get('postgres_bin')
    if configured:
        binary = Path(configured).resolve()
        if not all((binary / name).exists() for name in ['pg_ctl.exe', 'initdb.exe']):
            raise RuntimeError('Set FIRSTAID_PG_BIN to the PostgreSQL bin directory used by this local database.')
        return binary
    binary = PG_ROOT / 'pgsql/bin'
    if (binary / 'pg_ctl.exe').exists():
        return binary
    PG_ROOT.mkdir(parents=True, exist_ok=True)
    archive = PG_ROOT / 'postgresql.zip'
    url = f'https://get.enterprisedb.com/postgresql/postgresql-{PG_VERSION}-windows-x64-binaries.zip'
    print('Downloading PostgreSQL portable from EDB...', flush=True)
    run(['curl.exe', '--fail', '-L', '--connect-timeout', '20', '--max-time', '240',
         '--retry', '2', '--output', str(archive), url])
    with zipfile.ZipFile(archive) as package:
        for entry in package.infolist():
            if entry.filename.startswith(('pgsql/bin/', 'pgsql/lib/', 'pgsql/share/')):
                if not (PG_ROOT / entry.filename).resolve().is_relative_to(PG_ROOT.resolve()):
                    raise ValueError('Invalid archive path')
                package.extract(entry, PG_ROOT)
    print('PostgreSQL download SHA256', hashlib.sha256(archive.read_bytes()).hexdigest(), flush=True)
    return binary


def configuration():
    LOCAL.mkdir(exist_ok=True)
    if CONFIG_FILE.exists():
        config = json.loads(CONFIG_FILE.read_text(encoding='utf-8'))
        if 'session_secret' not in config:
            config['session_secret'] = secrets.token_urlsafe(48)
            save(CONFIG_FILE, config)
        return config
    config = {'database_user': 'firstaid_local', 'database_password': secrets.token_urlsafe(32),
              'database_name': 'firstaid', 'database_port': 55432,
              'admin_username': 'firstaid_admin', 'admin_password': secrets.token_urlsafe(24),
              'internal_token': secrets.token_urlsafe(32), 'session_secret': secrets.token_urlsafe(48)}
    save(CONFIG_FILE, config)
    return config


def start_postgres(config, binary):
    if not (PG_DATA / 'PG_VERSION').exists():
        password_file = LOCAL / 'postgres-init-password.txt'
        password_file.write_text(config['database_password'], encoding='utf-8')
        try:
            run([str(binary / 'initdb.exe'), '-D', str(PG_DATA), '-U', config['database_user'],
                 '--pwfile', str(password_file), '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C'],
                log=LOCAL / 'postgres-init.log')
        finally:
            password_file.unlink(missing_ok=True)
    status = subprocess.run([str(binary / 'pg_ctl.exe'), '-D', str(PG_DATA), 'status'],
                            capture_output=True, creationflags=CREATE_FLAGS)
    if status.returncode:
        if listening(config['database_port']):
            raise RuntimeError('The local database port is already occupied.')
        run([str(binary / 'pg_ctl.exe'), '-D', str(PG_DATA), '-l', str(LOCAL / 'postgres.log'),
             '-o', f"-h 127.0.0.1 -p {config['database_port']}", '-w', 'start'], log=LOCAL / 'postgres-start.log')
    params = dict(host='127.0.0.1', port=config['database_port'], user=config['database_user'],
                  password=config['database_password'])
    with psycopg.connect(dbname='postgres', autocommit=True, **params) as connection:
        if not connection.execute('SELECT 1 FROM pg_database WHERE datname=%s', (config['database_name'],)).fetchone():
            connection.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(config['database_name'])))
    return psycopg.conninfo.make_conninfo(dbname=config['database_name'], **params)


def stop_services(binary):
    state = json.loads(STATE_FILE.read_text(encoding='utf-8')) if STATE_FILE.exists() else {}
    for name in ['admin', 'ai', 'backend']:
        if name in state:
            # Only terminate processes whose executable was started from this
            # repository's local configuration. PIDs alone can be reused.
            result = subprocess.run(['powershell', '-NoProfile', '-Command',
                f"$p = Get-CimInstance Win32_Process -Filter 'ProcessId = {int(state[name])}'; "
                "$p | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"],
                capture_output=True, text=True, creationflags=CREATE_FLAGS)
            if result.stdout.strip():
                process = json.loads(result.stdout)
                if str(ROOT).lower() in (process.get('CommandLine') or '').lower():
                    subprocess.run(['taskkill', '/PID', str(state[name]), '/T', '/F'],
                                   capture_output=True, creationflags=CREATE_FLAGS)
    if (PG_DATA / 'PG_VERSION').exists():
        subprocess.run([str(binary / 'pg_ctl.exe'), '-D', str(PG_DATA), '-m', 'fast', '-w', 'stop'],
                       capture_output=True, creationflags=CREATE_FLAGS)
    STATE_FILE.unlink(missing_ok=True)


def verify(config, seed, *, compare_seed=True):
    with httpx.Client(base_url=API, trust_env=False, timeout=15) as client:
        snapshot_response = client.get('/offline-snapshot', params={'region_code': 'VN-DN'})
        snapshot_response.raise_for_status()
        snapshot = snapshot_response.json()['data']
        for key in ['categories', 'articles', 'sources']:
            if compare_seed and {row['id'] for row in snapshot[key]} != {row['id'] for row in seed[key]}:
                raise ValueError(f'Public {key} do not match shipped data')
            response = client.get('/' + key, params={})
            response.raise_for_status()
            if {row['id'] for row in response.json()['data']['items']} != {row['id'] for row in snapshot[key]}:
                raise ValueError(f'Public {key} list differs from snapshot')
        for key in ['articles', 'sources']:
            if snapshot[key]:
                client.get(f"/{key}/{snapshot[key][0]['id']}").raise_for_status()
        cached = client.get('/offline-snapshot', params={'region_code': 'VN-DN'},
                            headers={'If-None-Match': snapshot_response.headers['etag']})
        assert cached.status_code == 304
        csrf = client.get('/admin/auth/csrf').json()['data']
        # Admin may have changed the initial seed password. Existing content
        # must start without attempting or restoring that old credential.
        verified_admin = False
        if compare_seed:
            login = client.post('/admin/auth/login', headers={csrf['header_name']: csrf['token']},
                                json={'username': config['admin_username'], 'password': config['admin_password']})
            login.raise_for_status()
            client.get('/admin/auth/me').raise_for_status()
            verified_admin = True
        assert client.post('/admin/categories', json={}).status_code == 403
        replies = []
        for message, age, expected in ([('Kiến thức sơ cứu bỏng nhiệt nhẹ', None, 'answered'),
                ('Kiến thức CPR trẻ em', 'CHILD', 'answered'),
                ('Kiến thức CPR', None, 'clarification_needed')] if compare_seed else []):
            result = client.post('/assistant/query', json={'client_request_id': str(uuid4()),
                'message': message, 'age_group': age, 'context_mode': 'learning'})
            result.raise_for_status()
            reply = result.json()['data']
            if reply['status'] != expected:
                raise ValueError(f"Unexpected chat status {reply['status']}, expected {expected}")
            replies.append({'status': reply['status'], 'citations': len(reply['citations'])})
        if verified_admin:
            csrf = client.get('/admin/auth/csrf').json()['data']
            assert client.post('/admin/auth/logout', headers={csrf['header_name']: csrf['token']}).status_code == 204
        assert client.get('/admin/auth/me').status_code == 401
    report = {'api': API, 'admin': 'http://127.0.0.1:5173',
              'counts': {key: len(snapshot[key]) for key in ['categories', 'articles', 'sources']},
              'snapshot_304': True, 'admin_login_logout': True if verified_admin else None, 'csrf_write_protection': True,
              'public_lists_match_snapshot': True, 'chat_checks': replies}
    save(LOCAL / 'verification.json', report)
    print(json.dumps(report, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--stop', action='store_true')
    args = parser.parse_args()
    if os.name != 'nt':
        raise SystemExit('This local launcher targets Windows. Use component setup instructions on other systems.')
    config = configuration()
    if args.stop:
        # Stopping must work offline, without downloading/installing tools.
        binary = Path(os.environ.get('FIRSTAID_PG_BIN') or config.get('postgres_bin') or PG_ROOT / 'pgsql/bin')
        stop_services(binary)
        print('Local services stopped. Database files retained.')
        return
    binary = postgres_tools(config)
    version = subprocess.run([str(binary / 'pg_ctl.exe'), '--version'], capture_output=True, text=True, check=True, creationflags=CREATE_FLAGS)
    major = version.stdout.strip().split()[-1].split('.')[0]
    if (PG_DATA / 'PG_VERSION').exists() and (PG_DATA / 'PG_VERSION').read_text().strip() != major:
        raise RuntimeError('PostgreSQL binary major version differs from local data. Set FIRSTAID_PG_BIN to matching binaries; database files have been retained.')
    config['postgres_bin'] = str(binary.resolve())
    save(CONFIG_FILE, config)
    state = json.loads(STATE_FILE.read_text(encoding='utf-8')) if STATE_FILE.exists() else {}
    print('Starting the local database...', flush=True)
    start_postgres(config, binary)
    seed = build()
    OUTPUT.write_text(json.dumps(seed, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Install Node.js 22.12+ (recommended: Node 24 LTS).')
    version = subprocess.run([node, '--version'], capture_output=True, text=True, check=True, creationflags=CREATE_FLAGS)
    numbers = tuple(int(n) for n in version.stdout.strip().lstrip('v').split('.'))
    if numbers < (22, 12, 0):
        raise RuntimeError('Node.js 22.12 or later is required.')
    env = {**os.environ,
           'DATABASE_URL': f"postgresql://127.0.0.1:{config['database_port']}/{config['database_name']}",
           'DB_USER': config['database_user'], 'DB_PASSWORD': config['database_password'],
           'SESSION_SECRET': config['session_secret'], 'HOST': '127.0.0.1', 'PORT': '8080',
           'ADMIN_SEED_USERNAME': config['admin_username'], 'ADMIN_SEED_PASSWORD': config['admin_password'],
           'PUBLIC_REGION': 'VN-DN', 'EMERGENCY_NUMBER': '115', 'PUBLIC_LOCALE': 'vi-VN',
           'SESSION_COOKIE_SECURE': 'false', 'ADMIN_ORIGIN': 'http://127.0.0.1:5173',
           'AI_BASE_URL': 'http://127.0.0.1:8001', 'AI_INTERNAL_TOKEN': config['internal_token']}
    gemini_key = env.pop('GEMINI_API_KEY', '').strip()
    admin_env = {key: value for key, value in os.environ.items() if key != 'GEMINI_API_KEY'}
    generation_file = LOCAL / 'generation.json'
    if generation_file.exists():
        generation = json.loads(generation_file.read_text(encoding='utf-8'))
        if generation.get('mode') not in ('extractive','grounded'):
            raise ValueError('generation.json: mode must be extractive or grounded')
        budget=float(generation.get('generation_timeout_seconds',8))
        gateway=int(generation.get('gateway_timeout_seconds',12))
        if not 1<=budget<=90 or not 5<=gateway<=100 or gateway<budget+2:
            raise ValueError('Generation budget must be below the gateway timeout')
        if generation['mode']=='grounded' and not generation.get('model','').strip():
            raise ValueError('Set the model ID before enabling grounded mode')
        provider=generation.get('provider','ollama' if 'ollama_url' in generation else 'gemini')
        if provider not in ('gemini','ollama'):
            raise ValueError('generation.json: provider must be gemini or ollama')
        key_file=LOCAL/'gemini-key.txt'
        if not gemini_key and key_file.exists():
            gemini_key=key_file.read_text(encoding='utf-8-sig').strip()
        if provider=='gemini' and generation['mode']=='grounded' and not gemini_key:
            raise ValueError('Set GEMINI_API_KEY or paste the key into .local/gemini-key.txt; never commit keys')
        env.update({'AI_GENERATION_MODE':generation['mode'],
                    'AI_GENERATION_PROVIDER':provider,
                    'AI_GEMINI_MODEL':generation.get('model','gemini-3.8-flash'),
                    'AI_OLLAMA_URL':generation.get('ollama_url','http://127.0.0.1:11434'),
                    'AI_OLLAMA_MODEL':generation.get('model',''),
                    'AI_GENERATION_TIMEOUT_SECONDS':str(budget),
                    'AI_REQUEST_TIMEOUT_SECONDS':str(gateway)})
    generation_settings={key:env.get(key,'') for key in ['AI_GENERATION_MODE','AI_GENERATION_PROVIDER','AI_GEMINI_MODEL','AI_OLLAMA_URL','AI_OLLAMA_MODEL','AI_GENERATION_TIMEOUT_SECONDS']}
    # Include key rotation without persisting the credential itself.
    generation_settings['credential_digest']=hashlib.sha256(gemini_key.encode()).hexdigest()
    generation_settings['source']=[path.read_text(encoding='utf-8') for path in sorted((ROOT/'ai/firstaid_rag').glob('*.py'))]
    generation_fingerprint=hashlib.sha256(json.dumps(generation_settings,sort_keys=True).encode()).hexdigest()
    backend_root = ROOT / 'backend'
    # Install from the lockfile when first used or when dependencies change.
    lock_digest = hashlib.sha256((backend_root / 'package-lock.json').read_bytes()).hexdigest()
    install_stamp = LOCAL / 'backend-dependencies.sha256'
    if not (backend_root / 'node_modules/express').exists() or not install_stamp.exists() or install_stamp.read_text() != lock_digest:
        run(['cmd.exe', '/c', 'npm.cmd', 'ci'], cwd=backend_root, env=env, log=LOCAL / 'backend-install.log')
        install_stamp.write_text(lock_digest)
    run([node, str(backend_root / 'scripts/database/migrate.js')], cwd=backend_root, env=env, log=LOCAL / 'backend-migrate.log')
    seeded = subprocess.run([node, str(backend_root / 'scripts/database/seed.js')], cwd=backend_root, env=env,
                            capture_output=True, text=True, creationflags=CREATE_FLAGS)
    if seeded.returncode:
        raise RuntimeError('Backend seed failed; check database configuration and reviewed content.')
    imported = json.loads(seeded.stdout.strip())
    print(json.dumps(imported))
    if not listening(8080):
        print('Starting Node.js API...', flush=True)
        process = start([node, str(backend_root / 'src/server.js')], 'backend', cwd=backend_root, env=env, state=state)
        wait_http('http://127.0.0.1:8080/health/ready', process=process)
    elif 'backend' not in state:
        raise RuntimeError('Port 8080 belongs to another service. Stop it or configure a separate environment.')
    snapshot = wait_http(API + '/offline-snapshot?schema_version=2').json()['data']
    save(LOCAL / 'server-snapshot.json', snapshot)
    sys.path.insert(0, str(ROOT / 'ai'))
    from firstaid_rag.corpus import compile_corpus, write_artifact
    corpus_path = LOCAL / 'rag-corpus.json'
    artifact = compile_corpus(snapshot)
    if listening(8001) and 'ai' in state:
        health = wait_http('http://127.0.0.1:8001/health', headers={'X-Internal-Token': config['internal_token']}).json()
        if health['corpus_version'] != artifact['corpus_version'] or state.get('ai_generation_fingerprint') != generation_fingerprint:
            # This process belongs to this local stack and uses the old artifact.
            command = ['powershell', '-NoProfile', '-Command',
                f"$p=Get-CimInstance Win32_Process -Filter 'ProcessId = {int(state['ai'])}'; "
                "if ($p) { $p.CommandLine }"]
            result = subprocess.run(command, capture_output=True, text=True, creationflags=CREATE_FLAGS)
            if str(ROOT).lower() not in result.stdout.lower():
                raise RuntimeError('Cannot identify the existing local AI process.')
            subprocess.run(['taskkill', '/PID', str(state['ai']), '/T', '/F'], check=True,
                           capture_output=True, creationflags=CREATE_FLAGS)
            deadline = time.monotonic() + 5
            while listening(8001) and time.monotonic() < deadline:
                time.sleep(.1)
    write_artifact(artifact, corpus_path)
    if not listening(8001):
        print('Starting source-grounded chat...', flush=True)
        process = start([sys.executable, '-m', 'uvicorn', 'firstaid_rag.app:create_app', '--factory',
                         '--host', '127.0.0.1', '--port', '8001', '--no-access-log'],
                        'ai', cwd=ROOT / 'ai', env={**env, 'GEMINI_API_KEY': gemini_key, 'AI_INDEX_PATH': str(corpus_path),
                         'AI_PUBLIC_SNAPSHOT_URL': API + '/offline-snapshot?schema_version=2'}, state=state)
        wait_http('http://127.0.0.1:8001/health', headers={'X-Internal-Token': config['internal_token']}, process=process)
    elif 'ai' not in state:
        raise RuntimeError('Port 8001 belongs to another service.')
    state['ai_generation_fingerprint']=generation_fingerprint
    save(STATE_FILE,state)
    if not listening(5173):
        if not (ROOT / 'admin/node_modules/vite/bin/vite.js').exists():
            run(['cmd.exe', '/c', 'npm.cmd', 'ci'], cwd=ROOT / 'admin', env=admin_env, log=LOCAL / 'admin-install.log')
        node = shutil.which('node')
        process = start([node, str(ROOT / 'admin/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'],
                        'admin', cwd=ROOT / 'admin', env=admin_env, state=state)
        wait_http('http://127.0.0.1:5173', process=process)
    elif 'admin' not in state:
        raise RuntimeError('Port 5173 belongs to another service.')
    verify(config, seed, compare_seed=imported['status'] != 'preserved_existing_data')
    print('Initial admin credentials are in .local/credentials.json; passwords changed in Admin remain in effect.')
    print('Run Flutter from mobile/: flutter run')


if __name__ == '__main__':
    main()
