# CivicLadder finale build: status (12 Dec 2026)

Run: `npm install && npm run dev` (port 3000). `npm run test:all` runs every suite. Officer console: `/officer` (demo PIN 2026). Insights: `/insights`.

## Built and tested (automated)
- Per-complaint demo time, shared-Wi-Fi rate limit (600/min, trust proxy, health uncounted), labelled sample data seed.
- Resolution loop: officer resolves with note -> resident asked "Was it fixed?" (tap or voice) -> confirmed, or reopened with deadline reset and logged.
- Officer console (simulated): filters, overdue-first + priority sort, acknowledge, resolve, history, per-complaint demo time.
- Duplicate detection ("3 people already reported this"), add-my-voice without a new ID, priority score.
- Hotspots, escalation rate, real time-to-file (voice vs typed, with n, sample data excluded).
- Hands-free voice loop (English): read-back, confirm/cancel/repeat, change location/category/severity, missing location asked, add my voice, spoken ID, list, status, was-it-fixed, stop, 3-silence fallback to taps.
- Extractor: first-mentioned of two problems + flag, non-Chennai cities, Tanglish and Hindi-English words, missing location flagged.

## Measured accuracy (typed transcripts only; speech recognition NOT measured)
- Tuning set, 61 phrases: 100%. The extractor was tuned on these, so do NOT quote this number.
- Held-out set, 30 phrases written after tuning: 96.7% fully correct (29/30). Known miss: "pothole on Mount Road near Thousand Lights" files under "Thousand Lights".
- One held-out phrase (OMR / Sholinganallur) accepts either place, decided after seeing it fail.

## NOT verified
- The new screens have not been opened in a real browser. Needs a manual pass in Chrome.
- Hands-free was tested with a scripted microphone and speaker, not real speech recognition. Needs real voices on real phones, on the venue network.
- Tamil: nothing new. Hands-free is English only. New screens are English only.
- Escalation and officers are simulated. No GCC integration.
- Time-to-file has no real sample yet. Do not quote it until n is meaningful.
