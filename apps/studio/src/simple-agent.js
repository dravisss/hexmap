import {createNote,createRelation,duplicateView} from './core.js'
import {installReading,chronology} from './leitura.js'
const $=s=>document.querySelector(s)
const endpoint=x=>x.type+':'+x.id
function inspect(p){
 const edges=new Map(),rank=new Map()
 for(const r of p.relations){
  const a=endpoint(r.from),b=endpoint(r.to)
  if(!edges.has(a))edges.set(a,[])
  edges.get(a).push(r)
  for(const item of [r.from,r.to]){
   const k=endpoint(item)
   if(!rank.has(k))rank.set(k,{item,count:0})
   rank.get(k).count++
  }
 }
 // Record distinct returns to ancestors in a depth-first walk, without
 // exponential enumeration of every possible cycle in dense networks.
 const seen=new Set(),cycles=[],trail=[],active=new Map()
 for(const start of edges.keys()){
  if(seen.has(start)||cycles.length>=20)continue
  const stack=[{id:start,i:0}]
  seen.add(start);active.set(start,0)
  while(stack.length&&cycles.length<20){
   const frame=stack.at(-1),next=edges.get(frame.id)?.[frame.i++]
   if(!next){active.delete(frame.id);stack.pop();trail.pop();continue}
   const dest=endpoint(next.to)
   if(active.has(dest)){
    cycles.push([...trail.slice(active.get(dest)),next]);continue
   }
   if(seen.has(dest))continue
   seen.add(dest);trail.push(next);active.set(dest,trail.length);stack.push({id:dest,i:0})
  }
 }
 return {cycle:cycles[0],cycles,rank:[...rank.values()].sort((a,b)=>b.count-a.count)}
}
function arrange(p,kind,title){
 const v=duplicateView(p,title)
 if(kind==='time'){chronology(p,v);return v}
 if(kind!=='degree'){v.grammar=kind;return v}
 v.grammar='mosaic'
 const {rank}=inspect(p),counts=new Map(rank.map(x=>[x.item.id,x.count]))
 const sorted=p.notes.slice().sort((a,b)=>(counts.get(b.id)||0)-(counts.get(a.id)||0))
 const width=Math.ceil(Math.sqrt(sorted.length))
 sorted.forEach((n,i)=>{const r=Math.floor(i/width);Object.assign(v.positions[n.id],{q:2*(i%width)-r,r:2*r})})
 return v
}
export function installLab(a){
 installReading(a,inspect,arrange)
 a.tryAgent=(request='')=>{
  a.stashInspectorDraft()
  const {cycle,rank}=inspect(a.p)
  if(request!=='lista'&&a.p.notes.length)return a.openQuestions(cycle?'cycle':rank.length?'degree':'gaps')
  if(a.ui.presentation||a.room&&(a.room.role==='reader'||a.roomState?.state!=='ready')){
   a.toast('Abra uma cópia editável para adicionar ideias.');return
  }
  a.closeRail()
  const host=a.openRail('Criar uma sequência')
  host.innerHTML=`<section class="read-explore"><h3>Uma ideia por linha</h3><textarea rows="7" id="hx-list" aria-label="Lista de ideias" placeholder="Cole ou escreva suas ideias…"></textarea><label class="check"><input type="checkbox" id="hx-chain"> Ligar na ordem da lista</label><button id="hx-insert" class="primary">Adicionar ao mapa</button></section>`
  $('#hx-list').focus()
  if($('#hx-insert'))$('#hx-insert').onclick=()=>{
   const items=$('#hx-list').value.split(/\n+/).map(x=>x.trim()).filter(Boolean)
   const chain=$('#hx-chain').checked
   if(!items.length||items.length>200){$('#hx-list').setCustomValidity('Use de 1 a 200 linhas.');$('#hx-list').reportValidity();$('#hx-list').oninput=e=>e.target.setCustomValidity('');return}
   const ok=a.mutate('Adicionar lista',p=>{
    let prev
    items.forEach((title,i)=>{
     const n=createNote(p,{title:title.slice(0,180),body:title.length>180?title:'',q:i%5,r:Math.floor(i/5)})
     if(chain&&prev)createRelation(p,{type:'hex',id:prev},{type:'hex',id:n.id})
     prev=n.id
    });return true
   })
   if(ok){a.closeRail();if(a.room)a.lastRoomMutation.then(()=>a.fit());else a.fit()}
  }
 }
}
