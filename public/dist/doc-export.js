import { splitInline } from './document.js';
import { parse } from './parser.js';
import { toLatex } from './render.js';
function formula(value) { const result = parse(value); if (result.status !== 'valid')
    throw Error('Исправьте формулу: ' + value.slice(0, 100)); return { kind: 'math', value: toLatex(result.ast) }; }
function mixed(value) { return splitInline(value).map(p => p.kind === 'math' ? formula(p.text) : { kind: 'text', value: p.text }); }
export function documentParagraphs(doc, student) {
    const result = [];
    const add = (style, parts) => { if (parts.length)
        result.push({ style, parts }); };
    const text = (value) => ({ kind: 'text', value });
    if (doc.title.trim())
        add('title', [text(doc.title)]);
    if (doc.topic.trim())
        add('body', [text(doc.topic)]);
    let n = 0;
    for (const block of doc.blocks) {
        if (block.kind === 'task') {
            add('heading', [text(`Задача ${++n}`)]);
            add('body', mixed(block.statement));
            if (!student)
                for (const [key, label] of [['hint', 'Подсказка'], ['solution', 'Решение'], ['answer', 'Ответ']]) {
                    if (block[key].trim())
                        add('body', [text(label + ': '), ...mixed(block[key])]);
                }
        }
        else if (block.text.trim()) {
            if (block.kind === 'latex')
                add('formula', [{ kind: 'math', value: block.text }]);
            else if (block.kind === 'math')
                add('formula', [formula(block.text)]);
            else if (block.kind === 'heading')
                add('heading', [text(block.text)]);
            else
                add('body', mixed(block.text));
        }
    }
    if (!result.length)
        throw Error('Документ пуст.');
    return result;
}
//# sourceMappingURL=doc-export.js.map