import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
import recognition_worker as worker


class DesktopModelTests(unittest.TestCase):
    def setUp(self):
        worker.model = worker.text_model = worker.text_lang = None

    def tearDown(self):
        worker.model = worker.text_model = worker.text_lang = None

    def test_configurable_model_and_reuse(self):
        ctor = Mock(return_value=object())
        with patch.dict(sys.modules, {'paddleocr': SimpleNamespace(FormulaRecognition=ctor)}), patch.dict(os.environ, {'MATHFLOW_DESKTOP': '1', 'MATHFLOW_MODEL': 'PP-FormulaNet_plus-M', 'MATHFLOW_CPU_THREADS': '4'}):
            self.assertEqual(worker.prepare_model(), {'ready': True})
            worker.prepare_model()
            ctor.assert_called_once_with(model_name='PP-FormulaNet_plus-M', device='cpu', cpu_threads=4)

    def test_desktop_drops_other_model_reference(self):
        formula, text = Mock(return_value=object()), Mock(return_value=object())
        with patch.dict(sys.modules, {'paddleocr': SimpleNamespace(FormulaRecognition=formula, PaddleOCR=text)}), patch.dict(os.environ, {'MATHFLOW_DESKTOP': '1'}):
            worker.prepare_model()
            worker.prepare_text('ru')
            self.assertIsNone(worker.model)
            self.assertEqual(worker.text_lang, 'ru')
            worker.prepare_model()
            self.assertIsNone(worker.text_model)
            self.assertIsNone(worker.text_lang)
