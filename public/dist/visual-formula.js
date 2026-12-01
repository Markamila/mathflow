const glyphs = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ϵ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Gamma: 'Γ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Omega: 'Ω', infty: '∞', times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', to: '→', rightarrow: '→', leftarrow: '←', in: '∈', notin: '∉', cup: '∪', cap: '∩', int: '∫', iint: '∬', oint: '∮', sum: '∑', prod: '∏', lim: 'lim', sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', ln: 'ln', log: 'log', exp: 'exp', partial: '∂', nabla: '∇', ldots: '…', cdots: '⋯', prime: '′', ell: 'ℓ' };
const spaces = new Set([',', ';', ':', '!', 'quad', 'qquad', ' ']);
const row = (children) => ({ tag: 'mrow', children });
const leaf = (text, start, end, blank = false) => ({ tag: blank ? 'mo' : /^\d$/.test(text) ? 'mn' : /^\p{L}+$/u.test(text) ? 'mi' : 'mo', children: [], text, start, end, blank });
class Reader {
    s;
    pos = 0;
    count = 0;
    constructor(s) {
        this.s = s;
    }
    fail() { throw Error('Эта запись пока не поддерживается визуально. Используйте LaTeX.'); }
    ws() { while (this.pos < this.s.length && /\s/.test(this.s[this.pos]))
        this.pos++; }
    seq(stop = '', depth = 0) {
        if (depth > 64)
            this.fail();
        const out = [];
        this.ws();
        const begin = this.pos;
        while (this.pos < this.s.length && this.s[this.pos] !== stop) {
            let base = this.atom(depth);
            this.ws();
            let sub, sup;
            while (this.s[this.pos] === '^' || this.s[this.pos] === '_') {
                const op = this.s[this.pos++];
                const arg = this.arg(depth + 1);
                if (op === '^') {
                    if (sup)
                        this.fail();
                    sup = arg;
                }
                else {
                    if (sub)
                        this.fail();
                    sub = arg;
                }
                this.ws();
            }
            if (sub && sup)
                base = { tag: 'msubsup', children: [base, sub, sup] };
            else if (sub)
                base = { tag: 'msub', children: [base, sub] };
            else if (sup)
                base = { tag: 'msup', children: [base, sup] };
            out.push(base);
            this.ws();
        }
        if (stop && this.s[this.pos] !== stop)
            this.fail();
        if (!out.length)
            out.push(leaf('□', begin, begin, true));
        return row(out);
    }
    arg(depth) {
        this.ws();
        if (this.s[this.pos] === '{') {
            this.pos++;
            const node = this.seq('}', depth + 1);
            this.pos++;
            return node;
        }
        const node = this.atom(depth + 1);
        if (node.start === undefined || node.end === undefined)
            this.fail();
        node.argument = true;
        return node;
    }
    atom(depth) {
        if (depth > 64 || ++this.count > 4000)
            this.fail();
        const start = this.pos, ch = this.s[this.pos++];
        if (ch === undefined)
            this.fail();
        if (ch === '{') {
            const node = this.seq('}', depth + 1);
            this.pos++;
            return node;
        }
        if (ch === '\\') {
            const m = /^[A-Za-z]+/.exec(this.s.slice(this.pos));
            const cmd = m ? m[0] : this.s[this.pos] || '';
            this.pos += cmd.length;
            if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac')
                return { tag: 'mfrac', children: [this.arg(depth + 1), this.arg(depth + 1)] };
            if (cmd === 'sqrt') {
                this.ws();
                let index;
                if (this.s[this.pos] === '[') {
                    this.pos++;
                    index = this.seq(']', depth + 1);
                    this.pos++;
                }
                const arg = this.arg(depth + 1);
                return index ? { tag: 'mroot', children: [arg, index] } : { tag: 'msqrt', children: [arg] };
            }
            if (spaces.has(cmd))
                return { tag: 'mspace', children: [] };
            if (Object.hasOwn(glyphs, cmd))
                return leaf(glyphs[cmd], start, this.pos);
            if (['{', '}', '|', '%'].includes(cmd))
                return leaf(cmd, start, this.pos);
            this.fail();
        }
        if (!/^[\p{L}\p{N}+\-=−×÷±<>!.,:;|()[\]′'∞≤≥≠≈]$/u.test(ch))
            this.fail();
        return leaf(ch, start, this.pos);
    }
}
export function parseVisual(source) {
    if (source.length > 8000)
        throw Error('Формула слишком длинная.');
    const reader = new Reader(source);
    const tree = reader.seq();
    if (reader.pos !== source.length)
        reader.fail();
    return tree;
}
export function targets(tree) { const out = []; function walk(p) { if (p.start !== undefined && p.end !== undefined)
    out.push(p); p.children.forEach(walk); } walk(tree); return out.sort((a, b) => a.start - b.start || a.end - b.end); }
const unicode = { '−': '-', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '→': '\\to ' };
for (const [cmd, glyph] of Object.entries(glyphs))
    if (glyph.length === 1 && !Object.hasOwn(unicode, glyph))
        unicode[glyph] = '\\' + cmd + ' ';
/** Only plain symbols; do not interpret user text as LaTeX commands. */
export function plainToLatex(value) { if (value.length > 200)
    throw Error('Введите не более 200 символов за один раз.'); let result = ''; for (const ch of value) {
    if (Object.hasOwn(unicode, ch))
        result += unicode[ch];
    else if (/^[\p{L}\p{N}+\-=<>!.,:;|()[\]' ]$/u.test(ch))
        result += ch;
    else
        throw Error('Используйте математические кнопки для дробей, степеней и корней.');
} return result; }
export function editVisual(source, target, value, mode = 'replace') {
    const raw = source.slice(target.start, target.end);
    let start = target.start, end = target.end;
    if (target.argument) {
        if (mode === 'before')
            value = value + raw;
        else if (mode === 'after')
            value = raw + value;
        value = '{' + value + '}';
    }
    else if (mode === 'before')
        end = start;
    else if (mode === 'after')
        start = end;
    const left = source.slice(0, start), right = source.slice(end);
    let insert = value;
    if (/\\[A-Za-z]+$/.test(left) && /^[A-Za-z]/.test(insert || right))
        insert = ' ' + insert;
    if (/\\[A-Za-z]+$/.test(insert) && /^[A-Za-z]/.test(right))
        insert += ' ';
    const result = left + insert + right;
    parseVisual(result);
    return { source: result, cursor: start + insert.length };
}
//# sourceMappingURL=visual-formula.js.map