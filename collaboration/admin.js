#!/usr/bin/env node
import { openDatabase } from './storage/database.js';
import { RoomService } from './rooms/service.js';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { opaqueId } from './auth/tokens.js';
import { SCHEMA_VERSION } from './storage/schema.js';

const [command, firstArgument, secondArgument] = process.argv.slice(2);
const database = process.env.HEXMAP_DATABASE || './var/hexmap.sqlite';
let db = null;

try {
    if (command === 'restore') {
        const source = path.resolve(firstArgument || '');
        const destination = path.resolve(secondArgument || database);
        if (!firstArgument || !fs.existsSync(source))
            throw new Error('Informe um backup SQLite existente.');
        if (fs.existsSync(destination))
            throw new Error('O destino da restauração já existe; use um caminho novo.');
        const sourceDb = new Database(source, { readonly: true, fileMustExist: true });
        try {
            if (sourceDb.pragma('integrity_check', { simple: true }) !== 'ok')
                throw new Error('O backup falhou na verificação de integridade.');
        }
        finally { sourceDb.close(); }
        fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
        fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(destination, 0o600);
        db = openDatabase(destination);
        const rooms = db.prepare('SELECT id FROM rooms WHERE deleted_at IS NULL').all();
        const changeEpoch = db.prepare('UPDATE rooms SET epoch = ?, updated_at = ? WHERE id = ?');
        const restoredAt = new Date().toISOString();
        db.transaction(() => { for (const room of rooms) changeEpoch.run(opaqueId('epoch'), restoredAt, room.id); })();
        process.stdout.write(`${JSON.stringify({ ok: true, restored: destination, rooms: rooms.length, schema: SCHEMA_VERSION, epochsRotated: true })}\n`);
    }
    else {
        db = openDatabase(database);
        const service = new RoomService(db);
        if (command === 'creator-grant' || command === 'creator-link') {
            const token = service.issueCreatorGrant();
            if (command === 'creator-link') {
                const origin = String(process.env.HEXMAP_ORIGIN || '').replace(/\/$/, '');
                if (!origin.startsWith('https://'))
                    throw new Error('HEXMAP_ORIGIN HTTPS é obrigatório para emitir o link.');
                process.stdout.write(`${origin}/acesso#grant=${token}\n`);
            }
            else process.stdout.write(`${token}\n`);
        }
        else if (command === 'doctor') {
            const version = db.prepare('SELECT sqlite_version() AS version').get().version;
            const migration = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version;
            process.stdout.write(`${JSON.stringify({ ok: true, sqlite: version, schema: migration })}\n`);
        }
        else if (command === 'backup') {
            if (!firstArgument)
                throw new Error('Informe o caminho de destino do backup.');
            const destination = path.resolve(firstArgument);
            if (fs.existsSync(destination))
                throw new Error('O destino do backup já existe.');
            fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
            await db.backup(destination);
            fs.chmodSync(destination, 0o600);
            const check = new Database(destination, { readonly: true, fileMustExist: true });
            const integrity = check.pragma('integrity_check', { simple: true });
            check.close();
            if (integrity !== 'ok')
                throw new Error('O backup criado falhou na verificação de integridade.');
            const manifest = { createdAt: new Date().toISOString(), schema: SCHEMA_VERSION, source: path.basename(database), sha256RequiredOffHost: true };
            fs.writeFileSync(`${destination}.manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
            process.stdout.write(`${JSON.stringify({ ok: true, backup: destination, manifest: `${destination}.manifest.json`, schema: SCHEMA_VERSION })}\n`);
        }
        else {
            process.stderr.write('Uso: node collaboration/admin.js creator-grant|creator-link|doctor|backup DESTINO|restore BACKUP DESTINO\n');
            process.exitCode = 2;
        }
    }
}
finally {
    db?.close();
}
