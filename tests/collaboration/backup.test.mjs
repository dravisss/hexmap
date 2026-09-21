import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';

import { openDatabase, databaseReady } from '../../collaboration/storage/database.js';
import { RoomService } from '../../collaboration/rooms/service.js';
import { canonicalDemo } from '../../apps/studio/src/compat.js';

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '../..');

test('administrative backup restores a consistent database and rotates room epochs', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hexmap-backup-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'source.sqlite');
  const backup = path.join(directory, 'backup.sqlite');
  const restored = path.join(directory, 'restored.sqlite');

  let db = openDatabase(source);
  const service = new RoomService(db);
  const principal = service.createPrincipal('Operador', true);
  const room = service.createRoom({ principalId: principal.id, project: canonicalDemo(), idempotencyKey: randomUUID() });
  db.close();

  const backupResult = await run(process.execPath, ['collaboration/admin.js', 'backup', backup], { cwd: root, env: { ...process.env, HEXMAP_DATABASE: source } });
  assert.equal(JSON.parse(backupResult.stdout).ok, true);
  await fs.access(`${backup}.manifest.json`);

  const restoreResult = await run(process.execPath, ['collaboration/admin.js', 'restore', backup, restored], { cwd: root });
  assert.equal(JSON.parse(restoreResult.stdout).epochsRotated, true);
  db = openDatabase(restored);
  assert.equal(databaseReady(db), true);
  const restoredRoom = db.prepare('SELECT epoch, project_json FROM rooms WHERE id = ?').get(room.roomId);
  assert.notEqual(restoredRoom.epoch, room.roomEpoch);
  assert.equal(JSON.parse(restoredRoom.project_json).meta.title, canonicalDemo().meta.title);
  db.close();
});

test('snapshot materialization runs off the request path and retains the initial plus latest three', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hexmap-snapshots-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const database = path.join(directory, 'snapshots.sqlite');
  const db = openDatabase(database);
  const service = new RoomService(db);
  const principal = service.createPrincipal('Operador', true);
  const project = canonicalDemo();
  const room = service.createRoom({ principalId: principal.id, project, idempotencyKey: randomUUID() });

  for (const revision of [100, 200, 300, 400])
    service.persistSnapshot(room.roomId, revision, room.roomEpoch, project, new Date(revision * 1000).toISOString());
  await service.drainSnapshots();

  assert.deepEqual(
    db.prepare('SELECT revision FROM snapshots WHERE room_id = ? ORDER BY revision').all(room.roomId).map(row => row.revision),
    [0, 200, 300, 400],
  );
  assert.match(db.prepare('SELECT state_json FROM snapshots WHERE room_id = ? AND revision = 400').get(room.roomId).state_json, /^gzip:/);
  db.prepare('UPDATE rooms SET revision = 400 WHERE id = ?').run(room.roomId);
  service.projects.delete(room.roomId);
  assert.equal(service.snapshot(room.roomId, principal.id).project.meta.title, project.meta.title);
  await service.close();
  db.close();
});

test('active sessions are revalidated per use but durably touched at most once per minute', async () => {
  const db = openDatabase(':memory:');
  let now = new Date('2026-09-20T00:00:00.000Z');
  const service = new RoomService(db, { now: () => now });
  const principal = service.createPrincipal('Operador');
  const session = service.createSession(principal.id);
  const initial = db.prepare('SELECT last_seen_at FROM sessions WHERE id = ?').get(session.id).last_seen_at;

  now = new Date('2026-09-20T00:00:30.000Z');
  assert.equal(service.sessionByToken(session.token).principalId, principal.id);
  assert.equal(db.prepare('SELECT last_seen_at FROM sessions WHERE id = ?').get(session.id).last_seen_at, initial);

  now = new Date('2026-09-20T00:01:01.000Z');
  assert.equal(service.sessionByToken(session.token).principalId, principal.id);
  assert.equal(db.prepare('SELECT last_seen_at FROM sessions WHERE id = ?').get(session.id).last_seen_at, now.toISOString());
  await service.close();
  db.close();
});
