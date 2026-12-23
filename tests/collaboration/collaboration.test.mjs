import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';

import { createServer } from '../../collaboration/app.js';
import { applyCommand, mutationEffects } from '../../apps/studio/src/commands.js';
import { canonicalDemo } from '../../apps/studio/src/compat.js';

const ORIGIN = 'http://127.0.0.1:3100';

function cookieFrom(response) {
  const value = response.headers['set-cookie'];
  return String(Array.isArray(value) ? value[0] : value).split(';')[0];
}

async function creatorSession(app, name = 'Ravi') {
  const grant = app.hexmap.rooms.issueCreatorGrant();
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/creator-grants/redeem',
    headers: { origin: ORIGIN },
    payload: { grant, displayName: name },
  });
  assert.equal(response.statusCode, 200, response.body);
  return { cookie: cookieFrom(response), session: response.json() };
}

async function createRoom(app, creator, project = canonicalDemo(), key = randomUUID()) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/rooms',
    headers: {
      origin: ORIGIN,
      cookie: creator.cookie,
      'x-hexmap-csrf': creator.session.csrfToken,
      'idempotency-key': key,
    },
    payload: { project },
  });
  assert.equal(response.statusCode, 200, response.body);
  return { room: response.json(), project, key };
}

async function inviteEditor(app, creator, roomId, displayName = 'Lu', role = 'editor') {
  const inviteResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/rooms/${roomId}/invites`,
    headers: { origin: ORIGIN, cookie: creator.cookie, 'x-hexmap-csrf': creator.session.csrfToken },
    payload: { role },
  });
  assert.equal(inviteResponse.statusCode, 200, inviteResponse.body);
  const invite = inviteResponse.json();
  const inspect = await app.inject({
    method: 'POST',
    url: '/api/v1/invites/inspect',
    headers: { origin: ORIGIN },
    payload: { invite: invite.token },
  });
  assert.deepEqual(inspect.json(), { role });
  assert.equal(inspect.body.includes('Organizações em movimento'), false);

  const redeem = await app.inject({
    method: 'POST',
    url: '/api/v1/invites/redeem',
    headers: { origin: ORIGIN },
    payload: { invite: invite.token, displayName },
  });
  assert.equal(redeem.statusCode, 200, redeem.body);
  return { cookie: cookieFrom(redeem), membership: redeem.json(), invite };
}

class SocketClient {
  constructor(url, cookie) {
    this.messages = [];
    this.waiters = [];
    this.socket = new WebSocket(url, { headers: { Cookie: cookie, Origin: ORIGIN } });
    this.socket.on('message', bytes => {
      const message = JSON.parse(bytes.toString());
      this.messages.push(message);
      for (const waiter of [...this.waiters]) {
        if (waiter.predicate(message)) {
          this.waiters.splice(this.waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
    });
  }

  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.socket.once('open', resolve);
      this.socket.once('error', reject);
    });
  }

  send(message) {
    this.socket.send(JSON.stringify(message));
  }

  wait(type, predicate = () => true, timeoutMs = 3000) {
    const existing = this.messages.find(message => message.type === type && predicate(message));
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}: ${JSON.stringify(this.messages)}`)), timeoutMs);
      const waiter = {
        predicate: message => message.type === type && predicate(message),
        resolve: message => { clearTimeout(timer); resolve(message); },
      };
      this.waiters.push(waiter);
    });
  }

  close() {
    if (this.socket.readyState < WebSocket.CLOSING) this.socket.close();
  }
}

async function sync(client) {
  client.send({ type: 'hello', protocolVersion: 1, roomEpoch: null, lastRevision: 0 });
  const welcome = await client.wait('welcome');
  await client.wait('sync.plan');
  client.send({ type: 'sync.ready', protocolVersion: 1, revision: welcome.revision });
  await client.wait('room.changed');
  return welcome;
}

test('creator grant, room import and invite redemption are restricted and idempotent', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN] });
  t.after(() => app.close());
  const creator = await creatorSession(app);
  const project = canonicalDemo();
  const key = randomUUID();
  const first = await createRoom(app, creator, project, key);
  const second = await createRoom(app, creator, project, key);
  assert.equal(second.room.roomId, first.room.roomId);

  const otherProject = structuredClone(project);
  otherProject.meta.title = 'Outro projeto';
  const reused = await app.inject({
    method: 'POST', url: '/api/v1/rooms',
    headers: { origin: ORIGIN, cookie: creator.cookie, 'x-hexmap-csrf': creator.session.csrfToken, 'idempotency-key': key },
    payload: { project: otherProject },
  });
  assert.equal(reused.statusCode, 409);
  assert.equal(reused.json().error.code, 'IDEMPOTENCY_KEY_REUSED');

  const editor = await inviteEditor(app, creator, first.room.roomId);
  assert.equal(editor.membership.role, 'editor');
  assert.equal(editor.invite.maxRedemptions, 1);
  const secondRedemption = await app.inject({
    method: 'POST', url: '/api/v1/invites/redeem', headers: { origin: ORIGIN },
    payload: { invite: editor.invite.token, displayName: 'Outro participante' },
  });
  assert.equal(secondRedemption.statusCode, 409);
  assert.equal(secondRedemption.json().error.code, 'INVITE_EXHAUSTED');
  const rooms = await app.inject({ method: 'GET', url: '/api/v1/rooms', headers: { cookie: editor.cookie } });
  assert.equal(rooms.json().rooms[0].roomId, first.room.roomId);
});

test('two clients share a leased movement, idempotent receipt and durable restart', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hexmap-collab-'));
  const database = path.join(directory, 'hexmap.sqlite');
  let app = await createServer({ database, allowedOrigins: [ORIGIN] });
  let closed = false;
  t.after(async () => {
    if (!closed) await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const creator = await creatorSession(app);
  const created = await createRoom(app, creator);
  const editor = await inviteEditor(app, creator, created.room.roomId);

  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const wsUrl = address.replace('http://', 'ws://') + `/api/v1/rooms/${created.room.roomId}/ws`;
  const ownerSocket = new SocketClient(wsUrl, creator.cookie);
  const editorSocket = new SocketClient(wsUrl, editor.cookie);
  await Promise.all([ownerSocket.open(), editorSocket.open()]);
  const [ownerWelcome, editorWelcome] = await Promise.all([sync(ownerSocket), sync(editorSocket)]);
  assert.equal(ownerWelcome.role, 'owner');
  assert.equal(editorWelcome.role, 'editor');

  ownerSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'owner-lease', resources: ['note:autonomy'] });
  const granted = await ownerSocket.wait('lease.granted', message => message.requestId === 'owner-lease');
  const visibleLock = await editorSocket.wait('lease.changed', message => message.locks.some(lock => lock.resources.includes('note:autonomy')));
  const ownerMembership = app.hexmap.rooms.membership(created.room.roomId, creator.session.principalId);
  assert.deepEqual(visibleLock.locks.find(lock => lock.resources.includes('note:autonomy')), {
    actorId: created.room.actorId,
    displayName: 'Ravi',
    color: ownerMembership.color,
    resources: ['note:autonomy'],
    expiresAt: granted.lease.expiresAt,
  });
  editorSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'editor-lease', resources: ['note:autonomy'] });
  const denied = await editorSocket.wait('error', message => message.code === 'LEASE_DENIED');
  assert.equal(denied.code, 'LEASE_DENIED');

  const viewId = created.project.activeView;
  const leaseProof = { id: granted.lease.id, bootId: granted.lease.bootId, fence: granted.lease.fence };
  ownerSocket.send({
    type: 'drag.preview', protocolVersion: 1, lease: leaseProof, viewId, projection: '2d', ids: ['autonomy'],
    sequence: 1, movement: { kind: 'axial', q: 2, r: -1 },
  });
  const remotePreview = await editorSocket.wait('drag.preview', message => message.active && message.leaseId === granted.lease.id);
  assert.deepEqual({
    actorId: remotePreview.actorId,
    displayName: remotePreview.displayName,
    color: remotePreview.color,
    viewId: remotePreview.viewId,
    projection: remotePreview.projection,
    ids: remotePreview.ids,
    sequence: remotePreview.sequence,
    movement: remotePreview.movement,
  }, {
    actorId: created.room.actorId,
    displayName: 'Ravi',
    color: ownerMembership.color,
    viewId,
    projection: '2d',
    ids: ['autonomy'],
    sequence: 1,
    movement: { kind: 'axial', q: 2, r: -1 },
  });
  assert.equal(app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId).revision, 0, 'preview must not create a durable revision');
  editorSocket.send({
    type: 'drag.preview', protocolVersion: 1, lease: leaseProof, viewId, projection: '2d', ids: ['autonomy'],
    sequence: 1, movement: { kind: 'axial', q: 1, r: 0 },
  });
  assert.equal((await editorSocket.wait('error', message => message.code === 'LEASE_REQUIRED')).code, 'LEASE_REQUIRED');

  const command = { name: 'cells.move', viewId, ids: ['autonomy'], delta: { q: 20, r: 0 }, autoGroup: false };
  const prepared = applyCommand(created.project, command);
  const envelope = {
    type: 'command.submit', protocolVersion: 1, opId: randomUUID(), roomEpoch: created.room.roomEpoch,
    baseRevision: 0, command,
    expected: prepared.readSet.map(resource => ({ resource, stamp: 0 })),
    lease: leaseProof,
  };
  ownerSocket.send(envelope);
  const [ownerAccepted, editorAccepted] = await Promise.all([
    ownerSocket.wait('command.accepted', message => message.opId === envelope.opId),
    editorSocket.wait('command.accepted', message => message.opId === envelope.opId),
  ]);
  assert.equal(ownerAccepted.revision, 1);
  assert.deepEqual(editorAccepted.effects, ownerAccepted.effects);

  ownerSocket.messages = [];
  ownerSocket.send(envelope);
  const replayed = await ownerSocket.wait('command.accepted', message => message.opId === envelope.opId);
  assert.equal(replayed.revision, 1);
  const receipt = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/receipts/${envelope.opId}`, headers: { cookie: creator.cookie } });
  assert.equal(receipt.json().revision, 1);

  const participants = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/participants`, headers: { cookie: creator.cookie } });
  assert.equal(participants.json().participants.length, 2);
  const activity = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/activity`, headers: { cookie: creator.cookie } });
  assert.equal(activity.json().items[0].revision, 1);
  assert.equal(activity.json().items[0].label, 'Moveu uma unidade');

  const exportResponse = await app.inject({
    method: 'POST', url: `/api/v1/rooms/${created.room.roomId}/exports`,
    headers: { origin: ORIGIN, cookie: creator.cookie, 'x-hexmap-csrf': creator.session.csrfToken },
    payload: { revision: 1 },
  });
  assert.equal(exportResponse.statusCode, 200, exportResponse.body);
  const exported = exportResponse.json();
  const download = await app.inject({ method: 'GET', url: exported.downloadUrl, headers: { cookie: creator.cookie } });
  assert.equal(download.statusCode, 200, download.body);
  assert.equal(download.headers['content-type'], 'application/zip');
  assert.match(download.headers['content-disposition'], /rev-1\.hexmap\.zip/);

  const archived = await app.inject({
    method: 'POST', url: `/api/v1/rooms/${created.room.roomId}/archive`,
    headers: { origin: ORIGIN, cookie: creator.cookie, 'x-hexmap-csrf': creator.session.csrfToken }, payload: {},
  });
  assert.equal(archived.json().state, 'archived');
  const reopened = await app.inject({
    method: 'POST', url: `/api/v1/rooms/${created.room.roomId}/reopen`,
    headers: { origin: ORIGIN, cookie: creator.cookie, 'x-hexmap-csrf': creator.session.csrfToken }, payload: {},
  });
  assert.equal(reopened.json().state, 'active');

  const staleSocket = new SocketClient(wsUrl, editor.cookie);
  await staleSocket.open();
  staleSocket.send({ type: 'hello', protocolVersion: 1, roomEpoch: created.room.roomEpoch, lastRevision: 1 });
  const staleWelcome = await staleSocket.wait('welcome');
  await staleSocket.wait('sync.plan');
  assert.equal(staleWelcome.revision, 1);

  editorSocket.messages = [];
  ownerSocket.send({ type: 'lease.release', protocolVersion: 1, lease: leaseProof });
  const clearedPreview = await editorSocket.wait('drag.preview', message => message.active === false && message.leaseId === granted.lease.id);
  assert.equal(clearedPreview.active, false);
  const releasedLock = await editorSocket.wait('lease.changed', message => !message.locks.some(lock => lock.resources.includes('note:autonomy')));
  assert.equal(releasedLock.locks.some(lock => lock.resources.includes('note:autonomy')), false);
  editorSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'editor-content', resources: ['note:autonomy'] });
  const contentLease = await editorSocket.wait('lease.granted', message => message.requestId === 'editor-content');
  const titled = structuredClone(created.project);
  titled.notes.find(note => note.id === 'autonomy').title = 'Autonomia por Lu';
  const contentCommand = { name: 'project.mutate', label: 'Editar conteúdo', effects: mutationEffects(created.project, titled) };
  const contentPrepared = applyCommand(created.project, contentCommand);
  const contentEnvelope = {
    type: 'command.submit', protocolVersion: 1, opId: randomUUID(), roomEpoch: created.room.roomEpoch,
    baseRevision: 1, command: contentCommand,
    expected: contentPrepared.readSet.map(resource => ({ resource, stamp: 0 })),
    lease: { id: contentLease.lease.id, bootId: contentLease.lease.bootId, fence: contentLease.lease.fence },
  };
  editorSocket.send(contentEnvelope);
  const contentAccepted = await editorSocket.wait('command.accepted', message => message.opId === contentEnvelope.opId);
  assert.equal(contentAccepted.revision, 2);
  editorSocket.send({ type: 'lease.release', protocolVersion: 1, lease: contentEnvelope.lease });

  staleSocket.send({ type: 'sync.ready', protocolVersion: 1, revision: staleWelcome.revision });
  assert.equal((await staleSocket.wait('command.accepted', message => message.opId === contentEnvelope.opId)).revision, 2);
  assert.equal((await staleSocket.wait('room.changed', message => message.revision === 2)).state, 'active');

  const candidateResponse = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/undo-candidate`, headers: { cookie: creator.cookie } });
  const candidate = candidateResponse.json().candidate;
  assert.equal(candidate.targetOpId, envelope.opId);
  assert.deepEqual(candidate.leaseResources, ['note:autonomy']);
  ownerSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'owner-undo', resources: candidate.leaseResources });
  const undoLease = await ownerSocket.wait('lease.granted', message => message.requestId === 'owner-undo');
  const undoEnvelope = {
    type: 'undo.submit', protocolVersion: 1, opId: randomUUID(), targetOpId: candidate.targetOpId,
    roomEpoch: created.room.roomEpoch, baseRevision: 2,
    lease: { id: undoLease.lease.id, bootId: undoLease.lease.bootId, fence: undoLease.lease.fence },
  };
  ownerSocket.send(undoEnvelope);
  const undone = await ownerSocket.wait('command.accepted', message => message.opId === undoEnvelope.opId);
  assert.equal(undone.revision, 3);
  const afterUndo = app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId);
  assert.equal(afterUndo.project.views.find(view => view.id === viewId).positions.autonomy.q, created.project.views.find(view => view.id === viewId).positions.autonomy.q);
  assert.equal(afterUndo.project.notes.find(note => note.id === 'autonomy').title, 'Autonomia por Lu');
  ownerSocket.send({ type: 'lease.release', protocolVersion: 1, lease: undoEnvelope.lease });

  ownerSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'owner-move-again', resources: ['note:autonomy'] });
  const ownerMoveLease = await ownerSocket.wait('lease.granted', message => message.requestId === 'owner-move-again');
  const ownerMoveCommand = { name: 'cells.move', viewId, ids: ['autonomy'], delta: { q: 20, r: 0 }, autoGroup: false };
  const ownerMovePrepared = applyCommand(afterUndo.project, ownerMoveCommand);
  const stamps3 = new Map(afterUndo.stamps.map(item => [item.resource, item.stamp]));
  const ownerMoveEnvelope = {
    type: 'command.submit', protocolVersion: 1, opId: randomUUID(), roomEpoch: created.room.roomEpoch, baseRevision: 3,
    command: ownerMoveCommand,
    expected: ownerMovePrepared.readSet.map(resource => ({ resource, stamp: stamps3.get(resource) || 0 })),
    lease: { id: ownerMoveLease.lease.id, bootId: ownerMoveLease.lease.bootId, fence: ownerMoveLease.lease.fence },
  };
  ownerSocket.send(ownerMoveEnvelope);
  assert.equal((await ownerSocket.wait('command.accepted', message => message.opId === ownerMoveEnvelope.opId)).revision, 4);
  ownerSocket.send({ type: 'lease.release', protocolVersion: 1, lease: ownerMoveEnvelope.lease });

  const afterOwnerMove = app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId);
  editorSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'editor-move-after', resources: ['note:autonomy'] });
  const editorMoveLease = await editorSocket.wait('lease.granted', message => message.requestId === 'editor-move-after');
  const editorMoveCommand = { name: 'cells.move', viewId, ids: ['autonomy'], delta: { q: 20, r: 0 }, autoGroup: false };
  const editorMovePrepared = applyCommand(afterOwnerMove.project, editorMoveCommand);
  const stamps4 = new Map(afterOwnerMove.stamps.map(item => [item.resource, item.stamp]));
  const editorMoveEnvelope = {
    type: 'command.submit', protocolVersion: 1, opId: randomUUID(), roomEpoch: created.room.roomEpoch, baseRevision: 4,
    command: editorMoveCommand,
    expected: editorMovePrepared.readSet.map(resource => ({ resource, stamp: stamps4.get(resource) || 0 })),
    lease: { id: editorMoveLease.lease.id, bootId: editorMoveLease.lease.bootId, fence: editorMoveLease.lease.fence },
  };
  editorSocket.send(editorMoveEnvelope);
  assert.equal((await editorSocket.wait('command.accepted', message => message.opId === editorMoveEnvelope.opId)).revision, 5);
  editorSocket.send({ type: 'lease.release', protocolVersion: 1, lease: editorMoveEnvelope.lease });

  ownerSocket.send({ type: 'lease.acquire', protocolVersion: 1, requestId: 'owner-conflicted-undo', resources: ['note:autonomy'] });
  const conflictedLease = await ownerSocket.wait('lease.granted', message => message.requestId === 'owner-conflicted-undo');
  const conflictedUndo = {
    type: 'undo.submit', protocolVersion: 1, opId: randomUUID(), targetOpId: ownerMoveEnvelope.opId,
    roomEpoch: created.room.roomEpoch, baseRevision: 5,
    lease: { id: conflictedLease.lease.id, bootId: conflictedLease.lease.bootId, fence: conflictedLease.lease.fence },
  };
  ownerSocket.send(conflictedUndo);
  const rejectedUndo = await ownerSocket.wait('command.rejected', message => message.opId === conflictedUndo.opId);
  assert.equal(rejectedUndo.code, 'UNDO_CONFLICT');
  const noCandidate = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/undo-candidate`, headers: { cookie: creator.cookie } });
  assert.equal(noCandidate.json().candidate, null);
  ownerSocket.send({ type: 'lease.release', protocolVersion: 1, lease: conflictedUndo.lease });

  ownerSocket.close();
  editorSocket.close();
  staleSocket.close();
  await app.close();
  closed = true;

  app = await createServer({ database, allowedOrigins: [ORIGIN] });
  closed = false;
  const historical = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/snapshots/1`, headers: { cookie: creator.cookie } });
  assert.equal(historical.statusCode, 200, historical.body);
  assert.equal(historical.json().revision, 1);
  assert.equal(historical.json().project.views.find(view => view.id === viewId).positions.autonomy.q, created.project.views.find(view => view.id === viewId).positions.autonomy.q + 20);
  assert.equal(historical.json().project.notes.find(note => note.id === 'autonomy').title, 'Autonomia');
  assert.deepEqual(app.hexmap.db.prepare('SELECT revision FROM snapshots WHERE room_id = ? ORDER BY revision').all(created.room.roomId).map(row => row.revision), [0]);
  const snapshot = await app.inject({ method: 'GET', url: `/api/v1/rooms/${created.room.roomId}/snapshots/latest`, headers: { cookie: creator.cookie } });
  assert.equal(snapshot.statusCode, 200, snapshot.body);
  assert.equal(snapshot.json().revision, 5);
  assert.equal(snapshot.json().project.views.find(view => view.id === viewId).positions.autonomy.q, created.project.views.find(view => view.id === viewId).positions.autonomy.q + 40);
  assert.equal(snapshot.json().project.notes.find(note => note.id === 'autonomy').title, 'Autonomia por Lu');

  const initialSnapshot = app.hexmap.db.prepare('SELECT state_hash FROM snapshots WHERE room_id = ? AND revision = 0').get(created.room.roomId);
  app.hexmap.db.prepare("UPDATE snapshots SET state_hash = 'corrupt' WHERE room_id = ? AND revision = 0").run(created.room.roomId);
  app.hexmap.rooms.projects.delete(created.room.roomId);
  assert.throws(
    () => app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId),
    error => error.code === 'SNAPSHOT_CORRUPT',
  );
  app.hexmap.db.prepare('UPDATE snapshots SET state_hash = ? WHERE room_id = ? AND revision = 0').run(initialSnapshot.state_hash, created.room.roomId);
  app.hexmap.db.prepare('DELETE FROM operations WHERE room_id = ? AND revision = 5').run(created.room.roomId);
  app.hexmap.rooms.projects.delete(created.room.roomId);
  assert.throws(
    () => app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId),
    error => error.code === 'SNAPSHOT_REPLAY',
  );
});

test('room batch commits concurrent commands atomically and preserves idempotent receipts', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], serviceOptions: { batchWindowMs: 10 } });
  t.after(() => app.close());
  const creator = await creatorSession(app);
  const created = await createRoom(app, creator);
  const membership = app.hexmap.rooms.requireMembership(created.room.roomId, creator.session.principalId);
  const leases = { validate() {} };
  const viewId = created.project.activeView;
  const noteIds = created.project.notes.slice(0, 2).map(note => note.id);

  const envelopeFor = (noteId, opId) => {
    const command = { name: 'cells.move', viewId, ids: [noteId], delta: { q: 3, r: 0 }, autoGroup: false };
    const prepared = applyCommand(created.project, command);
    return {
      type: 'command.submit', protocolVersion: 1, opId, roomEpoch: created.room.roomEpoch,
      baseRevision: 0, command, expected: prepared.readSet.map(resource => ({ resource, stamp: 0 })), lease: {},
    };
  };
  const firstOpId = randomUUID();
  const firstEnvelope = envelopeFor(noteIds[0], firstOpId);
  const secondEnvelope = envelopeFor(noteIds[1], randomUUID());
  const submit = envelope => app.hexmap.rooms.submitCommand({
    roomId: created.room.roomId, membership, envelope, connectionId: 'batch-test', leases,
  });

  const [first, replayed, second] = await Promise.all([
    submit(firstEnvelope), submit(firstEnvelope), submit(secondEnvelope),
  ]);
  assert.equal(first.revision, 1);
  assert.deepEqual(replayed, first);
  assert.equal(second.revision, 2);
  assert.equal(app.hexmap.db.prepare('SELECT COUNT(*) AS count FROM operations WHERE room_id = ?').get(created.room.roomId).count, 2);
  assert.equal(app.hexmap.db.prepare('SELECT COUNT(*) AS count FROM operation_receipts WHERE room_id = ?').get(created.room.roomId).count, 2);

  const snapshot = app.hexmap.rooms.snapshot(created.room.roomId, creator.session.principalId);
  for (const noteId of noteIds) {
    const initial = created.project.views.find(view => view.id === viewId).positions[noteId];
    const current = snapshot.project.views.find(view => view.id === viewId).positions[noteId];
    assert.equal(current.q, initial.q + 3);
  }
});

test('reader access is isolated, export-bound and revoked in real time', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN] });
  t.after(() => app.close());
  const ownerA = await creatorSession(app, 'Responsável A');
  const ownerB = await creatorSession(app, 'Responsável B');
  const roomA = await createRoom(app, ownerA);
  const roomB = await createRoom(app, ownerB);
  const reader = await inviteEditor(app, ownerA, roomA.room.roomId, 'Leitora', 'reader');

  const ownSnapshot = await app.inject({ method: 'GET', url: `/api/v1/rooms/${roomA.room.roomId}/snapshots/latest`, headers: { cookie: reader.cookie } });
  assert.equal(ownSnapshot.statusCode, 200, ownSnapshot.body);
  const foreignSnapshot = await app.inject({ method: 'GET', url: `/api/v1/rooms/${roomB.room.roomId}/snapshots/latest`, headers: { cookie: reader.cookie } });
  assert.equal(foreignSnapshot.statusCode, 403, foreignSnapshot.body);

  const exported = await app.inject({
    method: 'POST', url: `/api/v1/rooms/${roomA.room.roomId}/exports`,
    headers: { origin: ORIGIN, cookie: ownerA.cookie, 'x-hexmap-csrf': ownerA.session.csrfToken }, payload: { revision: 0 },
  });
  assert.equal(exported.statusCode, 200, exported.body);
  const stolenExport = await app.inject({ method: 'GET', url: exported.json().downloadUrl, headers: { cookie: reader.cookie } });
  assert.equal(stolenExport.statusCode, 404, stolenExport.body);

  const readerPrincipalId = app.hexmap.db.prepare('SELECT principal_id FROM memberships WHERE room_id = ? AND actor_id = ?').get(roomA.room.roomId, reader.membership.actorId).principal_id;
  const readerMembership = app.hexmap.rooms.requireMembership(roomA.room.roomId, readerPrincipalId);
  await assert.rejects(
    app.hexmap.rooms.submitCommand({ roomId: roomA.room.roomId, membership: readerMembership, envelope: {}, connectionId: 'reader', leases: { validate() {} } }),
    error => error.code === 'PERMISSION_DENIED',
  );

  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const socket = new SocketClient(address.replace('http://', 'ws://') + `/api/v1/rooms/${roomA.room.roomId}/ws`, reader.cookie);
  await socket.open();
  await sync(socket);
  const participants = await app.inject({ method: 'GET', url: `/api/v1/rooms/${roomA.room.roomId}/participants`, headers: { cookie: ownerA.cookie } });
  const readerRow = participants.json().participants.find(item => item.actorId === reader.membership.actorId);
  const revoked = await app.inject({
    method: 'PATCH', url: `/api/v1/rooms/${roomA.room.roomId}/members/${readerRow.membershipId}`,
    headers: { origin: ORIGIN, cookie: ownerA.cookie, 'x-hexmap-csrf': ownerA.session.csrfToken }, payload: { revoke: true },
  });
  assert.equal(revoked.statusCode, 200, revoked.body);
  assert.equal((await socket.wait('access.changed')).state, 'revoked');
  const afterRevoke = await app.inject({ method: 'GET', url: `/api/v1/rooms/${roomA.room.roomId}/snapshots/latest`, headers: { cookie: reader.cookie } });
  assert.equal(afterRevoke.statusCode, 403, afterRevoke.body);
  socket.close();
});

test('history pressure blocks writes while keeping reads available', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], serviceOptions: { maxHistoryBytes: 0, batchWindowMs: 5 } });
  t.after(() => app.close());
  const owner = await creatorSession(app);
  const created = await createRoom(app, owner);
  const membership = app.hexmap.rooms.requireMembership(created.room.roomId, owner.session.principalId);
  await assert.rejects(
    app.hexmap.rooms.submitCommand({ roomId: created.room.roomId, membership, envelope: {}, connectionId: 'quota', leases: { validate() {} } }),
    error => error.code === 'HISTORY_QUOTA' && error.statusCode === 507,
  );
  const snapshot = app.hexmap.rooms.snapshot(created.room.roomId, owner.session.principalId);
  assert.equal(snapshot.revision, 0);
  assert.equal(snapshot.project.meta.title, created.project.meta.title);
});

test('presence follows synchronized sockets without selections and consolidates tabs across reconnects', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN] });
  const clients = [];
  t.after(async () => {
    for (const client of clients) client.close();
    await app.close();
  });
  const owner = await creatorSession(app);
  const { room, project } = await createRoom(app, owner);
  const reader = await inviteEditor(app, owner, room.roomId, 'Lu', 'reader');
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const url = address.replace('http://', 'ws://') + '/api/v1/rooms/' + room.roomId + '/ws';
  async function enter(identity) {
    const client = new SocketClient(url, identity.cookie);
    clients.push(client);
    await client.open();
    await sync(client);
    return client;
  }
  async function roster(client, tabs) {
    const { participants } = await client.wait('presence.changed', event =>
      event.participants.length === Object.keys(tabs).length &&
      event.participants.every(person => tabs[person.displayName] === person.tabs));
    client.messages.length = 0;
    assert.equal(new Set(participants.map(person => person.actorId)).size, participants.length);
    return participants;
  }
  const primary = await enter(owner);
  assert.deepEqual((await roster(primary, { Ravi: 1 }))[0].selectedIds, []);
  const guest = await enter(reader);
  await Promise.all([roster(primary, { Ravi: 1, Lu: 1 }), roster(guest, { Ravi: 1, Lu: 1 })]);
  const secondary = await enter(owner);
  await roster(primary, { Ravi: 2, Lu: 1 });
  secondary.close();
  await roster(primary, { Ravi: 1, Lu: 1 });
  guest.socket.terminate();
  await roster(primary, { Ravi: 1 });
  const reconnected = await enter(reader);
  await Promise.all([roster(primary, { Ravi: 1, Lu: 1 }), roster(reconnected, { Ravi: 1, Lu: 1 })]);
  reconnected.send({ type: 'presence.update', protocolVersion: 1, selectedIds: ['autonomy'], viewId: project.activeView });
  const present = await roster(primary, { Ravi: 1, Lu: 1 });
  assert.deepEqual(present.find(p => p.displayName === 'Lu').selectedIds, ['autonomy']);
  assert.deepEqual(present.find(p => p.displayName === 'Ravi').selectedIds, []);
});
