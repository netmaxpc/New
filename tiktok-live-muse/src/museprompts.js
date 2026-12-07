// Builds the copy-paste AI prompt pack (works in Meta AI, ChatGPT, Claude).
// The AI writes -> customer pastes -> this app runs it live.
// Prompt 3 outputs "keywords => reply" lines that the wizard imports straight into the bot's keyword rules.

const FORMAT_LABEL = {
  shopping: 'a live shopping stream selling products',
  qa: 'a live Q&A / consultation stream',
  music: 'a live music performance stream',
  review: 'a live music review stream where viewers submit songs and the host reviews them on air',
  gaming: 'a live gaming stream',
  talk: 'a live talk / community stream',
};

export function musePromptPack(cfg) {
  const b = cfg.business;
  const s = cfg.stream;
  const who = `${b.name}${b.niche ? ` (${b.niche})` : ''}`;
  const ctx = [
    `Business: ${who}`,
    b.offer && `What we sell / promote: ${b.offer}`,
    b.audience && `Audience: ${b.audience}`,
    `Tone: ${b.tone}`,
    b.cta && `Main call to action: ${b.cta}`,
    `TikTok: @${cfg.tiktok.username}`,
    `Stream type: ${FORMAT_LABEL[s.format]}, about ${s.lengthMin} minutes`,
    cfg.submissions?.url && `Artists submit songs at ${cfg.submissions.label || cfg.submissions.url} (${cfg.submissions.platform === 'nero' ? 'Nero' : cfg.submissions.platform === 'muse' ? 'Muse' : 'submission page'}): free line plus paid skip-the-line tiers${cfg.submissions.tiers ? ` (${cfg.submissions.tiers})` : ''}. Push that link and the on-screen QR code, never invent prices.`,
    cfg.rules.queue?.enabled && `Viewers submit songs by typing "${cfg.rules.queue.command} artist - song" in chat. Gifts worth ${cfg.rules.queue.skipDiamonds}+ diamonds skip the line.`,
    s.aiHost && 'The stream uses an AI-assisted host, so every script must keep an on-screen "AI-assisted" disclosure.',
  ].filter(Boolean).join('\n');

  const prompts = [
    {
      id: 'run-of-show',
      title: '1. Run-of-show script',
      when: 'Once per stream, the day before',
      prompt: `${ctx}\n\nWrite a ${s.lengthMin}-minute TikTok LIVE run-of-show. Break it into blocks of 5–10 minutes. For each block give: the time range, the goal, exactly what the host says (short spoken lines, not paragraphs), and one viewer-engagement prompt (a question, a poll, a "type X in chat"). Repeat the call to action every 10 minutes. Re-hook new viewers at the top of every block because people join mid-stream. No placeholders — use the real business details above. Output plain text I can read off a phone.`,
    },
    {
      id: 'hooks',
      title: '2. Opening hooks',
      when: 'Once per stream',
      prompt: `${ctx}\n\nWrite 10 opening lines for the first 15 seconds of this TikTok LIVE. Each under 15 words, spoken out loud, built to stop the scroll and make someone stay. Mix curiosity, a bold claim we can back up, and a direct question. Number them.`,
    },
    {
      id: 'auto-replies',
      title: '3. Auto-reply pack (import into the bot)',
      when: 'Once at setup, then whenever offers change',
      prompt: `${ctx}\n${b.faqs ? `\nKnown customer questions:\n${b.faqs}\n` : ''}\nViewers on TikTok LIVE type short, messy comments. Write 12 auto-replies for the most common things they will type. Output ONLY lines in this exact format, nothing else:\nkeyword1, keyword2, keyword3 => reply text\n\nRules: keywords are lowercase words or short phrases a viewer would actually type (include slang and misspellings). Replies are under 120 characters, start with {nickname}, and match our tone. Do not invent prices, discounts or policies that are not in the business details above — point to the pinned comment or bio instead.`,
    },
    {
      id: 'pinned',
      title: '4. Title + pinned comment',
      when: 'Once per stream',
      prompt: `${ctx}\n\nGive me 5 TikTok LIVE titles (under 32 characters each) and 3 pinned-comment options (under 150 characters each) that tell new viewers what they get by staying and what to do next.`,
    },
    ...(s.format === 'review' ? [{
      id: 'review-framework',
      title: '4b. Review scoring framework',
      when: 'Once at setup',
      prompt: `${ctx}\n\nBuild me a fast, repeatable framework for reviewing songs live in about 3–4 minutes each. Give: 5 scoring categories with what each one means in one line, a 1–10 scale description, 10 honest-but-constructive phrases for when a song is not there yet, 10 hype phrases for when it is, and a 20-second closing line that tells the artist what to fix next and pushes viewers to follow them. Keep it in my voice.`,
    }] : []),
    {
      id: 'promo',
      title: '5. Pre-LIVE promo posts',
      when: '24 hours and 1 hour before going live',
      prompt: `${ctx}\n\nThe next LIVE is on ${s.days.length ? s.days.join('/') : 'our next stream day'} at ${s.startTime} (${s.timezone}). Write: (a) 3 short TikTok video scripts (15–20 seconds, hook + reason to show up + time), (b) 1 Instagram/Facebook Story text, (c) 1 text post for Threads. Include the exact day and time. Keep each script shootable on a phone in one take.`,
    },
    {
      id: 'recap',
      title: '6. Post-LIVE recap (paste the stats from the dashboard)',
      when: 'Right after each stream',
      prompt: `${ctx}\n\nHere are the stats from tonight's TikTok LIVE (pasted from my dashboard):\n[PASTE STATS FROM THE "COPY RECAP" BUTTON]\n\nGive me: 3 things that worked, 2 things to change next stream, and a 2-sentence thank-you post for my audience. Be direct.`,
    },
  ];
  return prompts;
}

// Parses Muse output lines "a, b, c => reply" into keyword rules. Ignores anything else the AI adds.
export function parseAutoReplies(text, cooldownSec = 30) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .map((l) => {
      const i = l.indexOf('=>');
      if (i < 1) return null;
      const match = l.slice(0, i).replace(/["`]/g, '').trim().toLowerCase();
      const reply = l.slice(i + 2).replace(/^["`\s]+|["`\s]+$/g, '').trim();
      return match && reply ? { match, reply: reply.slice(0, 200), cooldownSec } : null;
    })
    .filter(Boolean)
    .slice(0, 50);
}
