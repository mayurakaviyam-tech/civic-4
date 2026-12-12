# Project memory

## Product intent & audience

- CivicLadder: voice-first civic complaint system for a hackathon, structured as a 7-batch project; do not auto-start batches — user explicitly requests each batch.
- Four-level simulated complaint escalation; officers and escalation must stay clearly labelled "simulated".
- Target users include citizens with unreliable connectivity — strong offline-first emphasis.
- Bilingual (English/Tamil) with Tamil script and Tanglish support; Tamil speakers are a first-class audience.

## Brand personality & voice

- Reliable, transparent, honest reporting: never claim tests passed unless actually run; report real verified numbers; explicitly state what could not be tested in sandbox.
- Error states should be friendly and reassuring (full-screen fallbacks, update banners), not technical.
- Tamil strings must be flagged "needs native review" in docs/FINALE_STATUS.md.
- Honest feature gating: disabled features must say so (e.g., Tamil hands-free needs both Tamil TTS voice and recognition support).

## Visual design & UX direction

- PWA with service worker: offline app shell; APIs never cached; offline queue with ordered flush (20-item cap), transient vs permanent error distinction.
- Connection manager surfaces online/waking/offline states with backoff polling.
- Retry-safe filing: retries return the same complaint ID (no duplicates).
- Multi-issue UX: after a successful registration, if the draft had `also` categories, offer "Shall I file the {category} problem too?" (button + hands-free) with a pre-filled draft reusing the same location; one confirm per follow-up.
- Clarifying UX: low-confidence/missing category triggers a plain category question; ambiguous gazetteer matches ask the user to pick; bare-category answers accepted.
- Insights page shows "Field accuracy (real users)" with per-field correction rates, funnel drop-off, voice error rate — each with n and a small-sample warning when n < 20.

## Decisions, constraints & rationale

- Tech stack: Express.js backend, sql.js, React + Vite + TypeScript. No native npm deps. Additive only: never rename/remove endpoints, columns, response fields; DB changes via idempotent schema_migrations, legacy/corrupt-DB safe.
- Verification protocol: inspect actual files first; never rebuild working features; every batch appends a section to docs/FINALE_STATUS.md with real files changed, before/after test counts, sandbox limitations.
- NLP: per-language command packs (`server/nlp/packs/en.js`, `packs/ta.js`); `parseCommand(candidates, context, lang)` with English fallback. Tamil pack includes Tamil script + Tanglish; Tanglish `yes` single-word anchored ("sari aagala" → notFixed). Transcript cleaner preserves Tamil virama marks.
- Client code must not import server NLP packs directly (browser bundle can't reach them); hands-free yes/no decisions go through the server's command parser instead.
- Clarifying logic lives in the server's interpret route returning a `clarify` intent; clarify state handled client-side in the hands-free loop.
- Hands-free prompts live in i18n (`hf.*` keys in en.json/ta.json), never hard-coded.
- Telemetry: `usage_events` table (id, client_id, event, mode, meta JSON, created_at, via migration v3); `POST /api/events` with event-name whitelist, validated meta, rate-limited, per-device client ids; client logs draft_shown, draft_corrected{field}, confirmed, cancelled, voice_error, fallback_to_typed; `GET /api/analytics` extended with `fieldAccuracy` (computeFieldAccuracy).
- Test suites (commands 62, hands-free sim 18, queue 22, P3 29, smoke/P0/P2) all wired into scripts/run-all.mjs; `npm run test:all` must keep passing; TypeScript 0 errors; build passes.
- Load test verified figure: 11,428 requests / 0% errors / p95 = 4 ms.
- Rate limiting on filing and support endpoints; health check excluded.
- Batch 3 (completed): `deviceKey` import fixed in `server/routes/extra.js`; valid events verified live (201, correct rejections, analytics populated); typecheck 0 errors, production build passes; FINALE_STATUS.md Batch 3 section written. Existing suites passing: commands 62, hands-free 18, smoke 19, P0 11, P2 40, P3 29, queue 22.

## Open questions & assumptions

- **Still outstanding:** automated tests for events validation, analytics math, and the clarifying/multi-issue flow in handsfree-sim; client does not yet send the `draft_corrected` event when a user edits a field; ambiguous gazetteer-area clarification is server-ready but untested end to end.
- Whether to re-baseline the old 11,733 load-test figure to the verified 11,428 in future docs.
- Real Tamil speech recognition (mic/ASR quality) needs a human with a real device; new Tamil prompt strings (multi-issue offer, clarifying questions, i18n keys) need native-speaker review.
- No authentication requirements or secure storage references identified so far.