# PLZ Petey: song submissions + branding

**Right now: submissions go to plzplaythis@gmail.com.** Nero is optional later (section B).

## A. Email submissions (active now)
- Every scene and graphic shows **EMAIL YOUR SONG · plzplaythis@gmail.com** plus a QR code. Scanning it opens a pre-filled email: `Artist / Song / Link / TikTok @`. The QR has been checked and decodes correctly.
- The bot answers "how do I submit" with the email address. `!submit artist - song` in chat still works too, and both land in the same queue.
- **Auto-queue (one-time, 2 minutes, on his Google account):**
  1. Sign in to plzplaythis@gmail.com → myaccount.google.com → **Security** → turn on **2-Step Verification**.
  2. Search "App passwords" in the account → create one named `LIVE Autopilot` → copy the 16 letters.
  3. Paste it when `SETUP-PLZ-PETEY.bat` asks (or put `SUBMIT_IMAP_USER` / `SUBMIT_IMAP_PASS` in `.env`).
  From then on, every new email shows up in the dashboard queue within ~30 seconds, with "📩 Name is in the queue at #N" on screen. The app marks the email as read. It never deletes or replies.
- If he'd rather not connect Gmail: leave it blank and type each artist into the dashboard "Now reviewing" box as he goes.

**Pinned LIVE comment:** `Get your song reviewed 👉 email plzplaythis@gmail.com (scan the QR) · artist, song + link 👑`
**Day-before post:** `Live song reviews tomorrow 👑 Indie artists: email your track to plzplaythis@gmail.com (artist, song, link) and get in early. Not just a review, it's a movement.`
**On stream (every ~10 min):** `Want your song reviewed? Scan the QR or email plzplaythis@gmail.com: artist, song, and a link. Gifts move you up the line.`

---

# B. Later: Nero (paid skip-the-line)

Graphics: `data/brandkit/plz-petey/chrome-crown/` or `/gold/` (regenerate any time: `npm run brand-kit -- <customerId> gold`).
**Before posting anything, confirm 2 things:** the Nero handle he actually claims, and his real stream days/time.
The graphics currently say **nero.fan/plzpetey** and **THU & SAT 8PM CT**. If either changes, update the setup and rerun the brand kit so the QR codes and dates match.

## 1. Create the account (Clay + Petey together, his phone/email)
1. Go to **nero.fan** → sign up as a creator/host.
2. Claim the handle **`plzpetey`**. Checked: it's unclaimed right now, it's easy to say on stream ("nero dot fan slash P-L-Z Petey"), and every overlay already points to it.
   Fallback: `plz_petey` (matches his TikTok exactly, but the underscore is harder to say out loud).
3. Connect payouts with **Stripe Connect** (his legal name, bank, SSN/EIN). This has to be him; you can't do it for him.
   Nero's standard split is 80% to him, 20% to Nero, no monthly fee. Confirm the terms on his account.

## 2. Brand the profile
| Field | Use |
|---|---|
| Profile picture | `nero-avatar.png` |
| Banner / header (if offered) | `nero-banner.png` (1500×500; check the crop preview) |
| Display name | **PLZ Petey** |
| Bio (pick one) | **A:** `Not just a review, it's a movement 👑 Live song reviews for independent artists. Indianapolis · Midwest hip-hop.`<br>**B:** `Honest live reviews for indie rappers & singers. Free line open every session, skip if you're ready. PLZ ENT · Indy.` |
| Links | TikTok `tiktok.com/@Plz_petey` + any IG/YouTube |

## 3. Session settings (every stream)
**Title:** `PLZ Petey LIVE Song Reviews 👑 Not Just a Review, It's a Movement`
**Description:** `Drop your track (Spotify, Apple, SoundCloud, YouTube or Drive). Honest feedback live on TikTok: what works, what to fix, and a score out of 10. Free line is open; skip if you want to be heard sooner.`
**What submitters get:** one song, played live, honest feedback + a score.

**Tiers.** Nero's own advice: keep Standard free while growing, charge for priority, raise prices mid-stream when the queue fills. These starting prices are my suggestion, not Nero's:
| Tier | Start at | Raise to when queue > ~20 |
|---|---|---|
| Standard | Free | Free (cap the session size instead) |
| Skip | $5 | $10 |
| Super Skip | $15 | $25 |
| Throne | $40 | $75 |

**Capacity:** cap it at what he can actually finish. At about 4 minutes a song, a 2-hour stream is about 25–30 songs. Nero says the thing that matters most is getting to every song.

## 4. Put the link everywhere
- TikTok bio link → `nero.fan/plzpetey`
- LIVE Autopilot: Edit → Automations → **Submission page URL** = `https://nero.fan/plzpetey`. The QR code on all 4 scenes updates instantly.
- Pinned LIVE comment: `Submit your song 👉 nero.fan/plzpetey  (QR on screen) · free line + skip 👑`

## 5. Announce (Nero says this is the step hosts skip most)
Post `announce-tiktok-1080x1920.png` to TikTok/IG Stories and `announce-square-1080.png` to the IG feed.

**Day before:**
`Live song reviews tomorrow 8PM CT 👑 Indie artists: get your track in early. Free line is open now → nero.fan/plzpetey. Not just a review, it's a movement.`

**1 hour before:**
`1 hour. Queue's already filling up 🎧 Free line or skip → nero.fan/plzpetey. Pull up at 8 CT, PLZ ENT · Midwest.`

**On stream (say it every ~10 min):**
`New in here? Want your song reviewed? Scan the QR or go to nero dot fan slash P-L-Z Petey. Free line's open; skip if you're ready to be heard now.`

## 6. Stream-day flow
1. Open the Nero session → OBS on **Starting Soon** → go live on TikTok (the bot connects by itself).
2. Switch to **LIVE Review**. For each song: type the artist in the dashboard → **Show "Now reviewing"** → play it → review → tap a score.
3. Queue too long? Raise Skip/Throne prices in Nero, or pause the queue.
4. End on **Ending** → close the Nero session → Dashboard **Copy recap** → AI prompt #6 → post the thank-you.
