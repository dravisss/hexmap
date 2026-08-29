import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayoutManifest, createPortableBundle, createWorkspaceMap, openDirectoryWorkspace, openPortableBundle, parseNote, saveDirectoryWorkspace, serializeNote, validateSourcePath, workspaceDiagnostics } from '../workspace.js';

class MemoryFile {
  constructor(text = '') { this.kind = 'file'; this.text = text; }
  async getFile() { return { text: async () => this.text }; }
  async createWritable() { return { write: async (text) => { this.text = String(text); }, close: async () => {} }; }
}

class MemoryDirectory {
  constructor(name = 'workspace') { this.kind = 'directory'; this.name = name; this.children = new Map(); }
  async *entries() { yield* this.children.entries(); }
  async getDirectoryHandle(name, options = {}) {
    if (!this.children.has(name) && options.create) this.children.set(name, new MemoryDirectory(name));
    const child = this.children.get(name); if (!child || child.kind !== 'directory') throw new Error(`Directory not found: ${name}`); return child;
  }
  async getFileHandle(name, options = {}) {
    if (!this.children.has(name) && options.create) this.children.set(name, new MemoryFile());
    const child = this.children.get(name); if (!child || child.kind !== 'file') throw new Error(`File not found: ${name}`); return child;
  }
}

const notes = [
  parseNote(`---\nid: autonomia\ntitle: Autonomia\ncluster: trabalho\ntags: [poder, decisão]\nstatus: review\npropriedade-desconhecida: preservada\n---\n\n# Autonomia\n\nCorpo **Markdown**.`, 'notas/autonomia.md'),
  parseNote(`---\nid: governanca\ntitle: Governança\ncluster: estrutura\n---\n\n# Governança`, 'notas/governanca.md'),
];

test('workspace projects Markdown notes into a complete map', () => {
  const map = createWorkspaceMap(notes, {}, { id: 'projeto', title: 'Projeto' });
  assert.equal(map.hexagons.length, 2);
  assert.equal(map.clusters.length, 2);
  assert.equal(map.hexagons[0].sourcePath, 'notas/autonomia.md');
  assert.equal(map.hexagons[0].fields.status, 'review');
  assert.ok(map.fieldDefinitions.some((field) => field.key === 'status'));
});

test('workspace manifest contains layout but not Markdown bodies', () => {
  const manifest = createLayoutManifest(createWorkspaceMap(notes));
  assert.ok(manifest.hexagons.every((item) => !Object.hasOwn(item, 'bodyMarkdown')));
  assert.ok(manifest.hexagons.every((item) => item.sourcePath));
});

test('portable bundle round-trips notes, unknown frontmatter and layout', () => {
  const map = createWorkspaceMap(notes, {}, { id: 'projeto', title: 'Projeto' });
  const originals = new Map(notes.map((note) => [note.id, note.originalFrontmatter]));
  const restored = openPortableBundle(createPortableBundle(map, originals));
  assert.equal(restored.map.title, 'Projeto');
  assert.equal(restored.map.hexagons.find((item) => item.id === 'autonomia').fields['propriedade-desconhecida'], 'preservada');
  assert.match(serializeNote(restored.map.hexagons[0], restored.originals.get('autonomia')), /propriedade-desconhecida: preservada/);
});

test('diagnostics reject duplicate ids', () => {
  const duplicated = [...notes, { ...notes[0], sourcePath: 'duplicada.md' }];
  assert.ok(workspaceDiagnostics(duplicated).some((issue) => issue.code === 'duplicate-id'));
});

test('source paths stay relative Markdown files', () => {
  assert.equal(validateSourcePath('notas/ideias.md'), 'notas/ideias.md');
  assert.equal(validateSourcePath('notas\\ideias.md'), 'notas/ideias.md');
  for (const path of ['../fora.md', '/tmp/fora.md', 'C:/fora.md', '.hexmap/map.md', 'notas/../fora.md', 'notas/ideias.txt']) {
    assert.throws(() => validateSourcePath(path));
  }
});

test('portable bundle rejects unsafe file entries before projection', () => {
  assert.throws(() => openPortableBundle({ format: 'hexmap-workspace', version: '1.0.0', files: { '../escape.md': '# nope' } }));
});

test('directory workspace detects an external Markdown edit without overwriting it', async () => {
  const root = new MemoryDirectory('Projeto');
  const notesDirectory = await root.getDirectoryHandle('notas', { create: true });
  notesDirectory.children.set('autonomia.md', new MemoryFile(`---\nid: autonomia\ntitle: Autonomia\n---\n\n# Autonomia`));
  notesDirectory.children.set('governanca.md', new MemoryFile(`---\nid: governanca\ntitle: Governança\n---\n\n# Governança`));
  const loaded = await openDirectoryWorkspace(root);
  notesDirectory.children.get('governanca.md').text += '\n\nEditado fora.';
  loaded.map.hexagons[0].bodyMarkdown = '# Autonomia\n\nMudança no mapa.';
  await assert.rejects(() => saveDirectoryWorkspace(loaded, loaded.map), (error) => error.code === 'WORKSPACE_CONFLICT');
  assert.match(notesDirectory.children.get('autonomia.md').text, /# Autonomia/);
  assert.doesNotMatch(notesDirectory.children.get('autonomia.md').text, /Mudança no mapa/);
  assert.match(notesDirectory.children.get('governanca.md').text, /Editado fora/);
});

test('directory workspace reads and writes Markdown, project YAML and layout manifest', async () => {
  const root = new MemoryDirectory('Projeto');
  const notesDirectory = await root.getDirectoryHandle('notas', { create: true });
  notesDirectory.children.set('autonomia.md', new MemoryFile(`---\nid: autonomia\ntitle: Autonomia\ncluster: trabalho\ncustom: preservado\n---\n\n# Autonomia`));
  const loaded = await openDirectoryWorkspace(root);
  assert.equal(loaded.map.hexagons.length, 1);
  loaded.map.hexagons[0].bodyMarkdown = '# Autonomia\n\nConteúdo editado.';
  await saveDirectoryWorkspace(loaded, loaded.map);
  assert.match(notesDirectory.children.get('autonomia.md').text, /Conteúdo editado/);
  assert.match(notesDirectory.children.get('autonomia.md').text, /custom: preservado/);
  assert.ok((await root.getDirectoryHandle('.hexmap')).children.has('map.json'));
  assert.match((await root.getFileHandle('hexmap.yaml')).text, /title: Projeto HexMap/);
});
