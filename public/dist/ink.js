import { VisualEditor } from './visual-editor.js';
import { initTour } from './tour.js';
import { accountKey } from './account-storage.js';
import { safeMathML } from './mathml.js';
import { stabilizeStroke } from './stabilize.js';
import { FormulaLibrary } from './library-ui.js';
import { PhotoInput } from './photo.js';
import { rectangle, selectStrokes } from './selection.js';
const get = (id) => document.getElementById(id);
const pad = get('pad'), ctx = pad.getContext('2d');
const status = get('status'), preview = get('preview'), latex = get('latex');
const pen = get('pen'), eraser = get('eraser'), undo = get('undo'), clear = get('clear');
const recognize = get('recognize'), latexGet = get('latex-get'), copy = get('copy');
const word = get('word'), retry = get('recognize-retry');
const select = get('select'), unselect = get('unselect'), collect = get('collect'), wordAll = get('word-all');
const collectionList = get('collection-list'), collectionStatus = get('collection-status');
let selection = null, anchor = null;
let collection = [];
const activeStrokes = () => selection ? selectStrokes(strokes, selection) : strokes;
let strokes = [], history = [], current = null, pointer = null, tool = 'pen', busy = false, configured = false;
let desktopMode = false, modelSleeping = false;
let version = 0, autoRunning = false, timer = null;
let mode = 'ink';
const modeInk = get('nav-ink'), modePhoto = get('nav-photo'), photoFile = get('photo-file'), photoRecognize = get('photo-recognize'), photoReset = get('photo-reset'), photoRemove = get('photo-remove'), photoPad = get('photo-pad');
const photo = new PhotoInput(photoPad, () => { changed(); update(); }, () => mode === 'photo' && !busy && !photo.loading);
function setMode(next) { if (busy || pointer !== null || photo.selecting || photo.loading || next === mode)
    return; mode = next; changed(); update(); }
modeInk.onclick = () => setMode('ink');
modePhoto.onclick = () => setMode('photo');
photoFile.onchange = async () => { const file = photoFile.files?.[0]; photoFile.value = ''; if (!file || busy || photo.loading)
    return; changed(); try {
    const loading = photo.load(file);
    update();
    status.textContent = 'Загружаем изображение…';
    await loading;
    status.textContent = 'Фото загружено. Выдели одну формулу или распознай весь снимок.';
}
catch (e) {
    status.textContent = e instanceof Error ? e.message : 'Не удалось открыть фото.';
}
finally {
    update();
} };
photoReset.onclick = () => { if (!busy && !photo.selecting && !photo.loading)
    photo.reset(); };
photoRemove.onclick = () => { if (!busy && !photo.selecting && !photo.loading)
    photo.remove(); };
photoRecognize.onclick = () => void request('recognize-photo');
let mathmlSource = '', mathmlValue = '';
const auto = get('auto'), thickness = get('thickness'), expand = get('expand'), copyWord = get('copy-word');
const autoDelay = get('auto-delay');
const locked = () => busy && !autoRunning;
function cancelAuto() { if (timer !== null) {
    clearTimeout(timer);
    timer = null;
} }
function scheduleAuto() { cancelAuto(); if (mode !== 'ink' || !auto.checked || !configured || modelSleeping || pointer !== null || !activeStrokes().length || busy)
    return; timer = setTimeout(() => { timer = null; void request('recognize', true); }, Number(autoDelay.value)); }
function pref(key, value) { try {
    if (value !== undefined)
        localStorage.setItem(accountKey('mathflow-ink-' + key), value);
    return localStorage.getItem(accountKey('mathflow-ink-' + key));
}
catch {
    return null;
} }
expand.onclick = () => { const wide = document.body.classList.toggle('wide'); expand.setAttribute('aria-pressed', String(wide)); expand.textContent = wide ? 'Свернуть холст' : '⛶ Расширить холст'; };
thickness.oninput = () => { get('thickness-value').textContent = thickness.value; pref('thickness', thickness.value); };
autoDelay.onchange = () => { pref('delay', autoDelay.value); scheduleAuto(); };
auto.onchange = () => { pref('auto', String(auto.checked)); if (auto.checked)
    scheduleAuto();
else
    cancelAuto(); update(); };
function update() {
    get('auto-indicator').textContent = auto.checked ? '· Автораспознавание включено' : '';
    const photoMode = mode === 'photo';
    get('ink-panel').hidden = photoMode;
    get('photo-panel').hidden = !photoMode;
    modeInk.setAttribute('aria-pressed', String(!photoMode));
    modePhoto.setAttribute('aria-pressed', String(photoMode));
    modeInk.disabled = modePhoto.disabled = busy || pointer !== null || photo.selecting || photo.loading;
    get('input-title').textContent = photoMode ? 'Фотография формулы' : 'Поле для рисования';
    get('count').hidden = photoMode;
    photoPad.hidden = !photo.hasImage;
    get('photo-empty').hidden = photo.hasImage;
    photoFile.disabled = busy || photo.loading || photo.selecting;
    photoReset.disabled = busy || photo.loading || photo.selecting || !photo.hasSelection;
    photoRemove.disabled = busy || photo.loading || photo.selecting || !photo.hasImage;
    photoRecognize.disabled = busy || !configured || photo.loading || photo.selecting || !photo.hasImage;
    photoRecognize.textContent = photo.hasSelection ? 'Распознать выделенное' : 'Распознать фото';
    get('photo-hint').textContent = photo.hasImage ? `${photo.dimensions} · ${photo.hasSelection ? 'Выделена область.' : 'Обведи одну формулу или распознай весь снимок.'}` : 'После загрузки выдели формулу целиком, включая индексы, числитель и знаменатель.';
    get('count').textContent = `Штрихов: ${strokes.length}`;
    undo.disabled = locked() || !history.length;
    clear.disabled = locked() || !strokes.length;
    pen.disabled = eraser.disabled = select.disabled = locked();
    unselect.disabled = locked() || !selection || pointer !== null;
    recognize.disabled = busy || !configured || !activeStrokes().length || pointer !== null;
    retry.disabled = recognize.disabled;
    recognize.setAttribute('aria-label', selection ? 'Распознать выделенную формулу' : 'Распознать формулу');
    get('selection-hint').textContent = selection ? `Выделено штрихов: ${activeStrokes().length}. Обведи формулу целиком.` : 'Одна формула — обычное распознавание. Несколько — выдели нужную прямоугольником целиком.';
    collect.disabled = busy || !latex.value.trim() || collection.length >= 50;
    wordAll.disabled = busy || !configured || !collection.length;
    latexGet.disabled = busy || !configured || !latex.value.trim();
    latex.disabled = busy;
    get('visual-open').disabled = busy || !configured || !latex.value.trim() || pointer !== null || photo.selecting || photo.loading;
    copy.disabled = busy || !latex.value.trim();
    word.disabled = busy || !configured || !latex.value.trim();
    copyWord.disabled = busy || !mathmlValue || mathmlSource !== latex.value;
    get('save-formula').disabled = busy || !latex.value.trim();
    refreshFavorite();
}
function redraw() { ctx.clearRect(0, 0, pad.width, pad.height); ctx.strokeStyle = document.documentElement.dataset.contrast === 'high' ? (document.documentElement.dataset.theme === 'dark' ? '#ffffff' : '#000000') : (document.documentElement.dataset.theme === 'dark' ? '#f4f4f6' : '#1d1d1f'); ctx.fillStyle = ctx.strokeStyle; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const s of strokes) {
    ctx.lineWidth = s.width ?? 4;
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
        ctx.arc(x, y, ctx.lineWidth / 2, 0, 2 * Math.PI);
        ctx.fill();
    }
} if (selection) {
    ctx.save();
    ctx.fillStyle = 'rgba(69,110,99,.10)';
    ctx.strokeStyle = document.documentElement.dataset.contrast === 'high' ? (document.documentElement.dataset.theme === 'dark' ? '#ffffff' : '#000000') : '#456e63';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    const { left, top, right, bottom } = selection;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeRect(left, top, right - left, bottom - top);
    ctx.restore();
} }
function snapshot() { history.push(strokes.map(s => ({ ...s, x: [...s.x], y: [...s.y] }))); if (history.length > 40)
    history.shift(); }
function changed() { library.resetSelection(); cancelAuto(); version++; mathmlValue = ''; mathmlSource = ''; preview.textContent = mode === 'photo' ? 'Выбери область и распознай фото.' : 'Рисунок изменён. Распознай формулу.'; latex.value = ''; status.textContent = ''; }
function coords(e) { const r = pad.getBoundingClientRect(); return { x: Math.max(0, Math.min(pad.width, (e.clientX - r.left) * pad.width / r.width)), y: Math.max(0, Math.min(pad.height, (e.clientY - r.top) * pad.height / r.height)) }; }
function erase(x, y) { const distance = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }; strokes = strokes.filter(s => !s.x.some((px, i) => distance(s.x[Math.max(0, i - 1)], s.y[Math.max(0, i - 1)], px, s.y[i]) < 17)); }
pad.addEventListener('pointerdown', e => { if (locked() || pointer !== null || e.button !== 0)
    return; if (tool === 'pen' && strokes.length >= 300) {
    status.textContent = 'Достигнут предел 300 штрихов.';
    return;
} e.preventDefault(); pointer = e.pointerId; pad.setPointerCapture(pointer); const p = coords(e); if (tool === 'select') {
    anchor = p;
    selection = rectangle(p, p);
    changed();
    redraw();
    update();
    return;
} snapshot(); selection = null; changed(); if (tool === 'pen') {
    current = { x: [p.x], y: [p.y], width: Number(thickness.value) };
    strokes.push(current);
}
else
    erase(p.x, p.y); redraw(); update(); });
pad.addEventListener('pointermove', e => { if (e.pointerId !== pointer)
    return; const p = coords(e); if (anchor) {
    selection = rectangle(anchor, p);
    redraw();
    update();
    return;
} if (current) {
    if (current.x.length < 3000) {
        current.x.push(p.x);
        current.y.push(p.y);
    }
}
else
    erase(p.x, p.y); redraw(); update(); });
function finish(e) { if (e.pointerId !== pointer)
    return; pointer = null; if (current && get('smooth').checked) {
    const index = strokes.indexOf(current);
    if (index >= 0)
        strokes[index] = stabilizeStroke(current);
} current = null; if (anchor) {
    anchor = null;
    if (selection && (selection.right - selection.left < 5 || selection.bottom - selection.top < 5))
        selection = null;
} redraw(); update(); scheduleAuto(); }
pad.addEventListener('pointerup', finish);
pad.addEventListener('pointercancel', finish);
pad.addEventListener('lostpointercapture', finish);
function setTool(t) { if (pointer !== null || locked())
    return; tool = t; pen.setAttribute('aria-pressed', String(t === 'pen')); eraser.setAttribute('aria-pressed', String(t === 'eraser')); select.setAttribute('aria-pressed', String(t === 'select')); }
select.onclick = () => setTool('select');
unselect.onclick = () => { if (locked() || pointer !== null)
    return; selection = null; changed(); redraw(); update(); scheduleAuto(); };
pen.onclick = () => setTool('pen');
eraser.onclick = () => setTool('eraser');
undo.onclick = () => { if (pointer !== null)
    return; const previous = history.pop(); if (previous) {
    strokes = previous;
    selection = null;
    changed();
    redraw();
    update();
    scheduleAuto();
} };
clear.onclick = () => { if (pointer !== null)
    return; if (document.documentElement.dataset.interfaceMode === 'simple' && strokes.length && !confirm('Очистить весь рисунок? Действие можно отменить.'))
    return; snapshot(); strokes = []; selection = null; changed(); redraw(); update(); };
function showMath(xml) { preview.replaceChildren(safeMathML(xml)); }
async function request(action, automatic = false, variant = 'original') {
    if (busy || !configured || pointer !== null || (action === 'recognize' && (mode !== 'ink' || !activeStrokes().length)) || (action === 'recognize-photo' && (mode !== 'photo' || !photo.hasImage || photo.loading || photo.selecting)))
        return;
    cancelAuto();
    const requestedVersion = version;
    busy = true;
    autoRunning = automatic;
    status.textContent = action !== 'preview' ? 'Распознаём формулу…' : 'Обновляем предпросмотр…';
    update();
    let polling = false, finished = false;
    const progressTimer = desktopMode && action !== 'preview' ? setInterval(async () => { if (polling || finished)
        return; polling = true; try {
        const r = await fetch('/api/desktop/progress', { signal: AbortSignal.timeout(2000) });
        if (!r.ok)
            return;
        const p = await r.json();
        if (!finished && requestedVersion === version && ['loading', 'download', 'recognizing'].includes(p.phase) && typeof p.message === 'string') {
            status.textContent = p.message + (Number.isFinite(p.percent) ? ` ${p.percent}% (${p.unit})` : '');
        }
    }
    catch { }
    finally {
        polling = false;
    } }, 350) : null;
    try {
        const body = action === 'recognize' ? { width: pad.width, height: pad.height, strokes: activeStrokes(), variant } : action === 'recognize-photo' ? photo.payload() : { latex: latex.value };
        const res = await fetch('/api/ink/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let data;
        try {
            data = await res.json();
        }
        catch {
            throw Error(`Сервер не вернул результат (HTTP ${res.status}). Повторите распознавание.`);
        }
        if (!res.ok)
            throw Error(data.error || 'Ошибка сервера.');
        if (requestedVersion !== version)
            return;
        if (action !== 'preview') {
            latex.value = data.latex;
            library.record(latex.value, typeof data.mathml === 'string' ? data.mathml : undefined);
        }
        mathmlValue = '';
        mathmlSource = '';
        if (data.mathml) {
            showMath(data.mathml);
            const node = preview.querySelector('math');
            if (node) {
                mathmlValue = new XMLSerializer().serializeToString(node);
                mathmlSource = latex.value;
            }
        }
        else {
            preview.textContent = 'Предпросмотр недоступен. LaTeX можно исправить и скопировать.';
            get('formula-options').open = true;
        }
        status.textContent = action !== 'preview' ? `Распознано за ${data.seconds} сек.${variant === 'normalized' ? ' (усиление линий)' : ''} Проверь символы.` : 'Предпросмотр обновлён.';
    }
    catch (e) {
        if (requestedVersion === version)
            status.textContent = e instanceof Error && /[А-Яа-яЁё]/.test(e.message) ? e.message : 'Не удалось связаться с распознаванием. Повторите попытку.';
    }
    finally {
        finished = true;
        if (progressTimer !== null)
            clearInterval(progressTimer);
        busy = false;
        autoRunning = false;
        update();
        if (requestedVersion !== version)
            scheduleAuto();
    }
}
recognize.onclick = () => void request('recognize');
retry.onclick = () => void request('recognize', false, 'normalized');
latexGet.onclick = () => void request('preview');
latex.oninput = () => { cancelAuto(); mathmlSource = ''; mathmlValue = ''; preview.textContent = 'LaTeX изменён. Нажми «Обновить предпросмотр».'; update(); };
copy.onclick = async () => { try {
    await navigator.clipboard.writeText(latex.value);
    status.textContent = 'LaTeX скопирован.';
}
catch {
    latex.select();
    status.textContent = 'Нажми Ctrl+C, чтобы скопировать.';
} };
copyWord.onclick = async () => { if (!mathmlValue || mathmlSource !== latex.value)
    return; try {
    await navigator.clipboard.writeText(mathmlValue);
    status.textContent = 'MathML скопирован. Вставь в Word (Ctrl+V). Если появился код, попробуй «Сохранить только текст» или скачай DOCX.';
}
catch {
    status.textContent = 'Буфер обмена недоступен. Используй скачивание DOCX.';
} };
async function exportWord(all = false) { if (busy || !configured || (all ? !collection.length : !latex.value.trim()))
    return; cancelAuto(); busy = true; update(); status.textContent = 'Подготавливаем файл Word…'; collectionStatus.textContent = all ? 'Создаём документ…' : ''; try {
    const res = await fetch(all ? '/api/ink/word-all' : '/api/ink/word', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(all ? { formulas: collection } : { latex: latex.value }) });
    if (!res.ok) {
        let error;
        try {
            error = await res.json();
        }
        catch {
            throw Error('Не удалось получить файл Word. Повторите попытку.');
        }
        throw Error(error.error || 'Ошибка экспорта.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = all ? 'mathflow-formulas.docx' : 'mathflow-formula.docx';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'Документ Word подготовлен. Проверь папку загрузок.';
    if (all)
        collectionStatus.textContent = status.textContent;
}
catch (e) {
    status.textContent = e instanceof Error && /[А-Яа-яЁё]/.test(e.message) ? e.message : 'Не удалось сохранить файл Word. Повторите попытку.';
    if (all)
        collectionStatus.textContent = status.textContent;
}
finally {
    busy = false;
    update();
    renderCollection();
} }
word.onclick = () => void exportWord();
wordAll.onclick = () => void exportWord(true);
function renderCollection() { collectionList.replaceChildren(); collection.forEach((value, i) => { const li = document.createElement('li'); const text = document.createElement('code'); text.textContent = value; const actions = document.createElement('div'); actions.className = 'actions'; const edit = document.createElement('button'); edit.textContent = 'Загрузить в редактор'; edit.disabled = busy; edit.onclick = () => { if (busy)
    return; library.resetSelection(); cancelAuto(); mathmlSource = ''; mathmlValue = ''; latex.value = value; preview.textContent = 'Нажми «Обновить предпросмотр».'; get('formula-options').open = true; update(); }; const remove = document.createElement('button'); remove.textContent = 'Удалить'; remove.disabled = busy; remove.onclick = () => { if (busy)
    return; library.queueRemove(i); }; actions.append(edit, remove); li.append(text, actions); collectionList.append(li); }); if (!collection.length) {
    const li = document.createElement('li');
    li.textContent = 'Пока нет формул.';
    collectionList.append(li);
} }
collect.onclick = () => { if (busy || !latex.value.trim() || collection.length >= 50)
    return; if (library.queueAdd(latex.value))
    collectionStatus.textContent = `Добавлено. Всего формул: ${collection.length}.`;
else
    collectionStatus.textContent = 'Не удалось добавить формулу. Проверь длину LaTeX.'; };
renderCollection();
const library = new FormulaLibrary({ current: () => latex.value, busy: () => busy || pointer !== null || photo.selecting, load: (value) => { if (busy || pointer !== null || photo.selecting)
        return false; cancelAuto(); version++; mathmlSource = ''; mathmlValue = ''; latex.value = value; preview.textContent = 'Нажми «Обновить предпросмотр».'; update(); const dialog = get('library-options'); if (dialog.open)
        dialog.close(); void request('preview'); return true; }, changed: () => refreshFavorite(), queueChanged: () => { collection = library.state.queue; renderCollection(); update(); } });
collection = library.state.queue;
renderCollection();
document.addEventListener('mathflow-display-change', redraw);
const resultStatus = get('result-status');
new MutationObserver(() => { resultStatus.textContent = status.textContent; }).observe(status, { childList: true, characterData: true, subtree: true });
const smooth = get('smooth');
smooth.checked = pref('smooth') === 'true';
smooth.onchange = () => { pref('smooth', String(smooth.checked)); };
const savedDelay = pref('delay');
if (savedDelay && ['1600', '3000', '5000', '8000'].includes(savedDelay))
    autoDelay.value = savedDelay;
const savedWidth = Number(pref('thickness'));
if (savedWidth >= 2 && savedWidth <= 12)
    thickness.value = String(savedWidth);
get('thickness-value').textContent = thickness.value;
auto.checked = pref('auto') === 'true';
update(); // Poll the real model state separately from the current recognition result.
const modelPanel = get('model-preparation'), modelProgress = get('model-progress'), modelHelp = get('model-help'), modelRetry = get('model-retry');
function connectionText(value) { const el = get('connection'); if (el.textContent !== value)
    el.textContent = value; }
function showModel(state, message, percent, unit) {
    modelPanel.hidden = state === 'ready';
    modelProgress.hidden = state === 'error' || state === 'sleeping';
    modelRetry.hidden = !['error', 'sleeping'].includes(state);
    modelRetry.textContent = state === 'sleeping' ? 'Подготовить нейросеть' : 'Повторить подготовку';
    if (typeof percent === 'number' && Number.isFinite(percent) && percent >= 0 && percent <= 100)
        modelProgress.value = percent;
    else
        modelProgress.removeAttribute('value');
    connectionText(message + (typeof percent === 'number' && Number.isFinite(percent) ? ` ${percent}%${typeof unit === 'string' ? ` (${unit})` : ''}` : ''));
    modelHelp.textContent = state === 'sleeping' ? 'Распознавание загрузит модель автоматически. Экспорт Word доступен без модели. Автораспознавание приостановлено.' : state === 'releasing' ? 'Освобождаем память. Можно продолжать рисовать.' : state === 'error' ? 'Можно продолжать рисовать и пользоваться библиотекой. Повторите подготовку.' : 'Можно рисовать и открывать библиотеку. Распознавание и экспорт станут доступны после подготовки.';
}
let statusPolling = false;
async function pollConnection() {
    if (statusPolling)
        return;
    statusPolling = true;
    const wasReady = configured;
    try {
        const response = await fetch('/api/ink/status', { signal: AbortSignal.timeout(3000) });
        if (!response.ok)
            throw Error('status');
        const r = await response.json();
        desktopMode = r.desktop === true;
        modelSleeping = desktopMode && r.model?.state === 'sleeping';
        configured = r.configured === true && (!desktopMode || r.model?.state === 'ready' || modelSleeping);
        if (desktopMode) {
            const m = r.model;
            showModel(r.configured !== true ? 'error' : m?.state || 'waiting', r.configured !== true ? 'Python недоступен' : m?.message || 'Подготавливаем нейросеть…', m?.percent, m?.unit);
        }
        else
            connectionText(configured ? 'Распознавание доступно' : 'Распознавание недоступно');
    }
    catch {
        configured = false;
        connectionText('Сервер недоступен');
        if (desktopMode)
            showModel('error', 'Локальный сервер недоступен', null, null);
    }
    finally {
        statusPolling = false;
        if (!configured || modelSleeping)
            cancelAuto();
        if (wasReady !== configured)
            update();
        if (!wasReady && configured && !latex.value.trim())
            scheduleAuto();
        if (desktopMode || !configured)
            setTimeout(() => void pollConnection(), configured ? 2000 : 500);
    }
}
void pollConnection();
const libraryDialog = get('library-options');
const settingsPanel = get('settings-panel');
function openLibrary(category = 'all', focusTitle = false) {
    const filter = get('lib-mode');
    filter.value = category;
    filter.dispatchEvent(new Event('change'));
    get('library-dialog-title').textContent = 'Мои формулы';
    settingsPanel.open = false;
    if (!libraryDialog.open)
        libraryDialog.showModal();
    if (focusTitle)
        get('lib-title').focus({ preventScroll: true });
}
get('library-close').onclick = () => libraryDialog.close();
get('nav-library').onclick = () => openLibrary('all');
get('recent-all').onclick = () => openLibrary('all');
function refreshFavorite() { const button = get('save-formula'); const favorite = library.isFavorite(latex.value); button.setAttribute('aria-pressed', String(favorite)); button.textContent = favorite ? '★ В избранном' : '☆ В избранное'; }
get('save-formula').onclick = () => { if (busy || !latex.value.trim())
    return; try {
    library.toggleCurrentFavorite();
    refreshFavorite();
    status.textContent = library.isFavorite(latex.value) ? 'Формула отмечена как избранная.' : 'Формула удалена из избранного, но осталась в списке.';
}
catch (e) {
    status.textContent = e instanceof Error ? e.message : String(e);
} };
document.addEventListener('pointerdown', event => { if (settingsPanel.open && event.target instanceof Node && !settingsPanel.contains(event.target))
    settingsPanel.open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && settingsPanel.open) {
    settingsPanel.open = false;
    settingsPanel.querySelector('summary')?.focus({ preventScroll: true });
} });
if (location.hash === '#photo' || location.hash === '#scan-tools')
    setMode('photo');
if (location.hash === '#library' || location.hash === '#library-options')
    openLibrary('all');
initTour(() => { settingsPanel.open = false; if (libraryDialog.open)
    libraryDialog.close(); });
// Editing is transactional: the current result is unchanged until server preview succeeds.
const visualEditor = new VisualEditor(async (value) => {
    const res = await fetch('/api/ink/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ latex: value }) });
    let data;
    try {
        data = await res.json();
    }
    catch {
        throw Error(`Сервер не вернул результат (HTTP ${res.status}).`);
    }
    if (!res.ok || typeof data.mathml !== 'string')
        throw Error(data.error || 'Не удалось проверить формулу.');
    const math = safeMathML(data.mathml);
    const xml = new XMLSerializer().serializeToString(math);
    cancelAuto();
    version++;
    latex.value = value;
    preview.replaceChildren(math);
    mathmlSource = value;
    mathmlValue = xml;
    library.record(value, xml);
    status.textContent = 'Формула исправлена. Проверьте результат перед экспортом.';
    update();
}, () => { get('formula-options').open = true; latex.focus({ preventScroll: true }); });
get('visual-open').onclick = () => { if (busy || !configured || !latex.value.trim() || pointer !== null || photo.selecting || photo.loading)
    return; cancelAuto(); settingsPanel.open = false; visualEditor.open(latex.value); };
//# sourceMappingURL=ink.js.map