const DATABASE = 'hexmap-collaboration';
const STORE = 'drafts';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function requestPromise(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export class DraftStore {
    constructor({ principalId, roomId, tabId }) {
        this.prefix = `${principalId}:${roomId}:`;
        this.tabId = tabId;
        this.database = null;
    }

    async open() {
        if (!('indexedDB' in globalThis))
            throw new Error('IndexedDB indisponível.');
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(STORE))
                database.createObjectStore(STORE, { keyPath: 'key' });
        };
        this.database = await requestPromise(request);
        await this.cleanup();
        return this;
    }

    key(entityId) { return `${this.prefix}${entityId}:${this.tabId}`; }

    transaction(mode = 'readonly') {
        if (!this.database)
            throw new Error('Armazenamento de rascunhos não inicializado.');
        return this.database.transaction(STORE, mode).objectStore(STORE);
    }

    async save(entityId, draft) {
        const record = { ...draft, key: this.key(entityId), entityId, savedAt: new Date().toISOString() };
        await requestPromise(this.transaction('readwrite').put(record));
        return record;
    }

    async load(entityId) {
        return requestPromise(this.transaction().get(this.key(entityId)));
    }

    async remove(entityId) {
        await requestPromise(this.transaction('readwrite').delete(this.key(entityId)));
    }

    async cleanup() {
        const cutoff = Date.now() - MAX_AGE;
        const store = this.transaction('readwrite');
        await new Promise((resolve, reject) => {
            const cursor = store.openCursor();
            cursor.onerror = () => reject(cursor.error);
            cursor.onsuccess = () => {
                const current = cursor.result;
                if (!current) return resolve();
                if (current.key.startsWith(this.prefix) && new Date(current.value.savedAt).getTime() < cutoff)
                    current.delete();
                current.continue();
            };
        });
    }
}
