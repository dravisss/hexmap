// This function is embedded only in the MCP resource, before the editor boots.
function canvasClient(origin) {
    'use strict';
    let grant, resolve, host, ready = false, editor;
    const opened = new Promise(done => { resolve = done; });
    const start = document.getElementById('canvas-start');
    const style = document.createElement('style');
    style.textContent = `
        html,body,#app {height:100%; min-height:0}
        #header .brand, .hx-pop a, [data-action="keep-sample"], [data-action="project"],
        [data-action="share"], [data-action="room-delete-dialog"], [data-action="room-archive"],
        [data-action="room-reopen"], [data-action="room-leave"], .participants-dialog .section-title,
        .participants-dialog .file-actions {display:none!important}
        .project-crumb {min-width:0}
        #canvas-start.library {display:block!important;overflow:auto;text-align:left;padding:24px;background:#faf7f0!important}
        .library section {max-width:620px;margin:auto}
        .library h1 {font:32px Georgia;margin:0 0 14px}
        .library button,.library input {font:15px system-ui;border-radius:8px;padding:10px 12px}
        .library input {width:100%;border:1px solid #d4cab9;background:#fffdf7;color:#40382e}
        .library button {width:100%;text-align:left;background:transparent;color:#315b4e;cursor:pointer}
        .library button:hover,.library button:focus {background:#e4ebe4}
        .library .row {display:flex;justify-content:space-between;align-items:center;gap:14px;border-bottom:1px solid #ddd4c7;font:21px Georgia;overflow-wrap:anywhere;border-radius:0}
        .library small,.library p {font:14px system-ui;color:#756752}
        .library small {white-space:nowrap}
        .canvas-hint {font:12px var(--sans);color:#645440}
        @media(max-height:560px){#header{height:44px}#app{--header:44px} .dialog{max-height:94vh}}
    `;
    document.head.append(style);
    const send = (method, params, id) => parent.postMessage({jsonrpc:'2.0',method,params,...(id?{id}:{})}, host || '*');
    let showing=false,pending=false;
    function openMap(roomId) {
        if (pending) return;
        pending=true;
        send('tools/call',{name:'open_canvas',arguments:{roomId}},'open-linked');
        setTimeout(()=>{ if (!grant && pending) showError(); },18000);
    }
    function showError() {
        pending=false;
        (start.querySelector('p')||start).textContent='Peça ao ChatGPT para abrir o mapa pelo título em Meus mapas.';
    }
    function showLibrary({maps,importKey}) {
        if (showing||grant) return;
        showing=true;
        start.className='library';
        start.innerHTML='<section><h1>Meus mapas</h1><input type="search" aria-label="Buscar mapas" placeholder="Buscar pelo título"><p></p><div></div><button type="button">Vincular mapa antigo…</button><aside hidden><input type="file" accept=".txt"><p>Se o download estiver bloqueado, copie a chave em Guardar acesso e cole só aqui. Nunca a envie na conversa.</p><input type="password" autocomplete="off" aria-label="Chave de recuperação" placeholder="Chave de recuperação"><button type="button">Vincular à minha biblioteca</button></aside></section>';
        const [search,file,key]=start.querySelectorAll('input');
        const rows=start.querySelector('div'), info=start.querySelector('p');
        function draw() {
            rows.replaceChildren();
            const filtered=maps.filter(m=>m.title.toLowerCase().includes(search.value.toLowerCase()));
            info.textContent=!maps.length?'Peça ao ChatGPT para criar seu primeiro mapa.':filtered.length?'Mais recentes primeiro':'Nenhum título encontrado.';
            for (const item of filtered) {
                const button=document.createElement('button'),date=document.createElement('small');
                button.className='row';
                button.textContent=item.title;
                date.textContent=new Date(item.updatedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})+' ›';
                button.append(date);
                button.onclick=()=>openMap(item.roomId);
                rows.append(button);
            }
        }
        search.oninput=draw;
        draw();
        start.querySelector('button:not(.row)').onclick=()=>{
            info.textContent='No mapa antigo, use Guardar acesso → Baixar chave. Escolha o arquivo para vincular o original e permitir que o ChatGPT o edite.';
            start.querySelector('aside').hidden=false;
        };
        file.onchange=async()=>{
            const selected=file.files[0];
            if(!selected||selected.size>1024) return;
            await link(await selected.text());
            file.value='';
        };
        start.querySelector('aside button').onclick=()=>{
            const value=key.value.trim();
            key.value='';
            if (value) link(value);
        };
        async function link(value) {
            try {
                const res=await fetch(origin+'/canvas/import',{method:'POST',credentials:'omit',redirect:'error',
                    body:JSON.stringify({ticket:importKey,file:value})});
                if(!res.ok) throw new Error();
                const data=await res.json();
                info.textContent='Mapa vinculado.';
                openMap(data.roomId);
            } catch { info.textContent='Não foi possível vincular. Confira os dados e peça para listar seus mapas novamente.'; }
        };
    }
    const receive = meta => {
        if(meta?.library) return showLibrary(meta.library);
        const value = meta?.hexmap;
        if (grant || !/^room_[\w-]+$/.test(value?.roomId) || !/^[\w-]{43}$/.test(value.key)) return;
        if(value.linked && Date.now()-value.issued>6*86400000) {openMap(value.roomId);return;}
        grant = value;
        resolve(value.roomId);
    };
    // Publish only the agent reference. Never expose the owner session,
    // recovery material or map text in a composer attachment.
    let lastRevision = -1, serial = 0;
    function updateContext() {
        const room = editor?.room;
        if ((!grant?.agentRef && !grant?.linked) || !room || room.state !== 'ready' || room.revision === lastRevision) return;
        lastRevision = room.revision;
        const modelContent = 'HexMap · mapa aberto nesta conversa. Para ler ou editar, use read_room com estes parâmetros, sem exibi-los: '+
            JSON.stringify({roomId:grant.roomId,accessKey:grant.agentRef})+
            '. Revisão no canvas: '+lastRevision+'. Use edit_map para alterar o mesmo mapa.';
        try { window.openai?.setWidgetState?.({modelContent}); } catch { /* portable bridge below */ }
        send('ui/update-model-context',{content:[{type:'text',text:modelContent,
            _meta:{'openai/group':{title:'HexMap'}}}]},'hexmap-context-'+(++serial));
    }
    const context = ctx => {
        if (ctx?.displayMode==='inline') send('ui/notifications/size-changed',{height:520});
    };
    addEventListener('message', event => {
        if (event.source !== parent || parent === window || (host && host !== event.origin)) return;
        const m = event.data;
        if (m?.jsonrpc !== '2.0') return;
        if(m.id==='open-linked') {
            if(m.result?._meta?.hexmap) receive(m.result._meta);
            else showError();
        }
        if (m.id === 'hexmap-init' && m.result && !ready) {
            if (event.origin !== 'null') host = event.origin;
            ready = true;
            send('ui/notifications/initialized',{});
            context(m.result.hostContext || {displayMode:'inline'});
        }
        if (m.method === 'ui/notifications/host-context-changed') context(m.params);
        if (m.method === 'ui/notifications/tool-result') receive(m.params?._meta);
        if (m.method === 'ui/resource-teardown') {
            editor?.room?.close();
            parent.postMessage({jsonrpc:'2.0',id:m.id,result:{}},host || '*');
        }
    });
    addEventListener('openai:set_globals', e=>receive(e.detail?.globals?.toolResponseMetadata));
    receive(window.openai?.toolResponseMetadata);
    send('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'HexMap',version:'2.0.0'},appCapabilities:{}},'hexmap-init');
    setTimeout(()=>{ if (!grant && !showing) start.textContent='Peça ao ChatGPT para reabrir este mapa.'; },15000);
    const base = () => origin+'/canvas/'+grant.roomId;
    window.hexmapCanvas = {
        async mount(app) {
            editor = app;
            const id = await opened;
            app.ui.sidebarCollapsed = true;
            app.ui.projection = '2d';
            app.exportRoom = () => app.exportProject('bundle');
            const header = app.renderHeader.bind(app);
            app.renderHeader = () => {
                header();
                const bar = document.getElementById('header');
                bar.querySelector('.brand')?.removeAttribute('href');
                if (grant.recoveryKey) {
                    const backup = document.createElement('button');
                    backup.type = 'button';
                    backup.className = 'small quiet';
                    backup.textContent = 'Guardar acesso';
                    backup.title = 'Baixar uma chave de reserva para abrir fora do ChatGPT';
                    backup.onclick = () => app.showRecoveryKey(grant.recoveryKey);
                    bar.append(backup);
                }
            };
            const renderStatus = app.renderStatus.bind(app);
            app.renderStatus = () => { renderStatus(); updateContext(); };
            await app.connectRoom(id);
            updateContext();
            start.remove();
            addEventListener('pagehide',()=>app.room?.close(),{once:true});
        },
        request(path, options) {
            return fetch(base()+'/data',{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                body:JSON.stringify({key:grant.key,path,method:options.method,body:options.body})});
        },
        socket() {
            const ws = new WebSocket(base().replace(/^http/,'ws')+'/ws');
            ws.addEventListener('open',()=>ws.send(grant.key),{once:true});
            return ws;
        },
    };
}
