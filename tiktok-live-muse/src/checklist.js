// Go-live checklist as markdown: the customer-facing "do this, then this" document.

const SOFTWARE = {
  'live-studio': [
    'Install TikTok LIVE Studio on the streaming PC and sign in with the TikTok account.',
    'Add your camera and mic as sources. Do a 2-minute private test and listen back.',
    'Add a "Link" / web source pointing to the overlay URL below (1080x1920 for vertical).',
  ],
  obs: [
    'Install OBS Studio. In TikTok LIVE Center/Studio, get your Server URL + Stream Key (only shown to accounts with that access).',
    'OBS → Settings → Stream → Service: Custom, paste Server URL + Stream Key. Set canvas to 1080x1920.',
    'Add a Browser Source with the overlay URL below, width 1080, height 1920.',
  ],
  phone: [
    'Phone streaming cannot show a browser overlay. Turn on TTS (spoken alerts) or keep the dashboard open on a second screen.',
    'Mount the phone vertically, plug it in, and turn on Do Not Disturb.',
  ],
};

export function checklistMarkdown(cfg, baseUrl) {
  const s = cfg.stream;
  const overlay = `${baseUrl}/overlay/${cfg.id}`;
  const dash = `${baseUrl}/#/dashboard/${cfg.id}`;
  const days = s.days.length ? s.days.map((d) => d[0].toUpperCase() + d.slice(1)).join(', ') : 'not scheduled yet';
  const lines = [
    `# TikTok LIVE Autopilot — ${cfg.business.name}`,
    '',
    `Account: @${cfg.tiktok.username} · Schedule: ${days} at ${s.startTime} (${s.timezone}) · ${s.lengthMin} min`,
    '',
    '## One-time setup',
    `- [ ] Confirm LIVE access in the TikTok app (Profile → + → LIVE). Eligibility rules (age, followers, region) change — check the app, not a blog.${cfg.tiktok.liveAccess ? ' ✅ confirmed' : ''}`,
    ...(SOFTWARE[s.software] || []).map((x) => `- [ ] ${x}`),
    `- [ ] Overlay URL: ${overlay}`,
    cfg.submissions?.url ? `- [ ] Submission link on screen + in bio: ${cfg.submissions.url}` : '- [ ] Add the Nero/Muse submission link in the wizard (Alerts step) so the QR code shows.',
    '- [ ] OBS: Scene Collection → Import → the obs-scenes.json from the launch page. LIVE Studio: add the 4 scene URLs as Link sources.',
    '- [ ] Run prompt #3 (Auto-reply pack) in Meta AI / ChatGPT / Claude, paste the result into "Import replies".',
    cfg.notify.discordWebhook ? '- [x] Discord alerts connected.' : '- [ ] Optional: add a Discord webhook so you get pinged on go-live, big gifts and disconnects.',
    cfg.autoStart ? '- [x] Auto-start on: the bot waits for you to go live and connects by itself.' : '- [ ] Turn on Auto-start so the bot connects without you touching it.',
    '',
    '## Every stream (T-minus)',
    '- [ ] T-24h: prompt #5 → post the promo videos.',
    '- [ ] T-2h: prompts #1, #2, #4 → load the script on your phone, pick the title + pinned comment.',
    '- [ ] T-10m: open the streaming app on the "Starting Soon" scene, open your Nero session, check camera/mic, send a test alert.',
    '- [ ] During: switch to "LIVE Review". For each song type the artist into "Now reviewing", review, hit a score (1–10) — it stamps on screen.',
    '- [ ] T-0: go live. The bot connects on its own (watch the dashboard turn green).',
    ...(cfg.rules.queue?.enabled ? [`- [ ] Pin: "Submit your song: type ${cfg.rules.queue.command} artist - song. ${cfg.rules.queue.skipDiamonds}+ diamond gift = skip the line."`, '- [ ] Run the queue from the dashboard: hit "Next song" — the overlay shows who is being reviewed.'] : []),
    '- [ ] Pin the comment. Read the run-of-show. Let the bot handle welcomes, thank-yous and FAQ replies.',
    '- [ ] End on the "Ending" scene. Dashboard → "Copy recap" → prompt #6 → post the thank-you.',
    '',
    '## Rules that keep the account safe',
    '- Follow TikTok Community Guidelines and LIVE rules. Do not fake engagement, viewers or gifts.',
    '- If an AI voice/avatar hosts, disclose it on screen. Check TikTok\'s current rules before using AI voices on TikTok Shop streams.',
    '- Chat auto-replies (posting into TikTok chat) are OFF by default: they need a TikTok session cookie and can get the account flagged if overused.',
    '',
    `Dashboard: ${dash}`,
  ];
  return lines.join('\n');
}
