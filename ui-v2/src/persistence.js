import { assertProject, validateProject, LIMITS } from './core.js';
import { projectFiles, readProjectFiles, validateFileSet, parseJSONSafe } from './files.js';
import { utf8, text, sha256, clone, hash, uid, safePath, bytesToBase64, base64ToBytes, HexmapError } from './util.js';
import { exportCanonicalJSON, importCanonicalJSON } from './compat.js';
export const SESSION_KEY = 'hexmap-studio.session.v1';
export const PREVIOUS_KEY = 'hexmap-studio.previous.v1';
export function encodeSession(project, source = 'browser') { const data = exportCanonicalJSON(assertProject(project)); return JSON.stringify({ format: 'hexmap-session', version: 1, savedAt: new Date().toISOString(), source, checksum: hash(data), data }); }
export function decodeSession(raw) { if (!raw)
    return null; if (raw.length > LIMITS.bundleBytes * 1.5)
    throw new HexmapError('SESSION_SIZE', 'A sessão ultrapassa o limite de recuperação.'); const env = parseJSONSafe(raw, 'Sessão'); if (env.format !== 'hexmap-session' || env.version !== 1 || typeof env.data !== 'string' || env.checksum !== hash(env.data))
    throw new HexmapError('SESSION_CORRUPT', 'O rascunho salvo está corrompido. Os bytes originais foram preservados.'); return { ...env, project: importCanonicalJSON(env.data) }; }
export class SessionStorage {
    constructor(storage) { this.storage = storage; this.blocked = false; this.raw = null; this.problem = null; }
    inspect() { try {
        const raw = this.storage.getItem(SESSION_KEY);
        this.raw = raw;
        if (!raw)
            return { kind: 'empty' };
        try {
            return { kind: 'recoverable', ...decodeSession(raw), raw };
        }
        catch (error) {
            this.blocked = true;
            this.problem = error;
            let previous = null;
            try {
                previous = decodeSession(this.storage.getItem(PREVIOUS_KEY));
            }
            catch { }
            return { kind: 'corrupt', raw, error, previous };
        }
    }
    catch (error) {
        this.blocked = true;
        return { kind: 'unavailable', error };
    } }
    save(project, source) { if (this.blocked)
        throw new HexmapError('RECOVERY_PENDING', 'Resolva a recuperação antes de substituir o rascunho salvo.'); const raw = encodeSession(project, source), old = this.storage.getItem(SESSION_KEY); if (old) {
        try {
            decodeSession(old);
            this.storage.setItem(PREVIOUS_KEY, old);
        }
        catch {
            this.blocked = true;
            throw new HexmapError('SESSION_CORRUPT', 'A sessão existente está corrompida e foi preservada.');
        }
    } this.storage.setItem(SESSION_KEY, raw); this.raw = raw; return raw; }
    accept() { this.blocked = false; }
    discard() { this.storage.removeItem(SESSION_KEY); this.storage.removeItem(PREVIOUS_KEY); this.raw = null; this.blocked = false; }
}
/** Narrow browser adapter. No recursive deletion; only transaction-created files may be removed. */
export class BrowserFolderAdapter {
    constructor(handle) { this.handle = handle; this.name = handle.name; }
    async getParent(path, create = false) { if (!safePath(path))
        throw new HexmapError('PATH', 'Caminho inseguro.'); const parts = path.split('/'); const name = parts.pop(); let dir = this.handle; for (const part of parts)
        dir = await dir.getDirectoryHandle(part, { create }); return { dir, name }; }
    async read(path) { try {
        const { dir, name } = await this.getParent(path);
        const handle = await dir.getFileHandle(name);
        return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    }
    catch (e) {
        if (e.name === 'NotFoundError')
            return null;
        throw e;
    } }
    async write(path, data) { const { dir, name } = await this.getParent(path, true); const file = await dir.getFileHandle(name, { create: true }); const stream = await file.createWritable({ keepExistingData: false, mode: 'exclusive' }); try {
        await stream.write(data);
        await stream.close();
    }
    catch (error) {
        try {
            await stream.abort();
        }
        catch { }
        throw error;
    } }
    async remove(path) { try {
        const { dir, name } = await this.getParent(path);
        await dir.removeEntry(name);
    }
    catch (e) {
        if (e.name !== 'NotFoundError')
            throw e;
    } }
    async list() { const files = new Map(); let total = 0; async function walk(dir, prefix = '', depth = 0) { if (depth > 32)
        throw new HexmapError('FOLDER_DEPTH', 'A pasta é profunda demais (mais de 32 níveis).'); for await (const [name, entry] of dir.entries()) {
        const path = prefix + name;
        if (!safePath(path))
            throw new HexmapError('PATH', `Caminho inseguro: ${path}.`);
        if (entry.kind === 'directory') {
            if (['.git', 'node_modules', '.DS_Store'].includes(name) || path.startsWith('.hexmap/backups') || path.startsWith('.hexmap/staging'))
                continue;
            await walk(entry, path + '/', depth + 1);
        }
        else if (path === 'hexmap.yaml' || path === '.hexmap/transaction.json' || path === '.hexmap/map.json' || path.endsWith('.md') || path.startsWith('assets/') || path.startsWith('.hexmap/views/') && path.endsWith('.json')) {
            const file = await entry.getFile();
            total += file.size;
            if (total > LIMITS.bundleBytes || files.size >= LIMITS.files)
                throw new HexmapError('FOLDER_LIMIT', 'A pasta excede os limites de 64 MiB ou 12.000 arquivos relevantes.');
            files.set(path, new Uint8Array(await file.arrayBuffer()));
        }
    } } await walk(this.handle); return files; }
}
const fingerprintMap = async (files) => new Map(await Promise.all([...files].map(async ([path, bytes]) => [path, await sha256(bytes)])));
const withoutJournal = files => new Map([...files].filter(([path]) => path !== '.hexmap/transaction.json'));
export class FolderSession {
    constructor(adapter) { this.adapter = adapter; this.baseline = new Map(); this.files = new Map(); this.saving = false; this.conflicts = []; this.blocked = false; }
    async open() { const files = await this.adapter.list(); const p = readProjectFiles(files, { title: this.adapter.name || 'Biblioteca local' }); this.files = withoutJournal(files); this.baseline = await fingerprintMap(this.files); return p; }
    async connectEmpty() { const files = withoutJournal(await this.adapter.list()); if (files.size)
        throw new HexmapError('FOLDER_NOT_EMPTY', 'Esta pasta já tem conteúdo. Use “Abrir pasta” para preservá-lo ou escolha uma pasta vazia para conectar este mapa.'); this.files = files; this.baseline = await fingerprintMap(files); }
    async checkExternal() { const files = withoutJournal(await this.adapter.list()); const fresh = await fingerprintMap(files); const paths = new Set([...fresh.keys(), ...this.baseline.keys()]); const changes = []; for (const path of paths)
        if (fresh.get(path) !== this.baseline.get(path))
            changes.push({ code: 'EXTERNAL_CHANGE', severity: 'error', path, message: !fresh.has(path) ? 'Arquivo removido fora do HexMap.' : !this.baseline.has(path) ? 'Arquivo novo encontrado na pasta.' : 'O conteúdo mudou fora do HexMap.' }); this.conflicts = changes; return changes; }
    async save(project) {
        if (this.saving)
            throw new HexmapError('BUSY', 'Há uma gravação em andamento.');
        if (this.blocked)
            throw new HexmapError('TRANSACTION_BLOCKED', 'Há uma recuperação pendente na pasta.');
        const target = projectFiles(project); // Entire project and every path validated BEFORE the first write.
        const changes = await this.checkExternal();
        if (changes.length)
            throw new HexmapError('EXTERNAL_CHANGE', 'A pasta mudou fora do HexMap. A gravação foi bloqueada; faça um backup e compare antes de reler.', changes);
        this.saving = true;
        const txid = uid('tx');
        const entries = [];
        try {
            for (const [path, bytes] of target) {
                const before = await this.adapter.read(path);
                if (before && await sha256(before) === await sha256(bytes))
                    continue;
                entries.push({ path, before: before ? bytesToBase64(before) : null, afterHash: await sha256(bytes), beforeHash: before ? await sha256(before) : null });
            }
        }
        catch (error) {
            this.saving = false;
            throw error;
        }
        if (!entries.length) {
            this.saving = false;
            return { written: 0, transaction: null };
        }
        const journal = { format: 'hexmap-transaction', version: 1, id: txid, status: 'prepared', entries, committed: [] };
        const journalPath = '.hexmap/transaction.json';
        const writeJournal = () => this.adapter.write(journalPath, utf8(JSON.stringify(journal)));
        try {
            await writeJournal(); // durable rollback journal includes all original bytes
            for (const e of entries)
                if (e.before !== null)
                    await this.adapter.write(`.hexmap/backups/${txid}/${e.path}`, base64ToBytes(e.before));
            for (const e of entries) {
                await this.adapter.write(`.hexmap/staging/${txid}/${e.path}`, target.get(e.path));
            }
            journal.status = 'committing';
            await writeJournal();
            for (const e of entries) {
                const current = await this.adapter.read(e.path);
                const currentHash = current ? await sha256(current) : null;
                if (currentHash !== e.beforeHash)
                    throw new HexmapError('EXTERNAL_CHANGE', `O arquivo ${e.path} mudou durante a gravação. A transação será revertida.`);
                await this.adapter.write(e.path, target.get(e.path));
                journal.committed.push(e.path);
                await writeJournal();
            }
            journal.status = 'complete';
            await writeJournal();
            await this.adapter.remove(journalPath);
            for (const e of entries)
                try {
                    await this.adapter.remove(`.hexmap/staging/${txid}/${e.path}`);
                }
                catch { }
            this.files = withoutJournal(await this.adapter.list());
            this.baseline = await fingerprintMap(this.files);
            this.conflicts = [];
            return { written: entries.length, transaction: txid };
        }
        catch (error) {
            let rollbackError = null;
            for (const path of [...journal.committed].reverse()) {
                const e = entries.find(x => x.path === path);
                try {
                    const current = await this.adapter.read(path);
                    if (current && await sha256(current) !== e.afterHash)
                        throw new HexmapError('ROLLBACK_CONFLICT', `O arquivo ${path} mudou novamente. O backup foi preservado e a recuperação não o sobrescreveu.`);
                    if (e.before === null)
                        await this.adapter.remove(path);
                    else
                        await this.adapter.write(path, base64ToBytes(e.before));
                }
                catch (e) {
                    rollbackError = e;
                }
            }
            if (rollbackError) {
                journal.status = 'recovery-required';
                try {
                    await writeJournal();
                }
                catch { }
                this.blocked = true;
                throw new HexmapError('ROLLBACK_REQUIRED', `A gravação falhou e a recuperação exige atenção: ${rollbackError.message}. O diário e os backups foram preservados.`, [{ code: 'ROLLBACK_REQUIRED', severity: 'error', path: journalPath, message: rollbackError.message }]);
            }
            journal.status = 'rolled-back';
            try {
                await writeJournal();
                await this.adapter.remove(journalPath);
            }
            catch {
                this.blocked = true;
            }
            throw new HexmapError('WRITE_ROLLED_BACK', `A gravação falhou. As alterações já gravadas foram revertidas. ${error.message}`, error.diagnostics || []);
        }
        finally {
            this.saving = false;
        }
    }
    async pending() { const raw = await this.adapter.read('.hexmap/transaction.json'); return raw ? parseJSONSafe(text(raw), 'Diário de gravação') : null; }
    async recover() {
        const journal = await this.pending();
        if (!journal)
            return { restored: 0 };
        if (journal.format !== 'hexmap-transaction' || journal.version !== 1 || !Array.isArray(journal.entries))
            throw new HexmapError('JOURNAL', 'Diário inválido. Exporte a pasta para recuperação manual.');
        const entries = journal.entries;
        for (const e of entries) {
            if (!safePath(e.path) || e.path === '.hexmap/transaction.json' || e.path.startsWith('.hexmap/backups/') || e.path.startsWith('.hexmap/staging/'))
                throw new HexmapError('JOURNAL_PATH', 'Diário contém caminho inseguro.');
            const current = await this.adapter.read(e.path);
            const h = current ? await sha256(current) : null;
            if (h !== e.beforeHash && h !== e.afterHash)
                throw new HexmapError('RECOVERY_CONFLICT', `${e.path} mudou depois da interrupção. Compare o arquivo com o backup; nada foi sobrescrito.`);
            if (e.before !== null && await sha256(base64ToBytes(e.before)) !== e.beforeHash)
                throw new HexmapError('JOURNAL_CHECKSUM', 'Os bytes de recuperação não correspondem ao registro.');
        }
        for (const e of [...entries].reverse()) {
            if (e.before === null)
                await this.adapter.remove(e.path);
            else
                await this.adapter.write(e.path, base64ToBytes(e.before));
        }
        await this.adapter.remove('.hexmap/transaction.json');
        this.blocked = false;
        return { restored: entries.length };
    }
}
