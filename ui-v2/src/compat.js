import { createInitialMap } from './compat/data.js';
import { emptyProject, assertProject } from './core.js';
import { createLayoutManifest, createPortableBundle, openPortableBundle, DEFAULT_VIEW_ID } from './compat/workspace.js';
import { utf8, text } from './util.js';

const PUBLIC_VERSION = '0.10.2';
const PUBLIC_SCHEMA_VERSION = '1.0.0';

const clone = value => structuredClone(value);
const fieldTypeToV2 = type => ({ 'multi-select': 'multiselect', textarea: 'longtext' }[type] || type || 'text');
const fieldTypeToCanonical = type => ({ multiselect: 'multi-select', longtext: 'textarea' }[type] || type || 'text');
const modeToV2 = mode => ({ icon: 'media-text', cover: 'background', image: 'image' }[mode] || 'text');
const modeToCanonical = mode => ({ 'media-text': 'icon', background: 'cover', image: 'image' }[mode] || 'text');
const validAdvance = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n < 1 ? n : .35;
};

function normalizedAxis(value, min, max, fallback = .5) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isFinite(min) || !Number.isFinite(max) || max === min) return fallback;
  return Math.max(0, Math.min(1, (n - min) / (max - min)));
}

function canonicalView(map, descriptor = null, index = 0) {
  const layout = clone(descriptor?.layout || map.layout || {});
  const axes = layout.axes || {};
  const mode = descriptor?.mode || layout.mode || (layout.type === 'axes' ? 'axes' : 'territories');
  const positions = {};
  for (const note of map.hexagons || []) {
    const axis = note.axisPosition || {};
    positions[note.id] = {
      q: Number.isInteger(note.q) ? note.q : index,
      r: Number.isInteger(note.r) ? note.r : 0,
      x: Number.isFinite(axis.x) ? axis.x : normalizedAxis(note.fields?.[axes.xField], axes.xMin, axes.xMax),
      y: Number.isFinite(axis.y) ? axis.y : normalizedAxis(note.fields?.[axes.yField], axes.yMin, axes.yMax),
    };
  }
  const cellStyles = {};
  for (const note of map.hexagons || []) {
    const visual = note.visual || {};
    const image = String(visual.image?.src || '');
    const safeImage = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(image) || /^https?:\/\//i.test(image) || image.startsWith('assets/') && map.assets?.[image];
    cellStyles[note.id] = {
      mode: modeToV2(visual.mode),
      ...(visual.color ? { color: visual.color } : {}),
      ...(safeImage ? { image } : {}),
      ...(visual.icon ? { icon: visual.icon } : {}),
      ...(visual.alt ? { alt: visual.alt } : {}),
    };
  }
  return {
    id: descriptor?.id || map.activeViewId || 'default',
    title: descriptor?.title || (index ? `Leitura ${index + 1}` : 'Mapa principal'),
    grammar: ['territories', 'mosaic', 'axes'].includes(mode) ? mode : 'territories',
    positions,
    cellStyles,
    clusterStyles: {}, relationStyles: {}, annotationPositions: {},
    viewport: clone(layout.viewport || { x: 0, y: 0, zoom: 1 }),
    preferences: {
      hulls: layout.showClusterHulls !== false,
      grid: true, relations: true, labels: true, autoGroup: true,
      heightField: layout.heightField || '', semanticZoom: true,
    },
    axes: {
      x: { label: axes.xLabel || 'Eixo X', min: Number(axes.xMin ?? 0), max: Number(axes.xMax ?? 100), low: axes.xLow || 'Menor', high: axes.xHigh || 'Maior', field: axes.xField || '' },
      y: { label: axes.yLabel || 'Eixo Y', min: Number(axes.yMin ?? 0), max: Number(axes.yMax ?? 100), low: axes.yLow || 'Menor', high: axes.yHigh || 'Maior', field: axes.yField || '' },
    },
    'x-canonical-layout': layout,
  };
}

export function canonicalToV2(map) {
  if (map?.format === 'hexmap-studio' && map?.version === 1) return assertProject(clone(map));
  if (!map || !Array.isArray(map.hexagons)) throw new Error('Projeto HexMap canônico inválido.');
  const p = emptyProject(map.title || 'Mapa sem título');
  p.meta = {
    id: map.id || p.meta.id,
    title: map.title || 'Mapa sem título',
    description: map.description || '',
    author: map.author || '', license: map.license || '', origin: map.origin || '',
    date: String(map.updatedAt || map.createdAt || new Date().toISOString()).slice(0, 10),
  };
  p.notes = map.hexagons.map((note, i) => ({
    id: String(note.id),
    path: note.sourcePath || `notas/${String(note.id).replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || `unidade-${i + 1}`}.md`,
    title: String(note.title || 'Sem título'),
    summary: String(note.summary || note.description || ''),
    body: String(note.bodyMarkdown || ''),
    tags: clone(note.tags || []), fields: clone(note.fields || {}), source: '', hadId: true,
    'x-canonical': { description: note.description || '', visual: clone(note.visual || {}), sourcePath: note.sourcePath || null },
  }));
  p.clusters = (map.clusters || []).map(group => ({
    id: String(group.id), title: String(group.title || 'Grupo'),
    summary: String(group.description || ''), description: String(group.description || ''),
    body: String(group.bodyMarkdown || ''), tags: clone(group.tags || []), fields: clone(group.fields || {}),
    color: group.color || '#AAB9C9', source: '',
    'x-canonical': { label: clone(group.label || { mode: 'auto', offsetX: 0, offsetY: 0 }) },
  }));
  p.memberships = Object.fromEntries(p.notes.map(note => {
    const source = map.hexagons.find(item => String(item.id) === note.id);
    return [note.id, source?.clusterId || null];
  }));
  const clusterIds = new Set(p.clusters.map(group => group.id));
  p.relations = (map.relations || []).map((relation, i) => ({
    id: String(relation.id || `r-${i + 1}`),
    from: { type: relation.sourceType === 'cluster' || clusterIds.has(relation.source) ? 'cluster' : 'hex', id: String(relation.source) },
    to: { type: relation.targetType === 'cluster' || clusterIds.has(relation.target) ? 'cluster' : 'hex', id: String(relation.target) },
    label: relation.label || '', style: relation.style === 'edge' ? 'edge' : 'curve',
    routing: {
      mode: relation.routing?.mode === 'manual' ? 'manual' : relation.routing?.mode === 'assisted' ? 'assisted' : 'auto',
      bend: Number(relation.routing?.bend ?? relation.routing?.offset?.perpendicular ?? .25),
      advance: validAdvance(relation.routing?.advance ?? relation.routing?.offset?.along),
      ...(relation.routing?.handle ? { handle: clone(relation.routing.handle) } : {}),
    },
  }));
  p.annotations = clone(map.annotations || []).map((annotation, i) => ({
    id: String(annotation.id || `a-${i + 1}`), title: annotation.title || '', body: annotation.body || annotation.bodyMarkdown || '',
    x: Number(annotation.x ?? 400), y: Number(annotation.y ?? 300), width: Number(annotation.width ?? 260),
    size: Number(annotation.size ?? 18), align: annotation.align || 'left', variant: annotation.variant || 'note',
  }));
  p.fieldDefs = (map.fieldDefinitions || []).map(field => ({ ...clone(field), type: fieldTypeToV2(field.type) }));
  const colorMap = map.styleRules?.colorMap || {};
  p.visualRules = Object.entries(colorMap).map(([value, color], i) => ({ id: `canonical-rule-${i + 1}`, label: String(value), field: map.styleRules?.colorByField || '', operator: 'eq', value, color, enabled: true }));
  const descriptors = map.views?.length ? map.views : [{ id: map.activeViewId || 'default', title: 'Mapa principal', layout: map.layout }];
  p.views = descriptors.map((view, index) => canonicalView(map, view, index));
  const v2State = map['x-v2-state'];
  if (v2State?.views) for (const view of p.views) {
    const saved = v2State.views.find(item => item.id === view.id);
    if (!saved) continue;
    for (const key of ['positions', 'cellStyles', 'clusterStyles', 'relationStyles', 'annotationPositions', 'preferences', 'axes'])
      if (saved[key] && typeof saved[key] === 'object') view[key] = clone(saved[key]);
  }
  p.activeView = p.views.some(view => view.id === map.activeViewId) ? map.activeViewId : p.views[0].id;
  p.assets = clone(v2State?.assets || map.assets || {});
  p.detachedPaths = clone(map.detachedPaths || []);
  p['x-canonical'] = {
    schema: map.$schema || './schemas/hexmap.schema.json', schemaVersion: map.schemaVersion || PUBLIC_SCHEMA_VERSION,
    workspaceVersion: map.workspaceVersion, createdAt: map.createdAt, counters: {
      nextEntity: map.nextEntity, nextCluster: map.nextCluster, nextRelation: map.nextRelation,
      nextAnnotation: map.nextAnnotation, paletteCursor: map.paletteCursor,
    },
  };
  return assertProject(p);
}

export function v2ToCanonical(project) {
  const p = assertProject(clone(project));
  const x = p['x-canonical'] || {};
  const active = p.views.find(view => view.id === p.activeView) || p.views[0];
  const layoutFor = view => ({
    ...(clone(view['x-canonical-layout'] || {})),
    type: view.grammar === 'axes' ? 'axes' : 'free', mode: view.grammar,
    showClusterHulls: view.preferences?.hulls !== false,
    viewport: clone(view.viewport || { x: 0, y: 0, zoom: 1 }),
    heightField: view.preferences?.heightField || '',
    axes: {
      xLabel: view.axes?.x?.label || 'Eixo X', xMin: Number(view.axes?.x?.min ?? 0), xMax: Number(view.axes?.x?.max ?? 100), xLow: view.axes?.x?.low || 'Menor', xHigh: view.axes?.x?.high || 'Maior', xField: view.axes?.x?.field || '',
      yLabel: view.axes?.y?.label || 'Eixo Y', yMin: Number(view.axes?.y?.min ?? 0), yMax: Number(view.axes?.y?.max ?? 100), yLow: view.axes?.y?.low || 'Menor', yHigh: view.axes?.y?.high || 'Maior', yField: view.axes?.y?.field || '',
      ...(view['x-canonical-layout']?.axes?.frame ? { frame: clone(view['x-canonical-layout'].axes.frame) } : {}),
    },
  });
  const hexagons = p.notes.map(note => {
    const pos = active.positions[note.id] || { q: 0, r: 0, x: .5, y: .5 };
    const original = note['x-canonical'] || {};
    const style = active.cellStyles[note.id] || {};
    const embedded = style.image?.startsWith('assets/') && p.assets[style.image]
      ? `data:${p.assets[style.image].mime};base64,${p.assets[style.image].data}`
      : style.image || original.visual?.image?.src || '';
    const visual = {
      mode: modeToCanonical(style.mode || original.visual?.mode),
      image: { fit: 'cover', position: '50% 50%', overlay: .38, ...(clone(original.visual?.image || {})), src: embedded },
      ...(style.color ? { color: style.color } : original.visual?.color ? { color: original.visual.color } : {}),
      ...(style.icon ? { icon: style.icon } : original.visual?.icon ? { icon: original.visual.icon } : {}),
      ...(style.alt ? { alt: style.alt } : original.visual?.alt ? { alt: original.visual.alt } : {}),
    };
    return {
      id: note.id, title: note.title, summary: note.summary, description: original.description || note.summary,
      bodyMarkdown: note.body, tags: clone(note.tags), fields: clone(note.fields),
      visual,
      q: pos.q, r: pos.r, clusterId: p.memberships[note.id] || null,
      axisPosition: { x: pos.x, y: pos.y },
      ...(original.sourcePath || note.path ? { sourcePath: original.sourcePath || note.path } : {}),
    };
  });
  const rules = p.visualRules.filter(rule => rule.enabled && rule.operator === 'eq');
  return {
    $schema: x.schema || './schemas/hexmap.schema.json', schemaVersion: x.schemaVersion || PUBLIC_SCHEMA_VERSION,
    ...(x.workspaceVersion ? { workspaceVersion: x.workspaceVersion } : {}),
    id: p.meta.id, title: p.meta.title, description: p.meta.description || '',
    createdAt: x.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
    layout: layoutFor(active), activeViewId: active.id,
    views: p.views.map(view => ({ id: view.id, title: view.title, mode: view.grammar, showClusterHulls: view.preferences?.hulls !== false, layout: layoutFor(view) })),
    fieldDefinitions: p.fieldDefs.map(field => ({ ...clone(field), type: fieldTypeToCanonical(field.type) })),
    styleRules: { colorByField: rules[0]?.field || null, colorMap: Object.fromEntries(rules.map(rule => [String(rule.value), rule.color])) },
    hexagons,
    clusters: p.clusters.map(group => ({ id: group.id, title: group.title, description: group.description || group.summary || '', bodyMarkdown: group.body, color: group.color, tags: clone(group.tags), fields: clone(group.fields), label: clone(group['x-canonical']?.label || { mode: 'auto', offsetX: 0, offsetY: 0 }) })),
    relations: p.relations.map(relation => ({ id: relation.id, source: relation.from.id, target: relation.to.id, sourceType: relation.from.type === 'cluster' ? 'cluster' : 'hexagon', targetType: relation.to.type === 'cluster' ? 'cluster' : 'hexagon', label: relation.label || '', style: relation.style, routing: { mode: relation.routing?.mode || 'auto', offset: { along: Number(relation.routing?.advance ?? .35), perpendicular: Number(relation.routing?.bend ?? .25) }, ...(relation.routing?.handle ? { handle: clone(relation.routing.handle) } : {}) } })),
    annotations: clone(p.annotations),
    'x-v2-state': {
      views: p.views.map(view => ({ id: view.id, positions: clone(view.positions), cellStyles: clone(view.cellStyles), clusterStyles: clone(view.clusterStyles), relationStyles: clone(view.relationStyles), annotationPositions: clone(view.annotationPositions), preferences: clone(view.preferences), axes: clone(view.axes) })),
      assets: clone(p.assets || {}),
      detachedPaths: clone(p.detachedPaths || []),
    },
    nextEntity: x.counters?.nextEntity || hexagons.length + 1,
    nextCluster: x.counters?.nextCluster || p.clusters.length + 1,
    nextRelation: x.counters?.nextRelation || p.relations.length + 1,
    nextAnnotation: x.counters?.nextAnnotation || p.annotations.length + 1,
    paletteCursor: x.counters?.paletteCursor || p.clusters.length,
  };
}

export const canonicalDemo = () => canonicalToV2(createInitialMap());
export const exportCanonicalJSON = project => JSON.stringify(v2ToCanonical(project), null, 2);
export const importCanonicalJSON = raw => canonicalToV2(JSON.parse(raw));

export function canonicalProjectFiles(project) {
  const map = v2ToCanonical(project);
  const viewManifests = new Map((map.views || []).map(view => [view.id, createLayoutManifest({ ...map, activeViewId: view.id, layout: view.layout })]));
  if (!viewManifests.has(DEFAULT_VIEW_ID)) {
    const source = map.views?.find(view => view.id === map.activeViewId) || map.views?.[0];
    viewManifests.set(DEFAULT_VIEW_ID, createLayoutManifest({ ...map, activeViewId: DEFAULT_VIEW_ID, layout: source?.layout || map.layout }));
  }
  const bundle = createPortableBundle(map, new Map(), { activeViewId: map.activeViewId, viewManifests });
  return new Map(Object.entries(bundle.files).map(([path, value]) => [path, utf8(value)]));
}

export function readCanonicalProjectFiles(files) {
  const bundle = { format: 'hexmap-workspace', version: '1.0.0', files: {} };
  for (const [path, bytes] of files)
    if (path === 'hexmap.yaml' || path === '.hexmap/map.json' || path.endsWith('.md') || path.startsWith('.hexmap/views/') && path.endsWith('.json'))
      bundle.files[path] = text(bytes);
  return canonicalToV2(openPortableBundle(bundle).map);
}

export { PUBLIC_VERSION };
