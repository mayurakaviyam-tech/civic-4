# Project memory

## Product intent & audience

- CivicLadder: voice-first civic complaint system for a hackathon, structured as a 7-batch project (Batch 1 done; Batch 2+ pending, do not auto-start batches).
- Four-level simulated complaint escalation; officers and escalation must stay clearly labelled "simulated".
- Target users appear to include citizens with unreliable connectivity — strong offline-first emphasis.

## Brand personality & voice

- Reliable, transparent, and honest in reporting: never claim tests passed unless actually run; report real verified numbers.
- Error states should be friendly and reassuring (e.g., friendly full-screen error fallbacks, update banners), not technical.

## Visual design & UX direction

- PWA with service worker: offline app shell; APIs never cached; offline queue with ordered flush (20-item cap), transient vs permanent error distinction.
- Connection manager surfaces online/waking/offline states with backoff polling; users see connectivity status.
- Retry-safe filing: retries return the same complaint ID (no duplicates).
- Accessibility/friendliness inferred: clear feedback on failure states rather than blank pages.

## Decisions, constraints & rationale

- Tech stack: Express.js backend, sql.js database, React + Vite + TypeScript frontend.
- No native npm dependencies.
- Do NOT rebuild, replace working features, or remove/rename existing API endpoints, DB columns, or response fields.
- Database migrations/recovery are idempotent and handle legacy or corrupt databases.
- Rate limiting on filing and support endpoints; health check excluded from limits.
- Test suites in place: queue (22), P3 (29), smoke/P0/P2, NLP suites (4), plus TypeScript, ESLint, build, load tests.
- Load test requires a running server (expects a localhost port); verified figure was 11,428 requests / 0% errors / p95 = 4 ms (previous report said 11,733 — both 0% errors; earlier numbers in memory superseded by actual runs).
- Verification protocol: inspect actual files before changes; only complete genuinely missing work; Batch 1 verification is complete (FINALE_STATUS.md Batch 1 section appended with real numbers).

## Open questions & assumptions

- Load test baseline: whether to re-baseline the reported 11,733 figure to the verified 11,428 in any future docs.
- Batches 2–7 scope not yet specified; user must explicitly request Batch 2.
- No authentication requirements or secure storage references identified so far.