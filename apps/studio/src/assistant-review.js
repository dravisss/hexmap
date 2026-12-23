import {stableStringify,esc} from './util.js'
import {exportSVG} from './svg.js'
const same=(a,b)=>stableStringify(a)===stableStringify(b)
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const labels={title:'Título',summary:'Resumo',body:'Nota',positions:'Posição',tags:'Etiquetas',label:'Texto da ligação',memberships:'Grupo',q:'Coluna',r:'Linha',fields:'Informações',description:'Descrição'}
const lists=new Set(['notes','clusters','views','relations','annotations'])
// Reconcile independent edits by object key and canonical entity ID. Unknown
// arrays (tags, steps, rules) remain whole; never combine lists by index.
export function reconcile(base,local,remote,choices=new Map()){
 const conflicts=[]
 const titles=new Map()
 for(const k of lists)for(const p of [base,remote,local])for(const it of p[k])titles.set(it.id,it.title||it.label||'Ligação')
 function visit(a,b,c,path){
  if(same(a,c)||same(c,b))return b
  if(same(a,b))return c
  if(path.length===1&&lists.has(path[0])){
   const index=l=>new Map(l.map(x=>[x.id,x]))
   const aa=index(a),bb=index(b),cc=index(c)
   return [...new Set([...bb.keys(),...cc.keys(),...aa.keys()])].map(id=>visit(aa.get(id),bb.get(id),cc.get(id),[...path,id])).filter(Boolean)
  }
  if(obj(a)&&obj(b)&&obj(c)){
   const out=Object.create(null)
   for(const k of new Set([...Object.keys(a),...Object.keys(b),...Object.keys(c)])){
    const value=visit(a[k],b[k],c[k],[...path,k])
    if(value!==undefined)out[k]=value
   }
   return out
  }
  const key=JSON.stringify(path)
  const name=path.slice().reverse().map(k=>titles.get(k)).find(Boolean)
  conflicts.push({key,title:[name,labels[path.at(-1)]||'Alteração'].filter(Boolean).join(' · '),local:b,proposal:c})
  return choices.get(key)==='proposal'?c:b
 }
 const project=visit(base,local,remote,[])
 return {project,conflicts}
}
export function conflictFields(conflicts,choices){
 const display=v=>v===undefined?'Removido':esc(String(v?.title||v?.label||(typeof v==='object'?JSON.stringify(v):v)).slice(0,1200))
 return conflicts.map(({title,key,local,proposal},i)=>`<fieldset><legend>${esc(title)}</legend>
  <label><input name="fix-${i}" data-conflict="${esc(key)}" type="radio" value="local" ${choices.get(key)==='local'?'checked':''}><span>Manter no mapa<br><strong>${display(local)}</strong></span></label>
  <label><input name="fix-${i}" data-conflict="${esc(key)}" type="radio" value="proposal" ${choices.get(key)==='proposal'?'checked':''}><span>Usar sugestão<br><strong>${display(proposal)}</strong></span></label>
 </fieldset>`).join('')
}
export function proposalSurface(app){
 const frame=document.createElement('div')
 frame.className='pa-stage'
 frame.innerHTML=`<div class="pa-caption" aria-live="polite"></div><div class="pa-paper"><img alt="Proposta sobre o mapa" draggable="false"></div>
 <div class="pa-zoom"><button aria-label="Afastar">−</button><button>Enquadrar</button><button aria-label="Aproximar">+</button></div>`
 const img=frame.querySelector('img'),paper=frame.querySelector('.pa-paper')
 let z=1,x=0,y=0,drag
 function transform(){img.style.transform=`translate(${x}px,${y}px) scale(${z})`}
 function zoom(k){z=Math.min(9,Math.max(.4,z*k));transform()}
 const controls=frame.querySelectorAll('button')
 controls[0].onclick=()=>zoom(.8);controls[1].onclick=()=>{z=1;x=0;y=0;transform()};controls[2].onclick=()=>zoom(1.25)
 paper.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.12:.89)}
 paper.onpointerdown=e=>{paper.setPointerCapture(e.pointerId);drag={x:e.clientX-x,y:e.clientY-y}}
 paper.onpointermove=e=>{if(drag){x=e.clientX-drag.x;y=e.clientY-drag.y;transform()}}
 paper.onlostpointercapture=()=>drag=null
 for(const ev of ['pointerdown','pointerup','pointermove','wheel','click','dblclick'])frame.addEventListener(ev,e=>e.stopPropagation())
 document.body.classList.add('pa-reviewing')
 document.body.append(frame)
 const root=document.getElementById('surface')
 const resize=()=>{
  const r=root.getBoundingClientRect(),drawer=document.querySelector('.pa-drawer')?.getBoundingClientRect()
  const end=innerWidth<=760&&drawer?Math.min(drawer.top,r.bottom):r.bottom
  Object.assign(frame.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:Math.max(100,end-r.top)+'px'})
 }
 const watcher=new ResizeObserver(resize)
 watcher.observe(root);watcher.observe(document.querySelector('.pa-drawer'));resize()
 const origInert=root.inert
 root.inert=true
 const block=e=>{if(!e.target.closest('.pa-drawer,.pa-stage')){e.preventDefault();e.stopPropagation();if(e.key==='Escape')document.querySelector('[data-pa=close]')?.click()}}
 document.addEventListener('keydown',block,true)
 return {
  close(){root.inert=origInert;watcher.disconnect();document.removeEventListener('keydown',block,true);frame.remove();document.body.classList.remove('pa-reviewing')},
  show(p,description,ids,focus){
   const svg=new DOMParser().parseFromString(exportSVG(p),'image/svg+xml').documentElement
   for(const g of svg.querySelectorAll('g[data-read]')){
    const id=g.getAttribute('data-read')
    const polygon=g.querySelector('polygon.hex-paper')
    if(!polygon)continue
    if(ids.includes(id)||id===focus){
     polygon.setAttribute('stroke','#205e51')
     polygon.setAttribute('stroke-width','3')
     polygon.setAttribute('stroke-dasharray','6 3')
    }
    if(focus&&focus!==id)g.setAttribute('opacity','.35')
   }
   img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg))
   frame.querySelector('.pa-caption').textContent=description
   resize()
  }
 }
}
