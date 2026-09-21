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
const MUTATION_EFFECTS = new Set([
    'meta.set', 'note.upsert', 'note.remove', 'cluster.upsert', 'cluster.remove',
    'relation.upsert', 'relation.remove', 'annotation.upsert', 'annotation.remove',
    'view.upsert', 'view.remove', 'membership.set', 'field-definitions.set',
    'visual-rules.set', 'active-view.set', 'asset.set', 'asset.remove',
    'detached-paths.set', 'extension.set', 'extension.remove',
]);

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
    if (input.name === 'project.mutate') {
        commandKeys(input, ['name', 'label', 'effects']);
        if (typeof input.label !== 'string' || !input.label.trim() || input.label.length > 180)
            commandError('COMMAND_LABEL', 'A transação precisa de um rótulo curto.');
        if (!Array.isArray(input.effects) || !input.effects.length || input.effects.length > 20000)
            commandError('COMMAND_EFFECTS', 'A transação precisa de efeitos explícitos.');
        const effects = input.effects.map(effect => {
            if (!plainObject(effect) || !MUTATION_EFFECTS.has(effect.kind))
                commandError('COMMAND_EFFECT', 'A transação contém um efeito inválido.');
            const serialized = stableStringify(effect);
            if (serialized.length > 16 * 1024 * 1024)
                commandError('COMMAND_EFFECT_SIZE', 'Um efeito excede o limite do protocolo.');
            return clone(effect);
        });
        return Object.freeze({ name: input.name, label: input.label.trim(), effects });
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
        if (command.autoGroup) readSet.add(resource('note', id, 'membership'));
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

function inverseFor(before, command, after = null) {
    const view = before.views.find(item => item.id === command.viewId);
    return {
        name: 'positions.restore',
        viewId: command.viewId,
        positions: Object.fromEntries(command.ids.map(id => [id, clone(view.positions[id])])),
        fields: command.name === 'cells.moveAxes'
            ? Object.fromEntries(command.ids.map(id => [id, clone(getNote(before, id)?.fields || {})]))
            : undefined,
        memberships: command.autoGroup && after
            ? Object.fromEntries(command.ids.filter(id => (before.memberships[id] || null) !== (after.memberships[id] || null)).map(id => [id, before.memberships[id] || null]))
            : undefined,
        // Spatial transfer no longer merges/removes registries. Undo must not
        // overwrite other participants' unrelated groups or relationships.
        clusters: undefined,
        relations: undefined,
        clusterTitleId: command.clusterTitle?.id,
        clusterTitle: command.clusterTitle
            ? clone(view.clusterStyles?.[command.clusterTitle.id]?.title || null)
            : undefined,
    };
}

/**
 * Copy-on-write execution for the high-frequency, non-structural movement path.
 * The room service calls this only for a project that was already fully
 * validated. Every affected invariant is rechecked here; structural and axes
 * commands continue through the full isolated-clone validator.
 */
export function applySimpleMovement(project, input, context = {}) {
    const command = prepareCommand(input);
    if (command.name !== 'cells.move' || command.autoGroup)
        return applyCommand(project, command, context);
    const view = project.views.find(item => item.id === command.viewId);
    if (!view)
        commandError('VIEW_MISSING', 'Leitura inexistente.');
    const noteIds = new Set(project.notes.map(note => note.id));
    const selected = new Set(command.ids);
    const taken = new Set(project.notes.filter(note => !selected.has(note.id)).map(note => {
        const position = view.positions[note.id];
        return position ? `${position.q},${position.r}` : '';
    }));
    const moved = {};
    for (const id of command.ids) {
        const position = view.positions[id];
        if (!noteIds.has(id) || !position)
            commandError('NOTE_MISSING', 'Unidade inexistente.');
        const q = position.q + command.delta.q;
        const r = position.r + command.delta.r;
        if (!Number.isInteger(q) || !Number.isInteger(r) || taken.has(`${q},${r}`))
            commandError('OCCUPIED', 'Este lugar já está ocupado. Nenhuma célula foi movida.');
        moved[id] = { ...position, q, r };
    }
    let clusterStyles = view.clusterStyles;
    let nextTitle;
    if (command.clusterTitle) {
        const previousTitle = view.clusterStyles?.[command.clusterTitle.id]?.title;
        if (previousTitle) {
            nextTitle = { x: previousTitle.x + command.clusterTitle.delta.x, y: previousTitle.y + command.clusterTitle.delta.y };
            clusterStyles = {
                ...view.clusterStyles,
                [command.clusterTitle.id]: { ...view.clusterStyles[command.clusterTitle.id], title: nextTitle },
            };
        }
    }
    const nextView = { ...view, positions: { ...view.positions, ...moved }, clusterStyles };
    const nextProject = { ...project, views: project.views.map(item => item.id === view.id ? nextView : item) };
    const readSet = [resource('view', view.id, 'definition')];
    const writeSet = [];
    const effects = [];
    for (const id of command.ids) {
        readSet.push(resource('note', id, 'existence'), resource('view', view.id, 'position', id));
        writeSet.push(resource('view', view.id, 'position', id));
        effects.push({ kind: 'position.set', viewId: view.id, entityId: id, position: clone(moved[id]) });
    }
    if (nextTitle) {
        writeSet.push(resource('view', view.id, 'cluster-title', command.clusterTitle.id));
        effects.push({ kind: 'cluster.title-position.set', viewId: view.id, entityId: command.clusterTitle.id, position: clone(nextTitle) });
    }
    return {
        command,
        nextProject,
        effects,
        readSet: [...new Set(readSet)].sort(),
        writeSet: [...new Set(writeSet)].sort(),
        leaseResources: command.ids.map(id => resource('note', id)),
        inverseCandidate: inverseFor(project, command),
        diagnostics: [],
        label: commandLabel(command),
        context: { viewId: command.viewId, timestamp: typeof context.timestamp === 'string' ? context.timestamp : null },
    };
}

export function commandLabel(command) {
    if (command.name === 'history.undo')
        return command.label || 'Desfez uma ação';
    if (command.name === 'project.mutate')
        return command.label;
    if (command.name === 'cells.moveAxes')
        return command.ids.length > 1 ? `Moveu ${command.ids.length} unidades nos eixos` : 'Moveu uma unidade nos eixos';
    return command.ids.length > 1 ? `Moveu ${command.ids.length} unidades` : 'Moveu uma unidade';
}

/** Apply one semantic command to an isolated clone and describe its effects. */
export function applyCommand(project, input, context = {}) {
    const command = prepareCommand(input);
    const before = assertProject(clone(project));
    if (command.name === 'project.mutate') {
        const nextProject = applyMutationEffects(before, command.effects);
        const resources = resourcesForMutation(command.effects);
        return {
            command,
            nextProject,
            effects: clone(command.effects),
            readSet: resources,
            writeSet: resources,
            leaseResources: resources,
            inverseCandidate: { name: 'project.mutate', label: `Desfazer: ${command.label}`, effects: mutationEffects(nextProject, before) },
            diagnostics: [],
            label: command.label,
            context: { viewId: null, timestamp: typeof context.timestamp === 'string' ? context.timestamp : null },
        };
    }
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
        leaseResources: command.ids.map(id => resource('note', id)),
        inverseCandidate: inverseFor(before, command, nextProject),
        diagnostics: [],
        label: commandLabel(command),
        context: {
            viewId: command.viewId,
            timestamp: typeof context.timestamp === 'string' ? context.timestamp : null,
        },
    };
}

function collectionEffects(kind, before, after) {
    const previous = new Map(before.map(item => [item.id, item]));
    const next = new Map(after.map(item => [item.id, item]));
    const effects = [];
    for (const id of new Set([...previous.keys(), ...next.keys()])) {
        if (stableStringify(previous.get(id)) === stableStringify(next.get(id)))
            continue;
        effects.push(next.has(id)
            ? { kind: `${kind}.upsert`, entity: clone(next.get(id)) }
            : { kind: `${kind}.remove`, entityId: id });
    }
    return effects;
}

/** Convert a validated before/after pair into stable entity-addressed effects. */
export function mutationEffects(beforeInput, afterInput) {
    const before = assertProject(clone(beforeInput));
    const after = assertProject(clone(afterInput));
    const effects = [];
    if (stableStringify(before.meta) !== stableStringify(after.meta))
        effects.push({ kind: 'meta.set', value: clone(after.meta) });
    for (const [kind, key] of [['note', 'notes'], ['cluster', 'clusters'], ['relation', 'relations'], ['annotation', 'annotations'], ['view', 'views']])
        effects.push(...collectionEffects(kind, before[key], after[key]));
    for (const id of new Set([...Object.keys(before.memberships), ...Object.keys(after.memberships)]))
        if (before.memberships[id] !== after.memberships[id])
            effects.push({ kind: 'membership.set', entityId: id, clusterId: after.memberships[id] || null });
    if (stableStringify(before.fieldDefs) !== stableStringify(after.fieldDefs))
        effects.push({ kind: 'field-definitions.set', value: clone(after.fieldDefs) });
    if (stableStringify(before.visualRules) !== stableStringify(after.visualRules))
        effects.push({ kind: 'visual-rules.set', value: clone(after.visualRules) });
    if (before.activeView !== after.activeView)
        effects.push({ kind: 'active-view.set', viewId: after.activeView });
    for (const path of new Set([...Object.keys(before.assets), ...Object.keys(after.assets)])) {
        if (stableStringify(before.assets[path]) === stableStringify(after.assets[path]))
            continue;
        effects.push(Object.hasOwn(after.assets, path)
            ? { kind: 'asset.set', path, value: clone(after.assets[path]) }
            : { kind: 'asset.remove', path });
    }
    if (stableStringify(before.detachedPaths) !== stableStringify(after.detachedPaths))
        effects.push({ kind: 'detached-paths.set', value: clone(after.detachedPaths) });
    const beforeExtensions = Object.keys(before).filter(key => key.startsWith('x-'));
    const afterExtensions = Object.keys(after).filter(key => key.startsWith('x-'));
    for (const key of new Set([...beforeExtensions, ...afterExtensions])) {
        if (stableStringify(before[key]) === stableStringify(after[key]))
            continue;
        effects.push(Object.hasOwn(after, key)
            ? { kind: 'extension.set', key, value: clone(after[key]) }
            : { kind: 'extension.remove', key });
    }
    return effects;
}

function resourcesForMutation(effects) {
    const resources = new Set();
    for (const effect of effects) {
        if (effect.kind.startsWith('note.')) resources.add(resource('note', effect.entity?.id || effect.entityId));
        else if (effect.kind.startsWith('cluster.')) resources.add(resource('cluster', effect.entity?.id || effect.entityId));
        else if (effect.kind.startsWith('relation.')) resources.add(resource('relation', effect.entity?.id || effect.entityId));
        else if (effect.kind.startsWith('annotation.')) resources.add(resource('annotation', effect.entity?.id || effect.entityId));
        else if (effect.kind.startsWith('view.')) resources.add(resource('view', effect.entity?.id || effect.entityId));
        else if (effect.kind === 'membership.set') resources.add(resource('note', effect.entityId));
        else if (effect.kind.startsWith('asset.')) resources.add(resource('asset', effect.path));
        else resources.add(resource('project', effect.kind.replace(/\..*$/, '')));
    }
    return [...resources].sort();
}

function upsert(collection, entity) {
    const index = collection.findIndex(item => item.id === entity.id);
    if (index === -1) collection.push(clone(entity));
    else collection[index] = clone(entity);
}

function remove(collection, id) {
    const index = collection.findIndex(item => item.id === id);
    if (index !== -1) collection.splice(index, 1);
}

export function applyMutationEffects(project, effects) {
    const next = clone(project);
    for (const effect of effects) {
        if (effect.kind === 'position.set') {
            const view = next.views.find(item => item.id === effect.viewId);
            if (!view) commandError('VIEW_MISSING', 'A leitura confirmada não existe mais.');
            view.positions[effect.entityId] = clone(effect.position);
        }
        else if (effect.kind === 'note.fields.set') {
            const note = getNote(next, effect.entityId);
            if (!note) commandError('NOTE_MISSING', 'A unidade confirmada não existe mais.');
            note.fields = clone(effect.fields);
        }
        else if (effect.kind === 'cluster.title-position.set') {
            const view = next.views.find(item => item.id === effect.viewId);
            if (!view) commandError('VIEW_MISSING', 'A leitura confirmada não existe mais.');
            view.clusterStyles[effect.entityId] ||= {};
            view.clusterStyles[effect.entityId].title = clone(effect.position);
        }
        else if (effect.kind === 'meta.set') next.meta = clone(effect.value);
        else if (effect.kind === 'note.upsert') upsert(next.notes, effect.entity);
        else if (effect.kind === 'note.remove') remove(next.notes, effect.entityId);
        else if (effect.kind === 'cluster.upsert') upsert(next.clusters, effect.entity);
        else if (effect.kind === 'cluster.remove') remove(next.clusters, effect.entityId);
        else if (effect.kind === 'relation.upsert') upsert(next.relations, effect.entity);
        else if (effect.kind === 'relation.remove') remove(next.relations, effect.entityId);
        else if (effect.kind === 'annotation.upsert') upsert(next.annotations, effect.entity);
        else if (effect.kind === 'annotation.remove') remove(next.annotations, effect.entityId);
        else if (effect.kind === 'view.upsert') upsert(next.views, effect.entity);
        else if (effect.kind === 'view.remove') remove(next.views, effect.entityId);
        else if (effect.kind === 'membership.set') effect.clusterId ? next.memberships[effect.entityId] = effect.clusterId : delete next.memberships[effect.entityId];
        else if (effect.kind === 'field-definitions.set') next.fieldDefs = clone(effect.value);
        else if (effect.kind === 'visual-rules.set') next.visualRules = clone(effect.value);
        else if (effect.kind === 'active-view.set') next.activeView = effect.viewId;
        else if (effect.kind === 'asset.set') next.assets[effect.path] = clone(effect.value);
        else if (effect.kind === 'asset.remove') delete next.assets[effect.path];
        else if (effect.kind === 'detached-paths.set') next.detachedPaths = clone(effect.value);
        else if (effect.kind === 'extension.set') next[effect.key] = clone(effect.value);
        else if (effect.kind === 'extension.remove') delete next[effect.key];
        else commandError('EFFECT_UNKNOWN', `Efeito de transação desconhecido: ${effect.kind}.`);
    }
    return assertProject(next);
}

/**
 * Apply authoritative effects received from the collaboration service. This is
 * intentionally narrower than Store.commit: the server has already validated
 * the command and this function only advances the confirmed replica.
 */
export function applyEffects(project, effects) {
    if ((effects || []).some(effect => MUTATION_EFFECTS.has(effect.kind)))
        return applyMutationEffects(project, effects);
    if ((effects || []).length && effects.every(effect => effect.kind === 'position.set')) {
        const positionsByView = new Map();
        const noteIds = new Set(project.notes.map(note => note.id));
        for (const effect of effects) {
            const view = project.views.find(item => item.id === effect.viewId);
            if (!view)
                commandError('VIEW_MISSING', 'A leitura confirmada não existe mais.');
            if (!noteIds.has(effect.entityId))
                commandError('NOTE_MISSING', 'A unidade confirmada não existe mais.');
            if (!positionsByView.has(view.id))
                positionsByView.set(view.id, { ...view.positions });
            positionsByView.get(view.id)[effect.entityId] = clone(effect.position);
        }
        return {
            ...project,
            views: project.views.map(view => positionsByView.has(view.id)
                ? { ...view, positions: positionsByView.get(view.id) }
                : view),
        };
    }
    const next = clone(project);
    for (const effect of effects || []) {
        if (effect.kind === 'position.set') {
            const view = next.views.find(item => item.id === effect.viewId);
            if (!view)
                commandError('VIEW_MISSING', 'A leitura confirmada não existe mais.');
            view.positions[effect.entityId] = clone(effect.position);
        }
        else if (effect.kind === 'note.fields.set') {
            const note = getNote(next, effect.entityId);
            if (!note)
                commandError('NOTE_MISSING', 'A unidade confirmada não existe mais.');
            note.fields = clone(effect.fields);
        }
        else if (effect.kind === 'membership.set') {
            if (effect.clusterId)
                next.memberships[effect.entityId] = effect.clusterId;
            else
                delete next.memberships[effect.entityId];
        }
        else if (effect.kind === 'cluster.upsert' || effect.kind === 'relation.upsert') {
            const collection = effect.kind.startsWith('cluster') ? next.clusters : next.relations;
            const index = collection.findIndex(item => item.id === effect.entity.id);
            if (index === -1)
                collection.push(clone(effect.entity));
            else
                collection[index] = clone(effect.entity);
        }
        else if (effect.kind === 'cluster.remove' || effect.kind === 'relation.remove') {
            const collection = effect.kind.startsWith('cluster') ? next.clusters : next.relations;
            const index = collection.findIndex(item => item.id === effect.entityId);
            if (index !== -1)
                collection.splice(index, 1);
        }
        else if (effect.kind === 'cluster.title-position.set') {
            const view = next.views.find(item => item.id === effect.viewId);
            if (!view)
                commandError('VIEW_MISSING', 'A leitura confirmada não existe mais.');
            view.clusterStyles[effect.entityId] ||= {};
            view.clusterStyles[effect.entityId].title = clone(effect.position);
        }
        else
            commandError('EFFECT_UNKNOWN', `Efeito confirmado não reconhecido: ${effect.kind}.`);
    }
    return assertProject(next);
}
