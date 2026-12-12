// Hands-free conversation loop: the app reads the draft back, listens for a command,
// and files / changes / cancels by voice. English only (Tamil commands are not claimed).
// The server decides what a phrase means (/api/interpret with a `context`); this file
// only runs the conversation. Every step has a tap fallback on screen.

import voiceAdapter from './voiceAdapter';
import api from '@/api/client';
import { spellId } from '@/i18n';

const EXIT = /^(?:stop|exit|quit|goodbye|bye|that'?s all|i'?m done)(?:\s+(?:hands.?free|listening|mode))?[.!]?$/i;
const CAT = { POTHOLE: 'pothole', GARBAGE: 'garbage problem', STREETLIGHT: 'streetlight problem' };
const SEV = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high' };

export function readBack(d) {
  const where = d.city && d.city !== 'Chennai' ? `${d.locationText}, ${d.city}` : d.locationText;
  let s = `${CAT[d.category] || 'problem'} at ${where}, ${SEV[d.severity] || 'medium'} severity.`;
  if (d.also && d.also.length) s += ` You also mentioned ${d.also.map((c) => CAT[c]).join(' and ')}. Report that next.`;
  const dup = (d.duplicates || [])[0];
  if (dup) {
    const n = (dup.support_count || 0) + 1;
    s += ` ${n} ${n === 1 ? 'person has' : 'people have'} already reported this nearby. Say add my voice to support it, or confirm to file a new one.`;
  }
  return `${s} Say confirm, or tell me what to change.`;
}

function listSummary(list) {
  if (!list.length) return 'You have no complaints yet.';
  const parts = list.slice(0, 3).map((c) => `${spellId(c.id)}, ${CAT[c.category] || c.category} at ${c.location_text}, ${c.status === 'RESOLVED' ? 'resolved' : `with level ${c.current_level} of 4`}`);
  return `You have ${list.length} ${list.length === 1 ? 'complaint' : 'complaints'}. ${parts.join('. ')}.`;
}

/**
 * h: {
 *   getIds(): string[]                      newest first
 *   onPhase(phase)                          'speaking' | 'listening' | 'thinking'
 *   onInterim(text) / onLog(role, text)
 *   onDraft(draft|null)                     show the draft on screen
 *   register(draft) -> complaint            files it (marks input_mode handsfree)
 *   onExit(reason)
 * }
 */
export function startHandsFree(h) {
  let cancelled = false;
  let stopListen = null;
  let pending = null;

  const say = async (text) => {
    if (cancelled) return;
    h.onLog('app', text);
    h.onPhase('speaking');
    await voiceAdapter.speakAsync(text, 'en');
  };
  const hear = () => new Promise((resolve) => {
    if (cancelled) return resolve({ error: 'cancelled' });
    pending = resolve;
    h.onPhase('listening');
    stopListen = voiceAdapter.listen({
      lang: 'en',
      onInterim: (t) => h.onInterim(t),
      onFinal: (text, alts) => resolve({ text, alts: alts || [] }),
      onError: (error) => resolve({ error }),
    });
  });
  const ask = (text, alts, context) => api.interpret(text, 'en', h.getIds(), alts, context);

  const run = async () => {
    let state = 'new';        // new | need_location | confirm | verify
    let draft = null;
    let verifyId = null;
    let silent = 0, failures = 0;

    await say('Hands-free is on. Tell me the problem and where it is. Say stop at any time to leave.');

    // Anything marked resolved that the resident has not confirmed yet.
    try {
      const ids = h.getIds();
      if (ids.length) {
        const { complaints } = await api.getComplaints(ids.slice(0, 20), 'en');
        const p = (complaints || []).find((c) => c.status === 'RESOLVED' && c.verified === null);
        if (p) { verifyId = p.id; state = 'verify'; await say(`Your complaint ${spellId(p.id)} was marked resolved. Was it fixed? Say yes or no.`); }
      }
    } catch { /* optional step */ }

    while (!cancelled) {
      const heard = await hear();
      if (cancelled) break;
      if (heard.error) {
        if (heard.error === 'not-allowed' || heard.error === 'service-not-allowed') { await say('I need microphone access. Switching back to tap mode.'); break; }
        if (heard.error === 'network') { await say('Speech recognition needs the internet and I lost it. Switching to tap mode.'); break; }
        silent++;
        if (silent >= 3) { await say("I can't hear anything, so I'm switching back to tap mode."); break; }
        await say(state === 'confirm' ? 'Say confirm, cancel, or what to change.' : state === 'verify' ? 'Was it fixed? Say yes or no.' : state === 'need_location' ? 'Where is it?' : "I didn't hear anything. Tell me the problem and where it is.");
        continue;
      }
      silent = 0;
      const text = heard.text;
      if (EXIT.test(text.trim())) { await say('Okay, leaving hands-free.'); break; }
      h.onPhase('thinking');

      let res;
      try { res = await ask(text, heard.alts, { state: state === 'new' ? 'idle' : state }); failures = 0; }
      catch {
        failures++;
        if (failures >= 2) { await say("I can't reach the server. Switching to tap mode."); break; }
        await say("Sorry, I couldn't reach the server. Please say that again.");
        continue;
      }

      if (state === 'new') {
        if (res.intent === 'command' && res.command?.type === 'list') { await say(listSummary(res.complaints || [])); continue; }
        if (res.intent === 'file' && res.draft) {
          draft = { ...res.draft, rawText: text };
          if (draft.needsLocation) { state = 'need_location'; h.onDraft({ ...draft, locationText: '' }); await say(`Got it, a ${CAT[draft.category]}. Where is it?`); }
          else { state = 'confirm'; h.onDraft(draft); await say(readBack(draft)); }
        } else if (res.intent === 'status') {
          if (res.needId) { await say('Which complaint? Say the ID, for example C L 1 0 0 1.'); continue; }
          await say(res.spokenReply || res.displayReply || 'I could not find that complaint.');
          const c = res.complaint;
          if (c && c.status === 'RESOLVED' && c.verified === null) { verifyId = c.id; state = 'verify'; await say('Was it fixed? Say yes or no.'); }
        } else {
          await say(res.spokenReply || 'I can report a pothole, garbage or a streetlight problem, or check a status. What is the problem?');
        }
        continue;
      }

      const cmd = res.command || { type: 'unclear' };

      if (state === 'need_location') {
        if (cmd.type === 'set_location') { draft = { ...draft, locationText: cmd.value, city: cmd.city || draft.city, needsLocation: false }; state = 'confirm'; h.onDraft(draft); await say(readBack(draft)); }
        else if (cmd.type === 'cancel') { state = 'new'; draft = null; h.onDraft(null); await say('Cancelled. Tell me another problem whenever you like.'); }
        else if (cmd.type === 'repeat') await say('Where is the problem? Say the street or area.');
        else await say("Sorry, I didn't get the place. Say the street or area, for example Anna Nagar 5th Street.");
        continue;
      }

      if (state === 'verify') {
        if (cmd.type === 'fixed') {
          try {
            await api.verifyComplaint(verifyId, cmd.value);
            await say(cmd.value ? 'Thank you. I have marked it fixed and closed.' : 'Sorry about that. I have reopened it and reset the deadline so it is not forgotten.');
          } catch { await say('I could not save that. Please try again from the screen.'); }
          state = 'new'; verifyId = null; await say('Tell me another problem, or say stop.');
        } else if (cmd.type === 'repeat') await say('Was it fixed? Say yes or no.');
        else await say('Please say yes if it was fixed, or no if it was not.');
        continue;
      }

      // state === 'confirm'
      if (cmd.type === 'confirm') {
        if (!draft.locationText) { state = 'need_location'; await say('I still need the location. Where is it?'); continue; }
        try {
          h.onPhase('thinking');
          const c = await h.register(draft);
          h.onDraft(null);
          await say(`Registered. Your complaint ID is ${spellId(c.id)}. I will track it for you. Tell me another problem, ask for your list, or say stop.`);
          state = 'new'; draft = null;
        } catch { await say("Sorry, I couldn't register it. Please tap the confirm button, or say confirm again."); }
      } else if (cmd.type === 'support') {
        const dup = (draft.duplicates || [])[0];
        if (!dup) { await say('There is nothing nearby to support. Say confirm to file it.'); continue; }
        try {
          await api.supportComplaint(dup.id, api.clientId());
          await say(`Done. I added your voice to ${spellId(dup.id)}. It now gets higher priority. Tell me another problem, or say stop.`);
          state = 'new'; draft = null; h.onDraft(null);
        } catch { await say("I couldn't add your voice. Please try again."); }
      } else if (cmd.type === 'cancel') { state = 'new'; draft = null; h.onDraft(null); await say('Cancelled. Tell me another problem whenever you like.'); }
      else if (cmd.type === 'repeat') await say(readBack(draft));
      else if (cmd.type === 'set_location') { draft = { ...draft, locationText: cmd.value, city: cmd.city || draft.city, duplicates: [] }; h.onDraft(draft); await say(`Location changed. ${readBack(draft)}`); }
      else if (cmd.type === 'set_category') { draft = { ...draft, category: cmd.value, duplicates: [] }; h.onDraft(draft); await say(`Category changed. ${readBack(draft)}`); }
      else if (cmd.type === 'set_severity') { draft = { ...draft, severity: cmd.value }; h.onDraft(draft); await say(`Severity changed. ${readBack(draft)}`); }
      else await say('Say confirm to file it, cancel to discard, or tell me what to change, like change location to Adyar.');
    }
    return cancelled ? 'stopped' : 'ended';
  };

  run().then((r) => { if (!cancelled) h.onExit(r); }).catch(() => { if (!cancelled) h.onExit('error'); });

  return {
    stop() {
      cancelled = true;
      try { if (stopListen) stopListen(); } catch { /* ignore */ }
      voiceAdapter.stop();
      if (pending) pending({ error: 'cancelled' });
    },
  };
}
