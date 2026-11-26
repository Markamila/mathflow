export interface Stroke { x: number[]; y: number[]; width?: number }
export interface Point { x: number; y: number }
export interface Rect { left: number; top: number; right: number; bottom: number }
export function rectangle(a: Point,b: Point): Rect {
 return {left:Math.min(a.x,b.x),top:Math.min(a.y,b.y),right:Math.max(a.x,b.x),bottom:Math.max(a.y,b.y)};
}
// Preserve complete strokes. A crossing stroke is not silently clipped.
export function selectStrokes(strokes: readonly Stroke[],rect: Rect): Stroke[] {
 return strokes.filter(s=>s.x.length>0&&s.x.length===s.y.length&&s.x.every((x,i)=>x>=rect.left&&x<=rect.right&&s.y[i]!>=rect.top&&s.y[i]!<=rect.bottom));
}
