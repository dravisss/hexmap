import {installRail} from './rail.js';
import {installSimple} from './simple.js';
import {installInvite} from './invite-simple.js';
import {installEdit} from './edit-simple.js';
import { Store, emptyProject, activeView, getNote, getCluster, getEntity, relationName, members, membershipTargets, allCells, cellPosition, axisPosition, visualFor, createNote, createCluster, createAnnotation, createRelation, deleteEntity, dissolveCluster, detachNote, duplicateView, searchProject, wikilinkDiagnostics, validateProject, assertProject, applyOperation, effectiveRelationStyle, externalImages, imageSource, FIELD_TYPES, GRAMMARS, LIMITS, PALETTE } from './core.js';
import { demoProject, templateProject } from './demo.js';
import { HEX, axialToPixel, pixelToAxial, hexPoints, pointString, prepareScene, routeRelations, connectionGuide, bounds, rectPoints } from './geometry.js';
import { sceneSVG, svgDefs, exportSVG } from './svg.js';
import { WebGLSurface, project3D, unproject3D, semanticHeight } from './webgl.js';
import { CAMERA, CAMERA_PRESETS, setCamera3D, TILE_TOP_RADIUS, heightDomain, relationHeight } from './projection3d.js';
import { projectedSceneBounds, editorial3D } from './editorial3d.js';
import { renderMarkdown } from './markdown.js';
import { exportBundle, importBundle, exportJSON, importJSON, projectFiles, readProjectFiles, parseNote, migrateLegacyV0, detectMime, parseJSONSafe } from './files.js';
import { v2ToCanonical, canonicalToV2, PUBLIC_VERSION } from './compat.js';
import { publishHTML } from './publish.js';
import { SessionStorage, BrowserFolderAdapter, FolderSession, SESSION_KEY, decodeSession } from './persistence.js';
import { esc, clone, uid, hash, clamp, fold, safeHttp, safePath, adjacent, bytesToBase64, utf8, fileDownload, debounce, HexmapError } from './util.js';
import { icon } from './icons.js';
import { applyCommand, commandLabel, mutationEffects } from './commands.js';
import { RoomAdapter, jsonRequest } from './collab/room-adapter.js';
import { DraftStore } from './collab/drafts.js';
import { landingDraftId, readLandingHandoff, landingScopedStorage } from './landing-handoff.js';
const LABELS = { hex: 'Ideia', cluster: 'Grupo', relation: 'Ligação', annotation: 'Escrever no mapa' };
const SHORT_LABELS = { hex: 'Ideia', cluster: 'Grupo', relation: 'Relação', annotation: 'Anotação' };
const TOOLS = { move: { label: 'Mover', key: 'M', icon: 'move' }, connect: { label: 'Ligar', key: 'C', icon: 'connect' }, create: { label: 'Ideia', key: 'H', icon: 'add' }, annotate: { label: 'Escrever no mapa', key: 'T', icon: 'text' } };
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const field = (label, name, value = '', type = 'text', extra = '') => `<label><span>${esc(label)}</span><input type="${type}" name="${esc(name)}" value="${esc(value)}" ${extra}></label>`;
const textarea = (label, name, value = '', extra = '') => `<label><span>${esc(label)}</span><textarea name="${esc(name)}" ${extra}>${esc(value)}</textarea></label>`;
const option = (value, label, current) => `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
const btn = (action, label, iconName = '', klass = '', attrs = '') => `<button type="button" data-action="${action}" class="${klass}" ${attrs}>${iconName ? icon(iconName, 17) : ''}${label}</button>`;
const check = (name, label, value, help = '') => `<label class="check"><input type="checkbox" name="${esc(name)}" ${value ? 'checked' : ''}><span>${label}${help ? `<small>${help}</small>` : ''}</span></label>`;
const iconButton = (action, title, ico, attrs = '') => btn(action, '', ico, 'icon-btn', `title="${esc(title)}" aria-label="${esc(title)}" ${attrs}`);
const fileAction = (action, title, description, ico, badge = '', attrs = '') => `<button type="button" class="file-action" data-action="${action}" ${attrs}>${icon(ico, 23)}<span class="file-description"><strong>${esc(title)}</strong><small>${description}</small></span>${badge ? `<span class="badge">${esc(badge)}</span>` : icon('chevron', 15)}</button>`;
const collaborationAction = (action, title, description, ico, badge = '') => `<button type="button" class="collaboration-action" data-action="${action}">${icon(ico, 22)}<span><strong>${esc(title)}</strong><small>${esc(description)}</small></span>${badge ? `<span class="badge">${esc(badge)}</span>` : icon('chevron', 15)}</button>`;
const colorPicker = (label, value, name = 'color') => { const current = String(value || PALETTE[0]).toUpperCase(); const preset = PALETTE.some(color => color.toUpperCase() === current); return `<fieldset class="color-picker"><legend>${esc(label)}</legend><div class="color-swatches" role="group" aria-label="${esc(label)} · cores predefinidas">${PALETTE.map((color, index) => `<button type="button" class="color-swatch" data-action="appearance-color" data-color="${color}" aria-pressed="${color.toUpperCase() === current}" aria-label="Cor ${index + 1} · ${color}" title="${color}" style="--swatch:${color}"><span></span></button>`).join('')}</div><label class="custom-color ${preset ? '' : 'is-active'}"><span>Personalizada</span><input type="color" name="${esc(name)}" value="${esc(value || PALETTE[0])}" data-role="own-color"><code>${esc(value || PALETTE[0])}</code></label></fieldset>`; };
const emptyThumb = () => `<svg width="108" height="104" viewBox="0 0 108 104" aria-hidden="true" fill="none"><path d="m54 7 37 22v44L54 95 17 73V29Z" stroke="currentColor" stroke-width="1"/><path d="m54 18 27.5 16v33L54 83 26.5 67V34Z" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 4"/><path d="M54 40v22M43 51h22" stroke="currentColor" stroke-width="1.5"/></svg>`;
const roomStateLabel = state => ({ connecting: 'Conectando', syncing: 'Sincronizando', reconnecting: 'Reconectando', saving: 'Salvando', archived: 'Arquivada', revoked: 'Acesso encerrado', disconnected: 'Sem conexão' }[state] || 'Indisponível');
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
export class HexMapApp {
    constructor() { this.root = $('#app'); this.source = { kind: 'browser', name: '' }; let savedProjection = '2d', sidebarCollapsed = false; try { savedProjection = window.localStorage?.getItem('hexmap-view-mode') === '3d' ? '3d' : '2d'; sidebarCollapsed = window.localStorage?.getItem('hexmap-sidebar-collapsed') !== 'false'; } catch {} this.ui = { tool: 'move', projection: savedProjection, orbit: false, cameraOpen: false, selection: null, selected: [], inspectorOpen: false, tab: 'content', editorMode: 'preview', editing: false, wide: false, connection: null, connectionScope: 'auto', connectionTarget: null, presentation: false, sidebarTab: 'index', sidebarOpen: false, sidebarCollapsed, indexExpanded: new Set(), pending: null, drag: null, focusGroup: null, inspectorSide: 'right', space: false, modal: null, searchQuery: '', searchIndex: 0, searchLimit: 40 }; this.camera = { x: 0, y: 0, zoom: 1 }; this.routeCache = new Map(); this.graphic = null; this.session = null; this.busy = false; this.lastSize = { w: 0, h: 0 }; this.lastSave = ''; this.pointers = new Map(); this.lastActivation = null; let recovery, legacyProject = null; try {
        const params=new URLSearchParams(location.search);
        if(['/app','/app/'].includes(location.pathname)&&!params.has('landing')&&!params.has('anterior')){
            let id=params.get('rascunho');
            if(params.has('novo')){
                id=crypto.randomUUID();
                const url=new URL(location.href);url.searchParams.delete('novo');url.searchParams.set('rascunho',id);
                history.replaceState(null,'',url);
            }else if(!id && (localStorage.getItem('hx.last') || !(localStorage.getItem(SESSION_KEY)||localStorage.getItem('hexmap-studio-v9')))){
                id=localStorage.getItem('hx.last')||crypto.randomUUID();
                const url=new URL(location.href);url.searchParams.set('rascunho',id); history.replaceState(null,'',url);
            }
            if(id&&/^[a-f0-9-]{36}$/.test(id))this.draftID=id;
        }
        this.local = new SessionStorage(this.draftID?landingScopedStorage(localStorage,this.draftID):window.localStorage);
        recovery = this.local.inspect();
        if (recovery.kind === 'empty' && !this.draftID) {
            const legacyRaw = window.localStorage.getItem('hexmap-studio-v9');
            if (legacyRaw) {
                try { legacyProject = canonicalToV2(JSON.parse(legacyRaw)); this.source = { kind: 'browser', name: 'Rascunho 0.10 migrado' }; }
                catch (error) { this.local.blocked = true; recovery = { kind: 'legacy-corrupt', error, raw: legacyRaw }; }
            }
        }
        if (recovery.kind === 'recoverable')
            this.local.blocked = true;
    }
    catch (error) {
        this.local = null;
        recovery = { kind: 'unavailable', error };
    } this.recovery = recovery; this.store = new Store(recovery.kind === 'recoverable' || recovery.kind === 'corrupt' ? emptyProject('Recuperação de rascunho') : legacyProject || emptyProject()); this.persistSoon = debounce(() => this.persist(), 250); this.room = null; this.roomState = null; this.participants = []; this.roomParticipants = []; this.roomLocks = []; this.remoteDrags = []; this.shareAfterOpen = false; this.roomDrafts = null; this.formDrafts = new Map(); this.saveRoomDraftSoon = debounce(() => { void this.saveRoomDraft(); }, 300); }
    get p() { return this.store.project; }
    get v() { return activeView(this.p); }
    get selectedEntity() { const s = this.ui.selection; return s ? getEntity(this.p, s.type, s.id) : null; }
    get editingDirty() { return Boolean($('#inspector form[data-dirty="true"]')); }
    get hasUnappliedDrafts() { return this.editingDirty || this.formDrafts.size > 0; }
    restoreLandingDraft() {
        const id = landingDraftId(location.search);
        if (!id) return;
        try {
            const scoped = new SessionStorage(landingScopedStorage(window.sessionStorage, id));
            const saved = scoped.inspect();
            if (saved.kind === 'corrupt') throw new Error('O rascunho da demonstração não pôde ser recuperado. Os arquivos anteriores foram preservados.');
            const project = saved.kind === 'recoverable' ? saved.project : readLandingHandoff(window.sessionStorage, id);
            if (!project) throw new Error('Este mapa não está mais disponível nesta aba. Volte à página inicial ou importe a cópia que você baixou.');
            this.store = new Store(project);
            this.ui.sidebarCollapsed = project.notes.length < 32;
            this.local = scoped;
            this.landingScope = id;
            this.recovery = { kind: 'empty' };
            this.source = { kind: 'browser', name: 'Mapa da página inicial · sessão independente' };
            this.ui.projection = '2d';
            try { scoped.save(project, 'landing'); }
            catch { scoped.blocked = true; }
            this.landingShareRequested = new URLSearchParams(location.search).get('share') === '1';
            if (this.landingShareRequested) {
                const url = new URL(location.href); url.searchParams.delete('share');
                history.replaceState(null, '', url.href);
            }
        } catch (error) { this.landingError = error; }
    }
    init() { this.mount(); this.bind(); this.restoreLandingDraft(); this.store.on(({ label }) => { this.cancelTransient(false); this.ensureSelection(); this.drawAll(); if (!this.room && label !== 'Salvo' && label !== 'Projeto aberto')
        this.persistSoon(); }); this.drawAll(); const routed = this.routeFromLocation(); requestAnimationFrame(() => { this.fit(); if (routed)
        return;
    if (this.landingError) {
        this.dialog('Não foi possível retomar a demonstração', `<p class="dialog-intro">${esc(this.landingError.message)}</p><p class="fine-print">Seu rascunho normal do editor não foi substituído. Feche esta janela para recuperá-lo, quando disponível.</p>`, { kind: 'landing-error', footer: btn('close-dialog', 'Fechar', '', 'primary') });
        return;
    }
    if (this.landingShareRequested) { void this.openShare(); return; }
    if (this.recovery.kind === 'recoverable' || this.recovery.kind === 'corrupt')
        this.openRecovery();
    else if (this.recovery.kind === 'unavailable')
        this.toast('O armazenamento do navegador está indisponível. Baixe uma cópia do projeto para não perder seu trabalho.', 'error', 8000);
    else if (this.recovery.kind === 'legacy-corrupt')
        this.toast('O rascunho anterior não pôde ser lido e foi preservado sem alterações.', 'error', 9000); }); return this; }
    mount() { this.root.innerHTML = `<header id="header" class="topbar"></header><main class="workspace" id="workspace"><aside id="sidebar" class="sidebar" aria-label="Índice e vistas do mapa"></aside><section class="stage" id="stage" aria-label="Área de trabalho do mapa"><div class="mapbar" id="mapbar"></div><div id="surface" class="map-area" tabindex="-1" role="region" aria-label="Superfície do mapa. Arraste o papel para mover o mapa; segure Espaço e arraste para selecionar ideias por área. Use Tab para navegar. M move, C conecta, H cria hexágono, T cria texto." data-tool="move"><canvas id="gl-canvas" aria-hidden="true" hidden></canvas><svg id="map-svg" class="map-svg" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Ideias, grupos e ligações do mapa"></svg><div id="canvas-overlays"></div><div id="hover-note" class="hover-note" role="tooltip" hidden></div></div><div id="tools"></div><div id="scene-controls"></div><aside id="inspector" class="inspector" aria-label="Inspeção de conteúdo" hidden></aside><div id="presentation-exit"></div></section></main><footer id="status" class="statusbar"></footer>`; document.body.insertAdjacentHTML('beforeend', `<dialog id="modal" aria-label="Janela do HexMap"></dialog><div class="toast-region" id="toasts" role="status" aria-live="polite" aria-atomic="false"></div><div id="live-region" class="sr-only" aria-live="polite"></div><input id="project-input" type="file" accept=".zip,.json,.hexmap" hidden><input id="folder-input" type="file" webkitdirectory directory multiple hidden><input id="markdown-input" type="file" accept=".md,.markdown" multiple hidden><input id="image-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden><div class="app-busy" id="busy" hidden><div><div class="loading" id="busy-label">Validando arquivos…</div></div></div>`); }
    bind() { document.addEventListener('click', e => { const b = e.target.closest('[data-action]'); if (!b || b.disabled)
        return; e.stopPropagation(); this.action(b.dataset.action, b, e); }); document.addEventListener('keydown', e => this.key(e)); document.addEventListener('keyup', e => { if (e.code === 'Space') { this.ui.space = false; $('#surface')?.classList.remove('is-marquee-armed'); } }); window.addEventListener('blur', () => { this.ui.space = false; $('#surface')?.classList.remove('is-marquee-armed'); }); document.addEventListener('input', e => this.input(e)); document.addEventListener('change', e => this.change(e)); document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'content-form')
        this.applyContent();
    else if (e.target.id === 'search-form')
        this.openSearchResult(this.ui.searchIndex); }); const surface = $('#surface'); surface.addEventListener('pointerdown', e => this.pointerDown(e)); surface.addEventListener('pointermove', e => { this.pointerMove(e); this.hoverNote(e); this.previewConnection(e); }); surface.addEventListener('pointerleave', () => { this.hideHover(); this.ui.connectionTarget = null; this.connectionCursor = null; this.drawTransient(); }); surface.addEventListener('focusin',e=>this.hoverNote(e)); surface.addEventListener('focusout',()=>this.hideHover()); surface.addEventListener('pointerup', e => { void this.pointerUp(e); }); surface.addEventListener('pointercancel', () => this.cancelTransient()); surface.addEventListener('wheel', e => { if (e.target.closest('#inspector,button'))
        return; e.preventDefault(); const rect = surface.getBoundingClientRect(); this.zoom(Math.exp(-e.deltaY * .0014), e.clientX - rect.left, e.clientY - rect.top); }, { passive: false }); surface.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files'))
        e.preventDefault(); }); surface.addEventListener('drop', e => { e.preventDefault(); const files = [...e.dataTransfer.files]; if (files.every(f => /\.md$/i.test(f.name)))
        this.importMarkdown(files);
    else if (files[0])
        this.importFile(files[0]); }); $('#project-input').addEventListener('change', e => { const f = e.target.files[0]; if (f)
        this.importFile(f); else this.shareAfterOpen = false; e.target.value = ''; }); $('#folder-input').addEventListener('change', e => { const files = [...e.target.files]; if (files.length)
        this.importFolderCopy(files); else this.shareAfterOpen = false; e.target.value = ''; }); $('#markdown-input').addEventListener('change', e => { this.importMarkdown([...e.target.files]); e.target.value = ''; }); $('#image-input').addEventListener('change', e => { const f = e.target.files[0]; if (f)
        this.importImage(f); e.target.value = ''; }); const modal = $('#modal'); modal.addEventListener('cancel', e => { e.preventDefault(); this.closeDialog(); }); modal.addEventListener('click', e => { if (e.target === modal) {
        const r = modal.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            this.closeDialog();
    } }); window.addEventListener('beforeunload', e => { if (this.store.dirty || this.hasUnappliedDrafts || this.session?.saving) {
        e.preventDefault();
        e.returnValue = '';
    } }); window.addEventListener('blur', () => this.cancelTransient()); window.addEventListener('focus', () => { if (this.session && !this.busy && !this.session.saving)
        this.checkFolder(); }); document.addEventListener('visibilitychange', () => { if (document.hidden)
        this.cancelTransient(); }); window.addEventListener('storage', e => { if (!this.room && !this.landingScope && e.key === (this.draftID ? `hexmap.landing.editor.${this.draftID}.${SESSION_KEY}` : SESSION_KEY) && e.newValue && this.local?.raw !== e.newValue) {
        this.local.blocked = true;
        this.ui.sessionConflict = e.newValue;
        this.toast('Outra aba alterou o rascunho. A gravação local foi pausada para preservar as duas versões.', 'error', 9000);
        this.renderStatus();
    } }); this.resizeObserver = new ResizeObserver(() => { const r = surface.getBoundingClientRect(); const critical = Math.abs(r.width - this.lastSize.w) > 50 || Math.abs(r.height - this.lastSize.h) > 50; if (this.lastSize.w && critical)
        this.cancelTransient(false); this.lastSize = { w: r.width, h: r.height }; this.renderMap(); }); this.resizeObserver.observe(surface); }
    ensureSelection() { if (this.ui.selection && !getEntity(this.p, this.ui.selection.type, this.ui.selection.id)) {
        this.ui.selection = null;
        this.ui.inspectorOpen = false;
        this.ui.editing = false;
    } this.ui.selected = this.ui.selected.filter(id => getNote(this.p, id)); if (this.ui.focusGroup && !getCluster(this.p, this.ui.focusGroup))
        this.ui.focusGroup = null; }
    isRepeatActivation(scope, type, id, windowMs = 430) { const now = performance.now(); const previous = this.lastActivation; const repeated = Boolean(previous && previous.scope === scope && previous.type === type && previous.id === id && now - previous.at <= windowMs); this.lastActivation = repeated ? null : { scope, type, id, at: now }; return repeated; }
    draftKey(form, selection = this.ui.selection, tab = this.ui.tab) { return selection && form ? `${this.v.id}:${selection.type}:${selection.id}:${tab}:${form.id}` : ''; }
    serializeForm(form) { return [...form.elements].map((el, index) => ({ index, name: el.name || '', field: el.dataset?.field || '', type: el.type || '', value: el.value, checked: 'checked' in el ? Boolean(el.checked) : null, selected: el.tagName === 'SELECT' && el.multiple ? [...el.options].filter(option => option.selected).map(option => option.value) : null })); }
    restoreForm(form, controls) { const elements = [...form.elements]; for (const state of controls || []) { const el = state.name ? elements.find(item => item.name === state.name) : state.field ? elements.find(item => item.dataset?.field === state.field) : elements[state.index]; if (!el) continue; if (state.selected && el.tagName === 'SELECT') { for (const option of el.options) option.selected = state.selected.includes(option.value); } else if (state.checked !== null && ['checkbox', 'radio'].includes(el.type)) el.checked = state.checked; else if ('value' in el) el.value = state.value; } }
    stashInspectorDraft({ announce = false } = {}) { const form = $('#inspector form[data-dirty="true"]'); if (!form || !this.ui.selection) return false; const key = this.draftKey(form); this.formDrafts.set(key, { selection: clone(this.ui.selection), tab: this.ui.tab, formId: form.id, controls: this.serializeForm(form), savedAt: Date.now() }); if (this.room && form.id === 'content-form') void this.saveRoomDraft(); form.dataset.dirty = 'false'; if (announce) this.announce('Rascunho do painel preservado nesta sessão.'); return true; }
    restoreInspectorDraft() { const form = $('#inspector form'); if (!form || !this.ui.selection) return false; const draft = this.formDrafts.get(this.draftKey(form)); if (!draft) return false; this.restoreForm(form, draft.controls); form.dataset.dirty = 'true'; if (form.id === 'content-form' && this.ui.editorMode === 'split') this.updateEditorPreview(); return true; }
    clearInspectorDraft(form = $('#inspector form')) { const key = this.draftKey(form); if (key) this.formDrafts.delete(key); }
    closeInspector({ preserveDraft = true } = {}) { if (preserveDraft) this.stashInspectorDraft({ announce: true }); this.ui.inspectorOpen = false; this.ui.editing = false; this.ui.wide = false; this.renderInspector(); this.renderMap(); }
    drawAll() { this.renderHeader(); this.renderSidebar(); this.renderMapbar(); this.renderTools(); this.renderInspector(); this.renderMap(); this.renderStatus(); }
    renderHeader() { const p = this.p; const localHistory = !this.room; const roster = this.room ? `<button class="participant-stack" data-action="participants" aria-label="Ver participantes e atividade">${this.roomParticipants.slice(0, 4).map(person => `<span style="--participant:${esc(person.color)}" title="${esc(person.displayName)}">${esc(initials(person.displayName))}</span>`).join('')}${this.roomParticipants.length > 4 ? `<b>+${this.roomParticipants.length - 4}</b>` : ''}</button>` : ''; $('#header').innerHTML = `<div class="brand" aria-label="HexMap Studio"><div class="brand-mark">${icon('hex', 34)}</div><div class="brand-word"><b>hexmap</b><small>STUDIO</small></div></div><button class="project-crumb" data-action="project" title="Metadados e arquivos do projeto"><span class="dot"></span><span class="name">${esc(p.meta.title)}</span>${icon('down', 12)}</button><button class="global-search" data-action="search" aria-label="Buscar em todo o projeto" title="Buscar em todo o projeto (Ctrl ou ⌘ K)">${icon('search', 17)}<span class="search-placeholder">Buscar no mapa…</span><kbd>⌘ K</kbd></button><div class="top-actions"><span class="history-actions">${iconButton('undo', this.room ? 'Desfazer sua última ação compatível' : 'Desfazer (Ctrl/⌘ Z)', 'undo', localHistory && this.store.past.length ? '' : 'disabled')}${iconButton('redo', this.room ? 'Refazer sua última ação compatível' : 'Refazer (Ctrl/⌘ Shift Z)', 'redo', localHistory && this.store.future.length ? '' : 'disabled')}</span><span class="divider"></span>${roster}${btn('project', '<span>Projeto</span>', 'folder', 'file-button', `aria-label="Projeto e arquivos"`)}${btn('share', this.room ? 'Convidar' : 'Compartilhar', 'connect', 'secondary', `aria-label="${this.room ? 'Convidar para a sala' : 'Criar uma sala compartilhada'}"`)}${btn('publish', 'Publicar', 'publish', 'primary', `aria-label="Publicar e exportar"`)}</div>`; }
    renderSidebar() { const p = this.p; const expanded = this.ui.indexExpanded; const s = this.ui.selection; const sidebar = $('#sidebar'), workspace = $('#workspace'); const collapsed = this.ui.sidebarCollapsed && innerWidth > 960; workspace.classList.toggle('sidebar-collapsed', collapsed); sidebar.classList.toggle('mobile-open', this.ui.sidebarOpen); sidebar.setAttribute('aria-hidden', String(collapsed)); sidebar.inert = collapsed; sidebar.innerHTML = `<div class="sidebar-title"><button type="button" class="sidebar-collapse" data-action="collapse-sidebar" aria-label="Recolher índice do mapa" title="Recolher índice do mapa">${icon('chevron', 14)}</button><div class="eyebrow">Índice</div><h1>${esc(p.meta.title)}</h1><p>${esc(p.meta.description || 'Organize ideias, ligações e novas vistas.')}</p></div><div class="index-tabs" role="tablist" aria-label="Navegação do projeto"><button role="tab" id="nav-index" aria-controls="nav-panel" aria-selected="${this.ui.sidebarTab === 'index'}" data-action="sidebar-tab" data-tab="index">Índice do mapa</button><button role="tab" id="nav-views" aria-controls="nav-panel" aria-selected="${this.ui.sidebarTab === 'views'}" data-action="sidebar-tab" data-tab="views">Vistas <span class="muted">${p.views.length}</span></button></div><div class="index-scroll" id="nav-panel" role="tabpanel" aria-labelledby="nav-${this.ui.sidebarTab}">${this.ui.sidebarTab === 'index' ? `<div class="index-label"><span>Grupos</span><span>${String(p.clusters.length).padStart(2, '0')}</span></div>${p.clusters.map((c, i) => `<div class="index-group"><div class="index-group-head"><button class="index-item ${s?.type === 'cluster' && s.id === c.id ? 'is-active' : ''}" data-action="entity" data-type="cluster" data-id="${esc(c.id)}" aria-label="Selecionar grupo ${esc(c.title)}"><span class="index-number">${String(i + 1).padStart(2, '0')}</span><i class="index-swatch" style="background:${c.color}"></i><span class="index-name">${esc(c.title)}</span><span class="index-count">${members(p, c.id).length}</span></button><button class="index-expander" data-action="expand-group" data-id="${esc(c.id)}" aria-expanded="${expanded.has(c.id)}" aria-label="${expanded.has(c.id) ? 'Ocultar' : 'Mostrar'} ideias de ${esc(c.title)}">${icon(expanded.has(c.id) ? 'down' : 'chevron', 13)}</button></div>${expanded.has(c.id) ? `<div class="index-children">${members(p, c.id).map(n => `<button class="index-child ${s?.id === n.id ? 'is-active' : ''}" data-action="entity" data-type="hex" data-id="${esc(n.id)}">${esc(n.title)}</button>`).join('')}</div>` : ''}</div>`).join('')}${p.notes.some(n => !p.memberships[n.id]) ? `<div class="index-label" style="margin-top:21px"><span>Sem grupo</span><span>${p.notes.filter(n => !p.memberships[n.id]).length}</span></div>${p.notes.filter(n => !p.memberships[n.id]).slice(0, 100).map(n => `<button class="index-child" data-action="entity" data-type="hex" data-id="${esc(n.id)}">${icon('hex', 13)}${esc(n.title)}</button>`).join('')}` : ''}${p.annotations.length ? `<div class="index-label" style="margin-top:24px"><span>À margem</span><span>${p.annotations.length}</span></div>${p.annotations.slice(0, 40).map(a => `<button class="index-child" data-action="entity" data-type="annotation" data-id="${esc(a.id)}">${icon('text', 14)}${esc(a.title)}</button>`).join('')}` : ''}${!p.notes.length ? `<p class="fine-print" style="padding:6px 12px">O mapa ainda está vazio. Crie uma ideia no papel ou traga suas notas Markdown.</p>` : ''}<div style="margin:18px 9px 0">${btn('search', 'Buscar ideias e grupos', 'search', 'small quiet')}</div>` : `<div class="index-label"><span>O mesmo conteúdo, outras vistas</span></div>${p.views.map((v, i) => `<button class="view-item ${v.id === p.activeView ? 'is-active' : ''}" data-action="switch-view" data-id="${esc(v.id)}"><span class="eyebrow" style="font-size:8px">LEITURA ${String(i + 1).padStart(2, '0')} ${v.id === p.activeView ? '· ATUAL' : ''}</span><strong>${esc(v.title)}</strong><small>${GRAMMARS[v.grammar]} · ${p.notes.length} ideias em comum</small></button>`).join('')}${btn('new-view', 'Outra organização', 'plus', 'secondary small', `style="width:100%;margin-top:5px"`)}`}</div><div class="sidebar-footer"><div class="ownership">${icon('shield', 20)}<div><strong>Seu mapa. Seus arquivos.</strong><span>Markdown aberto. Nenhuma conta.<br>Conhecimento que continua seu.</span></div></div><div class="footer-links">${btn('help', 'Como usar')}${btn('audit', 'Ver o que precisa de atenção')}${btn('sidebar-close', 'Fechar', '', 'sidebar-close', `style="${innerWidth > 960 ? 'display:none' : ''}"`)}</div></div>`; }
    renderMapbar() { const v = this.v; $('#mapbar').innerHTML = `<div class="mapbar-left">${iconButton('toggle-sidebar', 'Abrir índice do mapa', 'index', 'class="mobile-index-toggle"').replace('class="icon-btn"', 'class="icon-btn mobile-index-toggle"')}<div class="eyebrow">Leitura ${String(this.p.views.indexOf(v) + 1).padStart(2, '0')}</div><div class="grammars" role="group" aria-label="Gramática visual">${Object.entries(GRAMMARS).map(([key, label]) => `<button type="button" data-action="grammar" data-grammar="${key}" aria-pressed="${v.grammar === key}" ${this.ui.presentation ? 'disabled' : ''}>${label}</button>`).join('')}</div></div><div class="mapbar-right"><div class="projection-switch" role="group" aria-label="Ver o mapa em 2D ou 3D"><button data-action="projection" data-mode="2d" aria-pressed="${this.ui.projection === '2d'}">2D</button><button data-action="projection" data-mode="3d" aria-pressed="${this.ui.projection === '3d'}">${icon('cube', 13)}3D</button></div>${iconButton('view-settings', 'Ajustar esta vista', 'settings').replace('class="icon-btn"', 'class="icon-btn view-settings"')}</div>`; }
    renderTools() { const readonly = this.ui.presentation; $('#tools').innerHTML = `${readonly ? '' : `<div class="toolbelt" role="toolbar" aria-label="Ferramentas do mapa">${Object.entries(TOOLS).map(([key, t], i) => `${i === 2 ? '<span class="separator"></span>' : ''}<button type="button" data-action="tool" data-tool="${key}" aria-label="${t.label} (${t.key})" title="${t.label} (${t.key})" aria-pressed="${this.ui.tool === key}">${icon(t.icon, 19)}<span class="tool-label">${t.label}</span><kbd>${t.key}</kbd></button>`).join('')}</div>`}<div class="zoom-controls" role="toolbar" aria-label="Navegação espacial">${iconButton('zoom-out', 'Afastar', 'minus').replace('icon-btn', 'icon-btn zoom-minus')}<span id="zoom-value" class="zoom-value">${Math.round(this.camera.zoom * 100)}%</span>${iconButton('zoom-in', 'Aproximar', 'plus')}${iconButton('fit', 'Enquadrar mapa (F)', 'fit').replace('icon-btn', 'icon-btn fit-button')}</div>${!readonly && this.v.grammar !== 'axes' ? `<div class="map-legend"><div class="legend-dots">${this.p.clusters.slice(0, 6).map(c => `<i style="background:${c.color}"></i>`).join('')}</div><span>${this.p.clusters.length} ${this.p.clusters.length===1?'grupo':'grupos'}</span></div>` : ''}`; $('#presentation-exit').innerHTML = readonly ? `<div class="presentation-exit"><span class="badge">SOMENTE LEITURA</span>${btn('presentation', 'Sair da apresentação', 'close', 'small')}<kbd>Esc</kbd></div>` : ''; }
    renderStatus() { const label = this.room ? `Sala compartilhada · ${this.roomState?.state === 'ready' ? 'Salvo' : roomStateLabel(this.roomState?.state)}` : this.source.kind === 'folder' ? `Pasta · ${this.source.name}` : this.source.kind === 'bundle' ? `Arquivo · ${this.source.name}` : this.source.kind === 'legacy' ? 'JSON legado · convertido' : 'Rascunho no navegador'; const trouble = this.room ? this.roomState?.state !== 'ready' : this.local?.blocked || this.session?.conflicts.length; const tool = this.ui.connection ? `Origem: ${relationName(this.p, this.ui.connection)} → escolha o destino. Esc cancela.` : this.ui.tool === 'create' ? 'Clique em um lugar vazio para criar uma ideia.' : this.ui.tool === 'annotate' ? 'Clique no papel para inserir um texto livre.' : this.ui.tool === 'connect' ? 'Arraste de uma ideia ou grupo até outro, ou clique nos dois.' : this.ui.selection ? 'Selecionado · arraste a ideia para mover. Espaço + arraste no papel seleciona por área.' : 'Duplo clique para criar uma ideia · Arraste para mover o mapa.'; const moving = this.remoteDrags.filter(preview => preview.viewId === this.v.id).length; $('#status').innerHTML = `<div class="statusbar-left"><span class="dot" style="background:${trouble ? '#C38C55' : '#94A07B'}"></span><span>${esc(label)}</span>${!this.room && this.store.dirty ? '<span class="unsaved" title="Alterações ainda não salvas na origem"></span>' : ''}${!this.room && trouble ? btn(this.ui.sessionConflict ? 'session-conflict' : 'audit', 'Atenção', '', 'small') : ''}</div><span class="status-message">${this.ui.presentation ? 'Somente leitura · use a busca para navegar' : esc(tool)}</span><div class="statusbar-right"><span class="privacy-status">${this.room ? `${this.participants.length ? this.participants.length + (this.participants.length === 1 ? ' pessoa no app' : ' pessoas no app') : 'Verificando presença'} · revisão ${this.roomState?.revision || 0}${this.roomLocks.length ? ` · ${this.roomLocks.length} em edição` : ''}${moving ? ` · ${moving} movendo` : ''}` : 'Nada é enviado à nuvem'}</span><span>${this.p.notes.length} ${this.p.notes.length===1?'ideia':'ideias'} · ${this.p.relations.length} ${this.p.relations.length===1?'ligação':'ligações'}</span>${btn('help', '?', null, 'small', 'aria-label="Ajuda e atalhos"')}</div>`; }
    announce(s) { $('#live-region').textContent = s; }
    toast(message, type = '', duration = 4400) {
        // #toasts already announces additions. Keep #live-region for nonvisual cues.
        if ($$('#toasts .toast').some(t => t.className === 'toast ' + type && t.querySelector('span')?.textContent === message)) return;
        const el = document.createElement('div'); el.className = 'toast ' + type; el.innerHTML = `${icon(type === 'error' ? 'warning' : type === 'success' ? 'check' : 'book', 17)}<span>${esc(message)}</span>`; $('#toasts').append(el); setTimeout(() => el.remove(), duration); }
    fail(error) { console.error(error); this.toast(error.message || String(error), 'error', 7500); if (error.diagnostics?.length)
        this.ui.lastDiagnostics = error.diagnostics; }
    mutate(label, fn) { if (this.room) {
        if (this.room.role === 'reader') {
            this.toast('Seu acesso a esta sala é somente leitura.', 'info');
            return null;
        }
        try {
            const next = clone(this.p);
            const result = fn(next);
            assertProject(next);
            const effects = mutationEffects(this.p, next);
            if (!effects.length)
                return result;
            this.lastRoomMutation = this.executeCommand({ name: 'project.mutate', label, effects }, label);
            return result;
        }
        catch (error) {
            this.fail(error);
            return null;
        }
    } if (this.ui.presentation) {
        this.toast('A apresentação é somente leitura. Saia dela para editar.');
        return null;
    } try {
        return this.store.commit(label, fn);
    }
    catch (error) {
        this.fail(error);
        return null;
    } }
    executeCommand(input, label = '') { if (this.ui.presentation) {
        this.toast('A apresentação é somente leitura. Saia dela para editar.');
        return null;
    } if (this.room) {
        this.roomState = { ...this.roomState, state: 'saving' };
        this.renderStatus();
        return this.room.submit(input).then(result => {
            this.roomState = { ...this.roomState, state: 'ready', revision: result.revision };
            this.renderStatus();
            return result;
        }).catch(error => {
            this.roomState = { ...this.roomState, state: this.room.state };
            this.fail(error);
            this.renderStatus();
            return null;
        });
    } try {
        let execution = null;
        const prepared = applyCommand(this.p, input, { timestamp: new Date().toISOString() });
        this.store.commit(label || commandLabel(prepared.command), draft => {
            for (const key of Object.keys(draft))
                delete draft[key];
            Object.assign(draft, clone(prepared.nextProject));
            execution = prepared;
            return execution;
        });
        return execution;
    }
    catch (error) {
        this.fail(error);
        return null;
    } }
    async persist() { if (!this.local || this.local.blocked)
        return; try {
        this.local.save(this.p, this.source.kind);
        if(this.draftID&&!this.room&&!this.landingScope){
            localStorage.setItem('hx.last',this.draftID);localStorage.setItem('hx.date.'+this.draftID,String(Date.now()));
            localStorage.setItem('hx.title.'+this.draftID,this.p.meta.title);
        }
        this.lastSave = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        this.renderStatus();
    }
    catch (error) {
        this.fail(error);
    } }
    dimensions() { const r = $('#surface').getBoundingClientRect(); return { width: r.width || 1000, height: r.height || 650 }; }
    worldAt(clientX, clientY, z = 0) { const rect = $('#surface').getBoundingClientRect(); const point = { x: (clientX - rect.left - this.camera.x) / this.camera.zoom, y: (clientY - rect.top - this.camera.y) / this.camera.zoom }; return this.ui.projection === '3d' ? unproject3D(point, z) : point; }
    fit(box = null, alreadyProjected = false) {
        const {width,height}=this.dimensions(),sr=$('#surface').getBoundingClientRect();
        const scene=this.scene?.project===this.p?this.scene:prepareScene(this.p),is3=this.ui.projection==='3d';
        let projected=box||scene.box;
        if(is3&&!alreadyProjected)projected=box?bounds([{x:box.x,y:box.y},{x:box.x+box.width,y:box.y},{x:box.x+box.width,y:box.y+box.height},{x:box.x,y:box.y+box.height}].flatMap(p=>[0,Math.max(...scene.cells.map(c=>semanticHeight(scene,c)),16)].map(z=>project3D(p,z))),20):projectedSceneBounds(scene,this.routes||[]);
        let left=width<500?16:28,right=width-left,top=26,bottom=height-26;
        const visible=el=>el&&!el.hidden&&getComputedStyle(el).display!=='none';
        const inspector=$('#inspector');
        if(visible(inspector)){
            const r=inspector.getBoundingClientRect();
            if(r.width>width*.82&&r.y>sr.y+height*.2)bottom=Math.min(bottom,r.y-sr.y-16);
            else if(r.x<sr.x+width*.25)left=Math.max(left,r.right-sr.x+20);
            else right=Math.min(right,r.x-sr.x-20);
        }
        for(const selector of ['.toolbelt','.zoom-controls']){
            const el=$(selector);if(visible(el)){const r=el.getBoundingClientRect();if(r.right>sr.x+left&&r.x<sr.x+right)bottom=Math.min(bottom,r.y-sr.y-14);}
        }
        if(is3)for(const selector of ['.camera-controls','.focus-3d-label']){
            const el=$(selector);if(visible(el)){const r=el.getBoundingClientRect();top=Math.max(top,r.bottom-sr.y+14);}
        }
        const w=Math.max(80,right-left),h=Math.max(70,bottom-top);
        this.camera.zoom=clamp(Math.min(w/Math.max(1,projected.width),h/Math.max(1,projected.height)),.035,1.5);
        this.camera.x=left+w/2-(projected.x+projected.width/2)*this.camera.zoom;
        this.camera.y=top+h/2-(projected.y+projected.height/2)*this.camera.zoom;
        this.renderMap();
    }
    focusEntity(type, id) { const scene = prepareScene(this.p); let box;
        if(this.ui.projection==='3d'){
            const item=getEntity(this.p,type,id);if(!item)return;
            let cells=[],groups=[];
            if(type==='hex'){const c=scene.cellMap.get(id),g=scene.groupMap.get(c?.clusterId);cells=g?.cells||[c];groups=g?[g.id]:[];if(innerWidth<960)this.ui.focusGroup=g?.id||null;}
            else if(type==='cluster'){const g=scene.groupMap.get(id);cells=g?.cells||[];groups=[id];if(innerWidth<960)this.ui.focusGroup=id;}
            else if(type==='relation'){this.ui.focusGroup=null;for(const ep of [item.from,item.to]){if(ep.type==='hex')cells.push(scene.cellMap.get(ep.id));else{const g=scene.groupMap.get(ep.id);cells.push(...(g?.cells||[]));groups.push(ep.id);}}}
            else {const a=scene.annotations.find(a=>a.id===id),pt=project3D(a);this.fit({x:pt.x-16,y:pt.y-20,width:a.width+32,height:a.box.height+40},true);return;}
            cells=cells.filter(Boolean);const points=cells.flatMap(c=>[0,semanticHeight(scene,c)].flatMap(z=>hexPoints(c.px,c.py).map(p=>project3D(p,z))));
            const layout=editorial3D(scene,this.routes||[],this.ui.focusGroup);
            for(const id of groups){const t=layout.titles.get(id);if(t)points.push(...rectPoints(t.box));}
            this.fit(bounds(points,16),true);return;
        }
 const entity = getEntity(this.p, type, id); if (!entity)
        return; if (type === 'hex') {
        const c = scene.cellMap.get(id);
        const group = scene.groupMap.get(c.clusterId);
        box = this.ui.projection === '3d' && group ? bounds(group.cells.flatMap(c => hexPoints(c.px, c.py)), 75) : { x: c.px - 175, y: c.py - 155, width: 350, height: 310 };
        if (this.ui.projection === '3d' && innerWidth < 960)
            this.ui.focusGroup = c.clusterId || null;
    }
    else if (type === 'cluster') {
        const g = scene.groupMap.get(id);
        box = bounds([...g.cells.flatMap(c => hexPoints(c.px, c.py)), ...scene.titles.filter(t=>t.id===id).flatMap(t=>rectPoints(t.box))], 55);
        if (this.ui.projection === '3d' && innerWidth < 960)
            this.ui.focusGroup = id;
    }
    else if (type === 'relation') {
        const ids = [];
        for (const ep of [entity.from, entity.to])
            if (ep.type === 'hex')
                ids.push(ep.id);
            else
                ids.push(...members(this.p, ep.id).map(n => n.id));
        box = bounds(ids.map(id => scene.cellMap.get(id)).filter(Boolean).flatMap(c => hexPoints(c.px, c.py)), 80);
        this.ui.focusGroup = null;
    }
    else {
        const a = scene.annotations.find(a => a.id === id);
        box = { x: a.x - 100, y: a.y - 110, width: a.width + 200, height: a.box.height + 200 };
    } this.fit(box); }
    zoom(factor, x = null, y = null) { const { width, height } = this.dimensions(); x ??= width / 2; y ??= height / 2; const old = this.camera.zoom, next = clamp(old * factor, .035, 3); this.camera.x = x - (x - this.camera.x) * next / old; this.camera.y = y - (y - this.camera.y) * next / old; this.camera.zoom = next; this.renderMap(); }
    scheduleMapRender(){if(this.mapFrame)return;this.mapFrame=requestAnimationFrame(()=>{this.mapFrame=null;this.renderMap();});}
    lockForNotes(ids = []) { return this.roomLocks.find(lock => ids.some(id => lock.resources.includes(`note:${id}`))) || null; }
    lockMap() { const result = new Map(); for (const lock of this.roomLocks) for (const resource of lock.resources) if (resource.startsWith('note:')) result.set(resource.slice(5), lock); return result; }
    setRemoteDrags(previews) {
        const previous = new Set(this.remoteDrags.map(preview => preview.leaseId));
        const next = previews.filter(preview => preview.actorId !== this.room?.actorId);
        const started = next.find(preview => !previous.has(preview.leaseId));
        const countChanged = next.length !== this.remoteDrags.length;
        this.remoteDrags = next;
        this.drawTransient();
        if (countChanged)
            this.renderStatus();
        if (started)
            this.announce(`${started.displayName} está movendo ${started.ids.length > 1 ? `${started.ids.length} ideias` : 'uma ideia'}.`);
    }
    publishDragPreview(d) {
        if (!this.room || !d?.leaseAcquired || !d.moved || d.kind !== 'cells' || !d.currentWorld)
            return;
        let movement;
        if (this.v.grammar === 'axes') {
            const reference = d.id && getNote(this.p, d.id) ? d.id : d.ids[0];
            const original = axisPosition(this.p, getNote(this.p, reference));
            movement = { kind: 'axes', x: (d.axes?.x ?? original.x) - original.x, y: (d.axes?.y ?? original.y) - original.y };
        }
        else
            movement = { kind: 'axial', q: d.delta?.q || 0, r: d.delta?.r || 0 };
        this.room.updateDragPreview({ viewId: this.v.id, projection: this.ui.projection, ids: d.ids, movement });
    }
    renderMap() {
        const surface=$('#surface'); if(!surface)return;
        const focus=document.activeElement;
        const entity=focus?.closest?.('#map-svg [data-entity]');
        const focusRef=entity?{type:entity.dataset.entity,id:entity.dataset.id}:null;
        surface.dataset.tool=this.ui.presentation?'move':this.ui.tool;
        surface.dataset.projection=this.ui.projection;
        document.body.classList.toggle('is-connecting', this.ui.tool === 'connect');
        surface.classList.toggle('is-orbiting',this.ui.orbit);
        surface.classList.toggle('is-dragging',Boolean(this.ui.drag?.moved));
        const scene=this.scene?.project===this.p && this.scene.view === this.v ? this.scene : prepareScene(this.p); this.scene=scene;
        const {width,height}=this.dimensions(),is3=this.ui.projection==='3d';
        const routeKey=this.p.relations.length>800?JSON.stringify([this.ui.selected,this.ui.selection,this.ui.focusGroup]):'all';
        if(this.routeScene!==scene||this.routeSelection!==routeKey) {
            let relations=this.p.relations;
            if(relations.length>800) relations=relations.filter(r=>r.id===this.ui.selection?.id||[r.from.id,r.to.id].some(id=>this.ui.selected.includes(id)||id===this.ui.selection?.id)||r.from.type==='cluster'||r.to.type==='cluster').slice(0,800);
            this.completeRoutes=routeRelations(scene,relations,this.routeCache);this.routeScene=scene;this.routeSelection=routeKey;
        }
        const transient=this.ui.drag?.moved?this.ui.drag:this.ui.pending?.drag;
        const {html,routes}=sceneSVG(scene,{selected:this.ui.selected,selection:this.ui.selection,connection:this.ui.connection,projection:this.ui.projection,zoom:this.camera.zoom,interactive:true,routeCache:this.routeCache,focusGroup:this.ui.focusGroup,previewIds:!is3?(transient?.ids||[]):[],routes:this.completeRoutes,locks:this.lockMap()});
        this.routes=routes;
        const glcanvas=$('#gl-canvas');
        if(is3) {
            glcanvas.hidden=false;
            if(!this.graphic)this.graphic=new WebGLSurface(glcanvas,message=>this.fallback2D(message));
            this.graphic.draw(scene,this.camera,width,height,this.ui.selected,{routes,selection:this.ui.selection,connection:this.ui.connection,focusGroup:this.ui.focusGroup,transient,invalid:Boolean(this.targetConflict(transient))});
        } else {glcanvas.hidden=true;this.graphic?.dispose();this.graphic=null;}
        const grid={x:(-this.camera.x-200)/this.camera.zoom,y:(-this.camera.y-200)/this.camera.zoom,width:(width+400)/this.camera.zoom,height:(height+400)/this.camera.zoom};
        $('#map-svg').innerHTML=`${svgDefs()}<g id="world" transform="translate(${this.camera.x},${this.camera.y}) scale(${this.camera.zoom})">${!is3&&this.v.preferences.grid?`<rect x="${grid.x}" y="${grid.y}" width="${grid.width}" height="${grid.height}" fill="url(#grid-dots)" pointer-events="none"/>`:''}${html}<g id="transient-layer" pointer-events="none"></g></g>`;
        $('#map-svg').setAttribute('viewBox',`0 0 ${width} ${height}`);
        this.renderOverlays();this.drawTransient();this.renderCameraControls();this.hideHover();
        if(focusRef)$$('#map-svg [data-entity]').find(el=>el.dataset.entity===focusRef.type&&el.dataset.id===focusRef.id)?.focus({preventScroll:true});
        const z=$('#zoom-value');if(z)z.textContent=Math.round(this.camera.zoom*100)+'%';
    }
    renderCameraControls() {
        const root=$('#scene-controls'); if(!root)return;
        if(this.ui.projection!=='3d'){root.innerHTML='';return;}
        const focus=document.activeElement,keep=focus?.closest('#scene-controls')?.contains(focus)?focus?.dataset.action:null;
        const compact=innerWidth<=760;
        const degree=Math.round(90-CAMERA.tilt*180/Math.PI);
        root.innerHTML=`<div class="camera-controls" role="group" aria-label="Câmera 3D, sem alterar o mapa"><button type="button" data-action="camera-toggle" aria-expanded="${this.ui.cameraOpen}" aria-controls="camera-details">${icon('cube',15)}<span>Câmera</span><span class="camera-angle">${degree}°</span>${icon('down',12)}</button>${!compact?`<span class="camera-separator"></span><button type="button" data-action="camera-left" title="Girar para a esquerda ([)" aria-label="Girar câmera para a esquerda">↶</button><button type="button" data-action="camera-right" title="Girar para a direita (])" aria-label="Girar câmera para a direita">↷</button>`:''}<button type="button" data-action="orbit" aria-pressed="${this.ui.orbit}" title="Girar a câmera ao arrastar (R)">Girar <kbd>R</kbd></button>${this.ui.cameraOpen?`<div id="camera-details" class="camera-details"><div class="eyebrow">Outro ângulo do mapa</div><div class="camera-presets">${btn('camera-atlas', 'Padrão','','small')}${btn('camera-table','Mesa','','small')}${btn('camera-top','De cima','','small')}</div>${compact?`<div class="camera-yaw">${btn('camera-left','↶ Esquerda','','small')}${btn('camera-right','Direita ↷','','small')}</div>`:''}<div class="camera-tilt">${btn('camera-up','Mais de cima','','small')}<span>${degree}°</span>${btn('camera-down','Mais rasante','','small')}</div><p>Arraste em <strong>Girar</strong> para mudar o ângulo. A roda aproxima. Nenhuma dessas ações altera o mapa.</p><div class="camera-material">${this.v.preferences.heightField?'Altura associada a um campo.':'Peças de espessura uniforme. Altura não indica importância.'}</div></div>`:''}</div>`;
        if(keep)root.querySelector(`[data-action="${keep}"]`)?.focus({preventScroll:true});
    }
    adjustCamera(values,preset=false) {
        this.cancelTransient(false);
        const {width,height}=this.dimensions(),center=unproject3D({x:(width/2-this.camera.x)/this.camera.zoom,y:(height/2-this.camera.y)/this.camera.zoom});
        setCamera3D(values);
        const p=project3D(center);this.camera.x=width/2-p.x*this.camera.zoom;this.camera.y=height/2-p.y*this.camera.zoom;
        if(preset)this.fit();else this.renderMap();
    }
    hideHover(){const el=$('#hover-note');if(el)el.hidden=true;}
    hoverNote(e) {
        if(this.ui.drag||this.ui.pending||this.ui.tool!=='move'||this.camera.zoom>.85){this.hideHover();return;}
        const g=e.target.closest?.('[data-entity="hex"]');if(!g){this.hideHover();return;}
        const n=getNote(this.p,g.dataset.id);if(!n)return;
        const el=$('#hover-note'),sr=$('#surface').getBoundingClientRect(),r=g.getBoundingClientRect();
        const x=Number.isFinite(e.clientX)?e.clientX:r.x+r.width/2,y=Number.isFinite(e.clientY)?e.clientY:r.y+r.height/2;
        const excerpt = String(n.body || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`~\[\]()!-]/g, ' ').replace(/\s+/g, ' ').trim();
        const preview = n.summary || excerpt.slice(0, 220);
        el.innerHTML=`<span class="eyebrow">${esc(getCluster(this.p,this.p.memberships[n.id])?.title||'Sem grupo')}</span><strong>${esc(n.title)}</strong>${preview?`<p>${esc(preview)}</p>`:''}<small>Clique para selecionar · abra Nota para ler</small>`;
        el.hidden=false;el.style.left=Math.max(12,Math.min(sr.width-el.offsetWidth-12,x-sr.left+18))+'px';el.style.top=Math.max(12,Math.min(sr.height-el.offsetHeight-12,y-sr.top+15))+'px';
    }
    renderOverlays() { const v = this.v; const overlays = $('#canvas-overlays'); overlays.innerHTML = `<div class="map-note"><span class="tiny-line"></span>${esc(v.title)}${this.p['x-demo'] ? ' · mapa demonstrativo' : ''}</div>${this.ui.selected.length > 1 && this.ui.selection?.type !== 'relation' && !this.ui.presentation ? `<div class="selection-bar"><strong>${this.ui.selected.length} ideias selecionadas</strong>${btn('group-selection', 'Formar grupo', 'hex', 'small secondary')}${btn('clear-selection', 'Limpar', 'close', 'small')}</div>` : ''}${this.ui.pending ? `<div class="pending-banner ${this.targetConflict()?'is-conflict':''}" role="region" aria-live="polite" aria-label="Confirmação de operação em 3D"><div class="eyebrow">Prévia segura · nada foi alterado</div><h3>${esc(this.ui.pending.title || 'Confirmar movimento')}</h3><p>${esc(this.targetConflict() || this.ui.pending.description || 'A origem permanece preservada até você confirmar o destino.')}</p><div class="actions">${btn('cancel-pending', 'Cancelar · Esc', '', 'secondary')}${btn('confirm-pending', 'Confirmar', 'check', 'primary', `id="confirm-pending" ${this.targetConflict()?'disabled aria-disabled="true"':''}`)}</div></div>` : ''}${this.ui.drag?.moved ? `<div class="drag-hint" role="status">${esc(this.dragDescription())}</div>` : ''}${!this.p.notes.length && !this.p.annotations.length ? `<div class="empty-state"><div class="empty-content"><div class="empty-symbol">${emptyThumb()}</div><div class="eyebrow" style="margin-bottom:15px">Uma primeira ideia, muitas possibilidades</div><h2>${this.ui.tool === 'create' ? 'Escolha um lugar<br>para começar.' : 'O próximo mapa<br>começa aqui.'}</h2><p>${this.ui.tool === 'create' ? 'Clique em qualquer espaço vazio do papel. Depois, dê um título e desenvolva sua primeira nota.' : 'Uma ideia, um trecho de pesquisa, uma nota de campo. Dê a ela um lugar e descubra as ligações.'}</p>${this.ui.tool === 'create' ? btn('tool', 'Voltar a mover', 'move', 'secondary', 'data-tool="move"') : btn('empty-create', 'Criar a primeira ideia', 'plus', 'primary')}<div class="fine-print">${btn('import-markdown', 'Ou traga seus arquivos Markdown', '', 'text-btn')}</div></div></div>` : ''}${v.grammar === 'axes' ? `<div class="group-key" role="group" aria-label="Chave editorial de grupos">${this.p.clusters.map(c => `<button data-action="entity" data-type="cluster" data-id="${esc(c.id)}"><i style="background:${c.color}"></i>${esc(c.title)}</button>`).join('')}</div>` : ''}${this.ui.projection === '3d' && this.ui.focusGroup ? `<div class="focus-3d-label" aria-label="Grupo em foco">${icon('eye', 13)}<span class="focus-name">${esc(getCluster(this.p, this.ui.focusGroup)?.title)}</span> ${btn('clear-focus', 'Ver tudo', '', 'small')}</div>` : ''}${this.ui.projection === '3d' && v.preferences.heightField ? `<div class="height-key"><strong>Altura = ${esc(this.p.fieldDefs.find(f => f.key === v.preferences.heightField)?.label || v.preferences.heightField)}</strong>Escala: ${heightDomain(this.scene).min} a ${heightDomain(this.scene).max}. Sem valor: espessura básica uniforme.</div>` : ''}`; }
    fallback2D(message) { if (this.ui.projection !== '3d')
        return; this.cancelTransient(false); this.graphic?.dispose(); this.graphic = null;const lostCanvas=$('#gl-canvas');if(lostCanvas?.getContext('webgl')?.isContextLost())lostCanvas.replaceWith(lostCanvas.cloneNode(false)); this.ui.projection = '2d'; try { localStorage.setItem('hexmap-view-mode', '2d'); } catch {} this.ui.orbit=false; this.ui.cameraOpen=false; this.ui.focusGroup = null; this.renderMapbar(); this.renderMap(); this.fit(); this.toast(message, 'error', 7500); }
    setProjection(mode) { if(mode==='3d'&&matchMedia('(forced-colors: active)').matches){this.toast('Em alto contraste, usamos a leitura 2D completa para preservar os contornos e textos.');return;} if (mode === this.ui.projection)
        return; if (!['2d', '3d'].includes(mode))
        return; this.cancelTransient(false); this.ui.projection = mode; try { localStorage.setItem('hexmap-view-mode', mode); } catch {} this.ui.orbit=false; this.ui.focusGroup = null; if (mode === '3d' && innerWidth < 760) {
        const selected = this.ui.selection;
        this.ui.focusGroup = selected?.type === 'cluster' ? selected.id : selected?.type === 'hex' ? this.p.memberships[selected.id] : this.p.clusters[0]?.id || null;
    } this.renderMapbar(); this.renderMap(); if (this.ui.focusGroup)
        this.focusEntity('cluster', this.ui.focusGroup);
    else
        this.fit(); this.announce(`Projeção ${mode.toUpperCase()}. Conteúdo e histórico preservados.`); }
    setTool(tool) { if (this.ui.presentation)
        return; if (!TOOLS[tool])
        return; this.stashInspectorDraft({ announce: this.editingDirty }); if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; this.renderInspector(); } this.cancelTransient(false); this.ui.connection = null; this.ui.connectionTarget = null; this.connectionCursor = null; this.ui.tool = tool; this.ui.orbit=false;
        this.ui.connectionScope = 'auto';
        if (tool === 'connect' && this.ui.selection &&
            (this.ui.selection.type === 'cluster' || (this.ui.selection.type === 'hex' && this.ui.selected.length === 1))) {
            this.renderTools();
            return this.connectClick(this.ui.selection);
        }
         this.renderTools(); this.renderMap(); this.renderStatus(); this.announce(`${TOOLS[tool].label}. ${tool === 'connect' ? 'Selecione a origem e depois o destino.' : tool === 'create' ? 'Clique em um lugar vazio.' : ''}`); }
    cancelTransient(notify = true) { const had = Boolean(this.ui.pending || this.ui.drag?.moved); const heldRoomLease = Boolean(this.ui.pending?.drag?.roomLease || this.ui.drag?.roomLease); this.ui.pending = null; this.ui.drag = null; this.ui.pinch = null; this.pointers.clear(); if (heldRoomLease && this.room)
        void this.room.endEdit(); if ($('#surface')) {
        $('#surface').classList.remove('is-dragging');
        $('#surface').classList.remove('is-selecting');
    } if ($('#transient-layer'))
        $('#transient-layer').innerHTML = ''; if ($('#canvas-overlays'))
        this.renderOverlays(); if(had && this.ui.projection==='3d')this.renderMap(); if (had && notify)
        this.announce('Operação transitória cancelada. Nenhuma alteração foi aplicada.'); }
    targetConflict(d=this.ui.pending?.drag||this.ui.drag) {
        if(!d||d.kind!=='cells'||this.v.grammar==='axes'||!d.delta)return '';
        const moving=new Set(d.ids),occupied=new Map(this.scene.cells.filter(c=>!moving.has(c.id)).map(c=>[`${c.q},${c.r}`,c]));
        for(const id of moving){const c=this.scene.cellMap.get(id);if(!c)continue;const collision=occupied.get(`${c.q+d.delta.q},${c.r+d.delta.r}`);if(collision)return `Destino ocupado por “${collision.title}”. Escolha uma posição vazia; a origem foi preservada.`;}
        return '';
    }
    marqueeIds(d) { const surface = $('#surface'), rect = surface?.getBoundingClientRect(); if (!rect || !d)
        return []; const left = Math.min(d.startX, d.currentX ?? d.startX), right = Math.max(d.startX, d.currentX ?? d.startX), top = Math.min(d.startY, d.currentY ?? d.startY), bottom = Math.max(d.startY, d.currentY ?? d.startY); return this.scene.cells.filter(c => !this.ui.focusGroup || c.clusterId === this.ui.focusGroup || this.ui.selected.includes(c.id)).filter(c => { const z = this.ui.projection === '3d' ? semanticHeight(this.scene, c) : 0, pt = this.ui.projection === '3d' ? project3D({ x: c.px, y: c.py }, z) : { x: c.px, y: c.py }, x = rect.left + this.camera.x + pt.x * this.camera.zoom, y = rect.top + this.camera.y + pt.y * this.camera.zoom; return x >= left && x <= right && y >= top && y <= bottom; }).map(c => c.id); }
    finishMarquee(d) { const hits = d.marqueeIds?.length ? d.marqueeIds : this.marqueeIds(d), next = d.shift ? [...new Set([...(d.baseSelected || []), ...hits])] : [...hits]; this.ui.selected = next; this.ui.selection = next.length ? { type: 'hex', id: next[0] } : null; this.ui.inspectorOpen = false; this.ui.editing = false; this.renderInspector(); this.renderSidebar(); this.renderMap(); this.renderStatus(); this.room?.updatePresence(this.ui.selected, this.v.id, this.ui.projection); this.announce(next.length ? `${next.length} ideia(s) selecionadas por área.` : 'Nenhuma ideia na área selecionada.'); }
    dragDescription() { const d = this.ui.drag; if (!d)
        return ''; if(d.kind==='orbit') return 'Girando a câmera. As ideias permanecem no lugar.'; if(this.targetConflict(d))return this.targetConflict(d); if (d.kind === 'marquee')
        return `${d.marqueeIds?.length || 0} ideia(s) na área · solte para selecionar${d.shift ? ' e adicionar' : ''}.`; if (d.kind === 'pan')
        return 'Movendo o mapa.'; if (d.kind === 'route')
        return 'Prévia do traçado · solte para aplicar. Escape cancela.'; if (d.kind === 'resize')
        return `Largura da anotação: ${Math.round(d.newWidth || d.width)} px`; if (d.kind === 'annotation')
        return 'Posicionando texto livre. Escape cancela.'; if (d.kind === 'title')
        return 'Posição editorial do título. Escape cancela.'; if (this.v.grammar === 'axes')
        return `X ${Math.round((d.axes?.x ?? 0) * 100)}% · Y ${Math.round((d.axes?.y ?? 0) * 100)}%${this.ui.projection === '3d' ? ' · prévia sem alterações' : ''}`; return `${d.ids?.length || 1} ideia(s) · deslocamento q ${d.delta?.q || 0}, r ${d.delta?.r || 0} · solte para mover${this.membershipHint(d)}`; }
    pointerDown(e) { if (e.button !== 0 && e.button !== 1)
        return; if (e.target.closest('button,input,textarea,select,.empty-content,.pending-banner,.selection-bar'))
        return; if (this.ui.pending) {
        this.toast('Confirme ou cancele a prévia antes de iniciar outro movimento.');
        return;
    } const surface = $('#surface'); surface.focus({ preventScroll: true }); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.ui.drag = null;
        this.ui.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.camera.zoom };
        return;
    } if (this.pointers.size > 2)
        return; e.preventDefault(); try {
        surface.setPointerCapture(e.pointerId);
    }
    catch { } const world = this.worldAt(e.clientX, e.clientY), handle = e.target.closest('[data-handle]'), entity = e.target.closest('[data-entity]'), canMarquee = !this.ui.presentation && this.ui.tool === 'move' && e.button === 0 && this.ui.space && e.pointerType !== 'touch' && !this.ui.orbit; let kind = canMarquee ? 'marquee' : 'pan', ids = []; const data = { startX: e.clientX, startY: e.clientY, currentX: e.clientX, currentY: e.clientY, startWorld: world, currentWorld: world, startCamera: { ...this.camera }, moved: false, pointerId: e.pointerId, pointerType: e.pointerType || 'mouse', shift: e.shiftKey, baseSelected: [...this.ui.selected], marqueeIds: [], clickEntity: entity ? { type: entity.dataset.entity, id: entity.dataset.id } : null }; if (!this.ui.presentation && !this.ui.space && e.button !== 1) {
        if (handle) {
            const id = handle.dataset.id;
            if (handle.dataset.handle === 'route') {
                kind = 'route';
                data.id = id;
                if(this.ui.projection==='3d'){const route=this.routes.find(r=>r.id===id);data.baseZ=route?relationHeight(this.scene,route,.5):0;data.startWorld=this.worldAt(e.clientX,e.clientY,data.baseZ);}
            }
            else {
                kind = 'resize';
                data.id = id;
                data.width = getEntity(this.p, 'annotation', id).width;
            }
        }
        else if (entity && this.ui.tool === 'move') {
            const type = entity.dataset.entity, id = entity.dataset.id;
            data.id = id;
            data.entityType = type;
            if (type === 'hex') {
                kind = 'cells';
                ids = this.ui.selection?.type === 'hex' && this.ui.selected.includes(id) ? [...this.ui.selected] : [id];
            }
            else if (type === 'cluster') {
                if (e.altKey && entity.classList.contains('cluster-heading')) {
                    kind = 'title';
                    data.titleBox = this.scene.titles.find(t => t.id === id)?.box;
                    if(this.ui.projection==='3d'){const text=entity.querySelector('text'),pt=unproject3D({x:Number(text.getAttribute('x')),y:Number(text.getAttribute('y'))});data.titleBox={...data.titleBox,x:pt.x,y:pt.y-32};}
                }
                else {
                    kind = 'cells';
                    ids = members(this.p, id).map(n => n.id);
                }
            }
            else if (type === 'annotation') {
                kind = 'annotation';
                data.annotation = this.scene.annotations.find(a => a.id === id);
            }
            else
                kind = 'click';
        }
        else if (this.ui.tool !== 'move')
            kind = 'click';
    } if(this.ui.orbit&&this.ui.projection==='3d'&&!this.ui.space){kind='orbit';data.camera3D={...CAMERA};data.pivot=unproject3D({x:(this.dimensions().width/2-this.camera.x)/this.camera.zoom,y:(this.dimensions().height/2-this.camera.y)/this.camera.zoom});} data.kind = kind; data.ids = ids; if (kind === 'cells' && this.room) {
        const locked = this.lockForNotes(ids);
        if (locked) {
            data.kind = 'locked';
            data.lock = locked;
            data.lockWarned = true;
            this.toast(`“${locked.displayName}” está editando esta ideia.`, 'info');
            this.ui.drag = data;
            return;
        }
        // A quick activation needs no server lock. A held pointer still
        // announces intent to collaborators, even before it starts moving.
        data.lockDrag = () => {
            if (this.ui.drag !== data || data.roomLease) return;
            data.roomLease = true;
            data.leasePromise = this.room.beginEdit(ids.map(id => `note:${id}`)).then(() => {
                data.leaseAcquired = true;
                if (this.ui.drag === data && data.moved)
                    this.publishDragPreview(data);
                return true;
            }).catch(error => {
                data.leaseError = error;
                if (error.code !== 'EDIT_CANCELLED') {
                    if (this.ui.drag === data) {
                        this.ui.drag = null;
                        this.pointers.delete(e.pointerId);
                        this.renderMap();
                    }
                    this.fail(error);
                }
                return false;
            });
        };
        setTimeout(data.lockDrag, 160);
    } this.ui.drag = data; }
    pointerMove(e) { const pointer = this.pointers.get(e.pointerId); if (pointer) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
    } if (this.ui.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const factor = this.ui.pinch.zoom * distance / this.ui.pinch.distance / this.camera.zoom;
        const rect = $('#surface').getBoundingClientRect();
        this.zoom(factor, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        return;
    } const d = this.ui.drag; if (!d || d.pointerId !== e.pointerId)
        return; d.currentX = e.clientX; d.currentY = e.clientY; const distance = Math.hypot(e.clientX - d.startX, e.clientY - d.startY); if (distance < 5 && !d.moved)
        return;
        if (this.ui.tool === 'connect' && d.kind === 'click' && this.resolveConnectionEndpoint(d.clickEntity)) {
            if (!d.moved && !this.ui.connection) this.connectClick(d.clickEntity);
            d.moved = true;
            d.linking = true;
            return;
        }
        d.lockDrag?.();
        d.moved = true; if (d.kind === 'locked') { if (!d.lockWarned) { d.lockWarned = true; this.toast(`“${d.lock.displayName}” está editando esta ideia.`, 'info'); } return; } if(d.kind==='orbit'){setCamera3D({yaw:d.camera3D.yaw+(e.clientX-d.startX)*.005,tilt:d.camera3D.tilt-(e.clientY-d.startY)*.004});const pt=project3D(d.pivot),size=this.dimensions();this.camera.x=size.width/2-pt.x*this.camera.zoom;this.camera.y=size.height/2-pt.y*this.camera.zoom;this.scheduleMapRender();return;} d.currentWorld = this.worldAt(e.clientX, e.clientY, d.baseZ||0); if (d.kind === 'click' && !d.clickEntity) {
        d.kind = 'pan';
    } if (d.kind === 'marquee') {
        d.marqueeIds = this.marqueeIds(d);
        $('#surface').classList.add('is-selecting');
        this.renderOverlays();
        this.drawTransient();
        return;
    } if (d.kind === 'pan') {
        this.camera.x = d.startCamera.x + e.clientX - d.startX;
        this.camera.y = d.startCamera.y + e.clientY - d.startY;
        this.scheduleMapRender();
        return;
    } if (d.kind === 'cells') {
        const dx = d.currentWorld.x - d.startWorld.x, dy = d.currentWorld.y - d.startWorld.y;
        d.delta = pixelToAxial(dx, dy);
        if (this.v.grammar === 'axes') {
            const cell = this.scene.cellMap.get(d.id || d.ids[0]);
            d.axes = { x: clamp(.5 + (cell.px + dx) / 1280, 0, 1), y: clamp(.5 - (cell.py + dy) / 780, 0, 1) };
        }
    } if (d.kind === 'resize')
        d.newWidth = clamp(d.width + (this.ui.projection==='3d'?(e.clientX-d.startX)/this.camera.zoom:d.currentWorld.x-d.startWorld.x), 80, 2000); $('#surface').classList.add('is-dragging'); if(this.ui.projection==='3d'&&d.kind==='cells')this.scheduleMapRender();else{this.renderOverlays();this.drawTransient();} this.publishDragPreview(d); }
    async pointerUp(e) {
        this.pointers.delete(e.pointerId);
        if (this.ui.pinch) {
            if (this.pointers.size < 2)
                this.ui.pinch = null;
            this.ui.drag = null;
            return;
        }
        const d = this.ui.drag;
        if (!d || d.pointerId !== e.pointerId)
            return;
        this.ui.drag = null;
        try {
            $('#surface').releasePointerCapture(e.pointerId);
        }
        catch { }
        if (d.linking) {
            const target = this.connectionHit(e);
            if (target && this.ui.connection && this.ui.tool === 'connect') this.connectClick(target);
            else {
                this.ui.connectionTarget = null;
                this.connectionCursor = null;
                this.drawTransient();
            }
            return;
        }
        if (d.roomLease && d.moved && !await d.leasePromise)
            return;
        if (d.moved)
            this.publishDragPreview(d);
        if (!d.moved) {
            if (d.roomLease)
                await this.room.endEdit();
            if(d.kind==='orbit'){this.renderMap();return;}
            if (d.clickEntity) {
                if (this.ui.tool === 'connect' && !this.ui.presentation)
                    this.connectClick(d.clickEntity);
                else
                    this.select(d.clickEntity.type, d.clickEntity.id, { shift: e.shiftKey, focus: !e.shiftKey && d.clickEntity.type === 'cluster' && !this.ui.presentation, inspect: !e.shiftKey && (d.clickEntity.type === 'cluster' || this.isRepeatActivation('surface', d.clickEntity.type, d.clickEntity.id)) });
            }
            else if (!this.ui.presentation && (this.ui.tool === 'create' || this.ui.tool === 'annotate'))
                this.createAt(this.worldAt(e.clientX, e.clientY));
            else {
                this.clearSelection();
            }
            return;
        }
        if (d.kind === 'marquee') {
            $('#surface').classList.remove('is-selecting');
            this.finishMarquee(d);
            return;
        }
        if (d.kind === 'pan' || d.kind === 'click' || d.kind === 'orbit' || d.kind === 'locked') {
            this.renderMap();
            return;
        }
        let label = '', apply = null, after = null;
        const dx = d.currentWorld.x - d.startWorld.x, dy = d.currentWorld.y - d.startWorld.y;
        if (d.kind === 'cells') {
            if (this.v.grammar === 'axes') {
                label = 'Mover nos eixos';
                const reference = d.id && getNote(this.p, d.id) ? d.id : d.ids[0];
                const original = axisPosition(this.p, getNote(this.p, reference));
                const deltaX = d.axes.x - original.x, deltaY = d.axes.y - original.y;
                apply = () => this.executeCommand({ name: 'cells.moveAxes', viewId: this.v.id, ids: d.ids, delta: { x: deltaX, y: deltaY } }, label);
            }
            else {
                label = d.ids.length > 1 ? 'Mover conjunto' : 'Mover ideia';
                const titleDelta = d.entityType === 'cluster' && this.v.clusterStyles[d.id]?.title
                    ? axialToPixel(d.delta.q, d.delta.r)
                    : null;
                apply = () => this.executeCommand({
                    name: 'cells.move',
                    viewId: this.v.id,
                    ids: d.ids,
                    delta: d.delta || { q: 0, r: 0 },
                    autoGroup: d.entityType !== 'cluster' && this.v.preferences.autoGroup,
                    ...(titleDelta ? { clusterTitle: { id: d.id, delta: titleDelta } } : {}),
                }, label);
            }
            after = () => { this.stashInspectorDraft({ announce: this.editingDirty }); this.ui.inspectorOpen = false; this.ui.editing = false; this.ui.selected = d.ids; this.ui.selection = d.entityType === 'cluster' ? { type: 'cluster', id: d.id } : { type: 'hex', id: d.ids[0] }; this.renderInspector(); this.renderSidebar(); this.renderMap(); this.renderStatus(); };
        }
        else if (d.kind === 'route') {
            label = 'Ajustar traçado';
            apply = p => { const v = activeView(p); v.relationStyles[d.id] = { ...(v.relationStyles[d.id] || {}), routing: { mode: 'manual', handle: { x: d.currentWorld.x, y: d.currentWorld.y }, advance: .35, bend: .25 } }; };
        }
        else if (d.kind === 'annotation') {
            label = 'Mover anotação';
            apply = p => { const v = activeView(p); v.annotationPositions[d.id] = { x: d.annotation.x + dx, y: d.annotation.y + dy }; };
        }
        else if (d.kind === 'resize') {
            label = 'Redimensionar anotação';
            apply = p => { getEntity(p, 'annotation', d.id).width = Math.round(d.newWidth); };
        }
        else if (d.kind === 'title') {
            label = 'Posicionar título editorial';
            apply = p => { const v = activeView(p); v.clusterStyles[d.id] = { ...(v.clusterStyles[d.id] || {}), title: { x: d.titleBox.x + dx, y: d.titleBox.y + dy } }; };
        }
        if (!apply)
            return;
        const conflict = this.targetConflict(d);
        if (conflict) { if (d.roomLease) await this.room.endEdit(); this.renderMap(); this.toast(conflict, 'info'); return; }
        this.stashInspectorDraft({ announce: this.editingDirty });
        this.ui.inspectorOpen = false; this.ui.editing = false;
        try {
            const result = d.kind === 'cells' ? await apply() : this.mutate(label, p => { apply(p); return true; });
            if (result !== null) after?.();
        } finally {
            if (d.roomLease && this.room) await this.room.endEdit();
            this.renderInspector(); this.renderMap();
        }
    }
    drawTransient() {
        const layer = $('#transient-layer');
        if (!layer)
            return;
        const d = this.ui.drag?.moved ? this.ui.drag : this.ui.pending?.drag;
        let html = '';
        for (const el of $$('.is-connection-target, .is-drop-target', $('#map-svg'))) el.classList.remove('is-connection-target', 'is-drop-target');
        if (this.ui.tool === 'connect' && this.ui.connectionTarget) {
            const ep = this.ui.connectionTarget;
            const selector = ep.type === 'cluster' ? `[data-cluster="${CSS.escape(ep.id)}"]` : `[data-entity="hex"][data-id="${CSS.escape(ep.id)}"]`;
            $(selector, $('#map-svg'))?.classList.add('is-connection-target');
        }
        if (d?.kind === 'cells') {
            this.membershipHint(d);
            for (const group of new Set(Object.values(d.membershipTargets || {}).filter(Boolean))) $(`[data-cluster="${CSS.escape(group)}"]`, $('#map-svg'))?.classList.add('is-drop-target');
        }
        if (this.ui.connection && this.connectionCursor && this.ui.tool === 'connect') {
            const from = this.ui.connection, to = this.ui.connectionTarget;
            const guide = connectionGuide(this.scene, from, this.connectionCursor, to);
            if (guide) {
                const height = ep => ep?.type === 'hex' ? semanticHeight(this.scene, this.scene.cellMap.get(ep.id)) : 2.4;
                const points = guide.points.map((p, i) => this.ui.projection === '3d' ? project3D(p, height(from) + (height(to) - height(from)) * i / (guide.points.length - 1) + .8) : p);
                html += `<path class="connection-trace" d="${points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')}" fill="none" stroke="#327FCE" stroke-width="1.8" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/><circle cx="${points[0].x}" cy="${points[0].y}" r="4" fill="#FFFDF8" stroke="#327FCE"/><circle cx="${points.at(-1).x}" cy="${points.at(-1).y}" r="5" fill="#327FCE"/>`;
            }
        }
        const proj = p => this.ui.projection === '3d' ? project3D(p) : p;
        for (const preview of this.remoteDrags) {
            if (preview.viewId !== this.v.id)
                continue;
            const movement = preview.movement || {};
            if ((this.v.grammar === 'axes') !== (movement.kind === 'axes'))
                continue;
            const color = /^#[a-f0-9]{6}$/i.test(preview.color || '') ? preview.color : '#8D7759';
            for (const [index, id] of preview.ids.entries()) {
                const c = this.scene.cellMap.get(id);
                if (!c)
                    continue;
                const pt = movement.kind === 'axes'
                    ? { x: c.px + movement.x * 1280, y: c.py - movement.y * 780 }
                    : axialToPixel(c.q + movement.q, c.r + movement.r);
                const height = semanticHeight(this.scene, c);
                const from = this.ui.projection === '3d' ? project3D({ x: c.px, y: c.py }, height) : { x: c.px, y: c.py };
                const to = this.ui.projection === '3d' ? project3D(pt, height) : pt;
                const projectTile = point => this.ui.projection === '3d' ? project3D(point, height) : point;
                const label = `${preview.displayName} está movendo`;
                const labelScale = 1 / Math.max(.22, this.camera.zoom);
                html += `<g class="remote-drag-preview" data-preview-lease="${esc(preview.leaseId)}" data-preview-actor="${esc(preview.actorId)}" style="--collaborator:${color}"><path class="remote-drag-route" d="M${from.x},${from.y}L${to.x},${to.y}"/><polygon class="remote-drag-target" points="${pointString(hexPoints(pt.x, pt.y, this.ui.projection === '3d' ? TILE_TOP_RADIUS : HEX - 3).map(projectTile))}"/>${index === 0 ? `<g transform="translate(${to.x},${to.y}) scale(${labelScale})"><text class="remote-drag-label" x="0" y="${this.ui.projection === '3d' ? 28 : 22}" text-anchor="middle">${esc(label)}</text></g>` : ''}</g>`;
            }
        }
        if (this.ui.pending?.newPosition) {
            const np = this.ui.pending.newPosition;
            const pt = this.v.grammar === 'axes' ? np : axialToPixel(np.q, np.r);
            html += `<polygon points="${pointString(hexPoints(pt.x, pt.y, HEX - 3).map(proj))}" fill="#FFFDF8" fill-opacity=".8" stroke="#327FCE" stroke-width="2.5" stroke-dasharray="5 4"/>`;
        }
        if (d) {
            if (d.kind === 'marquee') {
                const surface = $('#surface').getBoundingClientRect();
                const a = { x: (d.startX - surface.left - this.camera.x) / this.camera.zoom, y: (d.startY - surface.top - this.camera.y) / this.camera.zoom };
                const b = { x: ((d.currentX ?? d.startX) - surface.left - this.camera.x) / this.camera.zoom, y: ((d.currentY ?? d.startY) - surface.top - this.camera.y) / this.camera.zoom };
                const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), width = Math.abs(b.x - a.x), height = Math.abs(b.y - a.y);
                html += `<rect class="marquee-selection-zone" x="${x}" y="${y}" width="${width}" height="${height}" rx="5"/>`;
                for (const id of d.marqueeIds || []) {
                    const c = this.scene.cellMap.get(id);
                    if (!c) continue;
                    const z = this.ui.projection === '3d' ? semanticHeight(this.scene, c) : 0;
                    const points = hexPoints(c.px, c.py, this.ui.projection === '3d' ? TILE_TOP_RADIUS : HEX - 3).map(point => this.ui.projection === '3d' ? project3D(point, z) : point);
                    html += `<polygon class="marquee-selection-hit" points="${pointString(points)}"/>`;
                }
            }
            else if (d.kind === 'cells') {
                for (const id of d.ids) {
                    const c = this.scene.cellMap.get(id);
                    if (!c)
                        continue;
                    let pt;
                    if (this.v.grammar === 'axes') {
                        const dx = d.currentWorld.x - d.startWorld.x, dy = d.currentWorld.y - d.startWorld.y;
                        pt = { x: c.px + dx, y: c.py + dy };
                    }
                    else
                        pt = axialToPixel(c.q + (d.delta?.q || 0), c.r + (d.delta?.r || 0));
                    const from = this.ui.projection === '3d' ? project3D({ x: c.px, y: c.py }, semanticHeight(this.scene, c)) : proj({ x: c.px, y: c.py }), to = this.ui.projection === '3d' ? project3D(pt, semanticHeight(this.scene, c)) : proj(pt);
                    const projectTile = p => this.ui.projection === '3d' ? project3D(p, semanticHeight(this.scene, c)) : p;
                    html += `<path d="M${from.x},${from.y}L${to.x},${to.y}" stroke="#327FCE" stroke-opacity=".55" stroke-dasharray="3 6" stroke-width="1.3"/><polygon points="${pointString(hexPoints(pt.x, pt.y, this.ui.projection === '3d' ? TILE_TOP_RADIUS : HEX - 3).map(projectTile))}" fill="${this.ui.projection === '3d' ? 'none' : '#EAF2F8'}" fill-opacity=".82" stroke="#327FCE" stroke-width="2.2" stroke-dasharray="5 3"/><text x="${to.x}" y="${to.y + (this.ui.projection === '3d' ? 48 : 4)}" text-anchor="middle" fill="#327FCE" font-size="12" font-family="system-ui">${this.targetConflict(d)?'Ocupado · nada foi alterado':'Destino'}</text>`;
                }
            }
            else if (d.kind === 'route') {
                const relation=this.p.relations.find(r=>r.id===d.id);
                if(relation){
                    const draftView={...this.v,relationStyles:{...this.v.relationStyles,[d.id]:{...this.v.relationStyles[d.id],routing:{mode:'manual',handle:{x:d.currentWorld.x,y:d.currentWorld.y},advance:.35,bend:.25}}}};
                    const route=routeRelations({...this.scene,view:draftView},[relation])[0];
                    const points=route.points.map((p,i)=>this.ui.projection==='3d'?project3D(p,relationHeight(this.scene,route,i/(route.points.length-1))):p);
                    const pt=this.ui.projection==='3d'?project3D(d.currentWorld,relationHeight(this.scene,route,.5)):d.currentWorld;
                    html+=`<path d="${points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')}" fill="none" stroke="#327FCE" stroke-width="2" stroke-dasharray="4 5"/><rect x="${pt.x-8}" y="${pt.y-8}" width="16" height="16" rx="3" fill="#FFFDF8" stroke="#327FCE" stroke-width="2"/>`;
                }
            }
            else if (d.kind === 'annotation' || d.kind === 'title' || d.kind === 'resize') {
                const original = d.annotation || { x: d.titleBox?.x || 0, y: d.titleBox?.y || 0 };
                let pos = { x: original.x + d.currentWorld.x - d.startWorld.x, y: original.y + d.currentWorld.y - d.startWorld.y };
                if (d.kind === 'resize') {
                    const a = this.scene.annotations.find(a => a.id === d.id);
                    pos = { x: a.x, y: a.y };
                }
                const pt = proj(pos);
                html += `<rect x="${pt.x - 5}" y="${pt.y - 5}" width="${d.newWidth || d.annotation?.width || d.titleBox?.width || 250}" height="${d.annotation?.box.height || d.titleBox?.height || 90}" fill="#FFFDF8" fill-opacity=".65" stroke="#327FCE" stroke-dasharray="5 4" stroke-width="2"/>`;
            }
        }
        layer.innerHTML = html;
    }
    createAt(point) {
        if (this.ui.presentation)
            return;
        const tool = this.ui.tool;
        const pos = pixelToAxial(point.x, point.y);
        const exists = this.p.notes.some(n => { const a = cellPosition(this.p, n.id); return a.q === pos.q && a.r === pos.r; });
        if (tool === 'create' && this.v.grammar !== 'axes' && exists) {
            this.toast('Este lugar já tem uma ideia. Escolha uma posição vazia.', 'error');
            return;
        }
        const apply = () => {
            let created;
            this.mutate(tool === 'create' ? 'Criar ideia' : 'Criar texto livre', p => {
                if (tool === 'create') {
                    created = createNote(p, { title: 'Nova ideia', q: pos.q, r: pos.r, x: clamp(.5 + point.x / 1280, 0, 1), y: clamp(.5 - point.y / 780, 0, 1) });
                    if (activeView(p).preferences.autoGroup && activeView(p).grammar !== 'axes') { const group = membershipTargets(p, [created.id])[created.id]; if (group) p.memberships[created.id] = group; }
                }
                else
                    created = createAnnotation(p, { title: 'Nota à margem', body: '', x: point.x, y: point.y });
            });
            if (created) {
                this.ui.tool = 'move';
                this.select(tool === 'create' ? 'hex' : 'annotation', created.id, { inspect: true });
                this.ui.editing = true;
                this.ui.editorMode = 'edit';
                this.renderTools();
                this.renderInspector();
                requestAnimationFrame(() => $('#content-title')?.focus());
            }
        };
        apply();
    }
    resolveConnectionEndpoint(ep) {
        if (!ep || !['hex', 'cluster'].includes(ep.type)) return null;
        if (this.ui.connectionScope === 'cluster' && ep.type === 'hex') {
            const id = this.p.memberships[ep.id]; return id ? { type: 'cluster', id } : null;
        }
        if (this.ui.connectionScope === 'hex' && ep.type !== 'hex') return null;
        return { type: ep.type, id: ep.id };
    }
    connectionHit(e) {
        const node = document.elementFromPoint(e.clientX,e.clientY)?.closest('#map-svg [data-entity]');
        return node && this.resolveConnectionEndpoint({type:node.dataset.entity,id:node.dataset.id});
    }
    previewConnection(e) {
        if (this.ui.tool !== 'connect' || (this.ui.drag?.moved && !this.ui.drag.linking) || this.ui.presentation) return;
        const entity = e.target.closest?.('[data-entity]');
        const ep = this.ui.drag?.linking ? this.connectionHit(e) : this.resolveConnectionEndpoint(entity ? { type: entity.dataset.entity, id: entity.dataset.id } : null);
        const target = ep && !(ep.type === this.ui.connection?.type && ep.id === this.ui.connection?.id) ? ep : null;
        this.ui.connectionTarget = target; this.connectionCursor = this.worldAt(e.clientX, e.clientY);
        if (!this.connectionFrame) this.connectionFrame = requestAnimationFrame(() => { this.connectionFrame = null; this.drawTransient(); });
    }
    membershipHint(d) {
        if (!d || d.kind !== 'cells' || d.entityType === 'cluster' || !d.delta || !this.v.preferences.autoGroup || this.v.grammar === 'axes') return '';
        const signature = `${d.delta.q},${d.delta.r}`;
        if (d.membershipProject !== this.p || d.membershipSignature !== signature) {
            const positions = { ...this.v.positions };
            for (const id of d.ids) { const pos = positions[id]; positions[id] = { ...pos, q: pos.q + d.delta.q, r: pos.r + d.delta.r }; }
            d.membershipTargets = membershipTargets(this.p, d.ids, this.v, positions);
            d.membershipProject = this.p; d.membershipSignature = signature;
        }
        const changed = Object.entries(d.membershipTargets).filter(([id, group]) => (this.p.memberships[id] || null) !== group);
        if (!changed.length) return '';
        const groups = [...new Set(changed.map(([, group]) => group))];
        return groups.length === 1 ? ` · ${groups[0] ? 'entrar em ' + (getCluster(this.p, groups[0])?.title || 'grupo') : 'sair do grupo'}` : ' · atualizar pertencimentos';
    }
    connectClick(ep) {
        ep = this.resolveConnectionEndpoint(ep);
        if (!ep) {
            this.toast('Conexões ligam ideias ou grupos. Escolha um desses itens.');
            return;
        }
        if (!this.ui.connection) {
            this.stashInspectorDraft(); this.ui.inspectorOpen = false;
            this.ui.connection = { ...ep };
            this.ui.connectionTarget = null;
            this.ui.selection = ep;
            this.ui.selected = ep.type === 'hex' ? [ep.id] : [];
            this.ui.editing = false;
            this.renderSidebar();
            this.renderInspector();
            this.renderMap();
            this.renderStatus();
            this.announce(`${relationName(this.p, ep)} é a origem. Selecione o destino; Escape cancela.`);
            return;
        }
        const from = { ...this.ui.connection }, to = { ...ep };
        if (from.type === to.type && from.id === to.id) {
            this.toast('A origem já está marcada. Escolha outro item como destino.');
            return;
        }
        const style = this.v.grammar === 'mosaic' && from.type === 'hex' && to.type === 'hex' && adjacent(cellPosition(this.p, from.id), cellPosition(this.p, to.id)) ? 'edge' : 'curve';
        const apply = () => {
            let relation;
            this.mutate('Criar relação', p => relation = createRelation(p, from, to, style));
            if (relation) {
                this.ui.connection = null; this.ui.connectionTarget = null; this.connectionCursor = null;
                this.select('relation', relation.id);
                this.ui.tool = 'connect';
                this.renderTools();
                this.renderMap();
                this.renderStatus();
                this.announce(`${relationName(this.p, from)} → ${relationName(this.p, to)}. Relação criada; escolha a próxima origem ou pressione Esc para sair.`);
            }
        };
        apply();
    }
    select(type, id, { shift = false, focus = false, inspect = false } = {}) {
        if (!getEntity(this.p, type, id))
            return;
        const same = this.ui.selection?.type === type && this.ui.selection?.id === id;
        if (same && this.ui.inspectorOpen && !shift) { if (focus) this.focusEntity(type, id); const item = getEntity(this.p, type, id); this.announce(`${LABELS[type]}: ${item?.title || item?.label || 'relação'}. Detalhes já abertos.`); return; }
        if (!same || shift || !inspect)
            this.stashInspectorDraft({ announce: this.editingDirty });
        this.cancelTransient(false);
        this.ui.editorMode = 'preview';
        this.ui.wide = false;
        this.ui.tab = 'content';
        this.ui.selection = { type, id };
        if (type === 'hex') {
            if (shift) {
                const set = new Set(this.ui.selected);
                if (set.has(id))
                    set.delete(id);
                else
                    set.add(id);
                this.ui.selected = [...set];
                if (!set.size)
                    this.ui.selection = null;
            }
            else
                this.ui.selected = [id];
        }
        else if (type === 'cluster')
            this.ui.selected = [];
        else if (type === 'relation') {
            const r = getEntity(this.p, type, id);
            this.ui.selected = [];
            for (const ep of [r.from, r.to])
                if (ep.type === 'hex')
                    this.ui.selected.push(ep.id);
                else
                    this.ui.selected.push(...members(this.p, ep.id).map(n => n.id));
        }
        else
            this.ui.selected = [];
        this.ui.inspectorOpen = Boolean(inspect && this.ui.selection && !(type === 'hex' && this.ui.selected.length > 1));
        this.ui.inspectorSide = 'right';
        this.ui.editing = this.ui.inspectorOpen && this.formDrafts.has(`${this.v.id}:${type}:${id}:content:content-form`);
        this.renderSidebar();
        this.renderInspector();
        this.renderMap();
        this.renderStatus();
        this.room?.updatePresence(this.ui.selected, this.v.id, this.ui.projection);
        if (focus)
            this.focusEntity(type, id);
        const item = getEntity(this.p, type, id);
        this.announce(this.ui.inspectorOpen ? `${LABELS[type]}: ${item?.title || item?.label || 'relação'}. Detalhes abertos.` : `${LABELS[type]}: ${item?.title || item?.label || 'relação'} selecionado. Abra a nota para ver os detalhes.`);
    }
    clearSelection() {
        this.stashInspectorDraft({ announce: this.editingDirty });
        this.ui.selection = null;
        this.ui.selected = [];
        this.ui.inspectorOpen = false;
        this.ui.editing = false;
        this.ui.wide = false;
        this.renderInspector();
        this.renderSidebar();
        this.renderMap();
        this.renderStatus();
    }
    inspectorTabs(type) {
        if (type === 'annotation')
            return [['content', 'Conteúdo'], ['appearance', 'Aparência']];
        if (type === 'relation')
            return [];
        return [['content', 'Conteúdo'], ['fields', 'Campos'], ['appearance', 'Aparência'], ['relations', 'Ligações']];
    }
    renderInspector() {
        const el = $('#inspector'), s = this.ui.selection, item = this.selectedEntity;
        const multiple = this.ui.selected.length > 1 && s?.type === 'hex';
        const open = Boolean(this.ui.inspectorOpen && s && item && !multiple);
        el.hidden = !open;
        document.body.classList.toggle('has-inspector', open);
        document.body.classList.toggle('inspector-on-left', open && this.ui.inspectorSide === 'left');
        document.body.classList.toggle('inspector-is-wide', open && this.ui.wide);
        if (!open) {
            el.innerHTML = '';
            return;
        }
        el.className = `inspector ${this.ui.wide ? 'wide' : ''}`;
        el.setAttribute('aria-label', `${LABELS[s.type]}: ${item.title || item.label || 'relação'}`);
        const tabs = this.inspectorTabs(s.type);
        if (!tabs.some(t => t[0] === this.ui.tab) && s.type !== 'relation')
            this.ui.tab = 'content';
        const readOnly = this.ui.presentation || Boolean(this.room && (this.room.role === 'reader' || this.roomState?.state === 'archived'));
        el.innerHTML = `<div class="inspector-header"><div class="entity-label">${LABELS[s.type]}</div>${s.type !== 'relation' ? iconButton('read-focus', 'Leitura em foco', 'book') : ''}${iconButton('inspector-wide', this.ui.wide ? 'Reduzir painel' : 'Ampliar painel', 'expand')}${iconButton('close-inspector', 'Fechar painel (Esc)', 'close')}</div>${tabs.length ? `<div class="inspector-tabs" role="tablist" aria-label="Áreas do item">${tabs.map(([key, label]) => `<button role="tab" id="inspector-tab-${key}" aria-controls="inspector-content" data-action="inspector-tab" data-tab="${key}" aria-selected="${this.ui.tab === key}">${label}</button>`).join('')}</div>` : ''}<div class="inspector-scroll" id="inspector-content" ${tabs.length ? `role="tabpanel" aria-labelledby="inspector-tab-${this.ui.tab}"` : ''}>${s.type === 'relation' ? this.relationInspector(item) : this.ui.tab === 'content' ? (this.ui.editing && !readOnly ? this.contentEditor(item, s.type) : this.contentInspection(item, s.type)) : this.ui.tab === 'fields' ? this.mapInfo(item,s.type) + this.fieldsInspector(item, readOnly) : this.ui.tab === 'appearance' ? this.appearanceInspector(item, s.type, readOnly) : this.relationsInspector(item, s.type)}</div><div class="inspector-footer">${readOnly ? `<span class="note-source">SOMENTE LEITURA</span>${btn('read-focus', 'Ler documento', 'book', 'small')}` : this.ui.editing && this.ui.tab === 'content' ? `${btn('cancel-edit', 'Cancelar', '', 'small secondary')}${btn('apply-content', 'Aplicar ao mapa', 'check', 'primary small')}` : this.ui.tab === 'fields' ? `<span class="note-source">CAMPOS DO CONTEÚDO</span>${btn('apply-fields', 'Salvar campos', 'check', 'primary small')}` : this.ui.tab === 'appearance' ? `${btn('reset-appearance', s.type === 'cluster' ? 'Repor título automático' : s.type === 'annotation' ? 'Restaurar estilo' : 'Remover personalização', '', 'small quiet')}${btn('apply-appearance', 'Aplicar aparência', 'check', 'primary small')}` : s.type === 'relation' ? `${btn('delete-selected', 'Excluir', 'trash', 'small quiet')}${btn('apply-relation', 'Aplicar relação', 'check', 'primary small')}` : `<span class="note-source">${s.type === 'annotation' ? 'ANOTAÇÃO DO MAPA' : 'MARKDOWN CANÔNICO'}</span><div>${btn('edit-content', 'Editar', 'edit', 'small secondary')}${btn('entity-menu', 'Mais', 'dots', 'small', 'aria-label="Mais ações sobre este item"')}</div>`}</div>`;
        const restored = this.restoreInspectorDraft();
        if (restored) el.dataset.draft = 'true'; else delete el.dataset.draft;
        if (this.ui.editing && this.ui.editorMode === 'split')
            this.updateEditorPreview();
    }
    contentInspection(item, type) { const tags = (item.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join(''); return `<h2 class="inspect-title">${esc(item.title)}</h2>${item.summary || item.description ? `<p class="inspect-summary">${esc(type === 'cluster' ? item.description : item.summary)}</p>` : ''}${tags ? `<div class="pill-row">${tags}</div>` : ''}<div class="inspect-content">${item.body ? renderMarkdown(item.body, this.p) : '<p class="muted">Este espaço ainda está em aberto. Use “Editar” para desenvolver o conteúdo.</p>'}</div>${type !== 'annotation' ? `<div class="read-more">${btn('read-focus', 'Ler sem distrações', 'book', 'secondary small')}</div>` : ''}${item.path ? `<div class="inspect-path">${icon('book', 12)}${esc(item.path)}</div>` : ''}`; }
    contentEditor(item, type) { return `<form id="content-form" class="field-stack" data-dirty="false">${field('Título', 'title', item.title, 'text', 'id="content-title" required maxlength="240"')}${type !== 'annotation' ? textarea(type === 'cluster' ? 'Descrição do grupo' : 'Resumo', 'summary', type === 'cluster' ? item.description : item.summary, 'rows="2"') : ''}${type !== 'annotation' ? field('Tags · separadas por vírgula', 'tags', (item.tags || []).join(', ')) : ''}<div><div class="editor-mode" role="group" aria-label="Visualização do editor Markdown">${[['edit', 'Markdown'], ['preview', 'Prévia'], ['split', 'Lado a lado']].map(([key, label]) => `<button data-action="editor-mode" data-mode="${key}" type="button" aria-pressed="${this.ui.editorMode === key}">${label}</button>`).join('')}</div><div class="${this.ui.editorMode === 'split' ? 'split-editor' : ''}"><label ${this.ui.editorMode === 'preview' ? 'hidden' : ''}><span class="sr-only">Conteúdo Markdown</span><textarea class="md-editor" id="content-body" name="body" spellcheck="true" placeholder="## Uma primeira ideia&#10;&#10;Escreva em Markdown. Seu texto continua legível fora do HexMap.">${esc(item.body)}</textarea></label><div id="editor-preview" class="editor-preview inspect-content" ${this.ui.editorMode === 'edit' ? 'hidden' : ''}>${renderMarkdown(item.body, this.p)}</div></div><small class="help-text">**Negrito**, *itálico*, ~~tachado~~, listas e código. HTML é exibido como texto. Imagens externas não são carregadas.</small></div></form>`; }
    readContentDraft() {
        const form = $('#content-form');
        if (!form)
            return null;
        const data = new FormData(form);
        return { title: String(data.get('title') || '').trim() || 'Sem título', summary: String(data.get('summary') || ''), tags: String(data.get('tags') || '').split(',').map(t => t.trim()).filter(Boolean), body: String(data.get('body') || '') };
    }
    applyContent() {
        const s = this.ui.selection, draft = this.readContentDraft();
        if (!s || !draft)
            return;
        if (this.room)
            void this.saveRoomDraft();
        this.clearInspectorDraft();
        this.ui.editing = false;
        this.mutate('Editar conteúdo', p => {
            const item = getEntity(p, s.type, s.id);
            item.title = draft.title;
            item.body = draft.body;
            if (s.type !== 'annotation') {
                item.tags = draft.tags;
                if (s.type === 'cluster') {
                    item.description = draft.summary;
                    item.summary = draft.summary;
                }
                else
                    item.summary = draft.summary;
            }
        });
        if (this.room && this.lastRoomMutation)
            void this.lastRoomMutation.then(result => { if (result) void this.discardRoomDraft(s.id); });
        this.toast('Conteúdo aplicado. As outras vistas usam a mesma nota.', 'success');
        this.renderInspector();
    }
    updateEditorPreview() {
        const area = $('#content-body'), preview = $('#editor-preview');
        if (area && preview)
            preview.innerHTML = renderMarkdown(area.value, this.p);
    }
    mapInfo(item,type) { const cluster = type === 'hex' ? getCluster(this.p, this.p.memberships[item.id]) : null; const pos = type === 'hex' ? cellPosition(this.p, item.id) : null; const rels = this.p.relations.filter(r => [r.from, r.to].some(ep => ep.type === type && ep.id === item.id)); return `${type === 'hex' ? `<div class="layer-summary"><div><span class="layer-label">01 · Conteúdo</span>Uma nota Markdown</div><div><span class="layer-label">02 · Pertencimento</span>${cluster ? btn('entity', esc(cluster.title), '', null, `data-type="cluster" data-id="${esc(cluster.id)}"`) : 'Sem grupo'}</div><div><span class="layer-label">03 · Proximidade</span>q ${pos.q} · r ${pos.r}${this.v.grammar === 'axes' ? ` · X ${Math.round(axisPosition(this.p, item).x * 100)}%` : ''}</div><div><span class="layer-label">04 · Ligações</span>${rels.length} conexão(ões) explícita(s)</div></div>` : type === 'cluster' ? `<div class="layer-summary"><div><span class="layer-label">Pertencimento</span>${members(this.p, item.id).length} ideias</div><div><span class="layer-label">Ligações</span>${rels.length} entrada(s) e saída(s)</div></div>` : ''}`; }
    fieldsInspector(item, readonly) {
        const definitions = this.p.fieldDefs;
        const fields = item.fields || {};
        const defs = new Map(definitions.map(d => [d.key, d]));
        const keys = [...new Set([...definitions.map(f => f.key), ...Object.keys(fields)])];
        if (!keys.length)
            return `<p class="inspect-summary">Adicione informações às ideias deste mapa.</p><p class="fine-print">Crie campos compartilhados para status, datas, observações, números e outras propriedades.</p>${readonly ? '' : btn('new-field', 'Criar o primeiro campo', 'plus', 'secondary')}`;
        return `<form id="fields-form" class="field-stack" data-dirty="false">${keys.map(key => {
            const def = defs.get(key), val = fields[key];
            if (readonly)
                return `<div class="field-value"><span class="key">${esc(def?.label || key)}</span><span class="value">${def?.type === 'markdown' ? renderMarkdown(String(val || ''), this.p) : esc(val === undefined ? 'Não preenchido' : typeof val === 'object' ? JSON.stringify(val) : typeof val === 'boolean' ? (val ? 'Sim' : 'Não') : val)}</span></div>`;
            if (!def)
                return `<div class="unknown-field"><strong>${esc(key)}</strong><p style="margin:5px 0 9px">Campo do frontmatter ainda não cadastrado. O valor foi preservado.</p><label><span class="sr-only">${esc(key)} em JSON</span><textarea data-field="${esc(key)}" data-field-type="unknown">${esc(JSON.stringify(val, null, 2))}</textarea></label></div>`;
            const name = `data-field="${esc(key)}" data-field-type="${def.type}"`;
            let input = '';
            if (def.type === 'boolean')
                return `<label class="check"><input type="checkbox" ${name} ${val === true ? 'checked' : ''}><span>${esc(def.label)}<small>Desmarcado = não.</small></span></label>`;
            if (['longtext', 'markdown'].includes(def.type))
                input = `<textarea ${name} rows="4">${esc(val ?? '')}</textarea>`;
            else if (def.type === 'select')
                input = `<select ${name}><option value="">Não preenchido</option>${(def.options || []).map(value => option(value, value, val)).join('')}${val && !(def.options || []).includes(val) ? option(val, `${val} (preservado)`, val) : ''}</select>`;
            else if (def.type === 'multiselect')
                input = `<select multiple size="${Math.min(5, Math.max(2, (def.options || []).length))}" ${name}>${[...new Set([...(def.options || []), ...(Array.isArray(val) ? val : [])])].map(value => `<option value="${esc(value)}" ${Array.isArray(val) && val.includes(value) ? 'selected' : ''}>${esc(value)}</option>`).join('')}</select><small>Use Ctrl/⌘ para selecionar mais de uma opção.</small>`;
            else
                input = `<input type="${def.type === 'number' ? 'number' : def.type === 'date' ? 'date' : def.type === 'color' ? 'color' : def.type === 'url' ? 'url' : 'text'}" ${def.type === 'number' ? 'step="any"' : ''} ${name} value="${esc(val ?? (def.type === 'color' ? '#AAB9C9' : ''))}">`;
            return `<label><span>${esc(def.label)} <small style="display:inline;margin-left:5px">${esc(FIELD_TYPES[def.type])}</small></span>${input}</label>`;
        }).join('')}</form>${readonly ? '' : `<div class="mini-section">${btn('new-field', 'Novo campo', 'plus', 'secondary small')}${btn('fields-registry', 'Gerenciar propriedades', '', 'quiet small')}</div>`}`;
    }
    applyFields() {
        const s = this.ui.selection;
        const form = $('#fields-form');
        if (!s || !form)
            return;
        const values = clone(this.selectedEntity.fields || {});
        try {
            for (const input of $$('[data-field]', form)) {
                const key = input.dataset.field, type = input.dataset.fieldType;
                let value;
                if (type === 'boolean')
                    value = input.checked;
                else if (type === 'number') {
                    if (!input.value) {
                        delete values[key];
                        continue;
                    }
                    value = Number(input.value);
                    if (!Number.isFinite(value))
                        throw new HexmapError('NUMBER', `Número inválido em ${key}.`);
                }
                else if (type === 'multiselect')
                    value = [...input.selectedOptions].map(o => o.value);
                else if (type === 'unknown')
                    value = JSON.parse(input.value);
                else
                    value = input.value;
                if (value === '') {
                    delete values[key];
                    continue;
                }
                values[key] = value;
            }
            this.clearInspectorDraft(form);
            this.mutate('Editar campos', p => getEntity(p, s.type, s.id).fields = values);
            this.toast('Campos aplicados ao conteúdo compartilhado.', 'success');
        }
        catch (error) {
            this.fail(error);
        }
    }
    appearanceInspector(item, type, readonly) { if (readonly)
        return '<p class="fine-print">A aparência faz parte desta vista. Saia da apresentação para editá-la.</p>'; if (type === 'annotation')
        return `<form id="appearance-form" class="field-stack" data-dirty="false">${field('Largura no mapa', 'width', item.width, 'number', 'min="80" max="2000"')}${field('Tamanho do texto', 'size', item.size, 'number', 'min="12" max="100"')}<label><span>Alinhamento</span><select name="align">${[['left', 'À esquerda'], ['center', 'Centralizado'], ['right', 'À direita']].map(([v, l]) => option(v, l, item.align)).join('')}</select></label><label><span>Variação editorial</span><select name="variant">${[['editorial', 'Chamada editorial'], ['note', 'Nota de caderno'], ['title', 'Título solto']].map(([v, l]) => option(v, l, item.variant)).join('')}</select></label><p class="fine-print">Arraste a anotação para mudar de lugar. O pequeno quadrado na borda permite ajustar sua largura. O estilo acompanha o projeto; a posição pertence à vista atual.</p></form>`; if (type === 'cluster') {
        const title = this.v.clusterStyles[item.id]?.title;
        const renderedTitle = this.scene?.titles.find(t => t.id === item.id);
        return `<form id="appearance-form" class="field-stack" data-dirty="false">${colorPicker('Cor do grupo', item.color)}${check('autoTitle', 'Posicionar título automaticamente', !title, 'A posição acima é preferida. Outras posições só são escolhidas para evitar colisões.')}<div class="field-row">${field('Posição X do título', 'titleX', Math.round(title?.x ?? renderedTitle?.x ?? 0), 'number')}${field('Posição Y do título', 'titleY', Math.round(title ? title.y + 32 : renderedTitle?.y ?? 0), 'number')}</div><p class="fine-print">A cor identifica este grupo em todas as vistas. As coordenadas correspondem ao ponto onde o título é desenhado; a posição pertence somente à vista atual. Alt + arraste no título ajusta apenas o título.</p></form>`;
    } const style = visualFor(this.p, item), own = this.v.cellStyles[item.id] || {}, src = imageSource(style.image, this.p); return `<form id="appearance-form" class="field-stack" data-dirty="false"><label><span>Composição da ideia</span><select name="mode">${[['text', 'Somente texto'], ['media-text', 'Imagem ou ícone com texto'], ['background', 'Imagem de fundo com texto'], ['image', 'Somente imagem']].map(([v, l]) => option(v, l, style.mode)).join('')}</select></label>${check('ownColor', 'Usar uma cor própria', Boolean(own.color), 'Sem cor própria, a ideia segue regras visuais ou a cor do grupo.')}${colorPicker('Cor da ideia', style.color)}<small class="help-text">Escolher qualquer uma das 12 cores ou uma cor personalizada ativa automaticamente a cor própria.</small>${field('Ícone textual opcional', 'icon', style.icon || '', 'text', 'maxlength="4" placeholder="Ex.: ◎, ↗, §"')}${field('Imagem: referência ou caminho local', 'image', style.image || '', 'text', 'placeholder="assets/imagem.png ou https://…"')}<div>${btn('upload-image', 'Incorporar imagem local', 'image', 'secondary small')}<small class="help-text">PNG, JPEG, WebP ou GIF · até 8 MiB. Modos “fundo” e “somente imagem” exigem uma imagem incorporada ou local válida.</small></div>${src ? `<div class="appearance-preview"><img src="${esc(src)}" alt="Prévia da imagem incorporada"></div>` : safeHttp(style.image) ? '<div class="notice info"><strong>Referência externa</strong>Esta URL é preservada como referência, mas não vira mídia visível. Incorpore a imagem para exibi-la no mapa.</div>' : ''}${field('Texto alternativo da imagem', 'alt', style.alt || item.title)}<p class="fine-print">A aparência pertence à vista atual. O Markdown não é duplicado nem alterado por esta escolha.</p></form>`; }
    applyAppearance() { const s = this.ui.selection, form = $('#appearance-form'); if (!s || !form)
        return; const f = new FormData(form); if (s.type === 'hex') { const mode = String(f.get('mode') || 'text'), image = String(f.get('image') || '').trim(); if (['background', 'image'].includes(mode) && !imageSource(image, this.p)) return this.toast('Esse modo precisa de uma imagem incorporada ou de um caminho local válido.', 'info', 6000); } if (s.type === 'cluster' && !f.has('autoTitle') && (![Number(f.get('titleX')), Number(f.get('titleY'))].every(Number.isFinite))) return this.toast('Informe posições X e Y válidas para o título.', 'error'); this.clearInspectorDraft(form); this.mutate('Editar aparência', p => { const item = getEntity(p, s.type, s.id), v = activeView(p); if (s.type === 'annotation') {
        item.width = clamp(Number(f.get('width')), 80, 2000);
        item.size = clamp(Number(f.get('size')), 12, 100);
        item.align = f.get('align');
        item.variant = f.get('variant');
    }
    else if (s.type === 'cluster') {
        item.color = f.get('color');
        v.clusterStyles[s.id] = { ...(v.clusterStyles[s.id] || {}), title: f.has('autoTitle') ? null : { x: Number(f.get('titleX')), y: Number(f.get('titleY')) - 32 } };
    }
    else {
        v.cellStyles[s.id] = { ...(v.cellStyles[s.id] || {}), mode: f.get('mode'), color: f.has('ownColor') ? f.get('color') : '', icon: String(f.get('icon') || '').trim(), image: String(f.get('image') || '').trim(), alt: String(f.get('alt') || '').trim() };
    } }); this.toast('Aparência aplicada.', 'success'); }
    relationsInspector(item, type) { const rels = this.p.relations.filter(r => [r.from, r.to].some(ep => ep.type === type && ep.id === item.id)); const card = r => `<button class="rel-card" data-action="entity" data-type="relation" data-id="${esc(r.id)}"><span class="label">${r.from.type === type && r.from.id === item.id ? 'Saída' : 'Entrada'}${r.label ? ' · ' + esc(r.label) : ''}</span><span class="endpoints"><span>${esc(relationName(this.p, r.from))}</span>${icon('arrow', 15)}<span>${esc(relationName(this.p, r.to))}</span></span><small>${effectiveRelationStyle(this.p, r) === 'edge' ? 'Borda compartilhada' : 'Relação livre'} · ${r.from.type === 'cluster' ? 'grupo' : 'ideia'} → ${r.to.type === 'cluster' ? 'grupo' : 'ideia'}</small></button>`; let below = ''; if (type === 'hex') {
        const pos = cellPosition(this.p, item.id);
        const neighbors = this.p.notes.filter(n => n.id !== item.id && adjacent(pos, cellPosition(this.p, n.id)));
        below = `<div class="mini-section"><h3>Vizinhança física</h3><p class="fine-print">Compartilhar uma borda não cria uma relação nem muda o grupo.</p><div class="member-grid">${neighbors.map(n => btn('entity', esc(n.title), '', '', `data-type="hex" data-id="${esc(n.id)}"`)).join('') || '<p class="fine-print">Nenhuma célula axialmente adjacente.</p>'}</div></div>`;
    }
    else
        below = `<div class="mini-section"><h3>Pertencem a este grupo</h3><div class="member-grid">${members(this.p, item.id).map(n => btn('entity', esc(n.title), '', '', `data-type="hex" data-id="${esc(n.id)}"`)).join('') || '<p class="fine-print">Grupo sem ideias.</p>'}</div></div>`; return `<p class="relationship-caption">Direção, origem e destino são independentes da cor, do grupo e da posição.</p>${rels.map(card).join('') || '<p class="inspect-summary">Nenhuma relação explícita ainda.</p>'}${this.ui.presentation ? '' : btn('connect-from', 'Conectar a partir daqui', 'connect', 'secondary small')}${below}`; }
    relationInspector(r) { const v = this.v, style = v.relationStyles[r.id]?.routing || {}, routing = { ...r.routing, ...style }, effective = effectiveRelationStyle(this.p, r), adj = r.from.type === 'hex' && r.to.type === 'hex' && adjacent(cellPosition(this.p, r.from.id), cellPosition(this.p, r.to.id)) && v.grammar !== 'axes'; return `<div class="relation-endpoints"><button data-action="entity" data-type="${r.from.type}" data-id="${esc(r.from.id)}"><small>ORIGEM · ${r.from.type === 'hex' ? 'UNIDADE' : 'GRUPO'}</small><strong>${esc(relationName(this.p, r.from))}</strong></button>${icon('arrow', 19)}<button data-action="entity" data-type="${r.to.type}" data-id="${esc(r.to.id)}"><small>DESTINO · ${r.to.type === 'hex' ? 'UNIDADE' : 'GRUPO'}</small><strong>${esc(relationName(this.p, r.to))}</strong></button></div>${this.ui.presentation ? `<p class="inspect-summary">${esc(r.label || 'Relação sem rótulo')}</p><p class="fine-print">${effective === 'edge' ? 'Ocupa a borda compartilhada.' : 'Conexão direcional livre.'}</p>` : `<form id="relation-form" class="field-stack" data-dirty="false">${field('Rótulo da relação', 'label', r.label || '')}<label><span>Como apresentar</span><select name="style">${option('curve', 'Curva livre', r.style)}<option value="edge" ${r.style === 'edge' ? 'selected' : ''} ${!adj && r.style !== 'edge' ? 'disabled' : ''}>Borda compartilhada${!adj ? ' · células afastadas' : ''}</option></select></label>${effective === 'edge' ? '<div class="notice info"><strong>Uma borda, duas ideias</strong>Esta ligação ocupa a borda compartilhada. Afastar as células a transforma visualmente em uma relação livre. Controles de curva não se aplicam aqui.</div>' : `${r.style === 'edge' ? '<div class="notice">As ideias deixaram de ser vizinhas. A ligação foi preservada como curva; a intenção de borda reaparece se voltarem a se tocar.</div>' : ''}<label><span>Traçado</span><select name="routingMode">${[['auto', 'Automático · procura um corredor legível'], ['assisted', 'Assistido · ajustar curvatura e avanço'], ['manual', 'Manual · arrastar o ponto de controle']].map(([k, l]) => option(k, l, routing.mode)).join('')}</select></label><label><span>Curvatura lateral <output id="bend-output">${Number(routing.bend ?? .25).toFixed(2)}</output></span><input name="bend" type="range" min="-1.2" max="1.2" step=".02" value="${routing.bend ?? .25}" ${routing.mode === 'auto' ? 'disabled' : ''}></label><label><span>Avanço do ponto de controle <output id="advance-output">${Number(routing.advance ?? .35).toFixed(2)}</output></span><input name="advance" type="range" min=".12" max=".75" step=".01" value="${routing.advance ?? .35}" ${routing.mode === 'auto' ? 'disabled' : ''}></label><p class="fine-print">Arraste o pequeno quadrado azul no mapa para entrar no modo manual. A curvatura troca o lado; o avanço regula o ângulo de saída e chegada.</p><div class="pill-row">${btn('flip-route', 'Inverter lado', '', 'secondary small')}${btn('auto-route', 'Restaurar automático', '', 'secondary small')}</div>`}<div class="mini-section">${btn('reverse-relation', 'Inverter direção', 'refresh', 'secondary small')}<small class="help-text">A origem torna-se destino. Isso altera o sentido da relação.</small></div></form>`}`; }
    applyRelation() { const r = this.selectedEntity, form = $('#relation-form'); if (!r || !form)
        return; const f = new FormData(form); this.clearInspectorDraft(form); this.mutate('Editar relação', p => { const item = getEntity(p, 'relation', r.id); item.label = f.get('label') || ''; item.style = f.get('style'); if (f.has('routingMode')) {
        const v = activeView(p), old = v.relationStyles[r.id]?.routing || item.routing, mode = f.get('routingMode');
        v.relationStyles[r.id] = { ...(v.relationStyles[r.id] || {}), routing: { ...old, mode, bend: mode === 'auto' ? old.bend ?? .25 : Number(f.get('bend')), advance: mode === 'auto' ? old.advance ?? .35 : Number(f.get('advance')) } };
    } }); this.toast('Relação atualizada.', 'success'); }
    dialog(title, body, { kind = 'general', footer = '', eyebrow = 'HexMap Studio', className = '' } = {}) { const el = $('#modal'); this.cancelTransient(false); if (!el.open)
        this.modalOpener = document.activeElement; this.ui.modal = kind; el.className = className; el.setAttribute('aria-label', title); el.innerHTML = `<div class="dialog-shell"><header class="dialog-header"><div>${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}<h2>${esc(title)}</h2></div>${iconButton('close-dialog', 'Fechar janela (Esc)', 'close')}</header><div class="dialog-body">${body}</div>${footer ? `<footer class="dialog-footer">${footer}</footer>` : ''}</div>`; if (!el.open)
        el.showModal(); document.body.classList.add('modal-open'); requestAnimationFrame(() => { const target = $('[autofocus]', el) || $('input:not([type=hidden]),button', el); target?.focus(); }); }
    closeDialog({ resolve = true } = {}) { const el = $('#modal'); if (resolve && this.guardResolve) {
        const fn = this.guardResolve;
        this.guardResolve = null;
        fn(false);
    } this.ui.confirmCallback = null; this.ui.modal = null; if (el.open)
        el.close(); document.body.classList.remove('modal-open'); const opener = this.modalOpener; this.modalOpener = null; if (opener?.isConnected)
        opener.focus({ preventScroll: true });
    else
        $('#surface')?.focus({ preventScroll: true }); }
    confirm(title, message, callback, label = 'Confirmar') { this.dialog(title, `<p class="dialog-intro">${esc(message)}</p>`, { kind: 'confirm', eyebrow: 'Decisão explícita', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('confirm-action', label, 'check', 'primary')}` }); this.ui.confirmCallback = callback; }
    async guardReplacement() { if (!this.store.dirty && !this.hasUnappliedDrafts)
        return true; return new Promise(resolve => { this.dialog('Preserve o trabalho antes de continuar', `<p class="dialog-intro">Há alterações que ainda não foram salvas no destino do projeto. Abrir outro mapa substituirá este espaço de trabalho.</p><div class="notice">O rascunho do navegador não substitui seu arquivo de projeto. Um backup portátil inclui notas, vistas e imagens incorporadas.</div>${this.hasUnappliedDrafts ? '<p class="fine-print">Há rascunhos de painel ainda não aplicados. O backup do mapa não os incorpora; baixe também o arquivo de rascunhos antes de substituir este espaço.</p>' : ''}`, { kind: 'guard', footer: `${btn('close-dialog', 'Continuar editando', '', 'secondary')}${btn('guard-discard', 'Descartar e continuar', '', 'quiet')}${btn('guard-backup', 'Baixar backup e continuar', 'download', 'primary')}` }); this.guardResolve = resolve; }); }
    downloadDraft() { this.stashInspectorDraft(); if (!this.formDrafts.size) return; const drafts = [...this.formDrafts.values()].map(draft => ({ ...draft, savedAt: new Date(draft.savedAt).toISOString() })); fileDownload('hexmap-rascunhos-nao-aplicados.json', JSON.stringify({ kind: 'hexmap-form-drafts', version: 1, drafts }, null, 2), 'application/json'); }
    openReader(type = this.ui.selection?.type, id = this.ui.selection?.id) { const item = getEntity(this.p, type, id); if (!item || type === 'relation')
        return; const group = type === 'hex' ? getCluster(this.p, this.p.memberships[id]) : null; const rels = this.p.relations.filter(r => [r.from, r.to].some(ep => ep.type === type && ep.id === id)); const metadata = Object.entries(item.fields || {}).map(([key, value]) => { const def = this.p.fieldDefs.find(d => d.key === key); return `<div class="field-value"><span class="key">${esc(def?.label || key)}</span><div class="value">${def?.type === 'markdown' ? renderMarkdown(String(value ?? ''), this.p) : esc(typeof value === 'object' ? JSON.stringify(value) : typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : value)}</div></div>`; }).join(''); const el = $('#modal'); if (!el.open)
        this.modalOpener = document.activeElement; this.ui.modal = 'reader'; el.className = 'reader-dialog'; el.setAttribute('aria-label', `Leitura: ${item.title}`); el.innerHTML = `<div class="dialog-shell"><header class="reader-top"><span class="eyebrow">${esc(this.p.meta.title)} <span class="muted">/</span> ${SHORT_LABELS[type]}</span><div class="reader-actions">${!this.ui.presentation ? btn('reader-edit', 'Editar', 'edit', 'small secondary', `data-type="${type}" data-id="${esc(id)}"`) : ''}${iconButton('close-dialog', 'Voltar ao mapa (Esc)', 'close')}</div></header><div class="reader-content"><div class="reader-layout"><div class="reader-main"><header class="reader-hero"><div class="eyebrow">${group ? esc(group.title) : type === 'cluster' ? 'Grupo semântico' : 'Caderno aberto'}</div><h1>${esc(item.title)}</h1>${item.summary || item.description ? `<p class="lede">${esc(item.description || item.summary)}</p>` : ''}<div class="pill-row">${(item.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></header><article class="reader-article">${renderMarkdown(item.body || 'Este documento ainda não tem conteúdo.', this.p)}</article>${rels.length ? `<section class="reader-related"><h2>Continuar por uma relação</h2>${rels.map(r => { const ep = r.from.type === type && r.from.id === id ? r.to : r.from; return `<button data-action="reader-next" data-type="${ep.type}" data-id="${esc(ep.id)}"><span>${esc(r.label || 'relaciona')} ${r.from.id === id ? '→' : '←'}</span><strong>${esc(relationName(this.p, ep))}</strong></button>`; }).join('')}</section>` : ''}</div><aside class="reader-context" aria-label="Contexto do documento"><div class="eyebrow">À margem</div>${metadata || '<p class="fine-print">Nenhum campo adicional.</p>'}<div class="field-value"><span class="key">Fonte</span><span class="value">${esc(item.path || 'Markdown do grupo / anotação do mapa')}</span></div>${group ? `<div class="field-value"><span class="key">Grupo desta ideia</span><button data-action="reader-next" data-type="cluster" data-id="${esc(group.id)}">${esc(group.title)}</button></div>` : ''}${type === 'cluster' ? `<div class="field-value"><span class="key">Ideias deste grupo</span>${members(this.p, id).map(n => `<button class="reader-member" data-action="reader-next" data-type="hex" data-id="${esc(n.id)}">${esc(n.title)}</button>`).join('')}</div>` : ''}<div class="fine-print">${esc(this.p.meta.author || 'Autoria não informada')}<br>${esc(this.p.meta.license || 'Licença não informada')}</div></aside></div></div></div>`; if (!el.open)
        el.showModal(); document.body.classList.add('modal-open'); requestAnimationFrame(() => $('button', el)?.focus()); }
    openSearch(query = this.ui.searchQuery || '') { this.stashInspectorDraft({ announce: this.editingDirty }); if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; this.renderInspector(); } this.ui.searchQuery = query; this.ui.searchIndex = 0; this.ui.searchLimit = 40; const el = $('#modal'); if (!el.open)
        this.modalOpener = document.activeElement; this.ui.modal = 'search'; el.className = 'search-dialog'; el.setAttribute('aria-label', 'Buscar em todo o projeto'); el.innerHTML = `<div class="dialog-shell"><form id="search-form" class="search-head">${icon('search', 24)}<label class="sr-only" for="search-input">Buscar notas, grupos, ligações, anotações e campos</label><input id="search-input" type="search" value="${esc(query)}" placeholder="O que você está investigando?" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="search-results" aria-expanded="true">${iconButton('close-dialog', 'Fechar busca (Esc)', 'close')}</form><div id="search-summary" class="search-summary" aria-live="polite"></div><div id="search-results" class="search-results" role="listbox" aria-label="Resultados em todo o projeto"></div><div class="search-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar &nbsp; <kbd>Enter</kbd> localizar &nbsp; <kbd>⌘/Ctrl Enter</kbd> detalhes</span><span>A busca permanece aberta para comparar resultados</span></div></div>`; if (!el.open)
        el.showModal(); document.body.classList.add('modal-open'); this.renderSearch(); requestAnimationFrame(() => $('#search-input').focus()); }
    renderSearch() { const results = searchProject(this.p, this.ui.searchQuery); this.searchResults = results; this.ui.searchIndex = clamp(this.ui.searchIndex, 0, Math.max(0, Math.min(results.length, this.ui.searchLimit) - 1)); $('#search-summary').innerHTML = esc(!this.ui.searchQuery ? 'Busca no conteúdo, nas tags e nos campos — com ou sem acentos.' : `${results.length} resultado(s) · mostrando ${Math.min(results.length, this.ui.searchLimit)}`); $('#search-results').innerHTML = results.slice(0, this.ui.searchLimit).map((r, i) => `<button role="option" id="search-result-${i}" data-action="search-result" data-index="${i}" class="search-result ${i === this.ui.searchIndex ? 'is-active' : ''}" aria-selected="${i === this.ui.searchIndex}" tabindex="-1" title="Clique para localizar · duplo clique para abrir detalhes"><span class="result-icon">${icon(r.type === 'hex' ? 'hex' : r.type === 'cluster' ? 'layers' : r.type === 'relation' ? 'connect' : 'text', 21)}</span><span class="result-copy"><strong>${esc(r.title)}</strong><small>${esc(r.context)}</small>${r.snippet ? `<p>${esc(r.snippet)}</p>` : ''}</span><span class="type">${SHORT_LABELS[r.type]}</span></button>`).join('') + (results.length > this.ui.searchLimit ? btn('search-more', `Mostrar mais ${Math.min(40, results.length - this.ui.searchLimit)} resultados`, 'plus', 'search-load-more secondary') : '') + (!results.length ? `<div class="search-empty">${icon(this.ui.searchQuery ? 'search' : 'book', 30)}<p>${this.ui.searchQuery ? 'Nenhum resultado para esta combinação.' : 'Todo o mapa em uma busca.'}</p><small>${this.ui.searchQuery ? 'Tente menos palavras ou procure uma propriedade.' : 'Experimente “autonomia”, “decisões” ou “hipótese”.'}</small></div>` : ''); const input = $('#search-input'); if (results.length)
        input.setAttribute('aria-activedescendant', `search-result-${this.ui.searchIndex}`);
    else
        input.removeAttribute('aria-activedescendant'); }
    moveSearch(delta) { if (!this.searchResults?.length)
        return; let next = clamp(this.ui.searchIndex + delta, 0, this.searchResults.length - 1); if (next >= this.ui.searchLimit)
        this.ui.searchLimit = Math.min(this.searchResults.length, this.ui.searchLimit + 40); this.ui.searchIndex = next; this.renderSearch(); $(`#search-result-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    openSearchResult(index, { inspect = false } = {}) { const r = this.searchResults?.[index]; if (!r)
        return; this.ui.searchIndex = index; if (inspect) { this.closeDialog(); this.select(r.type, r.id, { focus: true, inspect: true }); requestAnimationFrame(() => $(`[data-entity="${r.type}"][data-id="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true })); return; } this.select(r.type, r.id, { focus: true }); this.renderSearch(); requestAnimationFrame(() => $('#search-input')?.focus({ preventScroll: true })); }
    openRecovery() { const r = this.recovery; const corrupt = r.kind === 'corrupt'; this.dialog(corrupt ? 'O rascunho precisa de cuidado' : 'Há um mapa esperando por você', corrupt ? `<p class="dialog-intro">O arquivo de recuperação não passou na validação. Nada foi substituído por uma demonstração, e os bytes originais continuam preservados.</p><div class="notice danger">${esc(r.error?.message || 'Estado local inválido.')}</div>${fileAction('recovery-raw', 'Baixar os bytes originais', 'Guarde o arquivo antes de tentar uma recuperação.', 'download')}${r.previous ? fileAction('recovery-previous', 'Restaurar o último rascunho válido', `${esc(r.previous.project.meta.title)} · ${r.previous.project.notes.length} notas.`, 'refresh') : ''}` : `<p class="dialog-intro">Encontramos um rascunho salvo neste navegador. Você decide se ele volta para a superfície de trabalho.</p><div class="source-card"><div class="eyebrow">Rascunho local recuperável</div><h3>${esc(r.project.meta.title)}</h3><p>${r.project.notes.length} ideias · ${r.project.views.length} leitura(s)</p><small>Salvo em ${esc(new Date(r.savedAt).toLocaleString('pt-BR'))}. Uma antiga pasta não é reconectada automaticamente.</small></div>`, { kind: 'recovery', eyebrow: 'Recuperação explícita', footer: `${btn('recovery-discard', 'Descartar rascunho', '', 'quiet')}${!corrupt ? btn('recovery-restore', 'Restaurar mapa', 'refresh', 'primary') : btn('close-dialog', 'Manter arquivo preservado', '', 'secondary')}` }); }
    restoreRecovery(previous = false) { try {
        const r = previous ? this.recovery.previous : this.recovery;
        if (!r?.project)
            return;
        assertProject(r.project);
        this.closeDialog();
        if (previous)
            this.local.discard();
        else
            this.local.accept();
        this.recovery = { kind: 'empty' };
        this.source = { kind: 'browser', name: 'Rascunho recuperado' };
        this.session = null;
        this.ui.selection = null;
        this.ui.selected = [];
        this.store.replace(r.project);
        this.local.save(this.p, this.source.kind);
        if(this.draftID&&!this.room&&!this.landingScope){
            localStorage.setItem('hx.last',this.draftID);localStorage.setItem('hx.date.'+this.draftID,String(Date.now()));
            localStorage.setItem('hx.title.'+this.draftID,this.p.meta.title);
        }
        this.fit();
        this.toast('Rascunho restaurado. Nenhuma pasta foi reconectada.', 'success');
    }
    catch (e) {
        this.fail(e);
    } }
    openSessionConflict() { this.dialog('Duas abas, dois rascunhos', `<p class="dialog-intro">A gravação foi pausada. Faça backup de ambos antes de escolher qual versão deve ocupar este navegador.</p>${fileAction('session-backup-other', 'Baixar o rascunho da outra aba', 'Preserva exatamente os bytes recebidos.', 'download')}${fileAction('export-backup', 'Baixar este mapa', 'Uma cópia independente da outra aba.', 'download')}`, { kind: 'session-conflict', footer: `${btn('session-use-other', 'Restaurar a outra versão', '', 'secondary')}${btn('session-keep', 'Manter este mapa', '', 'primary')}` }); }
    openHelp() { this.dialog('Um mapa, quatro camadas', `<p class="dialog-intro">Organize ideias sem confundir o texto, o pertencimento, a posição e as ligações.</p><div class="principles">${[['01', 'Conteúdo', 'Uma nota Markdown é a fonte do texto. As vistas compartilham a mesma nota.'], ['02', 'Pertencimento', 'Um grupo expressa uma decisão conceitual. Não depende de uma membrana visível.'], ['03', 'Proximidade', 'As coordenadas determinam quais hexágonos se tocam. Encostar não agrupa por padrão.'], ['04', 'Relação', 'Uma seta tem origem, destino e sentido. Ela pode ligar ideias e grupos.']].map(([n, t, b]) => `<section><span class="eyebrow">${n}</span><h3>${t}</h3><p>${b}</p></section>`).join('')}</div><h3 class="section-title">Seu teclado também é uma ferramenta</h3><div class="keyboard-grid">${[['M', 'Mover'], ['C', 'Conectar'], ['H', 'Preparar hexágono'], ['T', 'Preparar texto livre'], ['F', 'Enquadrar o mapa'], ['⌘ / Ctrl K', 'Buscar em todo o projeto'], ['⌘ / Ctrl Z', 'Desfazer'], ['⌘ / Ctrl ⇧ Z', 'Refazer'], ['⌘ / Ctrl S', 'Salvar / exportar'], ['Shift + clique', 'Adicionar ideia à seleção'], ['Arrastar no papel', 'Mover o mapa'], ['Espaço + arrastar', 'Selecionar ideias por área'], ['G', 'Agrupar a seleção'], ['Alt + setas', 'Mover a seleção um passo'], ['Enter', 'Abrir detalhes do item ou criar no centro'], ['Setas no canvas', 'Navegar entre ideias'], ['Alt + arrastar título', 'Ajustar o título do grupo'], ['Esc', 'Cancelar ou voltar']].map(([k, t]) => `<div><kbd>${k}</kbd><span>${t}</span></div>`).join('')}</div><div class="notice info"><strong>Soltar conclui o movimento, em 2D e 3D.</strong> Esc cancela enquanto você arrasta. Um único Desfazer restaura posição e pertencimento. Lugares ocupados são rejeitados sem alterar a origem.</div><p class="fine-print">Na ferramenta Conectar, escolha Hexágonos, Grupos ou Misto. Conexões de grupo se prendem à membrana, não a uma ideia interna. O pertencimento acompanha o movimento por padrão em novos mapas; desative em “Ajustar esta vista” para fixar os grupos.</p><p class="fine-print">Clique seleciona sem abrir painéis; duplo clique abre detalhes. Arraste o papel para mover o mapa. No desktop, segure Espaço e arraste para selecionar ideias por área; Shift + Espaço + arraste adiciona à seleção existente. No touch, arrastar continua navegando. Use a roda ou dois dedos para aproximar.</p>`, { kind: 'help', eyebrow: 'Guia de trabalho', footer: btn('close-dialog', 'Voltar ao mapa', 'arrow', 'primary') }); }
    openAudit() { const diagnostics = [...validateProject(this.p), ...wikilinkDiagnostics(this.p), ...(this.session?.conflicts || []), ...(this.ui.lastDiagnostics || [])]; const ext = externalImages(this.p); this.dialog('Revisar o mapa', `<div class="diagnostic-stats">${[['Ideias', this.p.notes.length], ['Grupos', this.p.clusters.length], ['Ligações', this.p.relations.length], ['Vistas', this.p.views.length]].map(([k, v]) => `<div class="diagnostic-stat"><strong>${v}</strong><span>${k}</span></div>`).join('')}</div><div class="notice ${diagnostics.some(d => d.severity === 'error') ? 'danger' : 'info'}"><strong>${diagnostics.some(d => d.severity === 'error') ? 'Há pendências para resolver.' : 'Os arquivos do mapa são válidos.'}</strong> A validação verifica versões, IDs, destinos, coordenadas, campos estruturais e caminhos. Não substitui a revisão do conteúdo.</div>${diagnostics.length ? `<div class="diagnostic-list">${diagnostics.map(d => `<article class="diagnostic-item"><strong>${esc(d.code)}</strong><p>${esc(d.message)}</p>${d.path ? `<code>${esc(d.path)}</code>` : ''}</article>`).join('')}</div>` : '<p class="fine-print">Nenhum destino ausente ou ambíguo nos wikilinks encontrados.</p>'}<h3 class="section-title">Wikilinks</h3><p class="fine-print">Transformar [[referências]] em ligações é uma decisão explícita. Destinos ausentes ou ambíguos são preservados como texto e registrados acima.</p>${this.ui.presentation ? '' : btn('convert-wikilinks', 'Ligar referências com um único destino', 'connect', 'secondary')}<h3 class="section-title">Imagens externas · ${ext.length}</h3><p class="fine-print">Não são baixadas pelo editor, pela importação nem pela publicação. Incorpore uma imagem local para levá-la junto com o projeto.</p>${ext.map(url => `<div class="inspect-path">${esc(url)}</div>`).join('')}<h3 class="section-title">Limites explícitos</h3><p class="fine-print">5.000 notas · 1.000 grupos · 20.000 ligações · 2.000 anotações · 40 vistas. Até 2 MiB por nota, 8 MiB por imagem e 64 MiB de conteúdo descompactado por arquivo importado.</p>`, { kind: 'audit', eyebrow: 'Diagnóstico do projeto', footer: `${btn('export-audit', 'Exportar diagnóstico', 'download', 'secondary')}${btn('close-dialog', 'Fechar', '', 'primary')}` }); }
    openProject(tab = 'files') { const folders = typeof window.showDirectoryPicker === 'function'; const sourceNames = { browser: 'Rascunho no navegador', folder: 'Pasta local conectada', bundle: 'Para continuar editando aberto', legacy: 'JSON legado importado' }; let body = `<div class="dialog-tabs" role="tablist" aria-label="Projeto"><button data-action="project-tab" data-tab="files" role="tab" aria-selected="${tab === 'files'}">Arquivos</button><button data-action="project-tab" data-tab="meta" role="tab" aria-selected="${tab === 'meta'}">Sobre o mapa</button><button data-action="project-tab" data-tab="views" role="tab" aria-selected="${tab === 'views'}">Vistas</button><button data-action="project-tab" data-tab="data" role="tab" aria-selected="${tab === 'data'}">Informações e cores</button></div>`; let footer = ''; if (tab === 'files') {
        body += `<div class="source-card"><div class="eyebrow">Forma de trabalhar</div><h3>${sourceNames[this.source.kind]}</h3><p>${this.source.kind === 'folder' ? `Markdown e arquivos visuais em ${esc(this.source.name)}. Salvar grava nessa pasta; o rascunho continua sendo uma cópia de recuperação.` : this.source.kind === 'bundle' ? 'Você abriu uma cópia editável. As próximas alterações não mudam o original; salve uma nova cópia para mantê-las.' : this.source.kind === 'legacy' ? 'Esta importação é uma cópia no formato atual. Preserve o JSON original e salve uma nova cópia para continuar trabalhando.' : 'Este rascunho só está disponível neste navegador. Salve uma cópia do projeto ou conecte uma pasta para manter seus arquivos.'}</p></div><div class="file-actions">${fileAction('save', 'Salvar projeto', this.source.kind === 'folder' ? 'Gravar Markdown, vistas e manifest, com verificação de conflitos.' : 'Baixar uma cópia editável e preservar o rascunho local.', 'save')}${fileAction('new-project', 'Começar outro mapa', 'Mapa vazio, sistema, jornada, biblioteca ou demonstração.', 'plus')}${fileAction('open-folder', 'Abrir uma pasta editável', folders ? 'Usar notas Markdown e gravar alterações na pasta local.' : 'Este navegador não oferece escrita em diretórios.', 'folder', folders ? 'LOCAL' : 'ALTERNATIVA')}${fileAction('import-folder-copy', 'Importar pasta como cópia', 'Compatível com mais navegadores; a pasta original não será modificada.', 'folder', 'LOCAL')}${this.session ? fileAction('reload-folder', 'Reler a pasta', 'Disponível somente quando o mapa estiver salvo.', 'refresh') + fileAction('disconnect-folder', 'Desconectar pasta', 'O mapa permanece no navegador. Nenhum arquivo é apagado.', 'lock') : fileAction('connect-folder', 'Conectar este mapa a uma pasta', folders ? 'Escolha uma pasta vazia para gravar os arquivos deste mapa.' : 'Sem acesso a diretórios: uma cópia do projeto preserva a mesma estrutura de arquivos.', 'folder')}${fileAction('import-project', 'Abrir arquivo do projeto', 'Validar o arquivo completo antes de substituir este espaço de trabalho.', 'download')}${fileAction('import-markdown', 'Adicionar notas Markdown', 'As notas são adicionadas ao mapa atual, sem frontmatter obrigatório.', 'book')}${fileAction('export-backup', 'Fazer uma cópia de segurança', 'Notas, imagens e vistas em um arquivo editável e completo.', 'shield')}</div>`;
    }
    else if (tab === 'meta') {
        const m = this.p.meta;
        body += `<p class="fine-print">A identidade acompanha o projeto e suas publicações.</p><form id="meta-form" class="field-stack">${field('Título do mapa', 'title', m.title, 'text', 'required maxlength="240"')}${textarea('Descrição', 'description', m.description, 'rows="3"')}<div class="field-row">${field('Autoria', 'author', m.author)}${field('Licença', 'license', m.license)}</div>${field('Origem / referência', 'origin', m.origin)}${field('Data do projeto', 'date', m.date, 'date')}<div class="inspect-path">ID estável: ${esc(m.id)}</div></form>`;
        footer = btn('save-meta', 'Salvar informações', 'check', 'primary');
    }
    else if (tab === 'views') {
        body += `<p class="dialog-intro">Organize as mesmas ideias de outras formas.</p><p class="fine-print">Cada leitura mantém posições, aparência, eixos e preferências próprias. Títulos, textos, campos e pertencimentos continuam compartilhados.</p>${this.p.views.map(v => `<div class="view-row"><button data-action="switch-view-dialog" data-id="${esc(v.id)}"><span>${v.id === this.p.activeView ? '● ' : ''}${esc(v.title)}</span><small>${{ territories: 'Grupos', mosaic: 'Mosaico', axes: 'Eixos X/Y' }[v.grammar]}</small></button><div>${iconButton('rename-view', 'Renomear vista', 'edit', `data-id="${esc(v.id)}"`)}${this.p.views.length > 1 ? iconButton('delete-view', 'Excluir somente esta vista', 'trash', `data-id="${esc(v.id)}"`) : ''}</div></div>`).join('')}`;
        footer = btn('new-view', 'Criar outra vista', 'plus', 'primary');
    }
    else {
        body += `<p class="dialog-intro">Escolha os dados de cada ideia e como eles definem as cores.</p>${fileAction('fields-registry', 'Campos compartilhados', 'Tipos, opções e nomes comuns a notas e grupos.', 'index', String(this.p.fieldDefs.length))}${fileAction('visual-rules', 'Regras de aparência', 'Associar propriedades a cores, sem alterar grupo ou posição.', 'layers', String(this.p.visualRules.length))}${fileAction('audit', 'Revisar o mapa', 'Diagnósticos, wikilinks, limites e dependências externas.', 'shield')}`;
    } this.dialog('Opções do mapa', body, { kind: 'project', eyebrow: 'Arquivos e preferências', footer: footer || btn('close-dialog', 'Voltar ao mapa', '', 'secondary') }); }
    openNewProject() { const cards = [['empty', 'Um espaço em branco', 'Comece com uma ideia. A ferramenta só cria uma ideia no lugar que você escolher.', 'hex'], ['system', 'Sistema e grupos', 'Investigue ligações entre temas, condições de trabalho e arranjos de decisão.', 'layers'], ['journey', 'Jornada e caminhos', 'Construa uma sequência por contiguidade, com ligações pelas bordas.', 'connect'], ['library', 'Biblioteca de notas', 'Comece um caderno e acrescente seus próprios arquivos Markdown.', 'book'], ['demo', 'Explorar uma demonstração', 'Uma demonstração com seis grupos, trinta conceitos e vistas alternativas.', 'eye'], ['folder', 'Uma pasta que já existe', 'Traga seus textos locais. Markdown sem frontmatter também é bem-vindo.', 'folder'], ['bundle', 'Abrir arquivo do projeto', 'Retome um projeto salvo no seu computador.', 'download']]; this.dialog('Comece um mapa.', `<p class="dialog-intro">Escolha um ponto de partida. Você pode mudar a estrutura depois.</p><div class="option-grid">${cards.map(([key, title, description, ico]) => `<button class="option-card ${key === 'demo' ? 'full' : ''}" data-action="template" data-template="${key}"><span class="option-icon">${icon(ico, 25)}</span><h3>${title}</h3><p>${description}</p><span class="option-arrow">${icon('arrow', 19)}</span></button>`).join('')}</div>`, { kind: 'new', eyebrow: 'Começar sem amarrar o futuro' }); }
    openPublish() { const external = externalImages(this.p); this.dialog('Baixar ou apresentar', `<p class="dialog-intro">Compartilhe uma leitura ou entregue os arquivos para que outra pessoa continue o trabalho.</p><div class="file-actions">${fileAction('export-html', 'Para ler sem editar', 'HTML completo, com mapa, busca e documentos. Sem editor, servidor ou API de escrita.', 'book', 'SOMENTE LEITURA')}${fileAction('export-svg', 'Imagem do mapa', 'SVG com títulos, descrições, ligações e anotações. Pronto para navegador e documentos.', 'image', 'VETORIAL')}${fileAction('export-bundle', 'Para continuar editando', 'Arquivo .zip com Markdown, YAML, imagens e vistas. Editável no HexMap e fora dele.', 'folder', 'EDITÁVEL')}${fileAction('export-json', 'Dados em JSON', 'Uma cópia estruturada de todo o projeto, incluindo textos e imagens.', 'download', 'EDITÁVEL')}${fileAction('presentation', 'Apresentar o mapa', 'O mesmo mapa sem controles de edição. Busca, leitura e navegação permanecem.', 'expand', 'AO VIVO')}</div>${external.length ? `<div class="notice"><strong>${external.length} referência(s) a imagens externas.</strong> Não serão baixadas. A publicação preserva as referências como texto; incorpore imagens locais para torná-las visíveis e autocontidas.</div>` : '<p class="fine-print">Nenhuma dependência de imagem externa encontrada. As mídias incorporadas acompanham o projeto.</p>'}<p class="fine-print">A publicação usa a vista atual: ${esc(this.v.title)}. Ela não altera os arquivos originais.</p>`, { kind: 'publish', eyebrow: 'Baixar uma cópia' }); }
    routeFromLocation() {
        if (window.hexmapCanvas) { void window.hexmapCanvas.mount(this); return true; }
        if (location.pathname === '/salas/nova') {
            this.openRoomSource();
            return true;
        }
        const roomMatch = location.pathname.match(/^\/salas\/([^/]+)$/);
        if (roomMatch) {
            void this.connectRoom(decodeURIComponent(roomMatch[1]));
            return true;
        }
        if (location.pathname === '/entrar' || location.pathname === '/acesso') {
            const params = new URLSearchParams(location.hash.slice(1));
            const key = location.pathname === '/entrar' ? 'invite' : 'grant';
            const token = params.get(key);
            history.replaceState(null, '', location.pathname);
            if (token)
                location.pathname === '/entrar' ? void this.openInvite(token) : this.openGrant(token);
            else
                this.dialog('Link incompleto', '<p class="dialog-intro">O código de acesso não está presente neste link.</p>', { kind: 'access-error', footer: btn('close-dialog', 'Voltar', '', 'primary') });
            return true;
        }
        return false;
    }
    openRoomSource() {
        const folders = 'webkitdirectory' in document.createElement('input');
        const current = this.p['x-demo'] ? 'a demonstração aberta' : `“${this.p.meta.title}”`;
        this.dialog('Qual mapa vai para a sala?', `<p class="dialog-intro">Abra o projeto que está no seu computador antes de criar a sala. O navegador funciona como ponte segura: você escolhe os arquivos aqui e só a cópia confirmada é enviada.</p><div class="file-actions">${fileAction('room-open-folder', 'Abrir uma pasta do computador', folders ? 'Importar Markdown, manifest, vistas e imagens como uma cópia local.' : 'Este navegador não oferece seleção de pastas; use um arquivo do projeto.', 'folder', folders ? 'RECOMENDADO' : 'INDISPONÍVEL', folders ? '' : 'disabled')}${fileAction('room-import-project', 'Abrir arquivo do projeto', 'Escolher um projeto portátil salvo no computador.', 'download', 'LOCAL')}${fileAction('room-use-current', this.p['x-demo'] ? 'Usar a demonstração atual' : 'Usar o mapa já aberto', `Continuar com ${esc(current)}. Nada será enviado antes da confirmação final.`, 'connect', this.p['x-demo'] ? 'DEMONSTRAÇÃO' : 'ABERTO')}</div><div class="notice info"><strong>A pasta não vira uma pasta na nuvem.</strong> A sala recebe uma cópia independente. Para trazer mudanças locais futuras, abra o projeto novamente e crie outra sala; para levar mudanças da sala ao computador, exporte uma cópia.</div>`, { kind: 'room-source', eyebrow: 'Colaboração opcional · projeto local primeiro', footer: btn('close-dialog', 'Continuar sem compartilhar', '', 'secondary') });
    }
    async connectRoom(roomId) {
        this.source = { kind: 'room', name: roomId };
        this.roomState = { state: 'connecting', revision: 0 };
        this.drawAll();
        this.room = new RoomAdapter(roomId, {
            onState: state => { this.roomState = state; if (!['ready','archived'].includes(state.state)) this.updateRoomPresence([]); this.renderHeader(); this.renderTools(); this.renderInspector(); this.renderStatus(); },
            onSnapshot: (project, info) => { const draft = this.captureRoomDraft(); this.roomState = { ...info, state: 'syncing' }; this.store.replace(this.roomProject(project)); requestAnimationFrame(() => { draft ? this.restoreRoomDraft(draft) : this.fit(); }); },
            onAccepted: (project, _event, info) => { const draft = this.captureRoomDraft(); this.roomState = { ...info, state: 'ready' }; this.store.replace(this.roomProject(project)); if (draft) requestAnimationFrame(() => this.restoreRoomDraft(draft)); },
            onPresence: participants => {
                const changed = participants.some(person => !this.roomParticipants.some(row => row.actorId === person.actorId));
                this.updateRoomPresence(participants);
                if (changed) void this.loadRoomParticipants().catch(error => this.fail(error));
            },
            onLocks: locks => { this.roomLocks = locks.filter(lock => lock.actorId !== this.room?.actorId); this.renderMap(); this.renderStatus(); },
            onDragPreviews: previews => this.setRemoteDrags(previews),
            onError: error => this.fail(error),
        });
        try {
            await this.room.connect();
            const session = await jsonRequest('/api/v1/session');
            let tabId = '';
            try { tabId = sessionStorage.getItem('hexmap-room-tab') || crypto.randomUUID(); sessionStorage.setItem('hexmap-room-tab', tabId); } catch { tabId = crypto.randomUUID(); }
            try { this.roomDrafts = await new DraftStore({ principalId: session.principalId, roomId, tabId }).open(); }
            catch { if (!window.hexmapCanvas) this.toast('Rascunhos neste dispositivo estão indisponíveis. Copie o texto antes de sair da página.', 'error', 8000); }
            await this.loadRoomParticipants();
            this.room.updatePresence(this.ui.selected, this.v.id, this.ui.projection);
            try {
                const recoveryKey = sessionStorage.getItem(`hexmap-recovery:${roomId}`);
                if (recoveryKey) {
                    sessionStorage.removeItem(`hexmap-recovery:${roomId}`);
                    this.showRecoveryKey(recoveryKey);
                }
            }
            catch {}
        }
        catch (error) {
            this.room = null;
            this.fail(error);
            this.dialog('Não foi possível abrir a sala', `<p class="dialog-intro">${esc(error.message)}</p><div class="notice">Use o link de convite completo ou peça um novo acesso à pessoa responsável.</div>`, { kind: 'room-error', footer: btn('close-dialog', 'Fechar', '', 'primary') });
        }
    }
    async openShare() {
        if (this.room)
            return this.openInviteCreator();
        try {
            const session = await jsonRequest('/api/v1/session');
            if (!session.authenticated || !session.capabilities.includes('createRoom')) {
                this.grantContinueToShare = true;
                session.roomCreation === 'public' ? this.openPublicCreator(session.displayName || '') : this.openGrant();
                return;
            }
            const files = projectFiles(this.p);
            const bytes = [...files.values()].reduce((sum, value) => sum + value.length, 0);
            this.shareSession = session;
            this.dialog('Criar uma sala compartilhada', `<p class="dialog-intro">Confira o escopo antes de criar uma cópia colaborativa. Sua pasta e seu rascunho local não serão sincronizados automaticamente.</p><div class="diagnostic-stats">${[['Arquivos', files.size], ['Ideias', this.p.notes.length], ['Vistas', this.p.views.length], ['Tamanho', `${(bytes / 1024).toFixed(1)} KiB`]].map(([key, value]) => `<div class="diagnostic-stat"><strong>${esc(value)}</strong><span>${key}</span></div>`).join('')}</div><div class="notice"><strong>Será criada uma cópia separada.</strong> Notas, frontmatter, grupos, ligações, vistas e assets incorporados passam a ser acessíveis aos participantes convidados.</div><p class="fine-print">Não são incluídos .git, backups, staging, segredos ou arquivos externos ao projeto serializado.</p>`, { kind: 'share-create', eyebrow: 'Colaboração opcional', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('create-room', 'Criar sala', 'connect', 'primary')}` });
        }
        catch (error) { this.fail(error); }
    }
    async createRoom() {
        if (!this.shareSession?.csrfToken)
            return;
        this.setBusy(true, 'Validando e criando a sala…');
        try {
            const created = await jsonRequest('/api/v1/rooms', {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-hexmap-csrf': this.shareSession.csrfToken, 'idempotency-key': crypto.randomUUID() },
                body: JSON.stringify({ project: this.p }),
            });
            try { sessionStorage.setItem(`hexmap-recovery:${created.roomId}`, created.recoveryKey); } catch {}
            location.assign(`/salas/${encodeURIComponent(created.roomId)}`);
        }
        catch (error) { this.fail(error); }
        finally { this.setBusy(false); }
    }
    async openInviteCreator() {
        if (this.room.role !== 'owner')
            return this.toast('Somente a pessoa responsável pode criar convites.', 'info');
        this.dialog('Convidar para esta sala', `<p class="dialog-intro">Crie um convite para uma pessoa ou um agente colaborar com identidade própria.</p><form id="invite-form" class="field-stack"><label><span>O que este convite permite?</span><select name="role"><option value="editor">Editar o mapa</option><option value="reader">Apenas visualizar</option></select></label></form><div class="notice info"><strong>Um convite por participante.</strong> Assim você reconhece cada pessoa ou agente no histórico e pode revogar acessos separadamente.</div>`, { kind: 'invite-create', eyebrow: '', className: 'collaboration-dialog invite-create-dialog', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('create-invite', 'Criar convite', 'connect', 'primary')}` });
    }
    async createInvite() {
        try {
            const session = await jsonRequest('/api/v1/session');
            const role = new FormData($('#invite-form')).get('role');
            const invite = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.room.roomId)}/invites`, {
                method: 'POST', headers: { 'content-type': 'application/json', 'x-hexmap-csrf': session.csrfToken }, body: JSON.stringify({ role }),
            });
            const link = `${location.origin}/entrar#invite=${encodeURIComponent(invite.token)}`;
            this.currentInviteLink = link;
            const permission = role === 'editor' ? 'Pode editar' : 'Somente leitura';
            this.dialog('Convite criado', `<p class="dialog-intro">Escolha quem vai receber. O acesso só começa quando o convite for aceito.</p><div class="invite-link-preview"><span>Link de convite</span><code id="invite-link">${esc(link)}</code><span class="badge">${esc(permission)}</span></div><div class="collaboration-options">${collaborationAction('copy-invite', 'Enviar para uma pessoa', 'Copia um link para abrir no navegador.', 'connect')}${collaborationAction('copy-agent-instructions', 'Usar com um agente', 'Copia uma instrução pronta para ChatGPT, Claude ou outro agente.', 'cube')}</div><p class="fine-print collaboration-footnote">Este convite vale para uma entrada. Crie outro para cada pessoa ou agente e revogue o acesso quando não for mais necessário.</p>`, { kind: 'invite-ready', eyebrow: '', className: 'collaboration-dialog invite-ready-dialog', footer: btn('close-dialog', 'Concluir', '', 'primary') });
        }
        catch (error) { this.fail(error); }
    }
    updateRoomPresence(participants) {
        this.participants = participants;
        this.renderStatus();
        const live = new Set(participants.map(person => person.actorId));
        for (const badge of $$('#modal .presence[data-actor]')) {
            const online = live.has(badge.dataset.actor);
            badge.classList.toggle('is-online', online);
            badge.textContent = online ? 'No app' : participants.length ? 'Fora do app' : 'Verificando…';
        }
    }
    async loadRoomParticipants() {
        if (!this.room)
            return [];
        const result = await jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.room.roomId)}/participants`);
        this.roomParticipants = result.participants;
        this.renderHeader();
        this.renderStatus();
        return result.participants;
    }
    showRecoveryKey(recoveryKey) {
        this.currentRecoveryKey = recoveryKey;
        this.dialog('Salve a chave da sala', `<p class="dialog-intro">Ela permite recuperar o controle desta sala se você trocar de navegador ou perder esta sessão.</p><div class="recovery-key-block"><span>Chave de recuperação</span><code id="recovery-key">${esc(recoveryKey)}</code></div><div class="security-note">${icon('shield', 22)}<span><strong>Guarde em um lugar seguro.</strong> Não envie junto com convites: quem tiver esta chave poderá assumir a sala.</span></div>`, { kind: 'recovery-key', eyebrow: '', className: 'collaboration-dialog recovery-dialog', footer: `${btn('copy-recovery-key', 'Copiar', 'connect', 'secondary')}${btn('download-recovery-key', 'Baixar chave', 'download', 'primary')}` });
    }
    roomProject(project) {
        const local = clone(project);
        if (this.roomViewId && local.views.some(view => view.id === this.roomViewId))
            local.activeView = this.roomViewId;
        else
            this.roomViewId = local.activeView;
        return local;
    }
    captureRoomDraft() {
        const form = $('#content-form[data-dirty="true"]');
        if (!this.room || !form || !this.ui.selection)
            return null;
        return { entityId: this.ui.selection.id, type: this.ui.selection.type, values: [...new FormData(form).entries()], baseRevision: this.room.revision, savedAt: new Date().toISOString() };
    }
    restoreRoomDraft(draft) {
        if (!draft || this.ui.selection?.id !== draft.entityId || !this.ui.editing)
            return;
        const form = $('#content-form');
        if (!form)
            return;
        for (const [name, value] of draft.values) {
            const input = form.elements.namedItem(name);
            if (input && 'value' in input) input.value = value;
        }
        form.dataset.dirty = 'true';
        this.updateEditorPreview();
    }
    async saveRoomDraft() {
        const draft = this.captureRoomDraft();
        if (!draft || !this.roomDrafts)
            return;
        try { await this.roomDrafts.save(draft.entityId, draft); }
        catch { this.toast('Não foi possível preservar o rascunho neste dispositivo. Copie o texto antes de continuar.', 'error', 8000); }
    }
    async discardRoomDraft(entityId = this.ui.selection?.id) {
        if (!entityId || !this.roomDrafts)
            return;
        try { await this.roomDrafts.remove(entityId); } catch {}
    }
    async startContentEditing(type = this.ui.selection?.type, id = this.ui.selection?.id) {
        if (!type || !id)
            return;
        if (this.room) {
            const kind = type === 'hex' ? 'note' : type;
            try { await this.room.beginEdit([`${kind}:${id}`]); }
            catch (error) { this.fail(error); return; }
        }
        this.ui.inspectorOpen = true;
        this.ui.editing = true;
        this.ui.editorMode = ['hex','cluster'].includes(type) ? 'visual' : 'edit';
        this.ui.tab = 'content';
        this.renderInspector();
        if (this.roomDrafts) {
            const draft = await this.roomDrafts.load(id).catch(() => null);
            if (draft) {
                this.restoreRoomDraft(draft);
                this.toast('Rascunho deste dispositivo restaurado.', 'info');
            }
        }
        $('#content-title')?.focus();
    }
    async openParticipants() {
        if (!this.room)
            return;
        try {
            const [participants, activity] = await Promise.all([
                this.loadRoomParticipants(),
                jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.room.roomId)}/activity?limit=30`),
            ]);
            const live = new Set(this.participants.map(item => item.actorId));
            const roleName = { owner: 'Responsável pela sala', editor: 'Pode editar', reader: 'Somente leitura' };
            const manage = this.room.role === 'owner';
            const people = participants.map(person => `<div class="participant-row"><span class="participant-avatar" style="--participant:${esc(person.color)}">${esc(initials(person.displayName))}</span><span class="participant-identity"><strong>${esc(person.displayName)}</strong><small>${esc(roleName[person.role])}</small></span><span data-actor="${esc(person.actorId)}" class="presence ${live.has(person.actorId) ? 'is-online' : ''}">${live.has(person.actorId) ? 'No app' : live.size ? 'Fora do app' : 'Verificando…'}</span>${manage && person.role !== 'owner' ? `<span class="participant-actions">${btn('member-role', person.role === 'editor' ? 'Tornar leitor' : 'Tornar editor', '', 'small secondary', `data-member="${esc(person.membershipId)}" data-role="${person.role === 'editor' ? 'reader' : 'editor'}"`)}${btn('member-revoke', 'Revogar', '', 'small quiet', `data-member="${esc(person.membershipId)}"`)}</span>` : ''}</div>`).join('');
            const events = activity.items.map(item => `<div class="activity-row"><span class="activity-marker"></span><span><strong>${esc(item.label)}</strong><small>${esc(item.displayName)} · revisão ${item.revision} · ${esc(new Date(item.committedAt).toLocaleString('pt-BR'))}</small></span></div>`).join('') || `<div class="collaboration-empty">${icon('book', 22)}<span><strong>Nenhuma alteração confirmada ainda.</strong><small>As ações aparecerão aqui com autoria e revisão.</small></span></div>`;
            const management = manage ? `<h3 class="section-title">Gestão da sala</h3><div class="file-actions">${fileAction(this.roomState?.state === 'archived' ? 'room-reopen' : 'room-archive', this.roomState?.state === 'archived' ? 'Reabrir sala' : 'Arquivar sala', this.roomState?.state === 'archived' ? 'Voltar a aceitar edições.' : 'Tornar a sala somente leitura sem apagar conteúdo.', 'folder')}${fileAction('room-delete-dialog', 'Excluir sala', 'Bloqueia acessos imediatamente e agenda remoção dos dados ativos.', 'trash')}</div>` : `<div class="file-actions">${fileAction('room-leave', 'Sair da sala', 'Encerra seu acesso sem apagar a sala.', 'arrow')}</div>`;
            this.dialog('Participantes e atividade', `<div class="dialog-meta"><span>${participants.length} ${participants.length === 1 ? 'participante' : 'participantes'}</span><span>Revisão ${this.room.revision}</span></div><section class="collaboration-section"><h3>Na sala</h3><div class="participant-list">${people}</div></section><section class="collaboration-section"><h3>Atividade recente</h3><div class="activity-list">${events}</div>${this.room.role === 'reader' ? '' : btn('room-undo', 'Desfazer minha última ação', 'undo', 'secondary collaboration-undo')}</section>${management}<p class="fine-print collaboration-footnote">A presença indica quem está com o mapa aberto no navegador. As ações de agentes via MCP aparecem no histórico.</p>`, { kind: 'participants', eyebrow: '', className: 'collaboration-dialog participants-dialog', footer: `${btn('room-export', 'Exportar cópia local', 'download', 'secondary')}${btn('close-dialog', 'Voltar', '', 'primary')}` });
        }
        catch (error) { this.fail(error); }
    }
    async roomRequest(path, options = {}) {
        const session = await jsonRequest('/api/v1/session');
        return jsonRequest(`/api/v1/rooms/${encodeURIComponent(this.room.roomId)}${path}`, {
            ...options,
            headers: { 'content-type': 'application/json', 'x-hexmap-csrf': session.csrfToken, ...(options.headers || {}) },
        });
    }
    async exportRoom() {
        try {
            const exported = await this.roomRequest('/exports', { method: 'POST', body: JSON.stringify({ revision: this.room.revision }) });
            const response = await fetch(exported.downloadUrl, { credentials: 'same-origin' });
            if (!response.ok)
                throw new HexmapError('EXPORT_FAILED', 'A exportação não pôde ser baixada.');
            fileDownload(exported.filename, await response.blob(), 'application/zip');
            this.toast(`Cópia independente da revisão ${exported.revision} preparada. Alterações nela não retornam à sala.`, 'success', 8000);
        }
        catch (error) { this.fail(error); }
    }
    async undoRoom() {
        if (!this.room)
            return;
        try {
            const result = await this.room.undo();
            this.toast(result.label || 'Ação desfeita.', 'success');
            if (this.ui.modal === 'participants')
                await this.openParticipants();
        }
        catch (error) { this.fail(error); }
    }
    async changeMember(membershipId, role = null, revoke = false) {
        try {
            await this.roomRequest(`/members/${encodeURIComponent(membershipId)}`, { method: 'PATCH', body: JSON.stringify({ role, revoke }) });
            await this.openParticipants();
        }
        catch (error) { this.fail(error); }
    }
    async changeRoomState(action) {
        try {
            await this.roomRequest(`/${action}`, { method: 'POST', body: '{}' });
            this.closeDialog();
            this.toast(action === 'archive' ? 'Sala arquivada. O conteúdo permanece disponível para leitura e exportação.' : 'Sala reaberta para edição.', 'success');
        }
        catch (error) { this.fail(error); }
    }
    openDeleteRoom() {
        this.dialog('Excluir esta sala?', `<p class="dialog-intro">O acesso será bloqueado imediatamente. A remoção dos dados ativos será agendada; backups expiram segundo a retenção operacional.</p><form id="delete-room-form">${field('Digite o título para confirmar', 'confirmation', '', 'text', `required autocomplete="off" placeholder="${esc(this.p.meta.title)}"`)}</form><div class="notice danger">Esta ação não é o mesmo que sair ou arquivar. Você pode exportar uma cópia antes, mas isso não é obrigatório.</div>`, { kind: 'room-delete', eyebrow: 'Ação destrutiva', footer: `${btn('room-export', 'Exportar antes', 'download', 'secondary')}${btn('delete-room-confirm', 'Excluir sala', 'trash', 'primary')}` });
    }
    async deleteRoom() {
        const confirmation = new FormData($('#delete-room-form')).get('confirmation');
        try {
            await this.roomRequest('', { method: 'DELETE', body: JSON.stringify({ confirmation }) });
            location.assign('/');
        }
        catch (error) { this.fail(error); }
    }
    async leaveRoom() {
        try {
            await this.roomRequest('/leave', { method: 'POST', body: '{}' });
            location.assign('/');
        }
        catch (error) { this.fail(error); }
    }
    async openInvite(token) {
        this.pendingInvite = token;
        try {
            const invitation = await jsonRequest('/api/v1/invites/inspect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invite: token }) });
            this.dialog('Entrar numa sala compartilhada', `<p class="dialog-intro">O convite oferece acesso de ${invitation.role === 'editor' ? 'edição' : 'leitura'}. O nome da sala só será revelado depois da entrada.</p><form id="join-form">${field('Como você quer aparecer', 'displayName', '', 'text', 'required autofocus maxlength="80"')}</form>`, { kind: 'invite-redeem', eyebrow: 'Convite privado', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('redeem-invite', 'Entrar na sala', 'arrow', 'primary')}` });
        }
        catch (error) { this.fail(error); }
    }
    async redeemInvite() {
        const displayName = new FormData($('#join-form')).get('displayName');
        if (!String(displayName || '').trim())
            return this.toast('Informe como você quer aparecer.', 'error');
        try {
            const result = await jsonRequest('/api/v1/invites/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invite: this.pendingInvite, displayName }) });
            this.pendingInvite = null;
            location.assign(`/salas/${encodeURIComponent(result.roomId)}`);
        }
        catch (error) { this.fail(error); }
    }
    openGrant(token = '') {
        this.pendingGrant = token;
        const code = token ? '' : field('Código de ativação', 'grant', '', 'password', 'required autofocus autocomplete="off" spellcheck="false"');
        const focus = token ? 'autofocus ' : '';
        this.dialog('Ativar criação de salas', `<p class="dialog-intro">Informe o código fornecido por quem administra este servidor. A ativação fica vinculada a este navegador e não será exigida a cada sala.</p><form id="grant-form" class="field-stack">${code}${field('Seu nome', 'displayName', '', 'text', `required ${focus}maxlength="80" autocomplete="name"`)}</form><div class="notice info"><strong>O código só pode ser usado uma vez.</strong> Entrar em salas por convite não exige ativação. Seu mapa continua local até você confirmar a criação da sala.</div>`, { kind: 'grant-redeem', eyebrow: 'Colaboração opcional · acesso autorizado', footer: `${btn('close-dialog', 'Continuar localmente', '', 'secondary')}${btn('redeem-grant', token ? 'Ativar' : 'Ativar e continuar', 'check', 'primary')}` });
    }
    openPublicCreator(displayName = '') {
        this.dialog('Como você quer aparecer?', `<p class="dialog-intro">A criação de salas é pública. Escolha o nome que pessoas e agentes verão nesta colaboração.</p><form id="public-session-form" class="field-stack">${field('Seu nome', 'displayName', displayName, 'text', 'required autofocus maxlength="80" autocomplete="name"')}</form><div class="notice info"><strong>Não é necessário código nem cadastro.</strong> Sua identidade e suas salas ficam vinculadas a este navegador. Guarde a chave de recuperação exibida ao criar cada sala.</div>`, { kind: 'public-session', eyebrow: 'Colaboração pública · identidade local', footer: `${btn('close-dialog', 'Continuar localmente', '', 'secondary')}${btn('create-public-session', 'Continuar', 'check', 'primary')}` });
    }
    async createPublicSession() {
        const displayName = new FormData($('#public-session-form')).get('displayName');
        if (!String(displayName || '').trim())
            return this.toast('Informe como você quer aparecer.', 'error');
        try {
            await jsonRequest('/api/v1/session/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName }) });
            if (this.grantContinueToShare) {
                this.grantContinueToShare = false;
                await this.openShare();
            }
            else
                location.assign('/salas/nova');
        }
        catch (error) { this.fail(error); }
    }
    async redeemGrant() {
        const form = new FormData($('#grant-form'));
        const displayName = form.get('displayName');
        const grant = this.pendingGrant || String(form.get('grant') || '').trim();
        if (!grant)
            return this.toast('Informe o código de ativação.', 'error');
        if (!String(displayName || '').trim())
            return this.toast('Informe seu nome.', 'error');
        try {
            await jsonRequest('/api/v1/creator-grants/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant, displayName }) });
            this.pendingGrant = null;
            if (this.grantContinueToShare) {
                this.grantContinueToShare = false;
                await this.openShare();
            }
            else
                location.assign('/salas/nova');
        }
        catch (error) { this.fail(error); }
    }
    openViewSettings() { const v = this.v, p = v.preferences; const numeric = this.p.fieldDefs.filter(f => f.type === 'number'); const axis = (key, label) => { const a = v.axes[key]; return `<fieldset><legend>${label}</legend>${field('Nome do eixo', `${key}Label`, a.label)}<div class="field-row">${field('Extremo inicial', `${key}Low`, a.low)}${field('Extremo final', `${key}High`, a.high)}</div><div class="field-row">${field('Valor mínimo', `${key}Min`, a.min, 'number', 'step="any"')}${field('Valor máximo', `${key}Max`, a.max, 'number', 'step="any"')}</div><label><span>Campo numérico associado</span><select name="${key}Field">${option('', 'Somente posição normalizada', a.field)}${numeric.map(f => option(f.key, f.label, a.field)).join('')}</select></label><small class="help-text">Com um campo associado, arrastar a ideia atualiza seu valor. Sem campo, apenas a posição desta vista muda.</small></fieldset>`; }; this.dialog('Ajustar esta vista', `<form id="view-form" class="field-stack"><p class="fine-print">Estas escolhas pertencem à leitura “${esc(v.title)}”, não ao conteúdo das notas.</p><div class="field-row"><div>${check('hulls', 'Membranas dos grupos', p.hulls, 'Nos eixos, os grupos aparecem pela chave editorial, sem envolver pontos dispersos.')}${check('grid', 'Grade axial discreta · 2D', p.grid)}${check('relations', 'Ligações explícitas', p.relations)}</div><div>${check('labels', 'Títulos das ideias', p.labels)}${check('semanticZoom', 'Zoom semântico', p.semanticZoom, 'Reduz detalhes e ligações secundárias em mapas grandes. Títulos continuam visíveis; a fonte se ajusta à peça.')}</div></div><div class="notice">${check('autoGroup', 'Entrar e sair de grupos ao mover', p.autoGroup, 'Ativado em novos mapas. Soltar dentro da membrana ou encostado a um grupo inclui a ideia; levar para fora a desvincula. Arrastar o grupo inteiro preserva seus membros. Desmarque para fixar os pertencimentos.')}</div>${v.grammar === 'axes' ? axis('x', 'Eixo horizontal · X') + axis('y', 'Eixo vertical · Y') : ''}<label><span>Altura em 3D</span><select name="heightField">${option('', 'Espessura uniforme · nenhuma variável de altura', p.heightField)}${numeric.map(f => option(f.key, f.label, p.heightField)).join('')}</select></label><small class="help-text">Altura só representa um campo explícito e legendado. A projeção 3D não altera as coordenadas nem os textos.</small>${check('saveViewport', 'Guardar este enquadramento na leitura', false)}</form>`, { kind: 'view-settings', eyebrow: 'Preferências da leitura', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('save-view-settings', 'Aplicar leitura', 'check', 'primary')}` }); }
    saveViewSettings() { const f = new FormData($('#view-form')); const prefs = {}, saveViewport = f.has('saveViewport'), viewport = clone(this.camera); for (const k of ['hulls', 'grid', 'relations', 'labels', 'semanticZoom', 'autoGroup'])
        prefs[k] = f.has(k); prefs.heightField = f.get('heightField'); if (this.v.grammar === 'axes') {
        for (const key of ['x', 'y'])
            if (!Number.isFinite(Number(f.get(`${key}Min`))) || Number(f.get(`${key}Max`)) <= Number(f.get(`${key}Min`)))
                return this.toast('Cada valor máximo precisa ser maior que o mínimo.', 'error');
    } this.closeDialog(); this.mutate('Ajustar leitura', p => { const v = activeView(p); Object.assign(v.preferences, prefs); if (v.grammar === 'axes')
        for (const key of ['x', 'y'])
            v.axes[key] = { label: f.get(`${key}Label`) || key.toUpperCase(), low: f.get(`${key}Low`), high: f.get(`${key}High`), min: Number(f.get(`${key}Min`)), max: Number(f.get(`${key}Max`)), field: f.get(`${key}Field`) }; if (saveViewport)
        v.viewport = viewport; }); this.renderMap(); this.renderCameraControls(); this.toast(saveViewport ? 'Leitura aplicada e enquadramento preservado.' : 'Leitura aplicada.', 'success'); }
    openNewView(id = null) { const v = id ? this.p.views.find(v => v.id === id) : null; this.dialog(v ? 'Renomear esta vista' : 'Outra leitura, as mesmas notas', `<p class="dialog-intro">${v ? 'O nome ajuda a reconhecer a intenção desta vista.' : 'Começamos com uma cópia das posições e da aparência atuais, sem duplicar nenhuma nota.'}</p><form id="new-view-form">${field('Nome da leitura', 'title', v?.title || 'Outra perspectiva', 'text', 'autofocus required maxlength="120"')}<input type="hidden" name="id" value="${esc(id || '')}"></form>`, { kind: 'new-view', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('save-new-view', v ? 'Renomear' : 'Criar vista', 'check', 'primary')}` }); }
    openFields() { this.dialog('O contexto tem suas próprias palavras', `<p class="dialog-intro">Um vocabulário compartilhado de propriedades, sem apagar o que veio das suas notas.</p><div class="registry-list">${this.p.fieldDefs.map(d => `<div class="registry-row"><div><strong>${esc(d.label)}</strong><small>${esc(d.key)} · ${esc(FIELD_TYPES[d.type] || d.type)}</small></div>${iconButton('edit-field', 'Editar campo', 'edit', `data-key="${esc(d.key)}"`)}${iconButton('delete-field', 'Remover definição sem apagar valores', 'trash', `data-key="${esc(d.key)}"`)}</div>`).join('') || '<p class="fine-print">Ainda não há campos cadastrados.</p>'}</div><div class="notice">Remover uma definição não apaga valores existentes. Eles continuam preservados como propriedades não cadastradas do frontmatter.</div>`, { kind: 'fields', eyebrow: 'Campos compartilhados', footer: btn('new-field', 'Criar campo', 'plus', 'primary') }); }
    openField(key = null) { const d = this.p.fieldDefs.find(d => d.key === key); const types = { text: 'Texto curto', longtext: 'Texto longo', markdown: 'Markdown', number: 'Número', date: 'Data', boolean: 'Sim / não', select: 'Seleção', multiselect: 'Seleção múltipla', url: 'URL', color: 'Cor', image: 'Imagem / URL' }; this.dialog(d ? 'Editar definição' : 'Criar um campo compartilhado', `<form id="field-definition-form" class="field-stack">${field('Nome legível', 'label', d?.label || '', 'text', 'required autofocus')}${field('Chave no frontmatter', 'key', d?.key || '', 'text', `pattern="[a-zA-Z][a-zA-Z0-9_-]*" required ${d ? 'readonly' : ''}`)}<label><span>Tipo do valor</span><select name="type">${Object.entries(types).map(([key, label]) => option(key, label, d?.type || 'text')).join('')}</select></label>${textarea('Opções de seleção · uma por linha', 'options', (d?.options || []).join('\n'), 'rows="4"')}<small class="help-text">As opções são usadas em seleção e seleção múltipla. Alterar a definição nunca converte nem descarta silenciosamente valores existentes.</small></form>`, { kind: 'new-field', eyebrow: 'Propriedade do conteúdo', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('save-field', 'Salvar definição', 'check', 'primary')}` }); }
    openVisualRules() { this.dialog('Cor como pista, não como única semântica', `<p class="dialog-intro">As regras afetam a apresentação. Não mudam o grupo, a posição ou o conteúdo.</p>${this.p.visualRules.map((r, i) => `<div class="registry-row"><span><strong>${esc(r.field)} ${esc(r.operator || 'eq')} ${esc(r.value)}</strong><small>Cor: ${esc(r.color)}</small></span>${iconButton('delete-rule', 'Excluir regra', 'trash', `data-index="${i}"`)}</div>`).join('') || '<p class="fine-print">Nenhuma regra cadastrada.</p>'}<form id="visual-rule-form" class="field-stack"><label><span>Campo</span><select name="field" required><option value="">Selecione um campo</option>${this.p.fieldDefs.map(d => option(d.key, d.label, '')).join('')}</select></label><label><span>Quando o valor</span><select name="operator"><option value="eq">É igual a</option><option value="contains">Contém</option><option value="gt">É maior que</option><option value="lt">É menor que</option></select></label>${field('Valor de referência', 'value', '')}${field('Cor resultante', 'color', PALETTE[0], 'color')}</form><small class="help-text">Cor própria da ideia tem prioridade; depois valem as regras e, por último, a cor do grupo. Seleção também tem contorno e contexto textual.</small>`, { kind: 'rules', eyebrow: 'Regras visuais', footer: `${btn('close-dialog', 'Fechar', '', 'secondary')}${btn('save-rule', 'Adicionar regra', 'plus', 'primary')}` }); }
    openEntityMenu() { const s = this.ui.selection, item = this.selectedEntity; if (!s || !item)
        return; let body = `<p class="dialog-intro">${esc(item.title || item.label || 'Relação')}</p>`; if (s.type === 'hex')
        body += `<form id="membership-form" class="field-stack"><label><span>Grupo desta ideia</span><select name="clusterId">${option('', 'Sem grupo', this.p.memberships[s.id] || '')}${this.p.clusters.map(c => option(c.id, c.title, this.p.memberships[s.id])).join('')}</select></label>${btn('save-membership', 'Aplicar pertencimento', 'check', 'secondary')}</form><p class="fine-print">Escolher um grupo não muda a posição da ideia.</p>${fileAction('group-selection', 'Formar um novo grupo', 'O novo grupo receberá a seleção atual.', 'layers')}`; if (s.type === 'cluster')
        body += fileAction('dissolve-selected', 'Dissolver grupo', 'As notas permanecem no mesmo lugar, sem pertencimento. Ligações feitas com o grupo serão removidas; desfazer restaura tudo.', 'layers'); body += fileAction('delete-selected', s.type === 'hex' ? 'Retirar ideia deste mapa' : 'Excluir este item', s.type === 'hex' ? 'Não apaga automaticamente o arquivo Markdown da pasta. As ligações com a ideia são removidas.' : 'A operação inteira pode ser desfeita.', 'trash'); this.dialog('Trabalhar com este item', body, { kind: 'entity-menu', eyebrow: LABELS[s.type] }); }
    openGroupSelection() { const ids = this.ui.selected.length ? this.ui.selected : this.ui.selection?.type === 'hex' ? [this.ui.selection.id] : []; if (!ids.length)
        return this.toast('Selecione uma ou mais ideias com Shift + clique.', 'info'); this.groupingIds = [...ids]; this.dialog('Agrupar ideias', `<p class="dialog-intro">${ids.length} ideia(s) formarão um grupo semântico. As posições serão preservadas.</p><form id="group-form" class="field-stack">${field('Título do grupo', 'title', 'Novo grupo', 'text', 'autofocus required')}${field('Cor do grupo', 'color', PALETTE[this.p.clusters.length % PALETTE.length], 'color')}</form><p class="fine-print">A criação remapeia ligações de antigos grupos que ficaram vazios e remove ligações internas redundantes. Tudo pode ser desfeito.</p>`, { kind: 'group', eyebrow: 'Agrupar explicitamente', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('save-group', 'Formar grupo', 'layers', 'primary')}` }); }
    setBusy(value, label = 'Validando arquivos…') { this.busy = value; $('#busy').hidden = !value; $('#busy-label').textContent = label; this.root.setAttribute('aria-busy', String(value)); }
    async exportProject(kind, { mark = false } = {}) { try {
        const name = this.p.meta.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'hexmap';
        if (kind === 'bundle' || kind === 'backup') {
            fileDownload(`${name}${kind === 'backup' ? '-backup' : ''}.hexmap.zip`, exportBundle(this.p), 'application/zip');
        }
        else if (kind === 'json')
            fileDownload(`${name}.hexmap.json`, exportJSON(this.p), 'application/json');
        else if (kind === 'html')
            fileDownload(`${name}-leitura.html`, publishHTML(this.p), 'text/html;charset=utf-8');
        else if (kind === 'svg')
            fileDownload(`${name}.svg`, exportSVG(this.p), 'image/svg+xml');
        else if (kind === 'audit')
            fileDownload(`${name}-diagnostico.json`, JSON.stringify({ project: this.p.meta.id, version: 1, date: new Date().toISOString(), diagnostics: [...validateProject(this.p), ...wikilinkDiagnostics(this.p), ...(this.session?.conflicts || [])], externalImages: externalImages(this.p), limits: LIMITS }, null, 2), 'application/json');
        if (mark && ['bundle', 'json'].includes(kind) && !this.session) {
            this.store.markSaved();
            this.lastSave = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            this.persist();
        }
        this.toast(kind === 'html' ? 'Publicação somente leitura criada.' : 'Arquivo preparado para salvar.', 'success');
        return true;
    }
    catch (e) {
        this.fail(e);
        return false;
    } }
    async saveProject() { if (this.ui.presentation)
        return this.toast('Saia da apresentação para salvar alterações.', 'info'); const hadDraft = this.stashInspectorDraft(); if (hadDraft) this.toast('O mapa será salvo sem aplicar o rascunho aberto; ele continua preservado nesta sessão.', 'info', 6000); if (this.session) {
        this.setBusy(true, 'Verificando arquivos e gravando com backup…');
        try {
            const result = await this.session.save(this.p);
            this.store.markSaved();
            this.lastSave = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            this.persist();
            this.toast(`${result.written} arquivo(s) gravado(s). Markdown e vistas preservados.`, 'success');
            if (this.ui.modal === 'project')
                this.openProject();
        }
        catch (e) {
            this.fail(e);
            if (e.code === 'EXTERNAL_CHANGE')
                this.openFolderConflict();
        }
        finally {
            this.setBusy(false);
        }
    }
    else
        await this.exportProject('bundle', { mark: true }); }
    replaceProject(p, source, session = null) { assertProject(p); this.cancelTransient(false); this.formDrafts.clear(); this.ui.selection = null; this.ui.selected = []; this.ui.inspectorOpen = false; this.ui.editing = false; this.ui.tab = 'content'; this.ui.focusGroup = null; this.ui.indexExpanded = new Set(); this.ui.sidebarOpen = false; this.ui.tool = 'move'; this.source = source; this.session = session; this.routeCache.clear(); this.store.replace(p); this.fit(); this.persist(); }
    async importFile(file) { if (this.ui.presentation || !file)
        return; try {
        if (file.size > LIMITS.bundleBytes * 1.5)
            throw new HexmapError('FILE_SIZE', 'O arquivo ultrapassa o limite de entrada.');
        if (!await this.guardReplacement())
            return;
        this.closeDialog();
        this.setBusy(true, 'Validando o projeto inteiro…');
        const bytes = new Uint8Array(await file.arrayBuffer());
        let p, source;
        if (/\.json$/i.test(file.name)) {
            const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            const data = parseJSONSafe(raw, 'JSON');
            if (data.version === 0) {
                this.setBusy(false);
                this.legacyPending = { data, raw, name: file.name };
                this.dialog('Importação com migração explícita', `<p class="dialog-intro">Este JSON usa o contrato legado v0. Ele não será normalizado silenciosamente.</p><div class="notice">A migração suportada converte hexágonos, grupos, ligações e coordenadas para v1. O arquivo original será baixado como backup antes de abrir a cópia migrada.</div><p class="fine-print">Versões desconhecidas ou endpoints inválidos continuam bloqueados. Campos extras são preservados em uma extensão de migração.</p>`, { kind: 'migration', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('migrate-legacy', 'Guardar original e migrar', 'refresh', 'primary')}` });
                return;
            }
            p = importJSON(raw);
            source = { kind: 'bundle', name: file.name };
        }
        else {
            p = await importBundle(bytes);
            source = { kind: 'bundle', name: file.name };
        }
        this.replaceProject(p, source);
        this.toast('Projeto validado e aberto. O arquivo original não foi alterado.', 'success');
        if (this.shareAfterOpen) {
            this.shareAfterOpen = false;
            this.setBusy(false);
            await this.openShare();
        }
    }
    catch (e) {
        this.shareAfterOpen = false;
        this.fail(e);
        this.openImportError(e);
    }
    finally {
        this.setBusy(false);
    } }
    openImportError(error) { this.dialog('Nada foi substituído', `<p class="dialog-intro">A importação foi interrompida para preservar seus dados.</p><div class="notice danger"><strong>${esc(error.code || 'IMPORT_ERROR')}</strong>${esc(error.message)}</div>${(error.diagnostics || []).slice(0, 30).map(d => `<div class="diagnostic-item"><strong>${esc(d.code)}</strong><p>${esc(d.message)}</p><code>${esc(d.path || '')}</code></div>`).join('')}<p class="fine-print">Corrija o arquivo de origem e tente novamente. Nenhuma escrita em pasta foi iniciada.</p>`, { kind: 'error', footer: btn('close-dialog', 'Voltar ao mapa', '', 'primary') }); }
    async importMarkdown(files) { if (this.ui.presentation || !files.length)
        return; try {
        const parsed = [];
        let total = 0;
        for (const file of files) {
            total += file.size;
            if (file.size > LIMITS.noteBytes || total > LIMITS.bundleBytes)
                throw new HexmapError('NOTE_SIZE', 'Limite de 2 MiB por nota ou 64 MiB no conjunto.');
            const path = 'notas/' + file.name;
            if (!safePath(path) || !/\.md(?:own)?$/i.test(path) && !/\.markdown$/i.test(path))
                throw new HexmapError('PATH', 'Escolha apenas arquivos Markdown com nomes seguros.');
            parsed.push(parseNote(await file.text(), path));
        }
        const keys = new Set(this.p.notes.flatMap(n => ['id:' + n.id, 'path:' + n.path.toLowerCase()]));
        for (const n of parsed) {
            if (keys.has('id:' + n.id) || keys.has('path:' + n.path.toLowerCase()))
                throw new HexmapError('DUPLICATE_NOTE', `“${n.path}” já existe no mapa. Nenhuma nota foi adicionada.`);
            keys.add('id:' + n.id);
            keys.add('path:' + n.path.toLowerCase());
        }
        this.closeDialog();
        const result = this.mutate('Adicionar notas Markdown', p => { for (const n of parsed) {
            const added = createNote(p, { id: n.id, title: n.title, q: 0, r: 0 });
            Object.assign(added, n);
        } });
        if (result === null)
            return;
        this.fit();
        this.toast(`${parsed.length} nota(s) adicionada(s). Frontmatter desconhecido preservado.`, 'success');
    }
    catch (e) {
        this.fail(e);
    } }
    async importImage(file) { if (this.ui.presentation || this.ui.selection?.type !== 'hex')
        return; try {
        if (file.size > LIMITS.imageBytes)
            throw new HexmapError('IMAGE_LIMIT', 'A imagem deve ter no máximo 8 MiB.');
        const bytes = new Uint8Array(await file.arrayBuffer()), mime = detectMime(bytes);
        if (!mime)
            throw new HexmapError('IMAGE_TYPE', 'Use PNG, JPEG, GIF ou WebP válido. SVG e HTML não são incorporados como imagens.');
        const id = this.ui.selection.id, ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[mime], path = `assets/${uid('img')}.${ext}`;
        const form = $('#appearance-form'), f = form ? new FormData(form) : null;
        if (form) this.clearInspectorDraft(form);
        this.mutate('Incorporar imagem local', p => { p.assets[path] = { mime, data: bytesToBase64(bytes) }; const v = activeView(p), previous = v.cellStyles[id] || {}; v.cellStyles[id] = { ...previous, image: path, mode: f?.get('mode') === 'text' ? 'media-text' : f?.get('mode') || previous.mode || 'media-text', color: f ? (f.has('ownColor') ? f.get('color') : '') : previous.color || '', icon: f ? String(f.get('icon') || '').trim() : previous.icon || '', alt: f?.get('alt') || previous.alt || file.name }; });
        this.toast('Imagem incorporada ao projeto. Ela será incluída quando você salvar uma cópia.', 'success');
    }
    catch (e) {
        this.fail(e);
    } }
    folderUnavailable() { this.dialog('Arquivos seus, mesmo sem acesso de escrita', `<p class="dialog-intro">Este navegador não disponibiliza uma pasta editável neste contexto. Nenhuma pasta foi conectada.</p><div class="notice info">Você ainda pode importar a pasta como uma cópia local. Para gravar alterações diretamente nos mesmos arquivos, abra o HexMap em um navegador compatível com acesso de escrita a diretórios.</div>${fileAction('import-folder-copy', 'Importar pasta como cópia', 'Ler Markdown, YAML, manifest, vistas e imagens sem alterar a origem.', 'folder', 'COMPATÍVEL')}${fileAction('import-project', 'Abrir um arquivo do projeto', 'Continuar um projeto portátil existente.', 'download')}${fileAction('export-bundle', 'Baixar uma cópia do projeto', 'Preservar uma cópia editável e completa.', 'download')}`, { kind: 'folder-alternative', eyebrow: 'Alternativa local e honesta' }); }
    async chooseFolderCopy() { if (this.ui.presentation)
        return; const input = $('#folder-input'); if (!input || !('webkitdirectory' in input))
        return this.folderUnavailable(); if (!await this.guardReplacement()) {
        this.shareAfterOpen = false;
        return;
    }
    this.closeDialog();
    input.click(); }
    async importFolderCopy(files) { if (this.ui.presentation || !files.length)
        return; try {
        this.setBusy(true, 'Lendo Markdown e validando a pasta…');
        const listed = [...files].map(file => ({ file, path: file.webkitRelativePath || file.name }));
        const first = listed[0].path.split('/')[0];
        const hasSharedRoot = Boolean(first) && listed.every(({ path }) => path.startsWith(first + '/'));
        const name = hasSharedRoot ? first : 'Pasta importada';
        const content = new Map();
        let total = 0;
        for (const { file, path } of listed) {
            const relative = hasSharedRoot ? path.slice(first.length + 1) : path;
            if (!safePath(relative))
                throw new HexmapError('PATH', `Caminho inseguro: ${relative}.`);
            if (relative.split('/').some(part => part === '.git' || part === 'node_modules') || relative.startsWith('.hexmap/backups/') || relative.startsWith('.hexmap/staging/'))
                continue;
            const relevant = relative === 'hexmap.yaml' || relative === '.hexmap/transaction.json' || relative === '.hexmap/map.json' || relative.endsWith('.md') || relative.startsWith('assets/') || relative.startsWith('.hexmap/views/') && relative.endsWith('.json');
            if (!relevant)
                continue;
            total += file.size;
            if (total > LIMITS.bundleBytes || content.size >= LIMITS.files)
                throw new HexmapError('FOLDER_LIMIT', 'A pasta excede os limites de 64 MiB ou 12.000 arquivos relevantes.');
            content.set(relative, new Uint8Array(await file.arrayBuffer()));
        }
        const p = readProjectFiles(content, { title: name });
        this.replaceProject(p, { kind: 'bundle', name });
        this.toast('Pasta importada como cópia. Os arquivos originais não serão modificados.', 'success');
        if (this.shareAfterOpen) {
            this.shareAfterOpen = false;
            this.setBusy(false);
            await this.openShare();
        }
    }
    catch (e) {
        this.shareAfterOpen = false;
        this.fail(e);
        this.openImportError(e);
    }
    finally {
        this.setBusy(false);
    } }
    async openFolder() { if (this.ui.presentation)
        return; if (!window.showDirectoryPicker)
        return this.folderUnavailable(); try {
        if (!await this.guardReplacement()) {
            this.shareAfterOpen = false;
            return;
        }
        this.closeDialog();
        const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'hexmap-project' });
        const session = new FolderSession(new BrowserFolderAdapter(handle));
        this.setBusy(true, 'Lendo Markdown e validando a pasta…');
        try {
            const p = await session.open();
            this.replaceProject(p, { kind: 'folder', name: handle.name }, session);
            this.toast('Pasta conectada. Os arquivos continuam no seu computador.', 'success');
            if (this.shareAfterOpen) {
                this.shareAfterOpen = false;
                this.setBusy(false);
                await this.openShare();
            }
        }
        catch (e) {
            const pending = await session.pending().catch(() => null);
            if (pending) {
                this.pendingFolder = session;
                this.pendingFolderJournal = pending;
                this.dialog('Uma gravação foi interrompida', `<p class="dialog-intro">Esta pasta contém um diário de transação. A abertura foi bloqueada antes de carregar um estado parcialmente gravado.</p><div class="notice">A recuperação verifica todos os arquivos envolvidos antes de restaurar os bytes anteriores. Um arquivo que mudou novamente não será sobrescrito.</div>${fileAction('folder-journal-backup', 'Baixar o diário de recuperação', 'Inclui os bytes anteriores dos arquivos da transação.', 'download')}`, { kind: 'folder-recovery', footer: `${btn('close-dialog', 'Cancelar', '', 'secondary')}${btn('folder-recover', 'Guardar diário e recuperar', 'refresh', 'primary')}` });
            }
            else
                throw e;
        }
    }
    catch (e) {
        this.shareAfterOpen = false;
        if (e.name === 'AbortError')
            this.folderUnavailable();
        else {
            this.fail(e);
            this.openImportError(e);
        }
    }
    finally {
        this.setBusy(false);
    } }
    async connectFolder() { if (this.ui.presentation)
        return; if (!window.showDirectoryPicker)
        return this.folderUnavailable(); if (this.editingDirty)
        return this.toast('Aplique o formulário antes de conectar a pasta.', 'info'); try {
        this.closeDialog();
        const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'hexmap-new-project' });
        const session = new FolderSession(new BrowserFolderAdapter(handle));
        this.setBusy(true, 'Verificando a pasta antes de gravar…');
        await session.connectEmpty();
        await session.save(this.p);
        this.session = session;
        this.source = { kind: 'folder', name: handle.name };
        this.store.markSaved();
        this.persist();
        this.toast('Mapa conectado e salvo na pasta escolhida.', 'success');
    }
    catch (e) {
        if (e.name !== 'AbortError') {
            this.fail(e);
            this.openImportError(e);
        }
    }
    finally {
        this.setBusy(false);
    } }
    async reloadFolder() { if (!this.session)
        return; if (this.store.dirty || this.editingDirty)
        return this.toast('A pasta só pode ser relida quando o mapa estiver salvo. Faça backup e descarte explicitamente as alterações locais em “Comparar mudanças”.', 'error', 8500); this.confirm('Reler os arquivos da pasta?', 'O mapa limpo será recarregado a partir do Markdown e dos manifests atuais. Nenhum arquivo será gravado.', async () => { this.setBusy(true, 'Validando a vista atual da pasta…'); try {
        const p = await this.session.open();
        this.replaceProject(p, this.source, this.session);
        this.toast('Pasta relida sem sobrescrever arquivos.', 'success');
    }
    catch (e) {
        this.fail(e);
        this.openImportError(e);
    }
    finally {
        this.setBusy(false);
    } }, 'Reler pasta'); }
    async checkFolder() { if (!this.session || this.checkingFolder)
        return; this.checkingFolder = true; try {
        const changes = await this.session.checkExternal();
        if (changes.length && !this.externalWarned) {
            this.externalWarned = true;
            this.toast('Há mudanças externas na pasta. Salvar está bloqueado até comparar e reler.', 'error', 9000);
        }
        if (!changes.length)
            this.externalWarned = false;
        this.renderStatus();
    }
    catch (e) {
        this.toast('Não foi possível verificar a pasta. Nenhum arquivo será sobrescrito sem nova verificação.', 'error');
    }
    finally {
        this.checkingFolder = false;
    } }
    openFolderConflict() { const changes = this.session?.conflicts || []; this.dialog('A pasta mudou fora do HexMap', `<p class="dialog-intro">A gravação está bloqueada para evitar sobrescrita silenciosa. Compare as versões e preserve o trabalho local.</p>${changes.map((d, i) => `<div class="diagnostic-item"><strong>${esc(d.path)}</strong><p>${esc(d.message)}</p>${btn('compare-file', 'Comparar versões', 'book', 'secondary small', `data-index="${i}"`)}</div>`).join('')}${fileAction('export-backup', 'Baixar backup deste mapa', 'Preserva as alterações locais antes de qualquer releitura.', 'shield')}<div class="notice">O HexMap não faz merge automático. A comparação e o histórico do seu filesystem/Git são os caminhos para conciliar alterações simultâneas.</div>`, { kind: 'folder-conflict', footer: `${btn('close-dialog', 'Continuar sem gravar', '', 'secondary')}${btn('folder-backup-reload', 'Backup e releitura explícita', 'refresh', 'primary')}` }); }
    async compareFile(index) { const d = this.session?.conflicts[index]; if (!d)
        return; try {
        const before = this.session.files.get(d.path), outside = await this.session.adapter.read(d.path), local = projectFiles(this.p).get(d.path);
        const text = b => b ? new TextDecoder().decode(b) : '(arquivo ausente)';
        this.dialog('Comparar sem sobrescrever', `<p class="inspect-path">${esc(d.path)}</p><div class="compare-grid"><section><h3>Versão ao abrir</h3><pre>${esc(text(before))}</pre></section><section><h3>Mapa atual</h3><pre>${esc(text(local))}</pre></section><section><h3>Arquivo externo</h3><pre>${esc(text(outside))}</pre></section></div><p class="fine-print">A comparação exibe o conteúdo integral. Nenhum merge ou escrita foi executado.</p>`, { kind: 'compare', className: 'wide-dialog', footer: btn('folder-conflict', 'Voltar aos conflitos', '', 'secondary') });
    }
    catch (e) {
        this.fail(e);
    } }
    async chooseTemplate(key) { if (key === 'folder')
        return this.openFolder(); if (key === 'bundle')
        return $('#project-input').click(); if (!await this.guardReplacement())
        return; this.closeDialog(); this.replaceProject(templateProject(key), { kind: 'browser', name: '' }); this.toast(key === 'empty' ? 'Digite sua primeira ideia.' : 'Ponto de partida criado. Você pode alterar toda a estrutura.', 'success'); }
    switchView(id) { this.stashInspectorDraft({ announce: this.editingDirty }); if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; this.renderInspector(); } if (!this.p.views.some(v => v.id === id))
        return; this.cancelTransient(false); this.ui.focusGroup = null; if (this.room) { this.roomViewId = id; this.store.project.activeView = id; this.drawAll(); this.room.updatePresence(this.ui.selected, id, this.ui.projection); } else this.mutate('Trocar leitura', p => p.activeView = id); const vp = this.v.viewport; if (vp?.zoom && !(vp.x === 0 && vp.y === 0 && vp.zoom === 1)) {
        this.camera = clone(vp);
        this.renderMap();
    }
    else
        this.fit(); }
    togglePresentation() { this.stashInspectorDraft({ announce: this.editingDirty }); this.ui.inspectorOpen = false; this.ui.editing = false; this.closeDialog(); this.cancelTransient(false); this.ui.presentation = !this.ui.presentation; this.ui.tool = 'move'; this.ui.editing = false; document.body.classList.toggle('presentation', this.ui.presentation); this.drawAll(); requestAnimationFrame(() => this.fit()); this.announce(this.ui.presentation ? 'Apresentação somente leitura. Escape para sair.' : 'Edição disponível novamente.'); }
    deleteSelected() { const s = clone(this.ui.selection); if (!s)
        return; const item = this.selectedEntity; this.confirm(s.type === 'cluster' ? 'Dissolver este grupo?' : 'Excluir este item do mapa?', s.type === 'hex' ? `“${item.title}” deixará de aparecer nas vistas. O Markdown da pasta não será apagado automaticamente; as ligações com esta ideia serão removidas. A ação pode ser desfeita.` : s.type === 'cluster' ? 'As ideias permanecem no lugar, sem pertencimento. Ligações feitas com o grupo serão removidas. Desfazer restaura tudo.' : 'A ação e suas consequências podem ser desfeitas.', () => { this.ui.editing = false; for (const key of [...this.formDrafts.keys()]) if (key.includes(`:${s.type}:${s.id}:`)) this.formDrafts.delete(key); this.mutate('Excluir item', p => deleteEntity(p, s.type, s.id)); }, s.type === 'cluster' ? 'Dissolver grupo' : 'Excluir do mapa'); }
    async action(action, b, e) {
        try {
            const readActions = new Set(['entity', 'expand-group', 'sidebar-tab', 'sidebar-close', 'collapse-sidebar', 'toggle-sidebar', 'search', 'search-result', 'search-more', 'close-dialog', 'help', 'audit', 'export-audit', 'zoom-in', 'zoom-out', 'fit', 'camera-toggle','camera-left','camera-right','camera-up','camera-down','camera-atlas','camera-table','camera-top','orbit','projection', 'presentation', 'read-focus', 'reader-next', 'close-inspector', 'inspector-wide', 'inspector-tab', 'clear-selection', 'clear-focus', 'publish', 'export-html', 'export-svg', 'export-json', 'export-bundle', 'export-backup', 'tool']);
            if (this.ui.presentation && !readActions.has(action))
                return this.toast('A apresentação é somente leitura. Saia dela para editar.', 'info');
            switch (action) {
                case 'project':
                    if (this.room)
                        return this.dialog('Cópia compartilhada', '<p class="dialog-intro">Esta sala é uma cópia separada do projeto local de origem.</p><div class="notice info">Exportar cria uma cópia desta revisão. A pasta original nunca é sincronizada automaticamente.</div>', { kind: 'room-project', eyebrow: 'Sala compartilhada', footer: `${btn('room-export', 'Exportar cópia local', 'download', 'secondary')}${btn('close-dialog', 'Voltar', '', 'primary')}` });
                    return this.openProject();
                case 'project-tab': return this.openProject(b.dataset.tab);
                case 'new-project': return this.openNewProject();
                case 'template': return this.chooseTemplate(b.dataset.template);
                case 'publish': return this.openPublish();
                case 'share': return this.openShare();
                case 'room-open-folder':
                    this.shareAfterOpen = true;
                    return this.chooseFolderCopy();
                case 'room-import-project':
                    this.shareAfterOpen = true;
                    $('#project-input').click();
                    return;
                case 'room-use-current': return this.openShare();
                case 'participants': return this.openParticipants();
                case 'create-room': return this.createRoom();
                case 'create-invite': return this.createInvite();
                case 'copy-invite': {
                    const link = $('#invite-link')?.textContent || '';
                    await navigator.clipboard.writeText(link);
                    this.toast('Link de convite copiado.', 'success');
                    return;
                }
                case 'copy-agent-instructions':
                    await navigator.clipboard.writeText(`Use o MCP remoto do HexMap em ${location.origin}/mcp. Entre na sala com join_room e este convite: ${this.currentInviteLink}. Escolha um nome próprio para o agente. Depois use read_room: se a sala estiver vazia, construa o mapa com build_room_map; se já houver conteúdo, preserve o trabalho existente e edite a partir da revisão lida.`);
                    this.toast('Instrução para o agente copiada.', 'success');
                    return;
                case 'copy-recovery-key':
                    await navigator.clipboard.writeText(this.currentRecoveryKey || '');
                    this.toast('Chave de recuperação copiada.', 'success');
                    return;
                case 'download-recovery-key':
                    fileDownload(`hexmap-recuperacao-${this.room.roomId}.txt`, `Sala: ${this.room.roomId}\nChave de recuperação: ${this.currentRecoveryKey}\n`, 'text/plain;charset=utf-8');
                    this.currentRecoveryKey = null;
                    this.closeDialog();
                    return;
                case 'redeem-invite': return this.redeemInvite();
                case 'create-public-session': return this.createPublicSession();
                case 'redeem-grant': return this.redeemGrant();
                case 'room-export': return this.exportRoom();
                case 'room-undo': return this.undoRoom();
                case 'member-role': return this.changeMember(b.dataset.member, b.dataset.role, false);
                case 'member-revoke': return this.changeMember(b.dataset.member, null, true);
                case 'room-archive': return this.changeRoomState('archive');
                case 'room-reopen': return this.changeRoomState('reopen');
                case 'room-delete-dialog': return this.openDeleteRoom();
                case 'delete-room-confirm': return this.deleteRoom();
                case 'room-leave': return this.leaveRoom();
                case 'help': return this.openHelp();
                case 'audit': return this.openAudit();
                case 'search': return this.openSearch();
                case 'close-dialog': return this.closeDialog();
                case 'save': return this.saveProject();
                case 'undo':
                    if (this.room)
                        return this.undoRoom();
                    this.stashInspectorDraft({ announce: this.editingDirty });
                    if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; }
                    this.store.undo();
                    return;
                case 'redo':
                    if (this.room)
                        return this.undoRoom();
                    this.stashInspectorDraft({ announce: this.editingDirty });
                    if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; }
                    this.store.redo();
                    return;
                case 'entity': {
                    const inInspector = b.closest('#inspector') !== null;
                    const inSidebar = b.closest('#sidebar') !== null;
                    const inspect = inInspector || (!e.shiftKey && this.isRepeatActivation(inSidebar ? 'sidebar' : 'control', b.dataset.type, b.dataset.id));
                    if (this.ui.tool === 'connect' && !this.ui.presentation) return this.connectClick({ type: b.dataset.type, id: b.dataset.id });
                    this.ui.sidebarOpen = false;
                    return this.select(b.dataset.type, b.dataset.id, { shift: e.shiftKey, focus: inSidebar, inspect });
                }
                case 'expand-group': {
                    const id = b.dataset.id;
                    this.ui.indexExpanded.has(id) ? this.ui.indexExpanded.delete(id) : this.ui.indexExpanded.add(id);
                    this.renderSidebar();
                    $(`[data-action=expand-group][data-id="${CSS.escape(id)}"]`)?.focus();
                    return;
                }
                case 'sidebar-tab':
                    this.ui.sidebarTab = b.dataset.tab;
                    this.renderSidebar();
                    $(`[data-action=sidebar-tab][data-tab="${b.dataset.tab}"]`)?.focus();
                    return;
                case 'sidebar-close':
                    this.ui.sidebarOpen = false;
                    this.renderSidebar();
                    return;
                case 'collapse-sidebar':
                    this.ui.sidebarCollapsed = true;
                    try { localStorage.setItem('hexmap-sidebar-collapsed', 'true'); } catch {}
                    this.renderSidebar();
                    this.renderMapbar();
                    requestAnimationFrame(() => { this.fit(); $('[data-action=toggle-sidebar]')?.focus(); });
                    return;
                case 'toggle-sidebar':
                    if (innerWidth > 960 && this.ui.sidebarCollapsed) {
                        this.ui.sidebarCollapsed = false;
                        try { localStorage.setItem('hexmap-sidebar-collapsed', 'false'); } catch {}
                        this.renderSidebar();
                        this.renderMapbar();
                        requestAnimationFrame(() => { this.fit(); $('[data-action=collapse-sidebar]')?.focus(); });
                        return;
                    }
                    this.ui.sidebarOpen = !this.ui.sidebarOpen;
                    this.renderSidebar();
                    if (this.ui.sidebarOpen)
                        $('button', $('#sidebar'))?.focus();
                    return;
                case 'tool':
                    if (this.ui.presentation && b.dataset.tool !== 'move')
                        return;
                    if (b.dataset.tool === 'connect' && this.ui.tool === 'connect') return this.setTool('move');
                    this.setTool(b.dataset.tool);
                    return;
                case 'empty-create':
                    this.setTool('create');
                    $('#surface').focus();
                    return;
                case 'zoom-in': return this.zoom(1.2);
                case 'zoom-out': return this.zoom(1 / 1.2);
                case 'fit': return this.fit();
                case 'projection': return this.setProjection(b.dataset.mode);
                case 'camera-toggle': this.ui.cameraOpen=!this.ui.cameraOpen; return this.renderCameraControls();
                case 'camera-left': return this.adjustCamera({yaw:CAMERA.yaw-Math.PI/12});
                case 'camera-right': return this.adjustCamera({yaw:CAMERA.yaw+Math.PI/12});
                case 'camera-up': return this.adjustCamera({tilt:CAMERA.tilt-.10});
                case 'camera-down': return this.adjustCamera({tilt:CAMERA.tilt+.10});
                case 'camera-atlas': return this.adjustCamera(CAMERA_PRESETS.atlas,true);
                case 'camera-table': return this.adjustCamera(CAMERA_PRESETS.table,true);
                case 'camera-top': return this.adjustCamera(CAMERA_PRESETS.top,true);
                case 'orbit': this.cancelTransient(false); this.ui.orbit=!this.ui.orbit; this.ui.tool='move';this.renderTools(); this.renderMap(); this.announce(this.ui.orbit?'Arraste para girar a câmera. R volta a mover ideias.':'Movimento de ideias disponível.'); return;
                case 'grammar':
                    this.stashInspectorDraft({ announce: this.editingDirty });
                    this.ui.inspectorOpen = false; this.ui.editing = false;
                    this.mutate('Mudar organização', p => activeView(p).grammar = b.dataset.grammar);
                    this.ui.focusGroup = null;
                    this.fit();
                    return;
                case 'view-settings': return this.openViewSettings();
                case 'save-view-settings': return this.saveViewSettings();
                case 'presentation': return this.togglePresentation();
                case 'connection-scope':
                    this.ui.connectionScope = ['hex', 'cluster', 'auto'].includes(b.dataset.scope) ? b.dataset.scope : 'auto';
                    this.ui.connection = null; this.ui.connectionTarget = null; this.connectionCursor = null;
                    this.clearSelection(); this.renderTools(); return;
                case 'cancel-connection':
                    this.ui.connectionTarget = null; this.connectionCursor = null;
                    this.cancelTransient();
                    this.ui.connection = null;
                    this.ui.tool = 'move';
                    this.renderTools();
                    this.renderMap();
                    return;
                case 'cancel-pending':
                    this.cancelTransient();
                    return;
                case 'confirm-pending': {
                    const pending = this.ui.pending;
                    if(this.targetConflict())return this.toast(this.targetConflict(),'error');
                    if (!pending)
                        return;
                    this.ui.pending = null;
                    pending.apply();
                    pending.after?.();
                    this.renderMap();
                    return;
                }
                case 'clear-focus':
                    this.ui.focusGroup = null;
                    this.fit();
                    return;
                case 'clear-selection': return this.clearSelection();
                case 'group-selection': return this.openGroupSelection();
                case 'save-group': {
                    const f = new FormData($('#group-form')), ids = [...this.groupingIds], title = String(f.get('title')).trim() || 'Novo grupo', color = f.get('color');
                    this.closeDialog();
                    const c = this.mutate('Formar grupo', p => createCluster(p, ids, title, color));
                    if (c) {
                        this.ui.selected = [];
                        this.select('cluster', c.id, { focus: true });
                    }
                    return;
                }
                case 'close-inspector': return this.closeInspector();
                case 'inspector-wide':
                    this.ui.wide = !this.ui.wide;
                    this.renderInspector();
                    return;
                case 'inspector-tab':
                    this.stashInspectorDraft({ announce: this.editingDirty });
                    this.ui.tab = b.dataset.tab;
                    this.ui.editing = this.ui.tab === 'content' && Boolean(this.ui.selection) && this.formDrafts.has(`${this.v.id}:${this.ui.selection.type}:${this.ui.selection.id}:content:content-form`);
                    this.renderInspector();
                    $(`#inspector-tab-${b.dataset.tab}`)?.focus();
                    return;
                case 'edit-content': return this.startContentEditing();
                case 'cancel-edit':
                    void this.room?.endEdit();
                    void this.discardRoomDraft();
                    this.clearInspectorDraft();
                    this.ui.editing = false;
                    this.renderInspector();
                    return;
                case 'apply-content': return this.applyContent();
                case 'editor-mode': {
                    const draft = this.readContentDraft(), dirty = this.editingDirty;
                    this.ui.editorMode = b.dataset.mode;
                    const form = $('#content-form');
                    if (draft && form) {
                        const item = { ...this.selectedEntity, ...draft, description: draft.summary };
                        $('#inspector-content').innerHTML = this.contentEditor(item, this.ui.selection.type);
                        $('#content-form').dataset.dirty = String(dirty);
                    }
                    return;
                }
                case 'read-focus': return this.openReader();
                case 'reader-next': return this.openReader(b.dataset.type, b.dataset.id);
                case 'reader-edit':
                    this.closeDialog();
                    this.select(b.dataset.type, b.dataset.id, { inspect: true });
                    return this.startContentEditing(b.dataset.type, b.dataset.id);
                case 'apply-fields': return this.applyFields();
                case 'appearance-color': {
                    const form = b.closest('#appearance-form');
                    const input = form?.elements.namedItem('color');
                    if (!form || !input) return;
                    input.value = b.dataset.color;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    form.querySelectorAll('[data-action="appearance-color"]').forEach(button => button.setAttribute('aria-pressed', String(button === b)));
                    form.querySelector('.custom-color')?.classList.remove('is-active');
                    const code = form.querySelector('.custom-color code'); if (code) code.textContent = b.dataset.color.toUpperCase();
                    return;
                }
                case 'apply-appearance': return this.applyAppearance();
                case 'reset-appearance': {
                    const s = this.ui.selection;
                    this.clearInspectorDraft();
                    this.mutate('Restaurar aparência', p => { if (s.type === 'hex')
                        delete activeView(p).cellStyles[s.id];
                    else if (s.type === 'cluster')
                        delete activeView(p).clusterStyles[s.id];
                    else
                        Object.assign(getEntity(p, 'annotation', s.id), { size: 19, width: 260, align: 'left', variant: 'editorial' }); });
                    this.toast(s.type === 'cluster' ? 'Título devolvido ao posicionamento automático.' : 'Personalização restaurada.', 'success');
                    return;
                }
                case 'entity-menu': return this.openEntityMenu();
                case 'save-membership': {
                    const f = new FormData($('#membership-form')), id = this.ui.selection.id;
                    this.closeDialog();
                    this.mutate('Alterar pertencimento', p => { p.memberships[id] = f.get('clusterId') || null; });
                    return;
                }
                case 'delete-selected':
                case 'dissolve-selected': return this.deleteSelected();
                case 'upload-image': return $('#image-input').click();
                case 'connect-from':
                    this.setTool('connect');
                    return;
                case 'apply-relation': return this.applyRelation();
                case 'reverse-relation':
                    this.mutate('Inverter direção', p => { const r = getEntity(p, 'relation', this.ui.selection.id); [r.from, r.to] = [r.to, r.from]; });
                    return;
                case 'auto-route':
                case 'flip-route': {
                    const id = this.ui.selection.id;
                    this.mutate(action === 'auto-route' ? 'Restaurar roteamento automático' : 'Inverter lado da relação', p => { const v = activeView(p), r = getEntity(p, 'relation', id), old = v.relationStyles[id]?.routing || r.routing; v.relationStyles[id] = { ...(v.relationStyles[id] || {}), routing: action === 'auto-route' ? { mode: 'auto', bend: .25, advance: .35 } : { ...old, mode: 'assisted', bend: -(old.bend || .25), handle: null } }; });
                    return;
                }
                case 'new-view': return this.openNewView();
                case 'rename-view': return this.openNewView(b.dataset.id);
                case 'save-new-view': {
                    const f = new FormData($('#new-view-form')), id = f.get('id'), title = String(f.get('title') || 'Outra leitura').trim();
                    this.closeDialog();
                    this.mutate(id ? 'Renomear vista' : 'Criar vista', p => { if (id)
                        p.views.find(v => v.id === id).title = title;
                    else
                        duplicateView(p, title); });
                    return;
                }
                case 'switch-view': return this.switchView(b.dataset.id);
                case 'switch-view-dialog':
                    this.closeDialog();
                    return this.switchView(b.dataset.id);
                case 'delete-view': {
                    const id = b.dataset.id;
                    this.confirm('Excluir somente esta vista?', 'As notas e seus textos continuam no projeto. Apenas posições, aparência e configurações desta vista serão removidas.', () => { this.mutate('Excluir vista', p => { if (p.views.length < 2)
                        throw new HexmapError('LAST_VIEW', 'O projeto precisa de pelo menos uma leitura.'); p.views = p.views.filter(v => v.id !== id); if (p.activeView === id)
                        p.activeView = p.views[0].id; }); this.fit(); }, 'Excluir vista');
                    return;
                }
                case 'save-meta': {
                    const f = new FormData($('#meta-form'));
                    if (!String(f.get('title')).trim())
                        return this.toast('Dê um título ao atlas.', 'error');
                    this.closeDialog();
                    this.mutate('Editar identidade', p => { for (const key of ['title', 'description', 'author', 'license', 'origin', 'date'])
                        p.meta[key] = String(f.get(key) || ''); });
                    return;
                }
                case 'new-field': return this.openField();
                case 'edit-field': return this.openField(b.dataset.key);
                case 'fields-registry': return this.openFields();
                case 'save-field': {
                    const f = new FormData($('#field-definition-form')), key = String(f.get('key')).trim(), label = String(f.get('label')).trim(), type = f.get('type');
                    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) || ['title', 'summary', 'id', 'tags', 'body', '__proto__', 'constructor', 'prototype'].includes(key) || !label)
                        return this.toast('Use um nome e uma chave segura, sem espaços ou palavras reservadas.', 'error');
                    const def = { key, label, type };
                    if (type === 'select' || type === 'multiselect')
                        def.options = [...new Set(String(f.get('options')).split('\n').map(x => x.trim()).filter(Boolean))];
                    this.closeDialog();
                    this.mutate('Definir campo', p => { const index = p.fieldDefs.findIndex(d => d.key === key); if (index < 0)
                        p.fieldDefs.push(def);
                    else
                        p.fieldDefs[index] = def; });
                    return;
                }
                case 'delete-field': {
                    const key = b.dataset.key;
                    this.confirm('Remover a definição deste campo?', 'Os valores existentes nas notas permanecem preservados como propriedades não cadastradas.', () => { this.mutate('Remover definição de campo', p => { p.fieldDefs = p.fieldDefs.filter(d => d.key !== key); for (const v of p.views) {
                        if (v.preferences.heightField === key)
                            v.preferences.heightField = '';
                        for (const k of ['x', 'y'])
                            if (v.axes[k].field === key)
                                v.axes[k].field = '';
                    } }); this.openFields(); }, 'Remover definição');
                    return;
                }
                case 'visual-rules': return this.openVisualRules();
                case 'save-rule': {
                    const f = new FormData($('#visual-rule-form'));
                    if (!f.get('field'))
                        return this.toast('Escolha um campo para a regra.', 'info');
                    const rule = { id: uid('rule'), field: f.get('field'), operator: f.get('operator'), value: f.get('value'), color: f.get('color'), enabled: true, label: `${f.get('field')}: ${f.get('value')}` };
                    this.mutate('Adicionar regra visual', p => p.visualRules.push(rule));
                    this.openVisualRules();
                    return;
                }
                case 'delete-rule':
                    this.mutate('Remover regra visual', p => p.visualRules.splice(Number(b.dataset.index), 1));
                    this.openVisualRules();
                    return;
                case 'search-result': { const index = Number(b.dataset.index), result = this.searchResults?.[index]; return this.openSearchResult(index, { inspect: Boolean(result && this.isRepeatActivation('search', result.type, result.id)) }); }
                case 'search-more':
                    this.ui.searchLimit += 40;
                    this.renderSearch();
                    return;
                case 'import-project':
                    $('#project-input').click();
                    return;
                case 'import-folder-copy': return this.chooseFolderCopy();
                case 'import-markdown':
                    $('#markdown-input').click();
                    return;
                case 'open-folder': return this.openFolder();
                case 'connect-folder': return this.connectFolder();
                case 'reload-folder': return this.reloadFolder();
                case 'disconnect-folder':
                    if (!await this.guardReplacement())
                        return;
                    this.closeDialog();
                    this.session = null;
                    this.source = { kind: 'browser', name: '' };
                    this.drawAll();
                    this.persist();
                    this.toast('Pasta desconectada. Nenhum arquivo foi apagado.', 'success');
                    return;
                case 'export-json': return this.exportProject('json');
                case 'export-bundle': return this.exportProject('bundle');
                case 'export-backup': return this.exportProject('backup');
                case 'export-html': return this.exportProject('html');
                case 'export-svg': return this.exportProject('svg');
                case 'export-audit': return this.exportProject('audit');
                case 'confirm-action': {
                    const cb = this.ui.confirmCallback;
                    this.closeDialog();
                    return cb?.();
                }
                case 'guard-discard':
                case 'guard-backup': {
                    if (action === 'guard-backup') {
                        this.downloadDraft();
                        if (!await this.exportProject('backup'))
                            return;
                    }
                    const resolve = this.guardResolve;
                    this.guardResolve = null;
                    this.closeDialog({ resolve: false });
                    this.ui.editing = false;
                    this.renderInspector();
                    resolve?.(true);
                    return;
                }
                case 'recovery-raw':
                    fileDownload('hexmap-recuperacao-original.txt', this.recovery.raw || '', 'text/plain');
                    return;
                case 'recovery-restore': return this.restoreRecovery();
                case 'recovery-previous':
                    fileDownload('hexmap-recuperacao-original.txt', this.recovery.raw || '', 'text/plain');
                    return this.restoreRecovery(true);
                case 'recovery-discard':
                    this.confirm('Descartar o rascunho salvo?', 'Esta decisão remove a cópia de recuperação deste navegador. Não toca em arquivos da pasta nem em cópias baixadas.', () => { this.local?.discard(); this.recovery = { kind: 'empty' }; this.replaceProject(emptyProject(), { kind: 'browser', name: '' }); }, 'Descartar rascunho');
                    return;
                case 'session-conflict': return this.openSessionConflict();
                case 'session-backup-other':
                    fileDownload('hexmap-outra-aba.txt', this.ui.sessionConflict || '', 'text/plain');
                    return;
                case 'session-keep':
                    fileDownload('hexmap-outra-aba.txt', this.ui.sessionConflict || '', 'text/plain');
                    this.local.discard();
                    this.ui.sessionConflict = null;
                    this.local.accept();
                    this.persist();
                    this.closeDialog();
                    this.renderStatus();
                    return;
                case 'session-use-other': {
                    const p = decodeSession(this.ui.sessionConflict).project;
                    await this.exportProject('backup');
                    this.local.accept();
                    this.ui.sessionConflict = null;
                    this.closeDialog();
                    this.replaceProject(p, { kind: 'browser', name: 'Outra aba' });
                    return;
                }
                case 'migrate-legacy': {
                    const old = this.legacyPending;
                    if (!old)
                        return;
                    fileDownload(old.name.replace(/\.json$/i, '') + '-original.json', old.raw, 'application/json');
                    const p = migrateLegacyV0(old.data);
                    assertProject(p);
                    this.closeDialog();
                    this.replaceProject(p, { kind: 'legacy', name: old.name });
                    this.legacyPending = null;
                    this.toast('Migração explícita concluída. Original preservado como backup.', 'success');
                    if (this.shareAfterOpen) {
                        this.shareAfterOpen = false;
                        await this.openShare();
                    }
                    return;
                }
                case 'convert-wikilinks': {
                    this.confirm('Criar ligações a partir dos wikilinks?', 'Apenas destinos únicos existentes serão conectados. Referências ausentes ou ambíguas ficam no diagnóstico. Ligações já existentes não são duplicadas.', () => { this.mutate('Converter wikilinks', p => wikilinkDiagnostics(p, { create: true })); this.openAudit(); }, 'Criar ligações');
                    return;
                }
                case 'folder-conflict': return this.openFolderConflict();
                case 'compare-file': return this.compareFile(Number(b.dataset.index));
                case 'folder-backup-reload': {
                    await this.exportProject('backup');
                    this.downloadDraft();
                    this.closeDialog();
                    this.setBusy(true, 'Validando arquivos externos…');
                    try {
                        const p = await this.session.open();
                        this.replaceProject(p, this.source, this.session);
                    }
                    finally {
                        this.setBusy(false);
                    }
                    return;
                }
                case 'folder-journal-backup':
                    fileDownload('hexmap-diario-recuperacao.json', JSON.stringify(this.pendingFolderJournal, null, 2), 'application/json');
                    return;
                case 'folder-recover': {
                    fileDownload('hexmap-diario-recuperacao.json', JSON.stringify(this.pendingFolderJournal, null, 2), 'application/json');
                    this.closeDialog();
                    this.setBusy(true, 'Verificando e restaurando os arquivos anteriores…');
                    try {
                        const session = this.pendingFolder;
                        await session.recover();
                        const p = await session.open();
                        this.replaceProject(p, { kind: 'folder', name: session.adapter.name }, session);
                        this.toast('Transação recuperada. Arquivos anteriores restaurados.', 'success');
                    }
                    finally {
                        this.setBusy(false);
                    }
                    return;
                }
                default:
                    console.warn('Ação desconhecida', action);
                    this.toast('Esta ação não foi reconhecida. Nenhum dado foi alterado.', 'error');
            }
        }
        catch (error) {
            this.setBusy(false);
            this.fail(error);
        }
    }
    input(e) { const el = e.target; if (el.id === 'search-input') {
        this.ui.searchQuery = el.value;
        this.ui.searchIndex = 0;
        this.ui.searchLimit = 40;
        this.renderSearch();
        return;
    } const form = el.closest('#inspector form'); if (form) {
        form.dataset.dirty = 'true';
        if (form.id === 'appearance-form') { const own = form.elements.namedItem('ownColor'), mode = form.elements.namedItem('mode'); if (el.name === 'color') { if (own) own.checked = true; const value = String(el.value || '').toUpperCase(); form.querySelectorAll('[data-action="appearance-color"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.color.toUpperCase() === value))); const preset = PALETTE.some(color => color.toUpperCase() === value); form.querySelector('.custom-color')?.classList.toggle('is-active', !preset); const code = form.querySelector('.custom-color code'); if (code) code.textContent = value; } if (this.ui.selection?.type === 'hex' && ['icon', 'image'].includes(el.name) && String(el.value || '').trim() && mode?.value === 'text') mode.value = 'media-text'; }
        if (this.room && form.id === 'content-form')
            this.saveRoomDraftSoon();
        if (el.id === 'content-body')
            this.updateEditorPreview();
        if (el.name === 'bend')
            $('#bend-output').textContent = Number(el.value).toFixed(2);
        if (el.name === 'advance')
            $('#advance-output').textContent = Number(el.value).toFixed(2);
    } if (this.ui.modal === 'new-field' && el.name === 'label' && $('#field-definition-form [name=key]')?.value === '')
        $('#field-definition-form [name=key]').placeholder = fold(el.value).replace(/[^a-z0-9]+/g, '_'); }
    change(e) { const form = e.target.closest('#inspector form'); if (form)
        form.dataset.dirty = 'true'; if (form?.id === 'relation-form' && e.target.name === 'routingMode') {
        const select = e.target;
        const mode = select.value;
        for (const input of $$('input[type=range]', form))
            input.disabled = mode === 'auto';
    } }
    key(e) {
        const target = e.target, input = target.matches('input,textarea,select,[contenteditable=true]'), mod = e.ctrlKey || e.metaKey, modal = $('#modal');
        if (mod && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            this.openSearch();
            return;
        }
        if (this.ui.modal === 'search') {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                this.moveSearch(e.key === 'ArrowDown' ? 1 : -1);
                return;
            }
            if (e.key === 'PageDown' || e.key === 'PageUp') {
                e.preventDefault();
                this.moveSearch(e.key === 'PageDown' ? 10 : -10);
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                this.openSearchResult(this.ui.searchIndex, { inspect: mod });
                return;
            }
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            this.hideHover();
            if (modal.open) {
                this.closeDialog();
                return;
            }
            if (this.ui.pending || this.ui.drag || this.ui.connection) {
                this.cancelTransient();
                this.ui.connection = null;
                this.ui.connectionTarget = null;
                this.connectionCursor = null;
                if (this.ui.tool === 'connect') this.clearSelection();
                else this.renderMap();
                return;
            }
            if (this.ui.tool === 'connect') { this.setTool('move'); return; }
            if(this.ui.cameraOpen){this.ui.cameraOpen=false;this.renderCameraControls();$('#scene-controls [data-action=camera-toggle]')?.focus();return;}
            if(this.ui.orbit){this.ui.orbit=false;this.renderMap();return;}
            if (this.ui.sidebarOpen) {
                this.ui.sidebarOpen = false;
                this.renderSidebar();
                return;
            }
            if (this.ui.inspectorOpen) {
                this.closeInspector();
                return;
            }
            if (this.ui.selection) {
                this.clearSelection();
                return;
            }
            if (this.ui.presentation) {
                this.togglePresentation();
                return;
            }
            this.setTool('move');
            return;
        }
        if (modal.open)
            return;
        if (mod && e.key.toLowerCase() === 's') {
            e.preventDefault();
            this.saveProject();
            return;
        }
        if (mod && e.key.toLowerCase() === 'z' && !input && !this.ui.presentation) {
            e.preventDefault();
            if (this.room)
                return this.undoRoom();
            this.stashInspectorDraft({ announce: this.editingDirty });
            if (this.ui.inspectorOpen) { this.ui.inspectorOpen = false; this.ui.editing = false; }
            e.shiftKey ? this.store.redo() : this.store.undo();
            return;
        }
        if (mod && e.key === 'Enter' && this.ui.editing) {
            e.preventDefault();
            this.applyContent();
            return;
        }
        if (input)
            return;
        const tab = target.closest('[role=tab]');
        if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            e.preventDefault();
            const tabs = $$('[role=tab]', tab.parentElement), i = tabs.indexOf(tab), next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            tabs[next].click();
            requestAnimationFrame(() => $(`[data-action="${tabs[next].dataset.action}"][data-tab="${tabs[next].dataset.tab}"]`)?.focus());
            return;
        }
        if (e.code === 'Space' && !input && !target.closest('button,[role=button]')) {
            this.ui.space = true;
            $('#surface')?.classList.add('is-marquee-armed');
            e.preventDefault();
        }
        const key = e.key.toLowerCase();
        if (!mod && !e.altKey) {
            if(this.ui.projection==='3d'&&['r','[',']'].includes(key)){e.preventDefault();this.action(key==='r'?'orbit':key==='['?'camera-left':'camera-right',{},e);return;}
            if (key === 'f') {
                e.preventDefault();
                this.fit();
                return;
            }
            if (key === '/' && !this.ui.presentation) {
                e.preventDefault();
                this.openSearch();
                return;
            }
            if (['m', 'c', 'h', 't'].includes(key)) {
                e.preventDefault();
                const tool = { m: 'move', c: 'connect', h: 'create', t: 'annotate' }[key];
                if (this.ui.presentation && tool !== 'move')
                    return;
                this.setTool(tool);
                $('#surface').focus();
                return;
            }
            if (key === 'g' && !this.ui.presentation) {
                e.preventDefault();
                this.openGroupSelection();
                return;
            }
            if (['Delete', 'Backspace'].includes(e.key) && this.ui.selection && !this.ui.presentation) {
                e.preventDefault();
                this.deleteSelected();
                return;
            }
        }
        const entity = target.closest('[data-entity]');
        if (entity && ['Enter', ' '].includes(e.key)) {
            e.preventDefault();
            if (this.ui.tool === 'connect' && !this.ui.presentation)
                this.connectClick({ type: entity.dataset.entity, id: entity.dataset.id });
            else if (e.key === 'Enter' && !e.shiftKey)
                this.select(entity.dataset.entity, entity.dataset.id, { inspect: true });
            else
                this.select(entity.dataset.entity, entity.dataset.id, { shift: e.shiftKey });
            return;
        }
        if (target.id === 'surface' && e.key === 'Enter' && !this.ui.presentation && ['create', 'annotate'].includes(this.ui.tool)) {
            e.preventDefault();
            const { width, height } = this.dimensions(), rect = $('#surface').getBoundingClientRect();
            this.createAt(this.worldAt(rect.left + width / 2, rect.top + height / 2));
            return;
        }
        if (e.key.startsWith('Arrow') && (entity || target.id === 'surface' || target.closest('#map-svg'))) {
            e.preventDefault();
            const id = entity?.dataset.entity === 'hex' ? entity.dataset.id : this.ui.selected[0], n = getNote(this.p, id);
            if (!n)
                return;
            const direction = { ArrowLeft: { q: -1, r: 0, x: -1, y: 0 }, ArrowRight: { q: 1, r: 0, x: 1, y: 0 }, ArrowUp: { q: 0, r: -1, x: 0, y: 1 }, ArrowDown: { q: 0, r: 1, x: 0, y: -1 } }[e.key];
            if (e.altKey && !this.ui.presentation) {
                const ids = this.ui.selection?.type === 'hex' && this.ui.selected.includes(id) ? this.ui.selected : [id];
                const command = this.v.grammar === 'axes'
                    ? { name: 'cells.moveAxes', viewId: this.v.id, ids, delta: { x: direction.x * .025, y: direction.y * .025 } }
                    : { name: 'cells.move', viewId: this.v.id, ids, delta: direction, autoGroup: this.v.preferences.autoGroup };
                const apply = () => this.executeCommand(command, 'Mover pelo teclado');
                this.stashInspectorDraft(); this.ui.inspectorOpen = false; this.ui.editing = false;
                this.ui.selection = { type: 'hex', id }; this.ui.selected = [...ids];
                apply(); this.renderInspector();
                return;
            }
            const scene = this.scene || prepareScene(this.p), a = scene.cells.find(c => c.id === id);
            const v = { x: direction.x, y: -direction.y };
            let best = null;
            for (const c of scene.cells) {
                if (c.id === id)
                    continue;
                const pa=this.ui.projection==='3d'?project3D({x:a.px,y:a.py},semanticHeight(scene,a)):{x:a.px,y:a.py}, pc=this.ui.projection==='3d'?project3D({x:c.px,y:c.py},semanticHeight(scene,c)):{x:c.px,y:c.py};
                if(this.ui.focusGroup && c.clusterId!==this.ui.focusGroup && !this.ui.selected.includes(c.id))continue;
                const dx = pc.x - pa.x, dy = pc.y - pa.y, dot = dx * v.x + dy * v.y;
                if (dot <= 0)
                    continue;
                const cross = Math.abs(dx * v.y - dy * v.x), cost = Math.hypot(dx, dy) + cross * 2;
                if (!best || cost < best.cost)
                    best = { c, cost };
            }
            if (best)
                $(`[data-entity=hex][data-id="${CSS.escape(best.c.id)}"]`)?.focus({ preventScroll: true });
        }
    }
}
const app = new HexMapApp();
installInvite(app);
installEdit(app);
installSimple(app);
installRail(app);
app.init();
// A single, documented automation surface. Publications do not contain this API.
const automationApi = Object.freeze({ version: PUBLIC_VERSION, inspect: () => v2ToCanonical(app.p), validate: () => validateProject(app.p), search: q => searchProject(app.p, q), exportJSON: () => exportJSON(app.p), exportBundle: () => exportBundle(app.p), publish: () => publishHTML(app.p), setMap: map => { if (app.room) throw new HexmapError('ROOM_REPLACE', 'Substituir a sala inteira pela automação não é permitido. Use operações explícitas.'); app.replaceProject(canonicalToV2(typeof map === 'string' ? JSON.parse(map) : map), { kind: 'browser', name: '' }); return v2ToCanonical(app.p); }, audit: () => ({ diagnostics: [...validateProject(app.p), ...wikilinkDiagnostics(app.p)], externalImages: externalImages(app.p) }), getState: () => ({ tool: app.ui.tool, connection: clone(app.ui.connection), connectionScope: app.ui.connectionScope, autoGroup: app.v.preferences.autoGroup, selection: clone(app.ui.selection), selected: [...app.ui.selected], inspectorOpen: app.ui.inspectorOpen, projection: app.ui.projection, history: app.store.past.length, dirty: app.store.dirty, pending: Boolean(app.ui.pending), source: clone(app.source), camera:{...app.camera}, camera3D:{...CAMERA}, graphics:app.graphic?{...app.graphic.info,frames:app.graphic.frameCount}:null, orbit:app.ui.orbit }), compose: operations => { if (app.ui.presentation)
            throw new HexmapError('READ_ONLY', 'A apresentação é somente leitura.'); if (app.editingDirty)
            throw new HexmapError('DRAFT_PENDING', 'Aplique ou cancele o formulário.'); return app.mutate('Operações de automação', p => operations.map(op => applyOperation(p, op))); } });
Object.defineProperty(window, 'hexmap', { value: automationApi, writable: false });
Object.defineProperty(window, 'HexMapStudio', { value: Object.freeze({
    version: PUBLIC_VERSION,
    getMap: () => v2ToCanonical(app.p),
    getJson: () => exportJSON(app.p),
    setMap: (input) => automationApi.setMap(input),
    selectHexagon: id => getNote(app.p, id) ? (app.select('hex', id, { inspect: true }), true) : false,
    selectCluster: id => getCluster(app.p, id) ? (app.select('cluster', id, { inspect: true }), true) : false,
    setLayout: type => { const grammar = type === 'free' ? 'territories' : type; if (!Object.hasOwn(GRAMMARS, grammar)) return app.v.grammar; app.mutate('Alterar gramática', p => { activeView(p).grammar = grammar; }); return app.v.grammar; },
    forceThreeContextLossForQA: () => new URLSearchParams(location.search).has('qa') && Boolean(app.graphic?.forceContextLossForQA()),
    fit: () => app.fit(),
    reset: () => { if (app.room) throw new HexmapError('ROOM_REPLACE', 'Uma sala não pode ser substituída pelo reset local.'); return app.replaceProject(demoProject(), { kind: 'browser', name: '' }); },
    routingReport: () => (app.completeRoutes || routeRelations(prepareScene(app.p), app.p.relations, app.routeCache)).map(route => ({
        id: route.id, score: route.score || 0, hardCollisions: route.hardCollisions || 0,
        crossings: route.crossings || 0, offset: { along: route.advance ?? .35, perpendicular: route.bend ?? 0 },
    })),
    workspace: () => ({ connected: Boolean(app.session), name: app.source.name || null, diagnostics: clone(app.session?.conflicts || []) }),
    search: query => searchProject(app.p, String(query || '')).map(result => result.id),
}), writable: false });
