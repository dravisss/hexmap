import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAP_CSS} from '../src/svg.js';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
let ts;try{ts=require('typescript');}catch{try{ts=require(path.join(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'typescript'));}catch{throw new Error('Instale as dependências de desenvolvimento com npm install antes de reconstruir. O HTML pronto não precisa de instalação.');}}
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const projectRoot=path.resolve(root,'../..');
const outputRoot=path.join(projectRoot,'artifacts','web');
const assetRoot=path.join(projectRoot,'assets');
const embeddedAssets=new Map();
if(fs.existsSync(assetRoot))for(const name of fs.readdirSync(assetRoot,{recursive:true})){
 const file=path.join(assetRoot,name);if(!fs.statSync(file).isFile())continue;
 const ext=path.extname(name).toLowerCase(),mime=ext==='.svg'?'image/svg+xml':ext==='.png'?'image/png':ext==='.jpg'||ext==='.jpeg'?'image/jpeg':ext==='.webp'?'image/webp':ext==='.gif'?'image/gif':null;
 if(mime)embeddedAssets.set('./assets/'+name.replaceAll('\\','/'),`data:${mime};base64,${fs.readFileSync(file).toString('base64')}`);
}
const modules=new Map();
function add(file){file=path.resolve(file);const id=path.relative(root,file).replaceAll('\\','/');if(modules.has(id))return id;modules.set(id,'');let source=fs.readFileSync(file,'utf8');for(const [reference,data] of embeddedAssets)source=source.replaceAll(reference,data);if(!file.endsWith('.cjs')){const sf=ts.createSourceFile(file,source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);if(sf.parseDiagnostics.length)throw new Error(ts.flattenDiagnosticMessageText(sf.parseDiagnostics[0].messageText,'\n')+' in '+id);source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,removeComments:false},fileName:file}).outputText;source=source.replace(/require\(["'](\.[^"']+)["']\)/g,(_,target)=>`require(${JSON.stringify(add(path.resolve(path.dirname(file),target)))})`);}modules.set(id,source);return id;}
const entry=add(path.join(root,'src/app.js'));
// Some vendored CommonJS packages read process.env only for optional debug logs.
// Keep a private browser-safe shim inside the bundle instead of exposing a fake
// process global to the application.
const js=`(()=>{'use strict';const process={env:{}};const modules={${[...modules].map(([id,source])=>`${JSON.stringify(id)}:(module,exports,require)=>{\n${source}\n}`).join(',\n')}};const cache={};function require(id){if(cache[id])return cache[id].exports;const module={exports:{}};cache[id]=module;if(!modules[id])throw Error('Módulo não incluído: '+id);modules[id](module,module.exports,require);return module.exports;}require(${JSON.stringify(entry)});})();`;
const css=MAP_CSS+'\n'+['style','simple','edit-simple','invite-simple','leitura','v2','v3','v4'].map(n=>fs.readFileSync(path.join(root,'src/'+n+'.css'),'utf8')).join('\n');
const html=`<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#F4EFE5"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'"><meta name="description" content="HexMap Studio — um atlas editorial local-first para organizar, relacionar e aprofundar conhecimento. Sem contas, nuvem ou telemetria."><title>HexMap Studio — Atlas de conhecimento</title><style>${css.replace(/<\/style/gi,'<\\/style')}</style></head><body><a class="skip-link" href="#surface">Ir para a superfície de trabalho</a><div id="app"></div><noscript><h1>HexMap Studio</h1><p>O editor local precisa de JavaScript. Nenhuma conta ou rede é necessária. As publicações exportadas continuam legíveis sem o editor.</p></noscript><script>${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
const output=path.join(outputRoot,'editor.html');
const writeIfChanged=file=>{fs.mkdirSync(path.dirname(file),{recursive:true});if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==html)fs.writeFileSync(file,html);};
writeIfChanged(output);
console.log(JSON.stringify({ok:true,file:'artifacts/web/editor.html',bytes:Buffer.byteLength(html),modules:modules.size},null,2));
