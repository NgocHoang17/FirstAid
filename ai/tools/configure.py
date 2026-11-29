"""Configure local AI without putting provider credentials in shell arguments."""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'ai'))
from firstaid_rag.generation import GeminiGenerator
from firstaid_rag.http_json import read_json


def configure(mode, model, *, set_key=False):
    # Validate the model syntax using the production adapter. Dummy credential
    # is never sent; configuring a file does not call a cloud provider.
    GeminiGenerator(model, 'configuration-validation-only')
    local = ROOT / '.local'
    local.mkdir(exist_ok=True)
    if set_key:
        key = getpass.getpass('Gemini API key (hidden): ').strip()
        if not key or not key.isascii() or any(char.isspace() for char in key):
            raise ValueError('Invalid key format')
        key_path = local / 'gemini-key.txt'
        descriptor = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
            if os.name != 'nt':
                os.fchmod(stream.fileno(), 0o600)
            stream.write(key)
    settings = {'mode': mode, 'provider': 'gemini', 'model': model,
                'generation_timeout_seconds': 30, 'gateway_timeout_seconds': 35}
    (local / 'generation.json').write_text(json.dumps(settings, indent=2) + '\n', encoding='utf-8')
    return settings


def provider_check(model, key, transport=None):
    generator = GeminiGenerator(model, key)
    url = generator.url.removesuffix(':generateContent')
    with httpx.Client(timeout=10, trust_env=False, follow_redirects=False, transport=transport) as client:
        payload = read_json(client, 'GET', url, max_bytes=64 * 1024, headers={'x-goog-api-key': key})
    if payload.get('name') != 'models/' + model or 'generateContent' not in payload.get('supportedGenerationMethods', []):
        raise ValueError('Model does not support generateContent')
    return {'model_access': 'ready', 'model': model, 'generation_tested': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', choices=['extractive', 'grounded'], help='Write .local/generation.json')
    parser.add_argument('--model', default='gemini-3.8-flash')
    parser.add_argument('--set-key', action='store_true', help='Prompt for key without echo; save only in ignored .local/')
    parser.add_argument('--check-provider', action='store_true', help='Check model access through Google metadata API; no medical prompts or generation')
    args = parser.parse_args()
    if not args.mode and not args.check_provider:
        parser.error('Choose --mode or --check-provider')
    if args.set_key and not args.mode:
        parser.error('--set-key requires --mode')
    if args.set_key and not sys.stdin.isatty():
        parser.error('--set-key requires an interactive terminal; use GEMINI_API_KEY for automated environments')
    if args.mode:
        settings = configure(args.mode, args.model, set_key=args.set_key)
        print(json.dumps({'configuration': str(ROOT / '.local/generation.json'), **settings}))
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    key_path = ROOT / '.local/gemini-key.txt'
    if not key and key_path.exists():
        key = key_path.read_text(encoding='utf-8-sig').strip()
    if args.check_provider:
        if not key:
            raise ValueError('Set GEMINI_API_KEY or use --mode grounded --set-key; never paste keys in chat')
        print(json.dumps(provider_check(args.model, key)))
    elif args.mode == 'grounded' and not key:
        print('Configuration saved. Add the API key before restarting the local stack.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, httpx.HTTPError) as error:
        # Never print raw provider messages, response bodies, request headers or keys.
        print('AI configuration/check failed: ' + (str(error) if type(error) is ValueError else type(error).__name__), file=sys.stderr)
        raise SystemExit(1) from None
