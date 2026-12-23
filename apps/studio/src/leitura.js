import {esc, clone, fold} from './util.js'
import {getEntity, relationName, activeView} from './core.js'
import {icon} from './icons.js'
import {exportSVG} from './svg.js'

const $=s=>document.querySelector(s)
const questions={
 groups:'Quais ideias estão juntas?',
 degree:'O que tem mais ligações?',
 cycle:'O que volta ao início?',
 gaps:'O que está sem ligação?',
 axes:'Como comparar por dois critérios?',
 mosaic:'Como organizar à mão?',
 time:'O que aconteceu primeiro?'
}
const describe=(n,one,many)=>n+' '+(n===1?one:many)
const dateField=p=>p.fieldDefs.find(f=>f.type==='date'&&p.notes.some(n=>Number.isFinite(Date.parse(n.fields[f.key]))))
const dateValue=(n,f)=>{const v=Date.parse(n.fields[f.key]);return Number.isFinite(v)?v:Infinity}

export function chronology(p,v){
 const f=dateField(p)
 if(!f)return
 v.grammar='mosaic'
 const width=Math.max(1,Math.ceil(Math.sqrt(p.notes.length)))
 p.notes.slice().sort((a,b)=>dateValue(a,f)-dateValue(b,f)).forEach((n,i)=>{
  const row=Math.floor(i/width)
  Object.assign(v.positions[n.id],{q:2*(i%width)-row,r:row*2})
 })
}
export function installReading(a,inspect,arrange){
 let tour=[],step=0,rail=null,filterIds=null,root=null,cameraStart=null,kind=null,overlay=null,focusRow=null
 const history=[],oldSelect=a.select.bind(a),oldMap=a.renderMap.bind(a),oldSearch=a.openSearch.bind(a)
 let searchState=null,source=null
 const state=()=>({map:a.p.meta.id,view:a.v.id,camera:{...a.camera},projection:a.ui.projection,focusGroup:a.ui.focusGroup,selection:a.ui.selection&&{...a.ui.selection},selected:[...a.ui.selected],inspectorOpen:a.ui.inspectorOpen,tab:a.ui.tab})
 function remember(s=state()){
  if(!s)return
  history.push(s)
  if(history.length>12)history.shift()
 }
 function nav(){
  if(history.length&&(history.at(-1).map!==a.p.meta.id||history.at(-1).view!==a.v.id)){history.length=0;source=null}
  let el=$('#read-return')
  if(!history.length||a.ui.presentation){el?.remove();tour=[];return}
  if(!el){
   el=document.createElement('div');el.id='read-return'
   el.innerHTML='<button type="button" id="read-back">← Voltar ao mapa</button>'
   $('#surface').appendChild(el)
   for(const ev of ['pointerdown','pointerup','click','dblclick'])el.addEventListener(ev,e=>e.stopPropagation())
   $('#read-back').onclick=a.returnToMap

  }
  let next=$('#read-next')
  if(!tour.length||tour[step]?.id!==a.ui.selection?.id){next?.remove();return}
  if(!next){
    next=document.createElement('button');next.type='button';next.id='read-next'
    next.onclick=()=>{
      step=(step+1)%tour.length
      const target=tour[step]
      if(!getEntity(a.p,target.type,target.id)){tour=[];nav();a.toast('O mapa mudou. Explore os caminhos de novo.');return}
      oldSelect(target.type,target.id,{focus:true});focusRow?.(step)
    }
    el.append(next)
  }
  next.textContent=(step+1)+'/'+tour.length+' →'
  next.title='Seguir a próxima ligação'
  next.setAttribute('aria-label','Próxima ligação do ciclo. Etapa '+(step+1)+' de '+tour.length)
 }
 function tint(){
  const world=$('#world')
  if(!world)return
  for(const el of world.querySelectorAll('.read-dim,.read-lit'))el.classList.remove('read-lit','read-dim')
  if(!filterIds||!root?.isConnected||a.ui.presentation)return
  for(const el of world.querySelectorAll('[data-entity],.cluster-membrane-group')){
   const id=el.dataset.cluster||el.dataset.id
   el.classList.toggle('read-dim',!filterIds.has(id))
   el.classList.toggle('read-lit',filterIds.has(id))
  }
 }
 a.renderMap=(...args)=>{oldMap(...args);nav();tint()}
 a.openSearch=(...args)=>{searchState=state();return oldSearch(...args)}
 a.select=(type,id,opts={})=>{
  if(opts.focus&&getEntity(a.p,type,id)){
   remember(searchState&&searchState.view===a.v.id&&searchState.map===a.p.meta.id?searchState:state())
   searchState=null
  }
  return oldSelect(type,id,opts)
 }
 a.returnToMap=()=>{
  const s=history.pop();if(!s)return
  a.stashInspectorDraft()
  if(a.ui.projection!==s.projection){history.length=0;a.fit();return}
  if(s.selection&&!getEntity(a.p,s.selection.type,s.selection.id))s.selection=null
  Object.assign(a.ui,{selection:s.selection,selected:s.selected.filter(id=>getEntity(a.p,'hex',id)),focusGroup:s.focusGroup,inspectorOpen:!!s.selection&&s.inspectorOpen,tab:s.tab,editing:false})
  a.camera=s.camera
  a.drawAll()
  a.room?.updatePresence(a.ui.selected,a.v.id,a.ui.projection)
  if(!history.length)source=null
  tour=[];focusRow?.(-1);nav()
 }
 const clearPreview=()=>{overlay?.remove();overlay=null;$('#surface')?.classList.remove('read-testing')}
 function restore(){
  if(!root)return
  clearPreview();filterIds=null;tour=[];focusRow=null;root=null;rail=null;kind=null
  const s=cameraStart;cameraStart=null
  if(s&&s.map===a.p.meta.id&&s.view===a.v.id&&s.projection===a.ui.projection){
   history.splice(s.depth)
   if(!a.editingDirty){
    const selection=s.selection&&getEntity(a.p,s.selection.type,s.selection.id)?s.selection:null
    Object.assign(a.ui,{selection,selected:s.selected.filter(id=>getEntity(a.p,'hex',id)),focusGroup:s.focusGroup,inspectorOpen:!!selection&&s.inspectorOpen,tab:s.tab,editing:false})
   }
   a.camera={...s.camera}
   a.drawAll()
  }else {tint();nav()}
 }
 function open(){
  if(root?.isConnected)return
  cameraStart={...state(),depth:history.length}
  rail=a.openRail('Explorar')
  root=document.createElement('div')
  root.className='read-explore'
  rail.replaceChildren(root)
  a.onRailClose=restore
 }
 function viewPreview(sample){
  clearPreview()
  const area=$('#surface')
  area.classList.add('read-testing')
  const node=overlay=document.createElement('div')
  node.className='read-layout'
  node.innerHTML=`<div class="read-stage"><img draggable="false" alt="Nova disposição em teste" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportSVG(sample))}"></div><div class="read-preview-actions"><button aria-label="Afastar">−</button><button aria-label="Enquadrar">Ajustar</button><button aria-label="Aproximar">+</button></div>`
  area.append(node)
  let zoom=1,x=0,y=0,drag=null
  const img=node.querySelector('img')
  const draw=()=>img.style.transform=`translate(${x}px,${y}px) scale(${zoom})`
  function scale(k){zoom=Math.max(.5,Math.min(10,zoom*k));draw()}
  node.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{if(i===1){zoom=1;x=y=0;draw()}else scale(i===2?1.3:1/1.3)})
  for(const name of ['pointerdown','pointerup','pointermove','dblclick','click','wheel'])node.addEventListener(name,e=>{
   e.stopPropagation()
   if(e.target.closest('button'))return
   if(name==='wheel'){e.preventDefault();scale(e.deltaY<0?1.12:1/1.12)}
   if(name==='pointerdown'){drag=[e.clientX-x,e.clientY-y];node.setPointerCapture(e.pointerId)}
   if(name==='pointerup')drag=null
   if(name==='pointermove'&&drag){x=e.clientX-drag[0];y=e.clientY-drag[1];draw()}
  },{passive:false})
 }
 a.planView=layout=>{
  a.stashInspectorDraft()
  const before=a.p
  const title={time:'Em ordem de data',degree:'Ideias mais ligadas',axes:'Comparação',territories:'Por grupos',mosaic:'Organização livre'}[layout]
  const sample=clone(before)
  try{arrange(sample,layout,title)}catch(e){return a.fail(e)}
  open()
  viewPreview(sample)
  root.scrollTop=0
  root.innerHTML=`<button class="read-another" id="read-cancel">← Voltar sem mudar</button><h3>${esc(title)}</h3><p>Confira a disposição no mapa. A posição original fica guardada. As mudanças no texto e nas ligações aparecem em todas as organizações.</p>
  <label>Nome da nova organização<input id="hx-title" maxlength="120" value="${esc(title)}"></label>
  <button type="button" class="primary" id="hx-keep">Guardar nova organização</button>
  ${layout==='degree'||layout==='time'?'':'<button id="read-here">Aplicar à organização atual</button>'}`
  $('#read-cancel').onclick=()=>{clearPreview();if(kind)a.openQuestions(kind);else a.closeRail()}
  const outdated=()=>{if(a.p===before)return false;a.toast('O mapa mudou. Confira a disposição de novo.');a.planView(layout);return true}
  if($('#read-here'))$('#read-here').onclick=()=>{if(outdated())return;a.closeRail();a.action('grammar',{dataset:{grammar:layout}})}
  $('#hx-keep').onclick=()=>{
   if(outdated())return
   const name=$('#hx-title').value.trim()||title
   a.closeRail()
   const id=a.mutate('Criar organização · '+name,p=>arrange(p,layout,name).id)
   if(!id)return
   const done=()=>{if(a.p.views.some(v=>v.id===id))a.switchView(id);a.fit()}
   if(a.room)a.lastRoomMutation?.then(ok=>{if(ok)done()});else done()
  }
 }
 a.openQuestions=(initial='')=>{
  a.stashInspectorDraft()
  const p=a.p,active=a.v.id
  if(!p.notes.length){a.toast('Escreva a primeira ideia para começar a explorar.');return}
  const {rank,cycles}=inspect(p),dates=dateField(p)
  let cycleIndex=0
  const linked=new Set(rank.filter(x=>x.item.type==='hex').map(x=>x.item.id))
  const gaps=p.notes.filter(n=>!linked.has(n.id))
  const groups=new Map(p.clusters.map(c=>[c.id,c]))
  const count=new Map()
  for(const n of p.notes){const k=p.memberships[n.id];count.set(k,(count.get(k)||0)+1)}
  const noteRow=n=>({type:'hex',id:n.id,title:n.title,info:groups.get(p.memberships[n.id])?.title||'Sem grupo'})
  const options=Object.entries(questions).filter(([k])=>k!=='time'||dates)
  kind=options.some(([k])=>k===initial)?initial:''
  const editing=!a.ui.presentation&&(!a.room||a.room.role!=='reader'&&a.roomState?.state==='ready')

  open()
  const obsolete=()=>{if(a.p===p&&a.v.id===active)return false;a.toast('O mapa mudou. Confira os resultados atualizados.');a.openQuestions(kind);return true}
  function show(){
   clearPreview();tour=[];filterIds=null;focusRow=null;nav();tint();root.scrollTop=0
   const cycle=cycles[cycleIndex]
   if(!kind){
    const icons={groups:'layers',degree:'connect',cycle:'undo',gaps:'hex',axes:'settings',mosaic:'move',time:'index'}
    root.innerHTML=`<h3>O que você quer descobrir?</h3><div class="read-options">${options.map(([key,title])=>`<button data-question="${key}">${icon(icons[key],18)}<span>${title}</span>${icon('chevron',14)}</button>`).join('')}</div>`
    for(const el of root.querySelectorAll('[data-question]'))el.onclick=()=>{if(!obsolete()){kind=el.dataset.question;show()}}
    return
   }
   root.innerHTML=`<button class="read-another" id="read-all">← Outras perguntas</button><h3>${esc(questions[kind])}</h3><div class="read-answer"></div>`
   $('#read-all').onclick=()=>{if(history.length>cameraStart.depth)a.returnToMap();kind='';show()}
   const host=$('.read-answer')
   let rows=[],text='',highlight,layout=kind,button='Organizar desta forma'
   if(kind==='groups'){
    rows=p.clusters.filter(g=>count.get(g.id)).map(g=>({type:'cluster',id:g.id,title:g.title,info:describe(count.get(g.id),'ideia','ideias')}))
    const ungrouped=p.notes.filter(n=>!groups.has(p.memberships[n.id]))
    text=rows.length?describe(rows.length,'grupo','grupos')+' no mapa. Escolha um para aproximar.':'Ainda não há grupos. Selecione ideias no mapa para reuni-las.'
    if(ungrouped.length&&rows.length)text+=' '+ungrouped.length+' sem grupo.'
    rows.push(...ungrouped.map(noteRow))
    layout=groups.size?'territories':null
    button='Ver por grupos'
   }else if(kind==='degree'){
    rows=rank.map(({item,count})=>({...item,title:relationName(p,item),info:describe(count,'ligação','ligações')+(item.type==='cluster'?' · grupo':'')}))
    text=rows.length?'Contamos as ligações que chegam e saem. Um grupo pode ter ligações próprias, independentes das ideias dentro dele.':'Nenhuma ligação registrada. Ligue duas ideias para iniciar a comparação.'
    if(!linked.size)layout=null
    button='Ordenar ideias por ligações'
   }else if(kind==='cycle'){
    rows=(cycle||[]).map((r,i)=>({type:'relation',id:r.id,title:(i+1)+'. '+relationName(p,r.from)+' → '+relationName(p,r.to),info:r.label||'Ver ligação'}))
    text=cycle?'Siga as etapas até voltar ao início. As setas, por si só, não provam uma causa.':'Não encontrei um caminho que volte ao início seguindo as setas.'
    layout=null
    highlight=!!cycle
   }else if(kind==='gaps'){
    rows=gaps.map(noteRow)
    text=rows.length?describe(rows.length,'ideia sem ligação direta','ideias sem ligação direta')+'. Uma ideia pode pertencer a um grupo e ainda estar sem setas.':'Cada ideia tem pelo menos uma ligação direta.'
    highlight=gaps.length>0;layout=null
   }else if(kind==='time'){
    rows=p.notes.filter(n=>Number.isFinite(dateValue(n,dates))).sort((x,y)=>dateValue(x,dates)-dateValue(y,dates)).map(n=>({...noteRow(n),info:n.fields[dates.key]}))
    text='Em ordem de '+(dates.label||dates.key)+'. Ideias sem data ficam no fim da nova disposição.'
    button='Ordenar por data'
   }else if(kind==='axes'){
    const axes=a.v.axes
    text='Compare “'+axes.x.label+'” e “'+axes.y.label+'”. Ajuste os critérios nas opções da vista. Posições manuais não são medidas.'
    button='Comparar em dois eixos'
   }else{
    text='Mova as ideias livremente em outra disposição. As posições originais ficam guardadas.'
    button='Organizar à mão'
   }

   host.innerHTML=`<p>${esc(text)}</p>${rows.length>6?'<input id="read-filter" type="search" placeholder="Filtrar resultados…" aria-label="Filtrar resultados">':''}<span class="read-count" role="status"></span><button id="read-organize"></button><div class="read-links"></div>`
   if(kind==='cycle'&&cycles.length>1){
    host.insertAdjacentHTML('afterbegin',`<label class="read-alternatives">Caminhos encontrados<select id="read-path">${cycles.map((path,i)=>`<option value="${i}">Ciclo ${i+1} · ${path.length} ligações</option>`).join('')}</select></label>`)
    $('#read-path').value=String(cycleIndex)
    $('#read-path').onchange=e=>{cycleIndex=+e.target.value;if(history.length>cameraStart.depth)a.returnToMap();show()}
   }
   const action=$('#read-organize')
   action.hidden=!editing||!layout
   action.textContent=button
   action.onclick=()=>{if(!obsolete()&&layout)a.planView(layout)}
   const addItem=(set,item)=>{
    set.add(item.id)
    if(item.type==='hex')set.add(p.memberships[item.id])
    if(item.type==='cluster')for(const n of p.notes)if(p.memberships[n.id]===item.id)set.add(n.id)
    if(item.type==='relation'){const rel=getEntity(p,'relation',item.id);if(rel){addItem(set,rel.from);addItem(set,rel.to)}}
   }
   function highlightRows(matches){
    const set=new Set()
    for(const row of matches)addItem(set,row)
    for(const r of p.relations)if(set.has(r.from.id)&&set.has(r.to.id)&&kind!=='cycle'&&kind!=='gaps')set.add(r.id)
    filterIds=set;tint()
   }
   function list(){
    const filter=fold($('#read-filter')?.value||'').trim()
    const matches=rows.map((r,i)=>({...r,i})).filter(r=>fold(r.title+' '+r.info).includes(filter))
    $('.read-count').textContent=filter?describe(matches.length,'resultado','resultados'):''
    $('.read-links').innerHTML=matches.map(r=>`<button type="button" data-read-row="${r.i}"><span>${esc(r.title)}</span><small>${esc(r.info)}</small></button>`).join('')
    if(filter||highlight)highlightRows(matches)
    else{filterIds=null;tint()}
   }
   list()
   if($('#read-filter'))$('#read-filter').oninput=list
   focusRow=i=>{
    if(!root)return
    for(const node of root.querySelectorAll('[data-read-row]')){
     node.classList.toggle('read-current',Number(node.dataset.readRow)===i)
     node.setAttribute('aria-current',Number(node.dataset.readRow)===i?'step':'false')
     if(Number(node.dataset.readRow)===i)node.scrollIntoView({block:'nearest'})
    }
    if(rows[i])highlightRows([rows[i]])
    else list()
   }
   $('.read-links').onclick=e=>{
    const target=e.target.closest('[data-read-row]')
    if(!target||obsolete())return
    const r=rows[+target.dataset.readRow]
    source=kind;searchState=null;tour=kind==='cycle'?rows:[];step=+target.dataset.readRow
    if(history.length===cameraStart.depth)remember()
    oldSelect(r.type,r.id,{focus:true,inspect:false})
    focusRow?.(step)
   }
   if(kind==='axes'||kind==='mosaic'||kind==='time'){
    const sample=clone(p)
    sample.views=[activeView(sample)]
    arrange(sample,kind,'Prévia')
    viewPreview(sample)
    host.insertAdjacentHTML('afterbegin','<small class="read-demo">Prévia no mapa · original intacto</small>')
   }
  }
  show()
 }
}
