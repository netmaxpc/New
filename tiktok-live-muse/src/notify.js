// Discord webhook sender with retry + exponential backoff and 429 handling.
import { log } from './logger.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function sendDiscord(webhook, content, { retries = 4, fetchImpl = fetch } = {}) {
  if (!webhook) return false;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: String(content).slice(0, 1900), allowed_mentions: { parse: [] } }),
      });
      if (res.ok) return true;
      if (res.status === 429) {
        const body = await res.json().catch(() => ({}));
        await sleep(Math.ceil((body.retry_after || 1) * 1000));
        continue;
      }
      if (res.status >= 400 && res.status < 500) {
        log.error('discord rejected webhook', { status: res.status });
        return false; // bad webhook; retrying will not help
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (attempt === retries) {
        log.error('discord send failed', { err: err.message });
        return false;
      }
      await sleep(1000 * 2 ** attempt);
    }
  }
  return false;
}
