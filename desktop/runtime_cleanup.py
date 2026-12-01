"""Conservative cleanup of a *staged* Python distribution (never the source venv)."""
from importlib.metadata import distributions
from pathlib import Path
import json
import re

# Known maintenance tools, not a blanket removal of optional OCR dependencies.
# Every dependency of a retained distribution is protected, including optional
# and platform-specific requirements (intentionally conservative).
MAINTENANCE = frozenset({
    'pip-audit', 'pip-api', 'pip-requirements-parser', 'cyclonedx-python-lib',
    'packageurl-python', 'license-expression', 'boolean-py', 'py-serializable',
    'cachecontrol', 'pytest', 'pluggy', 'iniconfig',
})
STDLIB_TEST_DIRS = ('test', 'idlelib/idle_test', 'turtledemo')


def canonical(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def size_of(path):
    return sum(p.stat().st_size for p in path.rglob('*') if p.is_file()) if path.is_dir() else path.stat().st_size


def contained_files(dist, site):
    """Return local RECORD file paths; missing/incomplete records block pruning."""
    if not dist.files:
        return None
    paths = set()
    for entry in dist.files:
        raw = Path(dist.locate_file(entry))
        resolved = raw.resolve()
        if not resolved.is_relative_to(site):
            # Scripts outside site-packages aren't copied by stage.py.
            continue
        if raw.is_symlink() or resolved.is_dir():
            return None
        paths.add(resolved)
    return paths or None


def choose_removals(metadata, requirements):
    """Pure dependency protection; metadata maps names to owned file sets or None."""
    # No deletion if any retained package has unknown file ownership.
    if any(paths is None for paths in metadata.values()):
        return set()
    candidates = set(metadata) & MAINTENANCE
    # Shared namespace files must never be removed. A shared file with a
    # candidate also prevents deleting that candidate's metadata.
    owners = {}
    for name, paths in metadata.items():
        for path in paths:
            owners.setdefault(path, set()).add(name)
    candidates -= {name for names in owners.values() if len(names) > 1 for name in names}
    while True:
        protected = set().union(*(requirements[name] for name in metadata if name not in candidates))
        reduced = candidates - protected
        if reduced == candidates:
            return reduced
        candidates = reduced


def cleanup(runtime, full=False):
    """Return measured bytes and removed components. Only called on stage/python."""
    runtime = Path(runtime).resolve()
    site = runtime / 'Lib' / 'site-packages'
    if not site.is_dir():
        raise ValueError('Expected staged Lib/site-packages')
    before = size_of(runtime)
    removed = []
    warnings = []
    if not full:
        # Standard-library test/demo trees only; leave Tcl/Tk, pip, setuptools,
        # native DLLs, headers, all OCR dependencies and package data alone.
        import shutil
        for name in STDLIB_TEST_DIRS:
            folder = runtime / 'Lib' / name
            if folder.is_dir() and not folder.is_symlink() and folder.resolve().is_relative_to(runtime):
                n = size_of(folder)
                shutil.rmtree(folder)
                removed.append({'name': 'stdlib/' + name, 'bytes': n})
        try:
            from packaging.requirements import Requirement
            metadata, requirements = {}, {}
            for dist in distributions(path=[str(site)]):
                name = canonical(dist.metadata['Name'])
                if name in metadata:
                    raise ValueError('Duplicate metadata: ' + name)
                metadata[name] = contained_files(dist, site)
                requirements[name] = {canonical(Requirement(req).name) for req in dist.requires or []}
            if any(paths is None for paths in metadata.values()):
                warnings.append('Incomplete package file inventory; maintenance packages retained.')
            candidates = choose_removals(metadata, requirements)
        except Exception as exc:
            warnings.append(f'Package metadata analysis skipped: {type(exc).__name__}: {exc}')
            candidates = set()
        for name in sorted(candidates):
            n = 0
            parents = set()
            for file in metadata[name]:
                if file.is_file():
                    n += file.stat().st_size
                    file.unlink()
                    parents.add(file.parent)
            # Remove empty directories, never other packages' files.
            for parent in sorted(parents, key=lambda p: len(p.parts), reverse=True):
                while parent != site and parent.is_relative_to(site):
                    try:
                        parent.rmdir()
                    except OSError:
                        break
                    parent = parent.parent
            removed.append({'name': name, 'bytes': n})
    after = size_of(runtime)
    largest = sorted(({'name': p.name, 'bytes': size_of(p)} for p in site.iterdir()),
                     key=lambda row: row['bytes'], reverse=True)[:20]
    return {'profile': 'full' if full else 'lean', 'beforeBytes': before,
            'afterBytes': after, 'savedBytes': before - after,
            'removed': removed, 'warnings': warnings, 'largestSiteEntries': largest}


def write_report(report, destination):
    Path(destination).write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    mib = 1024 ** 2
    print(f"Python stage ({report['profile']}): {report['beforeBytes']/mib:.2f} -> {report['afterBytes']/mib:.2f} MiB; saved {report['savedBytes']/mib:.2f} MiB (uncompressed)")
    for item in report['removed']:
        print(f"  removed {item['name']}: {item['bytes']/mib:.2f} MiB")
    for warning in report['warnings']:
        print('  WARNING:', warning)
    print('Size report:', destination)
