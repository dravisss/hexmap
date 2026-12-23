import {proposalAuthors,acceptanceLabel} from './proposal-credit.js'
import {jsonRequest} from './collab/room-adapter.js'
import {assertProject,deleteEntity,relationName} from './core.js'
import {clone,esc,stableStringify,fileDownload} from './util.js'
import {reconcile,conflictFields,proposalSurface} from './assistant-review.js'
import {icon} from './icons.js'

const same=(a,b)=>stableStringify(a)===stableStringify(b)
const btn=(key,text,cls='')=>`<button type="button" class="${cls}" data-pa="${key}">${text}</button>`
const linkName=(p,r)=>relationName(p,r.from)+' → '+relationName(p,r.to)+(r.label?' · '+r.label:'')
function diff(base,next){
 const list=[]
 for(const [k,label] of Object.entries({notes:'Ideia',relations:'Ligação',clusters:'Grupo',annotations:'Texto',views:'Organização'})){
  const old=new Map(base[k].map(x=>[x.id,x])),fresh=new Map(next[k].map(x=>[x.id,x]))
  for(const id of new Set([...old.keys(),...fresh.keys()])){
   const a=old.get(id),b=fresh.get(id)
   if(same(a,b))continue
   const title=(p,x)=>!x?'':k==='relations'?linkName(p,x):x.title
   const before=title(base,a),after=title(next,b)
   const sign=!a?'+':!b?'−':'↻'
   list.push({k,a,b,sign,label,name:after||before,was:before&&after&&before!==after?before:''})
  }
 }
 for(const [k,label] of Object.entries({meta:'Informações do mapa',memberships:'Grupos das ideias',fieldDefs:'Campos',visualRules:'Cores',activeView:'Organização aberta',assets:'Arquivos',detachedPaths:'Arquivos desvinculados'}))
  if(!same(base[k],next[k]))list.push({k,sign:'↻',label,name:'Alteração no mapa'})
 return list
}
export function installProposal(app,{api,copy,reason}){
 let layer,drawer,job,timer,cacheKey,lastSeen=0
 const $=s=>drawer?.querySelector(s)
 const source=()=>[app.room?.roomId,app.landingScope,app.draftID,app.p.meta.id].join('|')
 function restore(){
  const key='hexmap.proposta.'+source()
  if(cacheKey===key)return
  cacheKey=key;job=null;lastSeen=0
  try{job=JSON.parse(sessionStorage.getItem(key))}catch{}
 }
 function bookmark(){return app.draftID&&!app.landingScope&&!app.room?'hx.discussion.'+source():null}
 function save(){
  const key=bookmark()
  if(key)try{
   if(job?.roomId)localStorage.setItem(key,JSON.stringify({roomId:job.roomId,reviewed:job.reviewed||0}))
   else if(!job)localStorage.removeItem(key)
  }catch{}
  try{if(job)sessionStorage.setItem(cacheKey,JSON.stringify(job));else sessionStorage.removeItem(cacheKey)}catch{app.toast('Mantenha esta aba aberta para revisar a proposta.')}
 }
 function resetLayer(){layer?.close();layer=null}
 function close(){
  resetLayer()
  document.body.classList.remove('pa-active-session')
  clearTimeout(timer);drawer?.remove();drawer=null
  if(job?.roomId)watch()
 }
 function open(title,body,footer='',eyebrow='Compartilhar'){
  clearTimeout(timer);drawer?.remove()
  resetLayer()
  document.body.classList.add('pa-active-session')
  drawer=document.createElement('aside');drawer.className='pa-drawer hx-flow'
  drawer.setAttribute('aria-label','Revisão de propostas')
  drawer.innerHTML=`<header><div><small>${esc(eyebrow)}</small><h2>${esc(title)}</h2></div><button aria-label="Fechar" data-pa="close">${icon('close',18)}</button></header><section>${body}</section><div class="pa-error" role="alert"></div><footer>${footer}</footer>`
  drawer.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')close()}
  document.body.append(drawer)
  on('close',close)
 }
 function on(id,fn){
  const el=$('[data-pa="'+id+'"]')
  if(!el)return
  el.onclick=async()=>{
   if(el.disabled)return
   el.disabled=true
   try{await fn(el)}catch(e){if($('.pa-error'))$('.pa-error').textContent=reason(e);else app.fail(e)}
   finally{el.disabled=false}
  }
 }
 function forget(){
  clearTimeout(timer);job=null;lastSeen=0;save();close()
  const u=new URL(location.href)
  if(u.searchParams.has('proposta')||u.searchParams.has('agente')){
   u.searchParams.delete('proposta');u.searchParams.delete('agente');history.replaceState(null,'',u)
  }
 }
 async function compose(){
  restore()
  if(!job&&bookmark()){
   const key=bookmark()
   try{
    const record=JSON.parse(localStorage.getItem(key))
    if(record&&record.roomId){
     const path='/api/v1/rooms/'+encodeURIComponent(record.roomId)
     const [snapshot,info]=await Promise.all([jsonRequest(path+'/snapshots/'+record.reviewed),jsonRequest(path)])
     if(key!==bookmark()||job)return
     if(info.role!=='owner')throw Error('Acesso alterado')
     job={roomId:record.roomId,reviewed:record.reviewed,base:snapshot.project}
     save()
    }
   }catch{
    open('Cópia indisponível','<p>Não consegui reabrir a cópia com este acesso. Tente novamente ou desvincule a cópia para criar outra.</p>',btn('stop','Desvincular')+btn('again','Tentar novamente','primary'))
    on('stop',forget);on('again',compose);return
   }
  }
  if(job){if(job.local)review(job.local);else receipt();return}
 }
 app.closeProposal=()=>{if(drawer)close()}
 app.hasProposal=()=>{
  restore()
  try{return Boolean(job||bookmark()&&localStorage.getItem(bookmark()))}catch{return !!job}
 }
 app.resumeProposal=compose
 app.startProposal=async(session,key)=>{
  restore()
  if(app.hasProposal()){app.closeDialog();return compose()}
  const base=clone(app.p)
  const room=await api('rooms',{project:base},session.csrfToken,{'idempotency-key':key})
  const roomId=room.roomId
  job={base,roomId,scope:focusIds().map(focusLabel).join(' · ')}
  try{sessionStorage.setItem('hexmap-recovery:'+roomId,room.recoveryKey)}catch{app.toast('Guarde o endereço da cópia nesta sessão.')}
  save()
  let failure
  try{await send(session)}catch(err){failure=err}
  app.closeDialog()
  receipt(true)
  if(failure)$('.pa-error').textContent='A cópia foi criada, mas falta o convite. '+reason(failure)
 }
 async function send(session){
  const {roomId,scope}=job
  const invite=await api('rooms/'+encodeURIComponent(roomId)+'/invites',{role:'editor'},session.csrfToken)
  job.message=['Convite privado de uma entrada para a cópia de revisão do HexMap',location.origin+'/entrar#invite='+encodeURIComponent(invite.token),'MCP '+location.origin+'/mcp','Use join_room com seu próprio nome e o convite, depois read_room. Trabalhe somente nesta cópia. Aguarde meu pedido na nossa conversa. Ao editar, use a revisão atual e confira o resultado. Explique as mudanças na conversa. Nunca divulgue o convite ou as chaves.',scope?'Seleção atual no mapa · '+scope:''].filter(Boolean).join('\n')
  job.copied=await copy(job.message);save()
 }
 function focusIds(){
  const keys=app.ui.selected?.length?app.ui.selected:[app.ui.selection?.id]
  return keys.filter(Boolean).slice(0,24)
 }
 function focusLabel(id){
  const n=app.p.notes.find(x=>x.id===id)||app.p.clusters.find(x=>x.id===id)||app.p.annotations.find(x=>x.id===id)||app.p.relations.find(x=>x.id===id)
  return n?.title||n?.label||'Ver referência'
 }
 function receipt(fresh=false){
  const id=encodeURIComponent(job.roomId)
  let recovery
  try{recovery=sessionStorage.getItem('hexmap-recovery:'+job.roomId)}catch{}
  open('Cópia para revisão',`
    <p class="pa-focus">${fresh&&job.message?(job.copied?'Convite copiado. Cole na conversa com seu agente e faça o pedido lá.':'Copie o convite e faça seu pedido na conversa com o agente.'):'Continue na conversa com o agente. Se ele já entrou, não precisa de outro convite.'}</p>
    <p>O agente edita a cópia. Você decide o que entra neste mapa.</p>
    <p id="pa-members"></p><p id="pa-status" role="status">Nenhuma mudança para revisar.</p>
    ${job.message?`<details ${job.copied?'':'open'}><summary>Convite privado de uma entrada</summary><textarea id="invite-link" aria-label="Convite privado" rows="5" readonly>${esc(job.message)}</textarea>${btn('copy','Copiar convite','hx-inline')}</details>`:''}
    <div id="pa-access-details">
    ${btn('retry',job.message||job.reviewed?'Convidar outro agente':'Gerar convite','hx-inline')}
    <a target="_blank" rel="noopener" href="/salas/${id}">Abrir a cópia e gerenciar acessos ↗</a>
    ${recovery?btn('key','Baixar chave de recuperação da cópia','hx-inline'):''}</div>
    <small>Desvincular encerra a revisão. A cópia e os acessos permanecem até que você os remova.</small>`,
    btn('stop','Desvincular')+btn('check','Conferir mudanças','primary'),app.p.meta.title)
  on('stop',()=>{forget();app.toast('Cópia desvinculada. O acesso permanece até ser revogado.')})
  on('key',()=>fileDownload('hexmap-recuperacao-'+id+'.txt','Mapa: '+location.origin+'/salas/'+id+'\nChave de recuperação: '+recovery+'\n','text/plain;charset=utf-8'))
  on('retry',async()=>{await send(await jsonRequest('/api/v1/session'));receipt(true)})
  on('copy',async b=>{if(await copy(job.message))b.textContent='Copiado';else $('#invite-link').select()})
  on('check',async()=>{
   const current=job
   const s=await jsonRequest('/api/v1/rooms/'+id+'/snapshots/latest')
   if(current!==job||!drawer)return
   if(s.revision<=(job.reviewed||0)){$('#pa-status').textContent='Não há novas mudanças na cópia.';return}
   const authors=await proposalAuthors(job.reviewed||0,s.revision,cursor=>
    jsonRequest('/api/v1/rooms/'+encodeURIComponent(id)+'/activity?limit=100&cursor='+cursor))
   if(current!==job||!drawer)return
   job.revision=s.revision;review(s.project,authors)
  })
  watch(50)
 }
 function watch(delay=2900){
  clearTimeout(timer)
  const current=job
  timer=setTimeout(async()=>{
   if(!job||job!==current||cacheKey!=='hexmap.proposta.'+source())return
   try{
    const path='/api/v1/rooms/'+encodeURIComponent(current.roomId)
    const [info,access]=await Promise.all([jsonRequest(path),drawer?jsonRequest(path+'/participants'):null])
    if(current!==job||!job||drawer&&!$('#pa-status'))return
    if(access&&$('#pa-members')){
     const names=access.participants.filter(x=>x.role!=='owner').map(x=>x.displayName)
     $('#pa-members').textContent=names.length?'Com acesso à cópia · '+names.join(', '):'Ninguém entrou com o convite ainda.'
    }
    if(info.revision>(job.reviewed||0)){
     if($('#pa-status'))$('#pa-status').textContent='A cópia mudou. Confira a proposta antes de incorporar.'
     else if(info.revision>lastSeen)app.toast('Há uma proposta para revisar. Abra Compartilhar.')
     lastSeen=info.revision
    }
   }catch{if($('#pa-status'))$('#pa-status').textContent='Não consegui atualizar. Vou tentar novamente.'}
   if(job===current&&(!drawer||$('#pa-status')))watch(drawer?2600:9000)
  },delay)
 }
 function review(next,authors=[]){
  assertProject(next)
  const base=job.base,changes=diff(base,next)
  let proposed=clone(next)
  const detail=(d,i)=>{
   const {k,a,b,name,sign,label,was}=d
   const changed=k==='notes'&&b
   const canSkip=b&&(['notes','relations'].includes(k)||a&&['clusters','annotations'].includes(k))
   const explain=changed?b.body||b.summary:''
   const subtitle=was?'Antes · '+was:''
   return `<article><div class="pa-meta">${sign} ${esc(label)}${canSkip?`<label><input type="checkbox" data-keep="${i}" checked> Incluir</label>`:''}</div>
    <strong>${esc(name)}</strong>${changed?'<button class="pa-locate" data-show-change="'+esc(b.id)+'">Localizar no mapa</button>':''}${subtitle?`<small>${esc(subtitle)}</small>`:''}
    ${explain?`<p>${esc(explain.replaceAll('**',''))}</p>`:''}
    ${changed?`<details><summary>Ajustar ideia</summary><label>Título<input maxlength="180" data-edit="${i}" value="${esc(name)}"></label><label>Nota<textarea rows="5" data-body="${i}">${esc(b.body)}</textarea></label></details>`:''}
    ${(a&&b||!a&&!b)?`<details><summary>Conferir diferenças</summary>${comparison(k,a||base[k],b||next[k])}</details>`:''}</article>`
  }
  open('O que mudou?',`
   ${job.request?`<p class="pa-focus">${esc(job.request)}</p>`:''}
   ${authors.length?'<p class="pa-focus">Proposta de <strong>'+esc(new Intl.ListFormat('pt-BR').format(authors))+'</strong></p>':''}
   <div class="pa-tabs">${btn('before','Antes')+btn('after','Proposta','pa-active')}</div>
   <div id="pa-conflicts"></div>
   <small>Seu mapa continua intacto. ${job.roomId?'Confira se o agente já terminou.':'Exemplo criado por regras locais, sem IA.'}</small>
   <div id="pa-items">${changes.map(detail).join('')}</div>
   ${job.roomId?btn('refresh','Voltar à cópia','hx-inline'):''}
   ${job.roomId?'<small>Descartar mantém a cópia separada e o mapa atual intacto.</small>':''}`,
   btn('discard','Descartar')+btn('accept','Aceitar no mapa','primary'),job.roomId?'Revisar proposta':'Ensaio local')
  function comparison(k,a,b){
   const changes=[]
   const fields={title:'Nome',body:'Nota',summary:'Resumo',positions:'Posições',grammar:'Organização',label:'Rótulo',tags:'Etiquetas',preferences:'Preferências'}
   for(const key of new Set([...Object.keys(a||{}),...Object.keys(b||{})])){
    if(same(a?.[key],b?.[key]))continue
    const display=value=>{
     if(k==='assets')return value?'Arquivo incorporado':'Sem arquivo'
     if(key==='positions'&&value){
      const project=value===a?.[key]?base:next,rows=Object.entries(value).filter(([id,pos])=>!same(pos,(project===base?b:a)?.positions?.[id]))
      return rows.length?rows.map(([id])=>project.notes.find(n=>n.id===id)?.title||'Ideia').join(', '):'Posições mantidas'
     }
     return String(typeof value==='string'?value:JSON.stringify(value)??'—').slice(0,1600)
    }
    changes.push(`<small>${esc(fields[key]||key)}</small><del>${esc(display(a?.[key]))}</del><ins>${esc(display(b?.[key]))}</ins>`)
   }
   return changes.join('')||'<p>Confira as duas versões no mapa.</p>'
  }
  const choices=new Map()
  let conflicts=[],lastLocal=clone(app.p),shownBefore=false,focus
  layer=proposalSurface(app)
  function render(before=shownBefore){
   shownBefore=before
   $('[data-pa=before]').classList.toggle('pa-active',before)
   $('[data-pa=after]').classList.toggle('pa-active',!before)
   const ids=proposed.notes.filter(n=>!same(n,app.p.notes.find(x=>x.id===n.id))).map(n=>n.id)
   layer.show(before?app.p:proposed,before?'Mapa atual':ids.length?'Proposta · ideias alteradas em destaque':'Proposta · confira as mudanças',before?[]:ids,focus)
  }
  function collect(){
   const out=clone(next),omitted=new Set()
   for(const el of drawer.querySelectorAll('[data-keep]')){
    const d=changes[el.dataset.keep]
    if(d.k==='relations'){
     const unavailable=[d.b.from,d.b.to].some(x=>omitted.has(x.id))
     el.disabled=unavailable
     if(unavailable)el.checked=false
    }
    if(el.checked)continue
    if(!d.a)omitted.add(d.b.id)
    if(d.a)out[d.k][out[d.k].findIndex(x=>x.id===d.a.id)]=clone(d.a)
    else{
     deleteEntity(out,d.k==='notes'?'hex':'relation',d.b.id)
     if(d.k==='notes')out.detachedPaths=out.detachedPaths.filter(x=>x!==d.b.path)
    }
   }
   for(const el of drawer.querySelectorAll('[data-edit]')){
    const id=changes[el.dataset.edit].b.id,n=out.notes.find(n=>n.id===id)
    if(n&&!omitted.has(id)&&drawer.querySelector('[data-keep="'+el.dataset.edit+'"]')?.checked){n.title=el.value.trim();n.body=$('[data-body="'+el.dataset.edit+'"]').value}
   }
   const result=reconcile(base,app.p,out,choices)
   conflicts=result.conflicts
   $('#pa-conflicts').innerHTML=conflicts.length?'<h3>Vocês mudaram a mesma informação</h3><p>Escolha o que fica. Até lá, o mapa mostra sua versão.</p>'+conflictFields(conflicts,choices):''
   return assertProject(result.project)
  }
  function redraw(){
   try{proposed=collect();render();$('.pa-error').textContent=''}
   catch{$('.pa-error').textContent='Confira as escolhas. Algumas mudanças dependem de outras.'}
  }
  $('#pa-items').onchange=redraw
  $('#pa-conflicts').onchange=e=>{choices.set(e.target.dataset.conflict,e.target.value);redraw()}
  drawer.querySelectorAll('[data-show-change]').forEach(b=>b.onclick=()=>{
   focus=focus===b.dataset.showChange?null:b.dataset.showChange
   render(false)
  })
  redraw();on('before',()=>render(true));on('after',()=>render(false))
  on('refresh',()=>receipt())
  on('discard',()=>{
   if(job.roomId){job.base=next;job.reviewed=job.revision;save();receipt()}else forget()
   app.toast('Proposta descartada. Seu mapa não mudou.')
  })
  on('accept',async()=>{
   const target=job,container=drawer
   if(job.roomId){
    const info=await jsonRequest('/api/v1/rooms/'+encodeURIComponent(job.roomId))
    if(target!==job||container!==drawer)return
    if(info.revision!==job.revision)throw Error('A proposta mudou. Volte à cópia e confira as mudanças mais recentes.')
   }
   if(cacheKey!=='hexmap.proposta.'+source())throw Error('Você mudou de mapa. Volte ao mapa do pedido para incorporar a proposta.')
   app.stashInspectorDraft()
   if(app.hasUnappliedDrafts)throw Error('Conclua sua edição antes de incorporar a proposta.')
   if(!same(lastLocal,app.p)){
    choices.clear();lastLocal=clone(app.p);redraw()
    throw Error('O mapa recebeu mudanças. Revise a nova composição e confirme novamente.')
   }
   proposed=collect()
   if(conflicts.some(c=>!choices.has(c.key))){$('#pa-conflicts').scrollIntoView({block:'center'});throw Error('Escolha como resolver cada diferença.')}
   if(same(app.p,proposed))throw Error('Nenhuma mudança selecionada.')
   const ok=app.mutate(authors.length?acceptanceLabel(authors):'Aceitar proposta',p=>{for(const k of Object.keys(p))delete p[k];Object.assign(p,clone(proposed));return true})
   if(!ok||app.room&&!await app.lastRoomMutation)return
   if(job.roomId){job.base=next;job.reviewed=job.revision;save();close()}else forget()
   requestAnimationFrame(()=>app.fit());app.toast('Proposta incorporada.')
  })
 }
}
