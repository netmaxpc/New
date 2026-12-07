// Song submission queue for music-review streams. Persisted to disk so a crash or restart mid-stream loses nothing.
// Order: boosted entries (by gift diamonds, highest first), then first-come-first-served.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class SubmissionQueue {
  constructor(dataDir, customerId) {
    this.file = path.join(dataDir, 'queues', `${customerId}.json`);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const saved = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
    this.items = saved.items || [];
    this.nowPlaying = saved.nowPlaying || null;
    this.history = saved.history || [];
  }

  persist() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ items: this.items, nowPlaying: this.nowPlaying, history: this.history.slice(-200) }, null, 2));
    fs.renameSync(tmp, this.file);
  }

  sorted() {
    return [...this.items].sort((a, b) => b.boost - a.boost || a.addedAt.localeCompare(b.addedAt));
  }

  position(uniqueId) {
    const i = this.sorted().findIndex((x) => x.uniqueId === uniqueId);
    return i === -1 ? null : i + 1;
  }

  // Returns { added, entry, position, reason }
  add({ uniqueId, nickname, text }, { maxPerUser = 1, maxSize = 200 } = {}) {
    if (!uniqueId) return { added: false, reason: 'no user' };
    const mine = this.items.filter((x) => x.uniqueId === uniqueId);
    if (mine.length >= maxPerUser) return { added: false, reason: 'already queued', position: this.position(uniqueId) };
    if (this.items.length >= maxSize) return { added: false, reason: 'queue full' };
    const entry = { id: crypto.randomBytes(4).toString('hex'), uniqueId, nickname: nickname || uniqueId, text: String(text || '').slice(0, 300), link: extractLink(text), boost: 0, addedAt: new Date().toISOString() };
    this.items.push(entry);
    this.persist();
    return { added: true, entry, position: this.position(uniqueId) };
  }

  boost(uniqueId, diamonds) {
    const entry = this.items.find((x) => x.uniqueId === uniqueId);
    if (!entry) return null;
    entry.boost += diamonds;
    this.persist();
    return { entry, position: this.position(uniqueId) };
  }

  next() {
    if (this.nowPlaying) this.history.push({ ...this.nowPlaying, doneAt: new Date().toISOString() });
    const top = this.sorted()[0] || null;
    if (top) this.items = this.items.filter((x) => x.id !== top.id);
    this.nowPlaying = top;
    this.persist();
    return top;
  }

  // For hosts whose queue lives on Nero/Muse: just put the current song on screen.
  setNow({ nickname, text }) {
    if (this.nowPlaying) this.history.push({ ...this.nowPlaying, doneAt: new Date().toISOString() });
    this.nowPlaying = nickname ? { id: crypto.randomBytes(4).toString('hex'), uniqueId: '', nickname: String(nickname).slice(0, 60), text: String(text || '').slice(0, 120), link: '', boost: 0, addedAt: new Date().toISOString() } : null;
    this.persist();
    return this.nowPlaying;
  }

  remove(id) {
    const before = this.items.length;
    this.items = this.items.filter((x) => x.id !== id);
    this.persist();
    return before !== this.items.length;
  }

  clear() {
    this.items = [];
    this.nowPlaying = null;
    this.persist();
  }

  view() {
    return { nowPlaying: this.nowPlaying, items: this.sorted(), reviewed: this.history.length };
  }
}

export function extractLink(text) {
  const m = String(text || '').match(/https?:\/\/\S+|\b(?:soundcloud\.com|open\.spotify\.com|spotify\.link|youtu\.be|youtube\.com|audiomack\.com|music\.apple\.com|tiktok\.com)\/\S*/i);
  return m ? m[0] : '';
}
