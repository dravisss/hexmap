import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRelation, offsetFromControl } from '../router.js';

const relation = (mode = 'auto', perpendicular = .2, along = 0) => ({
  id: 'r', routing: { mode, offset: { along, perpendicular } },
});

const base = {
  start: { x: 0, y: 0 },
  end: { x: 400, y: 0 },
  sourceCenter: { x: -90, y: 0 },
  targetCenter: { x: 490, y: 0 },
  existingRoutes: [], labelRects: [], obstacles: [],
};

test('automatic routing prefers the exterior side of the map', () => {
  const result = routeRelation({ ...base, relation: relation(), mapCenter: { x: 200, y: 160 } });
  assert.ok(result.control.y < 0, `expected exterior/upward curve, got ${result.control.y}`);
  assert.equal(result.hardCollisions, 0);
});

test('automatic routing avoids an obstacle even when exterior preference disagrees', () => {
  const obstacle = {
    minX: 130, minY: -180, maxX: 270, maxY: -15,
    polygon: [{x:130,y:-180},{x:270,y:-180},{x:270,y:-15},{x:130,y:-15}],
  };
  const result = routeRelation({ ...base, relation: relation(), mapCenter: { x: 200, y: 160 }, obstacles: [obstacle] });
  assert.equal(result.hardCollisions, 0);
  assert.ok(result.control.y > 0, `expected obstacle to force lower curve, got ${result.control.y}`);
});

test('manual routing follows saved normalized control offset', () => {
  const result = routeRelation({ ...base, relation: relation('manual', -.44, .18), mapCenter: {x:200,y:0} });
  const offset = offsetFromControl(base.start, base.end, result.control);
  assert.ok(Math.abs(offset.perpendicular + .44) < 1e-9);
  assert.ok(Math.abs(offset.along - .18) < 1e-9);
});
