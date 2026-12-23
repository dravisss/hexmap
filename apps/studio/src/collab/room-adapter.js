import { applyCommand, applyEffects } from '../commands.js';

const VERSION = 1;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

export class RoomError extends Error {
    constructor(code, message, details = undefined) {
        super(message);
        this.name = 'RoomError';
        this.code = code;
        this.details = details;
    }
}

async function jsonRequest(url, options = {}) {
    const response = window.hexmapCanvas ? await window.hexmapCanvas.request(url, options) : await fetch(url, { credentials: 'same-origin', ...options });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
        throw new RoomError(body.error?.code || 'HTTP_ERROR', body.error?.message || `Falha HTTP ${response.status}.`, body.error?.details);
    return body;
}

export class RoomAdapter extends EventTarget {
    constructor(roomId, callbacks = {}) {
        super();
        this.roomId = roomId;
        this.callbacks = callbacks;
        this.project = null;
        this.roomEpoch = null;
        this.revision = 0;
        this.role = 'reader';
        this.actorId = null;
        this.stamps = new Map();
        this.state = 'connecting';
        this.socket = null;
        this.pending = new Map();
        this.requests = new Map();
        this.closed = false;
        this.reconnectAttempt = 0;
        this.editLease = null;
        this.editRenewal = null;
        this.editSequence = 0;
        this.locks = [];
        this.lockExpiryTimer = null;
        this.dragPreviews = new Map();
        this.dragPreviewExpiryTimer = null;
        this.dragPreviewTimer = null;
        this.dragPreviewQueued = null;
        this.dragPreviewSequence = 0;
        this.lastDragPreviewAt = 0;
    }

    notify(state, detail = {}) {
        this.state = state;
        this.callbacks.onState?.({ state, revision: this.revision, role: this.role, ...detail });
    }

    async connect() {
        this.closed = false;
        const metadata = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.roomId)}`);
        this.role = metadata.role;
        this.actorId = metadata.actorId;
        this.roomEpoch = metadata.roomEpoch;
        this.revision = metadata.revision;
        await this.openSocket();
        return this;
    }

    async openSocket() {
        this.notify(this.reconnectAttempt ? 'reconnecting' : 'connecting');
        const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = window.hexmapCanvas?.socket() ?? new WebSocket(`${scheme}//${location.host}/api/v1/rooms/${encodeURIComponent(this.roomId)}/ws`);
        this.socket = socket;
        await new Promise((resolve, reject) => {
            const fail = () => reject(new RoomError('CONNECTION_FAILED', 'Não foi possível abrir a sala compartilhada.'));
            socket.addEventListener('open', resolve, { once: true });
            socket.addEventListener('error', fail, { once: true });
        });
        socket.addEventListener('message', event => { void this.handle(JSON.parse(event.data)); });
        socket.addEventListener('close', event => {
            if (event.code === 4401) { this.closed = true; this.notify('revoked'); }
            this.setLocks([]);
            this.clearDragPreviews();
            if (!this.closed) void this.reconnect();
        });
        this.send({ type: 'hello', protocolVersion: VERSION, roomEpoch: this.roomEpoch, lastRevision: this.revision });
    }

    send(message) {
        if (this.socket?.readyState !== WebSocket.OPEN)
            throw new RoomError('OFFLINE', 'A sala está sem conexão. Sua alteração não foi enviada.');
        this.socket.send(JSON.stringify(message));
    }

    async handle(message) {
        if (message.type === 'welcome') {
            this.role = message.role;
            this.actorId = message.actorId;
            return;
        }
        if (message.type === 'sync.plan') {
            const snapshot = await jsonRequest(message.snapshotUrl);
            this.project = snapshot.project;
            this.roomEpoch = snapshot.roomEpoch;
            this.revision = snapshot.revision;
            this.stamps = new Map(snapshot.stamps.map(item => [item.resource, item.stamp]));
            this.callbacks.onSnapshot?.(this.project, this.info());
            this.send({ type: 'sync.ready', protocolVersion: VERSION, revision: this.revision });
            return;
        }
        if (message.type === 'room.changed') {
            this.reconnectAttempt = 0;
            this.notify(message.state === 'active' ? 'ready' : message.state, { revision: message.revision });
            if (message.state === 'active' && this.pending.size)
                void this.recoverPending();
            return;
        }
        if (message.type === 'access.changed') {
            if (message.state === 'role-changed') {
                this.notify('reconnecting');
                return;
            }
            this.closed = true;
            this.notify(message.state === 'deleted' || message.state === 'left' ? 'revoked' : message.state);
            return;
        }
        if (message.type === 'lease.granted') {
            const request = this.requests.get(message.requestId);
            if (request) {
                this.requests.delete(message.requestId);
                request.resolve(message.lease);
            }
            else if (this.editLease) {
                this.editLease.proof = { id: message.lease.id, bootId: message.lease.bootId, fence: message.lease.fence };
            }
            return;
        }
        if (message.type === 'lease.changed') {
            this.setLocks(message.locks || []);
            return;
        }
        if (message.type === 'drag.preview') {
            this.setDragPreview(message);
            return;
        }
        if (message.type === 'command.accepted') {
            if (!message.noop && message.revision > this.revision + 1) {
                await this.resync('gap');
                await this.recoverPending();
                return;
            }
            if (!message.noop && message.revision <= this.revision) {
                const repeated = this.pending.get(message.opId);
                if (repeated) {
                    this.pending.delete(message.opId);
                    repeated.resolve(message);
                }
                return;
            }
            if (!message.noop) {
                this.project = applyEffects(this.project, message.effects);
                this.revision = message.revision;
                for (const item of message.stamps)
                    this.stamps.set(item.resource, item.stamp);
                this.callbacks.onAccepted?.(this.project, message, this.info());
            }
            const pending = this.pending.get(message.opId);
            if (pending) {
                this.pending.delete(message.opId);
                pending.resolve(message);
            }
            return;
        }
        if (message.type === 'command.rejected') {
            const pending = this.pending.get(message.opId);
            if (pending) {
                this.pending.delete(message.opId);
                pending.reject(new RoomError(message.code, message.message, message.details));
            }
            return;
        }
        if (message.type === 'presence.changed')
            this.callbacks.onPresence?.(message.participants);
        else if (message.type === 'error') {
            const error = new RoomError(message.code, message.message, message.details);
            const pendingRequest = this.requests.values().next().value;
            if (pendingRequest) {
                this.requests.clear();
                pendingRequest.reject(error);
            }
            else
                this.callbacks.onError?.(error);
        }
    }

    info() {
        return { roomId: this.roomId, roomEpoch: this.roomEpoch, revision: this.revision, role: this.role, actorId: this.actorId, state: this.state };
    }

    setLocks(locks) {
        clearTimeout(this.lockExpiryTimer);
        const now = Date.now();
        this.locks = locks.filter(lock => lock.expiresAt > now);
        this.callbacks.onLocks?.(this.locks);
        const nextExpiry = Math.min(...this.locks.map(lock => lock.expiresAt));
        if (Number.isFinite(nextExpiry))
            this.lockExpiryTimer = setTimeout(() => this.setLocks(this.locks), Math.max(25, nextExpiry - now + 25));
    }

    setDragPreview(preview) {
        if (!preview?.leaseId)
            return;
        if (preview.active === false)
            this.dragPreviews.delete(preview.leaseId);
        else
            this.dragPreviews.set(preview.leaseId, { ...preview, receivedAt: Date.now() });
        this.emitDragPreviews();
    }

    emitDragPreviews() {
        clearTimeout(this.dragPreviewExpiryTimer);
        const now = Date.now();
        for (const [leaseId, preview] of this.dragPreviews)
            if (now - preview.receivedAt >= 1_500)
                this.dragPreviews.delete(leaseId);
        this.callbacks.onDragPreviews?.([...this.dragPreviews.values()]);
        if (this.dragPreviews.size) {
            const nextExpiry = Math.min(...[...this.dragPreviews.values()].map(preview => preview.receivedAt + 1_500));
            this.dragPreviewExpiryTimer = setTimeout(() => this.emitDragPreviews(), Math.max(25, nextExpiry - now + 25));
        }
    }

    clearDragPreviews() {
        clearTimeout(this.dragPreviewExpiryTimer);
        this.dragPreviews.clear();
        this.callbacks.onDragPreviews?.([]);
    }

    acquire(resources) {
        const requestId = crypto.randomUUID();
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.requests.delete(requestId);
                reject(new RoomError('LEASE_TIMEOUT', 'A reserva de edição demorou demais.'));
            }, 5000);
            this.requests.set(requestId, {
                resolve: lease => { clearTimeout(timeout); resolve({ id: lease.id, bootId: lease.bootId, fence: lease.fence }); },
                reject,
            });
            this.send({ type: 'lease.acquire', protocolVersion: VERSION, requestId, resources });
        });
    }

    async submit(input) {
        if (this.state !== 'ready')
            throw new RoomError('OFFLINE', 'A sala ainda não está pronta para editar.');
        if (!['editor', 'owner'].includes(this.role))
            throw new RoomError('PERMISSION_DENIED', 'Seu acesso é somente leitura.');
        const execution = applyCommand(this.project, input, { timestamp: new Date().toISOString() });
        const held = this.editLease && execution.leaseResources.every(resource => this.editLease.resources.includes(resource));
        const lease = held ? this.editLease.proof : await this.acquire(execution.leaseResources);
        if (held) {
            clearInterval(this.editRenewal);
            this.editRenewal = null;
            this.editLease = null;
        }
        const opId = crypto.randomUUID();
        const envelope = {
            type: 'command.submit', protocolVersion: VERSION, opId,
            roomEpoch: this.roomEpoch, baseRevision: this.revision,
            command: execution.command,
            expected: execution.readSet.map(resource => ({ resource, stamp: this.stamps.get(resource) || 0 })),
            lease,
        };
        try {
            return await new Promise((resolve, reject) => {
                this.pending.set(opId, { resolve, reject, envelope });
                this.send(envelope);
            });
        }
        finally {
            try { this.send({ type: 'lease.release', protocolVersion: VERSION, lease }); } catch {}
        }
    }

    async undo() {
        if (this.state !== 'ready')
            throw new RoomError('OFFLINE', 'A sala ainda não está pronta para editar.');
        const { candidate } = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.roomId)}/undo-candidate`);
        if (!candidate)
            throw new RoomError('UNDO_EMPTY', 'Nenhuma ação própria pode ser desfeita agora.');
        const lease = await this.acquire(candidate.leaseResources);
        const opId = crypto.randomUUID();
        const envelope = { type: 'undo.submit', protocolVersion: VERSION, opId, targetOpId: candidate.targetOpId, roomEpoch: this.roomEpoch, baseRevision: this.revision, lease };
        try {
            return await new Promise((resolve, reject) => {
                this.pending.set(opId, { resolve, reject, envelope });
                this.send(envelope);
            });
        }
        finally {
            try { this.send({ type: 'lease.release', protocolVersion: VERSION, lease }); } catch {}
        }
    }

    async beginEdit(resources) {
        if (this.state !== 'ready' || !['editor', 'owner'].includes(this.role))
            throw new RoomError('PERMISSION_DENIED', 'A sala não está disponível para edição.');
        await this.endEdit();
        const sequence = ++this.editSequence;
        const proof = await this.acquire(resources);
        if (sequence !== this.editSequence) {
            try { this.send({ type: 'lease.release', protocolVersion: VERSION, lease: proof }); } catch {}
            throw new RoomError('EDIT_CANCELLED', 'A edição foi cancelada.');
        }
        this.editLease = { proof, resources: [...resources] };
        this.editRenewal = setInterval(() => {
            if (!this.editLease || this.state !== 'ready') return;
            try { this.send({ type: 'lease.renew', protocolVersion: VERSION, lease: this.editLease.proof }); }
            catch (error) { this.callbacks.onError?.(error); }
        }, 10_000);
        return proof;
    }

    updateDragPreview(preview) {
        if (!this.editLease || this.state !== 'ready')
            return;
        this.dragPreviewQueued = preview;
        const flush = () => {
            this.dragPreviewTimer = null;
            const current = this.dragPreviewQueued;
            this.dragPreviewQueued = null;
            if (!current || !this.editLease || this.state !== 'ready')
                return;
            this.lastDragPreviewAt = Date.now();
            try {
                this.send({
                    type: 'drag.preview', protocolVersion: VERSION,
                    lease: this.editLease.proof,
                    viewId: current.viewId,
                    projection: current.projection,
                    ids: current.ids.slice(0, 100),
                    sequence: ++this.dragPreviewSequence,
                    movement: current.movement,
                });
            }
            catch { /* Ephemeral preview may be dropped while reconnecting. */ }
        };
        if (this.dragPreviewTimer)
            return;
        const wait = Math.max(0, 80 - (Date.now() - this.lastDragPreviewAt));
        if (!wait)
            flush();
        else
            this.dragPreviewTimer = setTimeout(flush, wait);
    }

    async endEdit() {
        this.editSequence++;
        clearInterval(this.editRenewal);
        this.editRenewal = null;
        clearTimeout(this.dragPreviewTimer);
        this.dragPreviewTimer = null;
        this.dragPreviewQueued = null;
        const lease = this.editLease?.proof;
        this.editLease = null;
        if (lease) {
            try { this.send({ type: 'lease.release', protocolVersion: VERSION, lease }); } catch {}
        }
    }

    updatePresence(selectedIds, viewId, projection) {
        if (this.state === 'ready')
            this.send({ type: 'presence.update', protocolVersion: VERSION, selectedIds: selectedIds.slice(0, 100), viewId, projection });
    }

    async resync(reason = 'reconnect') {
        this.notify('syncing', { reason });
        const snapshot = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.roomId)}/snapshots/latest`);
        this.project = snapshot.project;
        this.roomEpoch = snapshot.roomEpoch;
        this.revision = snapshot.revision;
        this.stamps = new Map(snapshot.stamps.map(item => [item.resource, item.stamp]));
        this.callbacks.onSnapshot?.(this.project, this.info());
        this.notify('ready');
    }

    async recoverPending() {
        for (const [opId, pending] of [...this.pending]) {
            try {
                const receipt = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.roomId)}/receipts/${encodeURIComponent(opId)}`);
                await this.handle(receipt);
            }
            catch (error) {
                if (error.code === 'RECEIPT_MISSING') {
                    this.pending.delete(opId);
                    pending.reject(new RoomError('RETRY_REQUIRED', 'A tentativa não chegou ao servidor. Revise o estado atual antes de tentar novamente.'));
                }
                else
                    this.callbacks.onError?.(error);
            }
        }
    }

    async reconnect() {
        await this.endEdit();
        while (!this.closed) {
            const seconds = Math.min(15, .5 * 2 ** Math.min(this.reconnectAttempt++, 5));
            this.notify('reconnecting', { retryIn: seconds });
            await delay((seconds + Math.random() * .25) * 1000);
            try {
                await this.openSocket();
                return;
            }
            catch (error) {
                this.callbacks.onError?.(error);
            }
        }
    }

    close() {
        this.closed = true;
        clearTimeout(this.lockExpiryTimer);
        this.setLocks([]);
        this.clearDragPreviews();
        void this.endEdit();
        this.socket?.close(1000, 'client-close');
    }
}

export { jsonRequest };
