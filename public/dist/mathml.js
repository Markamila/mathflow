const ns = 'http://www.w3.org/1998/Math/MathML';
const allowed = new Set('math mrow mi mn mo mtext mspace mfrac msqrt mroot msup msub msubsup munderover munder mover mtable mtr mtd mfenced mstyle menclose mpadded mphantom mmultiscripts mprescripts none semantics'.split(' '));
export function safeMathML(xml) { const parsed = new DOMParser().parseFromString(xml, 'application/xml'); const root = parsed.documentElement; if (root.localName !== 'math' || root.namespaceURI !== ns || parsed.querySelector('parsererror'))
    throw Error('Не удалось показать формулу.'); let nodes = 0; function clean(el, depth = 0) { if (depth > 100 || ++nodes > 10000)
    throw Error('Слишком сложная формула.'); const target = document.createElementNS(ns, el.localName); for (const key of ['display', 'mathvariant', 'stretchy', 'fence', 'separator', 'accent', 'accentunder', 'columnalign', 'rowalign', 'open', 'close', 'separators', 'linethickness', 'notation']) {
    const value = el.getAttribute(key);
    if (value !== null && value.length < 100)
        target.setAttribute(key, value);
} for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE)
        target.append(document.createTextNode(child.textContent || ''));
    else if (child instanceof Element && child.namespaceURI === ns && allowed.has(child.localName))
        target.append(clean(child, depth + 1));
} return target; } const math = clean(root); math.setAttribute('display', 'block'); return math; }
//# sourceMappingURL=mathml.js.map