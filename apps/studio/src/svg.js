import { HEX, hexPoints, pointString, roundPath, prepareScene, routeRelations, wrapTitle, rectPoints } from './geometry.js';
import { activeView, imageSource, relationName } from './core.js';
import { project3D, semanticHeight, relationHeight, TILE_TOP_RADIUS } from './projection3d.js';
import {convexHull,TILE_RADIUS} from './projection3d.js';
import { fitTitle, measureLabel } from './label-fit.js';
import { editorial3D } from './editorial3d.js';
import { esc, safeColor, safeHttp } from './util.js';
import { renderMarkdown } from './markdown.js';
import { smoothClosedPath } from './territory.js';
export const svgDefs = () => `<defs><pattern id="grid-dots" width="${HEX * 1.732}" height="${HEX * 1.5}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="1" fill="#B9AD9A" opacity=".38"/></pattern><pattern id="cluster-grain" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><line x1="0" y1="0" x2="0" y2="12" stroke="#4B4139" stroke-opacity=".045" stroke-width="1"/></pattern><filter id="paper-shadow" x="-20%" y="-15%" width="140%" height="145%"><feDropShadow dx="0" dy="2.3" stdDeviation="1.7" flood-color="#554431" flood-opacity=".10"/></filter><marker id="arrow-ink" viewBox="0 0 10 10" refX="8.3" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#6C665D" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></marker><marker id="arrow-blue" viewBox="0 0 10 10" refX="8.3" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#327FCE" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`;
const entityAttrs = (type, id, label, selected = false) => `data-entity="${type}" data-id="${esc(id)}" role="button" tabindex="0" aria-label="${esc(label)}" aria-pressed="${selected}"`;
const contrastText = color => { const values = [1, 3, 5].map(index => parseInt(String(color).slice(index, index + 2), 16) / 255).map(value => value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); const luminance = .2126 * values[0] + .7152 * values[1] + .0722 * values[2]; const dark = (luminance + .05) / .05, light = 1.05 / (luminance + .05); return dark >= light ? '#2E2B29' : '#FFFDF8'; };
function routePath(r, project) { if (!project)
    return r.d; const a = project(r.a), b = project(r.b); if (r.effective === 'edge')
    return `M${a.x},${a.y}L${b.x},${b.y}`; const c1 = project(r.c1), c2 = project(r.c2); return `M${a.x},${a.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`; }
export function sceneSVG(scene, { selected = [], selection = null, connection = null, projection = '2d', zoom = 1, interactive = true, showAll = false, routeCache = new Map(), focusGroup = null, previewIds = [], routes: givenRoutes = null, locks = new Map() } = {}) {
    const p = scene.project, v = scene.view, is3 = projection === '3d';
    const proj = is3 ? project3D : p => p;
    const selectedSet = new Set(selected);
    if (selection?.type === 'hex')
        selectedSet.add(selection.id);
    const groupSelected = selection?.type === 'cluster' ? selection.id : null;
    const visibleCells = new Set(scene.cells.filter(c => showAll || !focusGroup || c.clusterId === focusGroup || selectedSet.has(c.id)).map(c => c.id));
    let relations = p.relations;
    if (!showAll && p.notes.length > 800)
        relations = relations.filter(r => r.id === selection?.id || [r.from.id, r.to.id].some(id => selectedSet.has(id) || id === groupSelected)).slice(0, 800);
    else if (!showAll && v.preferences.semanticZoom && p.notes.length > 300 && zoom < .38)
        relations = relations.filter(r => r.id === selection?.id || r.from.type === 'cluster' || r.to.type === 'cluster' || [r.from.id, r.to.id].some(id => selectedSet.has(id)));
    if (focusGroup)
        relations = relations.filter(r => r.id === selection?.id || [r.from, r.to].some(ep => ep.type === 'cluster' ? ep.id === focusGroup : visibleCells.has(ep.id)));
    const routes = givenRoutes ? givenRoutes.filter(r => relations.some(x => x.id === r.id)) : routeRelations(scene, relations, routeCache);
    const editorial = is3 ? editorial3D(scene, routes) : null;
    let html = '', deferredEdges = '';
    if (v.grammar === 'axes') {
        const origin = proj({ x: -680, y: 430 }), xend = proj({ x: 685, y: 430 }), yend = proj({ x: -680, y: -425 });
        html += `<g class="axes-drawing" aria-label="Eixos ${esc(v.axes.x.label)} e ${esc(v.axes.y.label)}"><path d="M${origin.x},${origin.y}L${xend.x},${xend.y} M${origin.x},${origin.y}L${yend.x},${yend.y}" fill="none" stroke="#8D8478" stroke-width="1.4" marker-end="url(#arrow-ink)"/>`;
        for (const i of [.25, .5, .75]) {
            const a = proj({ x: -680 + 1360 * i, y: 430 }), b = proj({ x: -680 + 1360 * i, y: -420 }), c = proj({ x: -680, y: 430 - 850 * i }), d = proj({ x: 680, y: 430 - 850 * i });
            html += `<path d="M${a.x},${a.y}L${b.x},${b.y} M${c.x},${c.y}L${d.x},${d.y}" stroke="#C9C0B2" stroke-width=".8" stroke-dasharray="3 8"/>`;
        }
        const xlabel = proj({ x: 0, y: 488 }), ylabel = proj({ x: -688, y: -456 });
        html += `<text x="${xlabel.x}" y="${xlabel.y}" text-anchor="middle" class="axis-name">${esc(v.axes.x.label)}</text><text x="${ylabel.x}" y="${ylabel.y}" class="axis-name">${esc(v.axes.y.label)}</text>`;
        for (const [pt, label] of [[{ x: -665, y: 462 }, `${v.axes.x.low} · ${v.axes.x.min}`], [{ x: 575, y: 462 }, `${v.axes.x.high} · ${v.axes.x.max}`], [{ x: -665, y: -395 }, `${v.axes.y.high} · ${v.axes.y.max}`]]) {
            const a = proj(pt);
            html += `<text x="${a.x}" y="${a.y}" class="axis-limit">${esc(label)}</text>`;
        }
        html += '</g>';
    }
    if (v.preferences.hulls && v.grammar !== 'axes')
        for (const g of scene.groups) {
            const relevant = !focusGroup || focusGroup === g.id;
            for (const loop of g.loops) {
                const d = is3 ? smoothClosedPath(loop.points.map(p => proj(p))) : loop.path;
                const selected = groupSelected === g.id, origin = connection?.type === 'cluster' && connection.id === g.id;
                const projectPath = points => smoothClosedPath(is3 ? points.map(p => proj(p)) : points);
                html += `<g class="cluster-membrane-group ${selected ? 'is-selected' : ''} ${origin ? 'is-connection-origin' : ''}" data-cluster="${esc(g.id)}">`;
                html += `<path d="${d}" class="cluster-underlay" fill="none" stroke="${g.color}" stroke-opacity="${relevant ? '.035' : '.012'}" stroke-width="8" pointer-events="none"/>`;
                if (!is3) html += `<path d="${d}" class="cluster-fill" fill="${g.color}" fill-opacity="${relevant ? '.038' : '.012'}" pointer-events="none"/><path d="${d}" class="cluster-grain" fill="url(#cluster-grain)" opacity="${relevant ? '.17' : '.05'}" pointer-events="none"/>`;
                html += `<path d="${projectPath(loop.inner)}" class="cluster-topoline" fill="none" stroke="${g.color}" stroke-opacity="${relevant ? '.28' : '.08'}" stroke-width=".65" vector-effect="non-scaling-stroke" pointer-events="none"/><path d="${projectPath(loop.outer)}" class="cluster-topoline outer" fill="none" stroke="${g.color}" stroke-opacity="${relevant ? '.24' : '.07'}" stroke-width=".55" stroke-dasharray="1 4" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
                html += `<path d="${d}" class="territory-membrane cluster-contour" fill="none" stroke="${selected || origin ? '#327FCE' : g.color}" stroke-opacity="${relevant ? '.82' : '.22'}" stroke-width="${selected || origin ? 2 : 1.15}" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
                if (interactive && relevant) html += `<path d="${d}" class="cluster-hit" fill="transparent" stroke="transparent" stroke-width="18" data-entity="cluster" data-id="${esc(g.id)}"/>`;
                html += `</g>`;
            }
        }
    if (v.preferences.relations)
        for (const r of routes) {
            const segmentStart = html.length;
            const sel = selection?.type === 'relation' && selection.id === r.id;
            const route3 = is3 ? r.points.map((pt,i) => { const a=project3D(pt,relationHeight(scene,r,i/(r.points.length-1||1))); return `${i?'L':'M'}${a.x},${a.y}`; }).join(' ') : r.d;
            const attrs = interactive ? entityAttrs('relation', r.id, `${relationName(p, r.from)} → ${relationName(p, r.to)}${r.label ? ': ' + r.label : ''}`, sel) : '';
            const territoryLink = r.from.type === 'cluster' || r.to.type === 'cluster';
            html += `<g ${attrs} class="relation ${sel ? 'is-selected' : ''} ${territoryLink ? 'territory-relation' : ''}" data-kind="${r.effective}" data-from-type="${r.from.type}" data-to-type="${r.to.type}"><title>${r.from.type === 'cluster' ? 'Território: ' : 'Hexágono: '}${esc(relationName(p, r.from))} → ${r.to.type === 'cluster' ? 'território: ' : 'hexágono: '}${esc(relationName(p, r.to))}${r.label ? ' · ' + esc(r.label) : ''}</title><path class="relation-hit" d="${route3}" fill="none" stroke="transparent" stroke-width="18" vector-effect="non-scaling-stroke"/>${!is3 && r.effective !== 'edge' ? `<path class="relation-underlay" d="${route3}" fill="none" stroke="#F4EFE5" stroke-width="4.5" stroke-opacity=".92" vector-effect="non-scaling-stroke" pointer-events="none"/>` : ''}<path class="relation-line" opacity="${is3 ? 0 : 1}" d="${route3}" fill="none" stroke="${sel ? '#327FCE' : '#736B60'}" stroke-width="${r.effective === 'edge' ? (sel ? 5 : 3) : (sel ? 2 : territoryLink ? 1.45 : 1.2)}" stroke-linecap="round" vector-effect="non-scaling-stroke" ${r.effective !== 'edge' ? `marker-end="url(#arrow-${sel ? 'blue' : 'ink'})"` : ''}/>`;
            if (r.effective !== 'edge') {
                const port = is3 ? project3D(r.a, relationHeight(scene, r, 0)) : r.a;
                html += `<circle class="relation-port" cx="${port.x}" cy="${port.y}" r="${territoryLink ? 4.5 : 3.2}" fill="#FFFDF8" stroke="${sel ? '#327FCE' : '#736B60'}" stroke-width="1.2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
            }
            if (r.direction && !is3) {
                const a = proj(r.direction.a), b = proj(r.direction.b);
                html += `<path d="M${a.x},${a.y}L${b.x},${b.y}" stroke="${sel ? '#327FCE' : '#625D54'}" stroke-width="2" marker-end="url(#arrow-${sel ? 'blue' : 'ink'})"/>`;
            }
            if (r.label) {
                const l = is3 ? editorial.labels.get(r.id) : proj(r.labelPoint);
                const width = l.width || measureLabel(r.label,12) + 20;
                html += `<rect x="${l.x - width / 2}" y="${l.y - 13}" width="${width}" height="25" rx="5" fill="#FFFDF8" fill-opacity=".98" stroke="#D8CDBD" stroke-width=".65"/><text class="relation-label" x="${l.x}" y="${l.y + 4}" text-anchor="middle">${esc(r.label)}</text>`;
            }
            html += '</g>';
            if (sel && r.effective === 'curve' && interactive) {
                const h = is3 ? project3D(r.handle,relationHeight(scene,r,.5)) : proj(r.handle), mid = is3 ? project3D(r.points[Math.floor(r.points.length/2)],relationHeight(scene,r,.5)) : proj(r.points[Math.floor(r.points.length / 2)]);
                html += `<path class="route-guide" d="M${mid.x},${mid.y}L${h.x},${h.y}" stroke="#327FCE" stroke-dasharray="4 5" fill="none"/><g data-handle="route" data-id="${esc(r.id)}" role="slider" tabindex="0" aria-label="Ponto de controle da relação" aria-valuetext="Arraste para ajustar o traçado" class="route-handle"><rect x="${h.x - 8}" y="${h.y - 8}" width="16" height="16" rx="4" fill="#FFFDF8" stroke="#327FCE" stroke-width="2"/><circle cx="${h.x}" cy="${h.y}" r="2" fill="#327FCE"/></g>`;
            }
            if (r.effective === 'edge') {
                deferredEdges += html.slice(segmentStart);
                html = html.slice(0, segmentStart);
            }
        }
    // The labels are DOM/SVG text even in WebGL. The GPU never becomes the only accessible representation.
    for (const c of (is3 ? [...scene.cells].sort((a,b)=>project3D({x:a.px,y:a.py},semanticHeight(scene,a)).depth-project3D({x:b.px,y:b.py},semanticHeight(scene,b)).depth) : scene.cells)) {
        const selected = selectedSet.has(c.id) || (groupSelected != null && c.clusterId === groupSelected);
        const conn = connection?.type === 'hex' && connection.id === c.id;
        const lock = locks.get(c.id);
        const lockColor = safeColor(lock?.color) ? lock.color : '#8D7759';
        const relevant = visibleCells.has(c.id);
        if (!relevant && is3)
            continue;
        const z = is3 ? semanticHeight(scene, c) : 0;
        const point = is3 ? project3D({ x: c.px, y: c.py }, z) : { x: c.px, y: c.py };
        const coords = hexPoints(c.px, c.py, is3 ? TILE_TOP_RADIUS : HEX - 3).map(a => is3 ? project3D(a, z) : a);
        const opacity = previewIds.includes(c.id) ? .38 : relevant ? 1 : .18;
        const lockLabel = lock ? ` Em edição por ${lock.displayName}.` : '';
        const attrs = interactive && relevant ? entityAttrs('hex', c.id, `${c.title}. ${c.clusterId ? scene.groupMap.get(c.clusterId)?.title : 'Sem grupo'}. ${c.summary}${lockLabel}`, selected) : `data-read="${esc(c.id)}"`;
        html += `<g ${attrs} class="hex-unit ${selected ? 'is-selected' : ''} ${conn ? 'is-origin' : ''} ${lock ? 'is-locked' : ''}" opacity="${opacity}" data-q="${c.q}" data-r="${c.r}"><title>${esc(c.title)}${c.summary ? ' — ' + esc(c.summary) : ''}${lock ? ` · Em edição por ${esc(lock.displayName)}` : ''}</title>`;
        if (!is3)
            html += `<polygon class="hex-paper" points="${pointString(coords)}" fill="${c.appearance.color}" stroke="${selected || conn ? '#327FCE' : c.appearance.color}" stroke-width="${selected || conn ? 2.8 : 1.2}" filter="url(#paper-shadow)"/>`;
        else {
            const silhouette=convexHull([...coords,...hexPoints(c.px,c.py,TILE_RADIUS).map(a=>project3D(a,0))]);
            html+=`<polygon class="webgl-volume-hit" points="${pointString(silhouette)}" fill="transparent"/>`;
            html += `<polygon class="hex-paper webgl-hit" points="${pointString(coords)}" fill="transparent" stroke="${selected || conn ? '#327FCE' : 'transparent'}" stroke-width="2.4"/>`;
        }
        if (lock)
            html += `<polygon class="lease-outline" points="${pointString(coords)}" style="--collaborator:${lockColor}" pointer-events="none"/>`;
        const style = c.appearance;
        const textColor = contrastText(style.color);
        const src = imageSource(style.image, p);
        const clipId = `clip-${esc(c.id)}`;
        const relative = coords.map(a => ({x:a.x-point.x,y:a.y-point.y}));
        const media = style.mode === 'media-text' && (src || style.icon);
        const fit = fitTitle(c.title,relative,{maxSize:18.5,padding:(is3?4.8:5.2)+Math.max(0,1/zoom-1),media:Boolean(media)});
        if (src && ['background', 'image'].includes(style.mode)) {
            html += `<clipPath id="${clipId}"><polygon points="${pointString(coords)}"/></clipPath>`;
            const x=project3D({x:1,y:0}),y=project3D({x:0,y:1});
            const matrix=is3?`matrix(${x.x},${x.y},${y.x},${y.y},${point.x},${point.y})`:`translate(${point.x},${point.y})`;
            html += `<g clip-path="url(#${clipId})" pointer-events="none"><image href="${esc(src)}" x="${-HEX*.91}" y="${-HEX}" width="${HEX*1.82}" height="${HEX*2}" transform="${matrix}" preserveAspectRatio="xMidYMid slice"/></g>`;
            if (style.mode === 'background') html += `<polygon points="${pointString(coords)}" fill="#FFFDF8" fill-opacity=".76" pointer-events="none"/>`;
        }
        if (v.preferences.labels && !(src && style.mode === 'image')) {
            if (media && src) html += `<image href="${esc(src)}" class="hex-media" x="${point.x-fit.mediaBox.size/2}" y="${point.y+fit.mediaBox.y-fit.mediaBox.size/2}" width="${fit.mediaBox.size}" height="${fit.mediaBox.size}" preserveAspectRatio="xMidYMid meet" pointer-events="none"/>`;
            else if (media && style.icon) {const fs=Math.min(fit.mediaBox.size*.9,fit.mediaBox.size*fit.mediaBox.size*.9/Math.max(.01,measureLabel(style.icon,fit.mediaBox.size*.9)));html += `<text class="hex-icon" x="${point.x}" y="${point.y+fit.mediaBox.y+fs*.30}" text-anchor="middle" font-size="${fs}" font-family="Georgia,serif" fill="${textColor}" pointer-events="none">${esc(style.icon)}</text>`;}
            html += `<text class="hex-title" data-font-size="${fit.fontSize}" style="font-size:${fit.fontSize}px;letter-spacing:0" x="${point.x}" y="${point.y+fit.baseline}" text-anchor="middle" fill="${textColor}" pointer-events="none">${fit.lines.map((line,i)=>`<tspan x="${point.x}" dy="${i?fit.lineHeight:0}" textLength="${Math.max(.000001,Math.min(fit.width,measureLabel(line,fit.fontSize)))}" lengthAdjust="spacingAndGlyphs">${esc(line)}</tspan>`).join('')}</text>`;
            if (c.body && !media && fit.lines.length < 4) {
                const low=Math.max(...relative.map(p=>p.y))*.78;
                html += `<path d="M${point.x-5},${point.y+low}h10M${point.x-3},${point.y+low+2.6}h6" stroke="${selected?'#327FCE':textColor}" stroke-width="1.1" stroke-linecap="round" pointer-events="none"/>`;
            }
            if (safeHttp(style.image)) html += `<text x="${point.x+fit.width/2-4}" y="${point.y+fit.y}" class="network-symbol" aria-hidden="true">↗</text>`;
        }
        else if ((selected || conn) && !v.preferences.labels) html += `<circle cx="${point.x}" cy="${point.y}" r="5" fill="#327FCE"/>`;
        if (selected)
            html += `<circle cx="${point.x}" cy="${point.y + Math.min(...relative.map(p=>p.y)) + 5}" r="4" fill="#327FCE" stroke="#FFFDF8" stroke-width="1.5" pointer-events="none"/>`;
        if (lock) {
            const badgeX = point.x + (is3 ? 28 : 43), badgeY = point.y - (is3 ? 25 : 38);
            const initial = String(lock.displayName || '?').trim().charAt(0).toUpperCase() || '?';
            const movingLabel = `${String(lock.displayName || 'Outra pessoa').trim().slice(0, 28)} movendo`;
            const badgeWidth = Math.min(210, Math.max(112, movingLabel.length * 6.4 + 43));
            const badgeScale = 1 / Math.max(.22, zoom);
            html += `<g class="lease-badge" style="--collaborator:${lockColor}" transform="translate(${badgeX},${badgeY}) scale(${badgeScale})" pointer-events="none" aria-hidden="true"><rect x="-13" y="-13" width="${badgeWidth}" height="26" rx="13"/><circle cx="0" cy="0" r="12"/><text class="lease-initial" x="0" y="4" text-anchor="middle">${esc(initial)}</text><text class="lease-name" x="17" y="4">${esc(movingLabel)}</text></g>`;
        }
        html += '</g>';
    }
    html += deferredEdges;
    if (v.grammar !== 'axes' && v.preferences.labels)
        for (const t of scene.titles) {
            if (focusGroup && focusGroup !== t.id)
                continue;
            const pt = is3 ? editorial.titles.get(t.id) : proj({ x: t.x, y: t.y });
            const selected = groupSelected === t.id;
            const attrs = interactive ? entityAttrs('cluster', t.id, `${t.title}. Grupo com ${t.count} unidades.`, selected) : '';
            html += `<g ${attrs} class="cluster-heading ${selected ? 'is-selected' : ''}"><rect x="${pt.x - 8}" y="${pt.y - 35}" width="${is3?pt.box.width:t.box.width+8}" height="51" rx="4" fill="transparent"/><text x="${pt.x}" y="${pt.y}" class="territory-title" fill="${selected ? '#327FCE' : '#403A33'}">${esc(t.title)}<tspan class="territory-count" dx="12" dy="-9">${String(t.count).padStart(2, '0')}</tspan></text><path d="M${pt.x},${pt.y + 12}h${Math.min(54, (is3?pt.box.width:t.box.width) / 4)}" stroke="${t.color}" stroke-width="2.4"/></g>`;
        }
    for (const a of scene.annotations) {
        const pt = proj({ x: a.x, y: a.y });
        const selected = selection?.type === 'annotation' && selection.id === a.id;
        const h = a.box.height;
        const attrs = interactive ? entityAttrs('annotation', a.id, `${a.title}. Texto livre.`, selected) : '';
        html += `<g ${attrs} class="canvas-annotation ${selected ? 'is-selected' : ''}"><rect x="${pt.x - 9}" y="${pt.y - 10}" width="${a.width + 18}" height="${h + 16}" rx="5" fill="${a.variant === 'note' ? '#FFFDF8' : 'transparent'}" stroke="${selected ? '#327FCE' : a.variant === 'note' ? '#DBD1BF' : 'transparent'}" stroke-width="1.5"/>`;
        if (a.variant === 'editorial')
            html += `<path d="M${pt.x - 12},${pt.y}v${Math.min(h, 100)}" stroke="#C99068" stroke-width="2"/>`;
        html += `<foreignObject x="${pt.x}" y="${pt.y}" width="${a.width}" height="${h}" pointer-events="none"><div xmlns="http://www.w3.org/1999/xhtml" class="annotation-body ${esc(a.variant)}" style="font-size:${a.size}px;text-align:${esc(a.align)}"><div class="annotation-caption">${esc(a.title)}</div>${renderMarkdown(a.body, p)}</div></foreignObject>`;
        if (selected && interactive)
            html += `<rect x="${pt.x + a.width - 5}" y="${pt.y + h - 5}" width="10" height="10" fill="#FFFDF8" stroke="#327FCE" data-handle="resize-note" data-id="${esc(a.id)}" role="slider" tabindex="0" aria-label="Largura da anotação" aria-valuenow="${a.width}"/>`;
        html += '</g>';
    }
    return { html, routes };
}
export const MAP_CSS = `.hex-title{font:500 18px Georgia,serif;fill:#302D28;letter-spacing:-.2px}.territory-title{font:32px Georgia,serif;letter-spacing:-.8px}.territory-count{font:11px system-ui,sans-serif;fill:#8E8476;letter-spacing:1px}.relation-label{font:12px system-ui,sans-serif;fill:#746B5F}.axis-name{font:21px Georgia,serif;fill:#51483E}.axis-limit{font:12px system-ui,sans-serif;fill:#776D60}.annotation-body{color:#625449;font-family:Georgia,serif;line-height:1.35}.annotation-caption{font:9px system-ui,sans-serif;letter-spacing:1.8px;margin:0 0 9px;color:#9E795E}.annotation-body p{margin:0 0 10px}.annotation-body h2{font-size:1.2em;margin:0 0 8px}.annotation-body.title .annotation-caption{font:inherit;font-size:1.4em;color:#403A33}.annotation-body.title p{font-size:.7em}.network-symbol{font:13px system-ui;fill:#7C6E5B}.image-reference{display:block;padding:12px;border:1px solid #DAD0C0;font-family:system-ui;font-size:13px}.image-reference small{display:block}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}a{color:#25699D}`;
export function exportSVG(project) { const scene = prepareScene(project); const box = scene.box; const { html } = sceneSVG(scene, { interactive: false, showAll: true, zoom: 1 }); return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="${Math.ceil(box.width)}" height="${Math.ceil(box.height)}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" role="img" aria-labelledby="map-title map-description"><title id="map-title">${esc(project.meta.title)}</title><desc id="map-description">${esc(project.meta.description)}. ${project.notes.length} unidades; ${project.clusters.length} grupos. ${project.relations.map(r => `${relationName(project, r.from)} para ${relationName(project, r.to)}${r.label ? ': ' + r.label : ''}`).map(esc).join('. ')}</desc><style>${MAP_CSS}</style>${svgDefs()}<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="#F4EFE5"/>${html}</svg>`; }
