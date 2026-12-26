"""Stamp deterministic 8-char SHA-256 ?v= hashes onto static asset URLs in public/index.html."""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'
INDEX = PUBLIC / 'index.html'
ASSETS = (
    '/static/styles.min.css',
    '/static/languages.min.js',
    '/static/client.js',
    '/static/app.min.js',
    '/static/kiwi-worker.js',
    '/static/candidates.json.gz',
)


def main() -> None:
    html = INDEX.read_text(encoding='utf-8')
    for asset in ASSETS:
        path = PUBLIC / asset.lstrip('/')
        if not path.is_file():
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:8]
        pattern = re.compile(re.escape(asset) + r'(?:\?v=[0-9a-f]{8})?')
        html = pattern.sub(f'{asset}?v={digest}', html)
    INDEX.write_text(html, encoding='utf-8')


if __name__ == '__main__':
    main()
