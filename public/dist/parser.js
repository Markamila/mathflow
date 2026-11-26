const symbols = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', phi: 'φ', omega: 'ω', infty: '∞', Delta: 'Δ', Omega: 'Ω' };
const functions = new Set(['sqrt', 'root', 'sin', 'cos', 'tan', 'ln', 'log', 'abs']);
const aliases = { '−': '-', '×': '*', '·': '*', '≤': '<=', '≥': '>=', '≠': '!=', '±': '+-' };
const relations = new Set(['=', '!=', '<', '>', '<=', '>=']);
class ParseFault extends Error {
    diagnostic;
    incomplete;
    constructor(diagnostic, incomplete) {
        super(diagnostic.message);
        this.diagnostic = diagnostic;
        this.incomplete = incomplete;
    }
}
function fail(code, message, t, incomplete = t.kind === 'eof') { throw new ParseFault({ code, message, span: { start: t.start, end: t.end }, severity: 'error' }, incomplete); }
function lex(s) {
    const result = [];
    let i = 0;
    while (i < s.length) {
        const start = i, ch = s[i];
        if (/\s/u.test(ch)) {
            i++;
            continue;
        }
        let kind = 'op', value = ch;
        const rest = s.slice(i);
        const number = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/.exec(rest);
        const name = /^[A-Za-z]+/.exec(rest);
        if (number) {
            kind = 'number';
            value = number[0];
            i += value.length;
        }
        else if (name) {
            value = name[0];
            kind = Object.hasOwn(symbols, value) ? 'symbol' : 'name';
            i += value.length;
        }
        else if (Object.values(symbols).includes(ch)) {
            kind = 'symbol';
            i++;
        }
        else {
            const pair = rest.slice(0, 2);
            if (['<=', '>=', '!=', '+-', '-+'].includes(pair)) {
                value = pair;
                i += 2;
            }
            else {
                value = aliases[ch] ?? ch;
                i++;
                if (!'+-*/^_!(),=<>'.includes(ch) && !Object.hasOwn(aliases, ch))
                    fail('E_CHARACTER', `Недопустимый символ: ${ch}`, { kind: 'op', value: ch, start, end: i });
            }
        }
        result.push({ kind, value, start, end: i });
        if (result.length > 2048)
            fail('E_LIMIT', 'Слишком много токенов', result[result.length - 1]);
    }
    result.push({ kind: 'eof', value: '', start: s.length, end: s.length });
    return result;
}
const bp = { '=': 10, '!=': 10, '<': 10, '>': 10, '<=': 10, '>=': 10, '+': 20, '-': 20, '+-': 20, '-+': 20, '*': 30, '/': 30, 'implicit': 30, '^': 40, '_': 50, '!': 50 };
const span = (start, end) => ({ start, end });
class Parser {
    tokens;
    pos = 0;
    depth = 0;
    nodes = 0;
    diagnostics = [];
    constructor(tokens) {
        this.tokens = tokens;
    }
    peek() { return this.tokens[this.pos]; }
    take() { const t = this.peek(); if (t.kind !== 'eof')
        this.pos++; return t; }
    expect(value) { const t = this.peek(); if (t.value !== value)
        fail('E_EXPECTED', `Ожидается «${value}»`, t); return this.take(); }
    node(n) { if (++this.nodes > 4096)
        fail('E_LIMIT', 'Слишком сложное выражение', this.peek(), false); return n; }
    parse() { const n = this.expr(0); if (this.peek().kind !== 'eof')
        fail('E_UNEXPECTED', 'Лишний символ или разделитель', this.peek()); return n; }
    expr(min) {
        if (++this.depth > 96)
            fail('E_DEPTH', 'Слишком глубокая вложенность', this.peek(), false);
        try {
            let left = this.prefix();
            while (true) {
                const t = this.peek();
                let op = t.value;
                const implicit = t.kind === 'number' || t.kind === 'name' || t.kind === 'symbol' || op === '(';
                if (implicit)
                    op = 'implicit';
                const p = bp[op];
                if (p === undefined || p < min)
                    break;
                if (implicit && t.kind === 'number' && left.kind === 'number')
                    fail('E_ADJACENT_NUMBERS', 'Между числами нужен оператор', t, false);
                if (!implicit)
                    this.take();
                if (op === '!') {
                    left = this.node({ kind: 'factorial', operand: left, span: span(left.span.start, t.end) });
                    continue;
                }
                if (op === '_') {
                    if (left.kind === 'subscript')
                        fail('E_SUBSCRIPT', 'Повторный нижний индекс', t, false);
                    const next = this.peek();
                    if (!['name', 'number', 'symbol'].includes(next.kind) && next.value !== '(')
                        fail('E_SUBSCRIPT', 'Введите индекс', next);
                    const index = this.prefix();
                    left = this.node({ kind: 'subscript', base: left, index, span: span(left.span.start, index.span.end) });
                    continue;
                }
                const right = this.expr(op === '^' ? p : p + 1);
                const range = span(left.span.start, right.span.end);
                if (op === '/')
                    left = this.node({ kind: 'fraction', numerator: left, denominator: right, span: range });
                else if (op === '^')
                    left = this.node({ kind: 'power', base: left, exponent: right, span: range });
                else if (relations.has(op))
                    left = this.node(left.kind === 'relation' ? { kind: 'relation', first: left.first, rest: [...left.rest, { op, operand: right }], span: range } : { kind: 'relation', first: left, rest: [{ op, operand: right }], span: range });
                else {
                    if (op === 'implicit' && left.kind === 'fraction')
                        this.diagnostics.push({ code: 'W_FRACTION', message: 'Уточните знаменатель скобками, если нужно', span: range, severity: 'warning' });
                    left = this.node({ kind: 'binary', op, left, right, span: range });
                }
            }
            return left;
        }
        finally {
            this.depth--;
        }
    }
    prefix() {
        const t = this.take();
        const s = span(t.start, t.end);
        if (t.kind === 'number')
            return this.node({ kind: 'number', value: t.value, span: s });
        if (t.kind === 'symbol')
            return this.node({ kind: 'symbol', value: symbols[t.value] ?? t.value, span: s });
        if (t.value === '+' || t.value === '-') {
            const operand = this.expr(35);
            return this.node({ kind: 'unary', op: t.value, operand, span: span(t.start, operand.span.end) });
        }
        if (t.value === '(') {
            const child = this.expr(0);
            const end = this.expect(')');
            return this.node({ kind: 'group', child, span: span(t.start, end.end) });
        }
        if (t.kind === 'name') {
            if (!functions.has(t.value))
                return this.node({ kind: 'identifier', value: t.value, span: s });
            this.expect('(');
            const arg = this.expr(0);
            let second = null;
            if (t.value === 'root') {
                this.expect(',');
                second = this.expr(0);
            }
            const end = this.expect(')');
            const range = span(t.start, end.end);
            if (t.value === 'sqrt')
                return this.node({ kind: 'root', radicand: arg, degree: null, span: range });
            if (t.value === 'root' && second)
                return this.node({ kind: 'root', radicand: second, degree: arg, span: range });
            return this.node({ kind: 'function', name: t.value, arg, span: range });
        }
        return fail('E_EXPRESSION', 'Ожидается число, переменная или выражение', t);
    }
}
export function parse(source) {
    try {
        if (source.length > 4096)
            fail('E_LIMIT', 'Формула длиннее 4096 символов', { kind: 'op', value: '', start: 4096, end: source.length }, false);
        const p = new Parser(lex(source));
        const ast = p.parse();
        return { status: 'valid', ast, diagnostics: p.diagnostics };
    }
    catch (error) {
        if (error instanceof ParseFault)
            return { status: error.incomplete ? 'incomplete' : 'invalid', ast: null, diagnostics: [error.diagnostic] };
        throw error;
    }
}
//# sourceMappingURL=parser.js.map