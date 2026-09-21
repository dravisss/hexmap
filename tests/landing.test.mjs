import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createExample, EXAMPLES, setReading, addGuidedExample } from '../apps/landing/content.js';
import { namespaceSVG, prepareLandingSVG } from '../apps/landing/markup.js';
import { assertProject, Store, activeView, moveCells } from '../apps/studio/src/core.js';
import { exportJSON, importJSON, exportBundle, importBundle, unzipFiles } from '../apps/studio/src/files.js';
import { SESSION_KEY, SessionStorage } from '../apps/studio/src/persistence.js';
import { saveLandingHandoff, readLandingHandoff, landingDraftId, landingScopedStorage } from '../apps/studio/src/landing-handoff.js';
import { pageCsp, hostedLanding } from '../collaboration/pages.js';
import { createServer } from '../collaboration/app.js';

const memory=()=>{const map=new Map();return {map,getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};};
const id='demo-0123456789abcdef';

for(const example of EXAMPLES)test(`landing example ${example.id}: deterministic, valid, portable`,async()=>{
  const p=createExample(example.id);
  assertProject(p);
  assert.equal(p.notes.length,12);assert.equal(p.clusters.length,3);assert.equal(p.relations.length,3);
  assert.deepEqual(p,createExample(example.id));
  const canonical=JSON.parse(exportJSON(p));
  assert.equal(canonical.schemaVersion,'1.0.0');
  assert.ok(canonical.hexagons.every(note=>note.bodyMarkdown.length>30));
  const roundTrip=importJSON(exportJSON(p));
  assert.equal(roundTrip.notes.length,p.notes.length);
  assert.deepEqual(roundTrip.notes.map(n=>n.body),p.notes.map(n=>n.body));
  const bundle=await importBundle(exportBundle(p));
  assert.equal(bundle.notes.length,p.notes.length);
  assert.deepEqual(bundle.notes.map(n=>n.body).sort(),p.notes.map(n=>n.body).sort());
});

test('readings share notes and preserve their own layouts',()=>{
  const p=createExample();const notes=structuredClone(p.notes);const original=structuredClone(activeView(p).positions);
  setReading(p,'mosaic');setReading(p,'axes');setReading(p,'territories');
  assert.deepEqual(p.notes,notes);assert.deepEqual(activeView(p).positions,original);
  assert.equal(p.views.length,3);assertProject(p);
  assert.throws(()=>setReading(p,'unknown'));
});

test('guided agent action is idempotent, explicitly documented and undoable',()=>{
  const store=new Store(createExample());
  store.commit('Example',p=>addGuidedExample(p));
  assert.equal(store.project.notes.length,13);
  assert.match(store.project.notes.at(-1).body,/Nenhum modelo de IA foi chamado/);
  store.commit('Repeat',p=>addGuidedExample(p));
  assert.equal(store.past.length,1);assert.equal(store.project.relations.length,4);
  store.undo();assert.equal(store.project.notes.length,12);
  store.redo();assert.equal(store.project.notes.length,13);
});

test('collisions fail atomically through the same editor Store',()=>{
  const store=new Store(createExample());const initial=structuredClone(store.project);
  assert.throws(()=>store.commit('Collision',p=>moveCells(p,[p.notes[0].id],{q:1,r:0},{autoGroup:false})),/ocupado/);
  assert.deepEqual(store.project,initial);assert.equal(store.past.length,0);
});

test('handoff uses canonical data and isolates existing editor drafts',()=>{
  const storage=memory();storage.setItem(SESSION_KEY,'old private draft');
  saveLandingHandoff(storage,createExample(),id,1000);
  const restored=readLandingHandoff(storage,id,1100);assert.equal(restored.notes.length,12);
  const scoped=new SessionStorage(landingScopedStorage(storage,id));
  scoped.save(restored,'landing');assert.equal(scoped.inspect().kind,'recoverable');
  assert.equal(storage.getItem(SESSION_KEY),'old private draft');
  scoped.discard();assert.equal(storage.getItem(SESSION_KEY),'old private draft');
  assert.equal(landingDraftId(`?landing=${id}`),id);
  assert.equal(landingDraftId('?landing=../../../secrets'),null);
});

test('invalid, stale and oversized handoffs fail closed',()=>{
  const storage=memory();
  assert.equal(readLandingHandoff(storage,'bad'),null);
  assert.throws(()=>saveLandingHandoff(storage,createExample(),'bad'));
  saveLandingHandoff(storage,createExample(),id,1000);
  assert.throws(()=>readLandingHandoff(storage,id,1000+86400001),/expirou/);
  storage.setItem(`hexmap.landing.handoff.${id}`,'{bad');
  assert.throws(()=>readLandingHandoff(storage,id),/lida/);
  storage.setItem(`hexmap.landing.handoff.${id}`,'x'.repeat(2*1024*1024+1));
  assert.throws(()=>readLandingHandoff(storage,id),/limite/);
});

test('inline SVG snapshots cannot leak IDs or global styles',()=>{
  const sample='<svg aria-labelledby="title desc"><title id="title">Title</title><desc id="desc">Description</desc><style>a{color:red}</style><defs><marker id="a"></marker></defs><path marker-end="url(#a)"/><text style="font-size:18.25px;letter-spacing:0">Text</text></svg>';
  const result=namespaceSVG(sample,'demo');
  assert.match(result,/id="demo-a"/);assert.match(result,/url\(#demo-a\)/);assert.match(result,/aria-labelledby="demo-title demo-desc"/);
  assert.doesNotMatch(result,/<style| style=/);assert.match(result,/font-size="18.25"/);
  assert.equal(prepareLandingSVG('safe'),'safe');
});

test('landing build includes content, offline fallbacks and hashable scripts',()=>{
  const html=fs.readFileSync(new URL('../artifacts/web/landing.html',import.meta.url),'utf8');
  assert.ok(Buffer.byteLength(html)<1.5*1024*1024);
  assert.match(html,/Pense com/);assert.match(html,/Exemplo guiado/);assert.match(html,/Ravi Resck/);
  assert.match(html,/<noscript>/);
  assert.doesNotMatch(html,/<script\b[^>]*src=/i);
  const hosted=hostedLanding(html);assert.match(hosted,/data-service="hosted"/);
  const csp=pageCsp(hosted);
  assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/);assert.match(csp,/connect-src 'none'/);
  for(const match of hosted.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/gi))assert.ok(csp.includes(createHash('sha256').update(match[2]).digest('base64')));
});

test('public source download includes the landing and excludes private runtime data',async()=>{
  const files=await unzipFiles(new Uint8Array(fs.readFileSync(new URL('../artifacts/web/hexmap-source.zip',import.meta.url))));
  assert.ok(files.has('LICENSE'));assert.ok(files.has('apps/landing/main.js'));assert.ok(files.has('apps/studio/src/core.js'));assert.ok(files.has('collaboration/app.js'));
  for(const name of files.keys())assert.doesNotMatch(name,/(?:^|\/)(?:\.git|\.runtime|node_modules)(?:\/|$)|\.sqlite$|\.env$/);
});

test('hosted routing separates landing, editor, rooms and public source',async t=>{
  const app=await createServer({secureCookies:false});t.after(()=>app.close());
  const landing=await app.inject({method:'GET',url:'/'});
  assert.equal(landing.statusCode,200);assert.match(landing.body,/data-service="hosted"/);
  assert.match(landing.headers['content-security-policy'],/connect-src 'none'/);
  for(const url of ['/app','/app/','/index.html','/preview-inline.html','/salas/nova']){
    const editor=await app.inject({method:'GET',url});assert.equal(editor.statusCode,200);assert.match(editor.body,/<div id="app"><\/div>/);
  }
  const source=await app.inject({method:'GET',url:'/hexmap-source.zip'});
  assert.equal(source.statusCode,200);assert.match(source.headers['content-type'],/application\/zip/);
  assert.equal(source.rawPayload.subarray(0,2).toString(),'PK');
  const blocked=await app.inject({method:'GET',url:'/landing/not-a-route'});assert.equal(blocked.statusCode,404);
});
