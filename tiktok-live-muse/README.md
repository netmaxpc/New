# LIVE Autopilot (NetMaxPC)

One-click TikTok LIVE setup for music-review hosts who take submissions by **email**, on **Nero** (nero.fan) or **Muse**, or in TikTok chat.
Nero/Muse handle the paid queue and payouts. This app handles everything else on the stream:

1. **Branded overlay pack** (1080×1920): Starting Soon (countdown), LIVE Review (Now Reviewing plate, logo, submit QR card, alerts, 1–10 score stamp), Be Right Back, Ending. Two styles: `chrome-crown` (premium) and `neon`.
2. **One-click OBS import**: a scene collection with all 4 scenes, camera, mic and desktop audio already wired. TikTok LIVE Studio users paste the 4 URLs as Link sources.
3. **Live bot**: connects by itself when the account goes live. Welcomes, follow/share/gift thank-yous, like milestones, and keyword replies like "how do I submit" → "submit at nero.fan/…". Discord alerts and a recap at the end.
3b. **Email submissions**: a QR opens a pre-filled email; new emails to the submission inbox drop into the on-screen queue (Gmail app password, `SUBMIT_IMAP_*` in `.env`).
4. **Dashboard**: type the artist → "Now reviewing" shows on screen; tap a score → it stamps on screen.
5. **AI prompt pack** (Meta AI / ChatGPT / Claude): run-of-show, hooks, auto-replies (import straight into the bot), titles, promo posts, scoring framework, recap.

## One click (Windows streaming PC)
Double-click **`SETUP-PLZ-PETEY.bat`**. It installs, confirms the TikTok username (Plz_petey), asks for the Gmail app password for plzplaythis@gmail.com, builds the setup, adds itself to Windows startup, starts the server and opens the overlay page.
On that page: **⬇ OBS scenes** → OBS → Scene Collection → Import → pick the camera once. Done.
Logo: put it at `public/brands/plz-petey.png` (kept out of git; a chrome crown shows until it's there).

After that, `start-windows.bat` (auto-runs at boot) is the only thing that ever runs.

## Nero brand kit
`npm run brand-kit -- <customerId> [chrome-crown|gold]` renders the Nero avatar, banner, TikTok/IG announcement graphics and QR code into `data/brandkit/<id>/` (needs Playwright; run it on your machine, not the customer's).
PLZ Petey's full Nero setup with all the copy written: `examples/plz-petey-submissions-setup.md`.

## Run it anywhere else
```bash
npm install
cp .env.example .env
npm test                    # 21 tests, no network needed
npm run seed:plz-petey -- <tiktok_handle> nero.fan/<nero_name>
npm start                   # http://localhost:3777
```

## Verify it worked
1. `curl localhost:3777/api/health` returns `{"ok":true,...}`.
2. Launch page → **Send test alert**. The alert appears in the overlay preview and in OBS/LIVE Studio.
3. Dashboard → **Start bot**. Status goes to `waiting`. When the account goes live it turns `live` within about a minute, and Discord gets "is LIVE".
4. Dashboard → type an artist → **Show "Now reviewing"** → tap **8.5**. Both appear on the LIVE Review scene.
5. From a second account type "how do i submit" in LIVE chat → the overlay answers with the Nero link.

## Files
```
src/server.js       API, SSE, overlay hosting, bot manager, auto-resume on boot
src/bot.js          TikTok LIVE connection, wait-for-live, reconnect w/ backoff (5s → 5min), chat throttle
src/rules.js        pure rules engine (cooldowns, gift streaks, milestones, queue triggers)
src/queue.js        now-reviewing state + optional free chat queue (!submit)
src/obs.js          OBS scene collection generator
src/museprompts.js  Meta Muse prompt pack + auto-reply importer
src/checklist.js    customer-facing go-live checklist (markdown)
src/notify.js       Discord webhook w/ retry + 429 handling
src/inbox.js        email submissions -> queue (IMAP poll, backoff, de-dupe by Message-ID)
public/             wizard/dashboard (no build step) + overlay.html (all 4 scenes)
data/               customers/, queues/, logs/<id>/<date>.jsonl (gitignored)
```

## Limits to tell customers
- TikTok LIVE events come from `tiktok-live-connector`, an **unofficial** library. TikTok changes can break it. When that happens, `npm update tiktok-live-connector` usually fixes it. An `EULER_API_KEY` makes connections more reliable.
- Posting replies **into TikTok chat** is off by default. It needs the account's session cookie, which gets sent to a third-party signing service, and heavy use can get the account flagged. The overlay and TTS do the same job with no account risk.
- AI-voiced or avatar hosts must be disclosed on screen. Check TikTok's current rules before using AI voices on TikTok Shop streams.
