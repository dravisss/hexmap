import YAML from '../vendor/yaml.cjs';
import { FORMAT, VERSION, LIMITS, emptyProject, newView, assertProject, freePosition, validateProject, externalImages } from './core.js';
import { clone, hash, slug, safePath, utf8, text, bytesToBase64, base64ToBytes, HexmapError, stableStringify } from './util.js';
import { canonicalProjectFiles, readCanonicalProjectFiles, exportCanonicalJSON, importCanonicalJSON } from './compat.js';
export function yamlDocument(raw) { const doc = YAML.parseDocument(raw, { version: '1.2', uniqueKeys: true, strict: true }); if (doc.errors.length)
    throw new HexmapError('YAML', `YAML inválido: ${doc.errors[0].message}`); const value = doc.toJS({ maxAliasCount: 30 }); if (value !== null && (!value || typeof value !== 'object' || Array.isArray(value)))
    throw new HexmapError('YAML_MAPPING', 'O frontmatter precisa ser um conjunto de propriedades.'); return { doc, value: value || {} }; }
export function splitMarkdown(raw) { if (raw.charCodeAt(0) === 0xFEFF)
    raw = raw.slice(1); const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)(?:\r?\n|$)/); return match ? { front: match[1], body: raw.slice(match[0].length) } : { front: '', body: raw }; }
const firstTitle = (body, path) => body.match(/^#\s+(.+?)\s*#*\s*$/m)?.[1] || path.split('/').pop().replace(/\.md$/i, '');
const RESERVED = new Set(['id', 'title', 'summary', 'tags']);
export function parseNote(raw, path, idHint = null) { if (!safePath(path))
    throw new HexmapError('PATH', `Caminho inseguro: ${path}.`); if (utf8(raw).length > LIMITS.noteBytes)
    throw new HexmapError('NOTE_LIMIT', `${path}: nota maior que 2 MiB.`); const { front, body } = splitMarkdown(raw); const { value } = yamlDocument(front); const fields = {}; for (const [key, v] of Object.entries(value))
    if (!RESERVED.has(key))
        fields[key] = v; const tags = Array.isArray(value.tags) ? value.tags.map(String) : value.tags ? String(value.tags).split(/[, ]+/).filter(Boolean) : []; return { id: value.id ? String(value.id) : (idHint || `n-${hash(path.normalize('NFC'))}`), path, title: value.title !== undefined ? String(value.title) : firstTitle(body, path), summary: value.summary !== undefined ? String(value.summary) : '', body, tags, fields, source: raw, hadId: Boolean(value.id) }; }
export function serializeNote(note) {
    const original = splitMarkdown(note.source || '');
    const { doc, value } = yamlDocument(original.front);
    const set = (key, v) => { if (stableStringify(value[key]) !== stableStringify(v))
        doc.set(key, v); };
    set('id', note.id);
    if (Object.hasOwn(value, 'title') || note.title !== firstTitle(note.body, note.path))
        set('title', note.title);
    if (note.summary || Object.hasOwn(value, 'summary'))
        set('summary', note.summary);
    if (note.tags.length || Object.hasOwn(value, 'tags'))
        set('tags', note.tags);
    for (const [key, v] of Object.entries(note.fields))
        set(key, v);
    for (const key of Object.keys(value))
        if (!RESERVED.has(key) && !Object.hasOwn(note.fields, key))
            doc.delete(key);
    return `---\n${String(doc).trimEnd()}\n---\n${note.body}`;
}
export function serializeCluster(c) { const note = { ...c, path: `.hexmap/clusters/${slug(c.id)}.md`, summary: c.description || c.summary || '', fields: c.fields || {}, source: c.source || '', tags: c.tags || [] }; return serializeNote(note); }
export function projectFiles(project) {
    return canonicalProjectFiles(assertProject(project));
    /* Legacy V2 workspace serializer retained below for migration reference. */
    const files = new Map();
    const v = clone(project);
    const config = { format: FORMAT, version: VERSION, ...v.meta, fields: v.fieldDefs, visualRules: v.visualRules };
    files.set('hexmap.yaml', utf8(YAML.stringify(config)));
    const manifest = { format: FORMAT, version: VERSION, notes: v.notes.map(n => ({ id: n.id, path: n.path })), clusters: v.clusters.map(c => ({ id: c.id, path: `.hexmap/clusters/${slug(c.id)}.md`, color: c.color })), memberships: v.memberships, relations: v.relations, annotations: v.annotations, activeView: v.activeView, views: v.views.map(view => ({ id: view.id, path: `.hexmap/views/${slug(view.id)}.json` })), detachedPaths: v.detachedPaths };
    for (const [key, val] of Object.entries(v))
        if (key.startsWith('x-'))
            manifest[key] = val;
    files.set('.hexmap/map.json', utf8(JSON.stringify(manifest, null, 2)));
    for (const n of v.notes)
        files.set(n.path, utf8(serializeNote(n)));
    for (const c of v.clusters)
        files.set(`.hexmap/clusters/${slug(c.id)}.md`, utf8(serializeCluster(c)));
    for (const view of v.views)
        files.set(`.hexmap/views/${slug(view.id)}.json`, utf8(JSON.stringify(view, null, 2)));
    for (const [path, a] of Object.entries(v.assets))
        files.set(path, base64ToBytes(a.data));
    validateFileSet(files);
    return files;
}
export function validateFileSet(files) { if (!(files instanceof Map))
    throw new HexmapError('FILES', 'O pacote não é um conjunto de arquivos.'); if (files.size > LIMITS.files)
    throw new HexmapError('FILES_LIMIT', 'Pacote com arquivos demais.'); let total = 0; const seen = new Set(); for (const [path, data] of files) {
    if (!safePath(path))
        throw new HexmapError('PATH', `Caminho inseguro: ${path}.`);
    const key = path.normalize('NFC').toLowerCase();
    if (seen.has(key))
        throw new HexmapError('PATH_DUPLICATE', `Caminho duplicado: ${path}.`);
    seen.add(key);
    if (!(data instanceof Uint8Array))
        throw new HexmapError('BYTES', `Conteúdo inválido: ${path}.`);
    total += data.length;
    if (total > LIMITS.bundleBytes)
        throw new HexmapError('BUNDLE_LIMIT', 'O pacote descompactado excede 64 MiB.');
} return files; }
export function detectMime(data) { if (data[0] === 137 && data[1] === 80 && data[2] === 78 && data[3] === 71)
    return 'image/png'; if (data[0] === 255 && data[1] === 216 && data[2] === 255)
    return 'image/jpeg'; if (String.fromCharCode(...data.slice(0, 6)).startsWith('GIF8'))
    return 'image/gif'; if (String.fromCharCode(...data.slice(0, 4)) === 'RIFF' && String.fromCharCode(...data.slice(8, 12)) === 'WEBP')
    return 'image/webp'; return null; }
export function parseJSONSafe(raw, label = 'JSON') { try {
    return JSON.parse(raw);
}
catch {
    throw new HexmapError('JSON', `${label}: não foi possível ler o JSON. O original não foi alterado.`);
} }
export function readProjectFiles(files, { title = 'Biblioteca local' } = {}) {
    if (files.has('hexmap.yaml') || files.has('.hexmap/map.json'))
        return readCanonicalProjectFiles(files);
    /* A folder without a canonical manifest falls through to the V2 corpus reader. */
    validateFileSet(files);
    if (files.has('.hexmap/transaction.json')) {
        const journal = parseJSONSafe(text(files.get('.hexmap/transaction.json')));
        if (journal.status !== 'complete' && journal.status !== 'rolled-back')
            throw new HexmapError('INTERRUPTED_TRANSACTION', 'Há uma gravação interrompida nesta pasta. Recupere a transação antes de abrir o mapa.', [{ code: 'INTERRUPTED_TRANSACTION', severity: 'error', path: '.hexmap/transaction.json', message: 'A pasta contém um diário de gravação pendente.' }]);
    }
    const config = files.has('hexmap.yaml') ? yamlDocument(text(files.get('hexmap.yaml'))).value : null;
    if (config && (config.format !== FORMAT || config.version !== VERSION))
        throw new HexmapError('VERSION', `Configuração incompatível (${config.version}). Nenhum arquivo foi modificado.`);
    const manifest = files.has('.hexmap/map.json') ? parseJSONSafe(text(files.get('.hexmap/map.json')), 'Manifest') : null;
    if (manifest && (manifest.format !== FORMAT || manifest.version !== VERSION))
        throw new HexmapError('VERSION', 'Versão de manifest incompatível. Migração deve ser explícita.');
    if (manifest) {
        for (const key of ['notes', 'clusters', 'relations', 'annotations', 'views', 'detachedPaths'])
            if (!Array.isArray(manifest[key]))
                throw new HexmapError('MANIFEST_SHAPE', `Manifest: ${key} precisa ser uma lista.`);
        for (const key of ['notes', 'clusters', 'views'])
            for (const ref of manifest[key])
                if (!ref || typeof ref !== 'object' || typeof ref.id !== 'string' || typeof ref.path !== 'string')
                    throw new HexmapError('MANIFEST_REFERENCE', `Manifest: referência inválida em ${key}.`);
        const allowed = ['format', 'version', 'notes', 'clusters', 'memberships', 'relations', 'annotations', 'activeView', 'views', 'detachedPaths'];
        for (const k of Object.keys(manifest))
            if (!allowed.includes(k) && !k.startsWith('x-'))
                throw new HexmapError('EXTENSION', `Campo de manifest não reconhecido: ${k}.`);
    }
    const p = emptyProject(config?.title || title);
    if (config)
        for (const key of ['id', 'title', 'description', 'author', 'license', 'origin', 'date'])
            if (config[key] !== undefined)
                p.meta[key] = config[key];
    p.fieldDefs = config?.fields || [];
    p.visualRules = config?.visualRules || [];
    p.detachedPaths = manifest?.detachedPaths || [];
    const refs = new Map();
    for (const n of manifest?.notes || []) {
        if (!safePath(n.path) || refs.has(n.path))
            throw new HexmapError('NOTE_PATH', 'Caminho de nota inválido ou repetido no manifest.');
        refs.set(n.path, n.id);
        if (!files.has(n.path)) { /* A renamed note can still resolve by its stable frontmatter ID below. */ }
    }
    const notePaths = [...files.keys()].filter(path => path.toLowerCase().endsWith('.md') && !path.startsWith('.hexmap/') && !path.startsWith('assets/') && !p.detachedPaths.includes(path)).sort();
    p.notes = notePaths.map(path => parseNote(text(files.get(path)), path, refs.get(path)));
    // Stable manifest ordering survives both a bundle round-trip and a filename rename.
    if (manifest) {
        const order = new Map((manifest.notes || []).map((n, i) => [n.id, i]));
        p.notes.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
    }
    const notesById = new Set(p.notes.map(n => n.id));
    if (manifest)
        for (const n of manifest.notes || [])
            if (!notesById.has(n.id))
                throw new HexmapError('MISSING_NOTE', `A nota ${n.path} não foi encontrada. Restaure-a ou importe o corpus sem o manifest; nenhuma relação foi descartada.`);
    p.assets = {};
    for (const [path, data] of files)
        if (path.startsWith('assets/')) {
            const mime = detectMime(data);
            if (!mime)
                throw new HexmapError('MEDIA_TYPE', `Mídia não aceita: ${path}. Use PNG, JPEG, WebP ou GIF.`);
            if (data.length > LIMITS.imageBytes)
                throw new HexmapError('IMAGE_LIMIT', `${path}: imagem maior que 8 MiB.`);
            p.assets[path] = { mime, data: bytesToBase64(data) };
        }
    if (manifest) {
        p.clusters = (manifest.clusters || []).map(ref => { if (!safePath(ref.path) || !ref.path.startsWith('.hexmap/clusters/') || !files.has(ref.path))
            throw new HexmapError('CLUSTER_SOURCE', `Fonte de grupo ausente ou inválida: ${ref.path}.`); const n = parseNote(text(files.get(ref.path)), ref.path, ref.id); if (n.id !== ref.id)
            throw new HexmapError('CLUSTER_ID', 'Identidade de grupo divergente.'); const { path, hadId, ...rest } = n; return { ...rest, description: n.summary, color: ref.color }; });
        p.memberships = manifest.memberships || {};
        p.relations = manifest.relations || [];
        p.annotations = manifest.annotations || [];
        p.views = (manifest.views || []).map(ref => { if (!safePath(ref.path) || !ref.path.startsWith('.hexmap/views/') || !files.has(ref.path))
            throw new HexmapError('VIEW_SOURCE', 'Leitura ausente ou com caminho inválido.'); const view = parseJSONSafe(text(files.get(ref.path)), 'Leitura'); if (view.id !== ref.id)
            throw new HexmapError('VIEW_ID', 'Identidade da leitura divergente.'); return view; });
        p.activeView = manifest.activeView;
        for (const [k, val] of Object.entries(manifest))
            if (k.startsWith('x-'))
                p[k] = val;
    }
    else {
        p.views = [newView()];
        p.activeView = p.views[0].id;
    }
    for (const v of p.views) {
        for (let i = 0; i < p.notes.length; i++) {
            const n = p.notes[i];
            if (!v.positions[n.id]) {
                const pos = freePosition({ ...p, notes: p.notes.filter(a => v.positions[a.id]) }, v, { q: i % 7 - Math.floor(i / 7) / 2 | 0, r: Math.floor(i / 7) });
                v.positions[n.id] = { ...pos, x: ((i % 7) + 1) / 8, y: 1 - (Math.floor(i / 7) + 1) / (Math.ceil(p.notes.length / 7) + 1) };
            }
        }
    }
    return assertProject(p);
}
// Portable ZIP: standard ZIP STORE output. Input accepts STORE/DEFLATE and validates every entry BEFORE extraction.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++)
    n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(bytes) { let c = 0xffffffff; for (const b of bytes)
    c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zipFiles(files) { validateFileSet(files); let offset = 0; const local = [], central = []; for (const [path, data] of files) {
    const name = utf8(path), crc = crc32(data);
    const head = new Uint8Array(30 + name.length), dv = new DataView(head.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x800, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true);
    head.set(name, 30);
    local.push(head, data);
    const dir = new Uint8Array(46 + name.length), dd = new DataView(dir.buffer);
    dd.setUint32(0, 0x02014b50, true);
    dd.setUint16(4, 0x0314, true);
    dd.setUint16(6, 20, true);
    dd.setUint16(8, 0x800, true);
    dd.setUint32(16, crc, true);
    dd.setUint32(20, data.length, true);
    dd.setUint32(24, data.length, true);
    dd.setUint16(28, name.length, true);
    dd.setUint32(38, 0o100644 << 16, true);
    dd.setUint32(42, offset, true);
    dir.set(name, 46);
    central.push(dir);
    offset += head.length + data.length;
} const dirSize = central.reduce((n, b) => n + b.length, 0); const end = new Uint8Array(22), ed = new DataView(end.buffer); ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, files.size, true); ed.setUint16(10, files.size, true); ed.setUint32(12, dirSize, true); ed.setUint32(16, offset, true); const result = new Uint8Array(offset + dirSize + 22); let i = 0; for (const b of [...local, ...central, end]) {
    result.set(b, i);
    i += b.length;
} return result; }
export async function unzipFiles(bytes) {
    if (bytes.length > LIMITS.bundleBytes)
        throw new HexmapError('BUNDLE_LIMIT', 'O arquivo excede 64 MiB.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
        if (u32(i) === 0x06054b50) {
            eocd = i;
            break;
        }
    if (eocd < 0)
        throw new HexmapError('ZIP', 'ZIP incompleto ou malformado.');
    if (u16(eocd + 4) || u16(eocd + 6) || u16(eocd + 8) !== u16(eocd + 10))
        throw new HexmapError('ZIP_VOLUME', 'ZIP multipartes não é aceito.');
    const count = u16(eocd + 10), directorySize = u32(eocd + 12);
    let pos = u32(eocd + 16), total = 0;
    const entries = [], seen = new Set();
    if (count > LIMITS.files || pos + directorySize > eocd)
        throw new HexmapError('ZIP_LIMIT', 'Diretório ZIP inválido.');
    for (let i = 0; i < count; i++) {
        if (pos + 46 > eocd || u32(pos) !== 0x02014b50)
            throw new HexmapError('ZIP_DIRECTORY', 'Diretório ZIP corrompido.');
        const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16), compressed = u32(pos + 20), size = u32(pos + 24), nameLength = u16(pos + 28), extra = u16(pos + 30), comment = u16(pos + 32), attrs = u32(pos + 38), local = u32(pos + 42);
        if (pos + 46 + nameLength + extra + comment > eocd)
            throw new HexmapError('ZIP_ENTRY', 'Entrada ZIP truncada.');
        let path = text(bytes.slice(pos + 46, pos + 46 + nameLength));
        const isDir = path.endsWith('/');
        if (isDir)
            path = path.slice(0, -1);
        if (!safePath(path))
            throw new HexmapError('PATH', `Caminho inseguro no ZIP: ${path}.`);
        const key = path.normalize('NFC').toLowerCase();
        if (seen.has(key))
            throw new HexmapError('PATH_DUPLICATE', `Entrada repetida no ZIP: ${path}.`);
        seen.add(key);
        if ((attrs >>> 16 & 0o170000) === 0o120000)
            throw new HexmapError('SYMLINK', 'Links simbólicos não são aceitos em bundles.');
        if (flags & 1)
            throw new HexmapError('ZIP_ENCRYPTED', 'ZIP criptografado não é aceito.');
        if (![0, 8].includes(method))
            throw new HexmapError('ZIP_METHOD', 'Este método de compressão ZIP não é aceito.');
        if (size === 0xffffffff || compressed === 0xffffffff || local === 0xffffffff)
            throw new HexmapError('ZIP64', 'ZIP64 não é aceito.');
        total += size;
        if (total > LIMITS.bundleBytes)
            throw new HexmapError('ZIP_BOMB', 'O conteúdo descompactado excede 64 MiB.');
        if (local + 30 > pos || u32(local) !== 0x04034b50)
            throw new HexmapError('ZIP_LOCAL', 'Cabeçalho local inválido.');
        const localName = u16(local + 26), localExtra = u16(local + 28);
        const localPath = text(bytes.slice(local + 30, local + 30 + localName));
        if (localPath !== path + (isDir ? '/' : ''))
            throw new HexmapError('ZIP_NAME', 'Nomes local e central do ZIP divergem.');
        const start = local + 30 + localName + localExtra;
        if (start + compressed > u32(eocd + 16))
            throw new HexmapError('ZIP_BOUNDS', 'Entrada ultrapassa os dados do ZIP.');
        if (!isDir)
            entries.push({ path, method, crc, size, start, compressed });
        pos += 46 + nameLength + extra + comment;
    }
    const files = new Map();
    for (const e of entries) {
        let data = bytes.slice(e.start, e.start + e.compressed);
        if (e.method === 8) {
            if (typeof DecompressionStream === 'undefined')
                throw new HexmapError('DEFLATE', 'Este navegador não descompacta DEFLATE. Use um bundle exportado pelo HexMap (STORE).');
            const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            const chunks = [];
            let size = 0;
            while (true) {
                const { value, done } = await reader.read();
                if (done)
                    break;
                size += value.length;
                if (size > e.size || size > LIMITS.bundleBytes) {
                    await reader.cancel();
                    throw new HexmapError('ZIP_BOMB', 'Expansão maior que a declarada no ZIP.');
                }
                chunks.push(value);
            }
            data = new Uint8Array(size);
            let at = 0;
            for (const part of chunks) {
                data.set(part, at);
                at += part.length;
            }
        }
        if (data.length !== e.size || crc32(data) !== e.crc)
            throw new HexmapError('ZIP_CRC', `Integridade inválida: ${e.path}.`);
        files.set(e.path, data);
    }
    return validateFileSet(files);
}
export const exportBundle = p => zipFiles(projectFiles(p));
export const importBundle = async (bytes) => readProjectFiles(await unzipFiles(bytes));
export const exportJSON = p => exportCanonicalJSON(assertProject(p));
export const importJSON = raw => importCanonicalJSON(raw);
/** Explicit adapter. Never invoke implicitly when opening an unknown JSON file. */
export function migrateLegacyV0(old) {
    if (!old || old.version !== 0 || !Array.isArray(old.hexagons))
        throw new HexmapError('LEGACY_FORMAT', 'O adaptador v0 aceita somente {version:0, hexagons:[], clusters:[], relations:[]}. Outros formatos precisam de um adaptador específico.');
    const p = emptyProject(old.title || 'Mapa importado');
    const v = p.views[0];
    p.notes = old.hexagons.map(h => ({ id: String(h.id), path: `notas/${slug(String(h.id))}.md`, title: String(h.title || 'Sem título'), summary: String(h.summary || ''), body: String(h.markdown || h.body || ''), tags: h.tags || [], fields: h.fields || {}, source: '', hadId: true }));
    for (const h of old.hexagons) {
        v.positions[h.id] = { q: h.q, r: h.r, x: h.x ?? .5, y: h.y ?? .5 };
        if (h.clusterId)
            p.memberships[h.id] = h.clusterId;
        if (h.color)
            v.cellStyles[h.id] = { color: h.color, mode: 'text' };
    }
    p.clusters = (old.clusters || []).map(c => ({ id: String(c.id), title: String(c.title || 'Grupo'), summary: '', description: c.description || '', body: c.markdown || '', tags: c.tags || [], fields: c.fields || {}, color: c.color || '#AAB9C9', source: '' }));
    p.relations = (old.relations || []).map((r, i) => ({ id: String(r.id || `r-import-${i}`), from: typeof r.from === 'string' ? { type: 'hex', id: r.from } : r.from, to: typeof r.to === 'string' ? { type: 'hex', id: r.to } : r.to, label: r.label || '', style: r.style || 'curve', routing: r.routing || { mode: 'auto', bend: .25, advance: .35 } }));
    p['x-migration'] = { from: 0, to: 1, steps: ['v0-to-v1'], backupRequired: true };
    return assertProject(p);
}
