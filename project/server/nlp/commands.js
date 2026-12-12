// Hands-free voice commands. Only used when the client sends a conversation `context`.
// English patterns are tested; Tamil commands are NOT claimed (the client falls back to taps).
// Returns { type, value? } or null (null = "not a command", caller decides).

import { categoryOf, extractLocationOnly } from './extract.js';

const clean = (s) => String(s || '').toLowerCase().replace(/[“”"!?]/g, ' ').replace(/[^\p{L}\p{N}\s'’.,-]/gu, ' ').replace(/\s+/g, ' ').trim();

const YES = /^(?:yes|yeah|yep|yup|ya|sure|ok|okay|correct|right|confirm(?:ed)?|go ahead|submit|register|file it|do it|that'?s (?:right|correct)|sounds good|looks good)\b/;
const SUPPORT = /\b(?:add my voice|support (?:it|that|this)|me too|join (?:it|that|them)|add me|same problem|i agree)\b/;
const NO = /^(?:no|nope|nah|not yet|wrong|incorrect)\b/;
const CANCEL = /\b(?:cancel|discard|never ?mind|forget it|start over|abort)\b|^stop$/;
const REPEAT = /\b(?:repeat|say (?:that )?again|read (?:it )?(?:back|again)|once more|come again|pardon)\b/;
const FIXED = /\b(?:fixed|resolved|repaired|done|solved|completed|yes)\b/;
const NOTFIXED = /\b(?:not (?:been )?(?:fixed|resolved|repaired|done|solved)|still (?:there|broken|not|pending|the same)|no|nope|isn'?t fixed|wasn'?t fixed|nothing)\b/;
const LIST = /\b(?:list|show|read|what are)\b.*\b(?:my\s+)?complaints?\b|\bmy complaints\b|\ball (?:my )?complaints\b/;
const STATUS_LAST = /\b(?:status|track|update|progress)\b.*\b(?:last|latest|recent|newest|previous|that)\b|\b(?:last|latest|recent)\b.*\b(?:status|complaint)\b/;
const SEV = {
  HIGH: /\b(?:high|urgent|serious|critical|dangerous|severe|very bad|emergency)\b/,
  MEDIUM: /\b(?:medium|moderate|normal|average)\b/,
  LOW: /\b(?:low|minor|small|not serious|not urgent|trivial)\b/,
};

function severityIn(t) {
  // "not serious" must win over "serious"
  if (SEV.LOW.test(t)) return 'LOW';
  if (SEV.HIGH.test(t)) return 'HIGH';
  if (SEV.MEDIUM.test(t)) return 'MEDIUM';
  return null;
}

function parseOne(raw, context, lang) {
  const t = clean(raw);
  if (!t) return null;
  const state = context.state;

  if (state === 'verify') {
    if (NOTFIXED.test(t)) return { type: 'fixed', value: false };
    if (FIXED.test(t) || YES.test(t)) return { type: 'fixed', value: true };
    if (REPEAT.test(t)) return { type: 'repeat' };
    return null;
  }

  if (state === 'need_location') {
    if (CANCEL.test(t)) return { type: 'cancel' };
    if (REPEAT.test(t)) return { type: 'repeat' };
    const loc = extractLocationOnly(raw, lang);
    return loc ? { type: 'set_location', value: loc.locationText, city: loc.city } : null;
  }

  if (state === 'confirm') {
    if (SUPPORT.test(t)) return { type: 'support' };
    // Changes first: "change location to Adyar" must not be read as a plain yes/no.
    let m = t.match(/\b(?:change|set|make|update|correct|fix)\s+(?:the\s+)?(?:location|place|address|area)\s+(?:to|as|is)?\s*(.+)$/)
      || t.match(/\b(?:location|place|address|area)\s+(?:is|to|should be)\s+(.+)$/)
      || t.match(/^(?:it(?:'s| is)|its)\s+(?:on|at|near|in|opposite|beside)\s+(.+)$/);
    if (m) {
      const loc = extractLocationOnly(m[1], lang);
      return loc ? { type: 'set_location', value: loc.locationText, city: loc.city } : { type: 'unclear' };
    }
    m = t.match(/\b(?:change|set|make|update)\s+(?:the\s+)?(?:category|type|problem|issue)\s+(?:to|as|is)?\s*(.+)$/)
      || t.match(/\b(?:make it|change it to|it(?:'s| is)|its|actually)\s+(?:a\s+|an\s+|about\s+)?(.+)$/);
    if (m) {
      const cat = categoryOf(m[1], lang);
      if (cat) return { type: 'set_category', value: cat };
    }
    if (/\b(?:severity|priority|urgency|serious|urgent|critical|minor|dangerous)\b|\bmake it\b/.test(t)) {
      const sev = severityIn(t);
      if (sev) return { type: 'set_severity', value: sev };
    }
    if (REPEAT.test(t)) return { type: 'repeat' };
    if (CANCEL.test(t) || NO.test(t)) return { type: 'cancel' };
    if (YES.test(t)) return { type: 'confirm' };
    // bare category / severity: "garbage" or "high"
    const bareCat = t.split(' ').length <= 3 ? categoryOf(t, lang) : null;
    if (bareCat) return { type: 'set_category', value: bareCat };
    const bareSev = t.split(' ').length <= 2 ? severityIn(t) : null;
    if (bareSev) return { type: 'set_severity', value: bareSev };
    return null;
  }

  // idle (after registering, or on the home screen)
  if (LIST.test(t)) return { type: 'list' };
  if (STATUS_LAST.test(t)) return { type: 'status_last' };
  return null;
}

// Speech engines return several guesses: take the first guess that is a command.
export function parseCommand(candidates, context, lang = 'en') {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  for (const c of list) {
    const r = parseOne(c, context, lang);
    if (r) return r;
  }
  return null;
}
