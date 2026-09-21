import { HEX, hexPoints, axialToPixel } from './geometry.js';
import { CAMERA, project3D, unproject3D, semanticHeight, TILE_THICKNESS, TILE_RADIUS, TILE_TOP_RADIUS, relationHeight } from './projection3d.js';
export { CAMERA, project3D, unproject3D, semanticHeight } from './projection3d.js';

const rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const mix = (a,b,t) => a.map((v,i)=>v*(1-t)+b[i]*t);
const IVORY = rgb('#FFF9EC'), OAT = rgb('#F4EFE5'), INK = rgb('#686156'), BLUE = rgb('#327FCE');
const normalize = v => { const l=Math.hypot(...v)||1;return v.map(n=>n/l); };
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((n,i)=>n-b[i]);
const LIGHT=normalize([-.65,-.55,1.45]);
const LR=normalize(cross([0,1,0],LIGHT)), LU=normalize(cross(LIGHT,LR));

class MeshBuilder {
    constructor() { this.vertices=[]; }
    triangle(a,b,c,color,kind=0,normal=null) {
        const n=normal||normalize(cross(sub(b,a),sub(c,a)));
        for(const p of [a,b,c]) this.vertices.push(...p,...n,...color,kind);
    }
    quad(a,b,c,d,color,kind=0) { this.triangle(a,b,c,color,kind);this.triangle(a,c,d,color,kind); }
    cap(x,y,r,z,color,kind=0) { const pts=hexPoints(x,y,r);for(let i=0;i<6;i++)this.triangle([x,y,z],[pts[i].x,pts[i].y,z],[pts[(i+1)%6].x,pts[(i+1)%6].y,z],color,kind,[0,0,1]); }
    ring(x,y,r1,z1,r2,z2,color,kind=0) { const p=hexPoints(x,y,r1),q=hexPoints(x,y,r2);for(let i=0;i<6;i++){const j=(i+1)%6;this.quad([p[i].x,p[i].y,z1],[p[j].x,p[j].y,z1],[q[j].x,q[j].y,z2],[q[i].x,q[i].y,z2],color,kind);} }
    line(a,b,r,color,kind=0) {
        const direction=normalize(sub(b,a)),side=normalize(cross(direction,Math.abs(direction[2])>.9?[1,0,0]:[0,0,1])),up=cross(side,direction),sides=6;
        for(let i=0;i<sides;i++) {
            const p=i/sides*Math.PI*2,q=(i+1)/sides*Math.PI*2;
            const off=t=>side.map((n,j)=>(n*Math.cos(t)+up[j]*Math.sin(t))*r);
            const o=off(p),v=off(q),add=(p,o)=>p.map((n,j)=>n+o[j]);
            this.quad(add(a,o),add(b,o),add(b,v),add(a,v),color,kind);
        }
    }
    arrow(a,b,size,color) {
        const dir=normalize(sub(b,a)),side=normalize(cross(dir,[0,0,1]));
        const base=b.map((n,i)=>n-dir[i]*size);
        const left=base.map((n,i)=>n+side[i]*size*.42),right=base.map((n,i)=>n-side[i]*size*.42),top=base.map((n,i)=>n+(i===2?1.8:0));
        this.triangle(b,right,left,color);this.triangle(b,left,top,color);this.triangle(b,top,right,color);
    }
    tile(cell,height,{selected=false,preview=false,invalid=false,simple=false}={}) {
        const x=cell.px,y=cell.py,base=preview?mix(invalid?rgb('#B76A48'):BLUE,IVORY,.40):rgb(cell.appearance.color);
        const top=base,side=mix(base,INK,.16),binding=mix(base,INK,.32);
        if(simple&&!selected&&!preview){
            this.ring(x,y,TILE_RADIUS,1,TILE_RADIUS,height-1.5,side,2);
            this.ring(x,y,TILE_RADIUS,height-1.5,TILE_TOP_RADIUS,height,top,0);
            this.cap(x,y,TILE_TOP_RADIUS,height,top,0);return;
        }
        this.ring(x,y,TILE_RADIUS-2,1,TILE_RADIUS,2.4,binding,2);
        this.ring(x,y,TILE_RADIUS,2.4,TILE_RADIUS,4.1,binding,2);
        this.ring(x,y,TILE_RADIUS,4.1,TILE_RADIUS-.3,4.7,mix(base,IVORY,.08),2);
        this.ring(x,y,TILE_RADIUS-.3,4.7,TILE_RADIUS-.3,height-2.5,side,2);
        this.ring(x,y,TILE_RADIUS-.3,height-2.5,TILE_RADIUS-.9,height-1.2,mix(base,IVORY,.49),0);
        this.ring(x,y,TILE_RADIUS-.9,height-1.2,TILE_TOP_RADIUS,height,mix(base,IVORY,.06),0);
        this.cap(x,y,TILE_TOP_RADIUS,height,top,0);
        // A satin inset and a fine printed perimeter: physical edges, not glow.
        this.ring(x,y,TILE_TOP_RADIUS-.15,height+.035,TILE_TOP_RADIUS-.72,height+.035,mix(base,IVORY,.84));
        this.ring(x,y,TILE_TOP_RADIUS-3.5,height+.045,TILE_TOP_RADIUS-3.83,height+.045,mix(base,IVORY,.33));
        if(selected||preview) {
            this.ring(x,y,TILE_TOP_RADIUS-.8,height+.15,TILE_TOP_RADIUS-2.7,height+.15,BLUE,3);
            this.ring(x,y,TILE_RADIUS+1.5,.55,TILE_RADIUS+3.4,.55,mix(BLUE,OAT,.30),3);
        }
    }
    data() { return new Float32Array(this.vertices); }
}

const VERTEX = `
attribute vec3 a_pos; attribute vec3 a_normal; attribute vec3 a_color; attribute float a_kind;
uniform vec2 u_size; uniform vec3 u_camera; uniform vec4 u_angles; uniform vec2 u_depth;
uniform mat4 u_lightMatrix; uniform float u_shadowPass;
varying vec3 v_normal; varying vec3 v_color; varying vec3 v_world; varying vec4 v_light; varying float v_kind;
void main(){
 v_normal=a_normal;v_color=a_color;v_world=a_pos;v_kind=a_kind;v_light=u_lightMatrix*vec4(a_pos,1.0);
 float x=a_pos.x*u_angles.x-a_pos.y*u_angles.y;
 float y=a_pos.x*u_angles.y+a_pos.y*u_angles.x;
 float z=y*u_angles.w+a_pos.z*u_angles.z;
 vec2 p=vec2(x,y*u_angles.z-a_pos.z*u_angles.w)*u_camera.z+u_camera.xy;
 vec2 clip=p/u_size*2.0-1.0;
 gl_Position=u_shadowPass>.5?v_light:vec4(clip.x,-clip.y,-(z-u_depth.x)/u_depth.y,1.0);
}`;
const FRAGMENT = `
precision highp float;
varying vec3 v_normal; varying vec3 v_color; varying vec3 v_world; varying vec4 v_light; varying float v_kind;
uniform sampler2D u_shadow; uniform float u_shadowPass; uniform float u_shadowTexel; uniform float u_shadows; uniform vec3 u_eye;
vec4 pack(float d){vec4 r=fract(d*vec4(1.0,255.0,65025.0,16581375.0));r-=r.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0);return r;}
float unpack(vec4 d){return dot(d,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
float noise(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float softShadow(vec3 normal){
 if(u_shadows<.5)return 1.0;
 vec3 p=v_light.xyz*.5+.5;
 if(p.x<=.0||p.y<=.0||p.x>=1.0||p.y>=1.0||p.z>=1.0)return 1.0;
 float bias=.00035+(.0005*(1.0-max(dot(normal,normalize(vec3(-.65,-.55,1.45))),0.0)));
 float sum=0.0;
 for(int x=-2;x<=2;x++){for(int y=-2;y<=2;y++){
  float d=unpack(texture2D(u_shadow,p.xy+vec2(float(x),float(y))*u_shadowTexel));
  sum+=p.z-bias>d?.48:1.0;
 }} return sum/25.0;
}
void main(){
 if(u_shadowPass>.5){gl_FragColor=pack(gl_FragCoord.z);return;}
 vec3 n=normalize(v_normal),light=normalize(vec3(-.65,-.55,1.45));
 float grain=noise(floor(v_world.xy*3.4))-.5;
 float fibre=sin(v_world.x*3.2+sin(v_world.y*.7)*.28)*.0015;
 float shadow=softShadow(n),lambert=max(dot(n,light),0.0);
 float ambient=.53+.19*max(n.z,0.0);
 float diffuse=.40*lambert*shadow;
 vec3 albedo=pow(v_color,vec3(2.2));
 float spec=pow(max(dot(n,normalize(light+u_eye)),0.0),28.0)*.020*shadow;
 vec3 outColor=albedo*(ambient+diffuse)+vec3(spec);
 if(v_kind>1.5&&v_kind<2.5){
  float lines=pow(abs(sin(v_world.z*2.85)),16.0);outColor*=1.0-lines*.035;
 }
 vec3 srgb=pow(max(outColor,vec3(0.0)),vec3(1.0/2.2));
 srgb+=grain*(v_kind>.5&&v_kind<1.5?.007:.011)+fibre;
 if(v_kind>2.5)srgb=v_color*.99;
 gl_FragColor=vec4(srgb,1.0);
}`;

function lightMatrix(scene) {
    const b=scene.box,c=[b.x+b.width/2,b.y+b.height/2,0], span=Math.max(b.width,b.height,500)+500;
    // World→light orthographic matrix. The shadow camera does not rotate with the reader.
    const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0),r=LR.map(n=>n*2/span),u=LU.map(n=>n*2/span),f=LIGHT.map(n=>-n/(span*1.5));
    return new Float32Array([r[0],u[0],f[0],0,r[1],u[1],f[1],0,r[2],u[2],f[2],0,-dot(r,c),-dot(u,c),-dot(f,c),1]);
}

/** A true 3D mesh renderer: world-space vertices, normals, depth, an orthographic
 * camera, bevels and a second render pass for real shadows. No external assets.
 * SVG/DOM remains the interaction and reading surface; GL never owns the data.
 */
export class WebGLSurface {
    constructor(canvas,onFailure) {
        this.canvas=canvas;this.onFailure=onFailure;this.failed=false;this.buffers=[];this.meshKey=null;this.frameCount=0;
        this.onLost=e=>{e.preventDefault();this.fail('O contexto 3D foi perdido. Voltamos ao 2D com seu mapa, seleção e histórico preservados.');};
        canvas.addEventListener('webglcontextlost',this.onLost);
        try {
            const gl=this.gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,preserveDrawingBuffer:true,powerPreference:'default'});
            if(!gl)throw Error('WebGL não está disponível neste navegador.');
            const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));return shader;};
            const vs=compile(gl.VERTEX_SHADER,VERTEX),fs=compile(gl.FRAGMENT_SHADER,FRAGMENT);
            this.program=gl.createProgram();gl.attachShader(this.program,vs);gl.attachShader(this.program,fs);gl.linkProgram(this.program);gl.deleteShader(vs);gl.deleteShader(fs);
            if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
            this.attributes=Object.fromEntries(['pos','normal','color','kind'].map(n=>[n,gl.getAttribLocation(this.program,'a_'+n)]));
            this.uniforms=Object.fromEntries(['size','camera','angles','depth','lightMatrix','shadowPass','shadowTexel','shadows','eye','shadow'].map(n=>[n,gl.getUniformLocation(this.program,'u_'+n)]));
            this.shadowSize=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE));
            this.shadowTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,this.shadowSize,this.shadowSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            this.depthBuffer=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.depthBuffer);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,this.shadowSize,this.shadowSize);
            this.shadowFrame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFrame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.shadowTexture,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depthBuffer);
            if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Não foi possível preparar as sombras do 3D.');
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            this.info={renderer:gl.getParameter(gl.RENDERER),version:gl.getParameter(gl.VERSION),shadowMap:this.shadowSize,drawCalls:0,triangles:0};
        } catch(error) { this.fail(error.message+' A edição 2D continua disponível.'); }
    }
    fail(message) {if(this.failed)return;this.failed=true;queueMicrotask(()=>this.onFailure(message));}
    upload(builder) {const gl=this.gl,buffer=gl.createBuffer(),data=builder.data();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);this.buffers.push(buffer);return {buffer,count:data.length/10};}
    bind(mesh) {const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);for(const [name,size,offset] of [['pos',3,0],['normal',3,12],['color',3,24],['kind',1,36]]){const loc=this.attributes[name];gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,40,offset);}gl.drawArrays(gl.TRIANGLES,0,mesh.count);this.info.drawCalls++;}
    rebuild(scene,routes,selected,options) {
        const gl=this.gl;for(const b of this.buffers)gl.deleteBuffer(b);this.buffers=[];
        const floor=new MeshBuilder(),tiles=new MeshBuilder(),lines=new MeshBuilder();
        const b=scene.box,margin=Math.max(10000,b.width+b.height);
        floor.quad([b.x-margin,b.y-margin,-.2],[b.x+b.width+margin,b.y-margin,-.2],[b.x+b.width+margin,b.y+b.height+margin,-.2],[b.x-margin,b.y+b.height+margin,-.2],OAT,1);
        if(scene.view.preferences.hulls&&scene.view.grammar!=='axes') {
            for(const g of scene.groups) {
                const tint=mix(rgb(g.color),OAT,.89);
                for(const c of g.cells)floor.cap(c.px,c.py,HEX+5,.05,tint,1);
                for(const loop of g.loops)for(let i=0;i<loop.outline.length;i++){
                    const p=loop.outline[i],q=loop.outline[(i+1)%loop.outline.length];
                    floor.line([p.x,p.y,.18],[q.x,q.y,.18],.38,mix(rgb(g.color),OAT,.32),1);
                }
            }
        }
        const selectedSet=new Set(selected);if(options.selection?.type==='cluster')for(const c of scene.cells)if(c.clusterId===options.selection.id)selectedSet.add(c.id);
        for(const c of scene.cells) {
            const distant=options.focusGroup&&c.clusterId!==options.focusGroup&&!selectedSet.has(c.id);
            const cell=distant?{...c,appearance:{...c.appearance,color:'#D8D3C9'}}:c;
            tiles.tile(cell,semanticHeight(scene,c),{selected:selectedSet.has(c.id)||options.connection?.id===c.id,simple:options.lod===0&&c.clusterId!==options.focusGroup});
        }
        const d=options.transient;
        if(d?.kind==='cells')for(const id of d.ids||[]) {
            const c=scene.cellMap.get(id);if(!c)continue;
            const pt=scene.view.grammar==='axes'?{x:c.px+d.currentWorld.x-d.startWorld.x,y:c.py+d.currentWorld.y-d.startWorld.y}:axialToPixel(c.q+(d.delta?.q||0),c.r+(d.delta?.r||0));
            if(Math.hypot(pt.x-c.px,pt.y-c.py)>.1)tiles.tile({...c,px:pt.x,py:pt.y},semanticHeight(scene,c),{preview:true,invalid:options.invalid});
        }
        if(scene.view.preferences.relations)for(const r of routes) {
            const color=options.selection?.type==='relation'&&options.selection.id===r.id?BLUE:INK;
            const radius=color===BLUE?1.25:.85;
            const points=r.points.map((p,i)=>[p.x,p.y,relationHeight(scene,r,i/(r.points.length-1||1))]);
            for(let i=1;i<points.length;i++)lines.line(points[i-1],points[i],r.effective==='edge'?2.1:radius,color,3);
            if(r.effective==='edge'&&r.direction){
                const a=[r.direction.a.x,r.direction.a.y,relationHeight(scene,r,.5)+1],bb=[r.direction.b.x,r.direction.b.y,relationHeight(scene,r,.5)+1];lines.line(a,bb,.85,color,3);lines.arrow(a,bb,8,color);
            }else if(points.length>1)lines.arrow(points[points.length-2],points[points.length-1],10,color);
        }
        this.floor=this.upload(floor);this.tiles=this.upload(tiles);this.lines=this.upload(lines);this.light=lightMatrix(scene);this.shadowDirty=true;
        this.info.triangles=(this.floor.count+this.tiles.count+this.lines.count)/3;
    }
    draw(scene,camera,width,height,selectedIds=[],options={}) {
        if(this.failed||!this.gl||!width||!height)return;
        try {
            const gl=this.gl,u=this.uniforms,dpr=Math.min(window.devicePixelRatio||1,1.75);
            if(this.canvas.width!==Math.round(width*dpr)||this.canvas.height!==Math.round(height*dpr)) {this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);this.canvas.style.width=width+'px';this.canvas.style.height=height+'px';}
            const lod=scene.cells.length>500&&camera.zoom<.4?0:2;options={...options,lod};this.info.detail=lod===0?'simplified unselected tiles':'full';
            const key=JSON.stringify([scene.view.id,lod,selectedIds,options.selection,options.connection,options.focusGroup,options.transient?.kind,options.transient?.ids,options.transient?.delta,options.invalid,scene.view.grammar==='axes'?options.transient?.currentWorld:null,options.routes?.map(r=>[r.id,r.bend,r.effective])]);
            if(this.source!==scene.project||key!==this.meshKey){this.rebuild(scene,options.routes||[],selectedIds,options);this.source=scene.project;this.meshKey=key;}
            gl.useProgram(this.program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.uniformMatrix4fv(u.lightMatrix,false,this.light);gl.uniform1f(u.shadowTexel,1/this.shadowSize);
            this.info.drawCalls=0;
            gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
            if(this.shadowDirty){
                gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFrame);gl.viewport(0,0,this.shadowSize,this.shadowSize);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(u.shadowPass,1);this.bind(this.tiles);this.bind(this.lines);this.shadowDirty=false;
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clearColor(...OAT,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(u.shadowPass,0);
            gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);gl.uniform1i(u.shadow,0);gl.uniform1f(u.shadows,options.shadows===false?0:1);
            gl.uniform2f(u.size,width,height);gl.uniform3f(u.camera,camera.x,camera.y,camera.zoom);gl.uniform4f(u.angles,Math.cos(CAMERA.yaw),Math.sin(CAMERA.yaw),Math.cos(CAMERA.tilt),Math.sin(CAMERA.tilt));
            const center=project3D({x:scene.box.x+scene.box.width/2,y:scene.box.y+scene.box.height/2});gl.uniform2f(u.depth,center.depth,Math.max(10000,scene.box.width+scene.box.height+2000));gl.uniform3f(u.eye,Math.sin(CAMERA.yaw)*Math.sin(CAMERA.tilt),Math.cos(CAMERA.yaw)*Math.sin(CAMERA.tilt),Math.cos(CAMERA.tilt));
            this.bind(this.floor);this.bind(this.tiles);this.bind(this.lines);this.frameCount++;
            const error=gl.getError();if(error!==gl.NO_ERROR&&error!==gl.CONTEXT_LOST_WEBGL)this.fail('A renderização 3D foi interrompida com segurança (código '+error+'). Seu mapa permanece no editor 2D.');
        }catch(error){this.fail('O 3D encontrou uma falha: '+error.message+'. Voltamos ao 2D sem alterar o mapa.');}
    }
    forceContextLossForQA() {
        const extension=this.gl?.getExtension('WEBGL_lose_context');
        if(!extension)return false;
        extension.loseContext();
        return true;
    }
    dispose() {
        this.canvas.removeEventListener('webglcontextlost',this.onLost);
        if(this.gl){const g=this.gl;for(const b of this.buffers)g.deleteBuffer(b);if(this.program)g.deleteProgram(this.program);if(this.shadowTexture)g.deleteTexture(this.shadowTexture);if(this.shadowFrame)g.deleteFramebuffer(this.shadowFrame);if(this.depthBuffer)g.deleteRenderbuffer(this.depthBuffer);}
        this.buffers=[];this.gl=null;
    }
}
