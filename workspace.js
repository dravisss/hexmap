import { parseMarkdownDocument, stringifyMarkdownDocument, stringifyYaml } from './frontmatter.js';

export const WORKSPACE_VERSION = '1.0.0';
export const MANIFEST_PATH = '.hexmap/map.json';
export const PROJECT_PATH = 'hexmap.yaml';
const RESERVED = new Set(['id', 'title', 'summary', 'cluster', 'tags', 'visual', 'hexmap']);

/**
 * Only portable, relative Markdown paths may be persisted in a workspace.
 * This guard is intentionally browser-side as well as server-side: a selected
 * directory is still untrusted input, and File System Access must never be
 * allowed to escape its root.
 */
export function validateSourcePath(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('sourcePath vazio');
  const path = value.trim().replaceAll('\\', '/');
  if (path.length > 240 || path.startsWith('/') || /^[A-Za-z]:\//.test(path)) throw new Error(`sourcePath inseguro: ${value}`);
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.startsWith('.'))) throw new Error(`sourcePath inseguro: ${value}`);
  if (!/\.md$/i.test(path) || parts.some((part) => part === '.hexmap' || part === '.git')) throw new Error(`sourcePath deve apontar para uma nota Markdown: ${value}`);
  return path;
}

export function fingerprintText(value) {
  const text = String(value ?? '');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

export class WorkspaceConflictError extends Error {
  constructor(path) {
    super(`Arquivo alterado fora do HexMap: ${path}`);
    this.name = 'WorkspaceConflictError';
    this.code = 'WORKSPACE_CONFLICT';
    this.path = path;
  }
}

export function slugifyFile(value) {
  return String(value || 'nota').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nota';
}

export function parseNote(text, path = '') {
  if (path) path = validateSourcePath(path);
  const document = parseMarkdownDocument(text);
  const metadata = document.frontmatter;
  const fileName = path.split('/').pop()?.replace(/\.md$/i, '') || 'Nota';
  const heading = document.body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const id = String(metadata.id || slugifyFile(path || fileName));
  const fields = Object.fromEntries(Object.entries(metadata).filter(([key]) => !RESERVED.has(key)));
  return {
    id,
    title: String(metadata.title || heading || fileName),
    summary: String(metadata.summary || ''),
    cluster: metadata.cluster ? String(metadata.cluster) : null,
    tags: Array.isArray(metadata.tags) ? metadata.tags.map(String) : metadata.tags ? [String(metadata.tags)] : [],
    visual: metadata.visual && typeof metadata.visual === 'object' ? metadata.visual : null,
    fields,
    bodyMarkdown: document.body.trim(),
    sourcePath: path,
    originalFrontmatter: metadata,
  };
}

export function serializeNote(entity, originalFrontmatter = {}) {
  const metadata = { ...originalFrontmatter, ...entity.fields };
  metadata.id = entity.id;
  metadata.title = entity.title;
  if (entity.summary) metadata.summary = entity.summary; else delete metadata.summary;
  if (entity.clusterId) metadata.cluster = entity.clusterId; else delete metadata.cluster;
  if (entity.tags?.length) metadata.tags = entity.tags; else delete metadata.tags;
  if (entity.visual && (entity.visual.mode !== 'text' || entity.visual.image?.src)) metadata.visual = entity.visual; else delete metadata.visual;
  return stringifyMarkdownDocument(metadata, entity.bodyMarkdown || '');
}

function defaultVisual() {
  return { mode: 'text', image: { src: '', fit: 'cover', position: '50% 50%', overlay: .38 } };
}

export function createWorkspaceMap(notes, manifest = {}, project = {}) {
  const saved = new Map((manifest.hexagons || []).map((item) => [item.id, { ...item, sourcePath: item.sourcePath ? validateSourcePath(item.sourcePath) : undefined }]));
  const clusterIds = [...new Set(notes.map((note) => note.cluster).filter(Boolean))];
  const savedClusters = new Map((manifest.clusters || []).map((cluster) => [cluster.id, cluster]));
  const clusters = clusterIds.map((id, index) => ({
    id,
    title: savedClusters.get(id)?.title || id.replace(/[-_]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
    description: savedClusters.get(id)?.description || '',
    bodyMarkdown: savedClusters.get(id)?.bodyMarkdown || '',
    tags: savedClusters.get(id)?.tags || [],
    fields: savedClusters.get(id)?.fields || {},
    color: savedClusters.get(id)?.color || ['#b56f45','#687b9b','#5c8a79','#99842e','#806d93','#5d8e9b'][index % 6],
    label: savedClusters.get(id)?.label || { mode: 'auto', offsetX: 0, offsetY: 0 },
  }));
  const occupied = new Set();
  const hexagons = notes.map((note, index) => {
    const previous = saved.get(note.id) || {};
    let q = Number.isInteger(previous.q) ? previous.q : (index % 8) - 4;
    let r = Number.isInteger(previous.r) ? previous.r : Math.floor(index / 8) - 2;
    while (occupied.has(`${q},${r}`)) q += 1;
    occupied.add(`${q},${r}`);
    return {
      id: note.id, title: note.title, summary: note.summary, description: note.summary,
      bodyMarkdown: note.bodyMarkdown, tags: note.tags, fields: note.fields,
      visual: { ...defaultVisual(), ...(previous.visual || {}), ...(note.visual || {}) },
      q, r, clusterId: note.cluster || previous.clusterId || null,
      axisPosition: previous.axisPosition || null, sourcePath: note.sourcePath,
    };
  });
  return {
    $schema: './schemas/hexmap.schema.json', schemaVersion: manifest.schemaVersion || '1.0.0',
    workspaceVersion: WORKSPACE_VERSION, id: project.id || manifest.id || 'hexmap-workspace',
    title: project.title || manifest.title || 'Projeto HexMap', description: project.description || manifest.description || '',
    createdAt: manifest.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
    layout: manifest.layout || { type: 'free', viewport: { x: 0, y: 0, zoom: 1 }, axes: { xLabel: 'Eixo X', xMin: 0, xMax: 10, yLabel: 'Eixo Y', yMin: 0, yMax: 100, frame: { x: 250, y: 170, width: 1700, height: 980 } } },
    fieldDefinitions: manifest.fieldDefinitions?.length ? manifest.fieldDefinitions : inferFieldDefinitions(notes), styleRules: manifest.styleRules || { colorByField: null, colorMap: {} },
    hexagons, clusters, relations: (manifest.relations || []).filter((relation) => clusters.some((cluster) => cluster.id === relation.source) && clusters.some((cluster) => cluster.id === relation.target)),
    annotations: manifest.annotations || [], nextEntity: hexagons.length + 1, nextCluster: clusters.length + 1,
    nextRelation: (manifest.relations || []).length + 1, nextAnnotation: (manifest.annotations || []).length + 1, paletteCursor: clusters.length,
  };
}

export function inferFieldDefinitions(notes) {
  const values = new Map();
  for (const note of notes) for (const [key, value] of Object.entries(note.fields || {})) {
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(value);
  }
  return [...values].map(([key, items]) => {
    const sample = items.find((item) => item !== null && item !== undefined);
    const type = typeof sample === 'boolean' ? 'boolean' : typeof sample === 'number' ? 'number' : Array.isArray(sample) ? 'multi-select' : 'text';
    return { key, label: key.replace(/[-_]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()), type };
  });
}

export function createLayoutManifest(map) {
  return {
    workspaceVersion: WORKSPACE_VERSION, schemaVersion: map.schemaVersion, id: map.id, title: map.title,
    description: map.description || '', createdAt: map.createdAt, updatedAt: new Date().toISOString(),
    layout: map.layout, fieldDefinitions: map.fieldDefinitions, styleRules: map.styleRules,
    hexagons: map.hexagons.map(({ id, sourcePath, q, r, clusterId, axisPosition, visual }) => ({ id, sourcePath: sourcePath ? validateSourcePath(sourcePath) : undefined, q, r, clusterId, axisPosition, visual })),
    clusters: map.clusters, relations: map.relations, annotations: map.annotations,
  };
}

export function workspaceDiagnostics(notes, manifest = {}) {
  const issues = [];
  const ids = new Map();
  for (const note of notes) {
    if (ids.has(note.id)) issues.push({ severity: 'error', code: 'duplicate-id', message: `ID duplicado: ${note.id}`, paths: [ids.get(note.id), note.sourcePath] });
    ids.set(note.id, note.sourcePath);
    if (!note.title) issues.push({ severity: 'warning', code: 'missing-title', message: `Nota sem título: ${note.sourcePath}`, paths: [note.sourcePath] });
  }
  for (const item of manifest.hexagons || []) {
    if (item.sourcePath) {
      try { validateSourcePath(item.sourcePath); } catch (error) { issues.push({ severity: 'error', code: 'unsafe-source-path', message: error.message, paths: [String(item.sourcePath)] }); }
    }
    if (!ids.has(item.id)) issues.push({ severity: 'warning', code: 'missing-source', message: `Arquivo ausente para ${item.id}`, paths: [item.sourcePath].filter(Boolean) });
  }
  return issues;
}

async function readTextFile(root, path) {
  const parts = path.split('/').filter(Boolean);
  let directory = root;
  for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
  const handle = await directory.getFileHandle(parts.at(-1));
  return (await handle.getFile()).text();
}

async function tryReadTextFile(root, path) {
  try { return await readTextFile(root, path); } catch { return null; }
}

async function writeTextFile(root, path, text) {
  const parts = path.split('/').filter(Boolean);
  let directory = root;
  for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part, { create: true });
  const handle = await directory.getFileHandle(parts.at(-1), { create: true });
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

async function collectMarkdown(directory, prefix = '') {
  const files = [];
  for await (const [name, handle] of directory.entries()) {
    if (name === '.hexmap' || name.startsWith('.git')) continue;
    const path = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') files.push(...await collectMarkdown(handle, path));
    else if (/\.md$/i.test(name)) files.push({ path, text: await (await handle.getFile()).text() });
  }
  return files;
}

export async function openDirectoryWorkspace(directoryHandle) {
  const rawFiles = await collectMarkdown(directoryHandle);
  let manifest = {};
  try { manifest = JSON.parse(await readTextFile(directoryHandle, MANIFEST_PATH)); } catch {}
  let project = {};
  try { project = parseMarkdownDocument(`---\n${await readTextFile(directoryHandle, PROJECT_PATH)}\n---\n`).frontmatter; } catch {}
  const notes = rawFiles.map((file) => parseNote(file.text, file.path));
  return {
    name: directoryHandle.name,
    directoryHandle,
    notes,
    originals: new Map(notes.map((note) => [note.id, note.originalFrontmatter])),
    fingerprints: new Map(rawFiles.map((file) => [file.path, fingerprintText(file.text)])),
    manifest,
    project,
    diagnostics: workspaceDiagnostics(notes, manifest),
    map: createWorkspaceMap(notes, manifest, project),
  };
}

export async function saveDirectoryWorkspace(workspace, map) {
  const nextFingerprints = new Map(workspace.fingerprints || []);
  const pendingNotes = [];
  for (const entity of map.hexagons) {
    const path = validateSourcePath(entity.sourcePath || `notas/${slugifyFile(entity.title)}.md`);
    entity.sourcePath = path;
    const current = await tryReadTextFile(workspace.directoryHandle, path);
    const expected = workspace.fingerprints?.get(path);
    if (expected && fingerprintText(current) !== expected) throw new WorkspaceConflictError(path);
    const serialized = serializeNote(entity, workspace.originals.get(entity.id) || {});
    pendingNotes.push({ path, serialized });
    nextFingerprints.set(path, fingerprintText(serialized));
  }
  for (const { path, serialized } of pendingNotes) await writeTextFile(workspace.directoryHandle, path, serialized);
  const manifestText = `${JSON.stringify(createLayoutManifest(map), null, 2)}\n`;
  const projectText = `${stringifyYaml({ version: WORKSPACE_VERSION, id: map.id, title: map.title, description: map.description || '', notes: ['**/*.md'], manifest: MANIFEST_PATH })}\n`;
  await writeTextFile(workspace.directoryHandle, MANIFEST_PATH, manifestText);
  await writeTextFile(workspace.directoryHandle, PROJECT_PATH, projectText);
  workspace.fingerprints = nextFingerprints;
  return { savedAt: new Date().toISOString(), files: map.hexagons.length + 1 };
}

export function createPortableBundle(map, originals = new Map()) {
  const files = Object.fromEntries(map.hexagons.map((entity) => {
    const path = validateSourcePath(entity.sourcePath || `notas/${slugifyFile(entity.title)}.md`);
    return [path, serializeNote(entity, originals.get(entity.id) || {})];
  }));
  files[MANIFEST_PATH] = `${JSON.stringify(createLayoutManifest(map), null, 2)}\n`;
  files[PROJECT_PATH] = `${stringifyYaml({ version: WORKSPACE_VERSION, id: map.id, title: map.title, description: map.description || '', notes: ['**/*.md'], manifest: MANIFEST_PATH })}\n`;
  return { format: 'hexmap-workspace', version: WORKSPACE_VERSION, files };
}

export function openPortableBundle(bundle) {
  if (bundle?.format !== 'hexmap-workspace' || !bundle.files) throw new Error('Bundle de workspace inválido');
  for (const path of Object.keys(bundle.files)) {
    if (path !== MANIFEST_PATH && path !== PROJECT_PATH) validateSourcePath(path);
    if (typeof bundle.files[path] !== 'string') throw new Error(`Conteúdo inválido no bundle: ${path}`);
  }
  const notes = Object.entries(bundle.files).filter(([path]) => /\.md$/i.test(path)).map(([path, text]) => parseNote(text, path));
  const manifest = JSON.parse(bundle.files[MANIFEST_PATH] || '{}');
  return { name: manifest.title || 'Workspace portátil', directoryHandle: null, notes, originals: new Map(notes.map((note) => [note.id, note.originalFrontmatter])), manifest, project: {}, diagnostics: workspaceDiagnostics(notes, manifest), map: createWorkspaceMap(notes, manifest, {}) };
}
