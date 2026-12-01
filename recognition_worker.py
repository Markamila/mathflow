"""Local CPU recognition worker. JSON requests on stdin; tagged replies on stdout."""
import json
import os
import io
import base64
import sys
import tempfile
from pathlib import Path
from contextlib import redirect_stdout
from time import perf_counter

model = None
text_model = None
text_lang = None


def rasterize(request):
    from PIL import Image, ImageDraw
    points = [(x, y) for s in request['strokes'] for x, y in zip(s['x'], s['y'])]
    left, top = min(p[0] for p in points), min(p[1] for p in points)
    right, bottom = max(p[0] for p in points), max(p[1] for p in points)
    margin = 24
    image = Image.new('RGB', (max(1, int(right-left)+2*margin+2), max(1, int(bottom-top)+2*margin+2)), 'white')
    draw = ImageDraw.Draw(image)
    for s in request['strokes']:
        pts = [(round(x-left+margin), round(y-top+margin)) for x,y in zip(s['x'],s['y'])]
        width = s.get('width', 4)
        radius = width / 2
        if len(pts)>1:
            draw.line(pts, fill='black', width=width, joint='curve')
        for x,y in (pts[0],pts[-1]):
            draw.ellipse((x-radius,y-radius,x+radius,y+radius),fill='black')
    return image


def rasterize_normalized(request):
    """Alternative inference image; preserve layout, make fine lines more visible.

    The original rasterizer remains available for comparison. Uniform scaling
    preserves relative positions of numerator, denominator, scripts and dots.
    """
    from PIL import Image, ImageDraw
    from math import ceil
    strokes = request['strokes']
    points = [(x, y) for stroke in strokes for x, y in zip(stroke['x'], stroke['y'])]
    left, top = min(x for x, y in points), min(y for x, y in points)
    right, bottom = max(x for x, y in points), max(y for x, y in points)
    span_x, span_y = right-left, bottom-top
    # Fit an expression into a bounded rectangle without stretching its axes.
    scale = min(144/max(span_y, 1), 720/max(span_x, 1), 4.0)
    margin, aa = 24, 3
    width = ceil(span_x*scale) + 2*margin + 1
    height = ceil(span_y*scale) + 2*margin + 1
    image = Image.new('L', (width*aa, height*aa), 255)
    draw = ImageDraw.Draw(image)
    for stroke in strokes:
        pts = [(round(((x-left)*scale+margin)*aa), round(((y-top)*scale+margin)*aa))
               for x, y in zip(stroke['x'], stroke['y'])]
        # Reinforce very thin strokes, but limit heavy strokes so nearby
        # characters are less likely to merge after shrinking.
        pen_width = max(2.5, min(8.0, stroke.get('width', 4)*scale))
        pixels = round(pen_width*aa)
        if len(pts)>1:
            draw.line(pts, fill=0, width=pixels, joint='curve')
        radius = pixels/2
        for x, y in (pts[0], pts[-1]):
            draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=0)
    return image.resize((width, height), Image.Resampling.LANCZOS).convert('RGB')


def preview(latex):
    from latex2mathml.converter import convert
    return convert(latex)


def prepare_photo(request):
    from PIL import Image, ImageOps
    data = base64.b64decode(request['image'], validate=True)
    if len(data) > 6_000_000:
        raise ValueError('Слишком большое фото.')
    with Image.open(io.BytesIO(data)) as source:
        if source.format != 'JPEG' or max(source.size) > 2400:
            raise ValueError('Ожидается JPEG не более 2400 пикселей по длинной стороне.')
        if min(source.size) < 5:
            raise ValueError('Выдели формулу целиком.')
        gray = ImageOps.exif_transpose(source).convert('L')
        low, high = gray.getextrema()
        if high-low < 8:
            raise ValueError('Область почти однотонная. Выдели формулу.')
        gray = ImageOps.autocontrast(gray)
        return ImageOps.expand(gray, border=24, fill=255).convert('RGB')


def phase(name):
    print("MATHFLOW_PHASE:" + name, file=sys.stderr, flush=True)


def prepare_model():
    global model, text_model, text_lang
    if os.environ.get('MATHFLOW_DESKTOP') == '1' and text_model is not None:
        text_model = None
        text_lang = None
    if model is None:
        phase("loading")
        from paddleocr import FormulaRecognition
        model = FormulaRecognition(
            model_name=os.environ.get('MATHFLOW_MODEL', 'PP-FormulaNet-S'),
            device='cpu',
            cpu_threads=max(1, min(4, int(os.environ.get('MATHFLOW_CPU_THREADS', '4'))))
        )

    phase('ready')
    return {'ready': True}


def recognize(request):
    global model
    if request.get('action') == 'recognize-photo':
        image = prepare_photo(request)
    elif request.get('variant') == 'normalized':
        image = rasterize_normalized(request)
    else:
        image = rasterize(request)

    prepare_model()

    phase("recognizing")
    start = perf_counter()
    with tempfile.TemporaryDirectory(prefix='mathflow-') as folder:
        path = Path(folder)/'formula.png'
        image.save(path)
        result = next(iter(model.predict(input=str(path),batch_size=1)))
        data = result.json
        if callable(data):
            data = data()
        if isinstance(data,str):
            data = json.loads(data)
        latex = data.get('res',data).get('rec_formula')
        if not isinstance(latex,str) or not latex.strip():
            raise ValueError('Модель не распознала формулу.')
    reply = {'latex':latex,'seconds':round(perf_counter()-start,2)}
    try:
        reply['mathml'] = preview(latex)
    except Exception:
        reply['mathml'] = None
    return reply


def prepare_text(lang):
    global text_model, text_lang, model
    if os.environ.get('MATHFLOW_DESKTOP') == '1':
        model = None
    from paddleocr import PaddleOCR
    if text_model is None or text_lang != lang:
        text_model = None
        text_model = PaddleOCR(lang=lang,device='cpu',cpu_threads=max(1, min(4, int(os.environ.get("MATHFLOW_CPU_THREADS", "4")))),use_doc_orientation_classify=False,use_doc_unwarping=False,use_textline_orientation=False)
        text_lang = lang
    return {'ready': True}


def recognize_text(request):
    lang = request.get('lang','ru')
    image = prepare_photo(request)
    prepare_text(lang)
    with tempfile.TemporaryDirectory(prefix='mathflow-ocr-') as folder:
        path=Path(folder)/'text.png';image.save(path)
        result=next(iter(text_model.predict(str(path))))
        data=result.json
        if callable(data):data=data()
        if isinstance(data,str):data=json.loads(data)
        texts=data.get('res',data).get('rec_texts',[])
        if not texts:raise ValueError('Текст не распознан. Введите его вручную.')
        return {'text':'\n'.join(str(t) for t in texts)}


if __name__ == '__main__':
    for line in sys.stdin:
        request = {}
        try:
            request = json.loads(line)
            with redirect_stdout(sys.stderr):
                if request['action']=='prepare-model':
                    result=prepare_model()
                elif request['action']=='prepare-text':
                    result=prepare_text(request.get('lang','ru'))
                elif request['action'] in ('recognize','recognize-photo'):
                    result=recognize(request)
                elif request['action']=='recognize-text':
                    result=recognize_text(request)
                elif request['action']=='word-document':
                    from word_export import docx_from_paragraphs
                    result={'docx':base64.b64encode(docx_from_paragraphs(request['paragraphs'],preview)).decode('ascii')}
                elif request['action']=='preview':
                    result={'mathml':preview(request['latex'])}
                elif request['action']=='word':
                    from word_export import docx_from_mathml
                    result={'docx':base64.b64encode(docx_from_mathml(preview(request['latex']))).decode('ascii')}
                elif request['action']=='word-all':
                    from word_export import docx_from_mathml_list
                    expressions=[]
                    for i, latex in enumerate(request['formulas'], 1):
                        try:
                            expressions.append(preview(latex))
                        except Exception as exc:
                            raise ValueError(f'Формула {i}: {exc}') from exc
                    result={'docx':base64.b64encode(docx_from_mathml_list(expressions)).decode('ascii')}
                else:
                    raise ValueError('Неизвестное действие.')
            reply={'id':request['id'],'result':result}
        except Exception as exc:
            print(repr(exc),file=sys.stderr)
            reply={'id':request.get('id'),'error':f'Python: {exc}'}
        print('MATHFLOW:'+json.dumps(reply,ensure_ascii=True),flush=True)
