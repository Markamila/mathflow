import io, unittest, zipfile, xml.etree.ElementTree as ET
from word_export import docx_from_mathml_list, M, W, ML

class WordCollectionTests(unittest.TestCase):
    def test_separate_equations_in_order(self):
        data=docx_from_mathml_list([f'<math xmlns="{ML}"><mi>x</mi></math>', f'<math xmlns="{ML}"><mfrac><mn>1</mn><mi>y</mi></mfrac></math>'])
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIsNone(z.testzip())
            root=ET.fromstring(z.read('word/document.xml'))
        ns={'m':M,'w':W}
        eq=root.findall('./w:body/w:p/m:oMathPara/m:oMath',ns)
        self.assertEqual(len(eq),2)
        self.assertEqual(eq[0].find('.//m:t',ns).text,'x')
        self.assertIsNotNone(eq[1].find('m:f',ns))
    def test_reports_index(self):
        with self.assertRaisesRegex(ValueError,'Формула 2'):
            docx_from_mathml_list([f'<math xmlns="{ML}"><mi>x</mi></math>', f'<math xmlns="{ML}"><mphantom/></math>'])
    def test_reject_empty_list(self):
        with self.assertRaises(ValueError):docx_from_mathml_list([])
