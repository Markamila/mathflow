import { accountKey } from './account-storage.js';
import { safeMathML } from './mathml.js';
import { fitPhoto } from './photo.js';
import { proposeRegions, orderedRegions } from './page-layout.js';
import { postJson, exportDocument, download } from './export-client.js';
const get = (id) => document.getElementById(id);
const canvas = get('page-image'), ctx = canvas.getContext('2d'), list = get('page-regions'), status = get('page-status'), title = get('page-title');
const detect = get('page-detect'), clear = get('page-clear'), run = get('page-run'), stop = get('page-stop'), save = get('page-export'), file = get('page-file'), manual = get('page-add-text');
let image = null, items = [], busy = false, cancel = false, active = '', anchor = null, pointer = null, drag = null;
const storage = 'mathflow-page-draft-v1';
function persist() { try {
    localStorage.setItem(accountKey(storage), JSON.stringify({ title: title.value, items: items.map(i => ({ ...i, box: null })) }));
}
catch {
    status.textContent = 'Не удалось сохранить черновик в браузере. Скачайте JSON.';
} }
function readDraft(data) { if (!data || typeof data !== 'object')
    throw Error('Некорректный черновик.'); const d = data; if (typeof d.title !== 'string' || d.title.length > 200 || !Array.isArray(d.items) || d.items.length > 100)
    throw Error('Некорректный черновик.'); const next = d.items.map((v) => { const i = v; if (!i || !['math', 'text'].includes(i.kind ?? '') || typeof i.value !== 'string' || i.value.length > 20000 || (i.kind === 'math' && i.value.length > 8000))
    throw Error('Некорректная область.'); return { id: crypto.randomUUID(), box: null, kind: i.kind, value: i.value, done: i.value.trim().length > 0, error: '' }; }); title.value = d.title; items = next; }
try {
    const stored = localStorage.getItem(accountKey(storage));
    if (stored)
        readDraft(JSON.parse(stored));
}
catch {
    status.textContent = 'Не удалось восстановить черновик.';
}
function newItem(box, kind = 'math') { return { id: crypto.randomUUID(), box, kind, value: '', done: false, error: '' }; }
function redraw() { if (!image)
    return; ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0); ctx.save(); ctx.lineWidth = Math.max(2, canvas.width / 450); ctx.font = `bold ${Math.max(20, canvas.width / 40)}px sans-serif`; for (const [index, item] of items.entries()) {
    const b = item.box;
    if (!b)
        continue;
    ctx.strokeStyle = item.id === active ? '#d92d20' : '#0062cc';
    ctx.fillStyle = item.id === active ? '#d92d20' : '#0062cc';
    ctx.strokeRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
    ctx.fillText(String(index + 1), b.left, Math.max(25, b.top));
} if (drag) {
    ctx.strokeStyle = '#008060';
    ctx.strokeRect(drag.left, drag.top, drag.right - drag.left, drag.bottom - drag.top);
} ctx.restore(); }
function update() { detect.disabled = clear.disabled = busy || !image; run.disabled = busy || !items.some(i => i.box && !i.done); stop.disabled = !busy; title.disabled = busy; save.disabled = busy || !items.length; file.disabled = manual.disabled = busy; get('page-backup').disabled = busy; get('page-import').disabled = busy; }
function coords(e) { const r = canvas.getBoundingClientRect(); return { x: Math.min(canvas.width, Math.max(0, (e.clientX - r.left) * canvas.width / r.width)), y: Math.min(canvas.height, Math.max(0, (e.clientY - r.top) * canvas.height / r.height)) }; }
canvas.onpointerdown = e => { if (busy || !image || pointer !== null || e.button !== 0)
    return; e.preventDefault(); pointer = e.pointerId; anchor = coords(e); canvas.setPointerCapture(pointer); };
canvas.onpointermove = e => { if (pointer !== e.pointerId || !anchor)
    return; const p = coords(e); drag = { left: Math.min(p.x, anchor.x), top: Math.min(p.y, anchor.y), right: Math.max(p.x, anchor.x), bottom: Math.max(p.y, anchor.y) }; redraw(); };
function finish(e, commit) { if (pointer !== e.pointerId)
    return; pointer = null; anchor = null; if (commit && drag && drag.right - drag.left >= 8 && drag.bottom - drag.top >= 8 && items.length < 100) {
    const i = newItem(drag);
    items.push(i);
    active = i.id;
    persist();
    render();
} drag = null; redraw(); }
canvas.onpointerup = e => finish(e, true);
canvas.onpointercancel = e => finish(e, false);
canvas.onlostpointercapture = e => finish(e, false);
file.onchange = async () => { const f = file.files?.[0]; file.value = ''; if (!f || busy)
    return; if (f.size > 20 * 1024 * 1024) {
    status.textContent = 'Файл больше 20 МБ.';
    return;
} if (items.length && !confirm('Заменить текущие области и результаты новой фотографией? Сначала можно сохранить черновик.'))
    return; busy = true; update(); try {
    const bitmap = await createImageBitmap(f);
    try {
        if (bitmap.width * bitmap.height > 40_000_000)
            throw Error('Изображение слишком большое.');
        const size = fitPhoto(bitmap.width, bitmap.height);
        const c = document.createElement('canvas');
        c.width = size.width;
        c.height = size.height;
        const cctx = c.getContext('2d');
        cctx.fillStyle = 'white';
        cctx.fillRect(0, 0, c.width, c.height);
        cctx.drawImage(bitmap, 0, 0, c.width, c.height);
        image = c;
        canvas.width = c.width;
        canvas.height = c.height;
        items = [];
        active = '';
        persist();
        status.textContent = 'Фото загружено. Найдите строки или отметьте области вручную.';
    }
    finally {
        bitmap.close();
    }
}
catch (e) {
    status.textContent = String(e);
}
finally {
    busy = false;
    redraw();
    render();
} };
detect.onclick = () => { if (!image || busy)
    return; if (items.length && !confirm('Заменить существующую разметку и результаты?'))
    return; const pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height); const boxes = orderedRegions(proposeRegions(pixels.data, image.width, image.height, Number(get('page-gap').value))); items = boxes.map(b => newItem(b)); active = ''; status.textContent = `Найдено областей: ${items.length}. Проверьте границы и выберите «Текст» или «Формула».`; persist(); redraw(); render(); };
clear.onclick = () => { if (!busy && items.length && confirm('Удалить все области и результаты?')) {
    items = [];
    persist();
    redraw();
    render();
} };
manual.onclick = () => { if (busy || items.length >= 100)
    return; const item = newItem(null, 'text'); items.push(item); active = item.id; persist(); render(); };
title.oninput = persist;
function cropped(b) { if (!image)
    throw Error('Фото отсутствует.'); const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(b.right) - Math.floor(b.left)); c.height = Math.max(1, Math.ceil(b.bottom) - Math.floor(b.top)); c.getContext('2d').drawImage(image, Math.floor(b.left), Math.floor(b.top), c.width, c.height, 0, 0, c.width, c.height); return c; }
function btn(label, fn, disabled = false) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; b.disabled = disabled; return b; }
function move(index, delta) { const j = index + delta; if (j < 0 || j >= items.length || busy)
    return; [items[index], items[j]] = [items[j], items[index]]; persist(); redraw(); render(); }
async function recognizeOne(item) { if (!item.box)
    return; const c = cropped(item.box); const imageData = c.toDataURL('image/jpeg', .95).split(',')[1]; try {
    const response = await postJson('/api/ink/' + (item.kind === 'math' ? 'recognize-photo' : 'recognize-text'), { image: imageData, lang: get('page-lang').value });
    const result = await response.json();
    const value = item.kind === 'math' ? result.latex : result.text;
    if (typeof value !== 'string' || !value.trim())
        throw Error('Пустой результат.');
    if (value.length > (item.kind === 'math' ? 8000 : 20000))
        throw Error('Слишком длинный результат.');
    item.value = value;
    item.done = true;
    item.error = '';
}
catch (e) {
    item.error = e instanceof Error ? e.message : String(e);
} }
async function recognizeMany(target) { if (busy)
    return; busy = true; cancel = false; render(); let complete = 0; try {
    for (const i of target) {
        if (cancel)
            break;
        active = i.id;
        redraw();
        status.textContent = `Распознавание ${complete + 1} из ${target.length}. При первом запуске возможна загрузка модели.`;
        await recognizeOne(i);
        complete++;
        persist();
        render();
    }
    status.textContent = cancel ? 'Распознавание остановлено. Готовые результаты сохранены.' : `Обработано: ${complete}. Проверьте формулы и исправьте ошибки перед экспортом.`;
}
finally {
    busy = false;
    cancel = false;
    render();
} }
run.onclick = () => void recognizeMany(items.filter(i => i.box && !i.done));
stop.onclick = () => { cancel = true; status.textContent = 'Остановка после текущей области…'; };
function render() {
    list.replaceChildren();
    for (const [index, i] of items.entries()) {
        const card = document.createElement('article');
        card.className = 'region-card' + (active === i.id ? ' active' : '');
        const heading = document.createElement('h3');
        heading.textContent = `Область ${index + 1}${i.done ? ' · готово' : ''}`;
        card.append(heading);
        if (i.box && image) {
            const thumb = document.createElement('canvas');
            const c = cropped(i.box);
            thumb.width = c.width;
            thumb.height = c.height;
            thumb.getContext('2d').drawImage(c, 0, 0);
            thumb.className = 'region-thumb';
            thumb.setAttribute('aria-label', `Фрагмент ${index + 1}`);
            card.append(thumb);
        }
        const label = document.createElement('label');
        label.textContent = 'Тип области ';
        const kind = document.createElement('select');
        kind.append(new Option('Формула', 'math'), new Option('Обычный текст', 'text'));
        kind.value = i.kind;
        kind.disabled = busy;
        kind.onchange = () => { i.kind = kind.value; i.done = false; i.value = ''; i.error = ''; persist(); render(); };
        label.append(kind);
        card.append(label);
        const textarea = document.createElement('textarea');
        textarea.value = i.value;
        textarea.maxLength = i.kind === 'math' ? 8000 : 20000;
        textarea.disabled = busy;
        textarea.setAttribute('aria-label', `Результат области ${index + 1}`);
        textarea.placeholder = i.kind === 'math' ? 'Формула в LaTeX' : 'Обычный текст';
        textarea.oninput = () => { i.value = textarea.value; i.done = !!i.value.trim(); persist(); update(); };
        card.append(textarea);
        if (i.kind === 'math') {
            const show = document.createElement('div');
            show.className = 'page-formula-preview';
            const preview = btn('Показать формулу', async () => { if (busy || !i.value.trim())
                return; preview.disabled = true; try {
                const r = await postJson('/api/ink/preview', { latex: i.value });
                const { mathml } = await r.json();
                show.replaceChildren(safeMathML(mathml));
            }
            catch (e) {
                show.textContent = String(e);
            }
            finally {
                preview.disabled = busy;
            } }, busy);
            card.append(preview, show);
        }
        if (i.error) {
            const err = document.createElement('p');
            err.textContent = i.error;
            err.setAttribute('role', 'alert');
            card.append(err);
        }
        const actions = document.createElement('div');
        actions.className = 'actions';
        actions.append(btn('Показать область', () => { active = i.id; redraw(); }, !i.box), btn('Распознать', () => void recognizeMany([i]), busy || !i.box), btn('Выше', () => move(index, -1), busy || index === 0), btn('Ниже', () => move(index, 1), busy || index === items.length - 1), btn('Удалить', () => { if (!confirm('Удалить эту область и результат?'))
            return; items = items.filter(x => x !== i); persist(); redraw(); render(); }, busy));
        card.append(actions);
        list.append(card);
    }
    update();
}
save.onclick = async () => { if (busy)
    return; if (items.some(i => !i.value.trim())) {
    status.textContent = 'Заполните или удалите пустые области перед экспортом.';
    return;
} busy = true; render(); try {
    const paragraphs = [];
    if (title.value.trim())
        paragraphs.push({ style: 'title', parts: [{ kind: 'text', value: title.value.trim() }] });
    for (const i of items)
        paragraphs.push({ style: i.kind === 'math' ? 'formula' : 'body', parts: [{ kind: i.kind, value: i.value }] });
    await exportDocument(paragraphs);
    status.textContent = 'Документ Word подготовлен.';
}
catch (e) {
    status.textContent = String(e);
}
finally {
    busy = false;
    render();
} };
get('page-backup').onclick = () => download(new Blob([JSON.stringify({ title: title.value, items: items.map(i => ({ kind: i.kind, value: i.value })) }, null, 2)], { type: 'application/json' }), 'mathflow-page.json');
const imp = get('page-import');
imp.onchange = async () => { const f = imp.files?.[0]; imp.value = ''; if (!f || busy)
    return; try {
    if (f.size > 2_000_000)
        throw Error('Файл слишком большой.');
    const data = JSON.parse(await f.text());
    if (busy || !confirm('Заменить черновик?'))
        return;
    readDraft(data);
    image = null;
    canvas.width = canvas.height = 1;
    persist();
    render();
    status.textContent = 'Черновик открыт. Изображение не сохранялось.';
}
catch (e) {
    status.textContent = String(e);
} };
render();
//# sourceMappingURL=page.js.map