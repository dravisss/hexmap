import { assertProject } from './core.js';
import { exportCanonicalJSON, importCanonicalJSON } from './compat.js';

const PREFIX = 'hexmap.landing.handoff.';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_AGE = 24 * 60 * 60 * 1000;
const VALID_ID = /^[a-zA-Z0-9-]{16,80}$/;

export function landingDraftId(search = '') {
  const id = new URLSearchParams(search).get('landing');
  return id && VALID_ID.test(id) ? id : null;
}

/** Writes only on explicit continuation. Never touches the editor's localStorage. */
export function saveLandingHandoff(storage, project, id = globalThis.crypto.randomUUID(), now = Date.now()) {
  if (!VALID_ID.test(id)) throw new Error('Identificador de transferência inválido.');
  const data = exportCanonicalJSON(assertProject(project));
  const envelope = JSON.stringify({version:1, createdAt:now, data});
  if (envelope.length > MAX_BYTES) throw new Error('Este mapa é grande demais para a passagem entre páginas. Baixe o projeto para continuar.');
  storage.setItem(PREFIX + id, envelope);
  return id;
}

export function readLandingHandoff(storage, id, now = Date.now()) {
  if (!id || !VALID_ID.test(id)) return null;
  const raw = storage.getItem(PREFIX + id);
  if (!raw) return null;
  if (raw.length > MAX_BYTES) throw new Error('Transferência acima do limite. Importe o arquivo do projeto.');
  let envelope;
  try { envelope = JSON.parse(raw); }
  catch { throw new Error('A transferência não pôde ser lida. Volte à página inicial e baixe uma cópia.'); }
  if (envelope.version !== 1 || typeof envelope.data !== 'string' || !Number.isFinite(envelope.createdAt) || now - envelope.createdAt > MAX_AGE || envelope.createdAt > now + 60000)
    throw new Error('Esta transferência expirou ou é inválida. Volte à demonstração e tente novamente.');
  return assertProject(importCanonicalJSON(envelope.data));
}

/** SessionStorage adapter scopes the editor's normal recovery to this one demo. */
export function landingScopedStorage(storage, id) {
  if (!VALID_ID.test(id)) throw new Error('Identificador de sessão inválido.');
  const prefix = `hexmap.landing.editor.${id}.`;
  return {
    getItem: key => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
    removeItem: key => storage.removeItem(prefix + key)
  };
}
