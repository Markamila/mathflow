const greek = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'θ': 'theta', 'λ': 'lambda', 'μ': 'mu', 'π': 'pi', 'σ': 'sigma', 'φ': 'phi', 'ω': 'omega', '∞': 'infty', 'Δ': 'Delta', 'Ω': 'Omega' };
const ops = { '*': '\\cdot ', 'implicit': '', '+-': '\\pm ', '-+': '\\mp ', '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' };
const glyph = { '*': '·', 'implicit': '', '+-': '±', '-+': '∓', '<=': '≤', '>=': '≥', '!=': '≠', '-': '−' };
const unwrap = (n) => n.kind === 'group' ? n.child : n;
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function toLatex(n) {
    const f = toLatex;
    switch (n.kind) {
        case 'number': return n.value;
        case 'identifier': return n.value.length > 1 ? `\\mathit{${n.value}}` : n.value;
        case 'symbol': return `\\${greek[n.value]} `;
        case 'group': return `\\left(${f(n.child)}\\right)`;
        case 'unary': return n.op + f(n.operand);
        case 'binary': return f(n.left) + (n.op === 'implicit' ? ' ' : ops[n.op] ?? n.op) + f(n.right);
        case 'fraction': return `\\frac{${f(unwrap(n.numerator))}}{${f(unwrap(n.denominator))}}`;
        case 'power': return `{${f(n.base)}}^{${f(unwrap(n.exponent))}}`;
        case 'subscript': return `{${f(n.base)}}_{${f(unwrap(n.index))}}`;
        case 'factorial': return f(n.operand) + '!';
        case 'root': return `\\sqrt${n.degree ? `[${f(unwrap(n.degree))}]` : ''}{${f(unwrap(n.radicand))}}`;
        case 'function': return n.name === 'abs' ? `\\left|${f(n.arg)}\\right|` : `\\${n.name}\\left(${f(n.arg)}\\right)`;
        case 'relation': return f(n.first) + n.rest.map(r => (ops[r.op] ?? r.op) + f(r.operand)).join('');
    }
}
export function toMathML(n) {
    const f = toMathML, row = (s) => `<mrow>${s}</mrow>`, op = (s) => `<mo>${esc(s)}</mo>`;
    switch (n.kind) {
        case 'number': return `<mn>${esc(n.value)}</mn>`;
        case 'identifier': return `<mi mathvariant="italic">${esc(n.value)}</mi>`;
        case 'symbol': return `<mi>${esc(n.value)}</mi>`;
        case 'group': return row(op('(') + f(n.child) + op(')'));
        case 'unary': return row(op(glyph[n.op] ?? n.op) + f(n.operand));
        case 'binary': return row(f(n.left) + op(n.op === 'implicit' ? '⁢' : glyph[n.op] ?? n.op) + f(n.right));
        case 'fraction': return `<mfrac>${f(unwrap(n.numerator))}${f(unwrap(n.denominator))}</mfrac>`;
        case 'power': return n.base.kind === 'subscript' ? `<msubsup>${f(n.base.base)}${f(unwrap(n.base.index))}${f(unwrap(n.exponent))}</msubsup>` : `<msup>${f(n.base)}${f(unwrap(n.exponent))}</msup>`;
        case 'subscript': return `<msub>${f(n.base)}${f(unwrap(n.index))}</msub>`;
        case 'factorial': return row(f(n.operand) + op('!'));
        case 'root': return n.degree ? `<mroot>${f(unwrap(n.radicand))}${f(unwrap(n.degree))}</mroot>` : `<msqrt>${f(unwrap(n.radicand))}</msqrt>`;
        case 'function': return n.name === 'abs' ? row(op('|') + f(n.arg) + op('|')) : row(`<mi mathvariant="normal">${esc(n.name)}</mi>` + op('⁡') + op('(') + f(n.arg) + op(')'));
        case 'relation': return row(f(n.first) + n.rest.map(r => op(glyph[r.op] ?? r.op) + f(r.operand)).join(''));
    }
}
//# sourceMappingURL=render.js.map