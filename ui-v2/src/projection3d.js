import { clamp } from './util.js';
/** Orthographic camera: the model stays axial. All yaw/tilt values are transient UI state. */
export const CAMERA = { yaw: -.20, tilt: .82 };
export const CAMERA_PRESETS = { atlas: {yaw:-.20,tilt:.82}, table:{yaw:.24,tilt:1.04}, top:{yaw:0,tilt:.22} };
export const TILE_THICKNESS = 16;
export const TILE_RADIUS = 58.2;
export const TILE_TOP_RADIUS = 55.2;
export function setCamera3D(values) { if(Number.isFinite(values.yaw)) CAMERA.yaw=(((values.yaw+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2))-Math.PI; if(Number.isFinite(values.tilt)) CAMERA.tilt=clamp(values.tilt,.15,1.10); return {...CAMERA}; }
export function project3D(point,z=0) { const c=Math.cos(CAMERA.yaw),s=Math.sin(CAMERA.yaw),ct=Math.cos(CAMERA.tilt),st=Math.sin(CAMERA.tilt),x=point.x*c-point.y*s,y=point.x*s+point.y*c; return {x,y:y*ct-z*st,depth:y*st+z*ct}; }
export function unproject3D(point,z=0) { const y=(point.y+z*Math.sin(CAMERA.tilt))/Math.cos(CAMERA.tilt),c=Math.cos(CAMERA.yaw),s=Math.sin(CAMERA.yaw); return {x:point.x*c+y*s,y:-point.x*s+y*c}; }
export function heightDomain(scene) {
    const key=scene.view.preferences.heightField;
    const values=key?scene.cells.map(c=>c.fields?.[key]).filter(v=>typeof v==='number'&&Number.isFinite(v)):[];
    return {min:Math.min(0,...values),max:Math.max(1,...values)};
}
export function semanticHeight(scene,cell) {
    const key=scene.view.preferences.heightField;if(!key) return TILE_THICKNESS;
    scene.heightDomain ??= heightDomain(scene);
    const {min,max}=scene.heightDomain,n=cell.fields?.[key];
    return typeof n==='number'&&Number.isFinite(n)?TILE_THICKNESS+clamp((n-min)/(max-min||1),0,1)*76:TILE_THICKNESS;
}
export function relationHeight(scene,route,t) {
    const a=route.from.type==='hex'?semanticHeight(scene,scene.cellMap.get(route.from.id)):2.4;
    const b=route.to.type==='hex'?semanticHeight(scene,scene.cellMap.get(route.to.id)):2.4;
    if(route.effective==='edge') return Math.max(a,b)+.9;
    return a+(b-a)*t+Math.sin(t*Math.PI)*2+.8;
}
export function routePoint3D(scene,route,point,t) { return project3D(point,relationHeight(scene,route,t)); }

/** Projected solid silhouette, used only as the accessible DOM hit area. */
export function convexHull(points) {
    const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
    if(sorted.length<3)return sorted;
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const half=items=>{const out=[];for(const p of items){while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);}return out;};
    const lower=half(sorted),upper=half(sorted.slice().reverse());lower.pop();upper.pop();return lower.concat(upper);
}
