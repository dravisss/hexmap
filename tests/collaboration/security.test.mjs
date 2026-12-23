import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { createServer } from '../../collaboration/app.js';
import { parseClientMessage } from '../../collaboration/protocol.js';
import { canonicalDemo } from '../../apps/studio/src/compat.js';

const ORIGIN = 'https://hexmap.org-agents.work';

function cookieFrom(response) {
  return String(response.headers['set-cookie']).split(';')[0];
}

test('origin, fetch metadata, CSRF, cookies and hosted CSP fail closed', async t => {
  const app = await createServer({ allowedOrigins: [ORIGIN], secureCookies: true });
  t.after(() => app.close());
  const grant = app.hexmap.rooms.issueCreatorGrant();

  const wrongOrigin = await app.inject({ method: 'POST', url: '/api/v1/creator-grants/redeem', headers: { origin: 'https://evil.example' }, payload: { grant, displayName: 'Ataque' } });
  assert.equal(wrongOrigin.statusCode, 403);
  const crossSite = await app.inject({ method: 'POST', url: '/api/v1/creator-grants/redeem', headers: { origin: ORIGIN, 'sec-fetch-site': 'cross-site' }, payload: { grant, displayName: 'Ataque' } });
  assert.equal(crossSite.statusCode, 403);

  const redeemed = await app.inject({ method: 'POST', url: '/api/v1/creator-grants/redeem', headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin' }, payload: { grant, displayName: '<img src=x onerror=alert(1)>' } });
  assert.equal(redeemed.statusCode, 200, redeemed.body);
  assert.match(redeemed.headers['set-cookie'], /__Host-hexmap_session=/);
  assert.match(redeemed.headers['set-cookie'], /Secure/);
  assert.match(redeemed.headers['set-cookie'], /HttpOnly/);
  assert.match(redeemed.headers['set-cookie'], /SameSite=Lax/);

  const withoutCsrf = await app.inject({
    method: 'POST', url: '/api/v1/rooms', headers: { origin: ORIGIN, cookie: cookieFrom(redeemed), 'idempotency-key': randomUUID() }, payload: { project: canonicalDemo() },
  });
  assert.equal(withoutCsrf.statusCode, 403);
  assert.equal(withoutCsrf.json().error.code, 'CSRF');

  const editor = await app.inject({ method: 'GET', url: '/' });
  const csp = editor.headers['content-security-policy'];
  assert.match(csp, /script-src 'sha256-/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(editor.headers['x-content-type-options'], 'nosniff');
  assert.equal(editor.headers['referrer-policy'], 'no-referrer');
  assert.equal(editor.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains');
  assert.equal(editor.body.includes('<img src=x onerror=alert(1)>'), false);
});

test('protocol rejects unknown properties and oversized or malformed frames', () => {
  const preview = {
    type: 'drag.preview', protocolVersion: 1,
    lease: { id: 'lease-preview', bootId: 'boot-preview', fence: 1 },
    viewId: 'view-main', projection: '2d', ids: ['note-a'], sequence: 1,
    movement: { kind: 'axial', q: 2, r: -1 },
  };
  assert.deepEqual(parseClientMessage(JSON.stringify(preview)), preview);
  assert.throws(
    () => parseClientMessage(JSON.stringify({ ...preview, actorId: 'forged-actor' })),
    error => error.code === 'MESSAGE_SCHEMA',
  );
  assert.throws(
    () => parseClientMessage(JSON.stringify({ ...preview, movement: { kind: 'axes', x: 10, y: 0 } })),
    error => error.code === 'MESSAGE_SCHEMA',
  );
  assert.throws(
    () => parseClientMessage(JSON.stringify({ type: 'hello', protocolVersion: 1, lastRevision: 0, surprise: true })),
    error => error.code === 'MESSAGE_SCHEMA',
  );
  assert.throws(
    () => parseClientMessage('{not-json'),
    error => error.code === 'MESSAGE_JSON',
  );
  assert.throws(
    () => parseClientMessage('x'.repeat(16 * 1024 * 1024 + 1)),
    error => error.code === 'PAYLOAD_TOO_LARGE',
  );
});

test('creation quotas separate clients without accepting arbitrary forwarded addresses', async () => {
  const {creationAddress} = await import('../../collaboration/creation-address.js');
  const proxy = '10.0.1.3';
  const trusted = new Set([proxy]);
  const address = (remoteAddress, forwarded, client) => creationAddress({
    ip:remoteAddress, socket:{remoteAddress},
    headers:{'x-forwarded-for':forwarded, 'cf-connecting-ip':client},
  }, trusted);
  assert.equal(address('192.0.2.1','104.16.0.2','203.0.113.1'), '192.0.2.1');
  assert.equal(address(proxy,'104.16.0.2, 192.0.2.1','203.0.113.1'), '192.0.2.1');
  assert.equal(address(proxy,'104.16.0.2','203.0.113.1'), '203.0.113.1');
  assert.equal(address(proxy,'104.16.0.2','203.0.113.2'), '203.0.113.2');
  assert.equal(address(proxy,'2606:4700::1','2001:db8::2'), '2001:db8::2');
  assert.equal(address(proxy,undefined,'203.0.113.2'), proxy);
});
