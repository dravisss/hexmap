import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { safePath, HexmapError } from './util.js';
import { LIMITS } from './core.js';
/** Strict local adapter. Symlinks are rejected, even when they point inside the root. */
export class NodeFolderAdapter {
    constructor(root) { this.root = path.resolve(root); this.name = path.basename(this.root); }
    async resolve(relative, { createParents = false } = {}) { if (!safePath(relative))
        throw new HexmapError('PATH', 'Caminho relativo inseguro.'); const rootStat = await fs.lstat(this.root); if (rootStat.isSymbolicLink() || !rootStat.isDirectory())
        throw new HexmapError('ROOT', 'A raiz precisa ser um diretório real, não um link simbólico.'); const parts = relative.split('/'); let current = this.root; for (let i = 0; i < parts.length; i++) {
        current = path.join(current, parts[i]);
        try {
            const stat = await fs.lstat(current);
            if (stat.isSymbolicLink())
                throw new HexmapError('SYMLINK', `Links simbólicos não são aceitos: ${relative}.`);
            if (i < parts.length - 1 && !stat.isDirectory())
                throw new HexmapError('PARENT', 'Um componente do caminho não é diretório.');
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
            if (createParents && i < parts.length - 1)
                await fs.mkdir(current);
        }
    } if (!current.startsWith(this.root + path.sep))
        throw new HexmapError('TRAVERSAL', 'Caminho fora da raiz.'); return current; }
    async read(relative) { try {
        return new Uint8Array(await fs.readFile(await this.resolve(relative)));
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return null;
        throw error;
    } }
    async write(relative, bytes) { const target = await this.resolve(relative, { createParents: true }); const temp = path.join(path.dirname(target), `.hexmap-write-${crypto.randomUUID()}.tmp`); let handle; try {
        handle = await fs.open(temp, 'wx', 0o600);
        await handle.writeFile(bytes);
        await handle.sync();
        await handle.close();
        handle = null;
        await this.resolve(relative);
        await fs.rename(temp, target);
        try {
            const dir = await fs.open(path.dirname(target), 'r');
            await dir.sync();
            await dir.close();
        }
        catch { /* Directory fsync is not available on every supported filesystem. */ }
    }
    catch (error) {
        try {
            await handle?.close();
        }
        catch { }
        try {
            await fs.unlink(temp);
        }
        catch { }
        throw error;
    } }
    async remove(relative) { try {
        await fs.unlink(await this.resolve(relative));
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    } }
    async list() { const result = new Map(); let total = 0; const walk = async (prefix = '', depth = 0) => { if (depth > 32)
        throw new HexmapError('FOLDER_DEPTH', 'Limite de 32 níveis.'); const entries = await fs.readdir(prefix ? await this.resolve(prefix) : this.root, { withFileTypes: true }); for (const entry of entries) {
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (!safePath(relative))
            throw new HexmapError('PATH', `Caminho inseguro: ${relative}.`);
        if (entry.isSymbolicLink())
            throw new HexmapError('SYMLINK', `Link simbólico encontrado: ${relative}.`);
        if (entry.isDirectory()) {
            if (entry.name === '.git' || entry.name === 'node_modules' || relative.startsWith('.hexmap/backups') || relative.startsWith('.hexmap/staging'))
                continue;
            await walk(relative, depth + 1);
        }
        else if (entry.isFile() && (relative === 'hexmap.yaml' || relative === '.hexmap/map.json' || relative === '.hexmap/transaction.json' || relative.endsWith('.md') || relative.startsWith('assets/') || relative.startsWith('.hexmap/views/') && relative.endsWith('.json'))) {
            const stat = await fs.stat(await this.resolve(relative));
            total += stat.size;
            if (total > LIMITS.bundleBytes || result.size >= LIMITS.files)
                throw new HexmapError('FOLDER_LIMIT', 'Pasta maior que 64 MiB ou 12.000 arquivos relevantes.');
            result.set(relative, await this.read(relative));
        }
    } }; await this.resolve('.hexmap-probe'); await walk(); return result; }
}
