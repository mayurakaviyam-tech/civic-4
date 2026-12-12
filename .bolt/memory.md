# Project memory

## Product intent & audience

- CivicLadder: voice-first civic complaint system for a hackathon, structured as a 7-batch project; do not auto-start batches — user explicitly requests each batch.
- Four-level simulated complaint escalation; officers and escalation must stay clearly labelled "simulated".
- Target users include citizens with unreliable connectivity — strong offline-first emphasis.
- Bilingual (English/Tamil) with Tamil script and Tanglish support; Tamil speakers are a first-class audience.

## Brand personality & voice

- Reliable, transparent, and honest in reporting: never claim tests passed unless actually run; report real verified numbers; explicitly state what could not be tested (e.g., real Tamil speech unverified — only scripted text through the real loop is tested).
- Error states should be friendly and reassuring (friendly full-screen error fallbacks, update banners), not technical.
- Tamil strings must be flagged "needs native review" in docs/FINALE_STATUS.md.

## Visual design & UX direction

- PWA with service worker: offline app shell; APIs never cached; offline queue with ordered flush (20-item cap), transient vs permanent error distinction.
- Connection manager surfaces online/waking/offline states with backoff polling; users see connectivity status.
- Retry-safe filing: retries return the same complaint ID (no duplicates).
- Accessibility/friendliness inferred: clear feedback on failure states rather than blank pages.
- Disabled features must show honest messages (e.g., Tamil hands-free button disabled unless Tamil TTS voice AND recognition support exist).

## Decisions, constraints & rationale

- Tech stack: Express.js backend, sql.js database, React + Vite + TypeScript frontend. No native npm dependencies.
- Do NOT rebuild, replace working features, or remove/rename existing API endpoints, DB columns, or response fields. Additive only; DB changes via schema_migrations, idempotent and legacy/corrupt-DB safe.
- Rate limiting on filing and support endpoints; health check excluded.
- NLP architecture: per-language command packs (`server/nlp/packs/en.js`, `packs/ta.js`) holding confirm, cancel, repeat, add-my-voice, fixed/not-fixed, list, status-last, severity words, "change X to Y", exit patterns; `parseCommand(candidates, context, lang)` uses active pack with English fallback.
- Tamil pack includes Tamil script (சரி, ஆமாம், வேண்டாம், ரத்து, மீண்டும் சொல், உறுதி) and Tanglish variants; Tanglish `yes` must be single-word anchored so "sari aagala" resolves to notFixed.
- Transcript cleaner must preserve Tamil combining marks (virama) — stripping them broke all Tamil-script matching.
- Hands-free prompts live in i18n (`hf.*` keys in en.json/ta.json), never hard-coded English; recognition/speech use the active language.
- Test suites: commands (62), hands-free sim (18), queue (22), P3 (29), smoke/P0/P2, NLP suites; all wired into scripts/run-all.mjs; `npm run test:all` must keep passing. TypeScript 0 errors, ESLint 0 errors (2 pre-existing warnings), build passes.
- Load test requires a running server (localhost port); verified figure: 11,428 requests / 0% errors / p95 = 4 ms (supersedes earlier 11,733 report).
- Verification protocol: inspect actual files before changes; only complete genuinely missing work; every batch appends a section to docs/FINALE_STATUS.md with real files changed, before/after test counts, and sandbox limitations.
- Batch work (language packs, Tamil hands-free gating) is complete and verified; existing features untouched.

## Open questions & assumptions

- Load test baseline: whether to re-baseline the reported 11,733 figure to the verified 11,428 in future docs.
- Batches 2–7 remaining scope not yet specified.
- Real Tamil speech recognition (microphone/ASR quality) needs a human with a real device; new Tamil prompt strings need native-speaker review.
- No authentication requirements or secure storage references identified so far.