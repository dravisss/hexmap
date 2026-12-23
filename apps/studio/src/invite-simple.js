import {installProposal} from './proposal.js';
import { jsonRequest } from './collab/room-adapter.js';
import { projectFiles } from './files.js';
import { esc, fileDownload } from './util.js';
import { icon } from './icons.js';

const $ = selector => document.querySelector(selector);
const api = (path, payload, csrf, extra = {}) => jsonRequest('/api/v1/' + path, {
    method:'POST', headers:{'content-type':'application/json', ...(csrf ? {'x-hexmap-csrf':csrf} : {}), ...extra},
    body:JSON.stringify(payload)
});
const roomURL = id => '/salas/' + encodeURIComponent(id);
const button = (id,title,cls='secondary') => `<button type="button" class="${cls}" data-hx="${id}">${title}</button>`;
const localHost = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
const hostName = localHost ? 'neste computador' : 'online';
const hostHelp = localHost ? 'Este servidor é local. O convite funciona só em outro perfil ou agente com acesso a este computador.' : '';
const reason = e => ({
    INVITE_EXHAUSTED:'Este convite já foi usado. Se você já entrou, abra o mapa no mesmo navegador. Caso contrário, peça outro convite.',
    INVITE_INVALID:'O convite não está mais disponível. Peça um novo link.',
    INVITE_EXPIRED:'O convite expirou. Peça um novo link.',
    PERMISSION_DENIED:'Você não tem permissão para fazer isso. Fale com quem compartilhou o mapa.'
}[e.code] || (e.name === 'TypeError' ? 'Não consegui acessar o servidor. Confira a conexão e tente de novo.' : e.message));
const copy = async value => {
    try { await navigator.clipboard.writeText(value); return true; }
    catch { return false; }
};
const perms = {
    reader:'Só pode ver',
    editor:'Pode editar'
};
export function installInvite(app) {
    const panel = (title,body,footer,eyebrow='') => {
        app.dialog(title,`<div class="hx-flow">${body}<div role="alert" class="hx-error"></div></div>`,{
            kind:'hx-invite',className:'hx-invite',eyebrow,footer
        });
    };
    const on = (id,handler) => {
        const b = $(`#modal [data-hx="${id}"]`);
        if (b) b.onclick = async e => {
            e.preventDefault();
            if (b.disabled) return;
            const err = $('#modal .hx-error'); if (err) err.textContent='';
            b.disabled=true;
            try { await handler(b); }
            catch (error) {
                if (err?.isConnected) { err.textContent=reason(error); err.scrollIntoView({block:'nearest'}); }
                else app.fail(error);
            } finally { b.disabled=false; }
        };
    };
    const finish = () => app.closeDialog();
    const download = () => app.room ? app.exportRoom() : app.exportProject('bundle');
    const connect = app.connectRoom.bind(app);
    const roomProject = app.roomProject.bind(app);
    const loading = yes => document.body.classList.toggle('hx-loading',yes);
    app.roomProject = project => {
        const result = roomProject(project);
        requestAnimationFrame(() => loading(false));
        return result;
    };
    app.connectRoom = async id => {
        loading(true);
        await connect(id);
        if (!app.room) {
            panel('Não consegui abrir este mapa',`<p>Confira a conexão ou peça um convite. Se você criou o mapa e perdeu o acesso, use a chave que guardou.</p>
            <details><summary>Recuperar acesso de responsável</summary><p>Isso substitui o acesso anterior e gera uma nova chave.</p>
            <label>Seu nome<input id="hx-owner" maxlength="80"></label>
            <label>Chave de recuperação<input id="hx-recovery" type="password" autocomplete="off"></label>
            ${button('recover','Recuperar acesso')}</details>`,button('back','Voltar aos meus mapas')+button('reload','Tentar de novo','primary'));
            on('back',()=>location.assign('/app'));
            const leaveFailedRoom=()=>location.assign('/app');
            $('#modal').addEventListener('close',leaveFailedRoom,{once:true});
            on('reload',()=>location.reload());
            on('recover',async()=>{
                const displayName=$('#hx-owner').value.trim(),recoveryKey=$('#hx-recovery').value.trim();
                if(!displayName || !recoveryKey)throw new Error('Informe seu nome e sua chave.');
                const r=await api('rooms/'+encodeURIComponent(id)+'/recovery/redeem',{displayName,recoveryKey});
                $('#modal').removeEventListener('close',leaveFailedRoom);
                resultPanel({created:r});
            });
        }
    };
    app.openInvite = async token => {
        loading(true);
        try {
            const i=await api('invites/inspect',{invite:token});
            panel(i.role==='editor'?'Você pode editar este mapa':'Você pode ver este mapa',`
                <p>Você verá o mapa depois de entrar. Este convite vale para uma entrada.</p>
                <label>Como você quer aparecer?<input id="hx-name" autofocus maxlength="80" autocomplete="name" placeholder="Seu nome"></label>`,
                button('back','Voltar')+button('enter','Entrar no mapa','primary'));
            on('enter',async()=>{
                const displayName=$('#hx-name').value.trim();
                if(!displayName) throw new Error('Digite um nome para entrar.');
                const r=await api('invites/redeem',{invite:token,displayName});
                location.assign(roomURL(r.roomId));
            });
            $('#hx-name').onkeydown=e=>{if(e.key==='Enter')$('#modal [data-hx="enter"]').click();};
        } catch(e) {
            panel('Não foi possível entrar',`<p>${esc(reason(e))}</p>`,button('back','Ir ao HexMap','primary'));
        }
        on('back',()=>location.assign('/app'));
        $('#modal').addEventListener('close',()=>location.assign('/app'),{once:true});
    };

    // The owner must retain a recoverable copy even if clipboard access fails.
    function resultPanel({created,message,role,agent,copied,failed}) {
        const value=created?.recoveryKey;
        const path=created && roomURL(created.roomId);
        const open=()=>path ? location.assign(path) : finish();
        const title=failed?'A cópia foi criada, mas falta o convite':!message?'Seu acesso foi recuperado':copied?(agent?'Convite do agente copiado':'Convite copiado'):'Convite pronto';
        panel(title,`
            ${failed?`<p>${esc(reason(failed))} Abra a cópia e tente convidar novamente.</p>`:''}
            ${message?`<div class="hx-copy"><strong>${perms[role]} · Uma entrada</strong>${copied?(agent?'Cole o convite na conversa com seu agente e diga o que deseja fazer.':'Envie o link em uma conversa privada.'):'Selecione e copie o conteúdo abaixo.'} ${hostHelp}</div>
            <details ${copied?'':'open'}><summary>Ver e copiar convite</summary>
            <textarea readonly rows="${agent?6:3}" id="invite-link" aria-label="Convite">${esc(message)}</textarea>
            ${button('copy','Copiar','hx-inline')}</details>`:''}
            ${value?`<div class="hx-key"><strong>Guarde seu acesso de responsável</strong>
            <p>Se perder o acesso, abra o endereço do mapa e use esta chave. Não a compartilhe com quem você convidou.</p>
            <details><summary>Ver chave de recuperação</summary><code id="recovery-key">${esc(value)}</code>${button('key','Copiar chave','hx-inline')}</details>
            ${button('savekey','Baixar chave','secondary')}</div>`:''}
            <span class="hx-note" role="status" id="hx-confirm"></span>`,
            button('done',path?'Abrir mapa compartilhado':'Voltar ao mapa','primary'));
        on('copy',async b=>{
            if(await copy(message))b.textContent='Copiado';
            else { $('#invite-link').select(); b.textContent='Use o comando Copiar'; }
        });
        on('key',async b=>b.textContent=await copy(value)?'Chave copiada':'Selecione a chave e copie');
        on('savekey',b=>{
            fileDownload('hexmap-recuperacao-'+created.roomId+'.txt',`Mapa: ${location.origin}${path}\nChave de recuperação: ${value}\n`,'text/plain;charset=utf-8');
            b.textContent='Baixar novamente';
            $('#hx-confirm').textContent='Guarde o arquivo em um lugar seguro.';
            try {sessionStorage.removeItem('hexmap-recovery:'+created.roomId);}catch{}
        });
        on('done',open);
        if (created && location.pathname !== '/entrar') {
            try {sessionStorage.setItem('hexmap-recovery:'+created.roomId,value);}catch{}
            // Closing the receipt must not strand the user in the unshared original.
            $('#modal').addEventListener('close',open,{once:true});
        }
    }
    app.openShare = () => chooser(false);
    app.openInviteCreator = () => chooser(false);
    app.openAgentInvite = () => chooser(true);
    installProposal(app,{api,copy,reason});

    async function chooser(startWithAgent) {
        app.closeProposal();
        if (app.room && app.room.role !== 'owner') {
            panel('Quem pode convidar?',`<p>Só quem criou este mapa pode dar acesso a outra pessoa ou a um agente. Você pode baixar uma cópia para trabalhar em separado.</p>`,
                button('download','Baixar cópia')+button('done','Voltar ao mapa','primary'));
            on('done',finish); on('download',download); return;
        }
        let session;
        try {
            if (location.protocol !== 'file:') session=await jsonRequest('/api/v1/session');
        } catch { /* Download stays available if the server is unreachable. */ }
        if (!session?.capabilities) {
            panel('Leve uma cópia do mapa',`
                <p>${location.protocol==='file:'?'Você abriu um arquivo neste computador.':'Não consegui acessar o serviço de convites.'} Para editar em conjunto, baixe o mapa e abra o arquivo no HexMap conectado.</p>
                <p>Você também pode entregar o arquivo ao seu agente. As mudanças feitas nessa cópia não voltam automaticamente.</p>
                ${app.tryAgent?button('local','Explorar ligações sem IA','hx-inline'):''}`,button('download','Baixar mapa editável','primary')+`<a href="https://hexmap.org-agents.work/salas/nova" target="_blank" rel="noopener noreferrer" class="secondary">Abrir o site</a>`);
            on('download',download);
            on('local',()=>{finish();app.tryAgent();});
            return;
        }
        const creating=!app.room;
        const askName=creating&&!session.capabilities.includes('createRoom');
        if (askName && session.roomCreation!=='public') {
            app.grantContinueToShare=true;
            app.openGrant();
            return;
        }
        let agent=startWithAgent;
        const p=app.p;
        const access = creating
            ? `<strong>Será criada uma cópia ${hostName}.</strong>Quem entrar verá todas as ideias, notas e imagens incluídas. As mudanças ficam na cópia. O original continua separado.`
            : `<strong>Este mapa já é compartilhado.</strong>Quem entrar terá acesso a todas as ideias e notas deste mapa.`;
        const roleOptions=`<option value="reader">Pode ver</option><option value="editor">Pode editar</option>`;
        const active=app.hasProposal();
        panel('Compartilhar mapa',`
            ${active?`<div class="hx-review-link">${button('resume','Conferir propostas na cópia '+icon('arrow',15),'hx-inline')}</div>`:''}
            <div class="hx-tabs" role="group" aria-label="Tipo de convite">
                ${button('person',icon('connect',16)+'Pessoa','')}
                ${button('agent',icon('spark',16)+'Agente MCP','')}
            </div>
            <div id="hx-person"><label>Acesso ao mapa<select id="hx-access">${roleOptions}</select></label></div>
            <div id="hx-agent" hidden>
                <label>Acesso do agente<select id="hx-task">
                    <option value="review">Só ler</option>
                    <option value="proposal">${active?'Continuar na cópia para revisão':'Propor mudanças em uma cópia'}</option>
                    <option value="edit">Editar diretamente comigo</option>
                </select></label>
                <p id="hx-scope"></p>
            </div>
            ${askName?`<label>Como você quer aparecer?<input id="hx-name" maxlength="80" autocomplete="name" placeholder="Seu nome" value="${esc(session.displayName||'')}"></label>`:''}
            <div class="hx-copy"><div id="hx-access-notice">${access}</div>
            <details><summary>${esc(p.meta.title)} · ${p.notes.length} ideias</summary><p>${p.clusters.length} grupos · ${p.relations.length} ligações · ${p.views.length} vistas.</p>
            ${creating?'<code id="hx-files"></code>':''}</details></div>
            ${hostHelp?`<small>Este convite só funciona neste computador.</small>`:''}
            <details id="hx-setup" hidden><summary>Como conectar o agente?</summary>
            <p>Nas configurações do agente, adicione o servidor MCP por HTTP. Depois cole o convite na conversa.</p>
            <code>${esc(location.origin)}/mcp</code>
            <p>Se não puder conectar, baixe uma cópia e envie o arquivo. Para ver as mudanças aqui, abra o arquivo que ele devolver.</p>
            </details>
            <div class="hx-line">${button('download','Baixar uma cópia','hx-inline')}${creating?button('source','Escolher outro mapa','hx-inline'):button('people','Ver quem tem acesso','hx-inline')}</div>`,
            button('done','Cancelar')+button('invite','Criar convite','primary'));
        if (creating) {
            const fileList=$('#hx-files');
            fileList.parentNode.ontoggle=()=>{
                if (!fileList.parentNode.open || fileList.textContent) return;
                try {fileList.textContent=[...projectFiles(p).keys()].join('\n');}
                catch {fileList.textContent='Não consegui listar os arquivos.';}
            };
        }
        const task=$('#hx-task'),submit=$('[data-hx="invite"]');
        const update = next => {
            agent=next;
            $('[data-hx="person"]').setAttribute('aria-pressed',String(!agent));
            $('[data-hx="agent"]').setAttribute('aria-pressed',String(agent));
            $('#hx-person').hidden=agent;
            $('#hx-agent').hidden=$('#hx-setup').hidden=!agent;
            const reviewing=agent && task.value==='proposal';
            $('#hx-scope').textContent='Cole o convite na conversa com seu agente e faça o pedido lá. '+(
                task.value==='review'?'Ele poderá ler o mapa inteiro e responder na conversa.':
                task.value==='proposal'?'Você escolhe o que incorporar ao mapa.':
                'As mudanças aparecem no mapa compartilhado assim que o agente editar.');
            $('#hx-access-notice').innerHTML=reviewing
                ? '<strong>'+(active?'Você já tem uma cópia para revisão.':'O agente poderá editar uma cópia separada.')+'</strong>A cópia inclui todas as ideias, notas e imagens. Alterações posteriores no original ficam fora dela.'
                : access;
            if($('#hx-name'))$('#hx-name').parentElement.hidden=reviewing&&active;
            submit.textContent=reviewing&&active?'Abrir revisão':creating||reviewing?'Criar cópia e copiar convite':'Copiar convite';
        };
        task.onchange=()=>update(true);
        update(agent);
        const resume=()=>{finish();return app.resumeProposal();};
        on('resume',resume);
        on('agent',()=>update(true));on('person',()=>update(false));on('done',finish);
        on('people',()=>app.openParticipants());on('source',()=>app.openRoomSource());
        on('download',download);

        const requestId=crypto.randomUUID();
        on('invite',async b=>{
            if(agent && task.value==='proposal' && active)return resume();
            const displayName=$('#hx-name')?.value.trim();
            if(askName&&!displayName){$('#hx-name').focus();throw new Error('Digite seu nome antes de criar a cópia.');}
            const asAgent=agent, kind=task.value;
            app.stashInspectorDraft();
            if(app.hasUnappliedDrafts)throw new Error('Conclua a edição atual antes de compartilhar.');
            if(app.p!==p)throw new Error('O mapa mudou. Feche e abra Compartilhar de novo.');
            const role=asAgent?(kind==='review'?'reader':'editor'):$('#hx-access').value;
            let created;
            b.textContent='Preparando convite…';
            try {
                if(askName) session=await api('session/guest',{displayName});
                if(asAgent && kind==='proposal'){
                    await app.startProposal(session,requestId);
                    return;
                }
                if(creating) created=await api('rooms',{project:p},session.csrfToken,{'idempotency-key':requestId});
                if(created)window.dispatchEvent(new CustomEvent('hx-shared',{detail:{id:created.roomId,title:app.p.meta.title}}));
                const roomId=created?.roomId||app.room.roomId;
                const invite=await api('rooms/'+encodeURIComponent(roomId)+'/invites',{role},session.csrfToken);
                const link=location.origin+'/entrar#invite='+encodeURIComponent(invite.token);
                const scope=role==='reader'?'Acesso de leitura. Responda na nossa conversa.':'Acesso de edição direta. Aguarde minhas instruções antes de alterar o mapa. Use a revisão atual para editar e confira o resultado.';
                const message=asAgent?`Convite privado de uma entrada para o HexMap
${link}
MCP ${location.origin}/mcp
Use join_room com seu próprio nome e o convite, depois read_room. ${scope} Nunca divulgue o convite ou as chaves.`:link;
                resultPanel({created,message,agent:asAgent,role,copied:await copy(message)});
            }catch(error){
                if(created)resultPanel({created,failed:error});
                else {update(agent);throw error;}
            }
        });
    }
}
