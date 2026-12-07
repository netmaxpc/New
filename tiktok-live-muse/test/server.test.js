import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createApp } from '../src/server.js';

class StubBot extends EventEmitter {
  constructor(cfg) { super(); this.cfg = cfg; this.status = 'stopped'; }
  start() { this.status = 'waiting'; }
  async stop() { this.status = 'stopped'; }
  snapshot() { return { id: this.cfg.id, status: this.status, stats: {} }; }
  recapText() { return 'recap'; }
}

let server, base, app;
const TOKEN = 'secret-token';
const call = async (p, opts = {}) => {
  const res = await fetch(base + p, { ...opts, headers: { 'content-type': 'application/json', 'x-admin-token': TOKEN, ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
};

before(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-'));
  app = createApp({ dataDir, adminToken: TOKEN, botFactory: (cfg) => new StubBot(cfg) });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('rejects requests without the admin token', async () => {
  const res = await fetch(`${base}/api/customers`);
  assert.equal(res.status, 401);
});

test('full customer flow: create → muse pack → import → checklist → bot → queue', async () => {
  const bad = await call('/api/customers', { method: 'POST', body: { business: { name: 'X' }, tiktok: { username: 'bad handle!' } } });
  assert.equal(bad.status, 400);

  const created = await call('/api/customers', { method: 'POST', body: { business: { name: 'PLZ Petey' }, tiktok: { username: 'plzpetey' }, stream: { format: 'review' }, rules: { queue: { enabled: true } }, autoStart: true } });
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.match(id, /^plz-petey-[0-9a-f]{6}$/);
  assert.equal(app.bots.get(id).status, 'waiting'); // autoStart launched it

  const muse = await call(`/api/customers/${id}/muse`);
  assert.ok(muse.body.length >= 6);

  const imp = await call(`/api/customers/${id}/muse/import`, { method: 'POST', body: { text: 'beat, producer => {nickname}, beat credits in bio\nfeature, collab => {nickname}, DM for features' } });
  assert.equal(imp.body.imported, 2);
  const none = await call(`/api/customers/${id}/muse/import`, { method: 'POST', body: { text: 'nothing useful' } });
  assert.equal(none.status, 400);

  const cl = await call(`/api/customers/${id}/checklist`);
  assert.match(cl.body, new RegExp(`/overlay/${id}`));

  // simulate the bot reporting a chat submission + a boost
  const bot = app.bots.get(id);
  bot.emit('action', { type: 'queueAdd', entry: { uniqueId: 'a', nickname: 'Ann', text: 'song a' } });
  bot.emit('action', { type: 'queueAdd', entry: { uniqueId: 'b', nickname: 'Bo', text: 'song b' } });
  bot.emit('action', { type: 'queueBoost', uniqueId: 'b', nickname: 'Bo', diamonds: 100 });
  let q = (await call(`/api/customers/${id}/queue`)).body;
  assert.deepEqual(q.items.map((x) => x.nickname), ['Bo', 'Ann']);
  q = (await call(`/api/customers/${id}/queue/next`, { method: 'POST' })).body;
  assert.equal(q.nowPlaying.nickname, 'Bo');
  assert.equal((await call(`/api/customers/${id}/queue/add`, { method: 'POST', body: { nickname: 'Walk-in', text: 'demo' } })).status, 201);

  // Nero-style hosting: set now-reviewing + stamp a score; public QR + OBS export
  const now = (await call(`/api/customers/${id}/queue/now`, { method: 'POST', body: { nickname: 'Lil Nova', text: 'Cold Night' } })).body;
  assert.equal(now.nowPlaying.nickname, 'Lil Nova');
  assert.equal((await call(`/api/customers/${id}/score`, { method: 'POST', body: { score: 8.7 } })).body.score, 8.5);
  assert.equal((await call(`/api/customers/${id}/score`, { method: 'POST', body: { score: 'x' } })).status, 400);
  await call(`/api/customers/${id}`, { method: 'PUT', body: { ...created.body, submissions: { platform: 'nero', url: 'https://nero.fan/plzpetey' } } });
  const qr = await fetch(`${base}/api/customers/${id}/qr.svg`);
  assert.equal(qr.status, 200);
  assert.match(await qr.text(), /^<svg/);
  const obs = await call(`/api/customers/${id}/obs-scenes.json`);
  assert.equal(obs.body.scene_order.length, 4);
  assert.equal((await fetch(`${base}/overlay/${id}/brb`)).status, 200);
  assert.equal((await fetch(`${base}/overlay/${id}/nope`)).status, 404);

  assert.equal((await call(`/api/customers/${id}/bot/stop`, { method: 'POST' })).body.status, 'stopped');
  assert.equal((await call(`/api/customers/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await call(`/api/customers/${id}`)).status, 404);
});

test('overlay page and SSE stream are reachable without a token', async () => {
  const page = await fetch(`${base}/overlay/anything`);
  assert.equal(page.status, 200);
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.authRequired, true);
});
