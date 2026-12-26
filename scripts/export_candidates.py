"""Export conversion_candidates as a compact gzip-compressed JSON for 0 ms browser lookup."""
import gzip
import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    database = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root / 'hanja_dict.db'
    target = root / 'public' / 'static' / 'candidates.json.gz'
    target.parent.mkdir(parents=True, exist_ok=True)

    with closing(sqlite3.connect(f'file:{database}?mode=ro', uri=True)) as db:
        meta = db.execute('SELECT data_version FROM import_metadata LIMIT 1').fetchone()
        version = str(meta[0]) if meta and meta[0] else ''
        rows = db.execute(
            '''
            SELECT cc.written_form, cc.entry_id, cc.origin_raw, cc.replacement,
                   cc.replacement_type, cc.is_reliable, e.part_of_speech,
                   e.vocabulary_level, e.homonym_number
            FROM conversion_candidates cc
            JOIN entries e ON e.id = cc.entry_id
            ORDER BY cc.written_form, cc.is_reliable DESC, e.homonym_number ASC
            '''
        ).fetchall()

    words: dict[str, list[list[object]]] = {}
    for row in rows:
        words.setdefault(row[0], []).append(list(row[1:]))

    payload = json.dumps({'version': version, 'words': words}, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    compressed = gzip.compress(payload, compresslevel=9, mtime=0)
    target.write_bytes(compressed)
    print(f'Exported {len(words)} words ({len(rows)} candidates) -> {target} ({len(compressed):,} bytes gzip)')


if __name__ == '__main__':
    main()
