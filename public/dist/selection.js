export function rectangle(a, b) {
    return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}
// Preserve complete strokes. A crossing stroke is not silently clipped.
export function selectStrokes(strokes, rect) {
    return strokes.filter(s => s.x.length > 0 && s.x.length === s.y.length && s.x.every((x, i) => x >= rect.left && x <= rect.right && s.y[i] >= rect.top && s.y[i] <= rect.bottom));
}
//# sourceMappingURL=selection.js.map