// LIVE Autopilot front end: customer list, 6-step setup wizard, launch page, live dashboard. No build step.
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('adminToken') || '';
let liveSource = null;

function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(token ? { 'x-admin-token': token } : {}), ...(opts.headers || {}) },
    body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
  });
  if (res.status === 401) {
    token = prompt('Admin token (from the server .env ADMIN_TOKEN):') || '';
    localStorage.setItem('adminToken', token);
    return api(path, opts);
  }
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data?.errors?.join(', ') || data?.error || `HTTP ${res.status}`);
  return data;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied ✅'); } catch { prompt('Copy this:', text); }
}

// ---------------- router
async function route() {
  liveSource?.close(); liveSource = null;
  const [, page, id] = location.hash.split('/');
  try {
    if (!page) return await listPage();
    if (page === 'new') return wizard(blankConfig());
    if (page === 'edit') return wizard(await api(`/api/customers/${id}`));
    if (page === 'launch') return await launchPage(id);
    if (page === 'dashboard') return await dashboard(id);
    $app.innerHTML = '<p>Not found.</p>';
  } catch (err) {
    $app.innerHTML = `<div class="card warn tip">${esc(err.message)}</div>`;
  }
}

// ---------------- customers list
async function listPage() {
  const list = await api('/api/customers');
  $app.innerHTML = `
    <h1>Customers</h1>
    <p class="muted">Each customer gets a guided setup, branded overlays, an AI prompt pack and a bot that runs their TikTok LIVE.</p>
    ${list.length ? '' : '<div class="card"><p>No setups yet.</p><a class="btn" href="#/new">Start the first setup</a></div>'}
    ${list.map((c) => `
      <div class="card row" style="justify-content:space-between">
        <div><b>${esc(c.name)}</b> <span class="muted">@${esc(c.username)}</span><br><span class="pill ${esc(c.status)}">${esc(c.status)}</span></div>
        <div class="row">
          <a class="btn sm" href="#/dashboard/${esc(c.id)}">Dashboard</a>
          <a class="btn ghost sm" href="#/launch/${esc(c.id)}">Overlays & checklist</a>
          <a class="btn ghost sm" href="#/edit/${esc(c.id)}">Edit</a>
        </div>
      </div>`).join('')}`;
}

// ---------------- wizard
function blankConfig() {
  return {
    business: { tone: 'friendly, high-energy, real' },
    tiktok: {},
    stream: { software: 'live-studio', format: 'talk', lengthMin: 60, days: [], startTime: '19:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    rules: {
      welcome: { enabled: true, template: 'Welcome in, {nickname}! 👋', cooldownSec: 2 },
      follow: { enabled: true, template: 'Thanks for the follow, {nickname}! 🔥' },
      share: { enabled: true, template: '{nickname} shared the LIVE — legend 🙌', cooldownSec: 10 },
      likeMilestone: { enabled: true, every: 1000, template: '{total} likes! Keep tapping ❤️' },
      gift: { enabled: true, template: '{nickname} sent {count}x {gift}! Thank you 🙏', bigGiftDiamonds: 100 },
      queue: { enabled: false, command: '!submit', maxPerUser: 1, skipDiamonds: 99, addedTemplate: '{nickname} is in the queue at #{position} 🎧', boostTemplate: '{nickname} skipped the line → now #{position} 🚀' },
      keywords: [
        { match: 'price, how much, cost', reply: '{nickname}, pricing is in the pinned comment 📌', cooldownSec: 30 },
        { match: 'link, where to buy, website', reply: '{nickname}, the link is in our bio 🔗', cooldownSec: 30 },
      ],
    },
    notify: { onLive: true, onBigGift: true, onDisconnect: true },
    brand: { logoUrl: '', accent: '#fe2c55', tagline: '', theme: 'neon', showName: '' },
    submissions: { platform: 'nero', url: '', tiers: '' },
    output: { overlay: true, tts: false, chatReplies: false },
    autoStart: true,
  };
}

const SCENE_LIST = [{ key: 'starting', name: 'Starting Soon' }, { key: 'review', name: 'LIVE Review' }, { key: 'brb', name: 'Be Right Back' }, { key: 'ending', name: 'Ending' }];
const sceneUrl = (id, key, abs = false) => `${abs ? location.origin : ''}/overlay/${id}${key === 'review' ? '' : `/${key}`}`;
const STEPS = ['Business', 'TikTok account', 'Stream setup', 'Automations', 'Alerts', 'Review'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function wizard(cfg, step = 0) {
  const isEdit = !!cfg.id;
  const f = (path) => path.split('.').reduce((o, k) => o?.[k], cfg) ?? '';
  const input = (path, label, attrs = '') => `<div><label>${label}</label><input data-path="${path}" value="${esc(f(path))}" ${attrs}></div>`;
  const area = (path, label, ph = '') => `<div><label>${label}</label><textarea data-path="${path}" placeholder="${esc(ph)}">${esc(f(path))}</textarea></div>`;
  const check = (path, label) => `<label class="check"><input type="checkbox" data-path="${path}" ${f(path) ? 'checked' : ''}>${label}</label>`;
  const select = (path, label, opts) => `<div><label>${label}</label><select data-path="${path}">${opts.map(([v, t]) => `<option value="${v}" ${f(path) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;

  const bodies = [
    () => `<p class="muted">This feeds every AI prompt and the overlays, so be specific.</p>
      <div class="grid">${input('business.name', 'Business / creator name *')}${input('business.niche', 'Niche (e.g. hair salon, sneaker resale, trap artist)')}</div>
      ${area('business.offer', 'What are you selling or promoting on LIVE?', 'e.g. $35 silk press special this week, new single "Cold Night" out Friday')}
      <div class="grid">${input('business.audience', 'Who watches?')}${input('business.tone', 'Tone / vibe')}</div>
      ${input('business.cta', 'Main call to action', 'placeholder="e.g. Book through the link in bio"')}
      ${area('business.faqs', 'Questions customers always ask (one per line, with answers if you have them)')}
      <h2>Branding (shows on the overlay)</h2>
      <div class="grid">${input('brand.showName', 'Show name on screen')}${input('brand.logoUrl', 'Logo URL', 'placeholder="/brands/logo.png or https://…"')}${input('brand.tagline', 'Tagline')}
      ${select('brand.theme', 'Overlay style', [['neon', 'Clean neon (uses accent color)'], ['chrome-crown', 'Chrome & crown (premium)'], ['gold', 'Black & gold (PLZ ENT style)']])}${input('brand.accent', 'Accent color', 'type="color"')}</div>`,
    () => `${input('tiktok.username', 'TikTok username *', 'placeholder="without the @"')}
      <div class="tip">Check LIVE access in the TikTok app: Profile → <b>+</b> → <b>LIVE</b>. If the LIVE tab is missing, the account is not eligible yet. Eligibility (age, followers, region) changes, so trust the app.</div>
      ${check('tiktok.liveAccess', 'I can see the LIVE button on this account')}
      ${check('tiktok.shopEnabled', 'This account has TikTok Shop')}`,
    () => `<div class="grid">
        ${select('stream.software', 'How will you stream?', [['live-studio', 'TikTok LIVE Studio (PC, easiest)'], ['obs', 'OBS Studio + stream key'], ['phone', 'Phone only']])}
        ${select('stream.format', 'Stream format', [['talk', 'Talk / community'], ['review', 'Music review (song submissions)'], ['shopping', 'Live shopping'], ['qa', 'Q&A / consults'], ['music', 'Music performance'], ['gaming', 'Gaming']])}
        ${input('stream.lengthMin', 'Length (minutes)', 'type="number" min="15" max="480"')}
        ${input('stream.startTime', 'Start time', 'type="time"')}
        ${input('stream.timezone', 'Timezone')}
      </div>
      <label style="margin-top:12px">Stream days</label>
      <div class="row">${DAYS.map((d) => `<label class="check"><input type="checkbox" data-day="${d}" ${cfg.stream.days.includes(d) ? 'checked' : ''}>${d.toUpperCase()}</label>`).join('')}</div>
      ${check('stream.aiHost', 'An AI voice or avatar will host part of the stream')}
      <div class="tip warn">AI hosts must be disclosed on screen. Check TikTok's current LIVE and TikTok Shop rules before using AI voices on shopping streams.</div>`,
    () => `<p class="muted">Use <code>{nickname}</code> in any message. Gifts can also use <code>{count}</code>, <code>{gift}</code>, <code>{diamonds}</code>; likes use <code>{total}</code>.</p>
      <table>
        <tr><th>On</th><th>Trigger</th><th>Message</th></tr>
        ${[['welcome', 'Viewer joins'], ['follow', 'New follow'], ['share', 'Share'], ['likeMilestone', 'Like milestone'], ['gift', 'Gift (after streak ends)']].map(([k, t]) => `
          <tr><td><input type="checkbox" data-path="rules.${k}.enabled" ${f(`rules.${k}.enabled`) ? 'checked' : ''}></td><td>${t}</td>
          <td><input data-path="rules.${k}.template" value="${esc(f(`rules.${k}.template`))}"></td></tr>`).join('')}
      </table>
      <div class="grid" style="margin-top:10px">${input('rules.likeMilestone.every', 'Like milestone every N likes', 'type="number"')}${input('rules.gift.bigGiftDiamonds', 'Big-gift Discord ping at (diamonds)', 'type="number"')}</div>
      <h2>Song submissions <small>(music review streams)</small></h2>
      <div class="grid">${select('submissions.platform', 'Submission platform', [['email', 'Email'], ['nero', 'Nero (nero.fan)'], ['muse', 'Muse'], ['other', 'Other link'], ['none', 'None']])}${input('submissions.email', 'Submission email', 'placeholder="songs@yourbrand.com"')}${input('submissions.url', 'Submission page URL (Nero/Muse)', 'placeholder="https://nero.fan/yourname"')}${input('submissions.tiers', 'Tiers shown on screen', 'placeholder="Free line · Skip · Super Skip · Throne"')}</div>
      <p class="muted">The QR code goes on every scene. Email: the QR opens a pre-filled email, and new emails drop into the on-screen queue when <code>SUBMIT_IMAP_USER</code>/<code>SUBMIT_IMAP_PASS</code> are in .env. Nero/Muse: the paid queue stays on their site.</p>
      ${check('rules.queue.enabled', 'Also run a free chat queue here (!submit in TikTok chat), no platform needed')}
      <div class="grid">${input('rules.queue.command', 'Chat command')}${input('rules.queue.skipDiamonds', 'Gift (diamonds) to skip the line', 'type="number"')}${input('rules.queue.maxPerUser', 'Max songs per viewer', 'type="number"')}</div>
      <div class="grid">${input('rules.queue.addedTemplate', 'When added (use {position})')}${input('rules.queue.boostTemplate', 'When they skip the line')}</div>
      <h2>Keyword auto-replies</h2>
      <p class="muted">Comma-separated keywords → reply. Use <code>{submit}</code> for the submission link. The AI prompt pack can write a full set after setup ("Import replies").</p>
      <table id="kw"><tr><th>Keywords</th><th>Reply</th><th>Cooldown s</th><th></th></tr>
        ${cfg.rules.keywords.map((k, i) => `<tr><td><input data-kw="${i}" data-k="match" value="${esc(k.match)}"></td><td><input data-kw="${i}" data-k="reply" value="${esc(k.reply)}"></td><td><input type="number" data-kw="${i}" data-k="cooldownSec" value="${esc(k.cooldownSec ?? 30)}" style="width:80px"></td><td><button class="btn ghost sm" data-delkw="${i}">✕</button></td></tr>`).join('')}
      </table>
      <button class="btn ghost sm" id="addkw" style="margin-top:8px">+ Add reply</button>
      <h2>Where replies show up</h2>
      ${check('output.overlay', 'On-screen overlay (OBS / LIVE Studio browser source)')}
      ${check('output.tts', 'Read them out loud (text-to-speech in the overlay)')}
      ${check('output.chatReplies', 'Also post keyword replies into TikTok chat (advanced)')}
      <div class="tip warn">Chat posting needs <code>EULER_API_KEY</code>, <code>TIKTOK_SESSION_ID</code> and <code>TIKTOK_TT_TARGET_IDC</code> in the server .env. It sends the account's session to a third-party signing service and can get flagged if overused. Leave it off unless the customer accepts that risk.</div>`,
    () => `${input('notify.discordWebhook', 'Discord webhook URL (optional)', 'placeholder="https://discord.com/api/webhooks/…"')}
      ${check('notify.onLive', 'Ping when the stream goes live')}
      ${check('notify.onBigGift', 'Ping on big gifts')}
      ${check('notify.onDisconnect', 'Ping when the connection drops')}
      <h2>Autopilot</h2>
      ${check('autoStart', 'Auto-start: watch the account and connect by itself every time it goes live')}
      <div class="tip">With auto-start on, keep this app running on the streaming PC (or a server). It checks every minute and connects when the LIVE starts. No buttons to press on stream day.</div>`,
    () => `<p>Ready to save <b>${esc(cfg.business.name || '(no name)')}</b> · @${esc(cfg.tiktok.username || '?')}.</p>
      <ul class="muted">
        <li>${esc(cfg.stream.software)} · ${esc(cfg.stream.format)} · ${esc(cfg.stream.lengthMin)} min · ${esc(cfg.stream.days.join(', ') || 'no days picked')} at ${esc(cfg.stream.startTime)}</li>
        <li>${cfg.rules.keywords.length} keyword replies · overlay ${cfg.output.overlay ? 'on' : 'off'} · TTS ${cfg.output.tts ? 'on' : 'off'} · chat posting ${cfg.output.chatReplies ? 'ON' : 'off'}</li>
        <li>Discord ${cfg.notify.discordWebhook ? 'connected' : 'not set'} · auto-start ${cfg.autoStart ? 'on' : 'off'}</li>
      </ul>
      <p>After saving you get the overlay pack, OBS scenes, AI prompt pack and the go-live checklist.</p>`,
  ];

  $app.innerHTML = `
    <h1>${isEdit ? 'Edit setup' : 'New TikTok LIVE setup'}</h1>
    <div class="steps">${STEPS.map((s, i) => `<span class="${i === step ? 'on' : i < step ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>
    <div class="card" id="stepbody">${bodies[step]()}</div>
    <div class="row" style="justify-content:space-between">
      <button class="btn ghost" id="back" ${step === 0 ? 'disabled' : ''}>← Back</button>
      ${step < STEPS.length - 1 ? '<button class="btn" id="next">Next →</button>' : `<button class="btn" id="save">${isEdit ? 'Save changes' : 'Save & build my workflow'}</button>`}
    </div>`;

  const collect = () => {
    $app.querySelectorAll('[data-path]').forEach((el) => {
      const keys = el.dataset.path.split('.');
      const last = keys.pop();
      const obj = keys.reduce((o, k) => (o[k] ??= {}), cfg);
      obj[last] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    });
    const dayEls = $app.querySelectorAll('[data-day]');
    if (dayEls.length) cfg.stream.days = [...dayEls].filter((e) => e.checked).map((e) => e.dataset.day);
    $app.querySelectorAll('[data-kw]').forEach((el) => {
      const k = cfg.rules.keywords[el.dataset.kw];
      if (k) k[el.dataset.k] = el.dataset.k === 'cooldownSec' ? Number(el.value) : el.value;
    });
  };
  const check0 = () => {
    if (step === 0 && !cfg.business.name?.trim()) return 'Business name is required.';
    if (step === 1 && !/^@?[A-Za-z0-9._]{2,24}$/.test(cfg.tiktok.username || '')) return 'Enter a valid TikTok username.';
    return '';
  };

  $app.querySelector('#back').onclick = () => { collect(); wizard(cfg, step - 1); };
  const next = $app.querySelector('#next');
  if (next) next.onclick = () => { collect(); const e = check0(); if (e) return toast(e); wizard(cfg, step + 1); };
  const add = $app.querySelector('#addkw');
  if (add) add.onclick = () => { collect(); cfg.rules.keywords.push({ match: '', reply: '{nickname}, ', cooldownSec: 30 }); wizard(cfg, step); };
  $app.querySelectorAll('[data-delkw]').forEach((b) => (b.onclick = () => { collect(); cfg.rules.keywords.splice(Number(b.dataset.delkw), 1); wizard(cfg, step); }));
  const save = $app.querySelector('#save');
  if (save) save.onclick = async () => {
    save.disabled = true;
    try {
      const saved = isEdit ? await api(`/api/customers/${cfg.id}`, { method: 'PUT', body: cfg }) : await api('/api/customers', { method: 'POST', body: cfg });
      toast('Saved ✅');
      location.hash = `#/launch/${saved.id}`;
    } catch (err) { toast(err.message, 5000); save.disabled = false; }
  };
}

// ---------------- launch page: overlay pack + OBS + prompts + import + checklist
async function launchPage(id) {
  const [cfg, prompts, checklist] = await Promise.all([api(`/api/customers/${id}`), api(`/api/customers/${id}/muse`), api(`/api/customers/${id}/checklist`)]);
  $app.innerHTML = `
    <h1>${esc(cfg.business.name)} — workflow</h1>
    <p class="muted">Follow top to bottom. Step 2 makes the bot smart; step 4 is the stream-day routine.</p>

    <div class="card"><h2 style="margin-top:0">1. Overlay pack</h2>
      <div class="scenes">${SCENE_LIST.map((s) => `<div class="scene"><div class="thumb"><iframe src="${esc(sceneUrl(id, s.key))}" scrolling="no" tabindex="-1"></iframe></div><b>${s.name}</b><div class="row"><button class="btn ghost sm" data-copyurl="${esc(sceneUrl(id, s.key, true))}">Copy URL</button><a class="btn ghost sm" target="_blank" href="${esc(sceneUrl(id, s.key))}">Open</a></div></div>`).join('')}</div>
      <div class="row" style="margin-top:14px"><a class="btn" href="/api/customers/${esc(id)}/obs-scenes.json${token ? `?token=${encodeURIComponent(token)}` : ''}" download>⬇ OBS scenes (one-click import)</a><button class="btn ghost" id="test">Send test alert</button></div>
      <p class="muted">OBS: Scene Collection → Import → pick the file → set the Camera device once. TikTok LIVE Studio: add each URL above as a <b>Link</b> source (1080×1920).</p>
      ${cfg.submissions.url || cfg.submissions.email ? '' : '<div class="tip warn">No submission link yet: edit the setup → Automations → Submission page URL, so the QR code shows.</div>'}
    </div>

    <div class="card"><h2 style="margin-top:0">2. AI prompt pack</h2>
      <p class="muted">Paste into Meta AI, ChatGPT or Claude. Every prompt already has this customer's details in it.</p>
      ${prompts.map((p, i) => `
        <div style="margin:14px 0"><div class="row" style="justify-content:space-between"><b>${esc(p.title)}</b><span class="muted">${esc(p.when)}</span></div>
        <pre class="prompt">${esc(p.prompt)}</pre><button class="btn sm" data-copy="${i}">Copy prompt</button></div>`).join('')}
      <h2>Import replies</h2>
      <p class="muted">Paste the AI's answer to prompt #3 here. Lines look like <code>price, how much => {nickname}, it's in the pinned comment</code>.</p>
      <textarea id="importtxt" placeholder="Paste the AI output here"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn" id="imp-replace">Replace replies</button><button class="btn ghost" id="imp-append">Add to existing</button></div>
    </div>

    <div class="card"><h2 style="margin-top:0">3. Go-live checklist</h2>
      <pre class="prompt" style="max-height:none">${esc(checklist)}</pre>
      <div class="row"><button class="btn sm" id="copycl">Copy</button><button class="btn ghost sm" id="dlcl">Download .md</button></div>
    </div>

    <div class="card row" style="justify-content:space-between"><div><h2 style="margin:0">4. Run it</h2><span class="muted">${cfg.autoStart ? 'Auto-start is on: the bot is already watching for the LIVE.' : 'Start the bot before going live, or turn on auto-start.'}</span></div>
      <a class="btn" href="#/dashboard/${esc(id)}">Open dashboard →</a></div>`;

  $app.querySelectorAll('[data-copyurl]').forEach((b) => (b.onclick = () => copy(b.dataset.copyurl)));
  $app.querySelector('#test').onclick = async () => { await api(`/api/customers/${id}/test-alert`, { method: 'POST', body: {} }); toast('Test alert sent to the overlay'); };
  $app.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(prompts[b.dataset.copy].prompt)));
  $app.querySelector('#copycl').onclick = () => copy(checklist);
  $app.querySelector('#dlcl').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([checklist], { type: 'text/markdown' }));
    a.download = `${id}-live-checklist.md`; a.click();
  };
  const doImport = (mode) => async () => {
    try {
      const r = await api(`/api/customers/${id}/muse/import`, { method: 'POST', body: { text: $app.querySelector('#importtxt').value, mode } });
      toast(`Imported ${r.imported} replies — bot now has ${r.keywords.length}`);
      $app.querySelector('#importtxt').value = '';
    } catch (err) { toast(err.message, 6000); }
  };
  $app.querySelector('#imp-replace').onclick = doImport('replace');
  $app.querySelector('#imp-append').onclick = doImport('append');
}

// ---------------- live dashboard
async function dashboard(id) {
  const cfg = await api(`/api/customers/${id}`);
  $app.innerHTML = `
    <div class="row" style="justify-content:space-between">
      <div><h1>${esc(cfg.business.name)}</h1><span class="muted">@${esc(cfg.tiktok.username)}</span> <span class="pill" id="status">…</span> <span class="muted" id="detail"></span></div>
      <div class="row"><button class="btn" id="start">Start bot</button><button class="btn ghost" id="stop">Stop</button><a class="btn ghost" href="#/launch/${esc(id)}">Overlays & prompts</a></div>
    </div>
    <div class="card"><div class="stats" id="stats"></div>
      <div class="row" style="margin-top:12px"><button class="btn ghost sm" id="recap">Copy recap for prompt #6</button><button class="btn ghost sm" id="test">Test overlay</button></div></div>
    <div class="card"><h2 style="margin-top:0">On air</h2>
      <div class="row"><input id="nowName" placeholder="Artist" style="flex:1;min-width:160px"><input id="nowSong" placeholder="Song" style="flex:1;min-width:160px"><button class="btn" id="nowSet">Show "Now reviewing"</button><button class="btn ghost sm" id="nowClear">Hide</button></div>
      <label style="margin-top:12px">Stamp a score on screen</label>
      <div class="row">${[3, 4, 5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((n) => `<button class="btn ghost sm" data-score="${n}">${n}</button>`).join('')}</div>
    </div>
    ${cfg.rules.queue.enabled ? `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Song queue</h2>
        <div class="row"><button class="btn" id="qnext">▶ Next song</button><button class="btn ghost sm" id="qadd">+ Add manually</button><button class="btn ghost sm" id="qclear">Clear</button></div></div>
        <p id="qnow" class="muted">Nothing playing.</p><table id="qtable"></table></div>` : ''}
    <div class="card"><h2 style="margin-top:0">Live feed</h2><div class="feed" id="feed"><div class="muted">Events show here once the stream is connected.</div></div></div>`;

  const $feed = $app.querySelector('#feed');
  const line = (html) => { const d = document.createElement('div'); d.innerHTML = html; $feed.prepend(d); while ($feed.children.length > 300) $feed.lastChild.remove(); };
  const setStatus = (s) => { const p = $app.querySelector('#status'); p.textContent = s.status; p.className = `pill ${s.status}`; $app.querySelector('#detail').textContent = s.detail || ''; };

  const refresh = async () => {
    const b = await api(`/api/customers/${id}/bot`);
    setStatus(b);
    const s = b.stats || {};
    $app.querySelector('#stats').innerHTML = [['Peak viewers', s.peakViewers], ['Joins', s.joins], ['Chats', s.chats], ['Follows', s.follows], ['Shares', s.shares], ['Likes', s.likes], ['Gifts', s.gifts], ['Diamonds', s.diamonds]]
      .map(([k, v]) => `<div class="stat"><b>${esc(v ?? 0)}</b>${k}</div>`).join('');
    return b;
  };
  await refresh();
  const timer = setInterval(() => (location.hash.startsWith('#/dashboard/') ? refresh().catch(() => {}) : clearInterval(timer)), 5000);

  liveSource = new EventSource(`/api/customers/${id}/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`);
  liveSource.addEventListener('status', (e) => setStatus(JSON.parse(e.data)));
  liveSource.addEventListener('action', (e) => { const a = JSON.parse(e.data); line(`<b style="color:var(--accent2)">BOT ▸</b> ${esc(a.text)}`); });
  liveSource.addEventListener('event', (e) => {
    const ev = JSON.parse(e.data);
    const who = esc(ev.user?.nickname || ev.user?.uniqueId || '');
    if (ev.type === 'chat') line(`💬 <b>${who}</b>: ${esc(ev.comment)}`);
    else if (ev.type === 'gift' && (ev.giftType !== 1 || ev.repeatEnd)) line(`🎁 <b>${who}</b> ${esc(ev.repeatCount)}x ${esc(ev.giftName)}`);
    else if (ev.type === 'follow') line(`➕ <b>${who}</b> followed`);
    else if (ev.type === 'share') line(`↗️ <b>${who}</b> shared`);
  });

  const renderQueue = (q) => {
    const now = $app.querySelector('#qnow');
    if (!now) return;
    now.innerHTML = q.nowPlaying ? `🎧 Now reviewing: <b>${esc(q.nowPlaying.nickname)}</b> ${esc(q.nowPlaying.text)} ${q.nowPlaying.link ? `<a href="${esc(q.nowPlaying.link)}" target="_blank" rel="noopener">open link</a>` : ''}` : `Nothing playing · ${q.reviewed} reviewed so far`;
    $app.querySelector('#qtable').innerHTML = q.items.length
      ? `<tr><th>#</th><th>Who</th><th>Song</th><th>Boost 💎</th><th></th></tr>` + q.items.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.nickname)}</td><td>${esc(x.text)}</td><td>${x.boost || ''}</td><td><button class="btn ghost sm" data-qdel="${esc(x.id)}">✕</button></td></tr>`).join('')
      : '<tr><td class="muted">Queue is empty.</td></tr>';
    $app.querySelectorAll('[data-qdel]').forEach((b) => (b.onclick = async () => renderQueue(await api(`/api/customers/${id}/queue/${b.dataset.qdel}`, { method: 'DELETE' }))));
  };
  liveSource.addEventListener('queue', (e) => { const q = JSON.parse(e.data); if (q.nowPlaying) { $app.querySelector('#nowName').value = q.nowPlaying.nickname; $app.querySelector('#nowSong').value = q.nowPlaying.text || ''; } });
  const setNow = async (nickname, text) => { await api(`/api/customers/${id}/queue/now`, { method: 'POST', body: { nickname, text } }); toast(nickname ? 'On screen ✅' : 'Hidden'); };
  $app.querySelector('#nowSet').onclick = () => { const n = $app.querySelector('#nowName').value.trim(); if (!n) return toast('Type the artist first'); setNow(n, $app.querySelector('#nowSong').value.trim()); };
  $app.querySelector('#nowName').onkeydown = $app.querySelector('#nowSong').onkeydown = (e) => e.key === 'Enter' && $app.querySelector('#nowSet').click();
  $app.querySelector('#nowClear').onclick = () => setNow('', '');
  $app.querySelectorAll('[data-score]').forEach((b) => (b.onclick = () => api(`/api/customers/${id}/score`, { method: 'POST', body: { score: Number(b.dataset.score) } })));
  if (cfg.rules.queue.enabled) {
    renderQueue(await api(`/api/customers/${id}/queue`));
    liveSource.addEventListener('queue', (e) => renderQueue(JSON.parse(e.data)));
    $app.querySelector('#qnext').onclick = async () => renderQueue(await api(`/api/customers/${id}/queue/next`, { method: 'POST' }));
    $app.querySelector('#qclear').onclick = async () => { if (confirm('Clear the whole queue?')) renderQueue(await api(`/api/customers/${id}/queue/clear`, { method: 'POST' })); };
    $app.querySelector('#qadd').onclick = async () => {
      const nickname = prompt('Artist / viewer name:'); if (!nickname) return;
      const text = prompt('Song (optional):') || '';
      await api(`/api/customers/${id}/queue/add`, { method: 'POST', body: { nickname, text } }).catch((e) => toast(e.message));
      renderQueue(await api(`/api/customers/${id}/queue`));
    };
  }

  $app.querySelector('#start').onclick = async () => { setStatus(await api(`/api/customers/${id}/bot/start`, { method: 'POST' })); toast('Bot started — it will wait for the LIVE'); };
  $app.querySelector('#stop').onclick = async () => { setStatus(await api(`/api/customers/${id}/bot/stop`, { method: 'POST' })); };
  $app.querySelector('#recap').onclick = async () => copy((await refresh()).recap || 'No session yet.');
  $app.querySelector('#test').onclick = async () => { await api(`/api/customers/${id}/test-alert`, { method: 'POST', body: {} }); toast('Sent'); };
}

// Boot last so every const above is initialized before the first render.
window.addEventListener('hashchange', route);
route();
