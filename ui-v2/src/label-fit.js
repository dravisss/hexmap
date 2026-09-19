/** Typography shared by the live SVG and portable publication.
 * Never truncates the canonical title. Fits actual glyph widths, not character counts.
 * DOM text remains searchable and accessible at every zoom level.
 */
const layouts = new Map();
let ctx;
export function measureLabel(text, size) {
    if (typeof document !== 'undefined') {
        ctx ??= document.createElement('canvas').getContext('2d');
        if (ctx) { ctx.font = `500 ${size}px Georgia, serif`; return ctx.measureText(text).width; }
    }
    // Conservative deterministic estimate for server-side SVG export (no installed font required).
    return Array.from(text).reduce((w, c) => w + (/\s/.test(c) ? .28 : /[ilI1.,:;!'|]/.test(c) ? .31 : /[MW@%]/.test(c) ? .93 : /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(c) ? .72 : .56), 0) * size;
}
export function pointInConvex(point, polygon, padding = 0) {
    let sign = 0;
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
        if (padding && Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y) < padding) return false;
        if (Math.abs(cross) < 1e-7) continue;
        const s = Math.sign(cross); if (sign && sign !== s) return false; sign = s;
    }
    return true;
}
function wrapWords(text, width, size, measure) {
    const words = String(text).trim().split(/\s+/).filter(Boolean), lines = [];
    let line = '';
    for (const word of words) {
        if (measure(word, size) > width) return null; // Reduce type before splitting a word.
        const candidate = line ? line + ' ' + word : word;
        if (measure(candidate, size) > width) { lines.push(line); line = word; } else line = candidate;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
}
export function fitTitle(title, polygon, { maxSize = 18.5, padding = 4.8, media = false, measure = measureLabel, cache = true } = {}) {
    if(measure!==measureLabel)cache=false;
    const key = `${title}\0${polygon.map(p => p.x.toFixed(2)+','+p.y.toFixed(2)).join(';')}|${maxSize}|${padding}|${media}`;
    if (cache && layouts.has(key)) return layouts.get(key);
    const xMax = Math.min(Math.abs(Math.min(...polygon.map(p => p.x))), Math.max(...polygon.map(p => p.x)));
    const yMax = Math.min(Math.abs(Math.min(...polygon.map(p => p.y))), Math.max(...polygon.map(p => p.y)));
    let best = null;
    for (const heightRatio of [.40, .5, .60, .7, .8]) {
        const hh = Math.max(3, yMax * heightRatio * (media ? .6 : 1));
        const cy = media ? yMax*.32 : 0;
        let left = 0, right = xMax;
        for (let i = 0; i < 15; i++) {
            const w = (left + right) / 2;
            if ([-w,w].every(x => [cy-hh,cy+hh].every(y => pointInConvex({x,y},polygon,padding)))) left=w; else right=w;
        }
        const width = Math.max(1, left * 2), height = hh * 2;
        let lo = 0.000001, hi = maxSize, chosen = null;
        for (let i=0;i<19;i++) {
            const size = (lo+hi)/2, lines=wrapWords(title,width,size,measure), fits=lines && lines.length*size*1.16 <= height;
            if (fits) { lo=size; chosen=lines; } else hi=size;
        }
        const size = Math.max(0.000001,Math.floor(lo * 1000000) / 1000000), lines = wrapWords(title,width,size,measure) || chosen || [String(title)];
        const score = size - Math.max(0,lines.length-3)*.07;
        if (!best || score > best.score) best={fontSize:size,lines,lineHeight:size*1.16,width,height,x:-width/2,y:cy-height/2,baseline:cy-(lines.length-1)*size*1.16/2+size*.30,score};
    }
    if(media){let size=Math.min(24,yMax*.45);const cy=-yMax*.45;while(size>.2&&![-size/2,size/2].every(x=>[cy-size/2,cy+size/2].every(y=>pointInConvex({x,y},polygon,padding))))size*=.9;best.mediaBox={size,y:cy};}
    if (cache) { if(layouts.size>6000) layouts.clear(); layouts.set(key,best); }
    return best;
}
export function clearLabelCache() { layouts.clear(); }
