const get = (id) => document.getElementById(id);
const pad = get('pad'), ctx = pad.getContext('2d');
const status = get('status'), preview = get('preview'), latex = get('latex');
const pen = get('pen'), eraser = get('eraser'), undo = get('undo'), clear = get('clear');
const recognize = get('recognize'), latexGet = get('latex-get'), copy = get('copy');
const word = get('word');
let strokes = [], history = [], current = null, pointer = null, tool = 'pen', busy = false, configured = false;
let version = 0;
function update() { get('count').textContent = `Штрихов: ${strokes.length}`; undo.disabled = busy || !history.length; clear.disabled = busy || !strokes.length; pen.disabled = eraser.disabled = busy; recognize.disabled = busy || !configured || !strokes.length || pointer !== null; latexGet.disabled = busy || !configured || !latex.value.trim(); latex.disabled = busy; copy.disabled = busy || !latex.value.trim(); word.disabled = busy || !configured || !latex.value.trim(); }
function redraw() { ctx.clearRect(0, 0, pad.width, pad.height); ctx.strokeStyle = '#222c65'; ctx.fillStyle = '#222c65'; ctx.lineWidth = 3.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const s of strokes) {
    const x = s.x[0], y = s.y[0];
    if (x === undefined || y === undefined)
        continue;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 1; i < s.x.length; i++)
        ctx.lineTo(s.x[i], s.y[i]);
    ctx.stroke();
    if (s.x.length === 1) {
        ctx.beginPath();
        ctx.arc(x, y, 1.9, 0, 2 * Math.PI);
        ctx.fill();
    }
} }
function snapshot() { history.push(strokes.map(s => ({ x: [...s.x], y: [...s.y] }))); if (history.length > 40)
    history.shift(); }
function changed() { version++; preview.textContent = 'Рисунок изменён. Распознай формулу.'; latex.value = ''; status.textContent = ''; }
function coords(e) { const r = pad.getBoundingClientRect(); return { x: Math.max(0, Math.min(pad.width, (e.clientX - r.left) * pad.width / r.width)), y: Math.max(0, Math.min(pad.height, (e.clientY - r.top) * pad.height / r.height)) }; }
function erase(x, y) { const distance = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }; strokes = strokes.filter(s => !s.x.some((px, i) => distance(s.x[Math.max(0, i - 1)], s.y[Math.max(0, i - 1)], px, s.y[i]) < 17)); }
pad.addEventListener('pointerdown', e => { if (busy || pointer !== null || e.button !== 0)
    return; if (tool === 'pen' && strokes.length >= 300) {
    status.textContent = 'Достигнут предел 300 штрихов.';
    return;
} e.preventDefault(); pointer = e.pointerId; pad.setPointerCapture(pointer); snapshot(); changed(); const p = coords(e); if (tool === 'pen') {
    current = { x: [p.x], y: [p.y] };
    strokes.push(current);
}
else
    erase(p.x, p.y); redraw(); update(); });
pad.addEventListener('pointermove', e => { if (e.pointerId !== pointer)
    return; const p = coords(e); if (current) {
    if (current.x.length < 3000) {
        current.x.push(p.x);
        current.y.push(p.y);
    }
}
else
    erase(p.x, p.y); redraw(); update(); });
function finish(e) { if (e.pointerId !== pointer)
    return; pointer = null; current = null; redraw(); update(); }
pad.addEventListener('pointerup', finish);
pad.addEventListener('pointercancel', finish);
pad.addEventListener('lostpointercapture', finish);
function setTool(t) { tool = t; pen.setAttribute('aria-pressed', String(t === 'pen')); eraser.setAttribute('aria-pressed', String(t === 'eraser')); }
pen.onclick = () => setTool('pen');
eraser.onclick = () => setTool('eraser');
undo.onclick = () => { if (pointer !== null)
    return; const previous = history.pop(); if (previous) {
    strokes = previous;
    changed();
    redraw();
    update();
} };
clear.onclick = () => { if (pointer !== null)
    return; snapshot(); strokes = []; changed(); redraw(); update(); };
const ns = 'http://www.w3.org/1998/Math/MathML';
const allowed = new Set('math mrow mi mn mo mtext mspace mfrac msqrt mroot msup msub msubsup munderover munder mover mtable mtr mtd mfenced mstyle menclose mpadded mphantom mmultiscripts mprescripts none semantics'.split(' '));
function showMath(xml) { const parsed = new DOMParser().parseFromString(xml, 'application/xml'); const root = parsed.documentElement; if (root.localName !== 'math' || root.namespaceURI !== ns || parsed.querySelector('parsererror'))
    throw Error('Не удалось показать MathML.'); let nodes = 0; function clean(el, depth = 0) { if (depth > 100 || ++nodes > 10000)
    throw Error('Слишком сложная формула.'); const target = document.createElementNS(ns, el.localName); for (const key of ['display', 'mathvariant', 'stretchy', 'fence', 'separator', 'accent', 'accentunder', 'columnalign', 'rowalign', 'open', 'close', 'separators', 'linethickness', 'notation']) {
    const value = el.getAttribute(key);
    if (value !== null && value.length < 100)
        target.setAttribute(key, value);
} for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE)
        target.append(document.createTextNode(child.textContent || ''));
    else if (child instanceof Element && child.namespaceURI === ns && allowed.has(child.localName))
        target.append(clean(child, depth + 1));
} return target; } const math = clean(root); math.setAttribute('display', 'block'); preview.replaceChildren(math); }
async function request(action) {
    if (busy || !configured || (action === 'recognize' && !strokes.length))
        return;
    busy = true;
    status.textContent = action === 'recognize' ? 'Локальное распознавание… При первом запуске модель загружается.' : 'Обновляем предпросмотр…';
    update();
    try {
        const body = action === 'recognize' ? { width: pad.width, height: pad.height, strokes } : { latex: latex.value };
        const res = await fetch('/api/ink/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok)
            throw Error(data.error || 'Ошибка сервера.');
        if (action === 'recognize')
            latex.value = data.latex;
        if (data.mathml) {
            showMath(data.mathml);
        }
        else
            preview.textContent = 'Предпросмотр недоступен. LaTeX можно исправить и скопировать.';
        status.textContent = action === 'recognize' ? `Распознано за ${data.seconds} сек. Проверь символы.` : 'Предпросмотр обновлён.';
    }
    catch (e) {
        status.textContent = e instanceof Error ? e.message : 'Ошибка распознавания.';
    }
    finally {
        busy = false;
        update();
    }
}
recognize.onclick = () => void request('recognize');
latexGet.onclick = () => void request('preview');
latex.oninput = () => { preview.textContent = 'LaTeX изменён. Нажми «Обновить предпросмотр».'; update(); };
copy.onclick = async () => { try {
    await navigator.clipboard.writeText(latex.value);
    status.textContent = 'LaTeX скопирован.';
}
catch {
    latex.select();
    status.textContent = 'Нажми Ctrl+C, чтобы скопировать.';
} };
word.onclick = async () => { if (busy || !configured || !latex.value.trim())
    return; busy = true; update(); status.textContent = 'Создаём редактируемую формулу Word…'; try {
    const res = await fetch('/api/ink/word', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ latex: latex.value }) });
    if (!res.ok) {
        const error = await res.json();
        throw Error(error.error || 'Ошибка экспорта.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mathflow-formula.docx';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'Документ Word подготовлен. Проверь папку загрузок.';
}
catch (e) {
    status.textContent = e instanceof Error ? e.message : 'Ошибка экспорта.';
}
finally {
    busy = false;
    update();
} };
update();
fetch('/api/ink/status').then(r => r.json()).then(r => { configured = r.configured === true; get('connection').textContent = configured ? 'Локальный Python · CPU' : 'Не найден Python в .venv'; update(); }).catch(() => { get('connection').textContent = 'Сервер недоступен'; });
export {};
//# sourceMappingURL=ink.js.map