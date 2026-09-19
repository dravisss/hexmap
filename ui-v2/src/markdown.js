import * as marked from '../vendor/marked.cjs';
import { esc, safeHttp } from './util.js';
import { imageSource } from './core.js';
/** Strict renderer: raw HTML is escaped; no imported URL is fetched. */
export function renderMarkdown(source = '', project = null) {
    const renderer = new marked.Renderer();
    renderer.html = raw => esc(raw);
    renderer.link = (href, title, label) => safeHttp(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${esc(title)}"` : ''}>${label}<span class="sr-only"> (abre em outra aba)</span></a>` : `<span>${label}</span>`;
    renderer.image = (href, title, alt) => { const src = project ? imageSource(href, project) : ''; return src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : `<span class="image-reference">Imagem: ${esc(alt || 'sem descrição')}<small>${safeHttp(href) ? 'Referência externa · não carregada' : esc(href || '')}</small></span>`; };
    renderer.heading = (label, level) => `<h${Math.min(level + 1, 6)}>${label}</h${Math.min(level + 1, 6)}>`;
    const clean = String(source).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_all, to, label) => label || to);
    return marked.parse(clean, { renderer, gfm: true, breaks: false, headerIds: false, mangle: false });
}
