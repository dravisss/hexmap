import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'hexmap-cli-'));
const cli=path.resolve('src/cli.mjs');
function run(...args){const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});assert.equal(r.status,0,r.stderr);const result=JSON.parse(r.stdout);assert.equal(result.ok,true);return result;}
test('CLI end-to-end: create, inspect, validate, compose, export, import, render, publish, audit',async()=>{
 try{
  const folder=path.join(root,'atlas');assert.equal(run('create',folder,'--template','demo').project.notes,30);
  assert.equal(run('inspect',folder).notes.length,30);assert.equal(run('validate',folder).valid,true);
  const ops=path.join(root,'ops.json');await fs.writeFile(ops,JSON.stringify([{op:'update-note',id:'n-1-1',changes:{title:'Papéis e direitos'}}]));
  run('compose',folder,'--ops',ops);assert.equal(run('inspect',folder).notes.find(n=>n.id==='n-1-1').title,'Papéis e direitos');
  const zip=path.join(root,'atlas.zip');run('export',folder,'--out',zip);assert.equal(run('validate',zip).project.notes,30);
  const restored=path.join(root,'restored');run('import',zip,'--out',restored);assert.equal(run('inspect',restored).notes.find(n=>n.id==='n-1-1').title,'Papéis e direitos');
  const svg=path.join(root,'map.svg'),html=path.join(root,'read.html');run('render',folder,'--out',svg);run('publish',folder,'--out',html);
  assert.ok((await fs.readFile(svg,'utf8')).includes('Papéis e direitos'));assert.ok((await fs.readFile(html,'utf8')).includes('Papéis e direitos'));assert.equal(run('audit',folder).project.notes,30);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
