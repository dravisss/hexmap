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
        .canvas-hint {font:12px var(--sans);color:#645440}
        @media(max-height:560px){#header{height:44px}#app{--header:44px} .dialog{max-height:94vh}}
    `;
    document.head.append(style);
    const send = (method, params, id) => parent.postMessage({jsonrpc:'2.0',method,params,...(id?{id}:{})}, host || '*');
    const receive = meta => {
        const value = meta?.hexmap;
        if (grant || !/^room_[\w-]+$/.test(value?.roomId) || !/^[\w-]{43}$/.test(value.key)) return;
        grant = value;
        resolve(value.roomId);
    };
    // Publish only the agent reference. Never expose the owner session,
    // recovery material or map text in a composer attachment.
    let lastRevision = -1, serial = 0;
    function updateContext() {
        const room = editor?.room;
        if (!grant?.agentRef || !room || room.state !== 'ready' || room.revision === lastRevision) return;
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
    setTimeout(()=>{ if (!grant) start.textContent='Peça ao ChatGPT para reabrir este mapa.'; },15000);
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
