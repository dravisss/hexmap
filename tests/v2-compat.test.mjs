import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_VERSION,
  canonicalDemo,
  canonicalProjectFiles,
  exportCanonicalJSON,
  importCanonicalJSON,
  readCanonicalProjectFiles,
  v2ToCanonical,
} from '../apps/studio/src/compat.js';
import { duplicateView } from '../apps/studio/src/core.js';

test('V2 renders the canonical 0.10.2 map without changing the public schema', () => {
  const internal = canonicalDemo();
  const canonical = v2ToCanonical(internal);
  assert.equal(PUBLIC_VERSION, '0.10.2');
  assert.equal(canonical.schemaVersion, '1.0.0');
  assert.equal(canonical.format, undefined);
  assert.equal(canonical.hexagons.length, 48);
  assert.equal(canonical.clusters.length, 6);
  assert.equal(canonical.relations.length, 6);
});

test('canonical JSON survives the V2 adapter round-trip', () => {
  const before = v2ToCanonical(canonicalDemo());
  const after = v2ToCanonical(importCanonicalJSON(exportCanonicalJSON(canonicalDemo())));
  assert.deepEqual(after.hexagons.map(item => item.id), before.hexagons.map(item => item.id));
  assert.deepEqual(after.clusters.map(item => item.id), before.clusters.map(item => item.id));
  assert.deepEqual(after.relations.map(item => [item.source, item.target]), before.relations.map(item => [item.source, item.target]));
});

test('canonical Markdown workspace survives the V2 folder adapter round-trip', () => {
  const before = canonicalDemo();
  const files = canonicalProjectFiles(before);
  assert.ok(files.has('hexmap.yaml'));
  assert.ok(files.has('.hexmap/map.json'));
  const reopened = readCanonicalProjectFiles(files);
  assert.equal(reopened.meta.title, before.meta.title);
  assert.equal(reopened.notes.length, before.notes.length);
  assert.equal(reopened.clusters.length, before.clusters.length);
});

test('multiple V2 readings and their independent positions survive canonical workspace round-trip', () => {
  const before = canonicalDemo();
  const second = duplicateView(before, 'Leitura alternativa');
  second.positions.autonomy = { ...second.positions.autonomy, q: 17, r: -9, x: .82, y: .14 };
  second.preferences.heightField = 'maturidade';
  before.activeView = second.id;

  const canonical = v2ToCanonical(before);
  assert.equal(canonical.views.length, 2);
  assert.equal(canonical.activeViewId, second.id);

  const reopened = readCanonicalProjectFiles(canonicalProjectFiles(before));
  assert.equal(reopened.views.length, 2);
  assert.equal(reopened.activeView, second.id);
  assert.deepEqual(reopened.views.find(view => view.id === second.id).positions.autonomy, second.positions.autonomy);
  assert.equal(reopened.views.find(view => view.id === second.id).preferences.heightField, 'maturidade');
});

test('embedded images survive canonical JSON conversion and binary workspace files are safely ignored', () => {
  const before = canonicalDemo();
  const view = before.views.find(item => item.id === before.activeView);
  before.assets['assets/pixel.png'] = { mime: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB' };
  view.cellStyles.autonomy = { mode: 'image', image: 'assets/pixel.png', alt: 'Pixel de teste' };

  const canonical = v2ToCanonical(before);
  const visual = canonical.hexagons.find(item => item.id === 'autonomy').visual;
  assert.equal(visual.mode, 'image');
  assert.match(visual.image.src, /^data:image\/png;base64,/);
  assert.equal(visual.alt, 'Pixel de teste');

  const fromJson = importCanonicalJSON(JSON.stringify(canonical));
  assert.equal(fromJson.views[0].cellStyles.autonomy.image, 'assets/pixel.png');
  assert.equal(fromJson.assets['assets/pixel.png'].mime, 'image/png');

  const files = canonicalProjectFiles(before);
  files.set('assets/pixel.png', new Uint8Array([0, 255, 0, 255]));
  const fromWorkspace = readCanonicalProjectFiles(files);
  assert.equal(fromWorkspace.notes.length, before.notes.length);
  assert.equal(fromWorkspace.views[0].cellStyles.autonomy.alt, 'Pixel de teste');
  assert.equal(fromWorkspace.assets['assets/pixel.png'].data, before.assets['assets/pixel.png'].data);
});

test('canonical folders check interrupted writes before reading their manifest', async () => {
  const {readProjectFiles} = await import('../apps/studio/src/files.js');
  const files = canonicalProjectFiles(canonicalDemo());
  const setStatus = status => files.set('.hexmap/transaction.json',
    new TextEncoder().encode(JSON.stringify({status})));
  setStatus('pending');
  assert.throws(() => readProjectFiles(files), {code: 'INTERRUPTED_TRANSACTION'});
  for (const status of ['complete', 'rolled-back']) {
    setStatus(status);
    assert.doesNotThrow(() => readProjectFiles(files));
  }
});
