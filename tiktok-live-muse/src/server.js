// HTTP server: setup wizard, dashboard, API, OBS overlay, and the in-process bot manager.
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, slugify } from './store.js';
import { normalize, validate } from './schema.js';
import { musePromptPack, parseAutoReplies } from './museprompts.js';
import { checklistMarkdown } from './checklist.js';
import { LiveBot } from './bot.js';
import { log } from './logger.js';
import { SubmissionQueue } from './queue.js';
import { render } from './rules.js';
import QRCode from 'qrcode';
import { obsSceneCollection, SCENES } from './obs.js';
import { InboxWatcher } from './inbox.js';

// What the QR code opens: a pre-filled email for email submissions, else the submission page.
export function submitTarget(cfg) {
  const s = cfg.submissions;
  if (s.platform === 'email' && s.email) {
    // Kept short on purpose: a shorter mailto = a less dense QR that scans off a phone screen.
    const subject = encodeURIComponent('Song submission');
    const body = encodeURIComponent('Artist:\nSong:\nLink:\nTikTok @:\n');
    return `mailto:${s.email}?subject=${subject}&body=${body}`;
  }
  return s.url || '';
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '..', 'public');

export function createApp(options = {}) {
  const dataDir = options.dataDir || process.env.DATA_DIR || './data';
  const adminToken = options.adminToken ?? process.env.ADMIN_TOKEN ?? '';
  const botFactory = options.botFactory || ((cfg) => new LiveBot(cfg, { dataDir }));
  const store = new Store(dataDir);
  const bots = new Map();
  const streams = new Map(); // customerId -> Set<{res, full}>
  const queues = new Map();
  const getQueue = (id) => { if (!queues.has(id)) queues.set(id, new SubmissionQueue(dataDir, id)); return queues.get(id); };

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const tokenOk = (req) => {
    if (!adminToken) return true;
    const given = String(req.get('x-admin-token') || req.query.token || '');
    return given.length === adminToken.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(adminToken));
  };
  const auth = (req, res, next) => (tokenOk(req) ? next() : res.status(401).json({ error: 'admin token required' }));

  const baseUrl = (req) => `${req.protocol}://${req.get('host')}`;
  const load = (id) => {
    const cfg = store.get(id);
    if (!cfg) throw Object.assign(new Error('customer not found'), { status: 404 });
    return normalize(cfg);
  };

  function broadcast(id, type, payload, adminOnly = false) {
    for (const c of streams.get(id) || []) {
      if (adminOnly && !c.full) continue;
      c.res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
    }
  }

  function startBot(cfg) {
    stopBot(cfg.id);
    const bot = botFactory(cfg);
    bot.on('status', (s) => broadcast(cfg.id, 'status', s));
    bot.on('action', (a) => (a.type === 'queueAdd' || a.type === 'queueBoost' ? handleQueueAction(cfg, a) : broadcast(cfg.id, 'action', a)));
    bot.on('event', (e) => broadcast(cfg.id, 'event', e, true));
    bots.set(cfg.id, bot);
    bot.start();
    return bot;
  }
  // Turns bot queue actions into queue changes + on-screen confirmations ("you're #3").
  function handleQueueAction(cfg, a) {
    const q = getQueue(cfg.id);
    const Q = cfg.rules.queue;
    let text = '';
    if (a.type === 'queueAdd') {
      const r = q.add(a.entry, { maxPerUser: Q.maxPerUser });
      if (r.added) text = render(Q.addedTemplate, { nickname: a.entry.nickname, position: r.position, size: q.items.length });
      else if (r.reason === 'already queued') text = `${a.entry.nickname}, you're already in at #${r.position} 👍`;
    } else {
      const r = q.boost(a.uniqueId, a.diamonds);
      if (r) text = render(Q.boostTemplate, { nickname: a.nickname, position: r.position, diamonds: a.diamonds });
    }
    if (text) {
      if (cfg.output.overlay) broadcast(cfg.id, 'action', { type: 'overlay', text, kind: 'queue' });
      if (cfg.output.tts) broadcast(cfg.id, 'action', { type: 'tts', text, kind: 'queue' });
    }
    broadcast(cfg.id, 'queue', q.view());
  }

  function stopBot(id) {
    const bot = bots.get(id);
    if (bot) { bots.delete(id); bot.stop().catch(() => {}); }
  }

  // ---- static + overlay
  app.use(express.static(PUBLIC, { index: 'index.html' }));
  app.get('/overlay/:id', (req, res) => res.sendFile(path.join(PUBLIC, 'overlay.html')));
  app.get('/overlay/:id/:scene', (req, res) => {
    if (!SCENES.some((s) => s.key === req.params.scene)) return res.status(404).send('unknown scene');
    res.sendFile(path.join(PUBLIC, 'overlay.html'));
  });

  // Public (OBS can't send headers): QR code pointing at the customer's submission page.
  app.get('/api/customers/:id/qr.svg', async (req, res, next) => {
    try {
      const cfg = load(req.params.id);
      const url = submitTarget(cfg) || (cfg.tiktok.username ? `https://www.tiktok.com/@${cfg.tiktok.username}` : '');
      if (!url) return res.status(404).end();
      const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0d12', light: '#ffffff' } });
      res.type('image/svg+xml').set('cache-control', 'max-age=300').send(svg);
    } catch (err) { next(err); }
  });

  // One-click OBS: Scene Collection → Import this file.
  app.get('/api/customers/:id/obs-scenes.json', auth, (req, res) => {
    const cfg = load(req.params.id);
    res.set('content-disposition', `attachment; filename="${cfg.id}-obs-scenes.json"`).json(obsSceneCollection(cfg, baseUrl(req)));
  });

  // ---- API
  app.get('/api/health', (req, res) => res.json({ ok: true, bots: bots.size, authRequired: !!adminToken }));

  app.get('/api/customers', auth, (req, res) => {
    res.json(store.list().map((c) => ({ id: c.id, name: c.business?.name, username: c.tiktok?.username, updatedAt: c.updatedAt, status: bots.get(c.id)?.status || 'stopped' })));
  });

  app.post('/api/customers', auth, (req, res) => {
    const cfg = normalize({ ...req.body, id: slugify(req.body?.business?.name) });
    const errors = validate(cfg);
    if (errors.length) return res.status(400).json({ errors });
    const saved = store.save(cfg);
    if (saved.autoStart) startBot(saved);
    startInbox(saved);
    res.status(201).json(saved);
  });

  app.get('/api/customers/:id', auth, (req, res) => res.json(load(req.params.id)));

  app.put('/api/customers/:id', auth, (req, res) => {
    const existing = load(req.params.id);
    const cfg = normalize({ ...req.body, id: existing.id, createdAt: existing.createdAt });
    const errors = validate(cfg);
    if (errors.length) return res.status(400).json({ errors });
    const saved = store.save(cfg);
    if (bots.has(saved.id) || saved.autoStart) startBot(saved); // pick up new rules immediately
    else stopBot(saved.id);
    startInbox(saved);
    res.json(saved);
  });

  app.delete('/api/customers/:id', auth, (req, res) => {
    stopBot(req.params.id);
    store.remove(req.params.id);
    res.status(204).end();
  });

  app.get('/api/customers/:id/muse', auth, (req, res) => res.json(musePromptPack(load(req.params.id))));

  app.post('/api/customers/:id/muse/import', auth, (req, res) => {
    const cfg = load(req.params.id);
    const parsed = parseAutoReplies(req.body?.text);
    if (!parsed.length) return res.status(400).json({ error: 'No lines in "keywords => reply" format found. Re-run prompt #3 and paste only its output.' });
    cfg.rules.keywords = req.body?.mode === 'append' ? [...cfg.rules.keywords, ...parsed].slice(0, 50) : parsed;
    const saved = store.save(normalize(cfg));
    if (bots.has(saved.id)) startBot(saved);
    res.json({ imported: parsed.length, keywords: saved.rules.keywords });
  });

  app.get('/api/customers/:id/checklist', auth, (req, res) => {
    res.type('text/markdown').send(checklistMarkdown(load(req.params.id), baseUrl(req)));
  });

  app.get('/api/customers/:id/bot', auth, (req, res) => {
    const bot = bots.get(req.params.id);
    res.json(bot ? { ...bot.snapshot(), recap: bot.recapText() } : { id: req.params.id, status: 'stopped' });
  });
  app.post('/api/customers/:id/bot/start', auth, (req, res) => res.json(startBot(load(req.params.id)).snapshot()));
  app.post('/api/customers/:id/bot/stop', auth, (req, res) => { stopBot(req.params.id); res.json({ id: req.params.id, status: 'stopped' }); });

  app.post('/api/customers/:id/test-alert', auth, (req, res) => {
    load(req.params.id);
    const text = String(req.body?.text || 'Test alert — overlay is working ✅').slice(0, 200);
    broadcast(req.params.id, 'action', { type: 'overlay', text, kind: 'test' });
    res.json({ sent: true });
  });

  // ---- submission queue (music review streams)
  app.get('/api/customers/:id/queue', auth, (req, res) => { load(req.params.id); res.json(getQueue(req.params.id).view()); });
  app.post('/api/customers/:id/queue/next', auth, (req, res) => {
    const cfg = load(req.params.id);
    const q = getQueue(cfg.id);
    const top = q.next();
    broadcast(cfg.id, 'queue', q.view());
    if (top && cfg.output.tts) broadcast(cfg.id, 'action', { type: 'tts', text: `Up next, ${top.nickname}`, kind: 'queue' });
    res.json(q.view());
  });
  app.post('/api/customers/:id/queue/add', auth, (req, res) => {
    const cfg = load(req.params.id);
    const name = String(req.body?.nickname || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'nickname required' });
    const q = getQueue(cfg.id);
    const r = q.add({ uniqueId: `manual:${name.toLowerCase()}`, nickname: name, text: req.body?.text }, { maxPerUser: 10 });
    broadcast(cfg.id, 'queue', q.view());
    res.status(r.added ? 201 : 409).json(r);
  });
  app.delete('/api/customers/:id/queue/:entryId', auth, (req, res) => {
    const q = getQueue(load(req.params.id).id);
    q.remove(req.params.entryId);
    broadcast(req.params.id, 'queue', q.view());
    res.json(q.view());
  });
  app.post('/api/customers/:id/queue/now', auth, (req, res) => {
    const cfg = load(req.params.id);
    const q = getQueue(cfg.id);
    q.setNow({ nickname: String(req.body?.nickname || '').trim(), text: String(req.body?.text || '').trim() });
    broadcast(cfg.id, 'queue', q.view());
    res.json(q.view());
  });
  // Big score stamp on the overlay, e.g. 8.5/10.
  app.post('/api/customers/:id/score', auth, (req, res) => {
    const cfg = load(req.params.id);
    const score = Math.round(Math.min(10, Math.max(0, Number(req.body?.score))) * 2) / 2;
    if (!Number.isFinite(Number(req.body?.score))) return res.status(400).json({ error: 'score 0-10 required' });
    broadcast(cfg.id, 'score', { score, nowPlaying: getQueue(cfg.id).nowPlaying });
    res.json({ score });
  });
  app.post('/api/customers/:id/queue/clear', auth, (req, res) => {
    const q = getQueue(load(req.params.id).id);
    q.clear();
    broadcast(req.params.id, 'queue', q.view());
    res.json(q.view());
  });

  // SSE: overlay gets status + actions (no token needed, OBS can't send headers). Dashboard with token also gets raw events.
  app.get('/api/customers/:id/stream', (req, res) => {
    const cfg = load(req.params.id);
    res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.flushHeaders();
    const client = { res, full: tokenOk(req) };
    if (!streams.has(cfg.id)) streams.set(cfg.id, new Set());
    streams.get(cfg.id).add(client);
    res.write(`event: config\ndata: ${JSON.stringify({ tts: cfg.output.tts, overlay: cfg.output.overlay, brand: cfg.brand, name: cfg.brand.showName || cfg.business.name, submissions: cfg.submissions, queueEnabled: cfg.rules.queue.enabled, command: cfg.rules.queue.command, tiktok: cfg.tiktok.username })}\n\n`);
    res.write(`event: queue\ndata: ${JSON.stringify(getQueue(cfg.id).view())}\n\n`);
    res.write(`event: status\ndata: ${JSON.stringify({ status: bots.get(cfg.id)?.status || 'stopped' })}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => { clearInterval(ping); streams.get(cfg.id)?.delete(client); });
  });

  app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) log.error('request failed', { path: req.path, err: err.message });
    res.status(status).json({ error: err.message });
  });

  // Email submissions: watch the inbox whose address matches a customer's submission email.
  const watchers = new Map();
  function startInbox(cfg) {
    const user = (options.imapUser ?? process.env.SUBMIT_IMAP_USER ?? '').toLowerCase();
    const pass = options.imapPass ?? process.env.SUBMIT_IMAP_PASS ?? '';
    if (watchers.has(cfg.id) || cfg.submissions.platform !== 'email' || !user || !pass || user !== cfg.submissions.email) return;
    const w = (options.inboxFactory || ((o) => new InboxWatcher(o)))({ user, pass, host: process.env.SUBMIT_IMAP_HOST || 'imap.gmail.com', stateFile: path.join(dataDir, 'inbox', `${cfg.id}.json`) });
    w.on('submission', (entry) => {
      const fresh = normalize(store.get(cfg.id) || cfg);
      const q = getQueue(cfg.id);
      const r = q.add(entry, { maxPerUser: 1 });
      log.info('email submission', { customer: cfg.id, added: r.added, reason: r.reason });
      if (r.added && fresh.output.overlay) broadcast(cfg.id, 'action', { type: 'overlay', text: `📩 ${entry.nickname} is in the queue at #${r.position}`, kind: 'queue' });
      broadcast(cfg.id, 'queue', q.view());
    });
    w.on('error', (err) => sendDiscordSafe(cfg, `📩 Inbox for ${cfg.submissions.email} is failing: ${err.message}. Check the app password.`));
    watchers.set(cfg.id, w);
    w.start();
    log.info('inbox watcher started', { customer: cfg.id, user });
  }
  function sendDiscordSafe(cfg, text) {
    const hook = cfg.notify.discordWebhook || process.env.DEFAULT_DISCORD_WEBHOOK;
    if (hook) import('./notify.js').then((m) => m.sendDiscord(hook, text)).catch(() => {});
  }
  app.startInbox = startInbox;

  // Boot: resume every customer with auto-start on (set-and-forget after a reboot).
  app.resumeBots = () => {
    for (const c of store.list()) {
      const cfg = normalize(c);
      if (cfg.autoStart) startBot(cfg);
      startInbox(cfg);
    }
  };
  app.shutdown = async () => { for (const w of watchers.values()) w.stop(); await Promise.all([...bots.values()].map((b) => b.stop())); bots.clear(); };
  app.bots = bots;
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3777;
  const app = createApp();
  const server = app.listen(port, () => {
    log.info('server listening', { url: `http://localhost:${port}`, auth: !!process.env.ADMIN_TOKEN });
    app.resumeBots();
  });
  const bye = async () => { log.info('shutting down'); await app.shutdown(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}
