import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url);
let ts;try{ts=require('typescript')}catch{ts=require(path.join(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'typescript'));}
const printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed,removeComments:false});
for(const name of fs.readdirSync('src')){if(!/\.(?:m?js)$/.test(name))continue;const file=path.join('src',name),source=fs.readFileSync(file,'utf8');const parsed=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);if(parsed.parseDiagnostics.length)throw Error('Syntax: '+file);fs.writeFileSync(file,printer.printFile(parsed));}
