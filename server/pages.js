import { createHash } from 'node:crypto';

/** Hash-authorized inline bundles, without relaxing the editor's CSP. */
export function pageCsp(html, {collaboration = false} = {}) {
  const hashes = [...html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/gi)].reduce((result, match) => {
    result[match[1].toLowerCase()].add(`'sha256-${createHash('sha256').update(match[2]).digest('base64')}'`);
    return result;
  }, {script:new Set(),style:new Set()});
  const scripts = [...hashes.script].join(' ') || "'none'";
  const styles = [...hashes.style].join(' ') || "'none'";
  return `default-src 'none'; script-src ${scripts}; style-src ${styles}; img-src data: blob:; connect-src ${collaboration ? "'self' ws: wss:" : "'none'"}; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'`;
}

export function hostedLanding(html) {
  return html.replace('data-service="local"', 'data-service="hosted"')
    .replaceAll('href="./index.html"', 'href="/index.html"')
    .replaceAll('href="./hexmap-source.zip"', 'href="/hexmap-source.zip"');
}
