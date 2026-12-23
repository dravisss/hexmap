import {direct} from './direct.js';
import {visual} from './visual-write.js';
import { getEntity, createNote, createRelation, cellPosition } from './core.js';
import { esc } from './util.js';
import { icon } from './icons.js';

// Retain the editor's store, selection model, draft serialization and room leases.
export function installEdit(app) {
    const el = s => document.querySelector(s);
    const old = {};
    for (const key of ['renderInspector','contentEditor','applyContent','stashInspectorDraft','action'])
        old[key] = app[key].bind(app);
    const canEdit = () => !app.ui.presentation && (!app.room ||
        (app.room.role !== 'reader' && app.roomState?.state !== 'archived'));
    let saving = false, timer, batch, composing = false;
    function flush() {
        clearTimeout(timer);
        const form = el('#content-form[data-simple][data-dirty=true]');
        if (!form || app.room || !canEdit() || saving) return;
        const s = app.ui.selection;
        if (!s || form.dataset.simple !== s.id) return;
        const value = app.readContentDraft();
        const previous = app.p;
        const continuation = batch?.form === form && batch.after === previous &&
            app.store.past.at(-1) === batch.entry && !app.store.future.length;
        saving = true;
        try {
            const ok = app.mutate('Editar ideia', project => {
                const item = getEntity(project, s.type, s.id);
                Object.assign(item, value);
                if (s.type === 'cluster') item.description = value.summary;
                return true;
            });
            if (!ok) return;
            // Keep one undo boundary per focused field even across typing pauses.
            if (previous !== app.p) {
                const history = app.store.past;
                if (continuation && history.length > 1 && history.at(-2) === batch.entry)
                    history.pop();
                batch = { form, after: app.p, entry: history.at(-1) };
            }
            form.dataset.dirty = 'false';
            app.clearInspectorDraft(form);
            el('#inspector').removeAttribute('data-draft');
        } finally { saving = false; }
    }
    app.stashInspectorDraft = options => { flush(); batch = null; return old.stashInspectorDraft(options); };
    app.applyContent = () => {
        if (!el('#content-form[data-simple]') || app.room) return old.applyContent();
        flush();
        if (!app.editingDirty) { app.ui.editing=false; app.renderInspector(); }
    };
    document.addEventListener('compositionstart', e => { if (e.target.closest('#content-form[data-simple]')) { composing = true; clearTimeout(timer); } });
    document.addEventListener('compositionend', () => { composing = false; });
    document.addEventListener('input', e => {
        if (!e.target.closest('#content-form[data-simple]') || app.room) return;
        clearTimeout(timer);
        if (!composing && !e.isComposing) timer = setTimeout(flush, 650);
    });
    document.addEventListener('focusout', e => {
        if (!e.target.closest('#content-form[data-simple]') || app.room) return;
        flush(); batch = null;
    });
    window.addEventListener('pagehide', () => {
        if (!app.room && el('#content-form[data-simple]')) { flush(); void app.persist(); }
    });
    app.contentEditor = (item,type) => {
        if (type === 'annotation') return old.contentEditor(item,type);
        const form = document.createElement('template');
        form.innerHTML = old.contentEditor(item,type);
        const f = form.content.firstElementChild;
        f.dataset.simple = item.id;
        const [title, summary, tags, body] = [...f.children];
        title.querySelector('span')?.classList.add('sr-only');
        const actual = title.querySelector('input');
        actual.placeholder = type === 'hex' ? 'Nome da ideia' : 'Nome do grupo';
        const note = body.querySelector('textarea');
        note.placeholder = 'Escreva uma nota…';
        summary.querySelector('span').textContent=type==='hex'?'Subtítulo (opcional)':'Descrição do grupo';
        tags.querySelector('span').textContent='Etiquetas (separe por vírgula)';
        const rich=document.createElement('button');
        rich.type='button';rich.dataset.action='editor-mode';rich.dataset.mode='visual';rich.textContent='Texto';
        rich.setAttribute('aria-pressed',String(app.ui.editorMode==='visual'));
        body.querySelector('.editor-mode').prepend(rich);
        if(app.ui.editorMode==='visual')body.querySelector('.help-text').remove();
        return f.outerHTML;
    };
    app.renderInspector = () => {
        if (saving) return;
        const s = app.ui.selection;
        const simple = s && ['hex','cluster'].includes(s.type);
        const local = simple && !app.room && canEdit() && app.ui.inspectorOpen &&
            app.ui.tab === 'content' && app.ui.selected.length <= 1;
        if (local) {
            const form = el('#content-form[data-simple]');
            if (form?.dataset.simple === s.id && form.contains(document.activeElement) &&
                form.dataset.dirty === 'true') return;
        }
        old.renderInspector();
        visual(app);
        const panel=el('#inspector');
        if(!simple||panel.hidden||app.ui.tab!=='content')return;
        const footer=panel.querySelector('.inspector-footer');
        if(!app.ui.editing){
            // Avoid repeating the introductory lines in imported Markdown.
            // Preserve links, markup with media and the actual document.
            const body=panel.querySelector('.inspect-content');
            const same=(node,selector)=>node && !node.querySelector('a,img,code,input') &&
                node.textContent.trim()===panel.querySelector(selector)?.textContent.trim();
            if(body?.firstElementChild?.matches('h1,h2,h3')&&same(body.firstElementChild,'.inspect-title'))
                body.firstElementChild.remove();
            if(body?.firstElementChild?.matches('p')&&same(body.firstElementChild,'.inspect-summary'))
                body.firstElementChild.remove();
            const source=footer.querySelector('.note-source');
            if(canEdit()&&source)source.outerHTML='<button class="small" data-action="easy-link">'+icon('connect',15)+' Ligar</button>';
        }else if(!app.room){
            footer.innerHTML='<span class="note-source">Salvo automaticamente</span><button class="primary small" data-action="apply-content">Concluir</button>';
        }
    };
    app.editIdea = async id => {
        if (!getEntity(app.p,'hex',id)) return;
        app.select('hex',id,{inspect:true});
        if (!canEdit()) return;
        await app.startContentEditing('hex',id);
        app.ui.tab = 'content';
        app.ui.editorMode = 'edit';
        app.renderInspector();
        el('#content-title')?.select();
    };
    app.quickLink = (id,type='hex') => {
        const source = getEntity(app.p,type,id);
        if (!source || !canEdit()) return;
        if (app.ui.selection?.id !== id || !app.ui.inspectorOpen)
            app.select(type,id,{inspect:true});
        app.stashInspectorDraft();
        const content = el('#inspector-content');
        if (!content) return;
        content.querySelector('.simple-link')?.remove();
        const box = document.createElement('div');
        box.className = 'simple-link';
        box.innerHTML = '<strong>Ligar “'+esc(source.title)+'” a…</strong><input maxlength="240" placeholder="Busque ou escreva outra ideia" aria-label="Ideia de destino"><input maxlength="120" placeholder="Nome da ligação (opcional)" aria-label="Nome da ligação"><div class="simple-options"></div><button class="small" type="button" data-action="connect-from">Escolher no mapa</button><button class="small" type="button" data-action="easy-cancel">Cancelar</button>';
        content.prepend(box);
        const [query,label] = box.querySelectorAll('input');
        const results = box.querySelector('.simple-options');
        const from = {type,id};
        async function link(to = null) {
            if (!canEdit() || !box.isConnected || box.dataset.busy) return;
            const title = query.value.trim();
            if (!to && !title) return;
            box.dataset.busy = '1';
            const result = app.mutate('Ligar ideias', p => {
                if (!to) {
                    const pos = type === 'hex' ? cellPosition(p,id) : {q:0,r:0};
                    const n = createNote(p,{title,q:pos.q+2,r:pos.r,x:Math.min(1,(pos.x ?? .5)+.15),y:pos.y ?? .5});
                    to = {type:'hex',id:n.id};
                }
                return createRelation(p,from,to,'curve',label.value.trim());
            });
            if (result && (!app.room || await app.lastRoomMutation)) {
                app.select(to.type,to.id,{inspect:true,focus:true});
                if (app.p.notes.length<=3) requestAnimationFrame(()=>app.fit());
                app.announce('Ligação criada.');
            }
            delete box.dataset.busy;
        }
        const draw = () => {
            results.replaceChildren();
            const q = query.value.trim().toLowerCase();
            const option = (name,target) => {
                const b = document.createElement('button');
                b.type='button'; b.textContent = name;
                b.onclick = () => link(target);
                results.append(b);
            };
            const choices = [...app.p.notes.map(n=>['hex',n]),...app.p.clusters.map(c=>['cluster',c])]
                .filter(([,n]) => n.id!==id && n.title.toLowerCase().includes(q))
                .sort(([,a],[,b]) => Number(b.title.toLowerCase()===q)-Number(a.title.toLowerCase()===q));
            const create = () => option('+ Criar e ligar “'+query.value.trim()+'”',null);
            const exact = choices[0]?.[1].title.toLowerCase()===q;
            if (q && !exact) create();
            for (const [kind,n] of choices.slice(0,6)) {
                const group = kind==='cluster' ? 'Grupo' : app.p.clusters.find(c=>c.id===app.p.memberships[n.id])?.title;
                option(n.title+(group ? ' · '+group : ''),{type:kind,id:n.id});
            }
            if (q && exact) create();
        };
        box.onkeydown = e => {
            if (e.key==='Escape' || e.key==='Enter') {
                e.stopPropagation(); e.preventDefault();
                if (e.key==='Escape') box.remove();
                else if (e.target.matches('button')) e.target.click();
                else if (query.value.trim()) results.firstElementChild?.click();
            }
        };
        query.oninput = draw; draw(); content.scrollTop = 0; query.focus();
    };
    app.action = (key,b,e) => {
        if (key==='easy-link') return app.quickLink(app.ui.selection.id,app.ui.selection.type);
        if (key==='easy-cancel') return b.closest('.simple-link')?.remove();
        const result=old.action(key,b,e);
        if(key==='editor-mode')visual(app);
        return result;
    };
    const restore=app.restoreRoomDraft.bind(app);
    app.restoreRoomDraft=draft=>{
        restore(draft);
        if(!draft||!app.room||app.ui.selection?.id!==draft.entityId||app.ui.editorMode!=='visual')return;
        el('#content-form .hm-page')?.remove();
        visual(app);
    };
    direct(app,canEdit);
}
