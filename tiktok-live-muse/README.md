# LIVE Autopilot (NetMaxPC)

Guided setup wizard + live bot that runs a customer's TikTok LIVE, with **Meta Muse** writing the content.

**How the pieces fit:** Meta Muse has no TikTok connector, so it can't touch the stream. The app handles that split:
1. **Wizard** collects the customer's business, account, schedule and automation rules (6 steps).
2. **Muse prompt pack** builds 6–7 copy-paste prompts already filled in with that customer's details (run-of-show, hooks, auto-reply pack, titles/pinned comment, promo posts, recap, plus a review-scoring framework for music review shows).
3. **Import from Muse** reads Muse's auto-reply output (`keywords => reply` lines) straight into the bot.
4. **Live bot** watches the account, connects by itself when the LIVE starts, and handles welcomes, follow/share/gift thank-yous, like milestones, keyword replies, a **song submission queue**, and Discord alerts.
5. **Overlay** is a transparent browser source for TikTok LIVE Studio/OBS that shows alerts, the customer's logo, and "Now reviewing", with optional text-to-speech.

## Run it

```bash
npm install
cp .env.example .env        # set ADMIN_TOKEN if it is reachable from anywhere other than localhost
npm test                    # 17 tests, no network needed
npm start                   # http://localhost:3777
```

Windows streaming PC: double-click `start-windows.bat`. It installs, opens the browser, and restarts the server if it crashes. For start-on-boot, put a shortcut to it in `shell:startup`.

VPS / always-on: `npx pm2 start src/server.js --name live-autopilot && npx pm2 save && npx pm2 startup`.

## First customer: PLZ Petey

```bash
npm run seed:plz-petey -- <his_tiktok_handle>
npm start
```
Then open the `launch` URL it prints. This is a music review stream: `!submit artist - song` in chat puts a viewer in the queue, 99+ diamond gifts skip the line, and the "Next song" button on the dashboard updates the "Now reviewing" banner on stream. The overlay uses his logo (`public/brands/plz-petey.png`) and chrome accent.

## Verify it worked
1. `curl localhost:3777/api/health` returns `{"ok":true,...}`.
2. Launch page → **Send test alert**. The alert appears in the overlay preview and in OBS/LIVE Studio.
3. Dashboard → **Start bot**. Status goes to `waiting`. When the account goes live it turns `live` within about a minute, and Discord gets "is LIVE".
4. Type `!submit test - song` from a second account. It shows up in the dashboard queue and the overlay says "#1".

## Files
```
src/server.js       API, SSE, overlay hosting, bot manager, auto-resume on boot
src/bot.js          TikTok LIVE connection, wait-for-live, reconnect w/ backoff (5s → 5min), chat throttle
src/rules.js        pure rules engine (cooldowns, gift streaks, milestones, queue triggers)
src/queue.js        persisted song queue (gift boosts, per-user limits)
src/museprompts.js  Meta Muse prompt pack + auto-reply importer
src/checklist.js    customer-facing go-live checklist (markdown)
src/notify.js       Discord webhook w/ retry + 429 handling
public/             wizard/dashboard (no build step) + overlay.html
data/               customers/, queues/, logs/<id>/<date>.jsonl (gitignored)
```

## Limits to tell customers
- TikTok LIVE events come from `tiktok-live-connector`, an **unofficial** library. TikTok changes can break it. When that happens, `npm update tiktok-live-connector` usually fixes it. An `EULER_API_KEY` makes connections more reliable.
- Posting replies **into TikTok chat** is off by default. It needs the account's session cookie, which gets sent to a third-party signing service, and heavy use can get the account flagged. The overlay and TTS do the same job with no account risk.
- AI-voiced or avatar hosts must be disclosed on screen. Check TikTok's current rules before using AI voices on TikTok Shop streams.
