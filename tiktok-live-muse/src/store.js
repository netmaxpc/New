// File-backed customer store. Atomic writes (tmp + rename) so a crash never leaves a half-written config.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class Store {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'customers');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  file(id) {
    if (!/^[a-z0-9-]{3,64}$/.test(id)) throw Object.assign(new Error('invalid customer id'), { status: 400 });
    return path.join(this.dir, `${id}.json`);
  }

  list() {
    return fs.readdirSync(this.dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => this.get(f.slice(0, -5)))
      .filter(Boolean)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  get(id) {
    const f = this.file(id);
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  }

  save(cfg) {
    const now = new Date().toISOString();
    const out = { ...cfg, createdAt: cfg.createdAt || now, updatedAt: now };
    const f = this.file(out.id);
    const tmp = `${f}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2));
    fs.renameSync(tmp, f);
    return out;
  }

  remove(id) {
    const f = this.file(id);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

export function slugify(name) {
  const base = String(name || 'customer').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'customer';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}
