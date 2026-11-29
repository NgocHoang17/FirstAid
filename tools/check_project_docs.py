"""Check local Markdown file links without fetching external pages or secrets."""
import os
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = {'.git', '.local', '.local-tools', '.test-runtime', '.venv', 'venv',
            'node_modules', 'build', '.dart_tool', '.gradle', '.pytest_cache',
            'test-results', 'playwright-report', 'Pods', '.symlinks', 'ephemeral'}
LINK = re.compile(r'(?<!!)\[[^\]\n]+\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)')


def check(root=ROOT):
    checked, failures = 0, []
    for current, directories, files in os.walk(root):
        directories[:] = [name for name in directories if name not in EXCLUDED and not name.startswith('.')]
        for name in files:
            if not name.endswith('.md'):
                continue
            document = Path(current) / name
            checked += 1
            content = re.sub(r'```[^\n]*\n.*?```', '', document.read_text(encoding='utf-8-sig'), flags=re.S)
            for match in LINK.finditer(content):
                target = match.group(1).strip('<>')
                url = urlsplit(target)
                if url.scheme or url.netloc or not url.path:
                    continue
                path = (document.parent / unquote(url.path)).resolve()
                if not path.is_relative_to(root.resolve()) or not path.exists():
                    failures.append(f'{document.relative_to(root)}: {target}')
    return checked, failures


if __name__ == '__main__':
    count, broken = check()
    if broken:
        raise SystemExit('Broken local documentation links:\n' + '\n'.join(broken))
    print(f'PASS: local file links in {count} Markdown documents')
