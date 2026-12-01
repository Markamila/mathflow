import { parseVisual, targets, plainToLatex, editVisual } from './visual-formula.js';
const ns = 'http://www.w3.org/1998/Math/MathML';
const get = (id) => document.getElementById(id);
export class VisualEditor {
    commit;
    fallback;
    dialog = get('visual-dialog');
    panel = get('visual-math');
    input = get('visual-input');
    mode = get('visual-mode');
    message = get('visual-message');
    apply = get('visual-apply');
    draft = '';
    original = '';
    list = [];
    index = 0;
    undo = [];
    pending = false;
    valid = false;
    constructor(commit, fallback) {
        this.commit = commit;
        this.fallback = fallback;
        get('visual-close').onclick = () => this.close();
        get('visual-cancel').onclick = () => this.close();
        get('visual-latex').onclick = () => { if (this.pending)
            return; if (this.draft !== this.original && !confirm('Неприменённые визуальные изменения будут отброшены. Перейти к LaTeX?'))
            return; this.close(); this.fallback(); };
        get('visual-prev').onclick = () => this.pick(this.index - 1);
        get('visual-next').onclick = () => this.pick(this.index + 1);
        get('visual-replace').onclick = () => this.textEdit();
        this.input.addEventListener('keydown', e => { if (e.key === 'Enter') {
            e.preventDefault();
            this.textEdit();
        } });
        get('visual-delete').onclick = () => this.change('', 'replace');
        get('visual-undo').onclick = () => { const value = this.undo.pop(); if (value !== undefined) {
            this.draft = value;
            this.render();
        } };
        get('visual-reset').onclick = () => { this.draft = this.original; this.undo = []; this.render(); };
        get('visual-keys').addEventListener('click', e => { const button = e.target.closest('button[data-latex]'); if (button)
            this.change(button.dataset.latex); });
        this.panel.addEventListener('click', e => { const node = e.target.closest('[data-target]'); if (node)
            this.pick(Number(node.getAttribute('data-target'))); });
        this.apply.onclick = () => void this.finish();
        this.dialog.addEventListener('cancel', e => { if (this.pending)
            e.preventDefault(); });
    }
    open(value) { if (this.dialog.open)
        return; this.original = this.draft = value; this.undo = []; this.index = 0; this.pending = false; this.mode.value = 'replace'; this.dialog.showModal(); this.render(); get('visual-close').focus({ preventScroll: true }); }
    close() { if (!this.pending)
        this.dialog.close(); }
    setMessage(value) { this.message.textContent = value; }
    pick(index) { if (this.pending || !this.list.length)
        return; this.index = Math.max(0, Math.min(index, this.list.length - 1)); const t = this.list[this.index]; for (const n of this.panel.querySelectorAll('[data-target]'))
        n.classList.toggle('visual-selected', Number(n.getAttribute('data-target')) === this.index); get('visual-selection').textContent = t.blank ? 'Выбрано пустое место' : `Выбран символ: ${t.text}`; this.input.value = ''; this.input.placeholder = t.blank ? 'Введите символ' : 'Введите замену'; this.input.focus({ preventScroll: true }); this.refresh(); }
    refresh() { const inactive = this.pending || !this.list.length; for (const id of ['visual-input', 'visual-mode', 'visual-replace', 'visual-delete'])
        get(id).disabled = inactive; for (const b of get('visual-keys').querySelectorAll('button'))
        b.disabled = inactive; get('visual-prev').disabled = inactive || this.index === 0; get('visual-next').disabled = inactive || this.index >= this.list.length - 1; get('visual-undo').disabled = this.pending || !this.undo.length; get('visual-reset').disabled = this.pending || this.original === this.draft; for (const id of ['visual-close', 'visual-cancel', 'visual-latex'])
        get(id).disabled = this.pending; this.apply.disabled = this.pending || !this.valid || this.list.some(t => t.blank) || !this.draft.trim(); }
    render(cursor) { this.list = []; this.valid = false; this.panel.replaceChildren(); try {
        const tree = parseVisual(this.draft);
        this.list = targets(tree);
        const map = new Map(this.list.map((p, i) => [p, i]));
        const render = (p) => { const n = document.createElementNS(ns, p.tag); if (p.text !== undefined)
            n.textContent = p.text; if (p.tag === 'mspace')
            n.setAttribute('width', '0.25em'); const i = map.get(p); if (i !== undefined) {
            n.setAttribute('data-target', String(i));
            n.setAttribute('class', 'visual-token');
        } for (const c of p.children)
            n.append(render(c)); return n; };
        const math = document.createElementNS(ns, 'math');
        math.setAttribute('display', 'block');
        math.append(render(tree));
        this.panel.append(math);
        this.valid = true;
        let index = this.index;
        if (cursor !== undefined) {
            const blank = this.list.findIndex(t => t.blank);
            if (blank !== -1)
                index = blank;
            else {
                const near = this.list.findIndex(t => t.end >= cursor);
                index = near === -1 ? this.list.length - 1 : near;
            }
        }
        this.setMessage(this.list.some(t => t.blank) ? 'Заполните все пустые места перед применением.' : 'Нажмите на символ, который хотите исправить.');
        this.pick(index);
    }
    catch (e) {
        this.panel.textContent = 'Визуальный редактор не поддерживает эту запись.';
        get('visual-selection').textContent = 'Исходная формула не изменена.';
        this.setMessage(e instanceof Error ? e.message : String(e));
    } this.refresh(); }
    textEdit() { try {
        if (!this.input.value.trim())
            throw Error('Введите символ или используйте «Удалить».');
        this.change(plainToLatex(this.input.value));
    }
    catch (e) {
        this.setMessage(e instanceof Error ? e.message : String(e));
    } }
    change(value, mode) { if (this.pending)
        return; const target = this.list[this.index]; if (!target)
        return; try {
        const result = editVisual(this.draft, target, value, mode ?? this.mode.value);
        if (result.source !== this.draft) {
            this.undo.push(this.draft);
            if (this.undo.length > 100)
                this.undo.shift();
            this.draft = result.source;
            this.render(result.cursor);
        }
        this.mode.value = 'replace';
    }
    catch (e) {
        this.setMessage(e instanceof Error ? e.message : String(e));
    } }
    async finish() { if (this.apply.disabled)
        return; if (this.draft === this.original) {
        this.close();
        return;
    } this.pending = true; this.refresh(); this.setMessage('Проверяем формулу…'); try {
        await this.commit(this.draft);
        this.pending = false;
        this.dialog.close();
    }
    catch (e) {
        this.setMessage(e instanceof Error ? e.message : String(e));
    }
    finally {
        this.pending = false;
        this.refresh();
    } }
}
//# sourceMappingURL=visual-editor.js.map