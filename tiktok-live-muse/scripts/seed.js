// Creates/updates a customer from an example file:
//   node scripts/seed.js examples/plz-petey.json <tiktokHandle> [submissionUrl]
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Store, slugify } from '../src/store.js';
import { normalize, validate } from '../src/schema.js';

const [file, handleArg, submitUrl] = process.argv.slice(2);
const exampleHandle = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).tiktok?.username : '';
const handle = handleArg || exampleHandle;
if (!file || !handle) {
  console.error('usage: node scripts/seed.js <example.json> [tiktokHandle] [submissionUrl]');
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
raw.tiktok = { ...raw.tiktok, username: handle };
if (submitUrl) raw.submissions = { ...raw.submissions, url: /^https?:\/\//.test(submitUrl) ? submitUrl.replace(/^http:/, 'https:') : `https://${submitUrl}` };
const dataDir = process.env.DATA_DIR || './data';
const store = new Store(dataDir);
const existing = store.list().find((c) => c.tiktok?.username === handle.replace(/^@/, ''));
const cfg = normalize({ ...raw, id: existing?.id || slugify(raw.business?.name), createdAt: existing?.createdAt });
const errors = validate(cfg);
if (errors.length) { console.error('invalid:', errors.join('; ')); process.exit(1); }
const saved = store.save(cfg);
console.log(`${existing ? 'updated' : 'created'} customer ${saved.id} (@${saved.tiktok.username})`);
console.log(`wizard:    http://localhost:${process.env.PORT || 3777}/#/launch/${saved.id}`);
console.log(`dashboard: http://localhost:${process.env.PORT || 3777}/#/dashboard/${saved.id}`);
console.log(`overlay:   http://localhost:${process.env.PORT || 3777}/overlay/${saved.id}`);
if (!saved.submissions.url) console.log('WARNING: no submission link set — rerun with the Nero/Muse URL as the 3rd argument');
fs.writeFileSync(path.join(dataDir, '.last-customer'), saved.id);
