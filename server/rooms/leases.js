import { opaqueId } from '../auth/tokens.js';

export class LeaseManager {
    constructor({ ttlMs = 30_000, now = () => Date.now() } = {}) {
        this.ttlMs = ttlMs;
        this.now = now;
        this.bootId = opaqueId('boot');
        this.fence = 0;
        this.rooms = new Map();
    }

    room(roomId) {
        if (!this.rooms.has(roomId))
            this.rooms.set(roomId, new Map());
        return this.rooms.get(roomId);
    }

    prune(roomId) {
        const leases = this.room(roomId);
        const now = this.now();
        for (const [resource, lease] of leases)
            if (lease.expiresAt <= now)
                leases.delete(resource);
    }

    list(roomId) {
        this.prune(roomId);
        return [...new Set(this.room(roomId).values())].map(lease => ({ ...lease, resources: [...lease.resources] }));
    }

    acquire({ roomId, actorId, connectionId, resources }) {
        const unique = [...new Set(resources)].sort();
        if (!unique.length)
            throw Object.assign(new Error('Escolha ao menos um recurso para editar.'), { code: 'LEASE_RESOURCE' });
        this.prune(roomId);
        const leases = this.room(roomId);
        const conflict = unique.map(resource => leases.get(resource)).find(lease => lease && (lease.actorId !== actorId || lease.connectionId !== connectionId));
        if (conflict)
            throw Object.assign(new Error('Este elemento está em edição por outra pessoa.'), { code: 'LEASE_DENIED', conflict });
        const lease = {
            id: opaqueId('lease'),
            bootId: this.bootId,
            fence: ++this.fence,
            roomId,
            actorId,
            connectionId,
            resources: unique,
            expiresAt: this.now() + this.ttlMs,
        };
        for (const resource of unique)
            leases.set(resource, lease);
        return { ...lease };
    }

    renew({ roomId, actorId, connectionId, lease }) {
        this.prune(roomId);
        const current = this.find(roomId, lease);
        if (!current || current.actorId !== actorId || current.connectionId !== connectionId)
            throw Object.assign(new Error('A reserva expirou.'), { code: 'LEASE_EXPIRED' });
        current.expiresAt = this.now() + this.ttlMs;
        return { ...current };
    }

    find(roomId, proof) {
        if (!proof || proof.bootId !== this.bootId)
            return null;
        const leases = this.room(roomId);
        return [...new Set(leases.values())].find(item => item.id === proof.id && item.fence === proof.fence) || null;
    }

    validate({ roomId, actorId, connectionId, proof, resources }) {
        this.prune(roomId);
        const lease = this.find(roomId, proof);
        if (!lease || lease.actorId !== actorId || lease.connectionId !== connectionId || lease.expiresAt <= this.now())
            throw Object.assign(new Error('Adquira novamente a reserva deste elemento.'), { code: 'LEASE_REQUIRED' });
        for (const resource of resources)
            if (!lease.resources.includes(resource))
                throw Object.assign(new Error('A reserva não cobre todos os elementos alterados.'), { code: 'LEASE_REQUIRED' });
        return lease;
    }

    release({ roomId, actorId, connectionId, proof }) {
        const lease = this.find(roomId, proof);
        if (!lease || lease.actorId !== actorId || lease.connectionId !== connectionId)
            return false;
        const leases = this.room(roomId);
        for (const resource of lease.resources)
            if (leases.get(resource)?.id === lease.id)
                leases.delete(resource);
        return true;
    }

    releaseConnection(roomId, connectionId) {
        const leases = this.room(roomId);
        let released = false;
        for (const [resource, lease] of leases)
            if (lease.connectionId === connectionId) {
                leases.delete(resource);
                released = true;
            }
        return released;
    }
}
