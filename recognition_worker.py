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

def recognize(request):
    global model
    image = prepare_photo(request) if request.get('action') == 'recognize-photo' else rasterize(request)
    if model is None:
        from paddleocr import FormulaRecognition
        model = FormulaRecognition(model_name='PP-FormulaNet-S',device='cpu',cpu_threads=max(1, min(4, int(os.environ.get("MATHFLOW_CPU_THREADS", "4")))))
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

def recognize_text(request):
    global text_model, text_lang
    from paddleocr import PaddleOCR
    lang=request.get('lang','ru')
    image=prepare_photo(request)
    if text_model is None or text_lang!=lang:
        text_model=None
        text_model=PaddleOCR(lang=lang,device='cpu',cpu_threads=max(1, min(4, int(os.environ.get("MATHFLOW_CPU_THREADS", "4")))),use_doc_orientation_classify=False,use_doc_unwarping=False,use_textline_orientation=False)
        text_lang=lang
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
                if request['action'] in ('recognize','recognize-photo'):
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
