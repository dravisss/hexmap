import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

import { createServer } from '../../server/app.js';

const ORIGIN = 'http://127.0.0.1:3100';

function cookieFrom(response) {
  return String(response.headers['set-cookie']).split(';')[0];
}

async function openMcp(url) {
  const client = new Client({ name: 'hexmap-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`));
  await client.connect(transport);
  return { client, transport };
}

function structured(result) {
  assert.equal(result.isError, undefined, JSON.stringify(result));
  return result.structuredContent;
}

test('public remote MCP creates, shares and edits a room visible to a browser participant', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], publicRoomCreation: true });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const { client, transport } = await openMcp(address);
  t.after(() => transport.close());
  const listed = await client.listTools();
  assert.deepEqual(new Set(listed.tools.map(tool => tool.name)), new Set([
    'server_info', 'create_room', 'create_map', 'build_room_map', 'join_room', 'list_rooms', 'read_room', 'apply_command', 'create_invite', 'room_activity',
  ]));

  const created = structured(await client.callTool({
    name: 'create_room',
    arguments: { displayName: 'Agente Atlas', title: 'Sala pública via MCP', idempotencyKey: 'mcp-public-room-1' },
  }));
  assert.match(created.roomId, /^room_/);
  assert.match(created.accessKey, /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(created.revision, 0);

  const invitation = structured(await client.callTool({
    name: 'create_invite',
    arguments: { accessKey: created.accessKey, roomId: created.roomId, role: 'editor' },
  }));
  const invite = new URLSearchParams(new URL(invitation.inviteUrl).hash.slice(1)).get('invite');
  const redeemed = await app.inject({
    method: 'POST',
    url: '/api/v1/invites/redeem',
    headers: { origin: ORIGIN },
    payload: { invite, displayName: 'Pessoa no navegador' },
  });
  assert.equal(redeemed.statusCode, 200, redeemed.body);
  const browserCookie = cookieFrom(redeemed);

  const wsUrl = address.replace('http://', 'ws://') + `/api/v1/rooms/${created.roomId}/ws`;
  const socket = new WebSocket(wsUrl, { headers: { Cookie: browserCookie, Origin: ORIGIN } });
  t.after(() => socket.close());
  const messages = [];
  const waitFor = (type, predicate = () => true) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}: ${JSON.stringify(messages)}`)), 3000);
    const listener = bytes => {
      const message = JSON.parse(bytes.toString());
      messages.push(message);
      if (message.type === type && predicate(message)) {
        clearTimeout(timer);
        socket.off('message', listener);
        resolve(message);
      }
    };
    socket.on('message', listener);
  });
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.send(JSON.stringify({ type: 'hello', protocolVersion: 1, roomEpoch: null, lastRevision: 0 }));
  const welcome = await waitFor('welcome');
  socket.send(JSON.stringify({ type: 'sync.ready', protocolVersion: 1, revision: welcome.revision }));
  await waitFor('room.changed');

  const before = structured(await client.callTool({ name: 'read_room', arguments: { accessKey: created.accessKey, roomId: created.roomId } }));
  const nextMeta = { ...before.project.meta, description: 'Atualizado por um agente via MCP remoto.' };
  const browserUpdate = waitFor('command.accepted', message => message.revision === 1);
  const changed = structured(await client.callTool({
    name: 'apply_command',
    arguments: {
      accessKey: created.accessKey,
      roomId: created.roomId,
      expectedRevision: before.revision,
      operationId: '9d45d9cb-244b-4a4c-a741-7d2d19a3d880',
      command: { name: 'project.mutate', label: 'Atualizou a descrição pelo agente', effects: [{ kind: 'meta.set', value: nextMeta }] },
    },
  }));
  assert.equal(changed.revision, 1);
  assert.equal((await browserUpdate).label, 'Atualizou a descrição pelo agente');

  const after = structured(await client.callTool({ name: 'read_room', arguments: { accessKey: created.accessKey, roomId: created.roomId } }));
  assert.equal(after.revision, 1);
  assert.equal(after.project.meta.description, 'Atualizado por um agente via MCP remoto.');
  const activity = structured(await client.callTool({ name: 'room_activity', arguments: { accessKey: created.accessKey, roomId: created.roomId } }));
  assert.equal(activity.items[0].displayName, 'Agente Atlas');
});

test('public browser session needs only a display name and still enforces CSRF', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], publicRoomCreation: true });
  t.after(() => app.close());
  const anonymous = await app.inject({ method: 'GET', url: '/api/v1/session' });
  assert.equal(anonymous.json().roomCreation, 'public');
  assert.deepEqual(anonymous.json().capabilities, ['startPublicSession']);

  const guest = await app.inject({
    method: 'POST', url: '/api/v1/session/guest', headers: { origin: ORIGIN }, payload: { displayName: 'Visitante' },
  });
  assert.equal(guest.statusCode, 200, guest.body);
  assert.equal(guest.json().authenticated, true);
  assert.deepEqual(guest.json().capabilities, ['createRoom']);

  const withoutCsrf = await app.inject({
    method: 'POST', url: '/api/v1/rooms',
    headers: { origin: ORIGIN, cookie: cookieFrom(guest), 'idempotency-key': 'public-browser-room' },
    payload: { project: { invalid: true } },
  });
  assert.equal(withoutCsrf.statusCode, 403);
  assert.equal(withoutCsrf.json().error.code, 'CSRF');
});

test('create_map turns semantic keys into a complete valid map without model-supplied positions', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], publicRoomCreation: true });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const { client, transport } = await openMcp(address);
  t.after(() => transport.close());
  const created = structured(await client.callTool({
    name: 'create_map',
    arguments: {
      displayName: 'Agente Ecologia',
      title: 'Capitalismo e exaustão dos recursos naturais',
      description: 'Relações entre expansão econômica, extração e limites ecológicos.',
      idempotencyKey: 'semantic-map-capitalism',
      territories: [
        {
          key: 'acumulacao', title: 'Acumulação e crescimento', description: 'Pressões sistêmicas por expansão.',
          units: [
            { key: 'acumulacao-capital', title: 'Acumulação de capital', summary: 'Reinvestimento orientado à expansão.' },
            { key: 'imperativo-crescimento', title: 'Imperativo de crescimento', summary: 'Crescer para preservar posição competitiva.' },
            { key: 'competicao', title: 'Competição', summary: 'Pressão por produtividade e novos mercados.' },
            { key: 'efeito-rebote', title: 'Efeito rebote', summary: 'Ganhos de eficiência podem ampliar o consumo total.' },
          ],
        },
        {
          key: 'extracao', title: 'Extração material', description: 'Conversão de natureza em insumos e energia.',
          units: [
            { key: 'fronteiras-extrativas', title: 'Novas fronteiras extrativas' },
            { key: 'energia', title: 'Consumo de energia' },
            { key: 'materiais', title: 'Fluxos de materiais' },
            { key: 'mercantilizacao', title: 'Mercantilização da natureza' },
          ],
        },
        {
          key: 'custos', title: 'Custos deslocados', description: 'Danos afastados das decisões econômicas.',
          units: [
            { key: 'externalizacao', title: 'Externalização de custos' },
            { key: 'desigualdade', title: 'Distribuição desigual dos impactos' },
            { key: 'regulacao', title: 'Regulação ambiental' },
          ],
        },
        {
          key: 'limites', title: 'Limites ecológicos', description: 'Restrições biofísicas e respostas possíveis.',
          units: [
            { key: 'exaustao', title: 'Exaustão de recursos' },
            { key: 'degradacao', title: 'Degradação de ecossistemas' },
            { key: 'suficiencia', title: 'Suficiência e redução material' },
          ],
        },
      ],
      relations: [
        { from: 'acumulacao-capital', to: 'imperativo-crescimento', label: 'pressiona' },
        { from: 'imperativo-crescimento', to: 'fronteiras-extrativas', label: 'expande' },
        { from: 'fronteiras-extrativas', to: 'exaustao', label: 'acelera' },
        { from: 'externalizacao', to: 'degradacao', label: 'oculta' },
      ],
    },
  }));
  assert.deepEqual(created.map, {
    title: 'Capitalismo e exaustão dos recursos naturais', territories: 4, units: 14, relations: 4,
  });

  const room = structured(await client.callTool({
    name: 'read_room', arguments: { accessKey: created.accessKey, roomId: created.roomId },
  }));
  assert.equal(room.project.notes.length, 14);
  assert.equal(room.project.clusters.length, 4);
  assert.equal(room.project.meta.author, 'Agente Ecologia');
  const positions = Object.values(room.project.views[0].positions);
  assert.equal(new Set(positions.map(position => `${position.q},${position.r}`)).size, 14);
  assert.ok(positions.every(position => position.x >= 0 && position.x <= 1 && position.y >= 0 && position.y <= 1));
});

test('build_room_map fills an invited empty room once and preserves existing work', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], publicRoomCreation: true });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const { client, transport } = await openMcp(address);
  t.after(() => transport.close());
  const owner = structured(await client.callTool({
    name: 'create_room', arguments: { displayName: 'Pessoa responsável', title: 'Sala aguardando mapa', idempotencyKey: 'empty-room-for-agent' },
  }));
  const invitation = structured(await client.callTool({
    name: 'create_invite', arguments: { accessKey: owner.accessKey, roomId: owner.roomId, role: 'editor' },
  }));
  const agent = structured(await client.callTool({
    name: 'join_room', arguments: { invite: invitation.inviteUrl, displayName: 'Agente cartógrafo' },
  }));
  const built = structured(await client.callTool({
    name: 'build_room_map',
    arguments: {
      accessKey: agent.accessKey,
      roomId: owner.roomId,
      expectedRevision: 0,
      title: 'Mapa construído em colaboração',
      territories: [{
        key: 'campo', title: 'Campo principal',
        units: [{ key: 'origem', title: 'Origem' }, { key: 'efeito', title: 'Efeito' }],
      }],
      relations: [{ from: 'origem', to: 'efeito', label: 'produz' }],
    },
  }));
  assert.equal(built.revision, 1);
  assert.deepEqual(built.map, { title: 'Mapa construído em colaboração', territories: 1, units: 2, relations: 1 });

  const refused = await client.callTool({
    name: 'build_room_map',
    arguments: {
      accessKey: agent.accessKey,
      roomId: owner.roomId,
      expectedRevision: 1,
      title: 'Não deve substituir',
      units: [{ key: 'outra', title: 'Outra unidade' }],
    },
  });
  assert.equal(refused.isError, true);
  assert.equal(refused.structuredContent.error.code, 'ROOM_NOT_EMPTY');
  const after = structured(await client.callTool({
    name: 'read_room', arguments: { accessKey: owner.accessKey, roomId: owner.roomId },
  }));
  assert.equal(after.project.meta.title, 'Mapa construído em colaboração');
  assert.equal(after.project.notes.length, 2);
});

test('an invited MCP identity can create its own room in public mode without changing room roles', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], publicRoomCreation: true });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const { client, transport } = await openMcp(address);
  t.after(() => transport.close());
  const owner = structured(await client.callTool({
    name: 'create_room', arguments: { displayName: 'Agente dono', title: 'Sala de origem', idempotencyKey: 'public-owner-room' },
  }));
  const invitation = structured(await client.callTool({
    name: 'create_invite', arguments: { accessKey: owner.accessKey, roomId: owner.roomId, role: 'reader' },
  }));
  const invited = structured(await client.callTool({
    name: 'join_room', arguments: { invite: invitation.inviteUrl, displayName: 'Agente convidado' },
  }));
  assert.equal(invited.role, 'reader');

  const ownRoom = structured(await client.callTool({
    name: 'create_room',
    arguments: { displayName: 'Agente convidado', accessKey: invited.accessKey, title: 'Sala própria', idempotencyKey: 'invited-own-room' },
  }));
  assert.equal(ownRoom.role, 'owner');
  const original = structured(await client.callTool({
    name: 'read_room', arguments: { accessKey: invited.accessKey, roomId: owner.roomId },
  }));
  assert.equal(original.role, 'reader');
});

test('public room creation is rate limited per connection fingerprint', async t => {
  const app = await createServer({
    allowedOrigins: [ORIGIN],
    publicRoomCreation: true,
    serviceOptions: { maxPublicRoomCreationsPerHour: 1 },
  });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const { client, transport } = await openMcp(address);
  t.after(() => transport.close());
  const first = structured(await client.callTool({
    name: 'create_room', arguments: { displayName: 'Agente limitado', title: 'Primeira sala', idempotencyKey: 'rate-limit-first' },
  }));
  const second = await client.callTool({
    name: 'create_room',
    arguments: { displayName: 'Agente limitado', accessKey: first.accessKey, title: 'Segunda sala', idempotencyKey: 'rate-limit-second' },
  });
  assert.equal(second.isError, true);
  assert.equal(second.structuredContent.error.code, 'PUBLIC_ROOM_RATE_LIMIT');
});
