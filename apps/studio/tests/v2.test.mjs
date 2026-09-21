import test from 'node:test';
import assert from 'node:assert/strict';
import { demoProject } from '../src/demo.js';
import { emptyProject, createNote, activeView, createRelation, duplicateView, validateProject, getNote } from '../src/core.js';
import { prepareScene, hexPoints, routeRelations, overlap, bounds } from '../src/geometry.js';
import { sceneSVG, exportSVG } from '../src/svg.js';
import { exportJSON, importJSON, projectFiles, readProjectFiles } from '../src/files.js';
import { fitTitle, measureLabel, pointInConvex } from '../src/label-fit.js';
import { CAMERA, CAMERA_PRESETS, project3D, unproject3D, setCamera3D, semanticHeight, relationHeight, convexHull, TILE_THICKNESS, TILE_TOP_RADIUS } from '../src/projection3d.js';
import { editorial3D, projectedSceneBounds } from '../src/editorial3d.js';
const round=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const normalize=s=>s.trim().replace(/\s+/g,' ');
const poly=hexPoints(0,0,59);
const restore=()=>setCamera3D(CAMERA_PRESETS.atlas);
const titles=['Direitos decisórios','Interoperabilidade','Uma hipótese de trabalho realmente longa, com condições materiais e critérios de investigação explícitos','Mudar as estruturas sem substituir as pessoas pela abstração de uma equipe idealizada: uma nota de campo','Água, memória e ação: condições de participação, decisão e revisão coletiva'];

test('V2: complete titles shrink without clipping, abbreviating or introducing ellipsis',()=>{
 for(const title of titles){const l=fitTitle(title,poly);assert.equal(normalize(l.lines.join(' ')),normalize(title));assert.ok(l.fontSize>0&&l.fontSize<=18.5);assert.ok(l.lines.length*l.lineHeight<=l.height+.01);}
 assert.ok(fitTitle(titles[3],poly).fontSize<fitTitle('Mandatos',poly).fontSize);
});
test('V2: exceptionally long unbroken source titles still fit rather than overflow',()=>{
 const title='Conhecimento'.repeat(450),l=fitTitle(title,poly);assert.equal(l.lines.join(' '),title);assert.ok(measureLabel(title,l.fontSize)<=l.width+.01);
});
test('V2: padding really excludes a point lying exactly on a hex edge',()=>{
 assert.equal(pointInConvex(poly[0],poly),true);assert.equal(pointInConvex(poly[0],poly,1),false);assert.equal(pointInConvex({x:0,y:0},poly,5),true);
});
test('V2: custom text measurers are not polluted by the browser/server cache',()=>{
 const a=fitTitle('Tamanho proporcional',poly,{measure:(t,s)=>t.length*s}),b=fitTitle('Tamanho proporcional',poly,{measure:(t,s)=>t.length*s*.45});assert.ok(a.fontSize<b.fontSize);
});
test('V2: every title line fits the projected top face at 45 camera orientations',()=>{
 for(const yaw of [-2.6,-1.8,-1,-.2,0,.25,.9,1.6,2.5])for(const tilt of [.15,.45,.82,1.04,1.1]){
  setCamera3D({yaw,tilt});const shape=hexPoints(0,0,TILE_TOP_RADIUS).map(p=>project3D(p));
  for(const title of titles){const l=fitTitle(title,shape,{cache:false});
   for(let i=0;i<l.lines.length;i++){const w=measureLabel(l.lines[i],l.fontSize)/2,y=l.baseline+i*l.lineHeight;
    for(const x of [-w,w])for(const yy of [y-l.fontSize*.84,y+l.fontSize*.22])assert.ok(pointInConvex({x,y:yy},shape,1),`overflow at yaw=${yaw},tilt=${tilt}: ${title}`);
   }
  }
 }restore();
});
test('V2: media-and-text layouts preserve a safe area at steep tilt',()=>{
 setCamera3D(CAMERA_PRESETS.table);const shape=hexPoints(0,0,TILE_TOP_RADIUS).map(p=>project3D(p));
 for(const title of titles){const l=fitTitle(title,shape,{media:true});assert.equal(l.lines.join(' '),title);assert.ok(l.fontSize>0);for(const line of l.lines)assert.ok(measureLabel(line,l.fontSize)<=l.width+.01);}restore();
});
test('V2: camera yaw normalizes large positive/negative rotations and tilt is bounded',()=>{
 for(const yaw of [100,-100,Math.PI*40,-Math.PI*40]){setCamera3D({yaw,tilt:20});assert.ok(CAMERA.yaw>=-Math.PI&&CAMERA.yaw<Math.PI);assert.equal(CAMERA.tilt,1.1);setCamera3D({tilt:-3});assert.equal(CAMERA.tilt,.15);}
 const before={...CAMERA};setCamera3D({yaw:NaN,tilt:Infinity});assert.deepEqual(CAMERA,before);restore();
});
test('V2: projected points round-trip under rotations, inclinations and semantic heights',()=>{
 for(const yaw of [-2.8,-1.1,0,.8,2.4])for(const tilt of [.15,.82,1.1])for(const z of [0,16,57,92]){setCamera3D({yaw,tilt});const p={x:213.5,y:-87.2},q=unproject3D(project3D(p,z),z);round(q.x,p.x);round(q.y,p.y);}restore();
});
test('V2: uniform physical thickness does not encode random heights or cluster importance',()=>{
 const s=prepareScene(demoProject());assert.equal(TILE_THICKNESS,16);assert.ok(s.cells.every(c=>semanticHeight(s,c)===TILE_THICKNESS));
});
test('V2: only explicit numeric fields raise a tile, never empty strings or unknown values',()=>{
 const p=demoProject();activeView(p).preferences.heightField='potencial';const s=prepareScene(p);const c=s.cells[0];
 for(const value of [undefined,null,'','100',NaN])assert.equal(semanticHeight(s,{...c,fields:{potencial:value}}),16);
 assert.ok(semanticHeight(s,{...c,fields:{potencial:50}})>16);assert.equal(semanticHeight(s,{...c,fields:{potencial:100000}}),92);
});
test('V2: relation endpoints follow physical/semantic top surfaces; groups stay on the table',()=>{
 const s=prepareScene(demoProject()),cell=s.cells[0],r={from:{type:'hex',id:cell.id},to:{type:'cluster',id:s.groups[1].id},effective:'curve'};
 round(relationHeight(s,r,0),16.8);round(relationHeight(s,r,1),3.2);r.to=r.from;r.effective='edge';round(relationHeight(s,r,.5),16.9);
});
test('V2: the DOM solid silhouette contains both top and bottom for reliable side clicks',()=>{
 for(const preset of Object.values(CAMERA_PRESETS)){setCamera3D(preset);const points=[0,16].flatMap(z=>hexPoints(0,0,59).map(p=>project3D(p,z))),hull=convexHull(points);assert.ok(hull.length>=6);for(const p of points)assert.ok(pointInConvex(p,hull));}restore();
});
test('V2: no zoom threshold removes cell titles in the complete 2D editor',()=>{
 const s=prepareScene(demoProject());for(const zoom of [.14,.2,.39,.4,.8,1.5,3]){const html=sceneSVG(s,{zoom}).html;assert.equal((html.match(/class="hex-title"/g)||[]).length,30);assert.equal((html.match(/class="relation-label"/g)||[]).length,7);}
});
test('V2: 3D preserves all labels at a distance and all six semantic groups',()=>{
 const s=prepareScene(demoProject());for(const zoom of [.14,.39,1]){const html=sceneSVG(s,{projection:'3d',zoom}).html;assert.equal((html.match(/class="hex-title"/g)||[]).length,30);assert.equal((html.match(/class="cluster-heading /g)||[]).length,6);}
});
test('V2: a mobile focused territory removes unrelated labels from its assistive tree',()=>{
 const s=prepareScene(demoProject()),html=sceneSVG(s,{projection:'3d',focusGroup:'c-2'}).html;assert.equal((html.match(/class="hex-title"/g)||[]).length,5);assert.ok(!html.includes('data-entity="hex" data-id="n-1-1"'));
});
test('V2: a selected note survives territory focus as an accessible label',()=>{
 const s=prepareScene(demoProject()),html=sceneSVG(s,{projection:'3d',focusGroup:'c-2',selected:['n-1-1']}).html;assert.equal((html.match(/class="hex-title"/g)||[]).length,6);
});
test('V2: original relation identity/direction survives rendering and camera movement',()=>{
 const p=demoProject(),before=exportJSON(p),s=prepareScene(p);for(const preset of Object.values(CAMERA_PRESETS)){setCamera3D(preset);sceneSVG(s,{projection:'3d'});assert.equal(exportJSON(p),before);}restore();
});
test('V2: auto editorial headings do not overlap top faces at three camera presets',()=>{
 const s=prepareScene(demoProject());for(const preset of Object.values(CAMERA_PRESETS)){setCamera3D(preset);const e=editorial3D(s,routeRelations(s));for(const t of e.titles.values())for(const c of e.cells)assert.ok(!overlap(t.box,c.box,0),`heading collision at ${JSON.stringify(preset)}`);}restore();
});
test('V2: manual editorial headings remain manual instead of being overwritten by camera layout',()=>{
 const p=demoProject();activeView(p).clusterStyles['c-1']={title:{x:-500,y:-300}};const s=prepareScene(p),t=s.titles.find(t=>t.id==='c-1'),actual=editorial3D(s).titles.get('c-1'),expected=project3D(t);round(actual.x,expected.x);round(actual.y,expected.y);
});
test('V2: fitting includes physical tops, full labels and semantic heights',()=>{
 const p=demoProject();activeView(p).preferences.heightField='potencial';const s=prepareScene(p),b=projectedSceneBounds(s),poly=[{x:b.x,y:b.y},{x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height},{x:b.x,y:b.y+b.height}];for(const c of s.cells)for(const v of hexPoints(c.px,c.py))assert.ok(pointInConvex(project3D(v,semanticHeight(s,c)),poly));
});
test('V2: hostile titles stay escaped in visible SVG text and remain intact in JSON',()=>{
 const p=emptyProject();createNote(p,{title:'<img src=x onerror=alert(1)> & "teste"',body:'## Seguro',q:0,r:0});const out=exportSVG(p);assert.ok(!out.includes('<img '));assert.ok(out.includes('&lt;img'));assert.equal(importJSON(exportJSON(p)).notes[0].title,p.notes[0].title);
});
test('V2: portable SVG uses the same adaptive complete-title contract',()=>{
 const p=emptyProject();createNote(p,{title:titles[3],q:0,r:0});const svg=exportSVG(p),visible=[...svg.matchAll(/<tspan[^>]*>(.*?)<\/tspan>/g)].map(m=>m[1]).join(' ');assert.equal(visible,titles[3]);assert.ok(!svg.includes('…'));
});
test('V2: notes, memberships, views and Markdown are unchanged by every visual projection',()=>{
 const p=demoProject(),before=exportJSON(p),files=projectFiles(p);for(const projection of ['2d','3d'])for(const preset of Object.values(CAMERA_PRESETS)){setCamera3D(preset);sceneSVG(prepareScene(p),{projection});}assert.equal(exportJSON(p),before);assert.deepEqual(projectFiles(p),files);assert.deepEqual(validateProject(p),[]);restore();
});
