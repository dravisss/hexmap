/** Bounded, deterministic routing helpers. Coordinates are map/world pixels. */
export function distanceToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
    const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function routeSample(points, t) {
    if (!points.length) return { x: 0, y: 0 };
    const lengths = [], total = points.slice(1).reduce((sum, p, i) => { const d = Math.hypot(p.x - points[i].x, p.y - points[i].y); lengths.push(d); return sum + d; }, 0);
    let remaining = Math.max(0, Math.min(1, t)) * total;
    for (let i = 0; i < lengths.length; i++) {
        if (remaining <= lengths[i]) { const f = remaining / (lengths[i] || 1); return { x: points[i].x + (points[i + 1].x - points[i].x) * f, y: points[i].y + (points[i + 1].y - points[i].y) * f }; }
        remaining -= lengths[i];
    }
    return points.at(-1);
}
function intersectsRect(a, b, rect) {
    let lo = 0, hi = 1;
    for (const [origin, delta, min, max] of [[a.x, b.x - a.x, rect.x, rect.x + rect.width], [a.y, b.y - a.y, rect.y, rect.y + rect.height]]) {
        if (Math.abs(delta) < 1e-8) { if (origin <= min || origin >= max) return false; }
        else { let u = (min - origin) / delta, v = (max - origin) / delta; if (u > v) [u, v] = [v, u]; lo = Math.max(lo, u); hi = Math.min(hi, v); if (lo >= hi) return false; }
    }
    return hi > 0 && lo < 1;
}
/** Nearby edge segments only: spacing does not require comparing every route
 * with every other route as the map grows. */
export class SegmentIndex {
    constructor(size = 100) { this.size = size; this.bins = new Map(); }
    add(route) {
        for (let i = 1; i < route.points.length; i++) {
            const segment = { a: route.points[i - 1], b: route.points[i], route };
            this.visit({ x: Math.min(segment.a.x, segment.b.x), y: Math.min(segment.a.y, segment.b.y), width: Math.abs(segment.b.x - segment.a.x), height: Math.abs(segment.b.y - segment.a.y) }, key => {
                if (!this.bins.has(key)) this.bins.set(key, []); this.bins.get(key).push(segment);
            });
        }
    }
    visit(box, fn) { for (let x = Math.floor(box.x / this.size); x <= Math.floor((box.x + box.width) / this.size); x++) for (let y = Math.floor(box.y / this.size); y <= Math.floor((box.y + box.height) / this.size); y++) fn(`${x},${y}`); }
    query(box) {
        const found = new Set();
        this.visit(box, key => { for (const s of this.bins.get(key) || []) if (Math.max(s.a.x, s.b.x) >= box.x && Math.min(s.a.x, s.b.x) <= box.x + box.width && Math.max(s.a.y, s.b.y) >= box.y && Math.min(s.a.y, s.b.y) <= box.y + box.height) found.add(s); });
        return [...found];
    }
}
class Heap {
    values = [];
    push(value) { const a = this.values; a.push(value); let i = a.length - 1; while (i && a[(i - 1) >> 1].f > value.f) { a[i] = a[(i - 1) >> 1]; i = (i - 1) >> 1; } a[i] = value; }
    pop() { const a = this.values, first = a[0], last = a.pop(); if (a.length) { let i = 0; while (i * 2 + 1 < a.length) { let child = i * 2 + 1; if (child + 1 < a.length && a[child + 1].f < a[child].f) child++; if (a[child].f >= last.f) break; a[i] = a[child]; i = child; } a[i] = last; } return first; }
}
function roundedPolyline(vertices) {
    const points = [vertices[0]], appendLine = p => { const last = points.at(-1), count = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 16)); for (let i = 1; i <= count; i++) points.push({ x: last.x + (p.x - last.x) * i / count, y: last.y + (p.y - last.y) * i / count }); };
    let d = `M${vertices[0].x},${vertices[0].y}`;
    for (let i = 1; i < vertices.length - 1; i++) {
        const a = vertices[i - 1], b = vertices[i], c = vertices[i + 1];
        const ab = Math.hypot(b.x - a.x, b.y - a.y), bc = Math.hypot(c.x - b.x, c.y - b.y), radius = Math.min(9, ab / 4, bc / 4);
        const start = { x: b.x + (a.x - b.x) * radius / ab, y: b.y + (a.y - b.y) * radius / ab }, end = { x: b.x + (c.x - b.x) * radius / bc, y: b.y + (c.y - b.y) * radius / bc };
        d += `L${start.x},${start.y}Q${b.x},${b.y} ${end.x},${end.y}`; appendLine(start);
        for (let j = 1; j <= 6; j++) { const t = j / 6, u = 1 - t; points.push({ x: u * u * start.x + 2 * u * t * b.x + t * t * end.x, y: u * u * start.y + 2 * u * t * b.y + t * t * end.y }); }
    }
    const end = vertices.at(-1); d += `L${end.x},${end.y}`; appendLine(end);
    return { d, points, a: points[0], b: end, c1: vertices[1], c2: vertices.at(-2), handle: routeSample(points, .5), detour: true, bend: 0, advance: .35 };
}
/** A* is a fallback only when ordinary Bezier candidates hit obstacles.
 * Search is spatially bounded and uses a rectangle index rather than all-pairs. */
export function routeDetour(start, end, obstacles) {
    const distance = Math.hypot(end.x - start.x, end.y - start.y), step = Math.max(24, distance / 65), margin = Math.max(280, Math.min(1000, distance * .65));
    const minX = Math.min(start.x, end.x) - margin, maxX = Math.max(start.x, end.x) + margin, minY = Math.min(start.y, end.y) - margin, maxY = Math.max(start.y, end.y) + margin;
    const binSize = 150, bins = new Map();
    for (const rect of obstacles) {
        if (rect.x > maxX || rect.x + rect.width < minX || rect.y > maxY || rect.y + rect.height < minY) continue;
        for (let x = Math.floor(rect.x / binSize); x <= Math.floor((rect.x + rect.width) / binSize); x++) for (let y = Math.floor(rect.y / binSize); y <= Math.floor((rect.y + rect.height) / binSize); y++) { const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(rect); }
    }
    const clear = (a, b) => { const seen = new Set(); for (let x = Math.floor(Math.min(a.x, b.x) / binSize); x <= Math.floor(Math.max(a.x, b.x) / binSize); x++) for (let y = Math.floor(Math.min(a.y, b.y) / binSize); y <= Math.floor(Math.max(a.y, b.y) / binSize); y++) for (const r of bins.get(`${x},${y}`) || []) { if (seen.has(r)) continue; seen.add(r); if (intersectsRect(a, b, r)) return false; } return true; };
    const heap = new Heap(), best = new Map(), parent = new Map();
    const origin = { x: start.x, y: start.y, q: 0, r: 0, key: '0,0', g: 0, f: distance };
    heap.push(origin); best.set(origin.key, 0);
    let final = null, visits = 0;
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
    while (heap.values.length && visits++ < 16000) {
        const current = heap.pop(); if (current.g > best.get(current.key) + 1e-6) continue;
        if (Math.hypot(current.x - end.x, current.y - end.y) < step * 2 && clear(current, end)) { final = current; break; }
        for (const [dq, dr] of dirs) {
            const q = current.q + dq, r = current.r + dr, key = `${q},${r}`, x = start.x + q * step, y = start.y + r * step;
            if (x < minX || x > maxX || y < minY || y > maxY) continue;
            const next = { q, r, x, y, key }; if (!clear(current, next)) continue;
            const turn = current.dq !== undefined && (dq !== current.dq || dr !== current.dr) ? step * .16 : 0;
            const g = current.g + Math.hypot(dq, dr) * step + turn;
            if (g >= (best.get(key) ?? Infinity)) continue;
            best.set(key, g); parent.set(key, current); heap.push({ ...next, dq, dr, g, f: g + Math.hypot(x - end.x, y - end.y) });
        }
    }
    if (!final) return null;
    const reversed = [end]; for (let n = final; n; n = parent.get(n.key)) reversed.push({ x: n.x, y: n.y });
    const raw = reversed.reverse(), vertices = [raw[0]];
    for (let i = 0; i < raw.length - 1;) { let j = raw.length - 1; while (j > i + 1 && !clear(raw[i], raw[j])) j--; vertices.push(raw[j]); i = j; }
    return roundedPolyline(vertices);
}
