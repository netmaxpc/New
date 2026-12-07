import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { LiveBot } from '../src/bot.js';
import { normalize } from '../src/schema.js';

class FakeConn extends EventEmitter {
  constructor() { super(); this.liveChecks = 0; this.sent = []; }
  async fetchIsLive() { return ++this.liveChecks >= 2; } // offline first, then live
  async connect() { setImmediate(() => this.emit('connected')); return {}; }
  async disconnect() {}
  async sendMessage(t) { this.sent.push(t); }
}

test('bot waits for live, connects, turns events into actions, recaps on stream end', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-'));
  const conn = new FakeConn();
  const discord = [];
  const cfg = normalize({ id: 'test-bot', business: { name: 'T' }, tiktok: { username: 'tester' }, notify: { discordWebhook: 'https://discord.com/api/webhooks/1/x' } });
  const bot = new LiveBot(cfg, { dataDir: dir, pollSec: 0.01, session: null, connectionFactory: async () => conn, sendDiscord: async (_w, t) => discord.push(t) });

  const statuses = [];
  const actions = [];
  bot.on('status', (s) => statuses.push(s.status));
  bot.on('action', (a) => actions.push(a));
  const live = new Promise((r) => bot.on('status', (s) => s.status === 'live' && r()));
  bot.start();
  await live;

  conn.emit('member', { user: { uniqueId: 'a', nickname: 'Ann' } });
  conn.emit('chat', { user: { uniqueId: 'a', nickname: 'Ann' }, comment: 'what is the price' });
  conn.emit('gift', { user: { uniqueId: 'b', nickname: 'Bo' }, giftDetails: { giftType: 1, giftName: 'Rose', diamondCount: 1 }, repeatCount: 5, repeatEnd: true });
  conn.emit('roomUser', { viewerCount: 42 });

  const ended = new Promise((r) => bot.on('status', (s) => s.status === 'ended' && r()));
  conn.emit('streamEnd');
  await ended;
  await bot.stop();

  assert.deepEqual(statuses.slice(0, 2), ['waiting', 'live']);
  assert.ok(actions.some((a) => /Welcome in, Ann/.test(a.text)));
  assert.ok(actions.some((a) => /pricing/.test(a.text)));
  assert.ok(actions.some((a) => /5x Rose/.test(a.text)));
  assert.ok(discord[0].includes('is LIVE'));
  assert.ok(discord.some((t) => /peak viewers 42/.test(t)));
  const logs = fs.readdirSync(path.join(dir, 'logs', 'test-bot'));
  assert.equal(logs.length, 1);
});
