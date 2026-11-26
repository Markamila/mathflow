import unittest
from recognition_worker import rasterize

class RasterizeTests(unittest.TestCase):
    def test_thickness_changes_raster(self):
        def make(width):
            return rasterize({'strokes':[{'x':[10,50], 'y':[20,20], 'width':width}]})
        thin, thick = make(2), make(12)
        self.assertEqual(thin.size, thick.size)
        self.assertGreater(sum(p==(0,0,0) for p in thick.getdata()), sum(p==(0,0,0) for p in thin.getdata()))
    def test_old_strokes(self):
        result = rasterize({'strokes':[{'x':[1], 'y':[1]}]})
        self.assertEqual(result.getpixel((24,24)), (0,0,0))
