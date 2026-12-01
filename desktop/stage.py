"""Build-time only: assemble an independent Windows Python runtime from the tested venv."""
import os
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAGE = ROOT / 'desktop' / 'stage'


def main():
    if sys.platform != 'win32' or sys.version_info[:2] != (3, 12) or struct.calcsize('P') != 8:
        raise SystemExit('Run using 64-bit Python 3.12 on Windows.')
    if sys.prefix == sys.base_prefix:
        raise SystemExit('Run with the project .venv Python, not the system Python.')
    base = Path(sys.base_prefix)
    packages = Path(sys.prefix) / 'Lib' / 'site-packages'
    for required in ['paddle', 'paddleocr', 'paddlex', 'PIL', 'latex2mathml']:
        if not (packages / required).exists():
            raise SystemExit(f'Missing {required}; install requirements.txt in .venv first.')
    if not (base / 'python312.dll').exists() or not (base / 'Lib').is_dir():
        raise SystemExit('A full official CPython Windows installation is required for building.')
    if STAGE.exists():
        shutil.rmtree(STAGE)
    runtime = STAGE / 'python'
    core = STAGE / 'core'
    runtime.mkdir(parents=True)
    core.mkdir()
    for item in base.iterdir():
        if item.is_file() and (item.suffix.lower() == '.dll' or item.name.lower() in {'python.exe', 'pythonw.exe', 'license.txt', 'news.txt'}):
            shutil.copy2(item, runtime / item.name)
    shutil.copytree(base / 'Lib', runtime / 'Lib', ignore=shutil.ignore_patterns('site-packages', '__pycache__'))
    shutil.copytree(base / 'DLLs', runtime / 'DLLs')
    shutil.copytree(packages, runtime / 'Lib' / 'site-packages', ignore=shutil.ignore_patterns('__pycache__'))
    # Editable packages and absolute paths make a portable bundle non-reproducible.
    for pth in (runtime / 'Lib' / 'site-packages').glob('*.pth'):
        for line in pth.read_text(encoding='utf-8-sig', errors='replace').splitlines():
            line = line.strip()
            if line and not line.startswith(('#', 'import ')) and Path(line).is_absolute():
                raise SystemExit(f'Non-portable path in {pth.name}: {line}')
            if '__editable__' in line:
                raise SystemExit(f'Editable package in {pth.name}; use a normal package install.')
    for name in ('server.mjs', 'auth.mjs', 'recognition.mjs', 'model-progress.mjs', 'recognition_worker.py', 'word_export.py'):
        shutil.copy2(ROOT / name, core / name)
    shutil.copytree(ROOT / 'public', core / 'public')
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith('PYTHON')}
    env.update(PYTHONHOME=str(runtime), PYTHONNOUSERSITE='1', PYTHONUTF8='1', PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK='True')
    # Do not download weights during packaging. Verify imports from the staged runtime.
    subprocess.run([str(runtime / 'python.exe'), '-c', 'import sys, pathlib; import paddle, paddleocr, paddlex, PIL, latex2mathml; print(sys.executable); assert pathlib.Path(paddle.__file__).is_relative_to(pathlib.Path(sys.prefix)); print("Bundled imports OK")'], cwd=core, env=env, check=True)
    subprocess.run([str(runtime / 'python.exe'), '-m', 'py_compile', str(core / 'recognition_worker.py')], cwd=core, env=env, check=True)
    with (STAGE / 'python-packages.txt').open('w', encoding='utf-8') as out:
        subprocess.run([sys.executable, '-m', 'pip', 'freeze'], stdout=out, check=True, text=True)
    print('Windows runtime staged successfully:', STAGE)


if __name__ == '__main__':
    main()
