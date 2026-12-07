// Normalizes a customer config: fills defaults, trims strings, clamps numbers, drops junk.
// Every config that touches the bot goes through normalize() first, so the bot never sees bad input.

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, def, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const bool = (v, def) => (typeof v === 'boolean' ? v : def);
const list = (v, max = 50) => (Array.isArray(v) ? v.slice(0, max) : []);

export const DEFAULT_RULES = {
  welcome: { enabled: true, template: 'Welcome in, {nickname}! 👋', cooldownSec: 2 },
  follow: { enabled: true, template: 'Thanks for the follow, {nickname}! 🔥', cooldownSec: 0 },
  share: { enabled: true, template: '{nickname} shared the LIVE — legend 🙌', cooldownSec: 10 },
  likeMilestone: { enabled: true, every: 1000, template: '{total} likes! Keep tapping ❤️' },
  gift: { enabled: true, template: '{nickname} sent {count}x {gift}! Thank you 🙏', bigGiftDiamonds: 100 },
  queue: {
    enabled: false,
    command: '!submit',
    maxPerUser: 1,
    skipDiamonds: 99,
    addedTemplate: '{nickname} is in the queue at #{position} 🎧',
    boostTemplate: '{nickname} skipped the line → now #{position} 🚀',
  },
  keywords: [
    { match: 'price, how much, cost', reply: '{nickname}, pricing is in the pinned comment 📌', cooldownSec: 30 },
    { match: 'link, where to buy, website', reply: '{nickname}, the link is in our bio 🔗', cooldownSec: 30 },
  ],
};

export function normalize(input = {}) {
  const b = input.business || {};
  const t = input.tiktok || {};
  const s = input.stream || {};
  const r = input.rules || {};
  const n = input.notify || {};
  const o = input.output || {};
  const q = r.queue || {};
  const br = input.brand || {};
  const sub = input.submissions || {};
  const subUrl = str(sub.url, 200);
  const subEmail = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(str(sub.email, 120)) ? str(sub.email, 120).toLowerCase() : '';

  const rule = (key, extra = {}) => {
    const src = r[key] || {};
    const def = DEFAULT_RULES[key];
    return {
      enabled: bool(src.enabled, def.enabled),
      template: str(src.template, 200) || def.template,
      cooldownSec: num(src.cooldownSec, def.cooldownSec ?? 0, 0, 3600),
      ...extra,
    };
  };

  return {
    id: str(input.id, 64),
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    business: {
      name: str(b.name, 120),
      niche: str(b.niche, 200),
      offer: str(b.offer, 500),
      audience: str(b.audience, 300),
      tone: str(b.tone, 100) || 'friendly, high-energy, real',
      cta: str(b.cta, 200),
      faqs: str(b.faqs, 2000),
    },
    tiktok: {
      username: str(t.username, 60).replace(/^@/, ''),
      liveAccess: bool(t.liveAccess, false),
      shopEnabled: bool(t.shopEnabled, false),
    },
    stream: {
      software: ['live-studio', 'obs', 'phone'].includes(s.software) ? s.software : 'live-studio',
      format: ['shopping', 'qa', 'music', 'review', 'gaming', 'talk'].includes(s.format) ? s.format : 'talk',
      lengthMin: num(s.lengthMin, 60, 15, 480),
      days: list(s.days, 7).filter((d) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(d)),
      startTime: /^\d{2}:\d{2}$/.test(s.startTime) ? s.startTime : '19:00',
      timezone: str(s.timezone, 60) || 'America/Chicago',
      aiHost: bool(s.aiHost, false),
    },
    rules: {
      welcome: rule('welcome'),
      follow: rule('follow'),
      share: rule('share'),
      likeMilestone: {
        enabled: bool(r.likeMilestone?.enabled, true),
        every: num(r.likeMilestone?.every, 1000, 50, 1_000_000),
        template: str(r.likeMilestone?.template, 200) || DEFAULT_RULES.likeMilestone.template,
      },
      gift: {
        enabled: bool(r.gift?.enabled, true),
        template: str(r.gift?.template, 200) || DEFAULT_RULES.gift.template,
        bigGiftDiamonds: num(r.gift?.bigGiftDiamonds, 100, 1, 1_000_000),
      },
      queue: {
        enabled: bool(q.enabled, DEFAULT_RULES.queue.enabled),
        command: (str(q.command, 30) || DEFAULT_RULES.queue.command).toLowerCase(),
        maxPerUser: num(q.maxPerUser, 1, 1, 10),
        skipDiamonds: num(q.skipDiamonds, 99, 1, 1_000_000),
        addedTemplate: str(q.addedTemplate, 200) || DEFAULT_RULES.queue.addedTemplate,
        boostTemplate: str(q.boostTemplate, 200) || DEFAULT_RULES.queue.boostTemplate,
      },
      keywords: (Array.isArray(r.keywords) ? r.keywords : DEFAULT_RULES.keywords)
        .slice(0, 50)
        .map((k) => ({ match: str(k?.match, 300), reply: str(k?.reply, 200), cooldownSec: num(k?.cooldownSec, 30, 0, 3600) }))
        .filter((k) => k.match && k.reply),
    },
    notify: {
      discordWebhook: /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//.test(str(n.discordWebhook, 300)) ? str(n.discordWebhook, 300) : '',
      onLive: bool(n.onLive, true),
      onBigGift: bool(n.onBigGift, true),
      onDisconnect: bool(n.onDisconnect, true),
    },
    output: {
      overlay: bool(o.overlay, true),
      tts: bool(o.tts, false),
      chatReplies: bool(o.chatReplies, false),
    },
    submissions: {
      platform: ['email', 'nero', 'muse', 'other', 'none'].includes(sub.platform) ? sub.platform : 'none',
      url: sub.platform === 'email' ? '' : /^https:\/\/[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(subUrl) ? subUrl : '',
      email: subEmail,
      label: sub.platform === 'email' ? subEmail : (str(sub.label, 60).replace(/^https?:\/\/(www\.)?/, '') || subUrl.replace(/^https?:\/\/(www\.)?/, '')),
      tiers: str(sub.tiers, 200),
    },
    brand: {
      logoUrl: /^(\/brands\/[\w.-]+|https:\/\/\S+)$/.test(str(br.logoUrl, 500)) ? str(br.logoUrl, 500) : '',
      accent: /^#[0-9a-fA-F]{6}$/.test(str(br.accent, 7)) ? str(br.accent, 7) : '#fe2c55',
      tagline: str(br.tagline, 120),
      theme: ['chrome-crown', 'gold', 'neon'].includes(br.theme) ? br.theme : 'neon',
      showName: str(br.showName, 40),
    },
    autoStart: bool(input.autoStart, false),
  };
}

export function validate(cfg) {
  const errors = [];
  if (!cfg.business.name) errors.push('business.name is required');
  if (!/^[A-Za-z0-9._]{2,24}$/.test(cfg.tiktok.username)) errors.push('tiktok.username must be a valid TikTok handle');
  return errors;
}
