"""Split i18n bundles into per-language JSON files and build minified app.min.js."""
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / 'public' / 'static'
I18N_DIR = STATIC / 'i18n'
SOURCE_I18N = STATIC / 'category_i18n.js'
SOURCE_UI_EXTRA = STATIC / 'ui_locales_extra.json'
APP_INPUTS = ('requests.js', 'dictionary-text.js', 'category_i18n_loader.js', 'app.js')


def extract_object(source: str, marker: str) -> dict:
    match = re.search(rf'const\s+{re.escape(marker)}\s*=\s*\{{', source)
    if not match:
        raise ValueError(f'Could not find {marker} in {SOURCE_I18N}')
    start = match.end() - 1
    depth = 0
    in_string = False
    escape = False
    for index in range(start, len(source)):
        ch = source[index]
        if in_string:
            if escape:
                escape = False
            elif ch == '\\':
                escape = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return json.loads(source[start:index + 1])
    raise ValueError(f'Unterminated object for {marker} in {SOURCE_I18N}')


def write_if_changed(path: Path, text: str) -> None:
    if not path.exists() or path.read_text(encoding='utf-8') != text:
        path.write_text(text, encoding='utf-8')


def split_category_i18n() -> None:
    I18N_DIR.mkdir(parents=True, exist_ok=True)
    source = SOURCE_I18N.read_text(encoding='utf-8')
    category_map = extract_object(source, 'CATEGORY_MAP')
    fixed_enums = extract_object(source, 'FIXED_ENUMS')

    for lang, categories in category_map.items():
        enums = {}
        for group_name, entries in fixed_enums.items():
            enums[group_name] = {
                term: values.get(lang) or values.get('zh') or term
                for term, values in entries.items()
            }
        payload = json.dumps({'categories': categories, 'enums': enums}, ensure_ascii=False, separators=(',', ':'))
        write_if_changed(I18N_DIR / f'category-{lang}.json', payload)


def split_ui_locales() -> None:
    if not SOURCE_UI_EXTRA.exists():
        return
    I18N_DIR.mkdir(parents=True, exist_ok=True)
    extra = json.loads(SOURCE_UI_EXTRA.read_text(encoding='utf-8'))
    for lang, bundle in extra.items():
        payload = json.dumps(bundle, ensure_ascii=False, separators=(',', ':'))
        write_if_changed(I18N_DIR / f'ui-{lang}.json', payload)


def esbuild_bin() -> str:
    name = 'esbuild.cmd' if os.name == 'nt' else 'esbuild'
    local = ROOT / 'node_modules' / '.bin' / name
    return str(local) if local.exists() else 'esbuild'


def minify_app_bundle() -> None:
    combined = ';\n'.join((STATIC / name).read_text(encoding='utf-8') for name in APP_INPUTS)
    result = subprocess.run(
        [esbuild_bin(), '--loader=js', '--minify'],
        input=combined,
        capture_output=True,
        text=True,
        encoding='utf-8',
        check=True,
    )
    (STATIC / 'app.min.js').write_text(result.stdout, encoding='utf-8')


def main() -> None:
    split_category_i18n()
    split_ui_locales()
    minify_app_bundle()


if __name__ == '__main__':
    main()
