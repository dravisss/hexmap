import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import WebSocket from 'ws';

import { assertProject, createNote, createRelation, duplicateView, emptyProject } from '../../apps/studio/src/core.js';
import { applyCommand, applyEffects } from '../../apps/studio/src/commands.js';

const origin = String(process.env.HEXMAP_LOAD_ORIGIN || '').replace(/\/$/, '');
const endpoint = String(process.env.HEXMAP_LOAD_ENDPOINT || origin).replace(/\/$/, '');
const grantFile = process.env.HEXMAP_LOAD_GRANT_FILE;
const durationSeconds = Number(process.env.HEXMAP_LOAD_SECONDS || 1800);
const targetRttMs = Number(process.env.HEXMAP_LOAD_RTT_MS || 150);
const identities = Number(process.env.HEXMAP_LOAD_IDENTITIES || 20);
const extraTabs = Number(process.env.HEXMAP_LOAD_EXTRA_TABS || 5);
const presenceHz = Number(process.env.HEXMAP_LOAD_PRESENCE_HZ || 10);
let latencyPaddingOneWayMs = 0;

if (!origin || !grantFile)
  throw new Error('Informe HEXMAP_LOAD_ORIGIN e HEXMAP_LOAD_GRANT_FILE.');
if (identities !== 20 || extraTabs < 5)
  throw new Error('O aceite exige 20 identidades e pelo menos 5 abas adicionais.');

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const percentile = (values, ratio) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(values.length * ratio) - 1)] : null;
const projectHash = project => createHash('sha256').update(JSON.stringify(project)).digest('hex');
const cookieFrom = response => {
  const value = response.headers.getSetCookie?.()[0] || response.headers.get('set-cookie');
  return value?.split(';', 1)[0] || '';
};

async function request(path, { method = 'GET', cookie = '', csrf = '', body, headers: additionalHeaders = {} } = {}) {
  const headers = { origin, ...additionalHeaders };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (csrf) headers['x-hexmap-csrf'] = csrf;
  const response = await fetch(`${endpoint}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(`${method} ${path}: ${response.status} ${payload.error?.code || ''} ${payload.error?.message || ''}`);
  return { response, payload };
}

function referenceProject() {
  const project = emptyProject('Carga colaborativa de referência');
  const body = `${'HexMap colaboração persistente e verificável. '.repeat(210)}\n`;
  for (let index = 0; index < 500; index += 1) {
    const note = createNote(project, {
      id: `load-note-${index}`,
      title: `Unidade de referência ${index + 1}`,
      q: (index % 25) * 4,
      r: Math.floor(index / 25) * 4,
    });
    note.body = `# Unidade ${index + 1}\n\n${body}`;
  }
  for (let index = 0; index < 500; index += 1) {
    createRelation(project, { type: 'hex', id: `load-note-${index}` }, { type: 'hex', id: `load-note-${(index + 1) % 500}` }, 'curve', 'sequência');
    createRelation(project, { type: 'hex', id: `load-note-${index}` }, { type: 'hex', id: `load-note-${(index + 17) % 500}` }, 'curve', 'referência');
  }
  for (let index = 1; index < 5; index += 1)
    duplicateView(project, `Leitura ${index + 1}`);
  return assertProject(project);
}

class LoadClient {
  constructor({ index, roomId, cookie, roomEpoch, revision, noteId, presenceOnly = false }) {
    this.index = index;
    this.roomId = roomId;
    this.cookie = cookie;
    this.roomEpoch = roomEpoch;
    this.revision = revision;
    this.noteId = noteId;
    this.presenceOnly = presenceOnly;
    this.stamps = new Map();
    this.inbox = [];
    this.waiters = [];
    this.errors = [];
    this.presenceSent = 0;
    this.accepted = 0;
  }

  deliver(message) {
    if (message.type === 'command.accepted' && !message.noop) {
      if (message.revision !== this.revision + 1)
        this.errors.push(`gap:${this.revision}->${message.revision}`);
      this.revision = Math.max(this.revision, message.revision);
      for (const item of message.stamps || []) this.stamps.set(item.resource, item.stamp);
      this.project = applyEffects(this.project, message.effects);
    }
    const waiterIndex = this.waiters.findIndex(waiter => waiter.predicate(message));
    if (waiterIndex >= 0) {
      const [waiter] = this.waiters.splice(waiterIndex, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    }
    else this.inbox.push(message);
  }

  wait(predicate, timeoutMs = 15_000) {
    const index = this.inbox.findIndex(predicate);
    if (index >= 0) return Promise.resolve(this.inbox.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const position = this.waiters.indexOf(waiter);
        if (position >= 0) this.waiters.splice(position, 1);
        reject(new Error(`timeout client=${this.index}`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  send(message) {
    this.ws.send(JSON.stringify(message));
  }

  async connect() {
    const socketUrl = `${endpoint.replace(/^http/, 'ws')}/api/v1/rooms/${encodeURIComponent(this.roomId)}/ws`;
    this.ws = new WebSocket(socketUrl, { headers: { Origin: origin, Cookie: this.cookie }, maxPayload: 16 * 1024 * 1024, perMessageDeflate: false });
    this.ws.on('message', raw => {
      const message = JSON.parse(raw.toString());
      setTimeout(() => this.deliver(message), latencyPaddingOneWayMs);
    });
    this.ws.on('error', error => this.errors.push(`socket:${error.message}`));
    await new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.send({ type: 'hello', protocolVersion: 1, roomEpoch: this.roomEpoch, lastRevision: this.revision });
    await this.wait(message => message.type === 'welcome');
    const plan = await this.wait(message => message.type === 'sync.plan');
    const { payload: snapshot } = await request(plan.snapshotUrl, { cookie: this.cookie });
    this.roomEpoch = snapshot.roomEpoch;
    this.revision = snapshot.revision;
    this.project = snapshot.project;
    this.stamps = new Map(snapshot.stamps.map(item => [item.resource, item.stamp]));
    this.viewId = snapshot.project.activeView;
    this.send({ type: 'sync.ready', protocolVersion: 1, revision: this.revision });
    await this.wait(message => message.type === 'room.changed' && message.state === 'active');
  }

  async acquire(resources = [`note:${this.noteId}`]) {
    const requestId = randomUUID();
    await sleep(latencyPaddingOneWayMs);
    this.send({ type: 'lease.acquire', protocolVersion: 1, requestId, resources });
    const response = await this.wait(message => (message.type === 'lease.granted' && message.requestId === requestId) || message.type === 'error');
    if (response.type !== 'lease.granted') throw new Error(`lease:${response.code}`);
    return { id: response.lease.id, bootId: response.lease.bootId, fence: response.lease.fence };
  }

  async command(sequence) {
    const lease = await this.acquire();
    const opId = randomUUID();
    const positionResource = `view:${this.viewId}:position:${this.noteId}`;
    const command = {
      name: 'cells.move', viewId: this.viewId, ids: [this.noteId],
      delta: { q: sequence % 2 === 0 ? 1 : -1, r: 0 }, autoGroup: false,
    };
    const envelope = {
      type: 'command.submit', protocolVersion: 1, opId, roomEpoch: this.roomEpoch, baseRevision: this.revision, command,
      expected: [
        { resource: `note:${this.noteId}:existence`, stamp: this.stamps.get(`note:${this.noteId}:existence`) || 0 },
        { resource: `view:${this.viewId}:definition`, stamp: this.stamps.get(`view:${this.viewId}:definition`) || 0 },
        { resource: positionResource, stamp: this.stamps.get(positionResource) || 0 },
      ],
      lease,
    };
    const started = performance.now();
    await sleep(latencyPaddingOneWayMs);
    const sentAt = Date.now();
    this.send(envelope);
    const response = await this.wait(message => (message.type === 'command.accepted' || message.type === 'command.rejected') && message.opId === opId, 30_000);
    const latency = performance.now() - started;
    this.send({ type: 'lease.release', protocolVersion: 1, lease });
    if (response.type !== 'command.accepted') throw new Error(`command:${response.code}`);
    this.accepted += 1;
    const committedAt = Date.parse(response.committedAt);
    return { latency, serverObserved: committedAt - sentAt, returnObserved: Date.now() - committedAt };
  }

  async structuralCommand(sequence) {
    const relation = this.project.relations[this.index % this.project.relations.length];
    const command = {
      name: 'project.mutate',
      label: 'Burst estrutural de carga',
      effects: [{ kind: 'relation.upsert', entity: { ...relation, label: `burst-${sequence}-${this.index}` } }],
    };
    const execution = applyCommand(this.project, command);
    const lease = await this.acquire(execution.leaseResources);
    const opId = randomUUID();
    const envelope = {
      type: 'command.submit', protocolVersion: 1, opId, roomEpoch: this.roomEpoch, baseRevision: this.revision, command,
      expected: execution.readSet.map(resource => ({ resource, stamp: this.stamps.get(resource) || 0 })), lease,
    };
    const started = performance.now();
    await sleep(latencyPaddingOneWayMs);
    const sentAt = Date.now();
    this.send(envelope);
    const response = await this.wait(message => (message.type === 'command.accepted' || message.type === 'command.rejected') && message.opId === opId, 30_000);
    const latency = performance.now() - started;
    this.send({ type: 'lease.release', protocolVersion: 1, lease });
    if (response.type !== 'command.accepted') throw new Error(`structural:${response.code}`);
    const committedAt = Date.parse(response.committedAt);
    return { latency, serverObserved: committedAt - sentAt, returnObserved: Date.now() - committedAt };
  }

  startPresence() {
    this.presenceTimer = setInterval(() => {
      if (this.ws.readyState !== WebSocket.OPEN) return;
      this.send({ type: 'presence.update', protocolVersion: 1, selectedIds: [this.noteId], viewId: this.viewId, projection: this.index % 2 ? '3d' : '2d' });
      this.presenceSent += 1;
    }, 1000 / presenceHz);
  }

  close() {
    clearInterval(this.presenceTimer);
    this.ws?.close();
  }

  async reconnect(delayMs = 2000) {
    clearInterval(this.presenceTimer);
    if (this.ws?.readyState < WebSocket.CLOSING) {
      const closed = once(this.ws, 'close');
      this.ws.close();
      await closed;
    }
    await sleep(delayMs);
    this.inbox = [];
    await this.connect();
    this.startPresence();
  }
}

const grant = readFileSync(grantFile, 'utf8').trim();
const project = referenceProject();
const projectBytes = Buffer.byteLength(JSON.stringify(project));

const activated = await request('/api/v1/creator-grants/redeem', { method: 'POST', body: { grant, displayName: 'Carga 01' } });
const ownerCookie = cookieFrom(activated.response);
const ownerSession = await request('/api/v1/session', { cookie: ownerCookie });
const created = await request('/api/v1/rooms', {
  method: 'POST', cookie: ownerCookie, csrf: ownerSession.payload.csrfToken,
  headers: { 'idempotency-key': randomUUID() }, body: { project },
});
const roomId = created.payload.roomId;
const invite = await request(`/api/v1/rooms/${roomId}/invites`, {
  method: 'POST', cookie: ownerCookie, csrf: ownerSession.payload.csrfToken, body: { role: 'editor' },
});

const sessions = [{ cookie: ownerCookie, name: 'Carga 01' }];
for (let index = 1; index < identities; index += 1) {
  const redeemed = await request('/api/v1/invites/redeem', { method: 'POST', body: { invite: invite.payload.token, displayName: `Carga ${String(index + 1).padStart(2, '0')}` } });
  sessions.push({ cookie: cookieFrom(redeemed.response), name: `Carga ${index + 1}` });
}

const clients = sessions.map((session, index) => new LoadClient({
  index, roomId, cookie: session.cookie, roomEpoch: created.payload.roomEpoch,
  revision: 0, noteId: `load-note-${index}`,
}));
for (let index = 0; index < extraTabs; index += 1)
  clients.push(new LoadClient({ index: identities + index, roomId, cookie: sessions[index].cookie, roomEpoch: created.payload.roomEpoch, revision: 0, noteId: `load-note-${index}`, presenceOnly: true }));

await Promise.all(clients.map(client => client.connect()));

const calibrationSamples = [];
for (let index = 0; index < 5; index += 1) {
  const started = performance.now();
  const lease = await clients[0].acquire();
  calibrationSamples.push(performance.now() - started);
  clients[0].send({ type: 'lease.release', protocolVersion: 1, lease });
}
const baselineRttMs = percentile(calibrationSamples, .5);
latencyPaddingOneWayMs = Math.max(0, (targetRttMs - baselineRttMs) / 2);

clients.forEach(client => client.startPresence());

const latencies = [];
const commandErrors = [];
const faultEvents = [];
const startedAt = Date.now();
const endsAt = startedAt + durationSeconds * 1000;
const workers = clients.slice(0, identities).map(async (client, index) => {
  let sequence = 0;
  let nextAt = startedAt + index * (1000 / identities);
  while (nextAt < endsAt) {
    const waitMs = nextAt - Date.now();
    if (waitMs > 0) await sleep(waitMs);
    try { latencies.push(await client.command(sequence)); }
    catch (error) { commandErrors.push({ client: index, sequence, error: error.message }); }
    sequence += 1;
    nextAt += 1000;
  }
});

const faultWorker = durationSeconds < 120 ? Promise.resolve() : (async () => {
  const waitUntil = async timestamp => sleep(Math.max(0, timestamp - Date.now()));
  const slowClient = clients[identities];
  await waitUntil(startedAt + durationSeconds * 250);
  slowClient.ws._socket.pause();
  faultEvents.push({ kind: 'slow-client', state: 'paused', atSecond: (Date.now() - startedAt) / 1000 });
  await sleep(5000);
  slowClient.ws._socket.resume();
  faultEvents.push({ kind: 'slow-client', state: 'resumed', atSecond: (Date.now() - startedAt) / 1000 });

  await waitUntil(startedAt + durationSeconds * 500);
  await clients[identities + 1].reconnect();
  faultEvents.push({ kind: 'disconnect', state: 'resynced', atSecond: (Date.now() - startedAt) / 1000 });

  await waitUntil(startedAt + durationSeconds * 750);
  const burst = await Promise.allSettled(clients.slice(0, identities).map((client, index) => client.structuralCommand(index)));
  for (const [index, outcome] of burst.entries()) {
    if (outcome.status === 'fulfilled') latencies.push(outcome.value);
    else commandErrors.push({ client: index, sequence: 'structural-burst', error: outcome.reason.message });
  }
  faultEvents.push({ kind: 'structural-burst', accepted: burst.filter(outcome => outcome.status === 'fulfilled').length, atSecond: (Date.now() - startedAt) / 1000 });
})();

await Promise.all([...workers, faultWorker]);
await sleep(Math.max(1000, targetRttMs * 4));

const finalMetadata = await Promise.all(sessions.map(session => request(`/api/v1/rooms/${roomId}`, { cookie: session.cookie }).then(result => result.payload)));
const canonical = (await request(`/api/v1/rooms/${roomId}/snapshots/latest`, { cookie: sessions[0].cookie })).payload;
const metadataEqual = finalMetadata.every(metadata => metadata.roomEpoch === canonical.roomEpoch && metadata.revision === canonical.revision && metadata.stateHash === canonical.hash);
const clientRevisionsEqual = clients.every(client => client.revision === canonical.revision);
const clientHashes = clients.map(client => projectHash(client.project));
const clientStatesEqual = clientHashes.every(hash => hash === canonical.hash);
const gaps = clients.flatMap(client => client.errors);
const presenceSent = clients.reduce((sum, client) => sum + client.presenceSent, 0);
clients.forEach(client => client.close());

const elapsedSeconds = (Date.now() - startedAt) / 1000;
const totalLatencies = latencies.map(item => item.latency);
const serverObserved = latencies.map(item => item.serverObserved);
const returnObserved = latencies.map(item => item.returnObserved);
const result = {
  ok: commandErrors.length === 0 && gaps.length === 0 && metadataEqual && clientRevisionsEqual && clientStatesEqual && percentile(totalLatencies, .95) <= 500,
  origin,
  endpoint,
  roomId,
  durationSeconds: elapsedSeconds,
  network: {
    targetRttMs,
    baselineRttMs,
    injectedPaddingRttMs: latencyPaddingOneWayMs * 2,
    calibrationSamplesMs: calibrationSamples,
  },
  identities,
  connections: clients.length,
  project: { notes: project.notes.length, relations: project.relations.length, views: project.views.length, bytes: projectBytes },
  commands: {
    accepted: latencies.length, errors: commandErrors.length, perSecondDuringRun: latencies.length / durationSeconds,
    p50Ms: percentile(totalLatencies, .5), p95Ms: percentile(totalLatencies, .95), maxMs: totalLatencies.length ? Math.max(...totalLatencies) : null,
    serverObservedP50Ms: percentile(serverObserved, .5), serverObservedP95Ms: percentile(serverObserved, .95),
    returnObservedP50Ms: percentile(returnObserved, .5), returnObservedP95Ms: percentile(returnObserved, .95),
  },
  presence: { sent: presenceSent, perSecond: presenceSent / elapsedSeconds },
  faults: faultEvents,
  final: { revision: canonical.revision, hash: canonical.hash, metadataEqual, clientRevisionsEqual, clientStatesEqual, distinctClientHashes: new Set(clientHashes).size, gaps: gaps.length },
  sampleErrors: commandErrors.slice(0, 10),
};

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
