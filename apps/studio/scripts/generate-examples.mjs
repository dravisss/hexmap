import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {demoProject} from '../src/demo.js';
import {exportBundle,exportJSON,projectFiles} from '../src/files.js';
import {exportSVG} from '../src/svg.js';
import {publishHTML} from '../src/publish.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','examples');
const p=demoProject();
await fs.mkdir(root,{recursive:true});
for(const [file,value] of projectFiles(p)){const dest=path.join(root,'projeto',file);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,value);}
await fs.writeFile(path.join(root,'demonstracao.zip'),exportBundle(p));
await fs.writeFile(path.join(root,'demonstracao.json'),exportJSON(p));
await fs.writeFile(path.join(root,'atlas.svg'),exportSVG(p));
await fs.writeFile(path.join(root,'publicacao.html'),publishHTML(p));
console.log('Examples regenerated from the same canonical data and current rendering contract.');
