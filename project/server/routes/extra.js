// Outcome loop + officer console + duplicates + analytics. All additive.
import { Router } from 'express';
import db from '../db.js';
import { runEscalations } from '../escalation.js';
import { windowFor } from '../config.js';
import { badRequest, isNonEmptyString } from './util.js';
import { simNow, nowFor, shape, complaintView, areaOf } from '../view.js';
import { actionLimit, deviceKey } from '../rateLimit.js';

const router = Router();
const iso = (ms) => new Date(ms).toISOString();
const id$ = (req) => String(req.params.id || '').toUpperCase();

// ---------- resident: "Was it fixed?" ----------

router.post('/complaints/:id/verify', actionLimit('action'), (req, res) => {
  const id = id$(req);
  const c = db.getComplaint(id);
  if (!c) return badRequest(res, 'NOT_FOUND', 404);
  if (c.status !== 'RESOLVED') return badRequest(res, 'NOT_RESOLVED', 409);
  if (typeof req.body?.fixed !== 'boolean') return badRequest(res, 'BAD_FIXED');
  const now = nowFor(c);
  if (req.body.fixed) {
    db.setFields(id, { verified: 1, updated_at: iso(now) });
    db.logEvent(id, { kind: 'VERIFIED', level: c.current_level, reason: 'Resident confirmed the problem is fixed', at: iso(now) });
  } else {
    // Closed but not fixed: reopen, reset the deadline for the current level, keep the ladder position.
    db.setFields(id, {
      status: c.current_level > 1 ? 'ESCALATED' : 'OPEN',
      resolved_at: null,
      verified: null,
      reopen_count: (c.reopen_count || 0) + 1,
      level_deadline: iso(now + windowFor(c.severity)),
      updated_at: iso(now),
    });
    db.logEvent(id, { kind: 'REOPENED', level: c.current_level, reason: 'Resident reported the problem is NOT fixed; complaint reopened', at: iso(now) });
  }
  return res.json(complaintView(id));
});

// ---------- resident: "me too" on a duplicate (no new ID) ----------

router.post('/complaints/:id/support', actionLimit('action'), (req, res) => {
  const id = id$(req);
  const c = db.getComplaint(id);
  if (!c) return badRequest(res, 'NOT_FOUND', 404);
  const clientId = req.body?.clientId;
  if (!isNonEmptyString(clientId, 80)) return badRequest(res, 'BAD_CLIENT');
  const before = c.support_count || 0;
  const n = db.addSupport(id, clientId.trim(), iso(simNow()));
  if (n > before) db.logEvent(id, { kind: 'SUPPORT', level: c.current_level, reason: `A neighbour added their voice (${n} supporting)`, at: iso(simNow()) });
  return res.json({ ...complaintView(id), alreadySupported: n === before });
});

// ---------- officer console (SIMULATED; demo PIN) ----------

const PIN = () => process.env.OFFICER_PIN || '2026';
router.use('/officer', (req, res, next) => {
  if (String(req.get('x-officer-pin') || '') !== PIN()) return badRequest(res, 'BAD_PIN', 401);
  next();
});

router.get('/officer/complaints', (req, res) => {
  runEscalations(simNow());
  const { level, category, q, status } = req.query;
  let rows = db.getAllComplaints().map(shape);
  if (level) rows = rows.filter((c) => c.current_level === Number(level));
  if (category) rows = rows.filter((c) => c.category === String(category).toUpperCase());
  if (status === 'open') rows = rows.filter((c) => c.status !== 'RESOLVED');
  if (status === 'resolved') rows = rows.filter((c) => c.status === 'RESOLVED');
  if (q) { const needle = String(q).toLowerCase(); rows = rows.filter((c) => `${c.location_text} ${c.area}`.toLowerCase().includes(needle)); }
  rows.sort((a, b) => (a.status === 'RESOLVED') - (b.status === 'RESOLVED') || Number(b.overdue) - Number(a.overdue) || b.priority - a.priority);
  res.json({ simulated: true, complaints: rows.slice(0, 200) });
});

router.get('/officer/complaints/:id', (req, res) => {
  const v = complaintView(id$(req));
  return v ? res.json({ simulated: true, ...v }) : badRequest(res, 'NOT_FOUND', 404);
});

router.post('/officer/complaints/:id/ack', (req, res) => {
  const id = id$(req);
  const c = db.getComplaint(id);
  if (!c) return badRequest(res, 'NOT_FOUND', 404);
  if (c.status === 'RESOLVED') return badRequest(res, 'ALREADY_RESOLVED', 409);
  if (!c.ack_at) {
    db.setFields(id, { ack_at: iso(nowFor(c)) });
    db.logEvent(id, { kind: 'ACK', level: c.current_level, reason: 'Acknowledged by officer (simulated). Deadline is unchanged.', at: iso(nowFor(c)) });
  }
  res.json(complaintView(id));
});

router.post('/officer/complaints/:id/resolve', (req, res) => {
  const id = id$(req);
  const c = db.getComplaint(id);
  if (!c) return badRequest(res, 'NOT_FOUND', 404);
  if (c.status === 'RESOLVED') return badRequest(res, 'ALREADY_RESOLVED', 409);
  const note = isNonEmptyString(req.body?.note, 300) ? req.body.note.trim() : 'Marked resolved by officer';
  db.resolveComplaint(id, iso(nowFor(c)));
  db.setFields(id, { resolution_note: note });
  db.logEvent(id, { kind: 'RESOLVED', level: c.current_level, reason: `Resolved by officer (simulated): ${note}`, at: iso(nowFor(c)) });
  res.json(complaintView(id));
});

// ---------- usage telemetry: client events -> "Field accuracy (real users)" ----------

// Whitelist: only these event names are accepted. meta is validated as a small flat object.
const EVENT_WHITELIST = new Set(['draft_shown', 'draft_corrected', 'confirmed', 'cancelled', 'voice_error', 'fallback_to_typed']);
const EVENT_MODES = new Set(['voice', 'handsfree', 'typed', null]);

function validMeta(meta) {
  if (meta === undefined || meta === null) return null;
  if (typeof meta !== 'object' || Array.isArray(meta)) return undefined;
  const entries = Object.entries(meta);
  if (entries.length > 10) return undefined;
  const out = {};
  for (const [k, v] of entries) {
    if (!/^[a-zA-Z_]{1,40}$/.test(k)) return undefined;
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) {
      if (typeof v === 'string' && v.length > 100) return undefined;
      out[k] = v;
    } else return undefined;
  }
  return out;
}

router.post('/events', actionLimit('action'), (req, res) => {
  const { event, mode, meta } = req.body || {};
  if (!EVENT_WHITELIST.has(event)) return badRequest(res, 'BAD_EVENT');
  if (!EVENT_MODES.has(mode)) return badRequest(res, 'BAD_MODE');
  const cleanMeta = validMeta(meta);
  if (cleanMeta === undefined) return badRequest(res, 'BAD_META');
  const dk = deviceKey(req);
  db.insertUsageEvent({
    clientId: dk ? String(req.get('x-client-id')).trim() : 'anon',
    event,
    mode: mode || null,
    meta: cleanMeta ? JSON.stringify(cleanMeta) : null,
    createdAtIso: iso(simNow()),
  });
  return res.status(201).json({ ok: true });
});

// Aggregation for real-user field accuracy. Exported for tests.
export function computeFieldAccuracy(events) {
  const shown = events.filter((e) => e.event === 'draft_shown');
  const confirmed = events.filter((e) => e.event === 'confirmed');
  const cancelled = events.filter((e) => e.event === 'cancelled');
  const corrected = events.filter((e) => e.event === 'draft_corrected');
  const voiceErrors = events.filter((e) => e.event === 'voice_error');
  const fallbacks = events.filter((e) => e.event === 'fallback_to_typed');

  const byField = {};
  for (const e of corrected) {
    const field = (() => { try { return JSON.parse(e.meta || '{}').field; } catch { return null; } })();
    if (field) byField[field] = (byField[field] || 0) + 1;
  }
  const n = shown.length;
  const rate = (num, den) => (den ? Math.round((num / den) * 1000) / 10 : null);
  // Funnel: shown -> confirmed (a cancel or correction is still engagement; drop-off = never confirmed).
  const smallSample = n < 20;
  return {
    n,
    smallSample,
    correctionRate: {
      location: rate(byField.location || 0, n), category: rate(byField.category || 0, n),
      severity: rate(byField.severity || 0, n), byField,
    },
    funnel: {
      shown: n,
      confirmed: confirmed.length,
      cancelled: cancelled.length,
      dropOffRate: rate(Math.max(0, n - confirmed.length - cancelled.length), n),
    },
    voice: {
      errorRate: rate(voiceErrors.length, n || (voiceErrors.length + confirmed.length)),
      fallbackRate: rate(fallbacks.length, n || (fallbacks.length + confirmed.length)),
      voiceErrors: voiceErrors.length,
      fallbacks: fallbacks.length,
    },
    warning: smallSample ? 'Small sample (n < 20): treat these numbers as directional only.' : null,
  };
}

router.get('/analytics', (_req, res) => {
  runEscalations(simNow());
  const rows = db.getAllComplaints().map(shape);
  const count = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
  const byArea = {};
  for (const c of rows) {
    const a = (byArea[c.area] ||= { area: c.area, total: 0, overdue: 0, POTHOLE: 0, GARBAGE: 0, STREETLIGHT: 0 });
    a.total++; a[c.category]++; if (c.overdue) a.overdue++;
  }
  const real = rows.filter((c) => !c.is_demo);
  const avg = (mode) => {
    const xs = real.filter((c) => (mode === 'typed' ? c.input_mode === 'typed' : c.input_mode === 'voice' || c.input_mode === 'handsfree') && c.time_to_file_ms);
    return { n: xs.length, avgSeconds: xs.length ? Math.round(xs.reduce((s, c) => s + c.time_to_file_ms, 0) / xs.length / 100) / 10 : null };
  };
  const open = rows.filter((c) => c.status !== 'RESOLVED');
  const escalated = rows.filter((c) => c.current_level > 1);
  const resolved = rows.filter((c) => c.status === 'RESOLVED' || c.verified === 1);
  res.json({
    totals: {
      all: rows.length, sample: rows.length - real.length, real: real.length,
      open: open.length, overdue: open.filter((c) => c.overdue).length,
      escalated: escalated.length,
      escalationRate: rows.length ? Math.round((escalated.length / rows.length) * 100) : 0,
      resolved: resolved.length,
      verifiedFixed: rows.filter((c) => c.verified === 1).length,
      reopened: rows.filter((c) => c.reopen_count > 0).length,
      supports: rows.reduce((s, c) => s + (c.support_count || 0), 0),
    },
    byCategory: count(rows, (c) => c.category),
    byLevel: count(open, (c) => c.current_level),
    hotspots: Object.values(byArea).sort((a, b) => b.total - a.total || b.overdue - a.overdue).slice(0, 8),
    timeToFile: { voice: avg('voice'), typed: avg('typed'), note: 'Real (non-sample) complaints only; sample size shown as n.' },
    fieldAccuracy: computeFieldAccuracy(db.getUsageEvents()),
  });
});

export default router;
