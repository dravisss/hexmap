import { assertProject, axisPosition, getNote, moveCells, moveOnAxes } from './core.js';
import { clone, stableStringify, HexmapError } from './util.js';

export const COMMAND_PROTOCOL_VERSION = 1;

const commandError = (code, message, details = undefined) => {
    throw new HexmapError(code, message, details);
};

const plainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const uniqueStrings = value => Array.isArray(value)
    && value.length > 0
    && value.length <= 5000
    && value.every(item => typeof item === 'string' && item.length > 0 && item.length <= 160)
    && new Set(value).size === value.length;

function finitePair(value, keys) {
    return plainObject(value) && keys.every(key => Number.isFinite(value[key]));
}

function commandKeys(command, allowed) {
    for (const key of Object.keys(command))
        if (!allowed.includes(key))
            commandError('COMMAND_PROPERTY', `Propriedade de comando não reconhecida: ${key}.`);
}

/**
 * Normalize untrusted command input without reading project state. Authorization
 * and resource stamps deliberately remain outside the pure domain module.
 */
export function prepareCommand(input) {
    if (!plainObject(input) || typeof input.name !== 'string')
        commandError('COMMAND_FORMAT', 'O comando precisa ser um objeto com nome.');
    if (input.name === 'cells.move') {
        commandKeys(input, ['name', 'viewId', 'ids', 'delta', 'autoGroup', 'clusterTitle']);
        if (typeof input.viewId !== 'string' || !input.viewId)
            commandError('VIEW_REQUIRED', 'O movimento precisa informar a leitura.');
        if (!uniqueStrings(input.ids))
            commandError('COMMAND_IDS', 'O movimento precisa de IDs únicos e válidos.');
        if (!finitePair(input.delta, ['q', 'r']) || !Number.isInteger(input.delta.q) || !Number.isInteger(input.delta.r))
            commandError('COMMAND_DELTA', 'O deslocamento axial precisa usar inteiros.');
        const command = {
            name: input.name,
            viewId: input.viewId,
            ids: [...input.ids],
            delta: { q: input.delta.q, r: input.delta.r },
            autoGroup: Boolean(input.autoGroup),
        };
        if (input.clusterTitle !== undefined) {
            if (!plainObject(input.clusterTitle)
                || typeof input.clusterTitle.id !== 'string'
                || !finitePair(input.clusterTitle.delta, ['x', 'y']))
                commandError('COMMAND_CLUSTER_TITLE', 'O ajuste do título do grupo é inválido.');
            command.clusterTitle = {
                id: input.clusterTitle.id,
                delta: { x: input.clusterTitle.delta.x, y: input.clusterTitle.delta.y },
            };
        }
        return Object.freeze(command);
    }
    if (input.name === 'cells.moveAxes') {
        commandKeys(input, ['name', 'viewId', 'ids', 'delta']);
        if (typeof input.viewId !== 'string' || !input.viewId)
            commandError('VIEW_REQUIRED', 'O movimento nos eixos precisa informar a leitura.');
        if (!uniqueStrings(input.ids))
            commandError('COMMAND_IDS', 'O movimento precisa de IDs únicos e válidos.');
        if (!finitePair(input.delta, ['x', 'y']))
            commandError('COMMAND_DELTA', 'O deslocamento nos eixos precisa ser finito.');
        return Object.freeze({
            name: input.name,
            viewId: input.viewId,
            ids: [...input.ids],
            delta: { x: input.delta.x, y: input.delta.y },
        });
    }
    commandError('COMMAND_UNKNOWN', `Comando não reconhecido: ${input.name}.`);
}

function resource(kind, ...parts) {
    return [kind, ...parts].join(':');
}

function changedEffects(before, after, command) {
    const effects = [];
    const readSet = new Set();
    const writeSet = new Set();
    const beforeView = before.views.find(view => view.id === command.viewId);
    const afterView = after.views.find(view => view.id === command.viewId);
    const noteIds = new Set([...before.notes, ...after.notes].map(note => note.id));

    readSet.add(resource('view', command.viewId, 'definition'));
    for (const id of command.ids) {
        readSet.add(resource('note', id, 'existence'));
        readSet.add(resource('view', command.viewId, 'position', id));
    }

    for (const id of noteIds) {
        const previous = beforeView?.positions?.[id];
        const next = afterView?.positions?.[id];
        if (stableStringify(previous) !== stableStringify(next)) {
            effects.push({ kind: 'position.set', viewId: command.viewId, entityId: id, position: clone(next) });
            writeSet.add(resource('view', command.viewId, 'position', id));
        }
        if (before.memberships[id] !== after.memberships[id]) {
            effects.push({ kind: 'membership.set', entityId: id, clusterId: after.memberships[id] || null });
            writeSet.add(resource('note', id, 'membership'));
        }
        const previousFields = before.notes.find(note => note.id === id)?.fields;
        const nextFields = after.notes.find(note => note.id === id)?.fields;
        if (stableStringify(previousFields) !== stableStringify(nextFields)) {
            effects.push({ kind: 'note.fields.set', entityId: id, fields: clone(nextFields) });
            writeSet.add(resource('note', id, 'content'));
        }
    }

    const registryChanges = [
        ['cluster', before.clusters, after.clusters],
        ['relation', before.relations, after.relations],
    ];
    for (const [kind, previousItems, nextItems] of registryChanges) {
        const previous = new Map(previousItems.map(item => [item.id, item]));
        const next = new Map(nextItems.map(item => [item.id, item]));
        for (const id of new Set([...previous.keys(), ...next.keys()])) {
            if (stableStringify(previous.get(id)) === stableStringify(next.get(id)))
                continue;
            effects.push(next.has(id)
                ? { kind: `${kind}.upsert`, entity: clone(next.get(id)) }
                : { kind: `${kind}.remove`, entityId: id });
            writeSet.add(resource(kind, id, 'existence'));
        }
    }

    if (command.clusterTitle) {
        const beforeTitle = beforeView?.clusterStyles?.[command.clusterTitle.id]?.title;
        const afterTitle = afterView?.clusterStyles?.[command.clusterTitle.id]?.title;
        if (stableStringify(beforeTitle) !== stableStringify(afterTitle)) {
            effects.push({ kind: 'cluster.title-position.set', viewId: command.viewId, entityId: command.clusterTitle.id, position: clone(afterTitle) });
            writeSet.add(resource('view', command.viewId, 'cluster-title', command.clusterTitle.id));
        }
    }

    return { effects, readSet: [...readSet].sort(), writeSet: [...writeSet].sort() };
}

function inverseFor(before, command) {
    const view = before.views.find(item => item.id === command.viewId);
    return {
        name: 'positions.restore',
        viewId: command.viewId,
        positions: Object.fromEntries(command.ids.map(id => [id, clone(view.positions[id])])),
        fields: command.name === 'cells.moveAxes'
            ? Object.fromEntries(command.ids.map(id => [id, clone(getNote(before, id)?.fields || {})]))
            : undefined,
        memberships: command.autoGroup
            ? Object.fromEntries(before.notes.map(note => [note.id, before.memberships[note.id] || null]))
            : undefined,
        clusters: command.autoGroup ? clone(before.clusters) : undefined,
        relations: command.autoGroup ? clone(before.relations) : undefined,
        clusterTitle: command.clusterTitle
            ? clone(view.clusterStyles?.[command.clusterTitle.id]?.title || null)
            : undefined,
    };
}

export function commandLabel(command) {
    if (command.name === 'cells.moveAxes')
        return command.ids.length > 1 ? `Moveu ${command.ids.length} unidades nos eixos` : 'Moveu uma unidade nos eixos';
    return command.ids.length > 1 ? `Moveu ${command.ids.length} unidades` : 'Moveu uma unidade';
}

/** Apply one semantic command to an isolated clone and describe its effects. */
export function applyCommand(project, input, context = {}) {
    const command = prepareCommand(input);
    const before = assertProject(clone(project));
    const nextProject = clone(before);
    const view = nextProject.views.find(item => item.id === command.viewId);
    if (!view)
        commandError('VIEW_MISSING', 'Leitura inexistente.');

    if (command.name === 'cells.move') {
        moveCells(nextProject, command.ids, command.delta, { viewId: command.viewId, autoGroup: command.autoGroup });
        if (command.clusterTitle) {
            const style = view.clusterStyles[command.clusterTitle.id];
            if (style?.title) {
                style.title.x += command.clusterTitle.delta.x;
                style.title.y += command.clusterTitle.delta.y;
            }
        }
    }
    else if (command.name === 'cells.moveAxes') {
        for (const id of command.ids) {
            const note = getNote(nextProject, id);
            if (!note)
                commandError('NOTE_MISSING', 'Unidade inexistente.');
            const current = axisPosition(nextProject, note, view);
            moveOnAxes(nextProject, id, current.x + command.delta.x, current.y + command.delta.y, view);
        }
    }

    assertProject(nextProject);
    const changes = changedEffects(before, nextProject, command);
    return {
        command,
        nextProject,
        effects: changes.effects,
        readSet: changes.readSet,
        writeSet: changes.writeSet,
        inverseCandidate: inverseFor(before, command),
        diagnostics: [],
        label: commandLabel(command),
        context: {
            viewId: command.viewId,
            timestamp: typeof context.timestamp === 'string' ? context.timestamp : null,
        },
    };
}
