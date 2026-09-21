import test from 'node:test';
import assert from 'node:assert/strict';

import { applyCommand, applyEffects, applySimpleMovement, mutationEffects, prepareCommand } from '../apps/studio/src/commands.js';
import { createCluster, createNote, createRelation, duplicateView, emptyProject } from '../apps/studio/src/core.js';
import { prepareScene } from '../apps/studio/src/geometry.js';
import { editorial3D } from '../apps/studio/src/editorial3d.js';

function projectWithTwoViews() {
  const project = emptyProject('Movimento colaborativo');
  const note = createNote(project, { id: 'note-a', title: 'Unidade A', q: 0, r: 0, x: .5, y: .5 });
  const firstView = project.views[0];
  const secondView = duplicateView(project, 'Outra leitura');
  return { project, note, firstView, secondView };
}

test('movement command requires an explicit view', () => {
  assert.throws(
    () => prepareCommand({ name: 'cells.move', ids: ['note-a'], delta: { q: 1, r: 0 } }),
    error => error.code === 'VIEW_REQUIRED',
  );
});

test('movement changes only the requested view and emits explicit resources', () => {
  const { project, firstView, secondView } = projectWithTwoViews();
  const beforeSecond = structuredClone(secondView.positions['note-a']);
  const execution = applyCommand(project, {
    name: 'cells.move',
    viewId: firstView.id,
    ids: ['note-a'],
    delta: { q: 2, r: -1 },
    autoGroup: false,
  });

  assert.deepEqual(execution.nextProject.views.find(view => view.id === firstView.id).positions['note-a'], { q: 2, r: -1, x: .5, y: .5 });
  assert.deepEqual(execution.nextProject.views.find(view => view.id === secondView.id).positions['note-a'], beforeSecond);
  assert.deepEqual(project.views.find(view => view.id === firstView.id).positions['note-a'], { q: 0, r: 0, x: .5, y: .5 });
  assert.deepEqual(execution.effects, [{ kind: 'position.set', viewId: firstView.id, entityId: 'note-a', position: { q: 2, r: -1, x: .5, y: .5 } }]);
  assert.ok(execution.readSet.includes(`view:${firstView.id}:position:note-a`));
  assert.ok(execution.writeSet.includes(`view:${firstView.id}:position:note-a`));
  assert.deepEqual(execution.inverseCandidate.positions['note-a'], { q: 0, r: 0, x: .5, y: .5 });
});

test('copy-on-write room movement is equivalent to the fully validated path', () => {
  const { project, firstView } = projectWithTwoViews();
  const command = { name: 'cells.move', viewId: firstView.id, ids: ['note-a'], delta: { q: 2, r: -1 }, autoGroup: false };
  const full = applyCommand(project, command);
  const incremental = applySimpleMovement(project, command);
  assert.deepEqual(incremental.nextProject, full.nextProject);
  assert.deepEqual(incremental.effects, full.effects);
  assert.deepEqual(incremental.readSet, full.readSet);
  assert.deepEqual(incremental.writeSet, full.writeSet);
  assert.deepEqual(incremental.inverseCandidate, full.inverseCandidate);
  assert.deepEqual(project.views.find(view => view.id === firstView.id).positions['note-a'], { q: 0, r: 0, x: .5, y: .5 });
});

test('confirmed position effects preserve immutable shared project data', () => {
  const { project, firstView, secondView } = projectWithTwoViews();
  const effects = [{ kind: 'position.set', viewId: firstView.id, entityId: 'note-a', position: { q: 4, r: -2, x: .5, y: .5 } }];
  const next = applyEffects(project, effects);
  assert.equal(next.notes, project.notes);
  assert.equal(next.views.find(view => view.id === secondView.id), secondView);
  assert.notEqual(next.views.find(view => view.id === firstView.id), firstView);
  assert.deepEqual(next.views.find(view => view.id === firstView.id).positions['note-a'], effects[0].position);
  assert.deepEqual(firstView.positions['note-a'], { q: 0, r: 0, x: .5, y: .5 });
});

test('movement inverse preserves the explicit cluster title identity', () => {
  const { project, firstView } = projectWithTwoViews();
  createNote(project, { id: 'note-b', title: 'Unidade B', q: 1, r: 0 });
  const cluster = createCluster(project, ['note-a', 'note-b'], 'Grupo A');
  firstView.clusterStyles[cluster.id] = { title: { x: 10, y: 20 } };
  const execution = applyCommand(project, {
    name: 'cells.move', viewId: firstView.id, ids: ['note-a'], delta: { q: 2, r: 0 }, autoGroup: false,
    clusterTitle: { id: cluster.id, delta: { x: 5, y: -5 } },
  });
  assert.equal(execution.inverseCandidate.clusterTitleId, cluster.id);
  assert.deepEqual(execution.inverseCandidate.clusterTitle, { x: 10, y: 20 });
});

test('2D and 3D consume the same confirmed movement', () => {
  const { project, firstView } = projectWithTwoViews();
  const { nextProject } = applyCommand(project, {
    name: 'cells.move',
    viewId: firstView.id,
    ids: ['note-a'],
    delta: { q: 3, r: -2 },
    autoGroup: false,
  });
  const view = nextProject.views.find(item => item.id === firstView.id);
  const scene = prepareScene(nextProject, view);
  const cell = scene.cells.find(item => item.id === 'note-a');
  const spatial = editorial3D(scene).cells.find(item => item.id === 'note-a');

  assert.equal(cell.q, 3);
  assert.equal(cell.r, -2);
  assert.ok(Number.isFinite(spatial.box.x));
  assert.ok(Number.isFinite(spatial.box.y));
});

test('axis movement versions linked note fields in the same command', () => {
  const project = emptyProject('Eixos');
  createNote(project, { id: 'note-axis', title: 'Eixo', x: .5, y: .5 });
  const view = project.views[0];
  view.grammar = 'axes';
  project.fieldDefs.push({ key: 'impacto', label: 'Impacto', type: 'number' });
  view.axes.x = { label: 'Impacto', min: 0, max: 100, low: 'Baixo', high: 'Alto', field: 'impacto' };
  project.notes[0].fields.impacto = 20;

  const execution = applyCommand(project, {
    name: 'cells.moveAxes',
    viewId: view.id,
    ids: ['note-axis'],
    delta: { x: .2, y: -.1 },
  });

  const note = execution.nextProject.notes.find(item => item.id === 'note-axis');
  assert.equal(note.fields.impacto, 40);
  assert.equal(execution.nextProject.views[0].positions['note-axis'].x, .4);
  assert.equal(execution.nextProject.views[0].positions['note-axis'].y, .4);
  assert.ok(execution.effects.some(effect => effect.kind === 'note.fields.set'));
  assert.ok(execution.writeSet.includes('note:note-axis:content'));
});

test('entity mutation effects cover content, structure, views and assets atomically', () => {
  const before = emptyProject('Transação');
  const noteA = createNote(before, { id: 'note-a', title: 'A' });
  const noteB = createNote(before, { id: 'note-b', title: 'B' });
  const after = structuredClone(before);
  after.notes.find(note => note.id === noteA.id).title = 'A revisada';
  const cluster = createCluster(after, [noteA.id, noteB.id], 'Grupo');
  createRelation(after, { type: 'hex', id: noteA.id }, { type: 'hex', id: noteB.id }, 'curve', 'liga');
  duplicateView(after, 'Segunda leitura');
  after.assets['assets/test.png'] = { mime: 'image/png', data: 'iVBORw0KGgo=' };

  const effects = mutationEffects(before, after);
  const execution = applyCommand(before, { name: 'project.mutate', label: 'Atualizar atlas', effects });
  assert.deepEqual(execution.nextProject, after);
  assert.ok(execution.writeSet.includes('note:note-a'));
  assert.ok(execution.writeSet.includes(`cluster:${cluster.id}`));
  assert.ok(execution.writeSet.some(resource => resource.startsWith('relation:')));
  assert.ok(execution.writeSet.includes('asset:assets/test.png'));
  assert.deepEqual(applyCommand(after, execution.inverseCandidate).nextProject, before);
});
