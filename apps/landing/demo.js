import { Store, activeView, getEntity, members, moveCells, moveOnAxes, createRelation, createNote, cellPosition, assertProject } from '../studio/src/core.js';
import { prepareScene, pixelToAxial, axialToPixel, bounds, hexPoints } from '../studio/src/geometry.js';
import { sceneSVG, svgDefs } from '../studio/src/svg.js';
import { WebGLSurface } from '../studio/src/webgl.js';
import { project3D, unproject3D, semanticHeight } from '../studio/src/projection3d.js';
import { projectedSceneBounds } from '../studio/src/editorial3d.js';
import { clamp } from '../studio/src/util.js';
import { setReading, addGuidedExample } from './content.js';
import { prepareLandingSVG } from './markup.js';

/** A small, disposable UI adapter over the real editor's domain and renderers. */
export class LandingDemo {
  constructor(root, project) {
    this.root = root;
    this.surface = root.querySelector('[data-surface]');
    this.svg = root.querySelector('[data-map-svg]');
    this.canvas = root.querySelector('[data-map-canvas]');
    this.store = new Store(project);
    this.routeCache = new Map();
    this.camera = {x:0,y:0,zoom:1};
    this.selection = null;
    this.connection = null;
    this.tool = 'move';
    this.mode = '2d';
    this.mobile = matchMedia('(max-width: 640px)').matches;
    this.focusIndex = this.mobile ? 0 : -1;
    this.touchEditing = false;
    this.abort = new AbortController();
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    const on = (element, event, callback, options = {}) => element.addEventListener(event, callback, {...options,signal:this.abort.signal});
    on(this.surface,'pointerdown', event => this.pointerDown(event));
    on(this.surface,'pointermove', event => this.pointerMove(event));
    on(this.surface,'pointerup', event => this.pointerUp(event));
    on(this.surface,'pointercancel', () => this.cancel());
    on(this.surface,'lostpointercapture', () => { if(this.drag) this.cancel(); });
    on(this.surface,'click', event => {
      if (performance.now() < (this.ignoreClickUntil || 0)) return;
      const entity = event.target.closest('[data-entity]');
      if (entity) this.activate({type:entity.dataset.entity,id:entity.dataset.id});
    });
    on(this.surface,'keydown', event => this.key(event));
    on(this.surface,'wheel', event => {
      // Ordinary scrolling always belongs to the landing, not to the map.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault(); this.zoom(Math.exp(-event.deltaY*.003));
    },{passive:false});
    on(window,'blur',()=>this.cancel());
    on(document,'visibilitychange',()=>{if(document.hidden)this.cancel();});
    this.unsubscribe = this.store.on(({label}) => {
      this.selection = this.selection && getEntity(this.project,this.selection.type,this.selection.id) ? this.selection : null;
      this.render({fit:this.fitNext, animate:this.animateNext});
      this.fitNext = false; this.animateNext = false;
      this.status(label);
      this.emit('change',{project:this.project,label});
    });
    this.resize = new ResizeObserver(() => {
      const mobile = matchMedia('(max-width: 640px)').matches;
      if (mobile !== this.mobile) { this.mobile = mobile; this.focusIndex = mobile ? 0 : -1; this.cancel(); }
      this.render({fit:true});
    });
    this.resize.observe(this.surface);
    root.querySelector('[data-poster]').hidden = true;
    this.svg.removeAttribute('hidden');
    root.dataset.ready = 'true';
    this.render({fit:true});
  }
  get project() { return this.store.project; }
  get view() { return activeView(this.project); }
  get focusGroup() { return this.focusIndex >= 0 ? this.project.clusters[this.focusIndex]?.id : null; }
  emit(name, detail) { this.root.dispatchEvent(new CustomEvent(`demo:${name}`, {detail,bubbles:true})); }
  status(message) {
    this.root.querySelector('[data-demo-feedback]').textContent = message;
    this.emit('status',{message});
  }
  replace(project) {
    this.cancel(); this.selection = null; this.connection = null; this.tool = 'move';
    this.focusIndex = this.mobile ? 0 : -1; this.fitNext = true; this.animateNext = false;
    this.routeCache.clear(); this.store.replace(assertProject(project));
  }
  change(label, fn, {fit=false,animate=false} = {}) {
    this.fitNext = fit; this.animateNext = animate;
    try { return this.store.commit(label, fn); }
    catch(error) { this.fitNext=false;this.animateNext=false;this.status(error.message);return false; }
  }
  render({fit=false,animate=false}={}) {
    if(this.disposed) return;
    const previous = this.scene;
    const focused = this.svg.contains(document.activeElement) ? document.activeElement?.closest('[data-entity]')?.dataset : null;
    this.scene = prepareScene(this.project);
    const initial = sceneSVG(this.scene,{selection:this.selection,connection:this.connection,projection:this.mode,focusGroup:this.focusGroup,zoom:this.camera.zoom,routeCache:this.routeCache});
    this.routes=initial.routes;
    if(fit) this.fit();
    const {html} = sceneSVG(this.scene,{selection:this.selection,connection:this.connection,projection:this.mode,focusGroup:this.focusGroup,zoom:this.camera.zoom,routes:this.routes});
    this.svg.innerHTML = prepareLandingSVG(`${svgDefs()}<g data-map-world>${html}</g>`);
    this.svg.setAttribute('aria-label',`${this.project.meta.title}. ${this.project.notes.length} unidades. Enter abre uma unidade; as setas do teclado movem a unidade selecionada.`);
    this.root.dataset.projection = this.mode;
    this.root.dataset.tool = this.tool;
    this.root.querySelector('[data-demo-title]').textContent=this.project.meta.title;
    this.root.querySelector('[data-demo-count]').textContent=`${this.project.notes.length} ideias · ${this.project.relations.length} relações`;
    this.root.querySelector('[data-group-label]').textContent = this.focusGroup ? `${this.project.clusters[this.focusIndex].title} · ${this.focusIndex+1}/${this.project.clusters.length}` : 'Mapa inteiro';
    this.root.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===this.mode)));
    this.root.querySelectorAll('[data-reading]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.reading===this.view.grammar)));
    this.root.querySelectorAll('[data-tool]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tool===this.tool)));
    this.root.querySelector('[data-undo]').disabled=!this.store.past.length;
    this.root.querySelector('[data-redo]').disabled=!this.store.future.length;
    this.updateCamera();
    if(focused) this.svg.querySelector(`[data-entity="${focused.entity}"][data-id="${CSS.escape(focused.id)}"][tabindex]`)?.focus({preventScroll:true});
    if(animate && !this.motion.matches && this.mode==='2d' && previous) {
      for(const cell of this.scene.cells) {
        const old=previous.cellMap.get(cell.id); if(!old)continue;
        const el=this.svg.querySelector(`.hex-unit[data-id="${CSS.escape(cell.id)}"]`);
        el?.animate([{transform:`translate(${old.px-cell.px}px,${old.py-cell.py}px)`},{transform:'translate(0,0)'}],{duration:600,easing:'cubic-bezier(.16,1,.3,1)'});
      }
    }
  }
  fit() {
    const rect=this.surface.getBoundingClientRect();
    if(!rect.width||!rect.height) return;
    let box = this.mode==='3d' ? projectedSceneBounds(this.scene,this.routes) : this.scene.box;
    if(this.focusGroup) {
      const group=this.scene.groupMap.get(this.focusGroup);
      const title=this.scene.titles.find(item=>item.id===this.focusGroup);
      const points=group.cells.flatMap(cell=>hexPoints(cell.px,cell.py,70).map(pt=>this.mode==='3d'?project3D(pt,semanticHeight(this.scene,cell)):pt));
      if(title) {
        points.push(this.mode==='3d'?project3D({x:title.x,y:title.y-40}):{x:title.x,y:title.y-40});
        points.push(this.mode==='3d'?project3D({x:title.x+title.box.width,y:title.y}):{x:title.x+title.box.width,y:title.y});
      }
      box=bounds(points,30);
    }
    const pad=this.mobile?32:56;
    this.camera.zoom=clamp(Math.min((rect.width-pad)/box.width,(rect.height-pad)/box.height),.12,1.25);
    this.camera.x=-(box.x+box.width/2)*this.camera.zoom;
    this.camera.y=-(box.y+box.height/2)*this.camera.zoom;
  }
  updateCamera() {
    const {width,height}=this.surface.getBoundingClientRect();
    this.svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    this.svg.querySelector('[data-map-world]')?.setAttribute('transform',`translate(${width/2+this.camera.x} ${height/2+this.camera.y}) scale(${this.camera.zoom})`);
    this.root.querySelector('[data-zoom-label]').textContent=`${Math.round(this.camera.zoom*100)}%`;
    if(this.mode==='3d') this.graphic?.draw(this.scene,{x:width/2+this.camera.x,y:height/2+this.camera.y,zoom:this.camera.zoom},width,height,[],{selection:this.selection,focusGroup:this.focusGroup,routes:this.routes});
  }
  zoom(factor) {
    const before=this.camera.zoom, after=clamp(before*factor,.12,2.2), ratio=after/before;
    this.camera={x:this.camera.x*ratio,y:this.camera.y*ratio,zoom:after}; this.render();
  }
  setMode(mode) {
    if(!['2d','3d'].includes(mode)||mode===this.mode)return;
    this.cancel();this.mode=mode;
    if(mode==='3d'&&!this.graphic) {
      this.graphic=new WebGLSurface(this.canvas,message=>{
        this.mode='2d';this.canvas.hidden=true;this.graphic?.dispose();this.graphic=null;
        // A lost WebGL context cannot be reused reliably. Keep a fresh canvas for retry.
        const fresh=this.canvas.cloneNode(false);this.canvas.replaceWith(fresh);this.canvas=fresh;
        this.render({fit:true});this.status(message);
      });
    }
    this.canvas.hidden=mode!=='3d';
    this.render({fit:true});
    this.status(mode==='3d'?'O mesmo mapa, em 3D. Conteúdo e relações preservados.':'De volta à leitura 2D.');
  }
  setReading(grammar) {
    this.cancel();this.connection=null;this.focusIndex=this.mobile&&grammar==='territories'?0:-1;
    this.change('A mesma informação, em outra leitura.',p=>setReading(p,grammar),{fit:true,animate:true});
  }
  setTool(tool) {
    this.tool=tool==='connect'?'connect':'move';this.connection=null;this.render();
    this.status(this.tool==='connect'?'Escolha a origem e depois o destino. Vale conectar ideias ou territórios.':'Arraste uma ideia ou o título de um território.');
  }
  browseGroup(delta) {
    this.cancel();const count=this.project.clusters.length;
    this.focusIndex=(this.focusIndex+1+delta+(count+1))%(count+1)-1;
    this.render({fit:true});
  }
  activate(endpoint) {
    if(!getEntity(this.project,endpoint.type,endpoint.id))return;
    if(this.tool==='connect'&&['hex','cluster'].includes(endpoint.type)) {
      if(!this.connection){this.connection=endpoint;this.render();this.status('Origem escolhida. Agora selecione o destino.');return;}
      if(endpoint.type===this.connection.type&&endpoint.id===this.connection.id){this.status('Escolha um destino diferente da origem.');return;}
      const from=this.connection;
      if(this.project.relations.some(r=>r.from.id===from.id&&r.from.type===from.type&&r.to.id===endpoint.id&&r.to.type===endpoint.type)) {
        this.status('Essa conexão já existe. Abra a linha para ler ou alterar o rótulo.'); return;
      }
      this.connection=null;this.tool='move';
      this.change('Conexão criada. Clique na linha para nomear a relação.',p=>createRelation(p,from,endpoint,'curve','relaciona-se com'));
      return;
    }
    this.selection=endpoint;this.render();this.emit('open',{endpoint});
  }
  world(event) {
    const r=this.surface.getBoundingClientRect();
    const pt={x:(event.clientX-r.left-r.width/2-this.camera.x)/this.camera.zoom,y:(event.clientY-r.top-r.height/2-this.camera.y)/this.camera.zoom};
    return this.mode==='3d'?unproject3D(pt):pt;
  }
  pointerDown(event) {
    if(event.button!==0||event.target.closest('button'))return;
    if(event.pointerType==='touch'&&!this.touchEditing)return;
    if(this.drag){this.cancel();return;}
    const entity=event.target.closest('[data-entity]');
    const endpoint=entity?{type:entity.dataset.entity,id:entity.dataset.id}:null;
    const ids=endpoint?.type==='hex'?[endpoint.id]:endpoint?.type==='cluster'?members(this.project,endpoint.id).map(n=>n.id):[];
    this.drag={pointer:event.pointerId,endpoint,ids,start:this.world(event),x:event.clientX,y:event.clientY,camera:{...this.camera},moved:false};
    this.surface.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  pointerMove(event) {
    const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag.moved=true;
    if(this.tool==='connect')return;
    if(!drag.ids.length) {
      this.camera.x=drag.camera.x+dx;this.camera.y=drag.camera.y+dy;this.updateCamera();return;
    }
    const current=this.world(event);drag.current=current;
    drag.delta=pixelToAxial(current.x-drag.start.x,current.y-drag.start.y);
    const delta=this.view.grammar==='axes'?{x:current.x-drag.start.x,y:current.y-drag.start.y}:axialToPixel(drag.delta.q,drag.delta.r);
    const projected=this.mode==='3d'?project3D(delta):delta;
    for(const id of drag.ids) this.svg.querySelector(`.hex-unit[data-id="${CSS.escape(id)}"]`)?.setAttribute('transform',`translate(${projected.x} ${projected.y})`);
    if(this.mode==='3d') {
      const r=this.surface.getBoundingClientRect();
      this.graphic?.draw(this.scene,{x:r.width/2+this.camera.x,y:r.height/2+this.camera.y,zoom:this.camera.zoom},r.width,r.height,drag.ids,{routes:this.routes,transient:{kind:'cells',ids:drag.ids,delta:drag.delta,startWorld:drag.start,currentWorld:current}});
    }
  }
  pointerUp(event) {
    const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;
    this.drag=null;this.ignoreClickUntil=performance.now()+300;
    if(this.surface.hasPointerCapture(event.pointerId))this.surface.releasePointerCapture(event.pointerId);
    if(!drag.moved){if(drag.endpoint)this.activate(drag.endpoint);return;}
    if(this.tool==='connect'){this.render();return;}
    if(!drag.ids.length)return;
    if(this.view.grammar==='axes') {
      const delta={x:(drag.current.x-drag.start.x)/1280,y:-(drag.current.y-drag.start.y)/780};
      this.change('Posição alterada. Desfazer está disponível.',p=>drag.ids.forEach(id=>{
        const pos=cellPosition(p,id);moveOnAxes(p,id,pos.x+delta.x,pos.y+delta.y);
      }));
    } else if(drag.delta?.q||drag.delta?.r) {
      this.change(drag.ids.length>1?'Território movido. Suas conexões foram preservadas.':'Ideia movida. O pertencimento foi preservado.',p=>moveCells(p,drag.ids,drag.delta,{autoGroup:false}));
    }
    this.render();
  }
  cancel() {
    const drag=this.drag;this.drag=null;
    if(drag&&this.surface.hasPointerCapture(drag.pointer))this.surface.releasePointerCapture(drag.pointer);
    if(drag?.moved&&drag.ids.length===0)this.camera=drag.camera;
    if(drag)this.render();
  }
  key(event) {
    const el=event.target.closest('[data-entity]');
    if(event.key==='Escape'){this.cancel();this.connection=null;this.tool='move';this.render();return;}
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z') {event.preventDefault();event.shiftKey?this.store.redo():this.store.undo();return;}
    if((event.key==='Enter'||event.key===' ')&&el){event.preventDefault();this.activate({type:el.dataset.entity,id:el.dataset.id});return;}
    const directions={ArrowRight:{q:1,r:0},ArrowLeft:{q:-1,r:0},ArrowUp:{q:0,r:-1},ArrowDown:{q:0,r:1}};
    if(directions[event.key]&&el&&['hex','cluster'].includes(el.dataset.entity)) {
      event.preventDefault();
      const ids=el.dataset.entity==='hex'?[el.dataset.id]:members(this.project,el.dataset.id).map(n=>n.id);
      if(this.view.grammar==='axes') {
        const delta=directions[event.key];
        this.change('Posição alterada pelo teclado.',p=>ids.forEach(id=>{const pos=cellPosition(p,id);moveOnAxes(p,id,pos.x+delta.q*.05,pos.y-delta.r*.05);}));
      } else this.change('Posição alterada pelo teclado.',p=>moveCells(p,ids,directions[event.key],{autoGroup:false}));
    }
  }
  addNote(title,body='') {return this.change('Nova ideia acrescentada ao mapa.',p=>createNote(p,{title,body,summary:'Uma ideia acrescentada por você.',q:0,r:0}),{fit:true});}
  playAgent() {
    const added=this.change('Exemplo aplicado: uma ideia e uma conexão foram acrescentadas.',p=>addGuidedExample(p),{fit:true,animate:true});
    if(!added)this.status('Este exemplo já foi aplicado. Você pode desfazer ou continuar no editor.');
    return added;
  }
  setTouchEditing(enabled) {
    this.touchEditing=enabled;this.surface.classList.toggle('touch-editing',enabled);
    this.root.querySelector('[data-touch-edit]').setAttribute('aria-pressed',String(enabled));
    this.root.querySelector('[data-touch-edit]').textContent=enabled?'Terminar de mover':'Mover neste mapa';
    this.status(enabled?'Arraste dentro do mapa. Para rolar a página, use a área fora dele.':'Toque para ler. Deslize para continuar a página.');
  }
  setEmphasis(value) {this.root.dataset.emphasis=value;}
  dispose() {
    this.disposed=true;this.abort.abort();this.resize.disconnect();this.unsubscribe();this.graphic?.dispose();
    this.svg.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
  }
}
