// Pure rules engine: (event, config, state) -> actions. No I/O, so it is fully unit-testable.
// Actions: { type: 'overlay' | 'tts' | 'chat' | 'discord', text, kind }

export function render(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '').toString());
}

export function createState() {
  return { cooldowns: new Map(), likeTotal: 0, lastLikeMilestone: 0, stats: { chats: 0, gifts: 0, diamonds: 0, follows: 0, shares: 0, joins: 0, peakViewers: 0 } };
}

// Returns true if the key is still cooling down; otherwise arms it and returns false.
function cooling(state, key, sec, now) {
  if (!sec) return false;
  const until = state.cooldowns.get(key) || 0;
  if (now < until) return true;
  state.cooldowns.set(key, now + sec * 1000);
  return false;
}

function fanout(cfg, text, kind, { chat = false } = {}) {
  const out = [];
  if (cfg.output.overlay) out.push({ type: 'overlay', text, kind });
  if (cfg.output.tts) out.push({ type: 'tts', text, kind });
  if (chat && cfg.output.chatReplies) out.push({ type: 'chat', text, kind });
  return out;
}

const keywordList = (match) => match.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export function evaluate(event, cfg, state, now = Date.now()) {
  const R = cfg.rules;
  const user = event.user || {};
  const nickname = user.nickname || user.uniqueId || 'friend';
  const vars = { nickname, username: user.uniqueId || '', submit: (cfg.submissions?.platform === 'email' && cfg.submissions.email ? `email it to ${cfg.submissions.email}` : '') || cfg.submissions?.label || cfg.submissions?.url || (cfg.rules.queue?.enabled ? `type ${cfg.rules.queue.command} artist - song` : 'the link in bio') };
  const actions = [];

  switch (event.type) {
    case 'chat': {
      state.stats.chats++;
      const text = (event.comment || '').toLowerCase();
      const Q = R.queue;
      if (Q?.enabled && user.uniqueId && text.trim().startsWith(Q.command)) {
        // Queue position depends on queue state, so the bot/server resolves it and renders Q.addedTemplate.
        actions.push({ type: 'queueAdd', entry: { uniqueId: user.uniqueId, nickname, text: (event.comment || '').trim().slice(Q.command.length).trim() } });
        break; // a submission is not also a keyword question
      }
      for (const [i, k] of R.keywords.entries()) {
        if (!keywordList(k.match).some((w) => text.includes(w))) continue;
        if (cooling(state, `kw:${i}`, k.cooldownSec, now)) break;
        actions.push(...fanout(cfg, render(k.reply, vars), 'keyword', { chat: true }));
        break; // first matching keyword wins: one reply per comment
      }
      break;
    }
    case 'member': {
      state.stats.joins++;
      if (R.welcome.enabled && !cooling(state, 'welcome', R.welcome.cooldownSec, now)) {
        actions.push(...fanout(cfg, render(R.welcome.template, vars), 'welcome'));
      }
      break;
    }
    case 'follow': {
      state.stats.follows++;
      if (R.follow.enabled && !cooling(state, `follow:${user.uniqueId}`, Math.max(R.follow.cooldownSec, 3600), now)) {
        actions.push(...fanout(cfg, render(R.follow.template, vars), 'follow'));
      }
      break;
    }
    case 'share': {
      state.stats.shares++;
      if (R.share.enabled && !cooling(state, `share:${user.uniqueId}`, R.share.cooldownSec, now)) {
        actions.push(...fanout(cfg, render(R.share.template, vars), 'share'));
      }
      break;
    }
    case 'like': {
      state.likeTotal = Math.max(state.likeTotal, Number(event.totalLikeCount) || state.likeTotal + (Number(event.likeCount) || 0));
      const m = R.likeMilestone;
      if (m.enabled) {
        const reached = Math.floor(state.likeTotal / m.every) * m.every;
        if (reached > state.lastLikeMilestone && reached > 0) {
          state.lastLikeMilestone = reached;
          actions.push(...fanout(cfg, render(m.template, { ...vars, total: reached.toLocaleString('en-US') }), 'likes'));
        }
      }
      break;
    }
    case 'gift': {
      // Streakable gifts (giftType 1) fire repeatedly; only act when the streak ends.
      if (event.giftType === 1 && !event.repeatEnd) break;
      const count = Number(event.repeatCount) || 1;
      const diamonds = (Number(event.diamondCount) || 0) * count;
      state.stats.gifts += count;
      state.stats.diamonds += diamonds;
      if (R.gift.enabled) {
        const text = render(R.gift.template, { ...vars, count, gift: event.giftName || 'a gift', diamonds });
        actions.push(...fanout(cfg, text, 'gift'));
        if (R.queue?.enabled && diamonds >= R.queue.skipDiamonds && user.uniqueId) {
          actions.push({ type: 'queueBoost', uniqueId: user.uniqueId, nickname, diamonds });
        }
        if (diamonds >= R.gift.bigGiftDiamonds && cfg.notify.onBigGift) {
          actions.push({ type: 'discord', text: `💎 Big gift on @${cfg.tiktok.username}: ${nickname} sent ${count}x ${event.giftName || 'gift'} (${diamonds} diamonds)`, kind: 'bigGift' });
        }
      }
      break;
    }
    case 'roomUser': {
      state.stats.peakViewers = Math.max(state.stats.peakViewers, Number(event.viewerCount) || 0);
      break;
    }
    default:
      break;
  }
  return actions;
}
