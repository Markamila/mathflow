// Local three-point weighted average, retaining corners and both endpoints.
export function stabilizeStroke(s) { const x = [...s.x], y = [...s.y]; for (let i = 1; i < x.length - 1; i++) {
    const ax = s.x[i] - s.x[i - 1], ay = s.y[i] - s.y[i - 1], bx = s.x[i + 1] - s.x[i], by = s.y[i + 1] - s.y[i];
    const len = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (len && ((ax * bx + ay * by) / len) > .4) {
        x[i] = (s.x[i - 1] + 2 * s.x[i] + s.x[i + 1]) / 4;
        y[i] = (s.y[i - 1] + 2 * s.y[i] + s.y[i + 1]) / 4;
    }
} return { ...s, x, y }; }
//# sourceMappingURL=stabilize.js.map