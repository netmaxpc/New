// Email submissions -> on-screen queue. Polls a Gmail (or any IMAP) inbox for new song emails.
// Gmail: turn on 2-Step Verification, create an App Password, put it in .env:
//   SUBMIT_IMAP_USER=plzplaythis@gmail.com
//   SUBMIT_IMAP_PASS=<16-char app password>
// Idempotent: every processed Message-ID is remembered, and processed mail is marked \Seen.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { log } from './logger.js';
import { extractLink } from './queue.js';

const sleep = (ms, signal) => new Promise((r) => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });

// Turns a parsed email into a queue entry. Pure, so it is unit-tested.
export function emailToEntry({ fromName, fromAddress, subject, text }) {
  const body = String(text || '');
  const field = (name) => (body.match(new RegExp(`^\\s*${name}[^:\\n]{0,40}?[:\\-]\\s*(.+)$`, 'im')) || [])[1]?.trim() || '';
  const artist = field('artist') || String(fromName || '').trim() || String(fromAddress || '').split('@')[0];
  const song = field('song') || field('title') || String(subject || '').replace(/^(re|fwd?):\s*/i, '').replace(/song\s*submission\s*[-:–]?\s*/i, '').trim();
  const tiktok = field('tiktok').replace(/^@?/, '');
  const link = field('link') && extractLink(field('link')) ? extractLink(field('link')) : extractLink(body) || extractLink(subject);
  return {
    uniqueId: `email:${String(fromAddress || '').toLowerCase()}`,
    nickname: (artist || 'Email submission').slice(0, 60),
    text: [song.slice(0, 100), tiktok && `@${tiktok}`].filter(Boolean).join(' · '),
    link,
  };
}

export class InboxWatcher extends EventEmitter {
  constructor({ user, pass, host = 'imap.gmail.com', port = 993, pollSec = 30, stateFile, clientFactory }) {
    super();
    this.opts = { user, pass, host, port, pollSec };
    this.stateFile = stateFile;
    this.seen = new Set(stateFile && fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : []);
    this.clientFactory = clientFactory || (async (o) => {
      const { ImapFlow } = await import('imapflow');
      return new ImapFlow({ host: o.host, port: o.port, secure: true, auth: { user: o.user, pass: o.pass }, logger: false });
    });
  }

  remember(id) {
    this.seen.add(id);
    if (!this.stateFile) return;
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify([...this.seen].slice(-5000)));
  }

  start() {
    if (this.abort) return;
    this.abort = new AbortController();
    this.loop(this.abort.signal);
  }

  stop() { this.abort?.abort(); this.abort = null; }

  async loop(signal) {
    let failures = 0;
    while (!signal.aborted) {
      try {
        await this.pollOnce();
        if (failures) log.info('inbox reconnected', { user: this.opts.user });
        failures = 0;
        await sleep(this.opts.pollSec * 1000, signal);
      } catch (err) {
        failures++;
        const wait = Math.min(600_000, 10_000 * 2 ** (failures - 1));
        log.warn('inbox poll failed', { err: err.message, retryInSec: wait / 1000 });
        if (failures === 3) this.emit('error', err);
        await sleep(wait, signal);
      }
    }
  }

  async pollOnce() {
    const { simpleParser } = await import('mailparser');
    const client = await this.clientFactory(this.opts);
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = (await client.search({ seen: false }, { uid: true })) || [];
      for (const uid of uids.slice(-50)) {
        const msg = await client.fetchOne(uid, { source: true, envelope: true }, { uid: true });
        if (!msg) continue;
        const id = msg.envelope?.messageId || `uid:${uid}`;
        if (!this.seen.has(id)) {
          const mail = await simpleParser(msg.source);
          const from = mail.from?.value?.[0] || {};
          const entry = emailToEntry({ fromName: from.name, fromAddress: from.address, subject: mail.subject, text: mail.text });
          this.emit('submission', entry);
          this.remember(id);
        }
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
      }
    } finally {
      lock.release();
      await client.logout().catch(() => {});
    }
  }
}
