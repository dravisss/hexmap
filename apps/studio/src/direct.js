import { createNote,createCluster,getEntity,createRelation,membershipTargets } from './core.js';
import {pixelToAxial,axialToPixel} from './geometry.js';
import {esc} from './util.js';

export function direct(a,canEdit){
 const $=s=>document.querySelector(s),ui=a.ui;
 const ready=()=>canEdit()&&(!a.room||a.roomState?.state==='ready')&&!ui.modal&&!ui.pending&&ui.tool==='move'&&ui.projection==='2d'&&!ui.orbit;
 const boxOf=(type,id)=>document.querySelector('#surface '+(type==='cluster'?'.cluster-heading':'[data-entity="'+type+'"]')+'[data-id="'+CSS.escape(id)+'"]')?.getBoundingClientRect();
 let edge,bar,entry,scheduled;
 const remove=()=>{bar?.remove();bar=null;edge?.remove();edge=null};
 const surface=()=>$('#surface');
 const confine=(n,min,max)=>Math.max(min,Math.min(max,n));
 function place(node,x,y){
  const r=surface().getBoundingClientRect(),b=node.getBoundingClientRect();
  node.style.left=confine(x-b.width/2,r.left+6,r.right-b.width-6)+'px';
  node.style.top=confine(y,r.top+5,r.bottom-b.height-66)+'px';
 }
 function hide(){entry?.remove();entry=null;surface().focus({preventScroll:true});schedule()}
 async function save(label,action){
  const result=a.mutate(label,action);
  if(!result||a.room&&!await a.lastRoomMutation)return null;
  return result;
 }
 function start({x,y,point,from,editing,ids}){
  if(!ready()||entry)return;
  remove();a.hideHover();
  const draft=entry=document.createElement('form'),view=a.v.id;
  draft.className='hm-write';
  const title=editing?getEntity(a.p,editing.type,editing.id).title:'';
  const lead=ids?'Nome para o grupo de '+ids.length+' ideias':editing?'Renomear':from?'Ligar “'+getEntity(a.p,from.type,from.id).title+'” a':'Nova ideia';
  draft.innerHTML='<small>'+esc(lead)+'</small><div><input aria-label="'+esc(lead)+'" placeholder="Escreva aqui…" maxlength="240" required><button class="primary" title="Confirmar" aria-label="Confirmar">↵</button><button type="button" aria-label="Cancelar">×</button></div>';
  document.body.append(draft);place(draft,x,y-40);
  const input=draft.querySelector('input');input.value=title;input.focus({preventScroll:true});input.select();
  draft.querySelector('[type=button]').onclick=hide;
  draft.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();hide()}};
  draft.onsubmit=async e=>{
   e.preventDefault();const value=input.value.trim();
   if(!value||!ready()||view!==a.v.id||draft.dataset.busy)return;
   if(editing&&value===title)return hide();
   draft.dataset.busy='1';
   const result=await save(ids?'Agrupar ideias':editing?'Renomear':from?'Ligar nova ideia':'Escrever ideia',p=>{
    if(ids)return createCluster(p,ids,value);
    if(editing){
     const n=getEntity(p,editing.type,editing.id);
     if(!n||n.title!==title)throw Error('O título mudou. Consulte a nova versão antes de renomear.');
     n.title=value;return n;
    }
    const pos=pixelToAxial(point.x,point.y);
    const n=createNote(p,{title:value,...pos,x:0.5+point.x/1280,y:0.5-point.y/780});
    if(a.v.preferences.autoGroup&&a.v.grammar!=='axes'){
     const g=membershipTargets(p,[n.id])[n.id];if(g)p.memberships[n.id]=g;
    }
    if(from)createRelation(p,from,{type:'hex',id:n.id});
    return n;
   });
   delete draft.dataset.busy;
   if(!result||entry!==draft)return;
   hide();
   const type=ids?'cluster':editing?.type||'hex';
   a.select(type,result.id);
   const box=boxOf(type,result.id),r=surface().getBoundingClientRect();
   if(!editing&&type==='hex'&&(!box||box.left<r.left||box.right>r.right||box.top<r.top||box.bottom>r.bottom-55)){
    if(a.p.notes.length<=6)a.fit();else a.focusEntity(type,result.id);
   }
   schedule();
  };
 }
 document.addEventListener('pointerdown',e=>{
  if(entry&&!entry.contains(e.target)&&!entry.dataset.busy){
   if(entry.querySelector('input').value.trim()){
    entry.requestSubmit();
    if(e.target.closest('#surface')&&!e.target.closest('[data-entity],button'))e.stopPropagation();
   }
   else hide();
  }
 },true);
 function next(connected){
  const s=ui.selection;if(!s||s.type!=='hex')return;
  const c=a.scene.cellMap.get(s.id);if(!c)return;
  const d=axialToPixel(connected?2:1,0),r=surface().getBoundingClientRect();
  const point={x:c.px+d.x,y:c.py};
  start({point,x:r.left+a.camera.x+point.x*a.camera.zoom,y:r.top+a.camera.y+point.y*a.camera.zoom,from:connected?{...s}:null});
 }
 function draw(){
  scheduled=false;remove();
  if(!ready()||ui.inspectorOpen||entry||ui.drag?.moved||ui.pinch||ui.space)return;
  const s=ui.selection;
  if(!s||!['hex','cluster'].includes(s.type)||ui.selected.length>1)return;
  const b=boxOf(s.type,s.id),r=surface().getBoundingClientRect();
  if(!b||!b.width||b.right<r.left||b.left>r.right||b.top>r.bottom||b.bottom<r.top)return;
  const x=b.left+b.width/2;
  bar=document.createElement('div');bar.className='hm-picks';
  const add=(label,fn,title=label)=>{
   const btn=document.createElement('button');btn.type='button';btn.textContent=label;btn.title=title;btn.onclick=fn;bar.append(btn);return btn;
  };
  if(s.type==='hex')add('+ Ideia',()=>next(false),'Outra ideia (Enter)');
  add('Ligar',()=>s.type==='hex'?next(true):a.quickLink(s.id,s.type),'Ligar a uma nova ideia ou arraste o ponto da borda');
  add('Nota',()=>a.select(s.type,s.id,{inspect:true}));
  if(!a.room)add('Renomear',()=>start({x,y:b.top+b.height/2,editing:{...s}}),'Renomear');
  const more=add('•••',()=>a.action('entity-menu',bar,{}),'Mais opções');more.setAttribute('aria-label','Mais opções');
  document.body.append(bar);
  const busy=a.p.notes.length>2||r.width<630
  place(bar,busy?r.left+r.width/2:x,busy?r.bottom-58:b.bottom+50<r.bottom-66?b.bottom+9:b.top-48);
  if(busy)bar.style.top=Math.max(r.top+4,r.bottom-(document.querySelector('.toolbelt:not([hidden])')?135:r.width<775?106:66))+'px';
  if(s.type==='hex'){
   edge=document.createElement('button');edge.className='hm-edge';edge.textContent='+';
   edge.title='Arraste para ligar ou clique para escrever uma ideia ligada';edge.setAttribute('aria-label',edge.title);
   edge.style.left=(b.right-10)+'px';edge.style.top=(b.top+b.height/2-10)+'px';document.body.append(edge);
   edge.onpointerdown=e=>drag(e,s);edge.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();next(true)}};
  }
 }
 function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(draw)}}
 a.firstWritten=()=>{surface().focus({preventScroll:true});schedule()};
 for(const name of ['renderOverlays','renderInspector','renderMap']){
  const old=a[name].bind(a);a[name]=(...args)=>{const result=old(...args);schedule();return result};
 }
 let lastBlank;
 const oldDown=a.pointerDown.bind(a),oldUp=a.pointerUp.bind(a);
 a.pointerDown=e=>{
  if(e.button!==0||e.shiftKey||ui.space||e.target.closest('[data-entity],button,input'))lastBlank=null;
  if(ready()&&!e.shiftKey&&!ui.space&&!ui.inspectorOpen&&e.button===0&&a.camera.zoom>.45&&e.pointerType!=='touch'){
   const n=e.target.closest('.hex-unit');
   if(n){
    const b=n.getBoundingClientRect(),u=Math.abs(e.clientX-b.left-b.width/2)/(b.width/2),v=Math.abs(e.clientY-b.top-b.height/2)/(b.height/2);
    if(Math.max(u,v+.5*u)>.87)return drag(e,{type:'hex',id:n.dataset.id});
   }
  }
  oldDown(e);
  if(ui.drag)ui.drag.write=ready()&&!ui.space&&!e.shiftKey&&e.button===0&&!e.target.closest('button,input,.empty-content,.selection-bar');
 };
 a.pointerUp=async e=>{
  const d=ui.drag;
  const write=d?.write&&!d.moved&&!ui.pinch&&d.pointerId===e.pointerId&&e.type==='pointerup';
  await oldUp(e);schedule();
  if(!write||!ready()||d.clickEntity||d.kind!=='pan'){lastBlank=null;return}
  const x=e.clientX,y=e.clientY,at=e.timeStamp;
  const repeated=lastBlank&&at-lastBlank.at<480&&Math.hypot(x-lastBlank.x,y-lastBlank.y)<8&&lastBlank.view===a.v.id;
  lastBlank=repeated?null:{x,y,at,view:a.v.id};
  if(repeated)start({x,y,point:a.worldAt(x,y)});
 };
 function drag(e,s){
  e.stopPropagation();e.preventDefault();
  const x=e.clientX,y=e.clientY,id=e.pointerId;
  const line=document.createElement('div');line.className='hm-line';line.style.left=x+'px';line.style.top=y+'px';document.body.append(line);
  const stop=new AbortController(),opts={capture:true,signal:stop.signal};
  const cancel=()=>{line.remove();stop.abort()};
  window.addEventListener('pointermove',ev=>{
   if(id!==ev.pointerId)return;
   const dx=ev.clientX-x,dy=ev.clientY-y;
   line.style.width=Math.hypot(dx,dy)+'px';line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  },opts);
  window.addEventListener('pointercancel',cancel,opts);
  window.addEventListener('blur',cancel,opts);
  window.addEventListener('keydown',ev=>{if(ev.key==='Escape')cancel()},opts);
  window.addEventListener('pointerup',async ev=>{
   if(ev.pointerId!==id)return;
   ev.stopPropagation();cancel();
   if(!ready())return;
   const tx=ev.clientX,ty=ev.clientY;
   if(Math.hypot(tx-x,ty-y)<5){
    a.select('hex',s.id,{inspect:a.isRepeatActivation('surface','hex',s.id)});if(e.target.closest('.hm-edge'))next(true);return;
   }
   const target=document.elementFromPoint(tx,ty);
   if(!target?.closest('#surface'))return;
   const n=target.closest('.hex-unit,.cluster-heading');
   if(n){
    if(n.dataset.id===s.id)return;
    const to={type:n.dataset.entity,id:n.dataset.id};
    const rel=await save('Ligar ideias',p=>createRelation(p,{...s},to));
    if(rel)a.select('relation',rel.id);
   }else start({x:tx,y:ty,point:a.worldAt(tx,ty),from:{...s}});
  },opts);
 }
 const oldKey=a.key.bind(a);
 a.key=e=>{
  if(e.key==='Enter'&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&ready()&&!ui.inspectorOpen&&
    !entry&&ui.selection?.type==='hex'&&ui.selected.length===1&&(e.target===surface()||e.target===document.body)){
   e.preventDefault();return next(e.shiftKey);
  }
  oldKey(e);
 };
 const oldGroup=a.openGroupSelection.bind(a);
 a.openGroupSelection=()=>{
  if(!ready()||!ui.selected.length||ui.selected.some(id=>a.p.memberships[id]))return oldGroup();
  const r=surface().getBoundingClientRect();
  start({ids:[...ui.selected],x:r.left+r.width/2,y:r.top+100});
 };
 addEventListener('resize',schedule);
}
