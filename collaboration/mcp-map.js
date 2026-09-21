import { assertProject, createCluster, createNote, createRelation, emptyProject, PALETTE } from '../apps/studio/src/core.js';

function mapError(code, message, details = null) {
    return Object.assign(new Error(message), { code, ...(details ? { details } : {}) });
}

function axialOffsets(count) {
    if (count <= 0)
        return [];
    const positions = [{ q: 0, r: 0 }];
    for (let radius = 1; positions.length < count; radius++) {
        for (let q = -radius; q <= radius && positions.length < count; q++) {
            for (let r = -radius; r <= radius && positions.length < count; r++) {
                if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === radius)
                    positions.push({ q, r });
            }
        }
    }
    return positions;
}

function assertUniqueKey(key, seen, kind) {
    if (seen.has(key))
        throw mapError('MAP_KEY_DUPLICATE', `A chave “${key}” aparece mais de uma vez. Use uma chave única para cada território e unidade.`, { key, kind });
    seen.add(key);
}

export function buildProjectFromMap({ title, description = '', author = '', territories = [], units = [], relations = [] }) {
    if (!territories.length && !units.length)
        throw mapError('MAP_EMPTY', 'Inclua pelo menos uma unidade, dentro ou fora de um território.');

    const project = emptyProject(title);
    project.meta.description = description;
    project.meta.author = author;
    project.views[0].title = 'Mapa principal';

    const allKeys = new Set();
    const references = new Map();
    const largestGroup = Math.max(1, ...territories.map(territory => territory.units.length));
    const maxRadius = axialOffsets(largestGroup).reduce((largest, position) => Math.max(largest, Math.abs(position.q), Math.abs(position.r), Math.abs(position.q + position.r)), 0);
    const spacing = Math.max(4, maxRadius * 2 + 3);
    const columns = Math.max(1, Math.ceil(Math.sqrt(territories.length || 1)));

    territories.forEach((territory, territoryIndex) => {
        assertUniqueKey(territory.key, allKeys, 'territory');
        const center = {
            q: (territoryIndex % columns) * spacing,
            r: Math.floor(territoryIndex / columns) * spacing,
        };
        const offsets = axialOffsets(territory.units.length);
        const memberIds = territory.units.map((unit, unitIndex) => {
            assertUniqueKey(unit.key, allKeys, 'unit');
            const position = offsets[unitIndex];
            const note = createNote(project, {
                id: `n-${unit.key}`,
                title: unit.title,
                summary: unit.summary || '',
                body: unit.body || '',
                tags: unit.tags || [],
                q: center.q + position.q,
                r: center.r + position.r,
            });
            references.set(unit.key, { type: 'hex', id: note.id });
            return note.id;
        });
        const cluster = createCluster(project, memberIds, territory.title, territory.color || PALETTE[territoryIndex % PALETTE.length]);
        cluster.id = `c-${territory.key}`;
        cluster.summary = territory.description || '';
        cluster.description = territory.description || '';
        cluster.body = territory.body || '';
        for (const memberId of memberIds)
            project.memberships[memberId] = cluster.id;
        references.set(territory.key, { type: 'cluster', id: cluster.id });
    });

    const looseStart = territories.length ? Math.ceil(territories.length / columns) * spacing + 2 : 0;
    axialOffsets(units.length).forEach((position, unitIndex) => {
        const unit = units[unitIndex];
        assertUniqueKey(unit.key, allKeys, 'unit');
        const note = createNote(project, {
            id: `n-${unit.key}`,
            title: unit.title,
            summary: unit.summary || '',
            body: unit.body || '',
            tags: unit.tags || [],
            q: position.q,
            r: looseStart + position.r,
        });
        references.set(unit.key, { type: 'hex', id: note.id });
    });

    const positions = Object.values(project.views[0].positions);
    const qValues = positions.map(position => position.q);
    const rValues = positions.map(position => position.r);
    const minQ = Math.min(...qValues), maxQ = Math.max(...qValues);
    const minR = Math.min(...rValues), maxR = Math.max(...rValues);
    for (const position of positions) {
        position.x = maxQ === minQ ? .5 : (position.q - minQ) / (maxQ - minQ);
        position.y = maxR === minR ? .5 : (position.r - minR) / (maxR - minR);
    }

    for (const relation of relations) {
        const from = references.get(relation.from);
        const to = references.get(relation.to);
        if (!from || !to)
            throw mapError('MAP_RELATION_REFERENCE', `A relação “${relation.from} → ${relation.to}” aponta para uma chave inexistente.`, { from: relation.from, to: relation.to });
        createRelation(project, from, to, 'curve', relation.label || '');
    }

    return assertProject(project);
}
