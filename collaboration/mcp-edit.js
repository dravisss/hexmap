import {
    assertProject,
    cellPosition,
    createAnnotation,
    createCluster,
    createNote,
    createRelation,
    deleteEntity,
    detachNote,
    dissolveCluster,
    duplicateView,
    getCluster,
    getEntity,
    getNote,
    LIMITS,
    PALETTE,
} from '../apps/studio/src/core.js';
import { adjacent, clone, uid } from '../apps/studio/src/util.js';

function editError(code, message, details = null) {
    return Object.assign(new Error(message), { code, ...(details ? { details } : {}) });
}

function required(value, code, message) {
    if (!value)
        throw editError(code, message);
    return value;
}

function note(project, id) {
    return required(getNote(project, id), 'NOTE_MISSING', `A unidade ${id} não existe.`);
}

function territory(project, id) {
    return required(getCluster(project, id), 'CLUSTER_MISSING', `O território ${id} não existe.`);
}

function relation(project, id) {
    return required(getEntity(project, 'relation', id), 'RELATION_MISSING', `A relação ${id} não existe.`);
}

function annotation(project, id) {
    return required(getEntity(project, 'annotation', id), 'ANNOTATION_MISSING', `A anotação ${id} não existe.`);
}

function view(project, id = project.activeView) {
    return required(project.views.find(item => item.id === id), 'VIEW_MISSING', `A leitura ${id} não existe.`);
}

function patch(object, input, keys) {
    for (const key of keys)
        if (input[key] !== undefined)
            object[key] = clone(input[key]);
}

function ensureUnits(project, ids) {
    for (const id of ids)
        note(project, id);
}

export function editMap(projectInput, operations) {
    const project = clone(projectInput);
    const results = [];
    for (const operation of operations) {
        if (operation.type === 'update_metadata') {
            patch(project.meta, operation, ['title', 'description', 'author', 'license', 'origin', 'date']);
            results.push({ type: operation.type, id: project.meta.id });
        }
        else if (operation.type === 'add_unit') {
            const targetView = view(project, operation.viewId);
            const created = createNote(project, {
                title: operation.title,
                summary: operation.summary || '',
                body: operation.body || '',
                tags: operation.tags || [],
                fields: operation.fields || {},
                q: operation.position?.q ?? 0,
                r: operation.position?.r ?? 0,
                x: operation.position?.x ?? .5,
                y: operation.position?.y ?? .5,
            });
            if (operation.position)
                targetView.positions[created.id] = { ...targetView.positions[created.id], ...operation.position };
            if (operation.territoryId)
                project.memberships[created.id] = territory(project, operation.territoryId).id;
            results.push({ type: operation.type, id: created.id, path: created.path });
        }
        else if (operation.type === 'update_unit') {
            const target = note(project, operation.unitId);
            patch(target, operation, ['title', 'summary', 'body', 'tags']);
            if (operation.fields !== undefined)
                target.fields = operation.replaceFields ? clone(operation.fields) : { ...target.fields, ...clone(operation.fields) };
            results.push({ type: operation.type, id: target.id });
        }
        else if (operation.type === 'remove_unit') {
            note(project, operation.unitId);
            deleteEntity(project, 'hex', operation.unitId);
            results.push({ type: operation.type, id: operation.unitId });
        }
        else if (operation.type === 'add_annotation') {
            const created = createAnnotation(project, {
                title: operation.title,
                body: operation.body || '',
                x: operation.x ?? 0,
                y: operation.y ?? 0,
                width: operation.width ?? 260,
                size: operation.size ?? 19,
                align: operation.align || 'left',
                variant: operation.variant || 'note',
            });
            results.push({ type: operation.type, id: created.id });
        }
        else if (operation.type === 'update_annotation') {
            const target = annotation(project, operation.annotationId);
            patch(target, operation, ['title', 'body', 'x', 'y', 'width', 'size', 'align', 'variant']);
            results.push({ type: operation.type, id: target.id });
        }
        else if (operation.type === 'remove_annotation') {
            annotation(project, operation.annotationId);
            deleteEntity(project, 'annotation', operation.annotationId);
            results.push({ type: operation.type, id: operation.annotationId });
        }
        else {
            throw editError('EDIT_OPERATION_UNKNOWN', `Operação de conteúdo desconhecida: ${operation.type}.`);
        }
    }
    return { project: assertProject(project), results };
}

export function organizeTerritory(projectInput, input) {
    const project = clone(projectInput);
    let result;
    if (input.action === 'create') {
        ensureUnits(project, input.unitIds || []);
        const created = createCluster(project, input.unitIds, input.title, input.color || PALETTE[project.clusters.length % PALETTE.length]);
        patch(created, input, ['summary', 'description', 'body', 'tags', 'fields']);
        result = { action: input.action, territoryId: created.id, unitIds: [...input.unitIds] };
    }
    else if (input.action === 'assign') {
        const target = territory(project, input.territoryId);
        ensureUnits(project, input.unitIds || []);
        for (const id of input.unitIds)
            project.memberships[id] = target.id;
        result = { action: input.action, territoryId: target.id, unitIds: [...input.unitIds] };
    }
    else if (input.action === 'detach') {
        ensureUnits(project, input.unitIds || []);
        for (const id of input.unitIds)
            detachNote(project, id);
        result = { action: input.action, unitIds: [...input.unitIds] };
    }
    else if (input.action === 'dissolve') {
        territory(project, input.territoryId);
        dissolveCluster(project, input.territoryId);
        result = { action: input.action, territoryId: input.territoryId };
    }
    else if (input.action === 'update') {
        const target = territory(project, input.territoryId);
        patch(target, input, ['title', 'summary', 'description', 'body', 'tags', 'fields', 'color']);
        result = { action: input.action, territoryId: target.id };
    }
    else {
        throw editError('TERRITORY_ACTION_UNKNOWN', `Ação de território desconhecida: ${input.action}.`);
    }
    return { project: assertProject(project), result };
}

export function connectItems(projectInput, input) {
    const project = clone(projectInput);
    let result;
    if (input.action === 'create') {
        const created = createRelation(project, input.from, input.to, input.style || 'curve', input.label || '');
        if (input.routing)
            created.routing = { ...created.routing, ...clone(input.routing) };
        result = { action: input.action, relationId: created.id };
    }
    else if (input.action === 'update') {
        const target = relation(project, input.relationId);
        patch(target, input, ['label', 'style', 'from', 'to']);
        if (input.routing)
            target.routing = { ...target.routing, ...clone(input.routing) };
        if (target.style === 'edge') {
            if (target.from.type !== 'hex' || target.to.type !== 'hex' || !adjacent(cellPosition(project, target.from.id), cellPosition(project, target.to.id)))
                throw editError('NOT_ADJACENT', 'Uma relação de borda exige duas unidades vizinhas na leitura ativa.');
        }
        result = { action: input.action, relationId: target.id };
    }
    else if (input.action === 'remove') {
        relation(project, input.relationId);
        deleteEntity(project, 'relation', input.relationId);
        result = { action: input.action, relationId: input.relationId };
    }
    else {
        throw editError('RELATION_ACTION_UNKNOWN', `Ação de relação desconhecida: ${input.action}.`);
    }
    return { project: assertProject(project), result };
}

export function designMap(projectInput, input) {
    const project = clone(projectInput);
    let result;
    if (input.action === 'create_view') {
        if (input.fromViewId)
            project.activeView = view(project, input.fromViewId).id;
        const created = duplicateView(project, input.title);
        if (input.grammar)
            created.grammar = input.grammar;
        result = { action: input.action, viewId: created.id };
    }
    else if (input.action === 'update_view') {
        const target = view(project, input.viewId);
        patch(target, input, ['title', 'grammar']);
        if (input.preferences)
            target.preferences = { ...target.preferences, ...clone(input.preferences) };
        if (input.axes) {
            for (const axis of ['x', 'y'])
                if (input.axes[axis])
                    target.axes[axis] = { ...target.axes[axis], ...clone(input.axes[axis]) };
        }
        if (input.active)
            project.activeView = target.id;
        result = { action: input.action, viewId: target.id };
    }
    else if (input.action === 'remove_view') {
        const target = view(project, input.viewId);
        if (project.views.length < 2)
            throw editError('LAST_VIEW', 'O projeto precisa manter pelo menos uma leitura.');
        project.views = project.views.filter(item => item.id !== target.id);
        if (project.activeView === target.id)
            project.activeView = project.views[0].id;
        result = { action: input.action, viewId: target.id };
    }
    else if (input.action === 'style') {
        const target = view(project, input.viewId);
        for (const item of input.unitStyles || []) {
            note(project, item.unitId);
            const next = { ...(target.cellStyles[item.unitId] || {}) };
            patch(next, item, ['mode', 'image', 'icon', 'alt']);
            if (item.color === null) delete next.color;
            else if (item.color !== undefined) next.color = item.color;
            target.cellStyles[item.unitId] = next;
        }
        for (const item of input.territoryTitles || []) {
            territory(project, item.territoryId);
            target.clusterStyles[item.territoryId] ||= {};
            if (item.automatic) delete target.clusterStyles[item.territoryId].title;
            else target.clusterStyles[item.territoryId].title = { x: item.x, y: item.y };
        }
        for (const item of input.relationStyles || []) {
            relation(project, item.relationId);
            const next = { ...(target.relationStyles[item.relationId] || {}) };
            if (item.hidden !== undefined) next.hidden = item.hidden;
            if (item.routing) next.routing = { ...(next.routing || {}), ...clone(item.routing) };
            target.relationStyles[item.relationId] = next;
        }
        for (const item of input.annotationPositions || []) {
            annotation(project, item.annotationId);
            target.annotationPositions[item.annotationId] = { x: item.x, y: item.y };
        }
        result = { action: input.action, viewId: target.id };
    }
    else if (input.action === 'define_fields') {
        const definitions = clone(input.definitions || []);
        if (input.replace)
            project.fieldDefs = definitions;
        else {
            for (const definition of definitions) {
                const index = project.fieldDefs.findIndex(item => item.key === definition.key);
                if (index === -1) project.fieldDefs.push(definition);
                else project.fieldDefs[index] = definition;
            }
        }
        result = { action: input.action, keys: definitions.map(item => item.key) };
    }
    else if (input.action === 'set_visual_rules') {
        const rules = (input.rules || []).map(rule => ({ ...clone(rule), id: rule.id || uid('rule'), enabled: rule.enabled ?? true, label: rule.label || `${rule.field}: ${String(rule.value)}` }));
        project.visualRules = input.replace ? rules : [...project.visualRules, ...rules];
        result = { action: input.action, ruleIds: rules.map(item => item.id) };
    }
    else {
        throw editError('DESIGN_ACTION_UNKNOWN', `Ação de design desconhecida: ${input.action}.`);
    }
    if (project.views.length > LIMITS.views)
        throw editError('VIEW_LIMIT', `O projeto aceita no máximo ${LIMITS.views} leituras.`);
    return { project: assertProject(project), result };
}

const GUIDES = {
    overview: {
        model: ['Conteúdo, pertencimento, posição, relação e aparência são camadas independentes.', 'Uma sala pode ser editada simultaneamente por pessoas e agentes; leia a revisão antes de escrever.'],
        workflow: ['create_map para um atlas novo', 'read_room antes de editar', 'edit_map para conteúdo', 'move_units e organize_territory para composição', 'connect_items para relações', 'design_map para leituras e aparência', 'room_activity para confirmar autoria e revisão'],
    },
    composition: {
        principles: ['Use títulos curtos nas unidades e desenvolva a explicação em summary/body.', 'Territórios expressam pertencimento semântico; proximidade física não agrupa por si só.', 'Mantenha cada território espacialmente legível e evite células sobrepostas.', 'Relações são direcionais e devem usar rótulos verbais concisos.', 'Crie outra leitura quando precisar de outra organização espacial, não duplique conteúdo.'],
    },
    views: {
        grammars: { territories: 'membranas e grupos semânticos', mosaic: 'composição livre sem membranas', axes: 'posição normalizada ou campos numéricos em dois eixos' },
        note: 'Conteúdo, territórios e relações são compartilhados; posições, aparência e preferências pertencem a cada leitura.',
    },
    styling: {
        principles: ['Use cor como pista, não como único significado.', 'Prefira a paleta dos territórios e destaques unitários pontuais.', 'Ícones e imagens devem apoiar o texto; preserve texto alternativo.', 'O modo 3D lê a mesma estrutura e pode usar um campo numérico como altura.'],
    },
};

export function mapGuide(topic = 'overview') {
    return { topic, ...(GUIDES[topic] || GUIDES.overview), availableTopics: Object.keys(GUIDES) };
}
