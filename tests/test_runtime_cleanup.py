import tempfile
import unittest
from pathlib import Path
from desktop.runtime_cleanup import cleanup, choose_removals


class RuntimeCleanupTests(unittest.TestCase):
    def test_protects_transitive_dependencies(self):
        owners = {name: {name} for name in ('paddle', 'pip-audit', 'cachecontrol', 'pytest')}
        deps = {'paddle': {'pip-audit'}, 'pip-audit': {'cachecontrol'}, 'cachecontrol': set(), 'pytest': set()}
        self.assertEqual(choose_removals(owners, deps), {'pytest'})

    def test_shared_files_are_retained(self):
        self.assertEqual(choose_removals({'paddle': {'shared'}, 'pip-audit': {'shared'}},
                                         {'paddle': set(), 'pip-audit': set()}), set())

    def test_missing_records_disables_package_pruning(self):
        self.assertEqual(choose_removals({'paddle': None, 'pip-audit': {'owned'}},
                                         {'paddle': set(), 'pip-audit': set()}), set())

    def test_staged_cleanup_and_full_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            runtime = Path(tmp) / 'python'
            site = runtime / 'Lib/site-packages'
            site.mkdir(parents=True)
            testdir = runtime / 'Lib/test'
            testdir.mkdir()
            (testdir / 'example.py').write_bytes(b'123456789')
            # Real dist-info metadata, synthetic packages.
            for name, module, req in [('paddlepaddle', 'paddle', ''), ('pip-audit', 'pip_audit', '')]:
                d = site / (module + '-1.0.dist-info')
                d.mkdir()
                (site / (module+'.py')).write_text('data = 1\n')
                (d / 'METADATA').write_text(f'Metadata-Version: 2.1\nName: {name}\nVersion: 1.0\n{req}')
                (d / 'RECORD').write_text(f'{module}.py,,\n{d.name}/METADATA,,\n{d.name}/RECORD,,\n')
            full = cleanup(runtime, full=True)
            self.assertEqual(full['savedBytes'], 0)
            self.assertTrue(testdir.is_dir())
            report = cleanup(runtime)
            self.assertGreater(report['savedBytes'], 9)
            self.assertFalse(testdir.exists())
            self.assertFalse((site / 'pip_audit.py').exists())
            self.assertTrue((site / 'paddle.py').exists())
            self.assertEqual(report['savedBytes'], sum(x['bytes'] for x in report['removed']))

    def test_unlisted_data_is_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            runtime = Path(tmp) / 'python'
            site = runtime / 'Lib/site-packages'
            site.mkdir(parents=True)
            (site / 'unknown.dll').write_bytes(b'not a real dll')
            self.assertEqual(cleanup(runtime)['savedBytes'], 0)
            self.assertTrue((site / 'unknown.dll').exists())


if __name__ == '__main__':
    unittest.main()
