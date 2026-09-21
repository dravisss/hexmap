import { clone, uid, hash, slug, fold, finite, clamp, safePath, safeHttp, safeColor, adjacent, dirs, stableStringify, HexmapError } from './util.js';
import { axialPoint, pointInPolygon, territoryLoops } from './territory.js';
export const FORMAT = 'hexmap-studio';
export const VERSION = 1;
export const LIMITS = Object.freeze({ notes: 5000, clusters: 1000, relations: 20000, annotations: 2000, views: 40, noteBytes: 2 * 1024 * 1024, imageBytes: 8 * 1024 * 1024, bundleBytes: 64 * 1024 * 1024, files: 12000, history: 80 });
export const PALETTE = ['#DF7E6B', '#E08C55', '#D4AA4F', '#9EAD62', '#6FA67E', '#58A29A', '#5C9FB8', '#7A96C8', '#9E8ACC', '#C58AB1', '#D58B99', '#A59A8C'];
export const FIELD_TYPES = { text: 'Texto curto', longtext: 'Texto longo', markdown: 'Markdown', number: 'Número', date: 'Data', boolean: 'Sim / não', select: 'Seleção', multiselect: 'Seleção múltipla', url: 'URL', color: 'Cor', image: 'Imagem / URL' };
export const GRAMMARS = { territories: 'Territórios', mosaic: 'Mosaico', axes: 'Eixos X/Y' };
export const newView = (title = 'Leitura principal', grammar = 'territories') => ({ id: uid('v'), title, grammar, positions: {}, cellStyles: {}, clusterStyles: {}, relationStyles: {}, annotationPositions: {}, viewport: { x: 0, y: 0, zoom: 1 }, preferences: { hulls: true, grid: true, relations: true, labels: true, autoGroup: true, heightField: '', semanticZoom: true }, axes: { x: { label: 'Autonomia', min: 0, max: 100, low: 'Menor', high: 'Maior', field: '' }, y: { label: 'Capacidade de coordenação', min: 0, max: 100, low: 'Menor', high: 'Maior', field: '' } } });
export function emptyProject(title = 'Mapa sem título', grammar = 'territories') { const view = newView('Primeira leitura', grammar); return { format: FORMAT, version: VERSION, meta: { id: uid('p'), title, description: '', author: '', license: '', origin: '', date: new Date().toISOString().slice(0, 10) }, notes: [], clusters: [], memberships: {}, relations: [], annotations: [], fieldDefs: [], visualRules: [], views: [view], activeView: view.id, assets: {}, detachedPaths: [] }; }
export const activeView = p => p.views.find(v => v.id === p.activeView) || p.views[0];
export const getNote = (p, id) => p.notes.find(n => n.id === id);
export const getCluster = (p, id) => p.clusters.find(n => n.id === id);
export const getEntity = (p, type, id) => (type === 'hex' ? p.notes : type === 'cluster' ? p.clusters : type === 'relation' ? p.relations : p.annotations).find(n => n.id === id);
export const members = (p, id) => p.notes.filter(n => p.memberships[n.id] === id);
export const relationName = (p, ep) => getEntity(p, ep.type, ep.id)?.title || 'Sem título';
export const cellPosition = (p, id, view = activeView(p)) => view.positions[id] || { q: 0, r: 0, x: .5, y: .5 };
export function axisPosition(p, n, v = activeView(p)) { const pos = cellPosition(p, n.id, v); const get = (k) => { const a = v.axes[k]; const num = n.fields?.[a.field]; return a.field && finite(num) ? clamp((num - a.min) / (a.max - a.min), 0, 1) : clamp(pos[k] ?? .5, 0, 1); }; return { x: get('x'), y: get('y') }; }
export function visualFor(p, n, v = activeView(p)) { let color = getCluster(p, p.memberships[n.id])?.color || '#C9C4B8'; let ruleLabel = ''; for (const rule of p.visualRules) {
    if (!rule.enabled)
        continue;
    const a = n.fields?.[rule.field];
    const yes = rule.operator === 'gte' ? Number(a) >= Number(rule.value) : rule.operator === 'gt' ? Number(a) > Number(rule.value) : rule.operator === 'lt' ? Number(a) < Number(rule.value) : rule.operator === 'contains' ? String(a).includes(String(rule.value)) : String(a) === String(rule.value);
    if (yes && safeColor(rule.color)) {
        color = rule.color;
        ruleLabel = rule.label;
    }
} const own = v.cellStyles[n.id] || {}; return { mode: 'text', image: '', icon: '', ...own, color: own.color || color, ruleLabel }; }
export function allCells(p, v = activeView(p)) { return p.notes.map(n => ({ ...n, ...cellPosition(p, n.id, v), ...axisPosition(p, n, v), clusterId: p.memberships[n.id] || null, appearance: visualFor(p, n, v) })); }
export function effectiveRelationStyle(p, r, v = activeView(p)) { return r.style === 'edge' && r.from.type === 'hex' && r.to.type === 'hex' && v.grammar !== 'axes' && adjacent(cellPosition(p, r.from.id, v), cellPosition(p, r.to.id, v)) ? 'edge' : 'curve'; }
/** Diagnostics are stable, structured, and are shared by UI, storage and CLI. */
export function validateProject(p) {
    const d = [];
    const add = (code, message, path = '', severity = 'error') => d.push({ code, message, path, severity });
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
        add('PROJECT_TYPE', 'O projeto precisa ser um objeto.');
        return d;
    }
    if (p.format !== FORMAT)
        add('FORMAT', 'Este arquivo não é um projeto HexMap Studio.');
    if (p.version !== VERSION) {
        add('VERSION', `Versão ${p.version} incompatível. Esta edição lê a versão ${VERSION}; nenhuma migração foi aplicada.`);
        return d;
    }
    const allowed = new Set(['format', 'version', 'meta', 'notes', 'clusters', 'memberships', 'relations', 'annotations', 'fieldDefs', 'visualRules', 'views', 'activeView', 'assets', 'detachedPaths']);
    for (const k of Object.keys(p))
        if (!allowed.has(k) && !k.startsWith('x-'))
            add('EXTENSION', `Propriedade JSON não reconhecida: ${k}. Extensões devem usar x-.`, k);
    function dangerous(o, path = '', depth = 0) { if (depth > 64) {
        add('DEPTH', 'Estrutura excessivamente aninhada.', path);
        return;
    } if (o && typeof o === 'object')
        for (const k of Object.keys(o)) {
            if (['__proto__', 'prototype', 'constructor'].includes(k))
                add('UNSAFE_KEY', 'Chave de objeto insegura.', path + '.' + k);
            else
                dangerous(o[k], path + '.' + k, depth + 1);
        } }
    dangerous(p);
    if (!p.meta || typeof p.meta.title !== 'string')
        add('METADATA', 'Título e metadados de projeto são obrigatórios.', 'meta');
    for (const [key, max] of Object.entries({ notes: LIMITS.notes, clusters: LIMITS.clusters, relations: LIMITS.relations, annotations: LIMITS.annotations, views: LIMITS.views, fieldDefs: 100, visualRules: 100 }))
        if (!Array.isArray(p[key]))
            add('ARRAY', `${key}: lista ausente.`, key);
        else if (p[key].length > max)
            add('LIMIT', `${key}: limite de ${max} itens excedido.`, key);
    if (d.some(x => x.code === 'ARRAY'))
        return d;
    const object = o => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
    for (const key of ['notes', 'clusters', 'relations', 'annotations', 'views', 'fieldDefs', 'visualRules'])
        for (let i = 0; i < p[key].length; i++)
            if (!object(p[key][i]))
                add('ENTITY_TYPE', `${key}[${i}]: o item precisa ser um objeto.`, `${key}.${i}`);
    for (const key of ['memberships', 'assets'])
        if (!object(p[key]))
            add('OBJECT_TYPE', `${key}: objeto ausente ou inválido.`, key);
    if (!Array.isArray(p.detachedPaths))
        add('ARRAY', 'A lista de notas retiradas é inválida.', 'detachedPaths');
    if (d.some(x => ['ENTITY_TYPE', 'OBJECT_TYPE', 'ARRAY'].includes(x.code)))
        return d;
    for (const v of p.views) {
        for (const key of ['positions', 'cellStyles', 'clusterStyles', 'relationStyles', 'annotationPositions', 'preferences', 'axes']) {
            if (!object(v[key]))
                add('VIEW_REGISTRY', `Leitura ${v.id}: ${key} inválido.`);
            else if (['cellStyles', 'clusterStyles', 'relationStyles', 'annotationPositions'].includes(key))
                for (const [id, value] of Object.entries(v[key]))
                    if (!object(value))
                        add('STYLE_TYPE', `Apresentação de ${id} inválida.`);
        }
    }
    for (const [path, asset] of Object.entries(p.assets))
        if (!object(asset))
            add('ASSET', 'Registro de mídia inválido.', path);
    if (d.some(x => ['VIEW_REGISTRY', 'STYLE_TYPE', 'ASSET'].includes(x.code)))
        return d;
    if (!p.views.length)
        add('VIEW_REQUIRED', 'O projeto precisa ter pelo menos uma leitura.');
    const ids = new Set();
    const checkId = (o, path) => { if (typeof o?.id !== 'string' || !o.id || o.id.length > 160) {
        add('ID', 'ID ausente ou inválido.', path);
        return;
    } if (ids.has(o.id))
        add('DUPLICATE_ID', `ID duplicado: ${o.id}.`, path); ids.add(o.id); };
    const knownKeys = (o, keys, path) => { for (const k of Object.keys(o || {}))
        if (!keys.includes(k) && !k.startsWith('x-'))
            add('EXTENSION', `Extensão não identificada: ${k}. Use o prefixo x-.`, path + '.' + k); };
    const checkRouting = (route, label) => { if (!object(route)) {
        add('ROUTING', 'Traçado precisa ser um objeto.', label);
        return;
    } knownKeys(route, ['mode', 'bend', 'advance', 'handle'], label); if (route.mode !== undefined && !['auto', 'assisted', 'manual'].includes(route.mode))
        add('ROUTING', 'Modo de traçado inválido.', label); if (route.bend !== undefined && (!finite(route.bend) || Math.abs(route.bend) > 5))
        add('ROUTING_NUMBER', 'Curvatura deve ser finita e limitada.', label); if (route.advance !== undefined && (!finite(route.advance) || route.advance <= 0 || route.advance >= 1))
        add('ROUTING_NUMBER', 'Avanço deve ficar entre zero e um.', label); if (route.handle != null && (!object(route.handle) || ![route.handle.x, route.handle.y].every(finite)))
        add('ROUTING_HANDLE', 'Ponto de controle inválido.', label); };
    for (const r of p.relations)
        if (r.routing)
            checkRouting(r.routing, 'relations.' + r.id + '.routing');
    for (const v of p.views) {
        for (const [id, pos] of Object.entries(v.positions)) {
            if (!object(pos)) {
                add('POSITION', 'Posição inválida.', id);
                continue;
            }
            knownKeys(pos, ['q', 'r', 'x', 'y'], 'positions.' + id);
        }
        for (const [id, style] of Object.entries(v.cellStyles)) {
            knownKeys(style, ['color', 'mode', 'image', 'icon', 'alt'], 'cellStyles.' + id);
            for (const key of ['color', 'mode', 'image', 'icon', 'alt'])
                if (style[key] !== undefined && typeof style[key] !== 'string')
                    add('STYLE_TEXT', 'Aparência textual inválida.', id + '.' + key);
        }
        for (const [id, style] of Object.entries(v.clusterStyles)) {
            knownKeys(style, ['title'], 'clusterStyles.' + id);
            if (style.title != null && (!object(style.title) || ![style.title.x, style.title.y].every(finite)))
                add('TITLE_POSITION', 'Posição de título inválida.', id);
        }
        for (const [id, style] of Object.entries(v.relationStyles)) {
            knownKeys(style, ['routing', 'hidden'], 'relationStyles.' + id);
            if (style.routing !== undefined)
                checkRouting(style.routing, 'relationStyles.' + id);
            if (style.hidden !== undefined && typeof style.hidden !== 'boolean')
                add('RELATION_VISIBILITY', 'Visibilidade deve ser booleana.', id);
        }
        for (const [id, pos] of Object.entries(v.annotationPositions)) {
            knownKeys(pos, ['x', 'y'], 'annotationPositions.' + id);
            if (![pos.x, pos.y].every(finite))
                add('ANNOTATION_POSITION', 'Posição de anotação inválida.', id);
        }
        for (const key of ['hulls', 'grid', 'relations', 'labels', 'autoGroup', 'semanticZoom'])
            if (v.preferences[key] !== undefined && typeof v.preferences[key] !== 'boolean')
                add('PREFERENCE', 'Preferência deve ser booleana.', key);
    }
    if (d.some(x => ['STYLE_TEXT', 'ROUTING_NUMBER', 'ROUTING_HANDLE', 'TITLE_POSITION', 'ANNOTATION_POSITION'].includes(x.code)))
        return d;
    const nids = new Set(p.notes.map(n => n.id)), cids = new Set(p.clusters.map(c => c.id)), rids = new Set(p.relations.map(r => r.id));
    const paths = new Set();
    for (const n of p.notes) {
        checkId(n, 'notes');
        knownKeys(n, ['id', 'path', 'title', 'summary', 'body', 'tags', 'fields', 'source', 'hadId'], 'notes.' + n.id);
        if (!safePath(n.path) || !n.path.endsWith('.md') || n.path.startsWith('.hexmap/') || n.path === 'hexmap.yaml')
            add('NOTE_PATH', `Caminho de nota inseguro: ${n.path}.`, 'notes.' + n.id);
        const fp = String(n.path).normalize('NFC').toLowerCase();
        if (paths.has(fp))
            add('DUPLICATE_PATH', `Caminho repetido (incluindo maiúsculas/minúsculas): ${n.path}.`);
        paths.add(fp);
        if (typeof n.title !== 'string' || typeof n.body !== 'string' || typeof n.summary !== 'string')
            add('CONTENT', 'Título, resumo e Markdown precisam ser textos.', 'notes.' + n.id);
        if ((n.body?.length || 0) > LIMITS.noteBytes)
            add('NOTE_LIMIT', 'A nota excede 2 MiB.', 'notes.' + n.id);
        if (!Array.isArray(n.tags) || !n.tags.every(t => typeof t === 'string'))
            add('TAGS', 'Tags devem ser textos.', 'notes.' + n.id);
        if (!n.fields || typeof n.fields !== 'object' || Array.isArray(n.fields))
            add('FIELDS', 'Campos devem ser um objeto.', 'notes.' + n.id);
    }
    for (const c of p.clusters) {
        checkId(c, 'clusters');
        knownKeys(c, ['id', 'title', 'summary', 'description', 'body', 'tags', 'fields', 'color', 'source'], 'clusters.' + c.id);
        if (typeof c.title !== 'string' || typeof c.body !== 'string')
            add('CLUSTER', 'Conteúdo de grupo inválido.', 'clusters.' + c.id);
        if (!Array.isArray(c.tags) || !c.tags.every(t => typeof t === 'string') || !object(c.fields))
            add('CLUSTER_FIELDS', 'Tags e campos de grupo inválidos.');
        if (!safeColor(c.color))
            add('COLOR', 'Cor de grupo inválida.', 'clusters.' + c.id);
    }
    if (!p.memberships || typeof p.memberships !== 'object')
        add('MEMBERSHIPS', 'Pertencimentos ausentes.');
    else
        for (const [n, c] of Object.entries(p.memberships)) {
            if (!nids.has(n))
                add('MEMBER_MISSING', `Unidade ${n} não existe.`);
            if (c && !cids.has(c))
                add('CLUSTER_MISSING', `Grupo ${c} não existe.`);
        }
    for (const r of p.relations) {
        checkId(r, 'relations');
        knownKeys(r, ['id', 'from', 'to', 'label', 'style', 'routing'], 'relations.' + r.id);
        for (const end of ['from', 'to']) {
            const ep = r[end];
            if (!ep || !['hex', 'cluster'].includes(ep.type) || !(ep.type === 'hex' ? nids : cids).has(ep.id))
                add('ENDPOINT', `Relação ${r.id}: ${end === 'from' ? 'origem' : 'destino'} inexistente ou inválido.`);
        }
        if (!['curve', 'edge'].includes(r.style))
            add('RELATION_STYLE', 'Estilo de relação inválido.');
        if (r.style === 'edge' && (r.from?.type !== 'hex' || r.to?.type !== 'hex'))
            add('EDGE_ENDPOINT', 'Uma borda compartilhada só conecta duas células.');
        if (r.from?.type === r.to?.type && r.from?.id === r.to?.id)
            add('SELF_RELATION', 'A origem e o destino não podem ser o mesmo item.');
        if (!r.routing || !['auto', 'assisted', 'manual'].includes(r.routing.mode))
            add('ROUTING', 'Roteamento inválido.');
        if (r.routing?.handle && (!finite(r.routing.handle.x) || !finite(r.routing.handle.y)))
            add('ROUTING_HANDLE', 'Ponto de controle inválido.');
    }
    for (const a of p.annotations) {
        checkId(a, 'annotations');
        knownKeys(a, ['id', 'title', 'body', 'x', 'y', 'width', 'size', 'align', 'variant'], 'annotations.' + a.id);
        if (![a.x, a.y, a.width, a.size].every(finite) || a.width < 80 || a.width > 2000 || a.size < 12 || a.size > 100)
            add('ANNOTATION', 'Posição, largura ou tamanho da anotação inválidos.');
        if (!['left', 'center', 'right'].includes(a.align) || !['editorial', 'note', 'title'].includes(a.variant))
            add('ANNOTATION_STYLE', 'Alinhamento ou variação de anotação inválidos.');
        if (typeof a.title !== 'string' || typeof a.body !== 'string')
            add('ANNOTATION_TEXT', 'Anotações precisam de título e Markdown.');
    }
    const fkeys = new Set();
    for (const f of p.fieldDefs) {
        if (!f?.key || fkeys.has(f.key))
            add('FIELD_DUPLICATE', 'Chave de campo ausente ou repetida.');
        fkeys.add(f.key);
        if (!Object.hasOwn(FIELD_TYPES, f.type))
            add('FIELD_TYPE', `Tipo de campo desconhecido: ${f.type}.`);
        if (['id', 'title', 'summary', 'tags', 'body', '__proto__', 'constructor', 'prototype'].includes(f.key))
            add('FIELD_RESERVED', `O campo ${f.key} é reservado.`);
    }
    for (const v of p.views) {
        checkId(v, 'views');
        knownKeys(v, ['id', 'title', 'grammar', 'positions', 'cellStyles', 'clusterStyles', 'relationStyles', 'annotationPositions', 'viewport', 'preferences', 'axes'], 'views.' + v.id);
        if (!Object.hasOwn(GRAMMARS, v.grammar))
            add('GRAMMAR', 'Gramática de leitura não reconhecida.');
        const taken = new Set();
        for (const n of p.notes) {
            const pos = v.positions?.[n.id];
            if (!pos || !Number.isInteger(pos.q) || !Number.isInteger(pos.r) || Math.abs(pos.q) > 100000 || Math.abs(pos.r) > 100000 || !finite(pos.x) || !finite(pos.y) || pos.x < 0 || pos.x > 1 || pos.y < 0 || pos.y > 1) {
                add('POSITION', `Coordenadas inválidas para ${n.title}.`, 'views.' + v.id);
                continue;
            }
            const key = `${pos.q},${pos.r}`;
            if (taken.has(key))
                add('OCCUPIED', `Duas células na posição axial ${key}.`, 'views.' + v.id);
            taken.add(key);
        }
        for (const id of Object.keys(v.positions || {}))
            if (!nids.has(id))
                add('POSITION_ORPHAN', `Posição sem nota: ${id}.`);
        for (const [id, s] of Object.entries(v.cellStyles || {})) {
            if (!nids.has(id))
                add('STYLE_ORPHAN', `Aparência sem nota: ${id}.`);
            if (s.color && !safeColor(s.color))
                add('COLOR', 'Cor de célula inválida.');
            if (s.image && !safeImageReference(s.image, p))
                add('IMAGE', 'Referência de imagem insegura, ausente ou inválida.', 'views.' + v.id + '.cellStyles.' + id);
            if (s.mode && !['text', 'media-text', 'background', 'image'].includes(s.mode))
                add('IMAGE_MODE', 'Modo visual inválido.');
        }
        for (const k of ['x', 'y'])
            if (!v.axes?.[k] || !finite(v.axes[k].min) || !finite(v.axes[k].max) || v.axes[k].min >= v.axes[k].max)
                add('AXIS', 'O domínio de cada eixo precisa ter mínimo menor que máximo.');
        if (!v.viewport || ![v.viewport.x, v.viewport.y, v.viewport.zoom].every(finite) || v.viewport.zoom <= 0)
            add('VIEWPORT', 'Enquadramento inválido.');
    }
    if (!p.views.some(v => v.id === p.activeView))
        add('ACTIVE_VIEW', 'Leitura ativa inexistente.');
    if (!p.assets || typeof p.assets !== 'object')
        add('ASSETS', 'Registry de mídias ausente.');
    else
        for (const [path, a] of Object.entries(p.assets)) {
            if (!safePath(path) || !path.startsWith('assets/'))
                add('ASSET_PATH', 'Mídias devem estar dentro de assets/.');
            if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(a.mime) || typeof a.data !== 'string' || a.data.length > LIMITS.imageBytes * 1.38 || !/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(a.data))
                add('ASSET', 'Mídia inválida ou maior que 8 MiB.', path);
        }
    for (const path of p.detachedPaths || [])
        if (!safePath(path))
            add('DETACHED_PATH', 'Caminho de nota retirada é inseguro.');
    return d;
}
export const assertProject = p => { const errors = validateProject(p).filter(d => d.severity === 'error'); if (errors.length)
    throw new HexmapError('VALIDATION', errors[0].message, errors); return p; };
export function safeImageReference(ref, p) { if (!ref)
    return true; if (safeHttp(ref))
    return true; if (/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+=*$/.test(ref))
    return ref.length < LIMITS.imageBytes * 1.38; return safePath(ref) && ref.startsWith('assets/') && Boolean(p.assets?.[ref]); }
export function imageSource(ref, p) { if (!ref || safeHttp(ref))
    return ''; if (ref.startsWith('data:'))
    return safeImageReference(ref, p) ? ref : ''; const a = p.assets?.[ref]; return a ? `data:${a.mime};base64,${a.data}` : ''; }
export function externalImages(p) { const refs = new Set(); for (const v of p.views)
    for (const s of Object.values(v.cellStyles))
        if (safeHttp(s.image))
            refs.add(s.image); for (const n of [...p.notes, ...p.clusters]) {
    for (const m of n.body.matchAll(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)/g))
        refs.add(m[1]);
    for (const f of p.fieldDefs.filter(f => f.type === 'image'))
        if (safeHttp(n.fields?.[f.key]))
            refs.add(n.fields[f.key]);
} return [...refs]; }
export function freePosition(p, view = activeView(p), preferred = { q: 0, r: 0 }, ignore = []) { const occupied = new Set(p.notes.filter(n => !ignore.includes(n.id)).map(n => { const pos = cellPosition(p, n.id, view); return `${pos.q},${pos.r}`; })); if (!occupied.has(`${preferred.q},${preferred.r}`))
    return preferred; for (let radius = 1; radius < 1000; radius++)
    for (let q = -radius; q <= radius; q++)
        for (let r = -radius; r <= radius; r++)
            if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === radius && !occupied.has(`${preferred.q + q},${preferred.r + r}`))
                return { q: preferred.q + q, r: preferred.r + r }; throw new HexmapError('NO_SPACE', 'Não foi encontrada uma posição livre.'); }
export function createNote(p, { title = 'Nova unidade', summary = '', body = '', q = 0, r = 0, x = .5, y = .5, fields = {}, tags = [], id = uid('n') } = {}) { const path = `notas/${slug(title)}-${id.slice(-8)}.md`; const n = { id, path, title, summary, body, tags, fields, source: '', hadId: true }; p.notes.push(n); for (const v of p.views) {
    const pos = freePosition({ ...p, notes: p.notes.filter(a => a.id !== id) }, v, { q, r });
    v.positions[id] = { ...pos, x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
} return n; }
export function createAnnotation(p, opts = {}) { const a = { id: uid('a'), title: 'Uma ideia em aberto', body: 'Escreva uma hipótese, pergunta ou contexto para este lugar do mapa.', x: 0, y: 0, width: 260, size: 19, align: 'left', variant: 'editorial', ...opts }; p.annotations.push(a); return a; }
export function createCluster(p, ids, title = 'Novo território', color = PALETTE[p.clusters.length % PALETTE.length]) { if (!ids.length)
    throw new HexmapError('EMPTY_GROUP', 'Selecione pelo menos uma unidade.'); const c = { id: uid('c'), title, summary: '', description: '', body: '', tags: [], fields: {}, color, source: '' }; p.clusters.push(c); const old = new Set(ids.map(id => p.memberships[id]).filter(Boolean)); for (const id of ids) {
    if (!getNote(p, id))
        throw new HexmapError('NOTE_MISSING', 'Unidade inexistente.');
    p.memberships[id] = c.id;
} for (const oldId of old)
    if (!members(p, oldId).length)
        remapCluster(p, oldId, c.id); return c; }
export function remapCluster(p, oldId, newId) { if (oldId === newId)
    return; for (const n of p.notes)
    if (p.memberships[n.id] === oldId)
        p.memberships[n.id] = newId || null; for (const r of p.relations)
    for (const k of ['from', 'to'])
        if (r[k].type === 'cluster' && r[k].id === oldId)
            r[k] = { type: 'cluster', id: newId }; p.relations = p.relations.filter(r => r.from.id && r.to.id && !(r.from.type === r.to.type && r.from.id === r.to.id)); const seen = new Set(); p.relations = p.relations.filter(r => { const key = `${r.from.type}:${r.from.id}>${r.to.type}:${r.to.id}|${r.label || ''}|${r.style}`; if (seen.has(key))
    return false; seen.add(key); return true; }); p.clusters = p.clusters.filter(c => c.id !== oldId); for (const v of p.views) {
    delete v.clusterStyles[oldId];
    for (const id of Object.keys(v.relationStyles))
        if (!p.relations.some(r => r.id === id))
            delete v.relationStyles[id];
} }
export function dissolveCluster(p, id) { remapCluster(p, id, null); }
export function detachNote(p, id) { delete p.memberships[id]; }
export function deleteEntity(p, type, id) { if (type === 'cluster')
    return dissolveCluster(p, id); if (type === 'hex') {
    const n = getNote(p, id);
    if (n && !p.detachedPaths.includes(n.path))
        p.detachedPaths.push(n.path);
    p.notes = p.notes.filter(n => n.id !== id);
    delete p.memberships[id];
    for (const v of p.views) {
        delete v.positions[id];
        delete v.cellStyles[id];
    }
}
else if (type === 'relation') {
    p.relations = p.relations.filter(r => r.id !== id);
    for (const v of p.views)
        delete v.relationStyles[id];
    return;
}
else {
    p.annotations = p.annotations.filter(n => n.id !== id);
    for (const v of p.views)
        delete v.annotationPositions[id];
    return;
} const removed = p.relations.filter(r => [r.from, r.to].some(ep => ep.type === type && ep.id === id)).map(r => r.id); p.relations = p.relations.filter(r => !removed.includes(r.id)); for (const v of p.views)
    for (const rid of removed)
        delete v.relationStyles[rid]; }
export function createRelation(p, from, to, style = 'curve', label = '') { if (from.type === to.type && from.id === to.id)
    throw new HexmapError('SAME_ENDPOINT', 'Escolha outro destino para a relação.'); if (!getEntity(p, from.type, from.id) || !getEntity(p, to.type, to.id))
    throw new HexmapError('ENDPOINT', 'Origem ou destino inexistente.'); if (style === 'edge' && (from.type !== 'hex' || to.type !== 'hex' || !adjacent(cellPosition(p, from.id), cellPosition(p, to.id))))
    throw new HexmapError('NOT_ADJACENT', 'Uma relação de borda exige duas células vizinhas.'); const r = { id: uid('r'), from: clone(from), to: clone(to), style, label, routing: { mode: 'auto', bend: .25, advance: .35 } }; p.relations.push(r); return r; }
/** Resolve only the moved units. Never merge stationary territories or rewrite
 * relations just because one unit happens to touch both groups. */
export function membershipTargets(p, ids, view = activeView(p), positions = view.positions) {
    const moving = new Set(ids), groups = new Map(), totals = new Map();
    for (const n of p.notes) {
        const group = p.memberships[n.id]; if (!group) continue;
        totals.set(group, (totals.get(group) || 0) + 1);
        if (!moving.has(n.id)) { if (!groups.has(group)) groups.set(group, []); groups.get(group).push({ id: n.id, ...view.positions[n.id] }); }
    }
    const outlines = new Map([...groups].map(([id, cells]) => [id, territoryLoops(cells)]));
    const targets = {};
    for (const id of ids) {
        const pos = positions[id], previous = p.memberships[id] || null;
        if (!pos) continue;
        // A multiselection containing a whole territory travels as a territory.
        if (ids.length > 1 && previous && !groups.has(previous) && totals.get(previous) > 1) { targets[id] = previous; continue; }
        const point = axialPoint(pos.q, pos.r), candidates = [];
        for (const [group, cells] of groups) {
            const neighbors = cells.filter(c => adjacent(pos, c)).length;
            const contains = outlines.get(group).some(loop => pointInPolygon(point, loop.outline));
            if (!contains && !neighbors) continue;
            const distance = Math.min(...cells.map(c => { const p = axialPoint(c.q, c.r); return Math.hypot(point.x - p.x, point.y - p.y); }));
            candidates.push({ group, score: (contains ? 100 : 0) + neighbors * 10 + (previous === group ? 2 : 0) - distance / 1000 });
        }
        candidates.sort((a, b) => b.score - a.score || a.group.localeCompare(b.group));
        targets[id] = candidates[0]?.group || null;
    }
    return targets;
}
export function moveCells(p, ids, delta, { viewId = p.activeView, autoGroup } = {}) { const v = p.views.find(v => v.id === viewId); const selected = new Set(ids); if (!v)
    throw new HexmapError('VIEW_MISSING', 'Leitura inexistente.'); const next = {}; const taken = new Set(p.notes.filter(n => !selected.has(n.id)).map(n => `${v.positions[n.id].q},${v.positions[n.id].r}`)); for (const id of ids) {
    const pos = v.positions[id];
    if (!pos)
        throw new HexmapError('NOTE_MISSING', 'Unidade inexistente.');
    const q = pos.q + delta.q, r = pos.r + delta.r;
    if (!Number.isInteger(q) || !Number.isInteger(r) || taken.has(`${q},${r}`))
        throw new HexmapError('OCCUPIED', 'Este lugar já está ocupado. Nenhuma célula foi movida.');
    next[id] = { ...pos, q, r };
} const shouldAuto = autoGroup ?? v.preferences.autoGroup;
    const targets = shouldAuto && v.grammar !== 'axes' && (delta.q || delta.r) ? membershipTargets(p, ids, v, { ...v.positions, ...next }) : null;
    Object.assign(v.positions, next);
    if (targets) for (const [id, group] of Object.entries(targets)) {
        if (group) p.memberships[id] = group; else delete p.memberships[id];
    }
}
export function moveOnAxes(p, id, x, y, view = activeView(p)) { const n = getNote(p, id); if (!n)
    throw new HexmapError('NOTE_MISSING', 'Unidade inexistente.'); const pos = view.positions[id]; for (const [key, value] of Object.entries({ x: clamp(x, 0, 1), y: clamp(y, 0, 1) })) {
    pos[key] = value;
    const a = view.axes[key];
    if (a.field)
        n.fields[a.field] = Math.round((a.min + value * (a.max - a.min)) * 1000) / 1000;
} }
export function connectedComponents(p, ids, v = activeView(p)) { const byPos = new Map(ids.map(id => { const a = cellPosition(p, id, v); return [`${a.q},${a.r}`, id]; })); const remaining = new Set(ids), out = []; while (remaining.size) {
    const first = remaining.values().next().value;
    remaining.delete(first);
    const stack = [first], group = [];
    while (stack.length) {
        const id = stack.pop();
        group.push(id);
        const a = cellPosition(p, id, v);
        for (const [dq, dr] of dirs) {
            const near = byPos.get(`${a.q + dq},${a.r + dr}`);
            if (remaining.delete(near))
                stack.push(near);
        }
    }
    out.push(group);
} return out.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0])); }
/** Explicit opt-in only. Split first (largest component keeps identity), then merge touching components. */
export function reconcileClusters(p, v = activeView(p)) {
    for (const c of [...p.clusters]) {
        const comps = connectedComponents(p, members(p, c.id).map(n => n.id), v);
        if (!comps.length)
            continue;
        comps.forEach((ids, i) => { if (ids.length === 1) {
            delete p.memberships[ids[0]];
            return;
        } if (i > 0) {
            const split = createCluster(p, ids, `${c.title} · ${i + 1}`, c.color);
            split.description = 'Componente separado por organização espacial automática.';
        } });
    }
    for (const ids of connectedComponents(p, p.notes.map(n => n.id), v)) {
        if (ids.length < 2)
            continue;
        const counts = new Map();
        for (const id of ids) {
            const c = p.memberships[id];
            if (c)
                counts.set(c, (counts.get(c) || 0) + 1);
        }
        const groups = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        let target = groups[0]?.[0];
        if (!target)
            target = createCluster(p, ids, 'Conjunto conectado').id;
        else
            for (const id of ids)
                p.memberships[id] = target;
        for (const [old] of groups.slice(1))
            remapCluster(p, old, target);
    }
    for (const c of [...p.clusters])
        if (!members(p, c.id).length) {
            const relations = p.relations.some(r => [r.from, r.to].some(ep => ep.type === 'cluster' && ep.id === c.id));
            if (!relations)
                dissolveCluster(p, c.id);
        }
}
export function duplicateView(p, title) { if (p.views.length >= LIMITS.views)
    throw new HexmapError('VIEW_LIMIT', 'Limite de 40 leituras.'); const v = clone(activeView(p)); v.id = uid('v'); v.title = title || `Leitura ${p.views.length + 1}`; p.views.push(v); p.activeView = v.id; return v; }
export function searchProject(p, query) { const words = fold(query).split(/\s+/).filter(Boolean); if (!words.length)
    return []; const result = []; const include = (type, o, context, full) => { const hay = fold(full); if (words.every(w => hay.includes(w))) {
    const title = o.title || o.label || context;
    const rank = words.reduce((s, w) => s + (fold(title).startsWith(w) ? 10 : fold(title).includes(w) ? 5 : 1), 0);
    result.push({ type, id: o.id, title, context, snippet: (o.summary || o.description || o.body || '').replace(/[#*_`>]/g, '').slice(0, 150), rank });
} }; for (const n of p.notes)
    include('hex', n, getCluster(p, p.memberships[n.id])?.title || 'Sem grupo', [n.title, n.summary, n.body, n.tags.join(' '), JSON.stringify(n.fields)].join(' ')); for (const c of p.clusters)
    include('cluster', c, `${members(p, c.id).length} unidades`, [c.title, c.description, c.body, c.tags?.join(' '), JSON.stringify(c.fields)].join(' ')); for (const r of p.relations) {
    const context = `${relationName(p, r.from)} → ${relationName(p, r.to)}`;
    include('relation', r, context, [r.label, context, r.style].join(' '));
} for (const a of p.annotations)
    include('annotation', a, 'Texto livre no mapa', [a.title, a.body].join(' ')); return result.sort((a, b) => b.rank - a.rank || a.title.localeCompare(b.title, 'pt-BR')); }
export function wikilinkDiagnostics(p, { create = false } = {}) { const result = []; for (const n of p.notes)
    for (const match of n.body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
        const key = fold(match[1].replace(/\.md$/, ''));
        const candidates = p.notes.filter(t => [t.title, t.path.replace(/\.md$/, ''), t.path.split('/').pop().replace(/\.md$/, '')].some(x => fold(x) === key));
        if (candidates.length !== 1)
            result.push({ severity: 'warning', code: candidates.length ? 'WIKI_AMBIGUOUS' : 'WIKI_MISSING', message: `${n.title}: “${match[1]}” ${candidates.length ? 'tem mais de um destino' : 'não foi encontrado'}.`, path: n.path });
        else if (create && candidates[0].id !== n.id && !p.relations.some(r => r.from.id === n.id && r.to.id === candidates[0].id))
            createRelation(p, { type: 'hex', id: n.id }, { type: 'hex', id: candidates[0].id }, 'curve', 'referencia');
    } return result; }
/** A mutation is validated on an isolated clone, committed as one history entry, or not committed. */
export class Store {
    constructor(project) { this.project = assertProject(clone(project)); this.past = []; this.future = []; this.listeners = new Set(); this.revision = 0; this.dirty = false; }
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    emit(label) { for (const fn of this.listeners)
        fn({ label, project: this.project }); }
    commit(label, mutate) { const next = clone(this.project); const result = mutate(next); assertProject(next); if (stableStringify(next) === stableStringify(this.project))
        return result; this.past.push({ project: this.project, label }); if (this.past.length > LIMITS.history)
        this.past.shift(); this.project = next; this.future = []; this.revision++; this.dirty = true; this.emit(label); return result; }
    undo() { if (!this.past.length)
        return false; const entry = this.past.pop(); this.future.push({ project: this.project, label: entry.label }); this.project = entry.project; this.revision++; this.dirty = true; this.emit(`Desfeito: ${entry.label}`); return true; }
    redo() { if (!this.future.length)
        return false; const entry = this.future.pop(); this.past.push({ project: this.project, label: entry.label }); this.project = entry.project; this.revision++; this.dirty = true; this.emit(`Refeito: ${entry.label}`); return true; }
    replace(project) { this.project = assertProject(clone(project)); this.past = []; this.future = []; this.revision++; this.dirty = false; this.emit('Projeto aberto'); }
    markSaved() { this.dirty = false; this.emit('Salvo'); }
}
/** Small command surface used by automation, with the exact same transactions as the UI. */
export function applyOperation(p, op) { switch (op.op) {
    case 'add-note': return createNote(p, op.note);
    case 'update-note': {
        const n = getNote(p, op.id);
        if (!n)
            throw new HexmapError('NOTE_MISSING', 'Unidade inexistente.');
        for (const k of ['title', 'summary', 'body', 'tags', 'fields'])
            if (k in op.changes)
                n[k] = clone(op.changes[k]);
        return n;
    }
    case 'move': return moveCells(p, op.ids, op.delta);
    case 'group': return createCluster(p, op.ids, op.title, op.color);
    case 'dissolve': return dissolveCluster(p, op.id);
    case 'connect': return createRelation(p, op.from, op.to, op.style || 'curve', op.label);
    case 'annotate': return createAnnotation(p, op.annotation);
    case 'delete': return deleteEntity(p, op.type, op.id);
    case 'view': return duplicateView(p, op.title);
    default: throw new HexmapError('OPERATION', `Operação não reconhecida: ${op.op}.`);
} }
