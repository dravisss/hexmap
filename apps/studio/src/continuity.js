import {SessionStorage} from './persistence.js'
import {landingScopedStorage} from './landing-handoff.js'
import {esc} from './util.js'
const roomKey=id=>'hx.room.'+id
const record=(id,title,origin)=>{
 const old=JSON.parse(localStorage.getItem(roomKey(id))||'{}')
 localStorage.setItem(roomKey(id),JSON.stringify({title,origin:origin||old.origin,time:Date.now()}))
}
export function installContinuity(a){
 const sample=new URLSearchParams(location.search)
 const solo=sample.get('par')!=='1'
 const copy=()=> {
  a.stashInspectorDraft()
  const id=crypto.randomUUID()
  new SessionStorage(landingScopedStorage(localStorage,id)).save(a.p,'browser')
  localStorage.setItem('hx.title.'+id,a.p.meta.title==='Mapa sem título'&&a.p.notes[0]?a.p.notes[0].title:a.p.meta.title)
  localStorage.setItem('hx.date.'+id,String(Date.now()))
  localStorage.setItem('hx.last',id)
  return '/app?rascunho='+id
 }
 a.savePrivateCopy=copy
 addEventListener('hx-shared',e=>{
  const {id,title}=e.detail
  try{
   if(a.draftID)a.persist()
   const origin=a.draftID?'/app?rascunho='+a.draftID:solo&&a.landingScope?copy():null
   record(id,title,origin)
  }catch{a.toast('A cópia foi criada. Guarde o endereço para voltar a ela.','info')}
 })
 a.keepSample=()=>{try{location.assign(copy())}catch(err){a.fail(err)}}
 a.showWhere=()=>{
  let pair=''
  try{
   for(const k of Object.keys(localStorage).filter(x=>x.startsWith('hx.room.'))){
    const r=JSON.parse(localStorage.getItem(k))
    if(a.room&&a.room.roomId===k.slice(8)&&/^\/app\?rascunho=[a-f0-9-]{36}$/.test(r.origin))pair+='<a href="'+esc(r.origin)+'" target="_blank" rel="noopener">Abrir original privado ↗</a>'
    if(!a.room&&a.draftID&&r.origin==='/app?rascunho='+a.draftID)pair+='<a href="/salas/'+encodeURIComponent(k.slice(8))+'" target="_blank" rel="noopener">Abrir cópia compartilhada · '+esc(r.title)+' ↗</a>'
   }
  }catch{}
  return pair
 }
 a.rememberRoom=()=>{
  if(!a.room||a.roomState?.state!=='ready'||!solo)return
  const key=a.room.roomId+':'+a.p.meta.title
  if(a.hxSeen===key)return
  try{record(a.room.roomId,a.p.meta.title);a.hxSeen=key}catch{}
 }
 addEventListener('pagehide',()=>{if(solo&&!a.room&&a.store.dirty&&!a.local?.blocked&&!a.landingError){a.stashInspectorDraft();a.persist()}})
}
