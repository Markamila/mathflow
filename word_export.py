"""Create a DOCX containing native OMML, never an image or plain LaTeX."""
import io
import zipfile
import xml.etree.ElementTree as ET

M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
ML = 'http://www.w3.org/1998/Math/MathML'
ET.register_namespace('m', M)
ET.register_namespace('w', W)


def m(tag, parent=None, value=None):
    el = ET.Element(f'{{{M}}}{tag}') if parent is None else ET.SubElement(parent, f'{{{M}}}{tag}')
    if value is not None:
        el.set(f'{{{M}}}val', value)
    return el


def run(parent, text, upright=False):
    if not text:
        return
    r = m('r', parent)
    if upright:
        m('sty', m('rPr', r), 'p')
    t = m('t', r)
    t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')
    t.text = text


def convert_mathml(xml):
    source = ET.fromstring(xml)
    if source.tag != f'{{{ML}}}math':
        raise ValueError('Ожидается MathML.')
    result = m('oMath')
    count = 0

    def emit(node, parent, depth=0):
        nonlocal count
        count += 1
        if depth > 100 or count > 10000:
            raise ValueError('Слишком сложная формула для Word.')
        if not node.tag.startswith('{'+ML+'}'):
            raise ValueError('Некорректный элемент MathML.')
        tag = node.tag.split('}', 1)[1]
        children = list(node)
        def part(target, name, child):
            emit(child, m(name, target), depth+1)
        def arity(n):
            if len(children) != n:
                raise ValueError('Некорректная структура: '+tag)
        if tag in ('math','mrow','mstyle','mtd'):
            for child in children:
                emit(child, parent, depth+1)
        elif tag == 'semantics':
            if children:
                emit(children[0], parent, depth+1)
        elif tag in ('mi','mn','mo','mtext'):
            if children:
                raise ValueError('Некорректный текстовый элемент.')
            text = node.text or ''
            variant = node.get('mathvariant')
            if variant not in (None,'normal','italic'):
                raise ValueError('Этот стиль математического символа пока не поддерживается в Word: '+variant)
            run(parent, text, tag in ('mn','mo','mtext') or variant=='normal' or (tag=='mi' and len(text)>1 and variant!='italic'))
        elif tag == 'mspace':
            run(parent, ' ', True)
        elif tag == 'mfrac':
            arity(2)
            f = m('f', parent)
            thickness = node.get('linethickness')
            if thickness in ('0','0px','0pt','0em'):
                m('type', m('fPr', f), 'noBar')
            elif node.get('bevelled') == 'true':
                m('type', m('fPr', f), 'skw')
            part(f,'num',children[0]); part(f,'den',children[1])
        elif tag in ('msup','msub','msubsup'):
            names = {'msup':('sSup','e','sup'), 'msub':('sSub','e','sub'), 'msubsup':('sSubSup','e','sub','sup')}[tag]
            arity(len(names)-1)
            s = m(names[0],parent)
            for name, child in zip(names[1:], children):
                part(s,name,child)
        elif tag in ('msqrt','mroot'):
            r = m('rad',parent)
            if tag == 'msqrt':
                m('degHide',m('radPr',r),'1')
                m('deg',r)
                e = m('e',r)
                for child in children: emit(child,e,depth+1)
            else:
                arity(2)
                part(r,'deg',children[1]); part(r,'e',children[0])
        elif tag in ('munder','mover','munderover'):
            arity(3 if tag=='munderover' else 2)
            if tag=='mover' and node.get('accent')=='true':
                a=m('acc',parent)
                m('chr',m('accPr',a),''.join(children[1].itertext()))
                part(a,'e',children[0])
            elif tag=='munder' and node.get('accentunder')=='true':
                if ''.join(children[1].itertext()) not in ('_', '¯', '‾', '̲'):
                    raise ValueError('Нижний акцент пока не поддерживается.')
                a=m('bar',parent); m('pos',m('barPr',a),'bot'); part(a,'e',children[0])
            else:
                outer=m('limLow' if tag=='munder' else 'limUpp',parent)
                if tag=='munderover':
                    inner=m('limLow',m('e',outer))
                    part(inner,'e',children[0]); part(inner,'lim',children[1]); part(outer,'lim',children[2])
                else:
                    part(outer,'e',children[0]); part(outer,'lim',children[1])
        elif tag == 'mfenced':
            d=m('d',parent); p=m('dPr',d)
            m('begChr',p,node.get('open','(')); m('endChr',p,node.get('close',')'))
            separators=node.get('separators',',').replace(' ','')
            e=m('e',d)
            for i,child in enumerate(children):
                if i and separators: run(e,separators[min(i-1,len(separators)-1)],True)
                emit(child,e,depth+1)
        elif tag == 'mtable':
            if not children or any(row.tag != f'{{{ML}}}mtr' for row in children):
                raise ValueError('Некорректная матрица.')
            cols=max(len(row) for row in children)
            if not cols or len(children)*cols>1000:
                raise ValueError('Некорректный размер матрицы.')
            matrix=m('m',parent)
            for row in children:
                r=m('mr',matrix)
                for cell in row:
                    if cell.tag != f'{{{ML}}}mtd': raise ValueError('Некорректная ячейка матрицы.')
                    emit(cell,m('e',r),depth+1)
                for _ in range(cols-len(row)): m('e',r)
        else:
            raise ValueError('Элемент '+tag+' пока не поддерживается при экспорте в Word. Используй копирование LaTeX.')
    emit(source,result)
    if not len(result): raise ValueError('Пустая формула.')
    return result


def docx_from_mathml(xml):
    return docx_from_mathml_list([xml])


def docx_from_mathml_list(expressions):
    if not 1 <= len(expressions) <= 50:
        raise ValueError("Добавь от 1 до 50 формул.")
    # Use the standard OOXML package; no external Word installation is needed.
    doc = ET.Element(f'{{{W}}}document')
    body = ET.SubElement(doc,f'{{{W}}}body')
    for index, xml in enumerate(expressions, 1):
        try:
            equation = convert_mathml(xml)
        except ValueError as exc:
            raise ValueError(f'Формула {index}: {exc}') from exc
        para = ET.SubElement(body,f'{{{W}}}p')
        mathpara=m('oMathPara',para)
        mathpara.append(equation)
    return package_document(doc, body)


def package_document(doc, body):
    sect=ET.SubElement(body,f'{{{W}}}sectPr')
    size=ET.SubElement(sect,f'{{{W}}}pgSz'); size.set(f'{{{W}}}w','11906'); size.set(f'{{{W}}}h','16838')
    content_types='''<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'''
    rels='''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',content_types)
        z.writestr('_rels/.rels',rels)
        z.writestr('word/document.xml',ET.tostring(doc,encoding='utf-8',xml_declaration=True))
    return out.getvalue()



def docx_from_paragraphs(paragraphs, latex_to_mathml):
    """Mixed text and inline/display native equations; explicit order."""
    doc=ET.Element(f'{{{W}}}document')
    body=ET.SubElement(doc,f'{{{W}}}body')
    def w(tag,parent,**attrs):
        return ET.SubElement(parent,f'{{{W}}}{tag}',{f'{{{W}}}{k}':v for k,v in attrs.items()})
    for index, paragraph in enumerate(paragraphs, 1):
        para=w('p',body)
        style=paragraph['style']
        props=w('pPr',para)
        w('spacing',props,after='160')
        if style in ('title','formula'):w('jc',props,val='center')
        if style in ('title','heading'):w('keepNext',props)
        for part in paragraph['parts']:
            if part['kind']=='math':
                try: equation=convert_mathml(latex_to_mathml(part['value']))
                except Exception as exc:raise ValueError(f'Абзац {index}: {exc}') from exc
                if style=='formula':m('oMathPara',para).append(equation)
                else:para.append(equation)
            else:
                r=w('r',para);rp=w('rPr',r)
                if style in ('title','heading'):w('b',rp)
                w('sz',rp,val={'title':'36','heading':'28'}.get(style,'24'))
                for j,line in enumerate(part['value'].split('\n')):
                    if j:w('br',r)
                    t=w('t',r);t.set('{http://www.w3.org/XML/1998/namespace}space','preserve');t.text=line
    return package_document(doc,body)
