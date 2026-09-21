/** Shared territory geometry: drawing, connection anchors and drop membership
 * use the same outline. No DOM, project mutation or graphics dependency. */
export const TERRITORY_RADIUS = 62;
export const TERRITORY_PADDING = 42;
const directions = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
export const axialPoint = (q, r) => ({ x: TERRITORY_RADIUS * Math.sqrt(3) * (q + r / 2), y: TERRITORY_RADIUS * 1.5 * r });
const corners = (x, y) => Array.from({ length: 6 }, (_, i) => {
    const angle = (i * 60 - 90) * Math.PI / 180;
    return { x: x + TERRITORY_RADIUS * Math.cos(angle), y: y + TERRITORY_RADIUS * Math.sin(angle) };
});
function convexHull(points) {
    const unique = new Map(points.map(p => [`${p.x.toFixed(5)},${p.y.toFixed(5)}`, p]));
    const sorted = [...unique.values()].sort((a, b) => a.x - b.x || a.y - b.y);
    if (sorted.length < 3) return sorted;
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    for (const p of sorted) { while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
    for (const p of [...sorted].reverse()) { while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}
const centerOf = points => points.reduce((a, p) => ({ x: a.x + p.x / points.length, y: a.y + p.y / points.length }), { x: 0, y: 0 });
export function offsetOutline(points, amount) {
    const center = centerOf(points);
    return points.map(p => { const dx = p.x - center.x, dy = p.y - center.y, length = Math.hypot(dx, dy) || 1; return { x: p.x + dx / length * amount, y: p.y + dy / length * amount }; });
}
export function smoothClosedPath(points) {
    if (points.length < 3) return '';
    let d = '';
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length], c = points[(i + 2) % points.length];
        if (!i) d = `M${(a.x + b.x) / 2},${(a.y + b.y) / 2}`;
        d += `Q${b.x},${b.y} ${(b.x + c.x) / 2},${(b.y + c.y) / 2}`;
    }
    return d + 'Z';
}
export function sampleOutline(points, steps = 8) {
    const samples = [];
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length], c = points[(i + 2) % points.length];
        const start = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, end = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
        for (let j = 0; j < steps; j++) {
            const t = j / steps, u = 1 - t;
            samples.push({ x: u * u * start.x + 2 * u * t * b.x + t * t * end.x, y: u * u * start.y + 2 * u * t * b.y + t * t * end.y });
        }
    }
    return samples;
}
export function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[j], b = polygon[i], dx = b.x - a.x, dy = b.y - a.y;
        const cross = (point.x - a.x) * dy - (point.y - a.y) * dx;
        if (Math.abs(cross) < 1e-6 && point.x >= Math.min(a.x, b.x) - 1e-6 && point.x <= Math.max(a.x, b.x) + 1e-6 && point.y >= Math.min(a.y, b.y) - 1e-6 && point.y <= Math.max(a.y, b.y) + 1e-6) return true;
        if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}
export function territoryLoops(cells, padding = TERRITORY_PADDING) {
    if (!cells.length) return [];
    const byPosition = new Map(cells.map(c => [`${c.q},${c.r}`, c]));
    const remaining = new Set(cells), components = [];
    while (remaining.size) {
        const first = remaining.values().next().value, component = [], stack = [first]; remaining.delete(first);
        while (stack.length) {
            const c = stack.pop(); component.push(c);
            for (const [dq, dr] of directions) { const n = byPosition.get(`${c.q + dq},${c.r + dr}`); if (n && remaining.delete(n)) stack.push(n); }
        }
        components.push(component);
    }
    return components.sort((a, b) => b.length - a.length || String(a[0].id).localeCompare(String(b[0].id))).map(component => {
        const hull = convexHull(component.flatMap(c => { const p = Number.isFinite(c.px) ? { x: c.px, y: c.py } : axialPoint(c.q, c.r); return corners(p.x, p.y); }));
        const points = offsetOutline(hull, padding);
        return { points, outline: sampleOutline(points), inner: offsetOutline(hull, padding - 10), outer: offsetOutline(hull, padding + 10), path: smoothClosedPath(points), center: centerOf(hull), ids: component.map(c => c.id) };
    });
}
