import io,zipfile,unittest,xml.etree.ElementTree as ET
from word_export import docx_from_paragraphs,W,M,ML

class MixedWordTests(unittest.TestCase):
    def test_mixed_equations_and_text(self):
        p=[{'style':'title','parts':[{'kind':'text','value':'Алгебра'}]},{'style':'body','parts':[{'kind':'text','value':'Решите '},{'kind':'math','value':'x'},{'kind':'text','value':' сегодня\nЗавтра'}]},{'style':'formula','parts':[{'kind':'math','value':'x'}]}]
        doc=docx_from_paragraphs(p,lambda _:f'<math xmlns="{ML}"><mfrac><mn>1</mn><mi>x</mi></mfrac></math>')
        with zipfile.ZipFile(io.BytesIO(doc)) as z:
            self.assertIsNone(z.testzip());root=ET.fromstring(z.read('word/document.xml'))
        ns={'w':W,'m':M};paragraphs=root.findall('./w:body/w:p',ns)
        self.assertEqual(len(paragraphs),3)
        self.assertEqual(paragraphs[0].find('.//w:t',ns).text,'Алгебра')
        self.assertIsNotNone(paragraphs[1].find('m:oMath/m:f',ns))
        self.assertIsNotNone(paragraphs[1].find('.//w:br',ns))
        self.assertIsNotNone(paragraphs[2].find('m:oMathPara/m:oMath/m:f',ns))
    def test_invalid_equation_reports_paragraph(self):
        with self.assertRaisesRegex(ValueError,'Абзац 1'):
            docx_from_paragraphs([{'style':'formula','parts':[{'kind':'math','value':'bad'}]}],lambda _: '<bad/>')
