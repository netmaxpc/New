// Creates a customer from an example file: node scripts/seed.js examples/plz-petey.json <tiktokHandle>
import 'dotenv/config';
import fs from 'node:fs';
import { Store, slugify } from '../src/store.js';
import { normalize, validate } from '../src/schema.js';

const [file, handle] = process.argv.slice(2);
if (!file || !handle) {
  console.error('usage: node scripts/seed.js <example.json> <tiktokHandle>');
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
raw.tiktok = { ...raw.tiktok, username: handle };
const store = new Store(process.env.DATA_DIR || './data');
const existing = store.list().find((c) => c.tiktok?.username === handle.replace(/^@/, ''));
const cfg = normalize({ ...raw, id: existing?.id || slugify(raw.business?.name), createdAt: existing?.createdAt });
const errors = validate(cfg);
if (errors.length) { console.error('invalid:', errors.join('; ')); process.exit(1); }
const saved = store.save(cfg);
console.log(`${existing ? 'updated' : 'created'} customer ${saved.id} (@${saved.tiktok.username})`);
console.log(`wizard:    http://localhost:${process.env.PORT || 3777}/#/launch/${saved.id}`);
console.log(`dashboard: http://localhost:${process.env.PORT || 3777}/#/dashboard/${saved.id}`);
console.log(`overlay:   http://localhost:${process.env.PORT || 3777}/overlay/${saved.id}`);
