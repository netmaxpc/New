// LiveBot: one per customer. Waits for the account to go live, connects, runs the rules engine,
// reconnects with exponential backoff, and resets for the next stream when the LIVE ends.
import { EventEmitter } from 'node:events';
import { evaluate, createState } from './rules.js';
import { sendDiscord } from './notify.js';
import { eventLogger, log } from './logger.js';

const sleep = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

async function defaultConnectionFactory(username, opts) {
  const { TikTokLiveConnection } = await import('tiktok-live-connector');
  return new TikTokLiveConnection(username, opts);
}

// Flattens connector payloads into the small shape the rules engine understands.
export function toEvent(type, d = {}) {
  const user = { uniqueId: d.user?.uniqueId || '', nickname: d.user?.nickname || '' };
  switch (type) {
    case 'chat': return { type, user, comment: d.comment || '' };
    case 'gift': return {
      type, user,
      giftType: d.giftDetails?.giftType ?? d.giftType,
      repeatEnd: !!d.repeatEnd,
      repeatCount: d.repeatCount || 1,
      giftName: d.giftDetails?.giftName || d.extendedGiftInfo?.name || d.giftName || '',
      diamondCount: d.giftDetails?.diamondCount ?? d.extendedGiftInfo?.diamond_count ?? d.diamondCount ?? 0,
    };
    case 'like': return { type, user, likeCount: d.likeCount || 0, totalLikeCount: d.totalLikeCount || 0 };
    case 'roomUser': return { type, viewerCount: d.viewerCount || 0 };
    default: return { type, user };
  }
}

const EVENTS = ['chat', 'gift', 'member', 'like', 'follow', 'share', 'roomUser'];

export class LiveBot extends EventEmitter {
  constructor(cfg, opts = {}) {
    super();
    this.cfg = cfg;
    this.opts = {
      dataDir: opts.dataDir || './data',
      eulerApiKey: opts.eulerApiKey || process.env.EULER_API_KEY || '',
      session: opts.session ?? sessionFromEnv(),
      defaultWebhook: opts.defaultWebhook ?? process.env.DEFAULT_DISCORD_WEBHOOK ?? '',
      pollSec: opts.pollSec ?? 60,
      connectionFactory: opts.connectionFactory || defaultConnectionFactory,
      sendDiscord: opts.sendDiscord || sendDiscord,
    };
    this.status = 'stopped';
    this.state = createState();
    this.startedAt = null;
    this.chatQueue = [];
    this.audit = eventLogger(this.opts.dataDir, cfg.id);
  }

  get webhook() { return this.cfg.notify.discordWebhook || this.opts.defaultWebhook; }

  setStatus(status, detail = '') {
    this.status = status;
    this.emit('status', { status, detail, at: new Date().toISOString() });
    log.info('bot status', { customer: this.cfg.id, status, detail });
  }

  snapshot() {
    return { id: this.cfg.id, status: this.status, startedAt: this.startedAt, stats: { ...this.state.stats, likes: this.state.likeTotal } };
  }

  recapText() {
    const s = this.snapshot().stats;
    const mins = this.startedAt ? Math.round((Date.now() - Date.parse(this.startedAt)) / 60000) : 0;
    return `@${this.cfg.tiktok.username} LIVE recap — ${mins} min · peak viewers ${s.peakViewers} · joins ${s.joins} · chats ${s.chats} · follows ${s.follows} · shares ${s.shares} · likes ${s.likes} · gifts ${s.gifts} (${s.diamonds} diamonds)`;
  }

  async notify(text, enabled = true) {
    if (enabled && this.webhook) await this.opts.sendDiscord(this.webhook, text);
  }

  start() {
    if (this.abort) return;
    this.abort = new AbortController();
    this.loop(this.abort.signal).catch((err) => {
      log.error('bot loop crashed', { customer: this.cfg.id, err: err.message });
      this.setStatus('error', err.message);
    });
  }

  async stop() {
    this.abort?.abort();
    this.abort = null;
    await this.conn?.disconnect().catch(() => {});
    this.conn = null;
    this.setStatus('stopped');
  }

  async loop(signal) {
    let failures = 0;
    while (!signal.aborted) {
      try {
        const conn = await this.opts.connectionFactory(this.cfg.tiktok.username, {
          signApiKey: this.opts.eulerApiKey || undefined,
          enableExtendedGiftInfo: true,
          processInitialData: false,
          ...(this.opts.session ? { session: this.opts.session } : {}),
        });
        this.conn = conn;

        this.setStatus('waiting', `waiting for @${this.cfg.tiktok.username} to go live`);
        while (!signal.aborted && !(await conn.fetchIsLive().catch(() => false))) {
          await sleep(this.opts.pollSec * 1000, signal);
        }
        if (signal.aborted) break;

        const ended = this.attach(conn);
        await conn.connect();
        failures = 0;
        this.state = createState();
        this.startedAt = new Date().toISOString();
        this.setStatus('live', 'connected');
        this.audit({ type: 'connected' });
        await this.notify(`🔴 @${this.cfg.tiktok.username} is LIVE — autopilot connected.`, this.cfg.notify.onLive);

        const reason = await ended; // resolves on streamEnd or disconnect
        this.audit({ type: 'session_end', reason, stats: this.snapshot().stats });
        if (signal.aborted) break;
        if (reason === 'streamEnd') {
          await this.notify(`✅ Stream ended. ${this.recapText()}`, true);
          this.setStatus('ended', 'stream ended — waiting for next LIVE');
          await sleep(30_000, signal);
        } else {
          await this.notify(`⚠️ @${this.cfg.tiktok.username}: connection dropped, reconnecting…`, this.cfg.notify.onDisconnect);
          throw new Error('disconnected');
        }
      } catch (err) {
        if (signal.aborted) break;
        failures++;
        const wait = Math.min(300_000, 5000 * 2 ** (failures - 1));
        this.setStatus('reconnecting', `${err.message} — retry ${failures} in ${Math.round(wait / 1000)}s`);
        if (failures === 5) await this.notify(`🚨 @${this.cfg.tiktok.username}: 5 failed connects in a row (${err.message}). Check the PC/network.`, this.cfg.notify.onDisconnect);
        await sleep(wait, signal);
      } finally {
        await this.conn?.disconnect?.().catch(() => {});
      }
    }
  }

  // Wires connector events into the rules engine. Returns a promise that resolves when the session ends.
  attach(conn) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (reason) => { if (!done) { done = true; resolve(reason); } };
      for (const type of EVENTS) {
        conn.on(type, (data) => this.handle(toEvent(type, data)));
      }
      conn.on('streamEnd', () => finish('streamEnd'));
      conn.on('disconnected', () => finish('disconnected'));
      conn.on('error', (err) => log.warn('connector error', { customer: this.cfg.id, err: err?.message || String(err) }));
    });
  }

  handle(event) {
    this.emit('event', event);
    if (event.type !== 'like' && event.type !== 'roomUser') this.audit(event);
    for (const action of evaluate(event, this.cfg, this.state)) this.run(action);
  }

  run(action) {
    this.audit({ type: 'action', action });
    if (action.type === 'overlay' || action.type === 'tts' || action.type === 'queueAdd' || action.type === 'queueBoost') this.emit('action', action);
    else if (action.type === 'discord') this.notify(action.text);
    else if (action.type === 'chat') this.queueChat(action.text);
  }

  // Posting into TikTok chat needs an Euler key + session cookie. Throttled to 1 message / 6s to avoid spam flags.
  queueChat(text) {
    if (!this.opts.eulerApiKey || !this.opts.session) return;
    if (this.chatQueue.length >= 5) return; // drop rather than flood
    this.chatQueue.push(text);
    if (this.chatTimer) return;
    const drain = async () => {
      const next = this.chatQueue.shift();
      if (!next || !this.conn) { this.chatTimer = null; return; }
      try { await this.conn.sendMessage(next); } catch (err) { log.warn('chat send failed', { customer: this.cfg.id, err: err.message }); }
      this.chatTimer = setTimeout(drain, 6000);
    };
    this.chatTimer = setTimeout(drain, 0);
  }
}

function sessionFromEnv() {
  const sessionId = process.env.TIKTOK_SESSION_ID;
  const ttTargetIdc = process.env.TIKTOK_TT_TARGET_IDC;
  return sessionId && ttTargetIdc ? { cookie: { sessionId, ttTargetIdc } } : null;
}
