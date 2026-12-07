// Renders a submission-platform brand kit (Nero/Muse) for a customer:
//   avatar, banner, TikTok/IG announcement graphics, QR code.
// Usage: node scripts/brand-kit.js <customerId> [chrome-crown|gold]
// Needs Playwright + Chromium (dev machine). Output: data/brandkit/<id>/
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createRequire } from 'node:module';
import { Store } from '../src/store.js';
import { normalize } from '../src/schema.js';
import { submitTarget } from '../src/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [id, themeArg] = process.argv.slice(2);
const dataDir = process.env.DATA_DIR || './data';
if (!id) { console.error('usage: node scripts/brand-kit.js <customerId> [chrome-crown|gold]'); process.exit(1); }
const raw = new Store(dataDir).get(id);
if (!raw) { console.error(`customer ${id} not found`); process.exit(1); }
const cfg = normalize(raw);
const theme = themeArg || (cfg.brand.theme === 'neon' ? 'chrome-crown' : cfg.brand.theme);

let chromium;
try { ({ chromium } = await import('playwright')); } catch { try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
} }

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const logoFile = cfg.brand.logoUrl.startsWith('/brands/') ? path.join(__dirname, '..', 'public', cfg.brand.logoUrl) : '';
const logo = logoFile && fs.existsSync(logoFile) ? `data:image/${path.extname(logoFile).slice(1)};base64,${fs.readFileSync(logoFile).toString('base64')}` : '';
const isEmail = cfg.submissions.platform === 'email' && cfg.submissions.email;
const link = cfg.submissions.label || 'nero.fan/yourname';
const ctaTitle = isEmail ? 'Email your song' : 'Submit your song';
const qr = submitTarget(cfg) ? await QRCode.toDataURL(submitTarget(cfg), { margin: 1, width: 600, color: { dark: '#0b0d12', light: '#ffffff' } }) : '';
const name = cfg.brand.showName || cfg.business.name;
const tag = cfg.brand.tagline;
const days = cfg.stream.days.map((d) => d.toUpperCase()).join(' & ');
// No confirmed schedule -> never print a made-up day/time; show where to find him instead.
const when = (sep) => (days ? `${days}${sep}${'${TIME}'}` : `LIVE ON TIKTOK${sep}@${cfg.tiktok.username.toUpperCase()}`);
const [hh, mm] = cfg.stream.startTime.split(':').map(Number);
const time = `${((hh + 11) % 12) + 1}${mm ? ':' + String(mm).padStart(2, '0') : ''}${hh < 12 ? 'AM' : 'PM'}`;
const TZ0 = { 'America/Chicago': 'CT', 'America/New_York': 'ET', 'America/Denver': 'MT', 'America/Los_Angeles': 'PT' }[cfg.stream.timezone] || cfg.stream.timezone;
const tz = TZ0;
const W = (sep) => when(sep).replace('${TIME}', `${time} ${tz}`);

const T = theme === 'gold'
  ? { metal: 'linear-gradient(180deg,#fff6cf 0%,#f3cd6a 28%,#a8700f 50%,#ffe38f 62%,#b8801b 80%,#f7d877 100%)', edge: 'linear-gradient(135deg,#fff1b8,#b8861b 22%,#ffe48f 45%,#6e4a06 68%,#e9c25a 85%,#9a6d12)', ring: '0 0 0 10px #f3cd6a,0 0 0 16px #6e4a06,0 0 0 21px #e9c25a,0 0 90px rgba(242,193,78,.45)', glow: 'rgba(242,193,78,.22)', groove: ['#100d07', '#1b160c'], sub: '#e9cf8a' }
  : { metal: 'linear-gradient(180deg,#fff 0%,#e6e9ee 28%,#8a919c 48%,#f4f6f8 60%,#a6adb7 78%,#eef1f4 100%)', edge: 'linear-gradient(135deg,#f7f9fb,#9aa1ab 22%,#f2f4f7 45%,#5f6670 68%,#e3e7ec 85%,#8b929c)', ring: '0 0 0 10px #e6e9ee,0 0 0 16px #5f6670,0 0 0 21px #d9dee5,0 30px 90px rgba(0,0,0,.9)', glow: 'rgba(255,255,255,.12)', groove: ['#121317', '#1c1e23'], sub: '#d9dee5' };

const base = (w, h, body) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Permanent+Marker&family=Inter:wght@700;800;900&display=swap" rel="stylesheet">
<style>
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#fff}
body{background:radial-gradient(ellipse 70% 50% at 50% 30%,${T.glow},transparent 70%),#06070a;position:relative}
.vinyl{position:absolute;border-radius:50%;background:radial-gradient(circle,#0b0c0f 0 9%,#999 9.2% 9.6%,#15171c 9.8% 15%,transparent 15.2%),conic-gradient(rgba(255,255,255,0),rgba(255,255,255,.14) 30deg,rgba(255,255,255,0) 70deg,rgba(255,255,255,0) 180deg,rgba(255,255,255,.1) 215deg,rgba(255,255,255,0) 250deg),repeating-radial-gradient(circle,${T.groove[0]} 0 3px,${T.groove[1]} 3.5px 5px);opacity:.8}
.metal{background:${T.metal};-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 0 rgba(0,0,0,.6)) drop-shadow(0 12px 20px rgba(0,0,0,.6))}
.d{font-family:Anton,Impact,sans-serif;text-transform:uppercase;line-height:1}
.b{font-family:'Permanent Marker',cursive}
.logo{border-radius:50%;object-fit:cover;box-shadow:${T.ring}}
.frame{background:${T.edge};padding:6px;border-radius:28px}.frame>div{background:linear-gradient(180deg,#22262e,#0a0b0f);border-radius:22px}
.qr{background:#fff;border-radius:16px;padding:12px;box-sizing:border-box}
.sub{color:${T.sub};font-weight:800;letter-spacing:4px;text-transform:uppercase}
.c{position:absolute;left:0;right:0;text-align:center}
</style></head><body>${body}</body></html>`;

const logoTag = (size, style = '') => (logo ? `<img class="logo" src="${logo}" style="width:${size}px;height:${size}px;${style}">` : `<div class="metal d" style="font-size:${size / 3}px;${style}">${esc(name)}</div>`);
const ctaBox = (w, qrSize, title) => `<div class="frame" style="width:${w}px;margin:0 auto"><div style="display:flex;align-items:center;gap:28px;padding:24px 28px;text-align:left">
  ${qr ? `<img class="qr" src="${qr}" style="width:${qrSize}px;height:${qrSize}px">` : ''}
  <div><div class="metal d" style="font-size:${qrSize / 4.2}px">${esc(title)}</div><div style="font-size:${qrSize / 7.5}px;font-weight:900;margin-top:10px">${esc(link)}</div>
  <div class="sub" style="font-size:${qrSize / 12}px;margin-top:8px;letter-spacing:2px">${esc(cfg.submissions.tiers || (isEmail ? 'Artist · song · link · TikTok @' : 'Free line + skip the line'))}</div></div></div></div>`;

const assets = [
  { file: 'nero-avatar.png', w: 1000, h: 1000, html: base(1000, 1000, `<div class="vinyl" style="width:1400px;height:1400px;left:-200px;top:-200px"></div><div class="c" style="top:120px">${logoTag(760, 'margin:0 auto;display:block')}</div>`) },
  { file: 'nero-banner.png', w: 1500, h: 500, html: base(1500, 500, `<div class="vinyl" style="width:1100px;height:1100px;right:-700px;top:-300px"></div>
      <div style="position:absolute;left:60px;top:70px">${logoTag(360)}</div>
      <div style="position:absolute;left:480px;top:70px;right:60px">
        <div class="metal d" style="font-size:118px">${esc(name)}</div>
        <div class="sub" style="font-size:30px;margin-top:14px">Live song reviews · ${esc(days ? W(' ') : '@' + cfg.tiktok.username.toUpperCase())}</div>
        <div class="metal b" style="font-size:48px;margin-top:22px;transform:rotate(-2deg);transform-origin:left">${esc(tag)}</div></div>`) },
  { file: 'announce-tiktok-1080x1920.png', w: 1080, h: 1920, html: base(1080, 1920, `<div class="vinyl" style="width:1600px;height:1600px;left:-260px;top:760px"></div>
      <div class="c" style="top:200px">${logoTag(380, 'margin:0 auto;display:block')}</div>
      <div class="c metal d" style="top:650px;font-size:150px">Live Song<br>Reviews</div>
      <div class="c sub" style="top:990px;font-size:44px">${esc(W(' · '))}</div>
      <div class="c" style="top:1100px">${ctaBox(900, 280, ctaTitle)}</div>
      <div class="c metal b" style="top:1560px;font-size:64px;transform:rotate(-3deg)">${esc(tag)}</div>`) },
  { file: 'announce-square-1080.png', w: 1080, h: 1080, html: base(1080, 1080, `<div class="vinyl" style="width:1300px;height:1300px;left:-110px;top:420px"></div>
      <div style="position:absolute;left:70px;top:70px">${logoTag(230)}</div>
      <div style="position:absolute;left:340px;top:90px"><div class="metal d" style="font-size:92px">${esc(name)}</div><div class="sub" style="font-size:30px;margin-top:10px">Live song reviews</div></div>
      <div class="c metal d" style="top:390px;font-size:${days ? 110 : 84}px">${esc(W(' · '))}</div>
      <div class="c" style="top:560px">${ctaBox(900, 260, ctaTitle)}</div>
      <div class="c metal b" style="top:930px;font-size:48px;transform:rotate(-2deg)">${esc(tag)}</div>`) },
];

const outDir = path.join(dataDir, 'brandkit', cfg.id, theme);
fs.mkdirSync(outDir, { recursive: true });
if (qr) fs.writeFileSync(path.join(outDir, 'qr.png'), Buffer.from(qr.split(',')[1], 'base64'));
const browser = await chromium.launch();
try {
  for (const a of assets) {
    const page = await browser.newPage({ viewport: { width: a.w, height: a.h } });
    await page.setContent(a.html, { waitUntil: 'networkidle' }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(outDir, a.file) });
    await page.close();
    console.log('rendered', path.join(outDir, a.file));
  }
} finally { await browser.close(); }
if (!logo) console.log('NOTE: no logo file found — add it at public' + (cfg.brand.logoUrl || '/brands/<name>.png'));
if (!qr) console.log('NOTE: no submission URL set — QR code omitted');
