// Minimal structured logger: one JSON line per entry to stdout, plus optional per-customer JSONL files.
import fs from 'node:fs';
import path from 'node:path';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN = LEVELS[process.env.LOG_LEVEL || 'info'] ?? 20;

function write(level, msg, meta = {}) {
  if (LEVELS[level] < MIN) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...meta });
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
}

export const log = {
  debug: (m, x) => write('debug', m, x),
  info: (m, x) => write('info', m, x),
  warn: (m, x) => write('warn', m, x),
  error: (m, x) => write('error', m, x),
};

// Appends events to data/logs/<customerId>/<YYYY-MM-DD>.jsonl so every stream has an audit trail.
export function eventLogger(dataDir, customerId) {
  const dir = path.join(dataDir, 'logs', customerId);
  fs.mkdirSync(dir, { recursive: true });
  return (entry) => {
    const day = new Date().toISOString().slice(0, 10);
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n';
    fs.appendFile(path.join(dir, `${day}.jsonl`), line, (err) => {
      if (err) write('error', 'event log write failed', { customerId, err: err.message });
    });
  };
}
