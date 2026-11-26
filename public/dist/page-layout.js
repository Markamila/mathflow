// Detect horizontal ink bands. This is deliberately a proposal, not a classifier.
export function proposeRegions(rgba, width, height, gap = 24) {
    if (width < 1 || height < 1 || rgba.length !== width * height * 4 || !Number.isFinite(gap) || gap < 1)
        throw Error('Некорректное изображение.');
    const rows = [];
    for (let y = 0; y < height; y++) {
        let left = width, right = -1, count = 0;
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
            if (rgba[i + 3] > 100 && (.299 * r + .587 * g + .114 * b) < 145) {
                left = Math.min(left, x);
                right = x;
                count++;
            }
        } // Ignore isolated specks and near-full-width notebook rules.
        if (count >= Math.max(2, Math.floor(width * .002)) && count < width * .85)
            rows.push({ y, left, right });
    }
    const bands = [];
    let band;
    for (const row of rows) {
        if (!band || row.y - band.bottom > gap) {
            band = { left: row.left, top: row.y, right: row.right + 1, bottom: row.y + 1 };
            bands.push(band);
        }
        else {
            band.left = Math.min(band.left, row.left);
            band.right = Math.max(band.right, row.right + 1);
            band.bottom = row.y + 1;
        }
    }
    return bands.filter(b => b.bottom - b.top >= 5 && b.right - b.left >= 5).slice(0, 50).map(b => ({ left: Math.max(0, b.left - 8), top: Math.max(0, b.top - 5), right: Math.min(width, b.right + 8), bottom: Math.min(height, b.bottom + 5) }));
}
export function orderedRegions(regions) { return [...regions].sort((a, b) => a.top - b.top || a.left - b.left); }
//# sourceMappingURL=page-layout.js.map