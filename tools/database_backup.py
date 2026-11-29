"""PostgreSQL backup/restore using backend configuration. Never overwrite a DB."""
import argparse
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import shutil
import subprocess
import uuid
import psycopg
from psycopg import sql

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / '.local'
FLAGS = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0


def connection_settings():
    env = dict(os.environ)
    dotenv = ROOT / 'backend/.env'
    if dotenv.exists():
        node = shutil.which('node')
        if not node:
            raise ValueError('Node.js is required to parse backend/.env')
        # Same dotenv grammar as Node; secrets remain in a captured pipe.
        parsed = subprocess.run([node, '-e', "process.stdout.write(JSON.stringify(require('node:util').parseEnv(require('node:fs').readFileSync(process.argv[1],'utf8'))))", str(dotenv)], capture_output=True, text=True, check=True, creationflags=FLAGS)
        env = {**json.loads(parsed.stdout), **env}
    url = env.get('DATABASE_URL') or env.get('DB_URL')
    if url:
        login = psycopg.conninfo.conninfo_to_dict(url.removeprefix('jdbc:'))
        for name, key in [('DB_USER', 'user'), ('DB_PASSWORD', 'password')]:
            if env.get(name):
                login[key] = env[name]
        if not login.get('dbname'):
            raise ValueError('DATABASE_URL must name a database')
        return login
    config = json.loads((LOCAL / 'credentials.json').read_text(encoding='utf-8'))
    return dict(host='127.0.0.1', port=str(config['database_port']), user=config['database_user'],
                password=config['database_password'], dbname=config['database_name'])


def postgres_binary(name):
    exe = name + ('.exe' if os.name == 'nt' else '')
    configured = os.environ.get('FIRSTAID_PG_BIN')
    local_config = LOCAL / 'credentials.json'
    if not configured and local_config.exists():
        configured = json.loads(local_config.read_text(encoding='utf-8')).get('postgres_bin')
    result = Path(configured) / exe if configured else Path(shutil.which(exe) or ROOT / '.local-tools/postgresql-16.16/pgsql/bin' / exe)
    if not result.is_file():
        raise ValueError('Set FIRSTAID_PG_BIN to a compatible PostgreSQL bin directory')
    return str(result)


def pg_run(name, arguments, login):
    # libpq reads the connection string from the child environment, not argv.
    names = {key: 'PG' + key.upper() for key in ['host', 'hostaddr', 'port', 'user', 'password', 'options', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'sslcrl', 'sslcrldir', 'channel_binding', 'target_session_attrs', 'gssencmode', 'load_balance_hosts']}
    names.update(dbname='PGDATABASE', connect_timeout='PGCONNECT_TIMEOUT', application_name='PGAPPNAME', passfile='PGPASSFILE', service='PGSERVICE')
    if set(login) - set(names):
        raise ValueError('Connection contains unsupported backup options')
    env = {**os.environ, **{names[key]: str(value) for key, value in login.items()}, 'PGCONNECT_TIMEOUT': '10'}
    result = subprocess.run([postgres_binary(name), '--no-password', '--dbname', login['dbname'], *arguments], env=env, stdin=subprocess.DEVNULL, capture_output=True, creationflags=FLAGS, timeout=300)
    if result.returncode:
        raise RuntimeError(f'{name} failed; check server version, connection and database permissions')


def fingerprint(connection):
    # Canonical formatting permits verification on a server with another timezone
    # or output settings without confusing equal timestamps/bytes with data loss.
    connection.execute("SET LOCAL TIME ZONE 'UTC'")
    connection.execute("SET LOCAL DateStyle='ISO, YMD'")
    connection.execute("SET LOCAL IntervalStyle='iso_8601'")
    connection.execute("SET LOCAL bytea_output='hex'")
    connection.execute('SET LOCAL extra_float_digits=3')
    tables = connection.execute("""SELECT schemaname,tablename FROM pg_tables
        WHERE schemaname NOT IN ('pg_catalog','information_schema') AND schemaname NOT LIKE 'pg_%'
        ORDER BY schemaname,tablename""").fetchall()
    result = {}
    for schema, table in tables:
        digest, count = hashlib.sha256(), 0
        query = sql.SQL('SELECT to_jsonb(t)::text FROM {}.{} t ORDER BY to_jsonb(t)::text').format(sql.Identifier(schema), sql.Identifier(table))
        with connection.cursor(name='backup_' + uuid.uuid4().hex) as cursor:
            cursor.execute(query)
            for row in cursor:
                data = row[0].encode('utf-8')
                digest.update(str(len(data)).encode() + b':' + data)
                count += 1
        result[schema + '.' + table] = {'rows': count, 'sha256': digest.hexdigest()}
    return result


def archive_digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def restore_database(archive, login, target, *, remove_after=False):
    if not target or len(target.encode()) > 63 or target in {login['dbname'], 'postgres', 'template0', 'template1'}:
        raise ValueError('Restore requires a new, separate database name of at most 63 bytes')
    manifest = json.loads(archive.with_suffix('.manifest.json').read_text(encoding='utf-8'))
    if manifest.get('format') != 1 or archive_digest(archive) != manifest['archive_sha256']:
        raise ValueError('Archive checksum mismatch or unsupported manifest')
    admin_login = {**login, 'dbname': os.environ.get('FIRSTAID_PG_ADMIN_DB', 'postgres')}
    target_login = {**login, 'dbname': target}
    with psycopg.connect(**admin_login, autocommit=True) as admin:
        if admin.execute('SELECT 1 FROM pg_database WHERE datname=%s', (target,)).fetchone():
            raise ValueError('Target database already exists; restore never overwrites a database')
        admin.execute(sql.SQL('CREATE DATABASE {} TEMPLATE template0').format(sql.Identifier(target)))
        success = False
        try:
            pg_run('pg_restore', ['--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges', str(archive)], target_login)
            with psycopg.connect(**target_login) as restored:
                if fingerprint(restored) != manifest['tables']:
                    raise ValueError('Restored table data does not match backup manifest')
                # Verify first, revoke copied sessions before a restored API starts.
                for (schema,) in restored.execute("SELECT table_schema FROM information_schema.tables WHERE table_name='admin_sessions'").fetchall():
                    restored.execute(sql.SQL('DELETE FROM {}.admin_sessions').format(sql.Identifier(schema)))
            success = True
        finally:
            if remove_after or not success:
                # Only the database created above can reach this cleanup.
                admin.execute(sql.SQL('DROP DATABASE {}').format(sql.Identifier(target)))
    return manifest['tables']


def backup_database(login, archive, *, verify=True):
    archive = Path(archive).resolve()
    manifest_path, partial = archive.with_suffix('.manifest.json'), archive.with_suffix('.partial')
    if any(p.exists() for p in [archive, manifest_path, partial]):
        raise ValueError('Backup destination already exists')
    archive.parent.mkdir(parents=True, exist_ok=True)
    try:
        with psycopg.connect(**login) as connection:
            connection.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
            snapshot = connection.execute('SELECT pg_export_snapshot()').fetchone()[0]
            pg_run('pg_dump', ['-Fc', '--no-owner', '--no-privileges', '--snapshot', snapshot, '-f', str(partial)], login)
            tables = fingerprint(connection)
        manifest = {'format': 1, 'created_at': datetime.now(timezone.utc).isoformat(), 'archive_sha256': archive_digest(partial), 'tables': tables}
        partial.replace(archive)
        manifest_path.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    finally:
        partial.unlink(missing_ok=True)
    if verify:
        restore_database(archive, login, 'firstaid_verify_' + uuid.uuid4().hex, remove_after=True)
    return archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='New backup path; default: .local/backups/<timestamp>.dump')
    parser.add_argument('--no-verify', action='store_true', help='Skip scratch restore for accounts without CREATEDB')
    parser.add_argument('--restore', type=Path, help='Restore archive with adjacent .manifest.json')
    parser.add_argument('--target-database', help='Required NEW database name for --restore')
    args = parser.parse_args()
    if args.restore and (not args.target_database or args.output or args.no_verify):
        parser.error('--restore requires --target-database and cannot be combined with backup options')
    if args.target_database and not args.restore:
        parser.error('--target-database requires --restore')
    login = connection_settings()
    if args.restore:
        restore_database(args.restore.resolve(), login, args.target_database)
        print('Restore verified; copied admin sessions revoked. Target:', args.target_database)
    else:
        destination = args.output or LOCAL / 'backups' / (datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-') + uuid.uuid4().hex[:8] + '.dump')
        archive = backup_database(login, destination, verify=not args.no_verify)
        print('Backup ' + ('verified' if not args.no_verify else 'created (restore not verified)') + ':', archive)


def cli():
    try:
        main()
    except (ValueError, RuntimeError, OSError, psycopg.Error, subprocess.SubprocessError) as error:
        # Driver errors may contain connection credentials. Bound diagnostics.
        message = str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__
        raise SystemExit('Backup/restore failed: ' + message) from None


if __name__ == '__main__':
    cli()
