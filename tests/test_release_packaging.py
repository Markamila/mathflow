"""Unit checks for the build-time worker verification (no Windows runtime needed)."""
import base64
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from desktop.stage import isolated_environment, verify_replies
from word_export import docx_from_mathml

MATHML = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mi>x</mi><mn>3</mn></mfrac></math>'


def worker_line(id, result):
    return 'MATHFLOW:' + json.dumps({'id': id, 'result': result})


def valid_lines():
    return [worker_line('preview', {'mathml': MATHML}),
            worker_line('word', {'docx': base64.b64encode(docx_from_mathml(MATHML)).decode('ascii')})]


class ReleasePackagingTests(unittest.TestCase):
    def test_accepts_real_editable_word_fraction(self):
        verify_replies('\n'.join(['diagnostic', *valid_lines()]))

    def test_missing_or_duplicate_reply_fails(self):
        for lines in [valid_lines()[:1], valid_lines() + valid_lines()[:1]]:
            with self.assertRaises(RuntimeError):
                verify_replies('\n'.join(lines))

    def test_worker_error_fails(self):
        with self.assertRaisesRegex(RuntimeError, 'missing library'):
            verify_replies('MATHFLOW:' + json.dumps({'id': 'preview', 'error': 'missing library'}))

    def test_plain_formula_cannot_pass_fraction_check(self):
        plain = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>'
        lines = [valid_lines()[0], worker_line('word', {'docx': base64.b64encode(docx_from_mathml(plain)).decode('ascii')})]
        with self.assertRaisesRegex(RuntimeError, 'editable fraction'):
            verify_replies('\n'.join(lines))

    def test_isolated_environment_removes_dev_settings(self):
        with patch.dict(os.environ, {'PATH': 'dev-only', 'PYTHONPATH': 'dev-only', 'PYTHONHOME': 'dev-only',
                                     'MATHFLOW_MODEL': 'dev-only', 'VIRTUAL_ENV': 'dev-only',
                                     'GOOGLE_CLIENT_SECRET': 'dev-only'}, clear=True):
            env = isolated_environment(Path('portable-python'))
        self.assertNotIn('dev-only', str(env))
        self.assertEqual(env['PYTHONNOUSERSITE'], '1')


if __name__ == '__main__':
    unittest.main()
