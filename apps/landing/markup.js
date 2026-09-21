import { icon } from '../studio/src/icons.js';

/** Keep all SVG ids isolated when several snapshots appear in the same document. */
export function namespaceSVG(markup, prefix) {
  const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  let result = prepareLandingSVG(markup);
  for (const id of ids) {
    result = result.replaceAll(`id="${id}"`, `id="${prefix}-${id}"`)
      .replaceAll(`url(#${id})`, `url(#${prefix}-${id})`);
  }
  return result.replace(/aria-labelledby="([^"]+)"/g, (_match, value) => `aria-labelledby="${value.split(' ').map(id => `${prefix}-${id}`).join(' ')}"`);
}

// SVG snapshots must not inject global CSS or require unsafe style attributes.
export function prepareLandingSVG(markup) {
  return markup.replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/ style="font-size:([0-9.]+)px;letter-spacing:0"/g, ' font-size="$1" letter-spacing="0"');
}

export function landingIcon(name) {
  if (name === 'reset') return icon('refresh');
  if (name === 'left') return icon('arrow').replace('<path ', '<path transform="rotate(180 12 12)" ');
  if (name === 'code') return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/></svg>';
  return icon(name);
}

export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = landingIcon(element.dataset.icon); });
}
