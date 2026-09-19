import { activeView, allCells, members, cellPosition, effectiveRelationStyle } from './core.js';
import { clamp } from './util.js';
export const HEX = 62;
export const SQRT3 = Math.sqrt(3);
export function axialToPixel(q, r) { return { x: HEX * SQRT3 * (q + r / 2), y: HEX * 1.5 * r }; }
export function pixelToAxial(x, y) { let q = (SQRT3 * x / 3 - y / 3) / HEX, r = 2 * y / 3 / HEX; let a = Math.round(q), b = Math.round(r), c = Math.round(-q - r); const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r); if (da > db && da > dc)
    a = -b - c;
else if (db > dc)
    b = -a - c; return { q: a || 0, r: b || 0 }; }
export const hexPoints = (x = 0, y = 0, radius = HEX) => Array.from({ length: 6 }, (_, i) => { const angle = (i * 60 - 90) * Math.PI / 180; return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) }; });
export const pointString = points => points.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
export function bounds(points, pad = 0) { if (!points.length)
    return { x: -300, y: -250, width: 600, height: 500 }; const xs = points.map(p => p.x), ys = points.map(p => p.y); const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad; return { x, y, width: Math.max(...xs) - x + pad, height: Math.max(...ys) - y + pad }; }
export const overlap = (a, b, pad = 0) => a.x < b.x + b.width + pad && a.x + a.width + pad > b.x && a.y < b.y + b.height + pad && a.y + a.height + pad > b.y;
export const inBox = (p, b, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.width + pad && p.y >= b.y - pad && p.y <= b.y + b.height + pad;
export const rectPoints = b => [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }];
export function roundPath(points, r = 10) { if (points.length < 3)
    return ''; let d = ''; for (let i = 0; i < points.length; i++) {
    const prev = points[(i + points.length - 1) % points.length], cur = points[i], next = points[(i + 1) % points.length];
    const a = Math.hypot(prev.x - cur.x, prev.y - cur.y), b = Math.hypot(next.x - cur.x, next.y - cur.y);
    const rr = Math.min(r, a / 3, b / 3);
    const p1 = { x: cur.x + (prev.x - cur.x) * rr / a, y: cur.y + (prev.y - cur.y) * rr / a }, p2 = { x: cur.x + (next.x - cur.x) * rr / b, y: cur.y + (next.y - cur.y) * rr / b };
    d += `${i ? 'L' : 'M'}${p1.x},${p1.y}Q${cur.x},${cur.y} ${p2.x},${p2.y}`;
} return d + 'Z'; }
/** Union boundary of the actual axial cells; disconnected pieces stay disconnected. */
export function membrane(cells) { const key = p => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`; const edges = new Map(); for (const c of cells) {
    const points = hexPoints(c.px, c.py);
    for (let i = 0; i < 6; i++) {
        const a = points[i], b = points[(i + 1) % 6], ka = key(a), kb = key(b);
        const k = [ka, kb].sort().join('|');
        if (edges.has(k))
            edges.delete(k);
        else
            edges.set(k, { a, b, ka, kb });
    }
} const byStart = new Map(); for (const e of edges.values())
    byStart.set(e.ka, e); const remaining = new Set(edges.values()), loops = []; while (remaining.size) {
    const start = remaining.values().next().value;
    const pts = [];
    let e = start;
    let guard = 0;
    while (e && remaining.has(e) && guard++ < 100000) {
        pts.push(e.a);
        remaining.delete(e);
        e = byStart.get(e.kb);
    }
    if (pts.length >= 3)
        loops.push(pts);
} return loops.map(poly => { const expanded = poly.map((cur, i) => { const prev = poly[(i + poly.length - 1) % poly.length], next = poly[(i + 1) % poly.length]; const n1 = { x: cur.y - prev.y, y: prev.x - cur.x }, n2 = { x: next.y - cur.y, y: cur.x - next.x }; const a = Math.hypot(n1.x, n1.y), b = Math.hypot(n2.x, n2.y); let nx = n1.x / a + n2.x / b, ny = n1.y / a + n2.y / b; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; return { x: cur.x + nx * 12, y: cur.y + ny * 12 }; }); return { points: expanded, path: roundPath(expanded, 13) }; }); }
export function prepareScene(p, v = activeView(p)) {
    const cells = allCells(p, v).map(c => { const pt = v.grammar === 'axes' ? { x: (c.x - .5) * 1280, y: (.5 - c.y) * 780 } : axialToPixel(c.q, c.r); return { ...c, px: pt.x, py: pt.y, box: { x: pt.x - HEX * .87, y: pt.y - HEX, width: HEX * 1.74, height: HEX * 2 } }; });
    const cellMap = new Map(cells.map(c => [c.id, c]));
    const groups = p.clusters.map((c, i) => { const mem = cells.filter(n => n.clusterId === c.id); const box = bounds(mem.flatMap(n => hexPoints(n.px, n.py)), 14); return { ...c, index: i + 1, cells: mem, box, center: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, loops: v.grammar === 'axes' ? [] : membrane(mem) }; });
    const groupMap = new Map(groups.map(g => [g.id, g]));
    const titles = [];
    const annotations = p.annotations.map(a => ({ ...a, ...(v.annotationPositions[a.id] || {}), box: { x: (v.annotationPositions[a.id]?.x ?? a.x), y: (v.annotationPositions[a.id]?.y ?? a.y), width: a.width, height: Math.max(76, a.size * 1.6 * (Math.ceil((a.body.length + a.title.length) / Math.max(15, a.width / a.size * 1.7)) + 1)) } }));
    if (v.grammar !== 'axes')
        for (const g of groups) {
            if (!g.cells.length)
                continue;
            const width = Math.max(160, Math.min(440, g.title.length * 18 + 32)), height = 54;
            const b = g.box;
            const manual = v.clusterStyles[g.id]?.title;
            const candidates = [{ x: b.x + b.width / 2 - width / 2, y: b.y - height - 19 }, { x: b.x, y: b.y - height - 19 }, { x: b.x + b.width - width, y: b.y - height - 19 }, { x: b.x - width - 30, y: b.y + b.height / 2 - height / 2 }, { x: b.x + b.width + 30, y: b.y + b.height / 2 - height / 2 }, { x: b.x + b.width / 2 - width / 2, y: b.y + b.height + 28 }];
            let best = null;
            for (let i = 0; i < candidates.length; i++) {
                const rect = { ...candidates[i], width, height };
                const cost = cells.filter(c => overlap(rect, c.box, 12)).length * 1000 + titles.filter(t => overlap(rect, t.box, 18)).length * 2000 + annotations.filter(a => overlap(rect, a.box, 15)).length * 3000 + i * 2;
                if (!best || cost < best.cost)
                    best = { box: rect, cost };
            }
            const box = manual ? { x: manual.x, y: manual.y, width, height } : best.box;
            const title = { id: g.id, title: g.title, index: g.index, count: g.cells.length, color: g.color, box, x: box.x, y: box.y + 32 };
            titles.push(title);
            g.titleBox = box;
        }
    const points = [...cells.flatMap(c => hexPoints(c.px, c.py)), ...titles.flatMap(t => rectPoints(t.box)), ...annotations.flatMap(a => rectPoints(a.box))];
    if (v.grammar === 'axes')
        points.push({ x: -730, y: -480 }, { x: 730, y: 490 });
    return { cells, cellMap, groups, groupMap, titles, annotations, box: bounds(points, 45), view: v, project: p };
}
function endpoint(scene, ep, towards) { if (ep.type === 'hex') {
    const c = scene.cellMap.get(ep.id);
    return c ? { x: c.px, y: c.py, radius: HEX - 3, ep } : null;
} const g = scene.groupMap.get(ep.id); if (!g || !g.cells.length)
    return null; const dx = towards.x - g.center.x, dy = towards.y - g.center.y; let chosen = g.cells[0], best = -Infinity; for (const c of g.cells) {
    const val = c.px * dx + c.py * dy;
    if (val > best) {
        best = val;
        chosen = c;
    }
} return { x: chosen.px, y: chosen.py, radius: HEX + 13, ep }; }
function epCenter(scene, ep) { const obj = ep.type === 'hex' ? scene.cellMap.get(ep.id) : scene.groupMap.get(ep.id); return obj ? (ep.type === 'hex' ? { x: obj.px, y: obj.py } : obj.center) : null; }
export function segmentIntersection(a, b, c, d) { const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-7)
    return null; const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + t * dx, y: a.y + t * dy, t } : null; }
function anchor(e, t) { const points = hexPoints(e.x, e.y, e.radius); const end = { x: e.x + (t.x - e.x) * 1000, y: e.y + (t.y - e.y) * 1000 }; let nearest = null; for (let i = 0; i < 6; i++) {
    const a = segmentIntersection(e, end, points[i], points[(i + 1) % 6]);
    if (a && (!nearest || a.t < nearest.t))
        nearest = a;
} return nearest ? { x: nearest.x, y: nearest.y } : { x: e.x, y: e.y }; }
export function bezier(a, c1, c2, b, t) { const u = 1 - t; return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y }; }
function routeCandidate(start, end, bend, advance, manual) { const dx = end.x - start.x, dy = end.y - start.y, len = Math.hypot(dx, dy) || 1, normal = { x: -dy / len, y: dx / len }; const offset = bend * Math.min(len, 620); const mx = (start.x + end.x) / 2, my = (start.y + end.y) / 2; const handle = manual || { x: mx + normal.x * offset, y: my + normal.y * offset }; const c1 = { x: start.x + dx * advance + (handle.x - mx), y: start.y + dy * advance + (handle.y - my) }, c2 = { x: end.x - dx * advance + (handle.x - mx), y: end.y - dy * advance + (handle.y - my) }; const a = anchor(start, c1), b = anchor(end, c2); return { a, b, c1, c2, handle, bend, advance, points: Array.from({ length: 29 }, (_, i) => bezier(a, c1, c2, b, i / 28)), d: `M${a.x},${a.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}` }; }
function obstaclesIndex(scene) { const bins = new Map(), size = HEX * 2.4; for (const cell of scene.cells) {
    const x = Math.floor(cell.px / size), y = Math.floor(cell.py / size);
    const key = `${x},${y}`;
    if (!bins.has(key))
        bins.set(key, []);
    bins.get(key).push(cell);
} return { query(p) { const a = []; const x = Math.floor(p.x / size), y = Math.floor(p.y / size); for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
            a.push(...bins.get(`${x + dx},${y + dy}`) || []); return a; } }; }
export function routeRelations(scene, relations = scene.project.relations, cache = new Map()) {
    const out = [], obs = obstaclesIndex(scene), extra = [...scene.titles.map(t => t.box), ...scene.annotations.map(a => a.box)];
    for (const rel of relations) {
        const style = scene.view.relationStyles[rel.id] || {};
        if (style.hidden)
            continue;
        const from = epCenter(scene, rel.from), to = epCenter(scene, rel.to);
        if (!from || !to)
            continue;
        const r = { ...rel, routing: { ...rel.routing, ...style.routing } };
        const start = endpoint(scene, rel.from, to), end = endpoint(scene, rel.to, from);
        if (!start || !end)
            continue;
        let selected;
        const effective = effectiveRelationStyle(scene.project, r, scene.view);
        if (effective === 'edge') {
            const a = hexPoints(from.x, from.y), b = hexPoints(to.x, to.y);
            const shared = a.filter(x => b.some(y => Math.hypot(x.x - y.x, x.y - y.y) < .01));
            if (shared.length === 2) {
                const mid = { x: (shared[0].x + shared[1].x) / 2, y: (shared[0].y + shared[1].y) / 2 }, dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy);
                selected = { a: shared[0], b: shared[1], points: shared, d: `M${shared[0].x},${shared[0].y}L${shared[1].x},${shared[1].y}`, labelPoint: { x: mid.x - dy / len * 25, y: mid.y + dx / len * 25 }, handle: mid, direction: { a: { x: mid.x - dx / len * 12, y: mid.y - dy / len * 12 }, b: { x: mid.x + dx / len * 12, y: mid.y + dy / len * 12 } } };
            }
        }
        if (!selected) {
            let candidates = [];
            if (r.routing.mode === 'manual' && r.routing.handle)
                candidates = [routeCandidate(start, end, r.routing.bend || 0, r.routing.advance ?? .35, r.routing.handle)];
            else if (r.routing.mode === 'assisted')
                candidates = [routeCandidate(start, end, r.routing.bend ?? .25, r.routing.advance ?? .35)];
            else {
                const len = Math.hypot(end.x - start.x, end.y - start.y), max = len < 170 ? .22 : 1;
                for (const bend of [0, .16, -.16, .32, -.32, .52, -.52, .78, -.78])
                    for (const advance of [.32, .52])
                        candidates.push(routeCandidate(start, end, clamp(bend, -max, max), advance));
            }
            let best = Infinity;
            for (const c of candidates) {
                let cost = Math.abs(c.bend) * 10;
                let hardCollisions = 0, crossings = 0;
                const exempt = new Set([r.from.type === 'hex' ? r.from.id : '', r.to.type === 'hex' ? r.to.id : '']);
                for (let i = 1; i < c.points.length - 1; i++) {
                    const pt = c.points[i];
                    for (const cell of obs.query(pt)) {
                        if (exempt.has(cell.id))
                            continue;
                        const belongs = (r.from.type === 'cluster' && cell.clusterId === r.from.id) || (r.to.type === 'cluster' && cell.clusterId === r.to.id);
                        const dist = Math.hypot(pt.x - cell.px, pt.y - cell.py);
                        if (dist < HEX + (belongs ? 5 : 19)) {
                            cost += belongs ? 500 : 180;
                            hardCollisions++;
                        }
                        else if (dist < HEX + 30)
                            cost += 5;
                    }
                    for (const b of extra)
                        if (inBox(pt, b, 12)) {
                            cost += 500;
                            hardCollisions++;
                        }
                }
                const prev = cache.get(r.id);
                if (prev)
                    cost += Math.abs(c.bend - prev.bend) * 5;
                for (const previous of out.slice(-35)) {
                    if ([r.from.id, r.to.id].some(id => [previous.from.id, previous.to.id].includes(id)))
                        continue;
                    for (let i = 2; i < c.points.length; i += 3)
                        for (let j = 2; j < previous.points.length; j += 3)
                            if (segmentIntersection(c.points[i - 2], c.points[i], previous.points[j - 2], previous.points[j])) {
                                cost += 50;
                                crossings++;
                            }
                }
                // Tangents must point out of the source and into the destination.
                if ((c.c1.x - c.a.x) * (c.a.x - start.x) + (c.c1.y - c.a.y) * (c.a.y - start.y) < 0)
                    cost += 100000;
                if ((c.b.x - c.c2.x) * (end.x - c.b.x) + (c.b.y - c.c2.y) * (end.y - c.b.y) < 0)
                    cost += 100000;
                if (cost < best) {
                    best = cost;
                    selected = { ...c, score: cost, hardCollisions, crossings };
                }
            }
            cache.set(r.id, { bend: selected.bend });
            let labelBest = null;
            for (const t of [.5, .36, .64])
                for (const offset of [-14, 18, -32, 32]) {
                    const mid = bezier(selected.a, selected.c1, selected.c2, selected.b, t), next = bezier(selected.a, selected.c1, selected.c2, selected.b, t + .01);
                    const dx = next.x - mid.x, dy = next.y - mid.y, len = Math.hypot(dx, dy) || 1;
                    const pt = { x: mid.x - dy / len * offset, y: mid.y + dx / len * offset };
                    const box = { x: pt.x - (r.label || '').length * 3.7 - 9, y: pt.y - 12, width: (r.label || '').length * 7.4 + 18, height: 24 };
                    let cost = obs.query(pt).filter(c => overlap(c.box, box, 8)).length * 100 + extra.filter(b => overlap(b, box, 6)).length * 100 + Math.abs(t - .5) * 10 + Math.abs(offset) * .01;
                    if (!labelBest || cost < labelBest.cost)
                        labelBest = { ...pt, box, cost };
                }
            selected.labelPoint = labelBest;
            if (r.label)
                extra.push(labelBest.box);
        }
        if (effective === 'edge' && r.label) {
            const mid = selected.handle, dx = selected.b.x - selected.a.x, dy = selected.b.y - selected.a.y, len = Math.hypot(dx, dy) || 1;
            let best = null;
            for (const offset of [-62, 62, -100, 100, -150, 150]) {
                const point = { x: mid.x + dx / len * offset, y: mid.y + dy / len * offset };
                const box = { x: point.x - r.label.length * 3.8 - 10, y: point.y - 13, width: r.label.length * 7.6 + 20, height: 25 };
                const cost = scene.cells.filter(c => overlap(c.box, box, 8)).length * 200 + extra.filter(b => overlap(b, box, 8)).length * 200 + Math.abs(offset) * .03;
                if (!best || cost < best.cost)
                    best = { ...point, box, cost };
            }
            selected.labelPoint = best;
            extra.push(best.box);
        }
        out.push({ score: 0, hardCollisions: 0, crossings: 0, ...r, ...selected, effective });
    }
    return out;
}
export function wrapTitle(title, maxChars = 13, maxLines = 3) { const words = String(title).split(/\s+/).flatMap(word => { const parts = []; while (word.length > maxChars) {
    parts.push(word.slice(0, maxChars - 1) + '‐');
    word = word.slice(maxChars - 1);
} if (word)
    parts.push(word); return parts; }), lines = []; let line = ''; for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars && line) {
        lines.push(line);
        line = word;
    }
    else
        line = (line + ' ' + word).trim();
} if (line)
    lines.push(line); if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 1) + '…';
} return lines; }
