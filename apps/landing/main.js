import { LandingDemo } from './demo.js';
import { createExample, EXAMPLES } from './content.js';
import { namespaceSVG, fillIcons, landingIcon } from './markup.js';
import { getEntity, assertProject, createNote } from '../studio/src/core.js';
import { exportJSON, importJSON, exportBundle, projectFiles } from '../studio/src/files.js';
import { exportSVG } from '../studio/src/svg.js';
import { renderMarkdown } from '../studio/src/markdown.js';
import { saveLandingHandoff } from '../studio/src/landing-handoff.js';
import { esc, fileDownload, slug } from '../studio/src/util.js';

const DRAFT_KEY = 'hexmap.landing.examples.v1';
const MCP_URL = 'https://hexmap.org-agents.work/mcp';
const config = globalThis.__HEXMAP_LANDING_CONFIG__ || {};
const $ = selector => document.querySelector(selector);
const hosted = document.documentElement.dataset.service === 'hosted';
const editorURL = () => hosted ? new URL('/app', location.href) : new URL('./editor.html', location.href);
let demo, activeExample='ideia', storageBlocked=false, announcementTimer, snapshotFrame;
const drafts = new Map();
const dialog = $('#landing-dialog');
let returnFocus=null, returnEntity=null, fileList=null;

function announce(message) {
  const el=$('[data-announcement]');el.textContent=message;el.hidden=false;
  clearTimeout(announcementTimer);announcementTimer=setTimeout(()=>{el.hidden=true;},6500);
}
function openDialog(title, body, {onSubmit}={}) {
  if(!dialog.open) {
    returnFocus=document.activeElement;
    const entity=returnFocus?.closest?.('[data-entity]');
    returnEntity=entity?{type:entity.dataset.entity,id:entity.dataset.id}:null;
  }
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button type="button" class="icon-button" data-action="close" aria-label="Fechar janela">${landingIcon('close')}</button></div><div class="dialog-body">${body}</div>`;
  dialog.onsubmit=event=>{event.preventDefault();onSubmit?.(new FormData(event.target),event.target);};
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  requestAnimationFrame(()=>dialog.querySelector('[autofocus],input,textarea,button')?.focus());
}
function closeDialog(){dialog.close();}
dialog.addEventListener('close',()=>{
  dialog.onsubmit=null;
  const target=returnFocus?.isConnected?returnFocus:returnEntity?document.querySelector(`[data-map-svg] [data-entity="${returnEntity.type}"][data-id="${CSS.escape(returnEntity.id)}"][tabindex]`):null;
  target?.focus({preventScroll:true});
});
dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});

function restore() {
  try {
    const raw=sessionStorage.getItem(DRAFT_KEY);
    if(!raw)return createExample();
    if(raw.length>2*1024*1024)throw new Error('Rascunho grande demais.');
    const env=JSON.parse(raw);
    if(env.version!==1||!EXAMPLES.some(item=>item.id===env.active)||typeof env.maps!=='object'||!env.maps)throw new Error('Rascunho inválido.');
    for(const example of EXAMPLES)if(typeof env.maps[example.id]==='string')drafts.set(example.id,assertProject(importJSON(env.maps[example.id])));
    activeExample=env.active;
    return drafts.get(activeExample)||createExample(activeExample);
  } catch {
    storageBlocked=true;
    queueMicrotask(()=>announce('Não foi possível guardar o rascunho nesta aba. Você ainda pode explorar e baixar o mapa.'));
    return createExample();
  }
}
function persist() {
  drafts.set(activeExample,demo.project);
  if(storageBlocked)return;
  try {sessionStorage.setItem(DRAFT_KEY,JSON.stringify({version:1,active:activeExample,maps:Object.fromEntries([...drafts].map(([key,p])=>[key,exportJSON(p)]))}));}
  catch {storageBlocked=true;announce('O navegador não guardou esta alteração. Baixe o mapa para não perder o trabalho.');}
}
function updateSnapshots() {
  cancelAnimationFrame(snapshotFrame);
  snapshotFrame=requestAnimationFrame(()=>{
    const p=demo.project;
    const svg=exportSVG(p);
    $('[data-agent-preview]').innerHTML=namespaceSVG(svg,'agent-live');
    $('[data-sharing-preview]').innerHTML=namespaceSVG(svg,'sharing-live');
    const files=projectFiles(p);
    const note=p.notes[0];
    if(note) {
      $('[data-file-path]').textContent=note.path;
      const bytes=files.get(note.path);
      $('[data-note-source]').textContent=bytes?new TextDecoder().decode(bytes):note.body;
    }
    $('[data-action="agent-example"]').disabled=p.notes.some(note=>note.id==='demo-criterios');
    if(!p.notes.some(note=>note.id==='demo-criterios'))$('[data-agent-result]').textContent='Demonstração pré-definida. Nenhuma IA é chamada.';
  });
}
function exportMap(format='zip') {
  const name=slug(demo.project.meta.title)||'meu-mapa';
  if(format==='json')fileDownload(`${name}.json`,exportJSON(demo.project),'application/json');
  else fileDownload(`${name}.hexmap.zip`,exportBundle(demo.project),'application/zip');
  announce('Cópia pronta.');
}
function continueMap({share=false,blank=false}={}) {
  try {
    const project=blank?createExample():demo.project;
    const id=saveLandingHandoff(sessionStorage,project);
    const target=editorURL();target.searchParams.set('landing',id);
    if(share)target.searchParams.set('share','1');
    persist();location.assign(target.href);
  } catch(error) {
    openDialog('Leve o mapa por arquivo',`<p>${esc(error.message||'Seu navegador não permite transferir o mapa entre páginas.')}</p><p>Baixe o mapa e abra o arquivo no editor.</p><div class="dialog-actions"><button class="button button-ink" data-action="download">Baixar meu mapa</button><a class="button button-outline" href="${esc(editorURL().href)}">Abrir o editor</a></div>`);
  }
}
function shareMap() {
  if(hosted){continueMap({share:true});return;}
  openDialog('Uma sala para este mapa',`<p>As salas colaborativas ficam na versão hospedada.</p><p>Baixe este mapa e use o arquivo para criar uma sala.</p><div class="dialog-actions"><button class="button button-ink" data-action="download">Baixar meu mapa</button><a class="button button-outline" href="https://hexmap.org-agents.work/salas/nova" target="_blank" rel="noopener noreferrer">Criar uma sala ${landingIcon('arrow')}</a></div><div class="notice">Nada é publicado sem sua confirmação.</div>`);
}
function openEntity(endpoint) {
  const entity=getEntity(demo.project,endpoint.type,endpoint.id);if(!entity)return;
  if(endpoint.type==='relation') {
    openDialog('O que essa relação diz?',`<form><label>Rótulo da conexão<input name="label" maxlength="100" value="${esc(entity.label)}" required autofocus></label><button class="button button-ink" type="submit">Salvar relação</button></form>`,{onSubmit:data=>{const label=String(data.get('label')).trim();if(!label)return;demo.change('Relação atualizada.',p=>{getEntity(p,'relation',endpoint.id).label=label;});closeDialog();}});
    return;
  }
  openDialog(entity.title,`<p>${esc(entity.summary||'Um agrupamento de ideias deste mapa.')}</p><div class="reader-prose">${renderMarkdown(entity.body||'Este território pode reunir ideias e suas relações.',demo.project)}</div><div class="dialog-actions"><button class="button button-outline" data-action="edit-entity" data-type="${endpoint.type}" data-id="${esc(endpoint.id)}">Editar este conteúdo ${landingIcon('edit')}</button><button class="text-link" data-action="close">Voltar ao mapa</button></div>`);
}
function editEntity(endpoint) {
  const entity=getEntity(demo.project,endpoint.type,endpoint.id);if(!entity)return;
  openDialog('Edite esta ideia',`<form><label>Título<input name="title" value="${esc(entity.title)}" required maxlength="140" autofocus></label><label>Conteúdo<textarea name="body" rows="8" maxlength="20000">${esc(entity.body||'')}</textarea></label><button class="button button-ink" type="submit">Salvar no mapa</button></form>`,{onSubmit:data=>{
    const title=String(data.get('title')).trim();if(!title)return;
    demo.change('Conteúdo atualizado.',p=>{const item=getEntity(p,endpoint.type,endpoint.id);item.title=title;item.body=String(data.get('body'));});closeDialog();
  }});
}
function openContents() {
  openDialog(demo.project.meta.title,`<p>Abra uma ideia para ler ou editar.</p><div class="contents-list">${demo.project.notes.map(note=>`<button data-action="read-note" data-id="${esc(note.id)}"><strong>${esc(note.title)}</strong><span>${esc(note.summary)}</span></button>`).join('')}</div>`);
}
function openFiles() {
  fileList=projectFiles(demo.project);
  const paths=[...fileList.keys()];const first=paths.find(path=>path.endsWith('.md'))||paths[0];
  openDialog('Arquivos deste mapa',`<p>Estes são os arquivos do mapa atual.</p><div class="file-browser"><div class="file-browser-list" role="group" aria-label="Arquivos do mapa">${paths.map(path=>`<button type="button" data-file="${esc(path)}" aria-pressed="${path===first}">${esc(path)}</button>`).join('')}</div><pre tabindex="0" aria-label="Conteúdo do arquivo" data-file-content>${esc(new TextDecoder().decode(fileList.get(first)))}</pre></div><div class="dialog-actions"><button class="button button-ink" data-action="download">Baixar projeto ZIP</button><button class="text-link" data-action="download-json">Baixar JSON</button></div>`);
}
async function copyText(value,button) {
  try {await navigator.clipboard.writeText(value);announce('Copiado.');if(button){const text=button.textContent;button.textContent='Copiado';setTimeout(()=>{if(button.isConnected)button.textContent=text;},2000);}}
  catch {openDialog('Copie este conteúdo',`<p>Selecione o texto abaixo.</p><textarea readonly rows="6" aria-label="Conteúdo para copiar" autofocus>${esc(value)}</textarea>`);const field=dialog.querySelector('textarea');field.select();}
}
function openMcp() {
  const prompt='Use o HexMap para criar um mapa sobre [meu assunto]. Organize as ideias, explique as relações e entregue um convite para eu continuar o trabalho. Não publique informações confidenciais sem minha confirmação.';
  openDialog('Conecte um agente',`<p>O agente pode usar o HexMap diretamente pelo aplicativo de IA que você já usa.</p><h3>Adicione o HexMap.</h3><pre>${MCP_URL}</pre><button class="text-link" data-copy="${esc(MCP_URL)}">Copiar endereço de conexão</button><h3>Experimente.</h3><pre>${esc(prompt)}</pre><button class="text-link" data-copy="${esc(prompt)}">Copiar pedido de exemplo</button><h3>Para editar um mapa existente.</h3><p>Crie uma sala e compartilhe um convite de edição com o agente.</p><div class="notice">Seu provedor de IA pode ter custos e políticas próprias. Trate convites de edição como senhas.</div>`);
}
function openGuide() {
  openDialog('Comece por uma pergunta',`<h3>Crie algumas ideias.</h3><p>Use <strong>Hexágono</strong> e clique no mapa.</p><h3>Reorganize e conecte.</h3><p>Arraste para aproximar, separar e formar territórios. Use <strong>Conectar</strong> para criar relações.</p><h3>Guarde ou compartilhe.</h3><p>Baixe uma cópia ou crie uma sala colaborativa.</p><div class="dialog-actions"><button class="button button-ink" data-action="continue">Continuar meu mapa</button><button class="text-link" data-action="close">Voltar à página</button></div>`);
}
function openPrivacy() {
  openDialog('Privacidade',`<p>Esta demonstração não envia seu mapa a um servidor, não chama IA e não usa rastreadores.</p><p>As mudanças ficam nesta aba. Baixe uma cópia para guardar.</p><p>Ao criar uma sala, uma cópia é enviada ao serviço colaborativo. Ao conectar um agente externo, o conteúdo acessado também passa pelo provedor escolhido.</p>`);
}
function openContribute() {
  const repository=config.repositoryPublic?`<p>O repositório recebe problemas, ideias e propostas de mudança.</p><a class="text-link" href="${esc(config.repository)}" target="_blank" rel="noopener noreferrer">Abrir repositório no GitHub ${landingIcon('arrow')}</a>`:'<p>O código desta versão está disponível para download.</p>';
  openDialog('Faça parte da construção',`${repository}<p>Você pode propor melhorias, relatar problemas ou adaptar a ferramenta.</p><div class="dialog-actions"><a class="button button-ink" href="./hexmap-source.zip" download>Baixar código-fonte</a></div>`);
}
function start() {
  fillIcons();
  const project=restore();
  demo=new LandingDemo($('[data-demo-root]'),project);
  document.documentElement.dataset.enhanced='true';
  document.querySelectorAll('[data-editor-link]').forEach(link=>link.href=editorURL().href);
  demo.root.addEventListener('demo:open',event=>openEntity(event.detail.endpoint));
  demo.root.addEventListener('demo:change',()=>{persist();updateSnapshots();});
  updateSnapshots();
  document.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    try {
      if(button.dataset.reading){demo.setReading(button.dataset.reading);return;}
      if(button.dataset.mode){demo.setMode(button.dataset.mode);return;}
      if(button.dataset.tool){demo.setTool(button.dataset.tool);return;}
      if(button.hasAttribute('data-undo')){demo.store.undo();return;}
      if(button.hasAttribute('data-redo')){demo.store.redo();return;}
      if(button.dataset.zoom){demo.zoom(button.dataset.zoom==='in'?1.2:1/1.2);return;}
      if(button.hasAttribute('data-group-step')){demo.browseGroup(Number(button.dataset.groupStep));return;}
      if(button.hasAttribute('data-touch-edit')){demo.setTouchEditing(!demo.touchEditing);return;}
      if(button.hasAttribute('data-copy')){await copyText(button.dataset.copy,button);return;}
      if(button.dataset.file&&fileList){$('[data-file-content]').textContent=new TextDecoder().decode(fileList.get(button.dataset.file));dialog.querySelectorAll('[data-file]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));return;}
      if(button.dataset.example){persist();activeExample=button.dataset.example;demo.replace(drafts.get(activeExample)||createExample(activeExample));$('#experimente').scrollIntoView({behavior:demo.motion.matches?'instant':'smooth',block:'start'});return;}
      switch(button.dataset.action) {
        case 'close':closeDialog();break;
        case 'continue':continueMap();break;
        case 'share':shareMap();break;
        case 'download':exportMap();break;
        case 'download-json':exportMap('json');break;
        case 'files':openFiles();break;
        case 'contents':openContents();break;
        case 'read-note':openEntity({type:'hex',id:button.dataset.id});break;
        case 'open-first':openEntity({type:'hex',id:demo.project.notes[0].id});break;
        case 'edit-entity':editEntity({type:button.dataset.type,id:button.dataset.id});break;
        case 'recombine':demo.setReading(demo.view.grammar==='mosaic'?'territories':'mosaic');if(innerWidth<761)$('#experimente').scrollIntoView({behavior:'smooth',block:'start'});break;
        case 'fit':demo.render({fit:true});break;
        case 'new-note':openDialog('Acrescente uma ideia',`<form><label>O que vai neste hexágono?<input name="title" placeholder="Uma pergunta, um conceito, uma hipótese…" maxlength="140" required autofocus></label><label>Um pouco mais de contexto<textarea name="body" rows="4" maxlength="20000" placeholder="Você pode aprofundar depois."></textarea></label><button class="button button-ink" type="submit">Acrescentar ao mapa</button></form>`,{onSubmit:data=>{const title=String(data.get('title')).trim();if(!title)return;demo.addNote(title,String(data.get('body')));closeDialog();}});break;
        case 'reset':openDialog('Recomeçar este exemplo?',`<p>As mudanças deste exemplo serão substituídas pela versão inicial.</p><div class="dialog-actions"><button class="button button-outline" data-action="download">Baixar antes</button><button class="button button-ink" data-action="confirm-reset">Recomeçar</button></div>`);break;
        case 'confirm-reset':storageBlocked=false;demo.replace(createExample(activeExample));closeDialog();break;
        case 'agent-example':if(demo.playAgent()){$('[data-agent-result]').textContent='Ideia e relação adicionadas. Você pode desfazer.';announce('Exemplo aplicado ao mapa.');}break;
        case 'mcp':openMcp();break;
        case 'guide':openGuide();break;
        case 'privacy':openPrivacy();break;
        case 'contribute':openContribute();break;
      }
    } catch(error) {announce(error.message||'Não foi possível concluir. Baixe o mapa para guardar seu trabalho.');}
  });
  const story=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)demo.setEmphasis(entry.target.dataset.story);},{rootMargin:'-20% 0px -35% 0px',threshold:0});
  document.querySelectorAll('[data-story]').forEach(element=>story.observe(element));
  const cleanup=()=>{story.disconnect();demo.dispose();cancelAnimationFrame(snapshotFrame);clearTimeout(announcementTimer);};
  window.addEventListener('pagehide',event=>{if(!event.persisted)cleanup();});
  if(new URLSearchParams(location.search).has('qa'))globalThis.HexMapLanding={
    getMap:()=>JSON.parse(exportJSON(demo.project)),getProject:()=>structuredClone(demo.project),
    getState:()=>({mode:demo.mode,tool:demo.tool,focusGroup:demo.focusGroup,history:demo.store.past.length,storageBlocked}),
    forceContextLoss:()=>demo.graphic?.forceContextLossForQA(),
    metrics:()=>({webgl:demo.graphic?.info||null,frames:demo.graphic?.frameCount||0}),
  };
}
try {start();}
catch(error) {console.error('HexMap landing:',error);announce('A demonstração não carregou. Você ainda pode abrir o editor.');}
