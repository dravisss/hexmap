import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';

import { openDatabase, databaseReady } from '../../server/storage/database.js';
import { RoomService } from '../../server/rooms/service.js';
import { canonicalDemo } from '../../ui-v2/src/compat.js';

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

  const backupResult = await run(process.execPath, ['server/admin.js', 'backup', backup], { cwd: root, env: { ...process.env, HEXMAP_DATABASE: source } });
  assert.equal(JSON.parse(backupResult.stdout).ok, true);
  await fs.access(`${backup}.manifest.json`);

  const restoreResult = await run(process.execPath, ['server/admin.js', 'restore', backup, restored], { cwd: root });
  assert.equal(JSON.parse(restoreResult.stdout).epochsRotated, true);
  db = openDatabase(restored);
  assert.equal(databaseReady(db), true);
  const restoredRoom = db.prepare('SELECT epoch, project_json FROM rooms WHERE id = ?').get(room.roomId);
  assert.notEqual(restoredRoom.epoch, room.roomEpoch);
  assert.equal(JSON.parse(restoredRoom.project_json).meta.title, canonicalDemo().meta.title);
  db.close();
});
