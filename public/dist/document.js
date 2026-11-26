// Explicit delimiters only; ordinary text is never parsed as math.
export function splitInline(source) {
    const segments = [];
    let pos = 0;
    while (pos < source.length) {
        const start = source.indexOf('\\(', pos);
        if (start < 0) {
            segments.push({ kind: 'text', text: source.slice(pos) });
            break;
        }
        if (start > pos)
            segments.push({ kind: 'text', text: source.slice(pos, start) });
        const end = source.indexOf('\\)', start + 2);
        if (end < 0) {
            segments.push({ kind: 'text', text: source.slice(start) });
            break;
        }
        segments.push({ kind: 'math', text: source.slice(start + 2, end) });
        pos = end + 2;
    }
    return segments;
}
export function isDoc(value) {
    if (!value || typeof value !== 'object')
        return false;
    const d = value;
    if (d.version !== 1 || typeof d.title !== 'string' || typeof d.topic !== 'string' || !Array.isArray(d.blocks) || d.blocks.length > 500)
        return false;
    const ids = new Set();
    return d.blocks.every((b) => {
        if (!b || typeof b !== 'object')
            return false;
        const v = b;
        if (typeof v.id !== 'string' || ids.has(v.id))
            return false;
        ids.add(v.id);
        if (v.kind === 'task')
            return ['statement', 'hint', 'solution', 'answer'].every(k => typeof v[k] === 'string');
        return ['paragraph', 'heading', 'math', 'latex'].includes(String(v.kind)) && typeof v.text === 'string';
    });
}
export function sample() {
    return { version: 1, title: 'Квадратные уравнения', topic: 'Алгебра · 8–9 класс', blocks: [
            { id: 'b1', kind: 'heading', text: '1. Определение' },
            { id: 'b2', kind: 'paragraph', text: 'Квадратным называется уравнение вида \\(a*x^2+b*x+c=0\\), где \\(a!=0\\).' },
            { id: 'b3', kind: 'heading', text: '2. Основные формулы' },
            { id: 'b4', kind: 'paragraph', text: 'Дискриминант квадратного уравнения:' },
            { id: 'b5', kind: 'math', text: 'D=b^2-4*a*c' },
            { id: 'b6', kind: 'math', text: 'x=(-b+-sqrt(D))/(2a)' },
            { id: 'b7', kind: 'heading', text: '3. Практика' },
            { id: 'b8', kind: 'task', statement: 'Решите уравнение \\(x^2-5x+6=0\\).', hint: 'Вычислите дискриминант.', solution: '\\(D=25-24=1\\).', answer: '\\(x_1=2\\), \\(x_2=3\\).' }
        ] };
}
//# sourceMappingURL=document.js.map