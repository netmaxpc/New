import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalize, validate } from '../src/schema.js';
import { musePromptPack, parseAutoReplies } from '../src/museprompts.js';
import { checklistMarkdown } from '../src/checklist.js';
import { SubmissionQueue, extractLink } from '../src/queue.js';
import { sendDiscord } from '../src/notify.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-'));

test('normalize applies defaults and strips bad input', () => {
  const c = normalize({ tiktok: { username: '@Shop.Name' }, stream: { format: 'nope', lengthMin: 99999 }, notify: { discordWebhook: 'http://evil' }, brand: { logoUrl: 'javascript:alert(1)' } });
  assert.equal(c.tiktok.username, 'Shop.Name');
  assert.equal(c.stream.format, 'talk');
  assert.equal(c.stream.lengthMin, 480);
  assert.equal(c.notify.discordWebhook, '');
  assert.equal(c.brand.logoUrl, '');
  assert.deepEqual(validate(c), ['business.name is required']);
});

test('PLZ Petey example is valid once a handle is set', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../examples/plz-petey.json', import.meta.url)));
  raw.tiktok.username = 'plzpetey';
  const c = normalize(raw);
  assert.deepEqual(validate(c), []);
  assert.equal(c.stream.format, 'review');
  assert.equal(c.rules.queue.enabled, true);
  assert.equal(c.brand.logoUrl, '/brands/plz-petey.png');
  const pack = musePromptPack(c);
  assert.ok(pack.some((p) => p.id === 'review-framework'));
  assert.match(pack[0].prompt, /PLZ Petey/);
  assert.match(pack[0].prompt, /!submit/);
  assert.match(checklistMarkdown({ ...c, id: 'p' }, 'http://x'), /skip the line/);
});

test('parseAutoReplies handles numbering, bullets, quotes and junk lines', () => {
  const out = parseAutoReplies('Here you go:\n1. price, cost => {nickname}, see pinned\n- "link, bio" => "{nickname}, link in bio"\nno arrow here\n=> missing keywords');
  assert.deepEqual(out.map((x) => x.match), ['price, cost', 'link, bio']);
  assert.equal(out[1].reply, '{nickname}, link in bio');
});

test('queue: order, per-user limit, boost, next, persistence', () => {
  const dir = tmp();
  const q = new SubmissionQueue(dir, 'c1');
  q.add({ uniqueId: 'a', nickname: 'A', text: 'song a' });
  q.add({ uniqueId: 'b', nickname: 'B', text: 'song b https://soundcloud.com/b/x' });
  assert.equal(q.add({ uniqueId: 'a', nickname: 'A' }).reason, 'already queued');
  assert.equal(q.boost('b', 99).position, 1);
  assert.equal(q.next().uniqueId, 'b');
  const reloaded = new SubmissionQueue(dir, 'c1');
  assert.equal(reloaded.nowPlaying.uniqueId, 'b');
  assert.equal(reloaded.view().items.length, 1);
  assert.equal(extractLink('yo open.spotify.com/track/1 now'), 'open.spotify.com/track/1');
});

test('sendDiscord retries on 500 then succeeds; gives up on 404', async () => {
  let calls = 0;
  const flaky = async () => (++calls < 2 ? { ok: false, status: 500 } : { ok: true, status: 204 });
  assert.equal(await sendDiscord('https://discord.com/api/webhooks/1/x', 'hi', { fetchImpl: flaky }), true);
  assert.equal(calls, 2);
  calls = 0;
  const dead = async () => { calls++; return { ok: false, status: 404 }; };
  assert.equal(await sendDiscord('https://discord.com/api/webhooks/1/x', 'hi', { fetchImpl: dead }), false);
  assert.equal(calls, 1);
});
