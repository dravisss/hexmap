import {esc,fold} from './util.js'
import {icon} from './icons.js'
import {createCluster,freePosition,activeView,createNote} from './core.js'
const $=s=>document.querySelector(s)
const panelIcon='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 4v16M6 8h1M6 11h1"/></svg>'
const small=()=>innerWidth<=960
const tool=(id,label,mark)=>`<button type="button" data-rail="${id}" class="r-tool" aria-label="${esc(label)}" title="${esc(label)}">${mark}</button>`
const stored=(k,fallback)=>{try{return localStorage.getItem('hx3.'+k)??fallback}catch{return fallback}}
const save=(k,v)=>{try{localStorage.setItem('hx3.'+k,v)}catch{}}
export function installRail(a){
 const ui=a.ui
 let query='',last='',map='',width=Math.max(270,Math.min(440,+stored('width','312'))),mode=null,restore=null,drag=null,preview=false
 const canWrite=()=>!ui.presentation&&(!a.room||a.room.role!=='reader'&&a.roomState?.state==='ready')
 const root=()=>$('#sidebar')
 const setWidth=()=>document.documentElement.style.setProperty('--rail-width',Math.min(width,Math.max(265,innerWidth*.36))+'px')
 setWidth()
 // The assistant changes the available width. Keep an exact way back when
 // the person closes it, including when they were looking at a single idea.
 let assistantView
 const observe=new MutationObserver(()=>{
  if(!$('#surface'))return
  if(document.body.classList.contains('pa-active-session')){
   if(!assistantView){
    assistantView={project:a.p.meta.id,view:a.v.id,camera:{...a.camera}}
    if(innerWidth>760){
     const id=ui.selection?.id
     if(id&&ui.selection.type==='hex')a.focusEntity('hex',id)
     else a.fit()
    }
   }
  }else if(assistantView){
   if(a.p.meta.id===assistantView.project&&a.v.id===assistantView.view){
    a.camera=assistantView.camera;a.renderMap()
   }
   assistantView=null
  }
 })
 observe.observe(document.body,{attributes:true,attributeFilter:['class']})
 const act=a.action.bind(a),key=a.key.bind(a)
 a.key=e=>{
  if(e.key==='Escape'&&mode&&!ui.modal&&!ui.inspectorOpen){e.preventDefault();a.closeRail();return}
  if(e.key==='Escape'&&preview){e.preventDefault();retract();return}
  if(e.target.closest?.('#sidebar')){
   if(e.key==='Escape'){e.preventDefault();if(mode)a.closeRail();else if(query){query='';$('#r-search').value='';drawRows()}else{retract();$('#surface').focus()}return}
   if(e.key==='Tab'||e.metaKey||e.ctrlKey)return key(e)
   return
  }
  return key(e)
 }
 function geometry(){
  const s=root(),w=$('#workspace'),mobile=small(),open=mobile?ui.sidebarOpen:!ui.sidebarCollapsed||preview
  w.classList.toggle('sidebar-collapsed',!mobile&&ui.sidebarCollapsed)
  w.classList.toggle('r-preview',preview&&!mobile)
  w.classList.toggle('r-investigate',!!mode&&mobile&&open)
  s.classList.toggle('mobile-open',mobile&&open)
  s.setAttribute('aria-hidden',String(!open));s.inert=!open
  s.setAttribute('aria-label',mode?'Explorar o mapa':'Índice do mapa')
  $('#r-toggle')?.setAttribute('aria-expanded',String(open))
 }
 function adjust(fn){
  const s=$('#surface'),before=s.getBoundingClientRect()
  fn()
  const after=s.getBoundingClientRect()
  a.camera.x+=(after.width-before.width)/2;a.camera.y+=(after.height-before.height)/2
  if(a.scene)a.renderMap()
 }
 function retract(){
  if(mode)return a.closeRail()
  adjust(()=>{if(small())ui.sidebarOpen=false;else if(!preview){ui.sidebarCollapsed=true;save('collapse','1')}preview=false;geometry()})
  a.renderMapbar()
 }
 function reveal(temp=false){
  adjust(()=>{if(small())ui.sidebarOpen=true
   else if(temp&&ui.sidebarCollapsed)preview=true
   else {ui.sidebarCollapsed=false;preview=false;save('collapse','0')}
   geometry()})
  a.renderSidebar();a.renderMapbar();drawRows(true)
 }
 a.railTrigger=()=>small()||ui.sidebarCollapsed?`<button type="button" id="r-toggle" data-action="toggle-sidebar" aria-label="Abrir índice" title="Abrir índice · Shift para espiar" aria-expanded="${!!(ui.sidebarOpen||preview)}">${panelIcon}<span>Índice</span></button>`:''
 a.openRail=title=>{
  if(!mode){
   restore={open:ui.sidebarOpen,collapsed:ui.sidebarCollapsed,preview,scroll:$('#r-list')?.scrollTop||0}
   mode=document.createElement('div');mode.className='r-investigation'
   adjust(()=>{preview=false;ui.sidebarOpen=true;ui.sidebarCollapsed=false;geometry();root().innerHTML=`<div class="r-head"><button data-rail="back" class="r-back" aria-label="Voltar ao índice">${icon('chevron',17)} Índice</button><strong>${esc(title)}</strong>${tool('close','Fechar exploração',icon('close',17))}</div>`;root().append(mode)})
   a.renderMapbar()
  }
  return mode
 }
 a.closeRail=(index=false)=>{
  if(!mode)return
  const old=restore;mode=null
  const cb=a.onRailClose;a.onRailClose=null
  adjust(()=>{ui.sidebarCollapsed=index?false:old.collapsed;ui.sidebarOpen=index||old.open;preview=!index&&old.preview;geometry();root().replaceChildren();a.renderSidebar()})
  a.renderMapbar();if($('#r-list'))$('#r-list').scrollTop=old.scroll
  cb?.()
 }
 const noteRow=(n,kind='hex')=>{
  const active=ui.selection?.type===kind&&ui.selection.id===n.id||kind==='hex'&&ui.selected.includes(n.id)
  return `<button class="r-note" data-rail="note" data-kind="${kind}" data-id="${esc(n.id)}" draggable="${kind==='hex'&&canWrite()}" aria-current="${active}" title="${esc(n.title)}"><span>${esc(n.title)}</span>${active?icon('check',14):''}</button>`
 }
 function drawRows(sync=false){
  const host=$('#r-list');if(!host||mode)return
  const y=host.scrollTop,p=a.p,selected=ui.selection,q=fold(query.trim()),open=ui.indexExpanded
  const match=n=>!q||fold([n.title,n.body,n.summary,...n.tags||[]].join(' ')).includes(q)
  const groups=new Map(p.clusters.map(c=>[c.id,[]])),free=[]
  for(const n of p.notes)(groups.get(p.memberships[n.id])||free).push(n)
  const parent=selected?.type==='hex'?p.memberships[selected.id]:selected?.type==='cluster'?selected.id:null
  if(sync&&parent)open.add(parent)
  let count=0
  const rows=p.clusters.map(c=>{
   const all=groups.get(c.id),items=match(c)?all:all.filter(match)
   if(q&&!items.length&&!match(c))return ''
   count++
   const expanded=!!q||open.has(c.id)
   return `<section class="r-group" data-group="${esc(c.id)}" style="--tint:${esc(c.color)}">
    <div class="r-row" data-inside="${parent===c.id}">
     <button class="r-group-name" data-rail="group" data-id="${esc(c.id)}" aria-expanded="${expanded}" aria-current="${selected?.type==='cluster'&&parent===c.id}">${icon('chevron',15)}<i></i><span>${esc(c.title)}</span><small>${items.length}</small></button>
     ${canWrite()?tool('append','Adicionar ideia a '+c.title,icon('plus',16)):''}
    </div>
    ${expanded?`<div class="r-children">${items.map(n=>noteRow(n)).join('')||'<small>Grupo vazio</small>'}</div>`:''}</section>`
  }).join('')
  const loose=free.filter(match),texts=p.annotations.filter(match)
  const caption=(label,n)=>`<div class="r-caption">${label}<span>${n}</span></div>`
  host.innerHTML=(rows?caption('Grupos',count)+rows:'')+(loose.length?`<section class="r-free" data-group="">${caption(p.clusters.length?'Sem grupo':'Ideias',loose.length)}${loose.map(n=>noteRow(n)).join('')}</section>`:'')+(texts.length?caption('Textos',texts.length)+texts.map(n=>noteRow(n,'annotation')).join(''):'')||`<p class="r-help">${q?'Nada encontrado. Tente outra palavra.':'Escreva no mapa para ver suas ideias aqui.'}</p>`
  host.scrollTop=y
  $('#r-clear').hidden=!query
  if(sync&&!q){
   const el=host.querySelector('[aria-current=true]')
   if(el){const box=el.getBoundingClientRect(),r=host.getBoundingClientRect();if(box.top<r.top||box.bottom>r.bottom)host.scrollTop+=box.top-r.top-r.height*.33}
  }
 }
 function editor(target,group){
  if(!canWrite())return
  $('#r-form')?.remove()
  const ids=ui.selection?.type==='hex'?[...ui.selected]:[]
  const form=document.createElement('form');form.id='r-form'
  const create=!group
  form.innerHTML=`<strong>${create?'Criar grupo':'Nova ideia'}</strong><input name="title" maxlength="150" required aria-label="Nome" placeholder="${create?'Nome do grupo':'Escreva uma ideia'}">${create&&!ids.length?'<input name="idea" maxlength="180" required placeholder="Primeira ideia" aria-label="Primeira ideia do grupo">':create?`<small>${ids.length} ideia(s) selecionada(s) vão para este grupo.</small>`:''}<div><button type="button">Cancelar</button><button class="primary">${create?'Criar':'Adicionar'}</button></div>`
  if(create)$('#r-list').after(form);else target.closest('.r-row').after(form)
  form.querySelector('[type=button]').onclick=()=>form.remove()
  form.querySelector('input').focus()
  form.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')form.remove()}
  form.onsubmit=async e=>{
   e.preventDefault()
   const name=form.elements.namedItem('title').value.trim(),text=form.elements.namedItem('idea')?.value.trim()
   if(!name||create&&!ids.length&&!text)return
   const res=a.mutate(create?'Criar grupo':'Adicionar ideia',p=>{
    if(create){
     const max=Math.max(0,...Object.values(activeView(p).positions).map(x=>x.q+x.r/2))
     const set=ids.length?ids:[createNote(p,{title:text,q:Math.ceil(max)+3,r:0}).id]
     for(const id of set)delete p.memberships[id]
     const fresh=createCluster(p,set,name)
     for(const id of set)p.memberships[id]=fresh.id
     return fresh.id
    }
    const v=activeView(p),anchor=p.notes.find(n=>p.memberships[n.id]===group)
    const pos=anchor?v.positions[anchor.id]:{q:0,r:0}
    const n=createNote(p,{title:name,q:pos.q,r:pos.r})
    p.memberships[n.id]=group
    return n.id
   })
   if(!res||a.room&&!await a.lastRoomMutation)return
   form.remove();ui.indexExpanded.add(group||res);choose(create?'cluster':'hex',res,true)
  }
 }
 function choose(type,id,focus,shift=false,inspect=false){
  if(small()||preview)retract()
  if(ui.tool==='connect')return a.connectClick({type,id})
  a.select(type,id,{focus,shift,inspect})
 }
 async function move(ids,group){
  if(!ids.length||!canWrite()||ids.every(id=>(a.p.memberships[id]||'')===group))return
  const ok=a.mutate('Mover ideias entre grupos',p=>{
   const v=activeView(p)
   const dest=p.notes.find(n=>p.memberships[n.id]===group&&!ids.includes(n.id))
   for(const id of ids){
    if(!p.notes.some(n=>n.id===id))continue
    if(!group){delete p.memberships[id];continue}
    p.memberships[id]=group
    if(dest&&v.grammar!=='axes'){
     const {q,r}=v.positions[dest.id]
     Object.assign(v.positions[id],freePosition(p,v,{q,r},[id]))
    }
   }
   return true
  })
  if(!ok||a.room&&!await a.lastRoomMutation)return
  if(group)ui.indexExpanded.add(group)
  choose('hex',ids[0],true)
 }

 function wire(s){
  s.addEventListener('click',e=>{
   const b=e.target.closest('[data-rail]')
   if(!b)return
   const id=b.dataset.id
   switch(b.dataset.rail){
    case 'close':return retract()
    case 'back':return a.closeRail(true)
    case 'pin':return reveal()
    case 'new':return editor(b)
    case 'append':return editor(b,b.closest('[data-group]').dataset.group)
    case 'clear':query='';$('#r-search').value='';drawRows(true);$('#r-search').focus();return
    case 'note':return choose(b.dataset.kind,id,!e.shiftKey,e.shiftKey,!e.shiftKey)
    case 'group':{
     if(!query&&e.clientX>0&&e.clientX<b.getBoundingClientRect().left+30){
      if(ui.indexExpanded.has(id))ui.indexExpanded.delete(id);else ui.indexExpanded.add(id)
      drawRows()
     }
     else{ui.indexExpanded.add(id);choose('cluster',id,true,false,true)}
     break
    }
   }
  })
  s.onkeydown=e=>{
   if(mode||e.target.closest('form'))return
   const entries=[...s.querySelectorAll('.r-group-name,.r-note')],i=entries.indexOf(e.target)
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();entries[Math.max(0,Math.min(entries.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()
   }else if(e.key==='Enter'&&e.target.id==='r-search'){e.preventDefault();(s.querySelector('.r-note')||entries[0])?.click()}
   else if(i>=0&&['ArrowRight','ArrowLeft'].includes(e.key)){
    const g=e.target.closest('.r-group')?.querySelector('.r-group-name')
    if(g){
     e.preventDefault()
     const id=g.dataset.id
     if(e.key==='ArrowLeft'&&e.target!==g){g.focus();return}
     if(e.key==='ArrowRight')ui.indexExpanded.add(id);else ui.indexExpanded.delete(id)
     drawRows();s.querySelector('.r-group-name[data-id="'+CSS.escape(id)+'"]')?.focus()
    }
   }
  }
  s.ondragstart=e=>{
   const b=e.target.closest('.r-note[draggable=true]');if(!b||!canWrite())return
   drag=ui.selected.includes(b.dataset.id)?[...ui.selected]:[b.dataset.id]
   e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',b.innerText)
   s.classList.add('r-dragging')
  }
  const clear=()=>{s.querySelectorAll('.r-drop').forEach(n=>n.classList.remove('r-drop'))}
  s.ondragover=e=>{
   if(!drag)return
   const target=e.target.closest('[data-group]')
   clear();if(!target)return
   e.preventDefault();e.dataTransfer.dropEffect='move';target.classList.add('r-drop')
  }
  s.ondragend=()=>{drag=null;clear();s.classList.remove('r-dragging')}
  s.ondrop=e=>{
   if(!drag)return
   e.preventDefault();e.stopPropagation()
   const target=e.target.closest('[data-group]')
   const ids=drag;s.ondragend()
   if(target)move(ids,target.dataset.group)
  }
 }
 a.renderSidebar=()=>{
  const s=root();if(!s)return
  if(!s.dataset.wired){s.dataset.wired='yes';wire(s)}
  const p=a.p,cur=ui.selection
  if(map!==p.meta.id){
   map=p.meta.id;query='';last='';ui.indexExpanded.clear()
   if(!mode){
    ui.sidebarCollapsed=stored('collapse',p.clusters.length||p.notes.length>=8?'0':'1')==='1'
    if(new URLSearchParams(location.search).get('indice')==='1'){ui.sidebarOpen=true;ui.sidebarCollapsed=false}
    s.replaceChildren()
   }
  }
  geometry()
  if(mode)return
  const signature=[cur?.type,cur?.id,cur&&p.memberships[cur.id]].join(':')
  const sync=last!==signature
  last=signature
  if(!$('#r-list')||s.dataset.edit!==String(canWrite())){
   s.dataset.edit=String(canWrite())
   s.innerHTML=`<div class="r-head"><section class="book-heading"><h1></h1><p></p></section><div>${tool('pin','Manter aberto',icon('plus',16))}${tool('close','Recolher índice',panelIcon)}</div></div>
   <div class="r-find">${icon('search',16)}<input type="text" autocomplete="off" id="r-search" aria-label="Filtrar ideias e grupos" placeholder="Filtrar ideias e grupos" value="${esc(query)}"><button data-rail="clear" id="r-clear" aria-label="Limpar filtro">${icon('close',15)}</button></div>
   <div id="r-list" aria-label="Ideias e grupos"></div>
   ${canWrite()?`<div class="r-bottom"><button data-rail="new">${icon('plus',17)}Criar grupo</button><div data-group="" class="r-release">Retirar do grupo</div></div>`:''}
   <div class="r-grip" tabindex="0" role="separator" aria-label="Largura do índice" aria-orientation="vertical" aria-valuemin="270" aria-valuemax="440" aria-valuenow="${width}"></div>`
   $('#r-search').oninput=e=>{query=e.target.value;$('#r-list').scrollTop=0;drawRows()}
   const grip=$('.r-grip')
   const size=v=>{width=Math.min(440,Math.max(270,v));adjust(setWidth);grip.setAttribute('aria-valuenow',width);save('width',width)}
   grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);e.preventDefault()}
   grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))size(Math.round(e.clientX))}
   grip.ondblclick=()=>size(312)
   grip.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();size(width+(e.key==='ArrowLeft'?-12:12))}}
  }
  const title=s.querySelector('.book-heading h1'),desc=s.querySelector('.book-heading p')
  title.textContent=p.meta.title;desc.textContent=p.meta.description||'';desc.hidden=!p.meta.description
  if(sync&&cur&&query&&document.activeElement!==$('#r-search')&&!s.contains(document.activeElement)){
   query='';$('#r-search').value=''
  }
  drawRows(sync)
 }
 a.action=async(k,b,e)=>{
  if(k==='agent-invite'&&mode)a.closeRail()
  if(k==='toggle-sidebar')return ui.sidebarOpen&&small()?retract():reveal(e?.shiftKey)
  if(k==='collapse-sidebar'||k==='sidebar-close')return retract()
  return act(k,b,e)
 }
 document.addEventListener('pointerdown',e=>{
  if(!root()||mode||e.target.closest('#sidebar,#r-toggle,.hm-write'))return
  if(preview||small()&&ui.sidebarOpen)retract()
 },true)
 addEventListener('resize',()=>{setWidth();if(root()){geometry();a.renderMapbar()}})
}
