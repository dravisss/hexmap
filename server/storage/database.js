import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { schemaSql, SCHEMA_VERSION } from './schema.js';
import { stableHash } from '../auth/tokens.js';

export function openDatabase(filename = ':memory:') {
    if (filename !== ':memory:')
        fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true, mode: 0o700 });
    const db = new Database(filename);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = FULL');
    db.pragma('busy_timeout = 5000');
    db.pragma('wal_autocheckpoint = 0');
    db.exec(schemaSql);
    db.prepare(`INSERT OR IGNORE INTO schema_migrations(version, applied_at, checksum)
                VALUES (?, ?, ?)`) 
        .run(SCHEMA_VERSION, new Date().toISOString(), stableHash(schemaSql));
    const migration = db.prepare('SELECT checksum FROM schema_migrations WHERE version = ?').get(SCHEMA_VERSION);
    if (migration?.checksum !== stableHash(schemaSql)) {
        db.close();
        throw new Error(`Schema ${SCHEMA_VERSION} possui checksum inesperado.`);
    }
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
    return db;
}

export function databaseReady(db) {
    const migration = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get();
    const checksum = db.prepare('SELECT checksum FROM schema_migrations WHERE version = ?').get(SCHEMA_VERSION)?.checksum;
    return Number(migration?.version) === SCHEMA_VERSION
        && checksum === stableHash(schemaSql)
        && Number(db.pragma('user_version', { simple: true })) === SCHEMA_VERSION
        && db.pragma('integrity_check', { simple: true }) === 'ok';
}
