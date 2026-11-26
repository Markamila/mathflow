import { parse } from './parser.js';
import { toLatex, toMathML } from './render.js';
function el(id) { const node = document.getElementById(id); if (!node)
    throw new Error(`Missing ${id}`); return node; }
const input = el('source'), preview = el('preview'), status = el('status'), latex = el('latex'), ast = el('ast'), copy = el('copy');
let lastLatex = '';
function update() {
    const result = parse(input.value);
    if (result.status === 'valid') {
        lastLatex = toLatex(result.ast);
        latex.textContent = lastLatex;
        ast.textContent = JSON.stringify(result.ast, null, 2);
        preview.innerHTML = `<math display="block" xmlns="http://www.w3.org/1998/Math/MathML">${toMathML(result.ast)}</math>`;
        status.textContent = result.diagnostics.map(d => d.message).join(' · ') || 'Формула готова';
        status.dataset.state = result.diagnostics.length ? 'warning' : 'ok';
        copy.disabled = false;
    }
    else {
        lastLatex = '';
        latex.textContent = '—';
        ast.textContent = '—';
        preview.textContent = input.value ? 'Продолжите ввод или исправьте ошибку' : 'Введите формулу';
        status.textContent = input.value ? result.diagnostics.map(d => `${d.message} (позиция ${d.span.start + 1})`).join(' · ') : 'Ожидается ввод';
        status.dataset.state = result.status;
        copy.disabled = true;
    }
}
input.addEventListener('input', update);
for (const b of document.querySelectorAll('[data-example]'))
    b.addEventListener('click', () => { input.value = b.dataset.example ?? ''; update(); input.focus(); });
copy.addEventListener('click', async () => { try {
    await navigator.clipboard.writeText(lastLatex);
    status.textContent = 'LaTeX скопирован';
}
catch {
    status.textContent = 'Не удалось скопировать. Выделите LaTeX вручную.';
} });
update();
//# sourceMappingURL=app.js.map