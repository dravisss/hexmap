/** Shared, dependency-free utilities. Never interpret imported strings as HTML. */
export const clone = value => structuredClone(value);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const stableStringify = value => JSON.stringify(value, (_k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, k) => { a[k] = v[k]; return a; }, Object.create(null)) : v);
export function hash(value) { let a = 2166136261, b = 3335557771; for (const c of String(value)) {
    a = Math.imul(a ^ c.codePointAt(0), 16777619);
    b = Math.imul(b ^ c.codePointAt(0), 2246822519);
} return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); }
export const uid = (prefix = 'n') => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
export const slug = str => fold(str).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65) || 'nota';
export const axialDistance = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
export const adjacent = (a, b) => axialDistance(a, b) === 1;
export const dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const finite = n => typeof n === 'number' && Number.isFinite(n);
export const safeColor = c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c);
export const safeHttp = url => { try {
    const u = new URL(String(url));
    return ['http:', 'https:'].includes(u.protocol) && !/[\x00-\x20]/.test(String(url));
}
catch {
    return false;
} };
export function safePath(path) {
    if (typeof path !== 'string' || !path || path.length > 240 || /[\x00-\x1f\x7f\\:]/.test(path) || path.startsWith('/') || path.endsWith('/') || path.includes('//'))
        return false;
    let d = path;
    try {
        for (let i = 0; i < 3; i++) {
            const next = decodeURIComponent(d);
            if (next === d)
                break;
            d = next;
        }
    }
    catch {
        return false;
    }
    return !/[\x00-\x1f\x7f\\:]/.test(d) && !d.startsWith('/') && d.split('/').every(s => s && s !== '.' && s !== '..' && !/[ .]$/.test(s));
}
export function bytesToBase64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); }
export function base64ToBytes(s) { const v = atob(s); return Uint8Array.from(v, c => c.charCodeAt(0)); }
export const utf8 = text => new TextEncoder().encode(text);
export const text = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
export function binaryFingerprint(bytes) { let a = 2166136261; for (const v of bytes)
    a = Math.imul(a ^ v, 16777619); return `${bytes.length}:${(a >>> 0).toString(16)}`; }
export async function sha256(bytes) { if (globalThis.crypto?.subtle) {
    const h = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(h), c => c.toString(16).padStart(2, '0')).join('');
} return binaryFingerprint(bytes); }
export function fileDownload(name, data, type = 'application/octet-stream') { const blob = data instanceof Blob ? data : new Blob([data], { type }); const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
export const debounce = (fn, ms = 200) => { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; };
export class HexmapError extends Error {
    constructor(code, message, diagnostics = []) { super(message); this.name = 'HexmapError'; this.code = code; this.diagnostics = diagnostics; }
}
