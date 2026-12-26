"""Check krdict.korean.go.kr for a newer Korean dictionary JSON snapshot and sync delta/assets."""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOTS_DIR = ROOT / 'dictionary-snapshots'
SNAPSHOT_META_PATH = ROOT / 'docs' / 'dictionary-snapshot.json'
SNAPSHOTS_README_PATH = SNAPSHOTS_DIR / 'README.md'
README_PATH = ROOT / 'README.md'
POPUP_URL = 'https://krdict.korean.go.kr/download/downloadPopup'
BATCH_URL = 'https://krdict.korean.go.kr/dicBatchDownload?seq='
USER_AGENT = 'Mozilla/5.0 (compatible; HangulHanjaDictionaryUpdater/1.0)'


def write_github_output(values: dict[str, str]) -> None:
    out_path = os.environ.get('GITHUB_OUTPUT')
    if not out_path:
        return
    with Path(out_path).open('a', encoding='utf-8') as stream:
        for key, value in values.items():
            stream.write(f'{key}={value}\n')


def fetch_json_seq() -> str:
    req = urllib.request.Request(POPUP_URL, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        html = resp.read().decode('utf-8', errors='replace')
    match = re.search(r"batchDownload\('(\d+)'\)[^>]*>[^<]*(?:<[^>]+>)*\s*Json\s*전체\s*내려받기", html, re.IGNORECASE)
    if not match:
        raise RuntimeError('Could not locate Json batchDownload seq in downloadPopup')
    return match.group(1)


def decode_content_disposition_filename(header: str) -> str:
    if not header:
        return ''
    ext_match = re.search(r"filename\*=(?:UTF-8|utf-8)''([^;]+)", header)
    if ext_match:
        return urllib.parse.unquote(ext_match.group(1)).strip().strip('"')
    match = re.search(r'filename="?([^";]+)"?', header)
    if not match:
        return ''
    raw = match.group(1).strip()
    try:
        return raw.encode('latin-1').decode('utf-8')
    except UnicodeError:
        return raw


def open_remote_zip(seq: str):
    req = urllib.request.Request(f'{BATCH_URL}{seq}', headers={'User-Agent': USER_AGENT})
    resp = urllib.request.urlopen(req, timeout=60)
    cd = resp.headers.get('Content-Disposition', '')
    filename = decode_content_disposition_filename(cd)
    version_match = re.search(r'(20\d{6})\.zip$', filename)
    if not version_match:
        resp.close()
        raise RuntimeError(f'Could not parse YYYYMMDD version from Content-Disposition: {cd!r}')
    return resp, filename, version_match.group(1)


def run_step(args: list[str], env: dict[str, str] | None = None) -> None:
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    subprocess.run(args, cwd=ROOT, env=merged_env, check=True)


def update_docs(meta: dict, zip_size: int) -> None:
    SNAPSHOT_META_PATH.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    version = str(meta['data_version'])
    dashed = f'{version[:4]}-{version[4:6]}-{version[6:8]}'
    sha = str(meta['sha256'])

    readme_snap = SNAPSHOTS_README_PATH.read_text(encoding='utf-8')
    if sha not in readme_snap:
        marker = 'ZIP 使用 Git LFS。'
        row = f'| {dashed} | {zip_size:,} | `{sha}` |\n'
        if marker in readme_snap:
            readme_snap = readme_snap.replace(marker, row + '\n' + marker, 1)
        else:
            readme_snap = readme_snap.rstrip() + '\n' + row
        SNAPSHOTS_README_PATH.write_text(readme_snap, encoding='utf-8')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-only', action='store_true', help='Only check remote version without downloading')
    parser.add_argument('--apply-remote', action='store_true', help='Apply incremental SQL to remote D1')
    parser.add_argument('--force', action='store_true', help='Proceed even if remote_version <= current_version')
    args = parser.parse_args()

    current_meta = json.loads(SNAPSHOT_META_PATH.read_text(encoding='utf-8'))
    old_version = str(current_meta['data_version'])

    seq = fetch_json_seq()
    resp, remote_filename, remote_version = open_remote_zip(seq)

    if remote_version <= old_version and not args.force:
        resp.close()
        print(f'Already up to date: local={old_version}, remote={remote_version}')
        write_github_output({'updated': 'false', 'old_version': old_version, 'remote_version': remote_version})
        return

    if args.check_only:
        resp.close()
        print(f'New dictionary snapshot available: {old_version} -> {remote_version} ({remote_filename})')
        write_github_output({'updated': 'true', 'old_version': old_version, 'remote_version': remote_version})
        return

    target_zip = SNAPSHOTS_DIR / f'전체 내려받기_한국어기초사전_json_{remote_version}.zip'
    SNAPSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    total_bytes = 0
    try:
        with target_zip.open('wb') as out:
            while chunk := resp.read(1024 * 1024):
                out.write(chunk)
                digest.update(chunk)
                total_bytes += len(chunk)
    finally:
        resp.close()

    if not zipfile.is_zipfile(target_zip):
        target_zip.unlink(missing_ok=True)
        raise RuntimeError(f'Downloaded file is not a valid ZIP: {target_zip}')

    new_sha = digest.hexdigest().upper()
    print(f'Downloaded {target_zip.name}: {total_bytes:,} bytes, SHA-256={new_sha}')

    snapshots_db_dir = ROOT / 'output' / 'snapshots'
    snapshots_db_dir.mkdir(parents=True, exist_ok=True)
    old_db = snapshots_db_dir / f'{old_version}.db'
    new_db = snapshots_db_dir / f'{remote_version}.db'

    if not old_db.exists():
        old_zip = SNAPSHOTS_DIR / f'전체 내려받기_한국어기초사전_json_{old_version}.zip'
        if not old_zip.is_file():
            raise RuntimeError(f'Missing baseline snapshot ZIP: {old_zip}')
        run_step([sys.executable, 'scripts/import_dictionary.py', str(old_zip)], {'HANJA_DB_PATH': str(old_db)})

    if new_db.exists():
        new_db.unlink()
    run_step([sys.executable, 'scripts/import_dictionary.py', str(target_zip)], {'HANJA_DB_PATH': str(new_db)})

    delta_dir = ROOT / 'output' / 'delta' / f'{old_version}-{remote_version}'
    if delta_dir.exists():
        import shutil
        shutil.rmtree(delta_dir)
    run_step([sys.executable, 'scripts/prepare_incremental.py', str(old_db), str(new_db), str(delta_dir)])

    if args.apply_remote:
        run_step([sys.executable, 'scripts/apply_incremental.py', str(delta_dir), '--remote', '--apply'])

    run_step([sys.executable, 'scripts/export_collocations.py', str(new_db)])
    run_step([sys.executable, 'scripts/export_candidates.py', str(new_db)])

    with closing(sqlite3.connect(f'file:{new_db}?mode=ro', uri=True)) as db:
        db.row_factory = sqlite3.Row
        row = dict(db.execute('SELECT * FROM import_metadata LIMIT 1').fetchone())

    new_meta = {
        'data_version': str(row['data_version']),
        'source_filename': target_zip.name,
        'sha256': str(row['sha256']).upper(),
        'total_entries': int(row['total_entries']),
        'total_senses': int(row['total_senses']),
        'total_examples': int(row['total_examples']),
        'entries_with_hanja_origin': int(row['origin_entries']),
        'parser_version': str(row.get('parser_version') or 'legacy'),
    }
    update_docs(new_meta, total_bytes)
    write_github_output({'updated': 'true', 'old_version': old_version, 'remote_version': remote_version, 'new_version': remote_version})
    print(f'Successfully updated snapshot metadata to {remote_version}')


if __name__ == '__main__':
    main()
