import unittest
from PIL import ImageOps
from recognition_worker import rasterize_normalized

class NormalizedInkTests(unittest.TestCase):
    def test_translation_and_scale(self):
        strokes=[{'x':[10,50], 'y':[10,70], 'width':2}, {'x':[60,70], 'y':[15,25], 'width':2}]
        img=rasterize_normalized({'strokes':strokes})
        transformed=[{'x':[x*2+100 for x in s['x']], 'y':[y*2+20 for y in s['y']], 'width':s['width']*2} for s in strokes]
        other=rasterize_normalized({'strokes':transformed})
        self.assertEqual(img.size,other.size)
        self.assertEqual(img.tobytes(),other.tobytes())
    def test_bounded_and_white_margin(self):
        img=rasterize_normalized({'strokes':[{'x':[0,4000], 'y':[0,4000], 'width':2}]})
        self.assertLessEqual(img.width,769)
        self.assertLessEqual(img.height,193)
        self.assertEqual(img.getpixel((0,0)),(255,255,255))
        self.assertLess(img.convert('L').getextrema()[0],100)
    def test_single_point(self):
        img=rasterize_normalized({'strokes':[{'x':[10],'y':[10]}]})
        self.assertIsNotNone(ImageOps.invert(img.convert('L')).getbbox())
