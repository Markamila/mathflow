import { rectangle } from './selection.js';
export const MAX_PHOTO_EDGE = 2400;
export function fitPhoto(width, height, maxEdge = MAX_PHOTO_EDGE) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || !Number.isFinite(maxEdge) || maxEdge < 1)
        throw Error('Некорректный размер изображения.');
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
export function cropBox(rect, width, height) {
    if (!rect)
        return { x: 0, y: 0, width, height };
    const x = Math.max(0, Math.min(width, Math.floor(rect.left))), y = Math.max(0, Math.min(height, Math.floor(rect.top)));
    const right = Math.max(x, Math.min(width, Math.ceil(rect.right))), bottom = Math.max(y, Math.min(height, Math.ceil(rect.bottom)));
    if (right - x < 5 || bottom - y < 5)
        throw Error('Выдели формулу целиком.');
    return { x, y, width: right - x, height: bottom - y };
}
export class PhotoInput {
    canvas;
    changed;
    canEdit;
    source = null;
    rect = null;
    anchor = null;
    pointer = null;
    generation = 0;
    loading = false;
    constructor(canvas, changed, canEdit) {
        this.canvas = canvas;
        this.changed = changed;
        this.canEdit = canEdit;
        canvas.addEventListener('pointerdown', e => {
            if (!this.source || !this.canEdit() || this.pointer !== null || e.button !== 0)
                return;
            e.preventDefault();
            this.pointer = e.pointerId;
            canvas.setPointerCapture(e.pointerId);
            this.anchor = this.coords(e);
            this.rect = rectangle(this.anchor, this.anchor);
            this.redraw();
            this.changed();
        });
        canvas.addEventListener('pointermove', e => { if (e.pointerId !== this.pointer || !this.anchor)
            return; this.rect = rectangle(this.anchor, this.coords(e)); this.redraw(); });
        const finish = (e) => { if (e.pointerId !== this.pointer)
            return; this.pointer = null; this.anchor = null; if (this.rect && (this.rect.right - this.rect.left < 5 || this.rect.bottom - this.rect.top < 5))
            this.rect = null; this.redraw(); this.changed(); };
        for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
            canvas.addEventListener(name, finish);
    }
    get hasImage() { return this.source !== null; }
    get selecting() { return this.pointer !== null; }
    get hasSelection() { return this.rect !== null; }
    get dimensions() { return this.source ? `${this.source.width} × ${this.source.height}` : ''; }
    async load(file) {
        if (file.size > 20 * 1024 * 1024)
            throw Error('Файл больше 20 МБ.');
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'image/x-ms-bmp'].includes(file.type) && !(!file.type && /\.(jpg|jpeg|png|webp|bmp)$/i.test(file.name)))
            throw Error('Выбери JPG, PNG, WebP или BMP.');
        const generation = ++this.generation;
        this.loading = true;
        try {
            const image = await createImageBitmap(file);
            try {
                if (generation !== this.generation)
                    return;
                if (image.width * image.height > 40_000_000)
                    throw Error('Изображение слишком большое. Уменьши его до 40 мегапикселей.');
                const size = fitPhoto(image.width, image.height);
                const source = document.createElement('canvas');
                source.width = size.width;
                source.height = size.height;
                const ctx = source.getContext('2d');
                ctx.fillStyle = 'white';
                ctx.fillRect(0, 0, size.width, size.height);
                ctx.drawImage(image, 0, 0, size.width, size.height);
                this.source = source;
                this.rect = null;
                this.canvas.width = size.width;
                this.canvas.height = size.height;
                this.redraw();
            }
            finally {
                image.close();
            }
        }
        finally {
            if (generation === this.generation)
                this.loading = false;
        }
    }
    reset() { this.rect = null; this.redraw(); this.changed(); }
    remove() { this.generation++; this.loading = false; this.source = null; this.rect = null; this.canvas.width = 1; this.canvas.height = 1; this.changed(); }
    payload() {
        if (!this.source || this.selecting || this.loading)
            throw Error('Сначала загрузи и выдели формулу.');
        const box = cropBox(this.rect, this.source.width, this.source.height);
        const c = document.createElement('canvas');
        c.width = box.width;
        c.height = box.height;
        c.getContext('2d').drawImage(this.source, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
        const url = c.toDataURL('image/jpeg', .95);
        if (!url.startsWith('data:image/jpeg;base64,'))
            throw Error('Не удалось подготовить фото.');
        return { image: url.slice('data:image/jpeg;base64,'.length) };
    }
    coords(e) { const r = this.canvas.getBoundingClientRect(); return { x: Math.max(0, Math.min(this.canvas.width, (e.clientX - r.left) * this.canvas.width / r.width)), y: Math.max(0, Math.min(this.canvas.height, (e.clientY - r.top) * this.canvas.height / r.height)) }; }
    redraw() { if (!this.source)
        return; const ctx = this.canvas.getContext('2d'); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); ctx.drawImage(this.source, 0, 0); if (this.rect) {
        const { left, top, right, bottom } = this.rect;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.34)';
        ctx.fillRect(0, 0, this.canvas.width, top);
        ctx.fillRect(0, bottom, this.canvas.width, this.canvas.height - bottom);
        ctx.fillRect(0, top, left, bottom - top);
        ctx.fillRect(right, top, this.canvas.width - right, bottom - top);
        ctx.strokeStyle = '#0062cc';
        ctx.lineWidth = Math.max(2, this.canvas.width / 350);
        ctx.setLineDash([ctx.lineWidth * 3, ctx.lineWidth * 2]);
        ctx.strokeRect(left, top, right - left, bottom - top);
        ctx.restore();
    } }
}
//# sourceMappingURL=photo.js.map