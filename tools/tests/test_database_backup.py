"""A real pg_dump/pg_restore round trip in disposable databases."""
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid

import psycopg
from psycopg import sql
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from database_backup import backup_database, restore_database, fingerprint


def test_backup_restore_all_data_and_refuse_existing_target(tmp_path):
    url = os.getenv('TEST_DATABASE_URL')
    if not url:
        pytest.skip('Set TEST_DATABASE_URL for real backup/restore integration')
    login = psycopg.conninfo.conninfo_to_dict(url)
    name, target = 'firstaid_backup_' + uuid.uuid4().hex, 'firstaid_restored_' + uuid.uuid4().hex
    source_login = {**login, 'dbname': name}
    with psycopg.connect(**login, autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE DATABASE {} TEMPLATE template0').format(sql.Identifier(name)))
        try:
            env = {**os.environ, 'DATABASE_URL': psycopg.conninfo.make_conninfo(**source_login),
                   'DB_USER': '', 'DB_PASSWORD': '', 'SESSION_SECRET': 'backup-test-only-secret-more-than-32-characters',
                   'ADMIN_SEED_USERNAME': 'backup-admin', 'ADMIN_SEED_PASSWORD': 'backup-password-only', 'PUBLIC_REGION': 'VN-DN'}
            # Node expects a URL; retain authentication/options from test connection.
            from urllib.parse import urlsplit, urlunsplit
            parsed = urlsplit(url)
            env['DATABASE_URL'] = urlunsplit((parsed.scheme, parsed.netloc, '/' + name, parsed.query, ''))
            subprocess.run(['node', 'scripts/database/seed.js'], cwd=ROOT / 'backend', env=env, check=True, capture_output=True)
            with psycopg.connect(**source_login) as source:
                source.execute("INSERT INTO media_assets(id,mime_type,width,height,content) VALUES(%s,'image/png',1,1,%s)", (uuid.uuid4(), b'backup-binary-content\x00\xff'))
                source.execute("INSERT INTO admin_sessions(sid,sess,expire) VALUES('backup-session',%s,now()+interval '1 hour')", ('{"adminId":"test"}',))
            archive = backup_database(source_login, tmp_path / 'content.dump')
            manifest = json.loads(archive.with_suffix('.manifest.json').read_text())
            assert manifest['tables']['public.articles']['rows'] == 24
            assert manifest['tables']['public.media_assets']['rows'] == 1
            restore_database(archive, source_login, target)
            with psycopg.connect(**{**login, 'dbname': target}) as restored:
                assert restored.execute('SELECT content FROM media_assets').fetchone()[0] == b'backup-binary-content\x00\xff'
                assert restored.execute('SELECT count(*) FROM admin_sessions').fetchone()[0] == 0
                actual = fingerprint(restored)
                assert {k:v for k,v in actual.items() if k != 'public.admin_sessions'} == {k:v for k,v in manifest['tables'].items() if k != 'public.admin_sessions'}
                restored.execute("SET LOCAL TIME ZONE 'America/New_York'")
                assert fingerprint(restored) == actual
            with pytest.raises(ValueError, match='already exists'):
                restore_database(archive, source_login, target)
            archive.write_bytes(archive.read_bytes() + b'corrupt')
            with pytest.raises(ValueError, match='checksum'):
                restore_database(archive, source_login, 'firstaid_never_created_' + uuid.uuid4().hex)
        finally:
            # Explicit names created by this test only; never drop the input DB.
            for database in [target, name]:
                admin.execute(sql.SQL('DROP DATABASE IF EXISTS {}').format(sql.Identifier(database)))
