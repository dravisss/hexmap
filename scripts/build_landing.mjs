import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { MAP_CSS, exportSVG } from '../ui-v2/src/svg.js';
import { zipFiles } from '../ui-v2/src/files.js';
import { createExample, EXAMPLES } from '../landing/content.js';
import { namespaceSVG, landingIcon } from '../landing/markup.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const modules = new Map();
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const writeIfChanged = (name, value) => {
  const dest = path.join(root, name);
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(bytes)) fs.writeFileSync(dest, bytes);
};

// The landing uses the same small CommonJS packing strategy as the editor.
// No framework, runtime CDN or second domain model is introduced.
function add(file) {
  file = path.resolve(file);
  const id = path.relative(root, file).replaceAll('\\', '/');
  if (id.startsWith('../')) throw new Error(`Módulo fora do projeto: ${id}`);
  if (modules.has(id)) return id;
  modules.set(id, '');
  let source = fs.readFileSync(file, 'utf8');
  if (!file.endsWith('.cjs')) {
    const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    if (parsed.parseDiagnostics.length) throw new Error(`${id}: ${ts.flattenDiagnosticMessageText(parsed.parseDiagnostics[0].messageText, '\n')}`);
    source = ts.transpileModule(source, {fileName:file, compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,removeComments:true}}).outputText;
    source = source.replace(/require\(["'](\.[^"']+)["']\)/g, (_match, target) => `require(${JSON.stringify(add(path.resolve(path.dirname(file), target)))})`);
  }
  modules.set(id, source);
  return id;
}

const entry = add(path.join(root, 'landing/main.js'));
const repository = 'https://github.com/dravisss/hexmap-studio';
const config = {repository, repositoryPublic:false};
const js = `(()=>{'use strict';const process={env:{}};globalThis.__HEXMAP_LANDING_CONFIG__=${JSON.stringify(config)};const modules={${[...modules].map(([id,source])=>`${JSON.stringify(id)}:(module,exports,require)=>{\n${source}\n}`).join(',\n')}};const cache={};function require(id){if(cache[id])return cache[id].exports;if(!modules[id])throw Error('Módulo não incluído: '+id);const module={exports:{}};cache[id]=module;modules[id](module,module.exports,require);return module.exports;}require(${JSON.stringify(entry)});})();`;
let html = read('landing/index.html');
html = html.replace('<!-- LANDING_STYLE -->', () => `<style>${(MAP_CSS.replace('font:500 18px Georgia,serif;', 'font-family:Georgia,serif;font-weight:500;')+'\n'+read('landing/styles.css')).replace(/<\/style/gi,'<\\/style')}</style>`)
  .replace('<!-- LANDING_SCRIPT -->', () => `<script>${js.replace(/<\/script/gi,'<\\/script')}</script>`)
  .replaceAll(/<span data-icon="([^"]+)"><\/span>/g, (_match, name) => `<span data-icon="${name}" aria-hidden="true">${landingIcon(name)}</span>`);
const poster = (id, prefix) => namespaceSVG(exportSVG(createExample(id)), prefix);
for (const [token,id,prefix] of [
  ['DEMO_POSTER','ideia','hero-poster'], ['AGENT_POSTER','ideia','agent-poster'], ['SHARING_POSTER','ideia','sharing-poster'],
  ...EXAMPLES.map(example=>[`PREVIEW_${example.id.toUpperCase()}`,example.id,`gallery-${example.id}`])
]) html = html.replace(`<!-- ${token} -->`, () => poster(id,prefix));
const unfilled = html.match(/<!-- (?:LANDING_[A-Z_]+|[A-Z_]*POSTER|PREVIEW_[A-Z_]+) -->/g);
if (unfilled) throw new Error(`Slots não preenchidos: ${unfilled.join(', ')}`);
writeIfChanged('landing.html', html);

// Explicit public-source allowlist. Never include .git, .runtime, databases,
// environment files, node_modules, user projects or production evidence.
const sourceFiles = new Map();
const extensions = /\.(?:js|mjs|cjs|ts|py|md|json|yaml|yml|toml|html|css|svg|png|jpe?g|webp|sh|command|txt|service|timer|conf|example)$/i;
const blocked = new Set(['node_modules','.git','.runtime','__pycache__','production','dist','build']);
function collect(relative) {
  const absolute=path.join(root,relative);
  if(!fs.existsSync(absolute))return;
  const stat=fs.lstatSync(absolute);
  if(stat.isSymbolicLink())return;
  if(stat.isDirectory()) {
    for(const entry of fs.readdirSync(absolute).sort()) if(!entry.startsWith('.')&&!blocked.has(entry))collect(`${relative}/${entry}`);
  } else if(extensions.test(relative)&&!/(?:\.env$|\.sqlite|\.db$|\.pem$|\.key$)/i.test(relative)) {
    sourceFiles.set(relative.replaceAll('\\','/'),new Uint8Array(fs.readFileSync(absolute)));
  }
}
for(const dir of ['landing','ui-v2/src','ui-v2/vendor','ui-v2/scripts','ui-v2/tests','server','schemas','contracts','migrations','skills','harnesses','docs','deploy','scripts','tests','examples','assets'])collect(dir);
for(const name of ['README.md','ARCHITECTURE.md','DESIGN.md','PRODUCT.md','CHANGELOG.md','CONTRIBUTING.md','SECURITY.md','CODE_OF_CONDUCT.md','WORKSPACE.md','ROUTING.md','UNIVERSAL-MAPPING.md','UNIVERSAL-AGENT-PLATFORM.md','LLM_INTEGRATION.md','VALIDATION.md','package.json','package-lock.json','ui-v2/package.json','ui-v2/package-lock.json','pyproject.toml','server.py','hexmap_cli.py','hexmap_export.py','hexmap_mcp.py','hexmap_platform.py','build_inline.py','validate_package.py','certify_harnesses.py','index.html','preview-inline.html','landing.html','start.sh','start.command'])collect(name);
sourceFiles.set('LICENSE',new Uint8Array(fs.readFileSync(path.join(root,'LICENSE'))));
sourceFiles.set('SOURCE-README.md',new TextEncoder().encode('# HexMap Studio — código-fonte desta versão\n\nAbra `landing.html` para conhecer o projeto ou `index.html` para usar o editor. São autocontidos e não precisam de CDN.\n\nPara desenvolver: instale Node.js 22 ou superior, execute `npm ci` e `npm run build:web`. A interface está em `ui-v2/src/`; a landing em `landing/`. Consulte `landing/README.md`, `ARCHITECTURE.md` e `CONTRIBUTING.md`.\n\nO serviço de salas é opcional. Leia `deploy/README.md` antes de operá-lo. Nenhuma configuração privada ou banco de dados está incluído.\n\nLicença MIT, conforme o arquivo LICENSE.\n'));
const sourceZip = Buffer.from(zipFiles(sourceFiles));
writeIfChanged('hexmap-source.zip', sourceZip);
console.log(JSON.stringify({ok:true,file:'landing.html',bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex'),modules:modules.size,sourceFiles:sourceFiles.size,sourceBytes:sourceZip.length},null,2));
