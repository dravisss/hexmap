#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { Store, assertProject, validateProject, applyOperation, externalImages, wikilinkDiagnostics, LIMITS } from './core.js';
import { templateProject } from './demo.js';
import { exportBundle, importBundle, importJSON, exportJSON, parseJSONSafe, projectFiles, migrateLegacyV0 } from './files.js';
import { FolderSession } from './persistence.js';
import { NodeFolderAdapter } from './node-folder.mjs';
import { exportSVG } from './svg.js';
import { publishHTML } from './publish.js';
import { HexmapError } from './util.js';
const usage = `HexMap Studio · CLI local (Node 22+)\n\nnode src/cli.mjs create PASTA --template demo|empty|system|journey|library\nnode src/cli.mjs inspect PROJETO\nnode src/cli.mjs validate PROJETO\nnode src/cli.mjs compose PROJETO --ops operacoes.json [--out copia.zip]\nnode src/cli.mjs render PROJETO --out mapa.svg\nnode src/cli.mjs capture PROJETO --out captura.png [--browser /caminho/chromium]\nnode src/cli.mjs audit PROJETO\nnode src/cli.mjs import ARQUIVO --out PASTA_NOVA\nnode src/cli.mjs export PROJETO --out copia.zip|copia.json\nnode src/cli.mjs publish PROJETO --out leitura.html\nnode src/cli.mjs recover PASTA --backup diario.json --confirm\nnode src/cli.mjs migrate legado.json --out copia.json --backup original.json --confirm\n\nPROJETO: pasta de Markdown, bundle ZIP ou JSON v1.\nSaídas existentes não são substituídas. --force permite substituir um arquivo de saída, nunca ignorar validação ou conflitos da pasta.\nTodos os comandos retornam JSON com ok, command, diagnostics e dados da operação. Sem rede.\n`;
const args = process.argv.slice(2), command = args.shift();
const positional = [], flags = {};
for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
        const key = args[i].slice(2);
        flags[key] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
    }
    else
        positional.push(args[i]);
}
const summary = p => ({ id: p.meta.id, title: p.meta.title, version: p.version, notes: p.notes.length, clusters: p.clusters.length, relations: p.relations.length, annotations: p.annotations.length, views: p.views.map(v => ({ id: v.id, title: v.title, grammar: v.grammar })), activeView: p.activeView, fields: p.fieldDefs });
async function open(input) { if (!input)
    throw new HexmapError('ARGUMENT', 'Informe uma pasta, bundle ou JSON.'); const stat = await fs.lstat(input); if (stat.isSymbolicLink())
    throw new HexmapError('SYMLINK', 'O projeto não pode ser um link simbólico.'); if (stat.isDirectory()) {
    const session = new FolderSession(new NodeFolderAdapter(input));
    return { p: await session.open(), session };
} if (stat.size > LIMITS.bundleBytes * 1.5)
    throw new HexmapError('SIZE', 'Arquivo muito grande.'); const bytes = await fs.readFile(input); return { p: /\.json$/i.test(input) ? importJSON(bytes.toString('utf8')) : await importBundle(new Uint8Array(bytes)), session: null }; }
async function output(name, bytes) { if (!name || name === true)
    throw new HexmapError('OUTPUT', 'Informe --out com o caminho do arquivo.'); const dir = path.dirname(path.resolve(name)); await fs.mkdir(dir, { recursive: true }); try {
    const stat = await fs.lstat(name);
    if (stat.isSymbolicLink())
        throw new HexmapError('SYMLINK', 'Não é permitido escrever através de links simbólicos.');
    if (!flags.force)
        throw new HexmapError('EXISTS', 'A saída já existe. Escolha outro nome ou use --force explicitamente.');
}
catch (error) {
    if (error.code !== 'ENOENT')
        throw error;
} const adapter = new NodeFolderAdapter(dir); await adapter.write(path.basename(name), typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes); return path.resolve(name); }
async function newFolder(destination, p) { if (!destination || destination === true)
    throw new HexmapError('OUTPUT', 'Informe uma pasta de destino.'); assertProject(p); projectFiles(p); await fs.mkdir(destination, { recursive: true }); const session = new FolderSession(new NodeFolderAdapter(destination)); await session.connectEmpty(); const result = await session.save(p); return { path: path.resolve(destination), ...result }; }
async function run() {
    if (!command || ['help', '--help', '-h'].includes(command)) {
        console.log(usage);
        return;
    }
    let result = {};
    if (command === 'create') {
        const template = flags.template || 'empty';
        if (!['empty', 'demo', 'system', 'journey', 'library'].includes(template))
            throw new HexmapError('TEMPLATE', 'Modelo de início desconhecido.');
        const p = templateProject(template);
        result = { ...await newFolder(positional[0], p), project: summary(p) };
    }
    else if (command === 'migrate') {
        if (!flags.confirm || !flags.backup)
            throw new HexmapError('CONFIRM', 'A migração requer --confirm e --backup.');
        const raw = await fs.readFile(positional[0], 'utf8'), old = parseJSONSafe(raw, 'Legado'), p = old.version === 1 ? assertProject(old) : migrateLegacyV0(old);
        await output(flags.backup, raw);
        result = { path: await output(flags.out, exportJSON(p)), migration: { from: old.version, to: 1, idempotent: old.version === 1 } };
    }
    else if (command === 'recover') {
        if (!flags.confirm || !flags.backup)
            throw new HexmapError('CONFIRM', 'Recuperar requer --confirm e --backup.');
        const session = new FolderSession(new NodeFolderAdapter(positional[0])), journal = await session.pending();
        if (!journal)
            result = { restored: 0, message: 'Nenhuma recuperação pendente.' };
        else {
            await output(flags.backup, JSON.stringify(journal, null, 2));
            result = await session.recover();
        }
    }
    else {
        const { p, session } = await open(positional[0]);
        switch (command) {
            case 'inspect':
                result = { project: summary(p), notes: p.notes.map(n => ({ id: n.id, path: n.path, title: n.title, clusterId: p.memberships[n.id] || null })), relations: p.relations };
                break;
            case 'validate':
                result = { valid: true, project: summary(p) };
                break;
            case 'audit':
                result = { project: summary(p), diagnostics: [...validateProject(p), ...wikilinkDiagnostics(p)], externalImages: externalImages(p), limits: LIMITS };
                break;
            case 'compose': {
                if (!flags.ops)
                    throw new HexmapError('OPS', 'Informe --ops operacoes.json.');
                const ops = parseJSONSafe(await fs.readFile(flags.ops, 'utf8'), 'Operações');
                if (!Array.isArray(ops) || ops.length > 10000)
                    throw new HexmapError('OPS', 'Operações devem ser um array de até 10.000 entradas.');
                const store = new Store(p);
                const results = store.commit('Composição automatizada', draft => ops.map(op => applyOperation(draft, op)));
                if (flags.out)
                    result = { path: await output(flags.out, /\.json$/i.test(flags.out) ? exportJSON(store.project) : exportBundle(store.project)), results, project: summary(store.project) };
                else if (session)
                    result = { ...await session.save(store.project), results, project: summary(store.project) };
                else
                    throw new HexmapError('OUTPUT', 'Para alterar um bundle/JSON, indique --out. O original não é regravado implicitamente.');
                break;
            }
            case 'import':
                result = { ...await newFolder(flags.out, p), project: summary(p) };
                break;
            case 'export':
                result = { path: await output(flags.out, /\.json$/i.test(flags.out || '') ? exportJSON(p) : exportBundle(p)), project: summary(p) };
                break;
            case 'render':
                result = { path: await output(flags.out, exportSVG(p)), projection: '2d', view: p.activeView };
                break;
            case 'publish':
                result = { path: await output(flags.out, publishHTML(p)), readOnly: true, externalImages: externalImages(p), view: p.activeView };
                break;
            case 'capture': {
                if (!flags.out || !flags.browser)
                    throw new HexmapError('CAPTURE', 'Informe --out captura.png e --browser com o executável Chromium instalado.');
                const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hexmap-capture-'));
                try {
                    const html = path.join(tmp, 'leitura.html'), png = path.join(tmp, 'captura.png');
                    await fs.writeFile(html, publishHTML(p));
                    const browserArgs = ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--window-size=1440,1000', `--screenshot=${png}`, `file://${html}`];
                    const exit = await new Promise((resolve, reject) => { const child = spawn(flags.browser, browserArgs, { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; child.stderr.on('data', c => log = (log + c).slice(-5000)); const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new HexmapError('CAPTURE_TIMEOUT', 'Captura excedeu 30 segundos.')); }, 30000); child.on('error', e => { clearTimeout(timer); reject(e); }); child.on('exit', code => { clearTimeout(timer); resolve({ code, log }); }); });
                    if (exit.code !== 0)
                        throw new HexmapError('CAPTURE_FAILED', `O navegador não conseguiu capturar. ${exit.log}`);
                    const bytes = await fs.readFile(png);
                    if (bytes[0] !== 137 || bytes[1] !== 80)
                        throw new HexmapError('CAPTURE_FAILED', 'O navegador não produziu um PNG válido.');
                    result = { path: await output(flags.out, bytes), readOnly: true, viewport: { width: 1440, height: 1000 } };
                }
                finally {
                    await fs.rm(tmp, { recursive: true, force: true });
                }
                break;
            }
            default: throw new HexmapError('COMMAND', `Comando desconhecido: ${command}. Use help.`);
        }
    }
    console.log(JSON.stringify({ ok: true, command, diagnostics: [], ...result }, null, 2));
}
run().catch(error => { console.error(JSON.stringify({ ok: false, command, code: error.code || 'IO_ERROR', message: error.message, diagnostics: error.diagnostics || [] }, null, 2)); process.exitCode = 1; });
