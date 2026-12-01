"""Prepare and verify a standalone Windows runtime for MathFlow Desktop."""
import base64
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree

try:
    from .runtime_cleanup import cleanup, write_report
except ImportError:  # direct script execution
    from runtime_cleanup import cleanup, write_report

ROOT = Path(__file__).resolve().parent.parent
STAGE = ROOT / 'desktop' / 'stage'
CORE_FILES = ('server.mjs', 'desktop-assets.json', 'recognition.mjs', 'model-progress.mjs',
              'recognition_worker.py', 'word_export.py')
REQUIRED = ('paddle', 'paddleocr', 'paddlex', 'PIL', 'latex2mathml')
IMPORT_PROBE = '''import importlib, pathlib, sys, importlib.metadata
root = pathlib.Path(sys.executable).resolve().parent
assert pathlib.Path(sys.prefix).resolve() == root, (sys.prefix, root)
for name in ('paddle', 'paddleocr', 'paddlex', 'PIL', 'latex2mathml'):
    module = importlib.import_module(name)
    assert pathlib.Path(module.__file__).resolve().is_relative_to(root), (name, module.__file__)
from paddleocr import FormulaRecognition
print('Bundled imports OK:', sys.executable)
'''


def isolated_environment(runtime):
    """Exclude development Python, Node and model settings from the smoke test."""
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith(
        ('PYTHON', 'MATHFLOW_', 'PADDLE_PDX_', 'VIRTUAL_ENV', 'CONDA', 'GOOGLE_CLIENT_', 'NODE_OPTIONS'))}
    windows = Path(env.get('SystemRoot', env.get('SYSTEMROOT', r'C:\Windows')))
    # Windows native DLL loading must not rely on the developer's PATH.
    for key in list(env):
        if key.upper() == 'PATH':
            del env[key]
    env.update(PATH=os.pathsep.join(map(str, (runtime, runtime / 'DLLs', windows / 'System32', windows))),
               PYTHONNOUSERSITE='1', PYTHONUTF8='1', PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK='True')
    return env


def verify_replies(output):
    replies = {}
    for line in output.splitlines():
        if line.startswith('MATHFLOW:'):
            reply = json.loads(line[len('MATHFLOW:'):])
            if reply.get('error'):
                raise RuntimeError(reply['error'])
            if reply['id'] in replies:
                raise RuntimeError('Duplicate worker reply')
            replies[reply['id']] = reply['result']
    if set(replies) != {'preview', 'word'}:
        raise RuntimeError('Missing worker replies')
    math = ElementTree.fromstring(replies['preview']['mathml'])
    if not any(e.tag.endswith('}mfrac') for e in math.iter()):
        raise RuntimeError('Preview did not contain the fraction')
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(replies['word']['docx'], validate=True))) as docx:
        if docx.testzip() is not None:
            raise RuntimeError('Corrupt Word archive')
        document = ElementTree.fromstring(docx.read('word/document.xml'))
        ns = '{http://schemas.openxmlformats.org/officeDocument/2006/math}'
        if not any(e.tag == ns + 'oMath' for e in document.iter()):
            raise RuntimeError('Word file does not contain editable math')
        if not any(e.tag == ns + 'f' for e in document.iter()):
            raise RuntimeError('Word file does not contain an editable fraction')


def verify_bundle(bundle):
    """Run with the copied Python, not the developer's venv. No weights downloaded."""
    bundle = bundle.resolve()
    runtime, core = bundle / 'python', bundle / 'core'
    python = runtime / 'python.exe'
    for file in [python, runtime / 'python312.dll', *[core / name for name in CORE_FILES], core / 'public' / 'dist' / 'ink.js']:
        if not file.is_file():
            raise RuntimeError(f'Missing bundled file: {file}')
    env = isolated_environment(runtime)
    requests = [{'id': action, 'action': action, 'latex': r'\frac{x^2+1}{x-3}'} for action in ('preview', 'word')]
    payload = ''.join(json.dumps(request) + '\n' for request in requests)
    # A different cwd catches accidentally relying on the development project.
    with tempfile.TemporaryDirectory(prefix='mathflow-bundle-check-') as folder:
        subprocess.run([str(python), '-I', '-B', '-c', IMPORT_PROBE], cwd=folder, env=env, check=True, timeout=180)
        result = subprocess.run([str(python), '-s', '-B', '-u', str(core / 'recognition_worker.py')],
                                cwd=folder, env=env, input=payload, encoding='utf-8', errors='replace',
                                capture_output=True, timeout=120, check=True)
        try:
            verify_replies(result.stdout)
        except Exception as exc:
            raise RuntimeError(f'Bundled worker failed: {exc}\n{result.stderr[-4000:]}') from exc
    print('Bundled worker: preview and editable Word fraction OK:', bundle)


MODEL_NAMES = frozenset({'PP-FormulaNet-S', 'PP-FormulaNet_plus-S', 'PP-FormulaNet_plus-M', 'PP-FormulaNet_plus-L', 'UniMERNet'})


def verify_model(bundle, model, image):
    """Real model inference with the packaged worker; may use/download model cache."""
    if model not in MODEL_NAMES:
        raise ValueError('Unknown model: ' + model)
    from PIL import Image, ImageOps
    with Image.open(image) as source:
        rgb = ImageOps.exif_transpose(source).convert('RGB')
        rgb.thumbnail((2400, 2400))
        out = io.BytesIO()
        rgb.save(out, 'JPEG', quality=90)
    bundle = bundle.resolve()
    runtime, core = bundle / 'python', bundle / 'core'
    env = isolated_environment(runtime)
    env.update(MATHFLOW_DESKTOP='1', MATHFLOW_MODEL=model, MATHFLOW_CPU_THREADS='4')
    req = {'id': 'model-smoke', 'action': 'recognize-photo',
           'image': base64.b64encode(out.getvalue()).decode('ascii')}
    with tempfile.TemporaryDirectory(prefix='mathflow-model-check-') as folder:
        result = subprocess.run([str(runtime / 'python.exe'), '-s', '-B', '-u', str(core / 'recognition_worker.py')],
                                cwd=folder, env=env, input=json.dumps(req)+'\n', encoding='utf-8',
                                errors='replace', capture_output=True, check=True, timeout=900)
    print(result.stderr[-4000:], file=sys.stderr)
    replies = [json.loads(line[len('MATHFLOW:'):]) for line in result.stdout.splitlines() if line.startswith('MATHFLOW:')]
    reply = replies[0] if len(replies) == 1 else {}
    if reply.get('id') != 'model-smoke' or reply.get('error') or not reply.get('result', {}).get('latex', '').strip():
        raise RuntimeError(f'Real model smoke failed: {reply.get("error", "missing or empty reply")}')
    print('Bundled model inference OK:', model, reply['result'])
    print('Inspect the recognized LaTeX for correctness; a nonempty reply does not prove accuracy.')


def copy_desktop_assets(root, core):
    """Copy only the desktop workspace assets. Never copy maps, legacy pages or data."""
    assets = json.loads((root / 'desktop-assets.json').read_text(encoding='utf-8'))
    import re
    if not isinstance(assets, list) or len(assets) != len(set(assets)) or 'ink.html' not in assets:
        raise RuntimeError('Invalid desktop assets manifest')
    for name in assets:
        if not isinstance(name, str) or not re.fullmatch(r'(?:ink\.html|[a-z-]+\.css|dist/[a-z-]+\.js)', name):
            raise RuntimeError('Invalid desktop asset: ' + str(name))
        source = root / 'public' / name
        if not source.is_file() or source.is_symlink() or not source.resolve().is_relative_to((root / 'public').resolve()):
            raise RuntimeError('Missing or unsafe desktop asset: ' + name)
        dest = core / 'public' / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, dest)


def main():
    if sys.platform != 'win32' or sys.version_info[:2] != (3, 12) or struct.calcsize('P') != 8:
        raise SystemExit('Run using 64-bit Python 3.12 on Windows.')
    if len(sys.argv) == 3 and sys.argv[1] == '--verify':
        verify_bundle(Path(sys.argv[2]))
        return
    if len(sys.argv) == 5 and sys.argv[1] == '--verify-model':
        verify_model(Path(sys.argv[2]), sys.argv[3], Path(sys.argv[4]))
        return
    full = sys.argv[1:] == ['--full']
    if len(sys.argv) != 1 and not full:
        raise SystemExit('Usage: stage.py [--full | --verify resources-directory | --verify-model resources-directory model image]')
    if sys.prefix == sys.base_prefix:
        raise SystemExit('Run with the project .venv Python, not the system Python.')
    base = Path(sys.base_prefix)
    packages = Path(sys.prefix) / 'Lib' / 'site-packages'
    for required in REQUIRED:
        if not (packages / required).exists():
            raise SystemExit(f'Missing {required}; install the MathFlow dependencies in .venv first.')
    if not (base / 'python312.dll').exists() or not (base / 'Lib').is_dir():
        raise SystemExit('A full official CPython Windows installation is required for building.')
    # Refuse external editable paths instead of silently producing a broken bundle.
    for pth in packages.glob('*.pth'):
        for line in pth.read_text(encoding='utf-8-sig', errors='replace').splitlines():
            line = line.strip()
            if '__editable__' in line or (line and not line.startswith(('#', 'import ')) and Path(line).is_absolute()):
                raise SystemExit(f'Non-portable package in {pth.name}: {line}')
    if STAGE.exists():
        shutil.rmtree(STAGE)
    runtime, core = STAGE / 'python', STAGE / 'core'
    runtime.mkdir(parents=True)
    core.mkdir()
    for item in base.iterdir():
        if item.is_file() and (item.suffix.lower() == '.dll' or item.name.lower() in {'python.exe', 'pythonw.exe', 'license.txt', 'news.txt'}):
            shutil.copy2(item, runtime / item.name)
    shutil.copytree(base / 'Lib', runtime / 'Lib', ignore=shutil.ignore_patterns('site-packages', '__pycache__'))
    shutil.copytree(base / 'DLLs', runtime / 'DLLs')
    shutil.copytree(packages, runtime / 'Lib' / 'site-packages', ignore=shutil.ignore_patterns('__pycache__'))
    report = cleanup(runtime, full=full)
    write_report(report, STAGE / 'python-size-report.json')
    for name in CORE_FILES:
        shutil.copy2(ROOT / name, core / name)
    # Only the compiled/public interface is needed; no root .env, model cache or personal files.
    copy_desktop_assets(ROOT, core)
    verify_bundle(STAGE)
    # Names and versions only: avoid pip freeze local file paths and credentials.
    from importlib.metadata import distributions
    inventory = sorted({f'{d.metadata["Name"]}=={d.version}' for d in distributions(path=[str(runtime / 'Lib' / 'site-packages')]) if d.metadata['Name']}, key=str.lower)
    (STAGE / 'python-packages.txt').write_text('\n'.join(inventory) + '\n', encoding='utf-8')
    print('Windows runtime staged successfully:', STAGE)


if __name__ == '__main__':
    main()
