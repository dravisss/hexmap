import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';

export class SnapshotWriter {
    constructor(db) {
        this.db = db;
        this.pending = new Map();
        this.closed = false;
        this.database = db.name && db.name !== ':memory:' ? db.name : null;
        this.worker = null;
    }

    ensureWorker() {
        if (this.worker || !this.database)
            return;
        this.worker = new Worker(new URL('./snapshot-worker.js', import.meta.url));
        this.worker?.on('message', message => this.onMessage(message));
        this.worker?.on('error', error => this.failAll(error));
        this.worker?.on('exit', code => {
            if (!this.closed && code !== 0)
                this.failAll(new Error(`Snapshot worker terminou com código ${code}.`));
        });
    }

    onMessage(message) {
        if (message.type === 'closed') {
            this.closeResolve?.();
            return;
        }
        const pending = this.pending.get(message.id);
        if (!pending)
            return;
        this.pending.delete(message.id);
        if (message.type === 'prepared') {
            try {
                this.persist(message.snapshot);
                pending.resolve();
            }
            catch (error) {
                pending.reject(error);
            }
        }
        else pending.reject(new Error(message.error));
    }

    failAll(error) {
        for (const pending of this.pending.values())
            pending.reject(error);
        this.pending.clear();
    }

    write(snapshot) {
        if (this.closed)
            return Promise.reject(new Error('Snapshot writer encerrado.'));
        if (!this.database) {
            this.persist({ ...snapshot, stateHash: snapshot.hash(snapshot.stateJson) });
            return Promise.resolve();
        }
        this.ensureWorker();
        const id = randomUUID();
        const promise = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
        this.worker.postMessage({ type: 'write', id, ...snapshot, hash: undefined });
        return promise;
    }

    persist(snapshot) {
        this.db.transaction(() => {
            this.db.prepare(`INSERT OR REPLACE INTO snapshots(room_id, revision, epoch, schema_version, state_json, state_hash, created_at)
                             VALUES (?, ?, ?, 1, ?, ?, ?)`).run(snapshot.roomId, snapshot.revision, snapshot.epoch, snapshot.stateJson, snapshot.stateHash, snapshot.committedAt);
            this.db.prepare(`DELETE FROM snapshots
                             WHERE room_id = ? AND revision != 0
                               AND revision NOT IN (
                                 SELECT revision FROM snapshots WHERE room_id = ? AND revision != 0 ORDER BY revision DESC LIMIT 3
                               )`).run(snapshot.roomId, snapshot.roomId);
        })();
    }

    async drain() {
        await Promise.allSettled([...this.pending.values()].map(item => new Promise(resolve => {
            const originalResolve = item.resolve;
            const originalReject = item.reject;
            item.resolve = () => { originalResolve(); resolve(); };
            item.reject = error => { originalReject(error); resolve(); };
        })));
    }

    async close() {
        if (this.closed)
            return;
        await this.drain();
        this.closed = true;
        if (!this.worker)
            return;
        await new Promise(resolve => {
            this.closeResolve = resolve;
            this.worker.postMessage({ type: 'close' });
        });
        await this.worker.terminate();
    }
}
