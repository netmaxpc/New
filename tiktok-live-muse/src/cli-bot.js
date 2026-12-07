// Headless bot runner for VPS/pm2: node src/cli-bot.js <customerId>
import 'dotenv/config';
import { Store } from './store.js';
import { normalize } from './schema.js';
import { LiveBot } from './bot.js';
import { log } from './logger.js';

const id = process.argv[2];
const dataDir = process.env.DATA_DIR || './data';
if (!id) {
  console.error('usage: npm run bot -- <customerId>\ncustomers:', new Store(dataDir).list().map((c) => c.id).join(', ') || '(none yet — run the wizard first)');
  process.exit(1);
}
const raw = new Store(dataDir).get(id);
if (!raw) { console.error(`customer "${id}" not found in ${dataDir}/customers`); process.exit(1); }

const bot = new LiveBot(normalize(raw), { dataDir });
bot.on('action', (a) => log.info('action', a));
bot.start();
const bye = async () => { await bot.stop(); process.exit(0); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
