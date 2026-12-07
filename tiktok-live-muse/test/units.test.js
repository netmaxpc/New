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
import { evaluate, createState } from '../src/rules.js';
import { obsSceneCollection } from '../src/obs.js';
import { emailToEntry, InboxWatcher } from '../src/inbox.js';
import { submitTarget } from '../src/server.js';

test('email submissions: config, reply, mailto QR target', () => {
  const c = normalize({ business: { name: 'PLZ Petey' }, tiktok: { username: 'Plz_petey' }, submissions: { platform: 'email', email: 'PlzPlayThis@gmail.com' } });
  assert.equal(c.submissions.email, 'plzplaythis@gmail.com');
  assert.equal(c.submissions.label, 'plzplaythis@gmail.com');
  const r = evaluate({ type: 'chat', user: { uniqueId: 'a', nickname: 'Ann' }, comment: 'how do i submit' }, normalize({ ...c, rules: { keywords: [{ match: 'submit', reply: '{nickname}, {submit}' }] } }), createState());
  assert.equal(r[0].text, 'Ann, email it to plzplaythis@gmail.com');
  assert.match(submitTarget(c), /^mailto:plzplaythis@gmail\.com\?subject=Song%20submission&body=Artist/);
  assert.equal(normalize({ submissions: { platform: 'email', email: 'not-an-email' } }).submissions.email, '');
});

test('emailToEntry reads form fields, falls back to sender + subject', () => {
  const a = emailToEntry({ fromName: 'Dre Banks', fromAddress: 'Dre@x.com', subject: 'Song submission - PLZ Petey', text: 'Artist: Lil Nova\nSong: Cold Night\nLink: https://soundcloud.com/lilnova/cold-night\nTikTok @: @lilnova\n' });
  assert.deepEqual(a, { uniqueId: 'email:dre@x.com', nickname: 'Lil Nova', text: 'Cold Night · @lilnova', link: 'https://soundcloud.com/lilnova/cold-night' });
  const b = emailToEntry({ fromName: 'KayRoyal', fromAddress: 'k@y.com', subject: 'Fwd: Crowned', text: 'check it https://youtu.be/abc123' });
  assert.equal(b.nickname, 'KayRoyal');
  assert.equal(b.text, 'Crowned');
  assert.equal(b.link, 'https://youtu.be/abc123');
});

test('InboxWatcher emits each new email once and marks it seen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-'));
  const raw = (id, subj) => Buffer.from(`Message-ID: <${id}>\r\nFrom: Lil Nova <nova@x.com>\r\nSubject: ${subj}\r\n\r\nSong: ${subj}\r\nhttps://soundcloud.com/n/${id}\r\n`);
  const box = { 1: raw('m1', 'Cold Night'), 2: raw('m2', 'Warm Day') };
  const flagged = [];
  const fake = { connect: async () => {}, logout: async () => {}, getMailboxLock: async () => ({ release() {} }),
    search: async () => Object.keys(box).map(Number),
    fetchOne: async (uid) => ({ source: box[uid], envelope: { messageId: `<m${uid}>` } }),
    messageFlagsAdd: async (uid) => flagged.push(uid) };
  const w = new InboxWatcher({ user: 'u', pass: 'p', stateFile: path.join(dir, 's.json'), clientFactory: async () => fake });
  const got = [];
  w.on('submission', (e) => got.push(e.text));
  await w.pollOnce();
  await w.pollOnce(); // same mail again (e.g. seen-flag failed): must not duplicate
  assert.deepEqual(got, ['Cold Night', 'Warm Day']);
  assert.deepEqual(flagged.slice(0, 2), [1, 2]);
  const w2 = new InboxWatcher({ user: 'u', pass: 'p', stateFile: path.join(dir, 's.json'), clientFactory: async () => fake });
  w2.on('submission', () => got.push('dup'));
  await w2.pollOnce(); // survives restart
  assert.equal(got.length, 2);
});


test('OBS scene collection has 4 scenes wired to overlay URLs, camera only on review', () => {
  const c = normalize({ id: 'pp-1', business: { name: 'PLZ Petey' }, tiktok: { username: 'p' } });
  const col = obsSceneCollection(c, 'http://localhost:3777');
  assert.deepEqual(col.scene_order.map((s) => s.name), ['Starting Soon', 'LIVE Review', 'Be Right Back', 'Ending']);
  const byUuid = Object.fromEntries(col.sources.map((s) => [s.uuid, s]));
  const scenes = col.sources.filter((s) => s.id === 'scene');
  const review = scenes.find((s) => s.name === 'LIVE Review');
  assert.deepEqual(review.settings.items.map((i) => byUuid[i.source_uuid].id), ['dshow_input', 'browser_source']);
  assert.equal(byUuid[review.settings.items[1].source_uuid].settings.url, 'http://localhost:3777/overlay/pp-1');
  const brb = scenes.find((s) => s.name === 'Be Right Back');
  assert.equal(byUuid[brb.settings.items[0].source_uuid].settings.url, 'http://localhost:3777/overlay/pp-1/brb');
  for (const s of scenes) for (const i of s.settings.items) assert.ok(byUuid[i.source_uuid], 'every item points at a real source');
});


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
  raw.submissions = { platform: 'nero', url: 'https://nero.fan/plzpetey', tiers: 'Free line · Skip' };
  const c = normalize(raw);
  assert.deepEqual(validate(c), []);
  assert.equal(c.stream.format, 'review');
  assert.equal(c.submissions.platform, 'nero');
  assert.equal(c.submissions.label, 'nero.fan/plzpetey');
  assert.equal(c.brand.theme, 'chrome-crown');
  assert.equal(c.brand.logoUrl, '/brands/plz-petey.png');
  const pack = musePromptPack(c);
  assert.ok(pack.some((p) => p.id === 'review-framework'));
  assert.match(pack[0].prompt, /PLZ Petey/);
  assert.match(pack[0].prompt, /nero\.fan\/plzpetey/);
  assert.match(checklistMarkdown({ ...c, id: 'p' }, 'http://x'), /nero\.fan\/plzpetey/);
  const reply = evaluate({ type: 'chat', user: { uniqueId: 'a', nickname: 'Ann' }, comment: 'how do i send my song' }, c, createState());
  assert.match(reply[0].text, /Ann, nero\.fan\/plzpetey/);
  // Before Nero exists: the same reply points at the free chat queue
  const noNero = normalize({ ...raw, submissions: { platform: 'none' } });
  const r2 = evaluate({ type: 'chat', user: { uniqueId: 'a', nickname: 'Ann' }, comment: 'how do i send my song' }, noNero, createState());
  assert.match(r2[0].text, /type !submit artist - song/);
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
