import {installContinuity} from './continuity.js'
import {fromText} from './from-text.js'
import {icon} from './icons.js'
import {esc} from './util.js'
import {activeView,createNote,createRelation,duplicateView,emptyProject} from './core.js'
import {installLab} from './simple-agent.js'
const $=s=>document.querySelector(s)
const button=(act,label,i='',extra='')=>`<button type="button" data-action="${act}" ${extra}>${i?icon(i,17):''}${label}</button>`
const query=new URLSearchParams(location.search)
const views={territories:'Por grupos',mosaic:'Organização livre',axes:'Comparar em dois eixos'}
export function installSimple(a){
 installContinuity(a)
 installLab(a)
 const old={}
 for(const k of ['init','renderHeader','renderMapbar','renderTools','renderOverlays','action','renderStatus','key','openAudit'])old[k]=a[k].bind(a)
 const writable=()=>!a.ui.presentation&&(!a.room||a.room.role!=='reader'&&a.roomState?.state==='ready')
 const empty=()=>!a.p.notes.length&&!a.p.annotations.length
 let seed='',currentMenu=null,toolsOpen=true
 function dismiss(){currentMenu?.remove();currentMenu=null}
 function menu(target,html,cls=''){
  const repeat=currentMenu?.dataset.owner===target.dataset.action;dismiss();if(repeat)return
  const p=currentMenu=document.createElement('div')
  p.className='hx-pop '+cls;p.dataset.owner=target.dataset.action;p.innerHTML=html
  document.body.appendChild(p)
  const r=target.getBoundingClientRect()
  p.style.setProperty('left',Math.max(8,Math.min(innerWidth-p.offsetWidth-8,r.left))+'px')
  p.style.setProperty('top',Math.max(6,Math.min(innerHeight-p.offsetHeight-8,r.bottom+8))+'px')
  p.addEventListener('click',e=>{if(e.target.closest('button,a'))dismiss()})
  p.querySelector('input,button')?.focus({preventScroll:true})
 }
 addEventListener('resize',dismiss)
 document.addEventListener('pointerdown',e=>{if(currentMenu&&!currentMenu.contains(e.target)&&e.target.closest('[data-action]')?.dataset.action!==currentMenu.dataset.owner)dismiss()},true)
 a.key=e=>{
  if(currentMenu&&e.key==='Escape'){e.preventDefault();dismiss();return}
  if(e.target.closest('.hx-pop,.start-card,.hx-local'))return
  old.key(e)
 }
 a.init=()=>{
  if(a.draftID&&!query.has('landing')&&a.recovery.kind==='recoverable'&&!location.pathname.startsWith('/salas')&&!location.pathname.startsWith('/entrar')){
   a.store.project=a.recovery.project;a.local.accept();a.recovery={kind:'empty'}
  }
  const result=old.init()
  requestAnimationFrame(()=>{
   if(a.room||a.ui.modal||a.landingError)return
   if(query.has('texto')&&!a.p.notes.length){fromText(a);const u=new URL(location.href);u.searchParams.delete('texto');history.replaceState(null,'',u)}
   else if(query.has('pergunta'))a.openQuestions?.(query.get('pergunta'))
   else if(query.has('explorar'))a.tryAgent()
   else if(query.has('agente')){const u=new URL(location.href);u.searchParams.delete('agente');history.replaceState(null,'',u);a.openAgentInvite()}
   else if(query.has('abrir'))a.openProject()
   else if(empty())$('#first-title')?.focus({preventScroll:true})
  })
  return result
 }
 a.renderHeader=()=>{
  old.renderHeader()
  const h=$('#header')
  h.querySelector('.brand').outerHTML=`<a href="/" class="brand" aria-label="Página inicial do HexMap"><div class="brand-mark">${icon('hex',30)}</div><div class="brand-word"><b>hexmap</b></div></a>`
  const crumb=h.querySelector('.project-crumb');crumb.dataset.action='simple-menu';crumb.title='Nome, arquivos e opções do mapa'
  if(a.p.meta.title==='Mapa sem título')crumb.querySelector('.name').textContent='Nomeie seu mapa'
  h.querySelector('.brand').href=location.protocol==='file:'?'./landing.html':'/'
  h.querySelector('.file-button')?.remove()
  const share=h.querySelector('[data-action=share]')
  share.outerHTML=button('share','<span>Compartilhar</span>','person','class="primary invite-button" aria-label="Compartilhar" title="Compartilhar com pessoas e agentes"')
  h.querySelector('[data-action=publish]').outerHTML=button('publish','','download','class="icon-btn download-btn" title="Baixar ou apresentar" aria-label="Baixar ou apresentar"')
  if(a.room)h.querySelector('.history-actions').hidden=true
 }
 a.renderStatus=()=>{
  old.renderStatus()
  a.rememberRoom()
  const msg=$('#status .status-message')
  if(msg&&a.ui.tool==='move'&&!a.ui.presentation&&!a.ui.connection&&!a.room)msg.textContent=empty()?'':a.ui.selection?'Enter para continuar · Esc para sair':'Duplo clique para criar uma ideia · Arraste para mover o mapa'
  const name=$('.statusbar-left span:nth-child(2)')
  if(name&&!a.room&&a.source.kind==='browser')name.textContent=a.local?.blocked?'Gravação pausada':a.landingScope?'Exemplo nesta aba':a.lastSave?'Salvo neste navegador':'Neste navegador'
  if(a.room?.role==='reader'&&a.roomState?.state==='ready')name?.insertAdjacentHTML('afterend',button('keep-sample','Criar minha cópia','','class="keep-copy"'))
  if(!a.room&&a.landingScope)name?.insertAdjacentHTML('afterend',button('keep-sample','Guardar uma cópia','','class="keep-copy"'))
  if(!a.room&&$('#status .privacy-status'))$('#status .privacy-status').textContent='Só neste computador'
 }
 a.renderMapbar=()=>{
  old.renderMapbar()
  const l=$('.mapbar-left')
  l.innerHTML=a.railTrigger()+
   button('simple-views',`<span>${esc(a.v.title==='Primeira leitura'?'Visão geral':a.v.title)}</span>${icon('down',13)}`,'','class="hx-view"')+
   button('questions','Explorar','connect','class="hx-questions"')
  $('#mapbar').classList.toggle('is-empty',empty()&&!a.room)
  if(writable()&&!toolsOpen)$('.mapbar-right').insertAdjacentHTML('afterbegin',button('toggle-tools','<span>Ferramentas</span>','plus','class="hx-tools" aria-label="Ferramentas de desenho"'))
 }
 a.renderTools=()=>{
  old.renderTools()
  if(!a.p.clusters.length)$('.map-legend')?.remove()
  if(innerWidth<=600&&$('.toolbelt [data-tool=annotate] .tool-label'))$('.toolbelt [data-tool=annotate] .tool-label').textContent='Texto'
  const belt=$('.toolbelt')
  if(belt){
   if(a.ui.tool==='connect'){
    const link=belt.querySelector('[data-tool=connect]')
    link.title='Sair de Ligar (Esc)'
    const wrap=document.createElement('div')
    wrap.className='link-options'
    link.replaceWith(wrap);wrap.append(link)
    const scope=document.createElement('label')
    scope.innerHTML=icon('down',13)+'<select aria-label="O que ligar"><option value="auto">Ideias e grupos</option><option value="hex">Só ideias</option><option value="cluster">Só grupos</option></select>'
    const list=scope.querySelector('select')
    list.value=a.ui.connectionScope
    scope.title=list.selectedOptions[0].textContent
    if(list.value!=='auto')link.querySelector('.tool-label').textContent=list.value==='hex'?'Ideias':'Grupos'
    list.onchange=()=>{a.action('connection-scope',{dataset:{scope:list.value}});$('#surface').focus({preventScroll:true})}
    wrap.append(scope)
   }
   belt.hidden=!toolsOpen&&a.ui.tool==='move'
   if(!toolsOpen&&a.ui.tool!=='move')belt.hidden=false
   if(toolsOpen)belt.insertAdjacentHTML('beforeend',button('toggle-tools','','close','class="fold-belt" title="Recolher ferramentas" aria-label="Recolher ferramentas"'))
   if(a.room&&a.room.role==='reader')belt.hidden=true
   belt.querySelector('[data-tool=create]')?.setAttribute('title','Criar uma ideia no lugar que escolher (H)')
  }
  $('#tools').classList.toggle('no-ideas',empty()&&a.ui.tool==='move')
 }
 function add(text,multi=false){
  if(!writable()||!text.trim())return
  const rows=text.trim().split(/\n+/).map(x=>x.trim()).filter(Boolean)
  if(multi&&rows.length>200){a.toast('Adicione até 200 ideias por vez.','info');return}
  const id=a.mutate(multi?'Adicionar ideias':'Adicionar ideia',p=>{
   let first
   if(!a.room&&!p.notes.length&&p.meta.title==='Mapa sem título')p.meta.title=rows[0].slice(0,90)
   const items=multi?rows:[rows[0]]
   items.forEach((title,i)=>{
    const n=createNote(p,{title:title.slice(0,180),body:!multi&&(rows.length>1||title.length>180)?text.trim():(title.length>180?title:''),q:i%5,r:Math.floor(i/5)})
    if(!i)first=n.id
   })
   return first
  })
  if(!id)return
  seed=''
  const show=()=>{a.fit();if(!multi&&a.p.notes.some(n=>n.id===id)){a.select('hex',id,{inspect:false});a.firstWritten?.(id);requestAnimationFrame(()=>a.fit())}}
  if(a.room)a.lastRoomMutation?.then(show);else show()
 }
 a.renderOverlays=()=>{
  const previous=$('.start-card')?.parentNode
  if(previous&&empty()&&a.ui.tool==='move'&&writable()&&!a.ui.presentation)return
  old.renderOverlays()
  const target=$('.empty-state')
  if(!target||a.ui.tool!=='move'||!writable())return
  if(previous){target.replaceWith(previous);return}
  target.innerHTML=`<div class="empty-content start-card"><div class="hx-symbol">${icon('hex',46)}</div><h2>Por onde quer começar?</h2><p>Escreva a primeira ideia ou cole uma lista.</p><div class="hx-write"><textarea rows="2" id="first-title" aria-label="Primeira ideia" placeholder="Ex.: Os pedidos estão atrasando">${esc(seed)}</textarea><div class="hx-submit"><span>Enter para adicionar</span><button type="button" class="primary" id="first-add">${icon('plus',16)} Adicionar ideia</button></div></div><div class="hx-choices">${a.room?'':button('import-project','Abrir arquivo','folder')+button('new-project','Usar um exemplo','grid')}${button('text-map','Colar um texto','index')}</div></div>`
  const input=$('#first-title'),submit=$('#first-add')
  const refresh=()=>{
   seed=input.value
   const n=seed.trim().split(/\n+/).filter(s=>s.trim()).length
   submit.disabled=!n;submit.textContent=n>1?'Criar '+n+' ideias':'+ Adicionar ideia'
   const hint=$('.hx-submit span')
   hint.innerHTML=n>1?'<button type="button" id="single-note">Manter em uma nota</button>':'Enter para adicionar'
   if(n>1)$('#single-note').onclick=()=>add(input.value)
  }
  input.oninput=refresh;refresh()
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit.click()}}
  submit.onclick=()=>add(input.value,input.value.trim().includes('\n'))
 }
 function showViews(b){
  const rows=a.p.views.map(v=>button('switch-view',esc(v.title==='Primeira leitura'?'Visão geral':v.title),v.id===a.v.id?'check':'layers',`data-id="${esc(v.id)}"`)).join('')
  menu(b,`${button('questions','Explorar por pergunta','search')}<hr><small>Organizações deste mapa</small>${rows}${writable()?`<hr><small>Experimentar outra organização</small>${Object.entries(views).map(([k,v])=>button('preview-view',v,k==='axes'?'settings':k==='mosaic'?'grid':'hex',`data-grammar="${k}"`)).join('')}<hr>${button('new-view','Guardar outra organização','plus')}${button('rename-view','Renomear organização','edit',`data-id="${esc(a.v.id)}"`)}${button('view-settings','Ajustar organização','settings')}${a.p.views.length>1?button('delete-view','Excluir organização…','trash',`data-id="${esc(a.v.id)}"`):''}`:''}${button('presentation','Apresentar','expand')}`)
 }
 function showMenu(b){
  let drafts=''
  try{
   if(a.draftID&&(localStorage.getItem('hexmap-studio.session.v1')||localStorage.getItem('hexmap-studio-v9')))drafts='<a href="/app?anterior=1" target="_blank" rel="noopener">Retomar rascunho anterior ↗</a>'
   drafts+=Object.keys(localStorage).filter(k=>/^hx\.title\.[a-f0-9-]{36}$/.test(k)&&k!=='hx.title.'+a.draftID).map(k=>`<a href="/app?rascunho=${k.slice(9)}" target="_blank" rel="noopener">${esc(localStorage.getItem(k))}</a>`).join('')
  }catch{}
  menu(b,`${writable()?`<input id="quick-title" aria-label="Nome do mapa" maxlength="150" value="${esc(a.p.meta.title)}">`:''}
  <small>${a.room?'Cópia compartilhada':a.landingScope?'Exemplo temporário nesta aba':'Neste navegador · privado'}</small>${a.showWhere()}
  ${(a.landingScope||a.room?.state==='ready'||a.roomState?.state==='ready')?button('keep-sample','Guardar uma cópia privada','folder'):''}
  ${!a.room?button('text-map','Transformar texto em ideias','edit')+button('local-run','Criar uma sequência','index')+button('new-project','Começar com um modelo','grid'):''}
  ${!a.room?(location.protocol==='file:'?'':'<a href="/app?novo=1" target="_blank" rel="noopener">Novo mapa</a>')+button('project','Abrir e gerenciar arquivos','folder')+button('project-tab','Informações do mapa','edit','data-tab="meta"')+button('project-tab','Informações e cores','settings','data-tab="data"'):button('participants','Participantes e histórico','index')+button('project','Cópia compartilhada','folder')}
  ${button('publish','Baixar uma cópia','download')}${button('presentation','Apresentar','expand')}<hr>${button('audit','Ver o que precisa de atenção','check')}${button('help','Ajuda e atalhos','help')}${location.protocol==='file:'?'':'<a href="/#exemplos" target="_blank" rel="noopener">Mapas de exemplo ↗</a>'}`)
  if(currentMenu&&innerWidth<=545)currentMenu.insertAdjacentHTML('beforeend',button('projection',a.ui.projection==='2d'?'Ver em 3D':'Voltar ao plano','cube','data-mode="'+(a.ui.projection==='2d'?'3d':'2d')+'"')+button('view-settings','Ajustar organização','settings'))
  if(!a.room&&currentMenu){
   if(innerWidth<=760)currentMenu.insertAdjacentHTML('beforeend',button('undo','Desfazer','undo')+button('redo','Refazer','redo'))
   if(drafts)currentMenu.insertAdjacentHTML('beforeend','<hr><small>Outros mapas neste navegador</small>'+drafts)
  }
  const field=$('#quick-title')
  if(field){
   field.onchange=()=>{if(field.value.trim()&&field.value.trim()!==a.p.meta.title)a.mutate('Renomear mapa',p=>{p.meta.title=field.value.trim()})}
   field.onkeydown=e=>{if(e.key==='Enter'){field.blur();dismiss()}}
  }
 }
 a.action=async(key,b,e)=>{
  if(key==='questions')return a.openQuestions()
  if(key==='toggle-tools'){toolsOpen=!toolsOpen;if(!toolsOpen&&a.ui.tool!=='move')a.setTool('move');a.renderTools();a.renderMapbar();return}
  if(key==='keep-sample')return a.keepSample()
  if(key==='text-map')return fromText(a,$('#first-title')?.value||'')
  if(key==='simple-menu')return showMenu(b)
  if(key==='simple-views')return showViews(b)
  if(key==='agent-invite')return a.openAgentInvite()
  if(key==='local-run')return a.tryAgent('lista')
  if(key==='preview-view')return a.planView(b.dataset.grammar)
  if(key==='easy-index')return a.openProject('views')
  return old.action(key,b,e)
 }
}
