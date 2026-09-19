#!/usr/bin/env node
import { openDatabase } from './storage/database.js';
import { RoomService } from './rooms/service.js';

const [command] = process.argv.slice(2);
const database = process.env.HEXMAP_DATABASE || './var/hexmap.sqlite';
const db = openDatabase(database);
const service = new RoomService(db);

try {
    if (command === 'creator-grant') {
        const token = service.issueCreatorGrant();
        process.stdout.write(`${token}\n`);
    }
    else if (command === 'doctor') {
        const version = db.prepare('SELECT sqlite_version() AS version').get().version;
        const migration = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version;
        process.stdout.write(`${JSON.stringify({ ok: true, sqlite: version, schema: migration })}\n`);
    }
    else {
        process.stderr.write('Uso: node server/admin.js creator-grant|doctor\n');
        process.exitCode = 2;
    }
}
finally {
    db.close();
}

