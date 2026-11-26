import io
import unittest
import zipfile
import xml.etree.ElementTree as ET
from word_export import docx_from_mathml, M, W, ML

NS = {'m': M, 'w': W}

def document(expr):
    data=docx_from_mathml(f'<math xmlns="{ML}">{expr}</math>')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        assert archive.testzip() is None
        assert not any('media/' in name for name in archive.namelist())
        return ET.fromstring(archive.read('word/document.xml'))

class WordExportTests(unittest.TestCase):
    def test_fraction_power_root(self):
        root=document('<mfrac><msup><mi>x</mi><mn>2</mn></msup><msqrt><mi>y</mi></msqrt></mfrac>')
        self.assertIsNotNone(root.find('.//m:oMath/m:f/m:num/m:sSup',NS))
        self.assertIsNotNone(root.find('.//m:f/m:den/m:rad',NS))
        self.assertIsNotNone(root.find('.//m:rad/m:radPr/m:degHide',NS))
    def test_scripts(self):
        root=document('<msubsup><mi>x</mi><mn>1</mn><mn>2</mn></msubsup>')
        self.assertEqual(root.find('.//m:sSubSup/m:sub/m:r/m:t',NS).text,'1')
        self.assertEqual(root.find('.//m:sSubSup/m:sup/m:r/m:t',NS).text,'2')
    def test_matrix(self):
        root=document('<mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd><mtd><mn>4</mn></mtd></mtr></mtable>')
        self.assertEqual(len(root.findall('.//m:m/m:mr',NS)),2)
        self.assertEqual(len(root.findall('.//m:m/m:mr/m:e',NS)),4)
    def test_root_degree(self):
        root=document('<mroot><mi>x</mi><mn>3</mn></mroot>')
        self.assertEqual(root.find('.//m:rad/m:deg/m:r/m:t',NS).text,'3')
    def test_text_escaping(self):
        root=document('<mtext>А &amp; Б &lt; 3</mtext>')
        self.assertEqual(root.find('.//m:t',NS).text,'А & Б < 3')
    def test_unsupported(self):
        with self.assertRaises(ValueError): document('<mphantom><mi>x</mi></mphantom>')
    def test_empty(self):
        with self.assertRaises(ValueError): document('')
    def test_limits(self):
        root=document('<munder><mi>lim</mi><mrow><mi>x</mi><mo>→</mo><mn>0</mn></mrow></munder>')
        self.assertIsNotNone(root.find('.//m:limLow/m:lim',NS))
    def test_binomial(self):
        root=document('<mfrac linethickness="0"><mi>n</mi><mi>k</mi></mfrac>')
        self.assertEqual(root.find('.//m:fPr/m:type',NS).get('{'+M+'}val'),'noBar')

if __name__=='__main__': unittest.main()
