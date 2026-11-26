import base64
import io
import unittest
from PIL import Image, ImageDraw
from recognition_worker import prepare_photo

class PhotoTests(unittest.TestCase):
    def payload(self, size=(100,60), blank=False, format='JPEG'):
        image=Image.new('RGB',size,'white')
        if not blank:
            ImageDraw.Draw(image).line((10,10,30,30),fill='black',width=3)
        out=io.BytesIO();image.save(out,format=format)
        return {'image':base64.b64encode(out.getvalue()).decode('ascii')}
    def test_preprocess(self):
        image=prepare_photo(self.payload())
        self.assertEqual(image.size,(148,108))
        self.assertEqual(image.mode,'RGB')
        self.assertEqual(image.getpixel((0,0)),(255,255,255))
        self.assertLess(image.getpixel((34,34))[0],50)
    def test_blank(self):
        with self.assertRaises(ValueError):prepare_photo(self.payload(blank=True))
    def test_dimensions(self):
        with self.assertRaises(ValueError):prepare_photo(self.payload(size=(2401,60)))
    def test_format(self):
        with self.assertRaises(ValueError):prepare_photo(self.payload(format='PNG'))
    def test_bad_data(self):
        with self.assertRaises(Exception):prepare_photo({'image':'not base64'})
