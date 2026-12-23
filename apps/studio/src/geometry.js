import { activeView, allCells, members, cellPosition, effectiveRelationStyle } from './core.js';
import { clamp } from './util.js';
import { territoryLoops, pointInPolygon } from './territory.js';
import { routeDetour, routeSample, distanceToSegment, SegmentIndex } from './routing-support.js';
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
/** Rounded shells stay separate for disconnected components, including holes. */
export const membrane = territoryLoops;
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
    const points = [...cells.flatMap(c => hexPoints(c.px, c.py)), ...groups.flatMap(g => g.loops.flatMap(loop => loop.points)), ...titles.flatMap(t => rectPoints(t.box)), ...annotations.flatMap(a => rectPoints(a.box))];
    if (v.grammar === 'axes')
        points.push({ x: -730, y: -480 }, { x: 730, y: 490 });
    return { cells, cellMap, groups, groupMap, titles, annotations, box: bounds(points, 45), view: v, project: p };
}
function endpoint(scene, ep, towards) { if (ep.type === 'hex') {
    const c = scene.cellMap.get(ep.id);
    return c ? { x: c.px, y: c.py, radius: HEX - 3, ep } : null;
} const g = scene.groupMap.get(ep.id); if (!g || !g.cells.length) return null;
    // Cluster edges attach to the actual drawn shell, never a member hexagon.
    const loops = g.loops.length ? g.loops : territoryLoops(g.cells);
    const loop = [...loops].sort((a, b) => Math.hypot(a.center.x - towards.x, a.center.y - towards.y) - Math.hypot(b.center.x - towards.x, b.center.y - towards.y))[0];
    return loop ? { ...loop.center, polygon: loop.outline, radius: 0, ep } : null;
}
function epCenter(scene, ep) { const obj = ep.type === 'hex' ? scene.cellMap.get(ep.id) : scene.groupMap.get(ep.id); return obj ? (ep.type === 'hex' ? { x: obj.px, y: obj.py } : obj.center) : null; }
export function segmentIntersection(a, b, c, d) { const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-7)
    return null; const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + t * dx, y: a.y + t * dy, t } : null; }
function anchor(e, t) { const points = e.polygon || hexPoints(e.x, e.y, e.radius); const end = { x: e.x + (t.x - e.x) * 1000, y: e.y + (t.y - e.y) * 1000 }; let nearest = null; for (let i = 0; i < points.length; i++) {
    const a = segmentIntersection(e, end, points[i], points[(i + 1) % points.length]);
    if (a && (!nearest || a.t < nearest.t))
        nearest = a;
} return nearest ? { x: nearest.x, y: nearest.y } : { x: e.x, y: e.y }; }
export function bezier(a, c1, c2, b, t) { const u = 1 - t; return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y }; }
function routeCandidate(start, end, bend, advance, manual) { const dx = end.x - start.x, dy = end.y - start.y, len = Math.hypot(dx, dy) || 1, normal = { x: -dy / len, y: dx / len }; const offset = bend * Math.min(len, 620); const mx = (start.x + end.x) / 2, my = (start.y + end.y) / 2; const handle = manual || { x: mx + normal.x * offset, y: my + normal.y * offset }; const c1 = { x: start.x + dx * advance + (handle.x - mx), y: start.y + dy * advance + (handle.y - my) }, c2 = { x: end.x - dx * advance + (handle.x - mx), y: end.y - dy * advance + (handle.y - my) }; const a = anchor(start, c1), b = anchor(end, c2); return { a, b, c1, c2, handle, bend, advance, points: Array.from({ length: Math.max(25, Math.min(97, Math.ceil(len / 18) + 1)) }, (_, i) => bezier(a, c1, c2, b, i / (Math.max(25, Math.min(97, Math.ceil(len / 18) + 1)) - 1))), d: `M${a.x},${a.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}` }; }
export function connectionGuide(scene, from, cursor, to = null) {
    const destination = to ? epCenter(scene, to) : cursor;
    if (!destination) return null;
    const start = endpoint(scene, from, destination);
    const end = to ? endpoint(scene, to, start || destination) : { ...destination, radius: 0 };
    if (!start || !end) return null;
    return routeCandidate(start, end, .12, .35);
}
function obstaclesIndex(scene) { const bins = new Map(), size = HEX * 2.4; for (const cell of scene.cells) {
    const x = Math.floor(cell.px / size), y = Math.floor(cell.py / size);
    const key = `${x},${y}`;
    if (!bins.has(key))
        bins.set(key, []);
    bins.get(key).push(cell);
} return { query(p) { const a = []; const x = Math.floor(p.x / size), y = Math.floor(p.y / size); for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
            a.push(...bins.get(`${x + dx},${y + dy}`) || []); return a; } }; }
export function includeRoutes(box,routes) {
    let x=box.x,y=box.y,right=x+box.width,bottom=y+box.height;
    for(const route of routes){
        for(const pt of route.points){
            x=Math.min(x,pt.x-22);y=Math.min(y,pt.y-22);
            right=Math.max(right,pt.x+22);bottom=Math.max(bottom,pt.y+22);
        }
        if(route.label&&route.labelPoint){
            const {x:cx,y:cy}=route.labelPoint,w=16+4*route.label.length;
            x=Math.min(x,cx-w);right=Math.max(right,cx+w);
            y=Math.min(y,cy-22);bottom=Math.max(bottom,cy+22);
        }
    }
    return {x,y,width:right-x,height:bottom-y};
}
export function routeRelations(scene, relations = scene.project.relations, cache = new Map()) {
    const out = [], obs = obstaclesIndex(scene), segments = new SegmentIndex(), extra = [...scene.titles.map(t => t.box), ...scene.annotations.map(a => a.box)];
    // Reserve manual routes first; stable IDs make parallel lanes deterministic.
    const ordered = [...relations].sort((a, b) => {
        const mode = r => scene.view.relationStyles[r.id]?.routing?.mode || r.routing?.mode || 'auto';
        return Number(mode(a) === 'auto') - Number(mode(b) === 'auto') || a.id.localeCompare(b.id);
    });
    for (const rel of ordered) {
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
                const len = Math.hypot(end.x - start.x, end.y - start.y), max = len < 170 ? .32 : 1.8;
                const bends = [...new Set((relations.length > 150 ? [0, .2, -.2, .45, -.45, .8, -.8, 1.3, -1.3] : [0, .12, -.12, .24, -.24, .42, -.42, .66, -.66, .96, -.96, 1.35, -1.35, 1.8, -1.8]).map(b => clamp(b, -max, max)))];
                for (const bend of bends) for (const advance of [.3, .5]) candidates.push(routeCandidate(start, end, bend, advance));
            }
            let best = Infinity;
            for (const c of candidates) {
                let cost = Math.abs(c.bend) * 12 + c.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - c.points[i].x, p.y - c.points[i].y), 0) * .008;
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
                // Other territories are obstacles even in empty spaces between
                // their cells. Own endpoint territories are exempt from this test.
                for (const g of scene.groups) {
                    if ((r.from.type === 'cluster' && r.from.id === g.id) || (r.to.type === 'cluster' && r.to.id === g.id) || g.cells.some(cell => exempt.has(cell.id))) continue;
                    for (let i = 2; i < c.points.length - 2; i += 3) if (inBox(c.points[i], g.box, 45) && g.loops.some(loop => pointInPolygon(c.points[i], loop.outline))) { cost += 350; hardCollisions++; }
                }
                const prev = cache.get(r.id);
                if (prev) cost += Math.abs(c.bend - prev.bend) * 1.5;
                for (let i = 3; i < c.points.length - 2; i += 3) {
                    const a = c.points[i - 3], b = c.points[i], clearances = new Map();
                    for (const s of segments.query(bounds([a, b], 22))) {
                        const previous = s.route, shared = [r.from, r.to].some(ep => [previous.from, previous.to].some(other => ep.type === other.type && ep.id === other.id));
                        if (shared && (i < 6 || i > c.points.length - 6)) continue;
                        const clearance = distanceToSegment(b, s.a, s.b);
                        clearances.set(previous.id, Math.min(clearances.get(previous.id) ?? Infinity, clearance));
                        const cross = segmentIntersection(a, b, s.a, s.b);
                        if (cross && cross.t > .02 && cross.t < .98) { cost += 90; crossings++; }
                    }
                    for (const clearance of clearances.values()) if (clearance < 22) cost += (22 - clearance) * 3;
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
            if (r.routing.mode === 'auto' && selected.hardCollisions > 0 && relations.length <= 150) {
                const exempt = new Set([r.from.type === 'hex' ? r.from.id : '', r.to.type === 'hex' ? r.to.id : '']);
                const blockers = scene.cells.filter(c => !exempt.has(c.id)).map(c => ({ x: c.box.x - 12, y: c.box.y - 12, width: c.box.width + 24, height: c.box.height + 24 }));
                blockers.push(...extra.map(b => ({ x: b.x - 14, y: b.y - 14, width: b.width + 28, height: b.height + 28 })));
                for (const g of scene.groups) {
                    if ((r.from.type === 'cluster' && r.from.id === g.id) || (r.to.type === 'cluster' && r.to.id === g.id) || g.cells.some(c => exempt.has(c.id))) continue;
                    for (const loop of g.loops) blockers.push(bounds(loop.outline, 8));
                }
                // Try the shortest ports first, then the best curved candidate's ports.
                for (const ports of [{ a: anchor(start, end), b: anchor(end, start) }, selected]) {
                    const detour = routeDetour(ports.a, ports.b, blockers);
                    if (detour) { selected = { ...detour, score: detour.points.length, hardCollisions: 0, crossings: 0 }; break; }
                }
            }
            cache.set(r.id, { bend: selected.bend });
            let labelBest = null;
            for (const t of [.5, .36, .64, .23, .77])
                for (const offset of [-18, 20, -36, 38, -58, 58]) {
                    const mid = routeSample(selected.points, t), next = routeSample(selected.points, t + .01);
                    const dx = next.x - mid.x, dy = next.y - mid.y, len = Math.hypot(dx, dy) || 1;
                    const pt = { x: mid.x - dy / len * offset, y: mid.y + dx / len * offset };
                    const box = { x: pt.x - (r.label || '').length * 3.7 - 9, y: pt.y - 12, width: (r.label || '').length * 7.4 + 18, height: 24 };
                    let cost = scene.cells.filter(c => overlap(c.box, box, 10)).length * 150 + extra.filter(b => overlap(b, box, 10)).length * 200 + Math.abs(t - .5) * 10 + Math.abs(offset) * .025;
                    if (segments.query({ x: box.x - 5, y: box.y - 5, width: box.width + 10, height: box.height + 10 }).length) cost += 60;
                    if (selected.points.some(point => inBox(point, box, 3))) cost += 80;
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
        segments.add(out.at(-1));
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
