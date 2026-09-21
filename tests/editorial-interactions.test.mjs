import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProject, activeView, createNote, createCluster, createRelation, moveCells, Store, membershipTargets } from '../apps/studio/src/core.js';
import { applyCommand } from '../apps/studio/src/commands.js';
import { prepareScene, routeRelations } from '../apps/studio/src/geometry.js';
import { pointInPolygon, territoryLoops, axialPoint } from '../apps/studio/src/territory.js';
import { distanceToSegment, routeDetour, routeSample } from '../apps/studio/src/routing-support.js';
import { canonicalToV2, v2ToCanonical } from '../apps/studio/src/compat.js';

function fixture() {
    const p = emptyProject('Prancha de teste');
    for (const [id, q, r] of [['a', 0, 0], ['a2', 1, 0], ['b', 6, 0], ['b2', 7, 0], ['free', 3, 3]]) createNote(p, { id, q, r, title: id });
    const a = createCluster(p, ['a', 'a2'], 'Origem'), b = createCluster(p, ['b', 'b2'], 'Destino');
    const relation = createRelation(p, { type: 'cluster', id: a.id }, { type: 'cluster', id: b.id }, 'curve', 'depende de');
    return { p, a, b, relation, v: activeView(p) };
}
test('spatial membership is the new default; explicit opt-out round-trips', () => {
    const { p, v } = fixture(); assert.equal(v.preferences.autoGroup, true);
    v.preferences.autoGroup = false;
    assert.equal(activeView(canonicalToV2(v2ToCanonical(p))).preferences.autoGroup, false);
});
test('leaving a territory detaches only the moved unit', () => {
    const { p, a, b, relation } = fixture(), original = structuredClone(relation);
    moveCells(p, ['a'], { q: -4, r: 0 });
    assert.equal(p.memberships.a, undefined); assert.equal(p.memberships.a2, a.id); assert.equal(p.memberships.b, b.id);
    assert.deepEqual(p.relations[0], original); assert.equal(p.clusters.length, 2);
});
test('drop on destination border transfers membership without merging territories', () => {
    const { p, a, b } = fixture(); moveCells(p, ['a'], { q: 5, r: 0 });
    assert.equal(p.memberships.a, b.id); assert.equal(p.memberships.a2, a.id); assert.equal(p.clusters.length, 2);
});
test('opt-out freezes memberships; a zero movement never changes membership', () => {
    const { p, a, v } = fixture(); v.preferences.autoGroup = false;
    moveCells(p, ['a'], { q: -4, r: 0 }); assert.equal(p.memberships.a, a.id);
    v.preferences.autoGroup = true; moveCells(p, ['a'], { q: 0, r: 0 }); assert.equal(p.memberships.a, a.id);
});
test('a whole territory travels without breaking its identity', () => {
    const { p, a } = fixture(); moveCells(p, ['a', 'a2'], { q: -4, r: 2 });
    assert.equal(p.memberships.a, a.id); assert.equal(p.memberships.a2, a.id);
});
test('membership follows the visible shell, including an empty interior cell', () => {
    const p = emptyProject(); const ring = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
    ring.forEach(([q, r], i) => createNote(p, { id: `ring-${i}`, q, r }));
    const group = createCluster(p, ring.map((_, i) => `ring-${i}`), 'Anel');
    createNote(p, { id: 'free', q: 0, r: 4 }); moveCells(p, ['free'], { q: 0, r: -4 });
    assert.equal(p.memberships.free, group.id);
    const loops = territoryLoops(ring.map(([q, r], i) => ({ id: `ring-${i}`, q, r })));
    assert.equal(loops.length, 1); assert.ok(pointInPolygon({ x: 0, y: 0 }, loops[0].outline));
});
test('drop prediction and final membership use exactly the same geometry', () => {
    const { p, v } = fixture(); const positions = { ...v.positions, a: { ...v.positions.a, q: 5, r: 0 } };
    const expected = membershipTargets(p, ['a'], v, positions).a;
    moveCells(p, ['a'], { q: 5, r: 0 }); assert.equal(p.memberships.a, expected);
});
test('one local undo restores both position and membership', () => {
    const { p, a } = fixture(), store = new Store(p);
    store.commit('Transferir', draft => moveCells(draft, ['a'], { q: 5, r: 0 }));
    assert.equal(store.past.length, 1); store.undo(); assert.equal(store.project.memberships.a, a.id); assert.equal(activeView(store.project).positions.a.q, 0);
});
test('collaborative movement inverse covers only changed memberships', () => {
    const { p, v } = fixture();
    const execution = applyCommand(p, { name: 'cells.move', viewId: v.id, ids: ['a'], delta: { q: 5, r: 0 }, autoGroup: true });
    assert.deepEqual(Object.keys(execution.inverseCandidate.memberships), ['a']);
    assert.equal(execution.inverseCandidate.clusters, undefined); assert.equal(execution.inverseCandidate.relations, undefined);
    assert.ok(execution.writeSet.includes('note:a:membership'));
});
test('occupied destination rejects movement atomically', () => {
    const { p, v } = fixture(), before = JSON.stringify(p);
    assert.throws(() => applyCommand(p, { name: 'cells.move', viewId: v.id, ids: ['a'], delta: { q: 1, r: 0 }, autoGroup: true }), /ocupado/);
    assert.equal(JSON.stringify(p), before);
});
test('territory connections anchor on the drawn membrane, not an internal hexagon', () => {
    const { p, a, b } = fixture(); const scene = prepareScene(p), route = routeRelations(scene)[0];
    for (const [id, point] of [[a.id, route.a], [b.id, route.b]]) {
        const outline = scene.groupMap.get(id).loops[0].outline;
        assert.ok(Math.min(...outline.map((p, i) => distanceToSegment(point, p, outline[(i + 1) % outline.length]))) < .001);
    }
    assert.equal(route.from.type, 'cluster'); assert.equal(route.to.type, 'cluster');
});
test('parallel and reverse connections reserve different corridors', () => {
    const p = emptyProject(); createNote(p, { id: 'left', q: -5 }); createNote(p, { id: 'right', q: 5 });
    for (let i = 0; i < 3; i++) { const r = createRelation(p, { type: 'hex', id: i === 2 ? 'right' : 'left' }, { type: 'hex', id: i === 2 ? 'left' : 'right' }); r.id = `lane-${i}`; }
    const routes = routeRelations(prepareScene(p)); assert.equal(new Set(routes.map(r => r.d)).size, 3);
    const middles = routes.map(r => routeSample(r.points, .5));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(middles[i].x - middles[j].x, middles[i].y - middles[j].y) >= 15);
});
test('automatic route avoids an intervening hexagon and recomputes after movement', () => {
    const p = emptyProject(); for (const [id, q] of [['left', -5], ['right', 5], ['block', 0]]) createNote(p, { id, q });
    createRelation(p, { type: 'hex', id: 'left' }, { type: 'hex', id: 'right' });
    const cache = new Map(), blocked = routeRelations(prepareScene(p), p.relations, cache)[0];
    assert.equal(blocked.hardCollisions, 0); assert.ok(blocked.points.every(point => Math.hypot(point.x, point.y) > 70));
    moveCells(p, ['block'], { q: 0, r: 5 }, { autoGroup: false });
    const clear = routeRelations(prepareScene(p), p.relations, cache)[0]; assert.notEqual(clear.d, blocked.d);
});
test('bounded fallback detours around an obstacle with rounded corners', () => {
    const obstacle = { x: 120, y: -200, width: 160, height: 400 };
    const route = routeDetour({ x: 0, y: 0 }, { x: 400, y: 0 }, [obstacle]);
    assert.ok(route?.detour); assert.match(route.d, /Q/);
    assert.ok(route.points.every(p => p.x <= 120 || p.x >= 280 || p.y <= -200 || p.y >= 200));
});
test('disconnected pieces retain separate editorial contours', () => {
    const cells = [{ id: 'a', q: 0, r: 0 }, { id: 'b', q: 7, r: 0 }];
    const loops = territoryLoops(cells); assert.equal(loops.length, 2);
    assert.ok(loops.every(loop => loop.inner.length && loop.outer.length && loop.outline.length > loop.points.length));
    assert.ok(!loops.some(loop => pointInPolygon(axialPoint(3, 0), loop.outline)));
});
