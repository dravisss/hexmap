import Database from 'better-sqlite3';
import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';

const db = new Database(workerData.database);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');
db.pragma('busy_timeout = 5000');
db.pragma('wal_autocheckpoint = 0');

const insert = db.prepare(`INSERT OR REPLACE INTO snapshots(room_id, revision, epoch, schema_version, state_json, state_hash, created_at)
                           VALUES (?, ?, ?, 1, ?, ?, ?)`);
const prune = db.prepare(`DELETE FROM snapshots
                          WHERE room_id = ? AND revision != 0
                            AND revision NOT IN (
                              SELECT revision FROM snapshots
                              WHERE room_id = ? AND revision != 0
                              ORDER BY revision DESC LIMIT 3
                            )`);
const persist = db.transaction(message => {
    const hash = createHash('sha256').update(message.stateJson).digest('hex');
    insert.run(message.roomId, message.revision, message.epoch, message.stateJson, hash, message.committedAt);
    prune.run(message.roomId, message.roomId);
});

parentPort.on('message', message => {
    if (message.type === 'close') {
        try { db.pragma('wal_checkpoint(PASSIVE)'); }
        finally { db.close(); }
        parentPort.postMessage({ type: 'closed' });
        return;
    }
    try {
        persist(message);
        db.pragma('wal_checkpoint(PASSIVE)');
        parentPort.postMessage({ type: 'written', id: message.id });
    }
    catch (error) {
        parentPort.postMessage({ type: 'failed', id: message.id, error: error?.message || String(error) });
    }
});
