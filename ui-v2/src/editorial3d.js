import { hexPoints, bounds, overlap, inBox } from './geometry.js';
import { project3D, semanticHeight, relationHeight, TILE_TOP_RADIUS } from './projection3d.js';
import { measureLabel } from './label-fit.js';

/** Screen-plane editorial layout, independently recomputed as the camera turns.
 * It changes presentation only; never writes positions back to canonical data.
 */
export function editorial3D(scene, routes=[], focusGroup=null) {
    const cells=scene.cells.filter(c=>!focusGroup||c.clusterId===focusGroup).map(c=>({id:c.id,box:bounds(hexPoints(c.px,c.py,TILE_TOP_RADIUS).map(p=>project3D(p,semanticHeight(scene,c))),3)}));
    const annotations=(focusGroup?[]:scene.annotations).map(a=>{const p=project3D({x:a.x,y:a.y});return {x:p.x-12,y:p.y-10,width:a.width+24,height:a.box.height+20};});
    const used=[...annotations],titles=new Map(),labels=new Map();
    for(const t of scene.titles.filter(t=>!focusGroup||t.id===focusGroup)) {
        const g=scene.groupMap.get(t.id),box=bounds(g.cells.flatMap(c=>hexPoints(c.px,c.py).map(p=>project3D(p,semanticHeight(scene,c))))),w=measureLabel(t.title,32)+35,h=51;
        const manual=scene.view.clusterStyles[t.id]?.title;
        const original=project3D({x:t.x,y:t.y});
        let best=null;
        const candidates=manual?[{x:original.x,y:original.y}]:[0,18,42,74,108,146].flatMap(d=>[{x:box.x+(box.width-w)/2,y:box.y-22-d},{x:box.x,y:box.y-22-d}]).concat([{x:box.x-w-25,y:box.y+30},{x:box.x+box.width+25,y:box.y+30},{x:box.x+(box.width-w)/2,y:box.y+box.height+54}]);
        for(let i=0;i<candidates.length;i++) {
            const pt=candidates[i],r={x:pt.x-5,y:pt.y-35,width:w+10,height:h};
            let cost=cells.filter(c=>overlap(c.box,r,8)).length*10000+used.filter(b=>overlap(b,r,10)).length*10000+i*4;
            for(const route of routes)for(let j=0;j<route.points.length;j+=4)if(inBox(project3D(route.points[j],relationHeight(scene,route,j/(route.points.length-1||1))),r,4))cost+=8;
            if(!best||cost<best.cost)best={...pt,box:r,cost};
        }
        titles.set(t.id,best);used.push(best.box);
    }
    for(const r of routes) {
        if(!r.label)continue;
        const origin=project3D(r.labelPoint,relationHeight(scene,r,.5)),width=Math.min(360,measureLabel(r.label,12)+20),height=25;
        let best=null;
        for(const dx of [0,-24,24,-50,50])for(const dy of [0,-22,22,-42,42,-65,65]) {
            const p={x:origin.x+dx,y:origin.y+dy},box={x:p.x-width/2,y:p.y-13,width,height};
            const cost=cells.filter(c=>overlap(c.box,box,5)).length*1000+used.filter(b=>overlap(b,box,5)).length*1000+Math.hypot(dx,dy);
            if(!best||cost<best.cost)best={...p,box,cost,width};
        }
        labels.set(r.id,best);used.push(best.box);
    }
    return {titles,labels,cells,annotations};
}
export function projectedSceneBounds(scene, routes=[]) {
    const editorial=editorial3D(scene,routes);
    const points=scene.cells.flatMap(c=>[0,semanticHeight(scene,c)].flatMap(z=>hexPoints(c.px,c.py).map(p=>project3D(p,z))));
    for(const b of [...editorial.titles.values()].map(t=>t.box).concat(editorial.annotations))points.push({x:b.x,y:b.y},{x:b.x+b.width,y:b.y+b.height});
    if(scene.view.grammar==='axes')for(const p of [{x:-750,y:-500},{x:750,y:510},{x:-750,y:510},{x:750,y:-500}])points.push(project3D(p));
    return bounds(points,40);
}
