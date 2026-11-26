import { parse } from './parser.js';
import { toLatex, toMathML } from './render.js';
import { splitInline, isDoc, sample } from './document.js';
function el(id) { const n = document.getElementById(id); if (!n)
    throw new Error(`Missing ${id}`); return n; }
function node(tag, cls = '', text = '') { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; }
function button(text, title, action) { const n = node('button', '', text); n.type = 'button'; n.title = title; n.setAttribute('aria-label', title); n.addEventListener('click', action); return n; }
const storeKey = 'mathflow.document.v1';
let doc = sample(), storageWarning = false;
try {
    const raw = localStorage.getItem(storeKey);
    if (raw) {
        const data = JSON.parse(raw);
        if (isDoc(data))
            doc = data;
        else
            storageWarning = true;
    }
}
catch {
    storageWarning = true;
}
const paper = el('paper'), blocks = el('blocks'), meta = el('meta'), outline = el('outline'), saveStatus = el('save-status');
const student = el('student'), view = el('view');
const source = el('source'), preview = el('preview'), status = el('status'), latex = el('latex'), ast = el('ast'), copy = el('copy');
const insertInline = el('insert-inline'), insertBlock = el('insert-block');
let previewMode = false, lastLatex = '', formulaValid = false;
let active = null;
const readOnly = () => previewMode || student.checked;
function save() { try {
    localStorage.setItem(storeKey, JSON.stringify(doc));
    saveStatus.textContent = '✓ Сохранено локально';
}
catch {
    saveStatus.textContent = 'Не удалось сохранить локально';
} updateOutline(); }
function math(sourceText, display) {
    const holder = node(display ? 'div' : 'span', display ? 'math-block' : 'inline-math');
    if (!sourceText.trim()) {
        holder.append(node('span', 'placeholder', 'Введите формулу'));
        return holder;
    }
    const result = parse(sourceText);
    if (result.status === 'valid')
        holder.innerHTML = `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${display ? 'block' : 'inline'}">${toMathML(result.ast)}</math>`;
    else {
        holder.append(node('span', 'invalid', sourceText));
        holder.title = result.diagnostics.map(d => d.message).join(' · ');
    }
    return holder;
}
function renderValue(host, field) {
    host.replaceChildren();
    const value = field.get();
    if (!value.trim()) {
        if (!readOnly())
            host.append(node('span', 'placeholder', field.label));
        return;
    }
    if (field.kind === 'math') {
        host.append(math(value, true));
        return;
    }
    if (field.kind === 'plain') {
        host.textContent = value;
        return;
    }
    for (const part of splitInline(value))
        host.append(part.kind === 'math' ? math(part.text, false) : document.createTextNode(part.text));
}
function closeEditor() { if (!active)
    return; const old = active; active = null; renderValue(old.host, old.field); }
function activate(host, field) {
    if (readOnly() || active?.host === host)
        return;
    closeEditor();
    const input = node('textarea', `editor-input${field.kind === 'math' ? ' math-input' : ''}`);
    input.value = field.get();
    input.rows = field.kind === 'math' ? 2 : Math.max(2, Math.min(6, input.value.split('\n').length + 1));
    input.setAttribute('aria-label', field.label);
    if (field.kind === 'math') {
        input.spellcheck = false;
        input.maxLength = 4096;
    }
    const live = node('div', 'live');
    renderValue(live, field);
    const done = button('Готово', 'Завершить редактирование', () => { closeEditor(); host.focus(); });
    host.replaceChildren(input, live, done);
    active = { field, host, input };
    input.addEventListener('input', () => { field.set(input.value); renderValue(live, field); save(); });
    input.addEventListener('keydown', e => { if (e.isComposing)
        return; if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault();
        closeEditor();
        host.focus();
    } });
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
}
function editable(host, field) { host.classList.add('editable'); renderValue(host, field); if (!readOnly()) {
    host.tabIndex = 0;
    host.setAttribute('aria-label', field.label);
    host.addEventListener('click', e => { if (e.target instanceof Element && e.target.closest('button,textarea'))
        return; activate(host, field); });
    host.addEventListener('keydown', e => { if (e.target === host && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        activate(host, field);
    } });
} }
function updateOutline() {
    outline.replaceChildren();
    let tasks = 0;
    for (const b of doc.blocks) {
        if (b.kind === 'heading' || b.kind === 'task') {
            const label = b.kind === 'task' ? `Задача ${++tasks}` : b.text || 'Заголовок';
            const n = button(label, label, () => document.getElementById('block-' + b.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
            outline.append(n);
        }
    }
    if (!outline.childNodes.length)
        outline.append(node('p', 'muted', 'Пока нет разделов'));
    el('counts').textContent = `Блоков: ${doc.blocks.length} · Задач: ${tasks}`;
}
function mutate(action) { closeEditor(); action(); save(); draw(); }
function controls(b, index) {
    const box = node('div', 'block-controls');
    const up = button('↑', 'Переместить выше', () => mutate(() => { const [item] = doc.blocks.splice(index, 1); if (item)
        doc.blocks.splice(index - 1, 0, item); }));
    up.disabled = index === 0;
    const down = button('↓', 'Переместить ниже', () => mutate(() => { const [item] = doc.blocks.splice(index, 1); if (item)
        doc.blocks.splice(index + 1, 0, item); }));
    down.disabled = index === doc.blocks.length - 1;
    box.append(up, down, button('⧉', 'Дублировать блок', () => mutate(() => { if (doc.blocks.length < 500)
        doc.blocks.splice(index + 1, 0, { ...b, id: crypto.randomUUID() }); })), button('×', 'Удалить блок', () => mutate(() => { doc.blocks.splice(index, 1); })));
    return box;
}
function draw() {
    closeEditor();
    paper.classList.toggle('read-only', readOnly());
    meta.replaceChildren();
    blocks.replaceChildren();
    const title = node('h1');
    editable(title, { key: 'title', kind: 'plain', label: 'Название документа', get: () => doc.title, set: v => { doc.title = v; } });
    const topic = node('div', 'topic');
    editable(topic, { key: 'topic', kind: 'plain', label: 'Тема / класс', get: () => doc.topic, set: v => { doc.topic = v; } });
    meta.append(title, topic);
    let taskNum = 0;
    for (const [i, b] of doc.blocks.entries()) {
        const wrap = node('section', `block${b.kind === 'task' ? ' task' : ''}`);
        wrap.id = 'block-' + b.id;
        if (!readOnly())
            wrap.append(controls(b, i));
        if (b.kind === 'task') {
            wrap.append(node('span', 'task-badge', `Задача ${++taskNum}`));
            const fields = [['statement', 'Условие'], ['hint', 'Подсказка'], ['solution', 'Решение'], ['answer', 'Ответ']];
            for (const [key, label] of fields) {
                if (student.checked && key !== 'statement')
                    continue;
                if (readOnly() && key !== 'statement' && !b[key].trim())
                    continue;
                const group = node('div', key === 'statement' ? '' : `task-field ${key}`);
                if (key !== 'statement')
                    group.append(node('span', 'task-label', label));
                const content = node('div');
                editable(content, { key: b.id + ':' + key, kind: 'text', label, get: () => b[key], set: v => { b[key] = v; } });
                group.append(content);
                wrap.append(group);
            }
        }
        else {
            const content = node(b.kind === 'heading' ? 'h2' : 'div');
            editable(content, { key: b.id, kind: b.kind === 'math' ? 'math' : b.kind === 'heading' ? 'plain' : 'text', label: b.kind === 'heading' ? 'Введите заголовок' : b.kind === 'math' ? 'Введите формулу' : 'Введите текст', get: () => b.text, set: v => { b.text = v; } });
            wrap.append(content);
        }
        blocks.append(wrap);
    }
    for (const b of document.querySelectorAll('[data-add]'))
        b.disabled = readOnly();
    view.textContent = previewMode ? 'Редактировать' : 'Предпросмотр';
    view.setAttribute('aria-pressed', String(previewMode));
    updateOutline();
    updateInsert();
}
function add(kind, text = '') {
    if (readOnly() || doc.blocks.length >= 500)
        return;
    const id = crypto.randomUUID();
    mutate(() => { doc.blocks.push(kind === 'task' ? { id, kind, statement: '', hint: '', solution: '', answer: '' } : { id, kind, text }); });
    const wrap = document.getElementById('block-' + id);
    const target = wrap?.querySelector('.editable');
    if (target) {
        target.scrollIntoView({ block: 'nearest' });
        target.click();
    }
}
function updateInsert() { insertInline.disabled = insertBlock.disabled = !formulaValid || readOnly(); }
function updateFormula() {
    const r = parse(source.value);
    formulaValid = r.status === 'valid';
    copy.disabled = !formulaValid;
    if (r.status === 'valid') {
        lastLatex = toLatex(r.ast);
        latex.textContent = lastLatex;
        ast.textContent = JSON.stringify(r.ast, null, 2);
        preview.replaceChildren(math(source.value, true));
        status.textContent = r.diagnostics.map(d => d.message).join(' · ') || 'Формула готова';
        status.dataset.state = r.diagnostics.length ? 'warning' : 'ok';
    }
    else {
        lastLatex = '';
        latex.textContent = ast.textContent = '—';
        preview.textContent = 'Введите корректную формулу';
        status.textContent = source.value ? r.diagnostics.map(d => d.message).join(' · ') : 'Ожидается ввод';
        status.dataset.state = r.status;
    }
    updateInsert();
}
function insertText(text, selectInner = false) {
    if (readOnly())
        return;
    if (!active || active.field.kind !== 'text')
        add('paragraph');
    if (!active || active.field.kind !== 'text')
        return;
    const input = active.input;
    const start = input.selectionStart;
    input.setRangeText(text, start, input.selectionEnd, 'end');
    input.dispatchEvent(new Event('input'));
    input.focus();
    if (selectInner)
        input.setSelectionRange(start + 2, start + 3);
}
for (const b of document.querySelectorAll('[data-add]'))
    b.addEventListener('click', () => add(b.dataset.add));
for (const b of document.querySelectorAll('[data-example]'))
    b.addEventListener('click', () => { source.value = b.dataset.example ?? ''; updateFormula(); source.focus(); });
source.addEventListener('input', updateFormula);
copy.addEventListener('click', async () => { try {
    await navigator.clipboard.writeText(lastLatex);
    status.textContent = 'LaTeX скопирован';
}
catch {
    status.textContent = 'Не удалось скопировать. Выделите LaTeX вручную.';
} });
insertInline.addEventListener('click', () => { if (formulaValid)
    insertText('\\(' + source.value + '\\)'); });
insertBlock.addEventListener('click', () => { if (formulaValid)
    add('math', source.value); });
student.addEventListener('change', draw);
view.addEventListener('click', () => { previewMode = !previewMode; draw(); });
el('new-doc').addEventListener('click', () => { if (!window.confirm('Создать пустой документ вместо текущего? Текущий локальный документ будет заменён.'))
    return; closeEditor(); doc = { version: 1, title: 'Новый документ', topic: '', blocks: [] }; student.checked = false; previewMode = false; save(); draw(); });
document.addEventListener('keydown', e => { if (e.isComposing || !(e.ctrlKey || e.metaKey) || e.code !== 'KeyM' || readOnly())
    return; e.preventDefault(); if (e.shiftKey)
    add('math');
else
    insertText('\\(x\\)', true); });
draw();
updateFormula();
if (storageWarning)
    saveStatus.textContent = 'Не удалось восстановить черновик; показан пример';
//# sourceMappingURL=app.js.map