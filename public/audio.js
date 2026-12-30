/* Pathway audio guidance — speech queue, safe phrasing and a GPS guidance tracker.
 *
 * Design rules (see docs/audio-navigation.md):
 * - One channel at a time: either Pathway's own voice (speechSynthesis) OR the person's screen reader
 *   (an ARIA live region). Never both, so announcements don't talk over VoiceOver/TalkBack.
 * - Messages are short, deduplicated and only sent when something changes.
 * - Pathway never gives safety-critical commands ("cross now", "path is clear"). Crossings, stairs and lifts
 *   are described as what map data shows, with the uncertainty stated.
 */
(function (root) {
'use strict';

/* ---------------- spoken numbers */
function roundMetres(m) {
  m = Math.max(0, Number(m) || 0);
  if (m < 20) return 10;
  if (m < 100) return Math.round(m / 10) * 10;
  if (m < 500) return Math.round(m / 50) * 50;
  return Math.round(m / 100) * 100;
}
function spokenDistance(m) {
  const r = roundMetres(m);
  if (r >= 1000) { const km = (r / 1000).toFixed(r % 1000 ? 1 : 0); return km + (km === '1' ? ' kilometre' : ' kilometres'); }
  return r + ' metres';
}
/** A route's total length, spoken with exactly the figure shown on screen (728 m → "728 metres", 1.3 km → "1.3 kilometres").
 *  spokenDistance rounds further for live guidance, where GPS is approximate anyway. */
function spokenRouteDistance(m) {
  const n = Number(m); if (!Number.isFinite(n)) return 'unknown distance';
  return n >= 1000 ? (n / 1000).toFixed(1) + ' kilometres' : Math.round(n) + (Math.round(n) === 1 ? ' metre' : ' metres');
}
function spokenDuration(s) {
  const min = Math.max(1, Math.round((Number(s) || 0) / 60));
  if (min < 60) return min + (min === 1 ? ' minute' : ' minutes');
  const h = Math.floor(min / 60), rest = min % 60;
  return h + (h === 1 ? ' hour' : ' hours') + (rest ? ' ' + rest + ' minutes' : '');
}
const count = (n, one, many) => (n === 0 ? 'no ' + many : n + ' ' + (n === 1 ? one : many));

/* ---------------- safe phrasing */
// Appended to instructions whose safety Pathway cannot know.
// No "here": during guidance these are said about 40 m before the point.
const CAUTION = {
  crossing: 'Map data shows a road crossing. Pathway can’t tell whether it is safe or when to cross. Use the signals, listen for traffic, or ask for help.',
  stairs: 'Map data shows stairs.',
  elevator: 'Map data shows a lift. Pathway doesn’t know whether it is working.',
  escalator: 'Map data shows an escalator.',
};
// After the first crossing of a guidance session, a shorter reminder that still says Pathway can't judge it.
const CAUTION_AGAIN = {crossing: 'Map data shows a road crossing. Pathway can’t tell when it’s safe to cross.'};
function stepText(step, simple, {again = false} = {}) {
  const base = String((simple ? step.short : step.instruction) || step.instruction || 'Continue').trim().replace(/\s+/g, ' ');
  const caution = (again && CAUTION_AGAIN[step.kind]) || CAUTION[step.kind];
  return caution ? base.replace(/\.?$/, '.') + ' ' + caution : base;
}
// Routing instructions start with a verb ("Turn left onto…"); after "In about 40 metres," it reads on in lower case.
const VERB = /^(Turn|Bear|Continue|Walk|Head|Take|Cross|Go|Keep|Make|Enter|Exit|Use|Follow|Stay)\b/;
function lead(prefix, text) { return prefix + ', ' + (VERB.test(text) ? text[0].toLowerCase() + text.slice(1) : text); }
function upcoming(distance, text) { return lead('In about ' + spokenDistance(distance), text); }
/** For the start of guidance: the route, then what map data records, as two short sentences. */
function routeBrief(r) {
  if (r.illustrative) return routeSummary(r);
  return r.label + ', about ' + spokenDuration(r.duration_s) + ', ' + spokenRouteDistance(r.distance_m) + '.' +
    (r.counts ? ' Map data records ' + count(r.counts.stairs, 'stair section', 'stair sections') + ' and ' + count(r.counts.elevator, 'lift', 'lifts') + '.' : '');
}
function routeSummary(r, i) {
  if (r.illustrative) return 'No walking route available. Only a straight-line illustration is shown.';
  const parts = [(i != null ? 'Option ' + (i + 1) + ': ' : '') + r.label, 'about ' + spokenDuration(r.duration_s), spokenRouteDistance(r.distance_m)];
  if (r.counts) parts.push(count(r.counts.stairs, 'stair section', 'stair sections') + ' and ' + count(r.counts.elevator, 'lift', 'lifts') + ' recorded in map data');
  return parts.join(', ') + '.';
}
function compareSummary(routes, selected, recommended) {
  if (!routes.length) return 'No routes found.';
  const intro = routes.length === 1 ? (routes[0].sameAs ? 'One route found: the wheelchair and standard profiles chose the same path.' : 'One route found.') : routes.length + ' routes found.';
  const list = routes.map((r, i) => routeSummary(r, i)).join(' ');
  const pick = routes.length > 1 ? ' Option ' + (selected + 1) + ' is selected' + (selected === recommended ? ' as the suggested route for your preferences.' : '.') : '';
  return intro + ' ' + list + pick + ' Accessibility is not verified.';
}

/* ---------------- geometry */
const EARTH = 6371000;
function metres(a, b) {
  const r = Math.PI / 180, dp = (b[0] - a[0]) * r, dl = (b[1] - a[1]) * r;
  const v = Math.sin(dp / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH * Math.atan2(Math.sqrt(v), Math.sqrt(Math.max(0, 1 - v)));
}
function cumulative(points) { const c = [0]; for (let i = 1; i < points.length; i++) c.push(c[i - 1] + metres(points[i - 1], points[i])); return c; }
function project(pos, pts, from = -Infinity, to = Infinity) {
  const cos = Math.cos(pos[0] * Math.PI / 180), toXY = p => [(p[1] - pos[1]) * Math.PI / 180 * EARTH * cos, (p[0] - pos[0]) * Math.PI / 180 * EARTH];
  let total = 0, best = {distance: Infinity, along: 0, index: 0};
  for (let i = 1; i < pts.length; i++) {
    const a = toXY(pts[i - 1]), b = toXY(pts[i]), vx = b[0] - a[0], vy = b[1] - a[1], len = Math.hypot(vx, vy);
    if (len < .01) continue;
    if (total + len < from || total > to) { total += len; continue; } // outside the stretch being searched
    const t = Math.max(0, Math.min(1, -(a[0] * vx + a[1] * vy) / (len * len))), d = Math.hypot(a[0] + t * vx, a[1] + t * vy);
    if (d < best.distance) best = {distance: d, along: total + t * len, index: i - 1};
    total += len;
  }
  // A route with no length (all points the same, e.g. rerouted from beside the end): distance to that point.
  if (!Number.isFinite(best.distance) && pts.length) { const a = toXY(pts[pts.length - 1]); best = {distance: Math.hypot(a[0], a[1]), along: total, index: pts.length - 1}; }
  return best;
}

/* ---------------- guidance tracker (pure: position in, view + events out) */
const STATUS = {
  low_accuracy: {badge: 'LOW GPS ACCURACY', tone: ''},
  off_route: {badge: 'POSSIBLY OFF ROUTE', tone: 'alert'},
  approaching: {badge: 'APPROACHING ROUTE END', tone: 'ok'},
  arrived: {badge: 'NEAR ROUTE END', tone: ''},
  on_route: {badge: 'ON ROUTE', tone: 'ok'},
};
/* Arrival is judged against the END OF THE MAPPED ROUTE, never the building: the router snaps the destination to the
 * nearest walkway, and Pathway has no entrance data. Even then it is only ever "you appear to be near": GPS can be wrong
 * by more than the accuracy it reports, especially between tall buildings. The thresholds guard against saying it too
 * early or too often:
 *  - "approaching" within 80 m of the route end, "near the route end" within 25 m, along the route;
 *  - "near the route end" only with reported accuracy of 20 m or better, so the true position is still likely to be
 *    within about 45 m of the end, never on accuracy alone;
 *  - each message needs two NEW fixes (by timestamp; re-evaluating the same fix doesn't count) at least 2 s apart and
 *    no more than 30 s apart, so one jumpy fix, or a fix before and after a signal gap, doesn't trigger it;
 *  - progress along the route can only advance as fast as someone could walk (plus GPS error), so a fix that lands
 *    beside a later part of a looping route isn't taken as being near the end;
 *  - once near, it stays near until the person is 45 m away (no flip-flopping), and each message is announced at most
 *    once per guidance session, also across a reroute or route switch that ends in the same place. */
const ARRIVE = {approach: 80, at: 25, leave: 45, accuracy: 20, fixes: 2, minSpan: 2000, window: 30000, walk: 3, slack: 40};
class GuidanceTracker {
  constructor(route, {simple = false, arrival = null, announced = null} = {}) {
    this.route = route; this.simple = simple; this.arrival = arrival; this.carried = announced; // arrival messages already given
    this.points = route.geometry; this.cum = cumulative(this.points); this.length = this.cum[this.cum.length - 1] || 0;
    this.steps = route.steps || [];
    this.stepAt = this.steps.map(s => (s.shape_index == null ? null : this.cum[Math.min(s.shape_index, this.cum.length - 1)]));
    this.reset();
  }
  reset() {
    this.status = null; this.announced = new Set(); this.cautioned = new Set(); this.milestones = new Set(); this.lastAccuracyWarn = -Infinity; this.last = null;
    this.once = this.carried || new Set(); this.carried = null;
    this.lastFixT = null; this.lastAlong = null; this.alongT = null; this.signalLost();
  }
  /** No usable fix for a while (signal lost, guidance paused for long): arrival needs fresh fixes again. */
  signalLost() { this.near = {n: 0, first: null, last: null}; this.close = {n: 0, first: null, last: null}; }
  /** Where the route ends, for deciding whether arrival messages carry over to a new route. */
  end() { const g = this.points[this.points.length - 1]; return {lat: g[0], lng: g[1]}; }
  firstInstruction() { return this.steps[0] ? stepText(this.steps[0], this.simple) : 'Follow the route.'; }
  /** Distance left to the route end and distance from the line, without changing any state (for "Where am I?"). */
  measure(pos) { const m = this.locate(pos, false); return {remaining: Math.max(0, this.length - m.along), offBy: m.distance}; }
  /** Project a fix onto the route, not letting progress jump further than a person could walk since the last fix. */
  locate(pos, acc = 999, fixT = null) {
    const p = [pos.lat, pos.lng], m = project(p, this.points);
    if (this.lastAlong == null || acc === false) return m;
    const dt = Math.max(1, ((fixT == null ? this.alongT : fixT) - this.alongT) / 1000 || 1); // since the last fix that set progress
    const reach = this.lastAlong + ARRIVE.walk * dt + Math.min(acc, 50) + ARRIVE.slack;
    if (m.along <= reach) return m;
    const w = project(p, this.points, this.lastAlong - 60, reach); // the nearby stretch the person is plausibly on
    return w.distance <= Math.max(35, Math.min(acc, 50) * 2) ? {...w, held: true} : m;
  }
  /** Count a new fix towards a message: two fixes, at least 2 s and at most 30 s apart. */
  count(c, ok, fixT, fresh) {
    if (!fresh) return c.n >= ARRIVE.fixes && c.last - c.first >= ARRIVE.minSpan;
    if (!ok) { c.n = 0; c.first = c.last = null; return false; }
    if (c.last != null && fixT - c.last > ARRIVE.window) { c.n = 0; c.first = null; } // a gap: start again
    c.n++; if (c.first == null) c.first = fixT; c.last = fixT;
    return c.n >= ARRIVE.fixes && c.last - c.first >= ARRIVE.minSpan;
  }
  /** The arrival wording, from the arrival details (destination name, the gap to its map point). */
  arrivalLines(acc) {
    const a = this.arrival || {}, name = a.name ? ' for ' + a.name : '';
    const gapLine = a.mention ? ' ' + (a.kind === 'exit' ? 'The official exit location' : a.kind === 'station' ? 'The station centre' : 'The destination’s map point') + ' is about ' + spokenDistance(a.gap) + ' from the route end, in a straight line. That connection isn’t mapped, so Pathway can’t guide you along it.' : '';
    const entrance = a.kind === 'exit' ? ' Whether this exit has a lift or step-free access isn’t known.' : ' The entrance' + (a.name ? ' to ' + a.name : '') + ' hasn’t been verified.';
    return {
      // With imprecise GPS a distance would be false precision: say only that the end appears close.
      approach: acc <= ARRIVE.accuracy ? 'You appear to be about ' + spokenDistance(this.lastRemaining) + ' from the end of the mapped route' + name + '.'
        : 'You appear to be getting close to the end of the mapped route' + name + '. GPS is imprecise here, about ' + spokenDistance(acc) + '.',
      arrived: 'You appear to be near the end of the mapped route. GPS can be wrong, especially near tall buildings.' + entrance + gapLine + ' Ask for help if you need it.',
      screen: 'You appear to be near the end of the mapped route (GPS reports ±' + Math.round(acc) + ' m, and can be further out near tall buildings).' + entrance + gapLine.replace(/, in a straight line\./, ' (straight line).'),
    };
  }
  evaluate(pos, now = Date.now()) {
    const events = [], acc = Number.isFinite(pos.accuracy) && pos.accuracy > 0 ? pos.accuracy : 999;
    // A fix is new when its timestamp differs; the same fix evaluated again (a re-render, a route switch) adds nothing.
    const fixT = Number.isFinite(pos.t) ? pos.t : now, fresh = fixT !== this.lastFixT;
    const m = this.locate(pos, acc, fixT);
    if (fresh) this.lastFixT = fixT;
    if (fresh && acc <= 50) { this.lastAlong = m.along; this.alongT = fixT; } // only usable fixes set progress
    const remaining = Math.max(0, this.length - m.along), pct = this.length ? Math.max(0, Math.min(100, 100 * m.along / this.length)) : 0;
    // Steps already behind us are never announced.
    let stepIdx = 0;
    this.stepAt.forEach((d, i) => { if (d != null && d <= m.along + 5) { stepIdx = i; this.announced.add(i); } });
    const nextIdx = this.stepAt.findIndex((d, i) => i > stepIdx && d != null);
    const next = nextIdx > 0 ? this.steps[nextIdx] : null, toNext = next ? this.stepAt[nextIdx] - m.along : remaining;
    this.lastRemaining = remaining;
    const prev = this.status, offRoute = m.distance > Math.max(35, acc * 2);
    // Two new, good fixes near the end before saying the person appears to be near it (see ARRIVE above).
    const near = !offRoute && acc <= ARRIVE.accuracy && remaining <= ARRIVE.at;
    const reached = this.count(this.near, near, fixT, fresh) && near;
    const closeOk = this.count(this.close, !offRoute && acc <= 50 && remaining <= ARRIVE.approach, fixT, fresh);
    const stay = prev === 'arrived' && !offRoute && acc <= 50 && remaining <= ARRIVE.leave;
    let status = acc > 50 ? 'low_accuracy' : offRoute ? 'off_route' : reached || stay ? 'arrived' : remaining <= ARRIVE.approach ? 'approaching' : 'on_route';
    const lines = this.arrivalLines(acc);
    if (status !== prev) {
      if (status === 'off_route') events.push({priority: 'high', vibrate: [200, 100, 200], key: 'off', text: 'You may be off the route, about ' + spokenDistance(m.distance) + ' away. Check your surroundings, or choose Reroute from here.'});
      else if (status === 'low_accuracy' && now - this.lastAccuracyWarn > 60000) { this.lastAccuracyWarn = now; events.push({key: 'acc', text: 'GPS is imprecise right now, to about ' + spokenDistance(acc) + ', so your position on the route may be wrong.'}); }
      else if (status === 'on_route' && (prev === 'off_route' || prev === 'low_accuracy')) events.push({key: 'back', text: 'Back near the route.'});
      this.status = status;
    }
    // Arrival messages: once each, and only once enough fixes agree (not on the status change alone).
    if (status === 'arrived' && !this.once.has('arrived')) { this.once.add('arrived'); this.once.add('approach'); events.push({key: 'arrived', vibrate: [80, 60, 80, 60, 80], text: lines.arrived}); }
    else if (status === 'approaching' && closeOk && !this.once.has('approach')) { this.once.add('approach'); events.push({key: 'approach', text: lines.approach}); }
    // The final "end of the mapped route" step is covered by the arrival message, so it isn't announced as a turn.
    if (next && next.kind !== 'arrive' && (status === 'on_route' || status === 'approaching') && toNext <= 40 && !this.announced.has(nextIdx)) {
      this.announced.add(nextIdx);
      const again = this.cautioned.has(next.kind); if (CAUTION[next.kind]) this.cautioned.add(next.kind);
      events.push({key: 'step' + nextIdx, vibrate: [60], text: upcoming(toNext, stepText(next, this.simple, {again}))});
    }
    if (status === 'on_route') for (const t of [2000, 1000, 500, 250]) {
      if (remaining < t && remaining > 80 && this.length > t + 50 && !this.milestones.has(t)) { this.milestones.add(t); events.push({key: 'ms' + t, priority: 'low', text: 'About ' + spokenDistance(t) + ' to go.'}); break; }
    }
    const atEnd = status === 'arrived';
    const latest = atEnd ? 'Near the end of the mapped route. Pathway can’t guide you beyond it.' : next && next.kind !== 'arrive' ? 'Next: ' + upcoming(toNext, stepText(next, this.simple)) : 'Continue to the end of the mapped route, about ' + spokenDistance(remaining) + '.';
    const message = {
      low_accuracy: 'GPS accuracy is about ' + Math.round(acc) + ' m, too low to place you on the route.',
      off_route: 'You seem to be about ' + Math.round(m.distance) + ' m from the route. Check your surroundings, or choose Reroute from here.',
      approaching: remaining <= ARRIVE.at && acc > ARRIVE.accuracy ? 'Close to the end of the mapped route, but GPS (±' + Math.round(acc) + ' m) is too imprecise to tell whether you’ve reached it.'
        : 'About ' + Math.round(remaining) + ' m to the end of the mapped route, by GPS. Pathway can’t locate the entrance.',
      arrived: lines.screen,
      on_route: 'Approximate position along the route. This isn’t safety-verified navigation.',
    }[status];
    this.last = {status, remaining, accuracy: acc, t: fixT};
    return {status, ...STATUS[status], message, latest, remaining, pct, stepIdx, accuracy: acc, offBy: m.distance, events};
  }
}

/* ---------------- text for the voice (the screen keeps the original) */
/** Expand screen shorthand that speech engines read badly: "±12 m" → "about 12 metres", "1.3 km", "7 min", "·", brackets. */
function speakable(text) {
  return String(text || '')
    .replace(/±\s*/g, 'about ')
    .replace(/(\d+(?:\.\d+)?)\s?km\b/g, (_, n) => n + (n === '1' ? ' kilometre' : ' kilometres'))
    .replace(/(\d+(?:\.\d+)?)\s?m\b(?!\w)/g, (_, n) => n + (n === '1' ? ' metre' : ' metres'))
    .replace(/(\d+)\s?min\b/g, (_, n) => n + (n === '1' ? ' minute' : ' minutes'))
    .replace(/\s*·\s*/g, ', ').replace(/\s*&\s*/g, ' and ').replace(/\s*→\s*/g, ' to ')
    .replace(/\s*\(([^()]*)\)/g, ', $1,').replace(/,\s*([.,;:!?])/g, '$1').replace(/,\s*$/, '')
    .replace(/\s+/g, ' ').trim();
}
/** Split long text at sentence ends, so each part is a natural pause and no part is long enough for engines that stop
 *  speaking after about 15 seconds (some browser voices do). */
function splitSpeech(text, max = 180) {
  // A sentence ends at . ! or ? followed by a space, so "1.3 kilometres" stays whole. Every character is kept.
  const src = String(text), sentences = [], end = /[.!?]+\s+/g; let from = 0, mm;
  while ((mm = end.exec(src))) { sentences.push(src.slice(from, mm.index + mm[0].length)); from = mm.index + mm[0].length; }
  sentences.push(src.slice(from)); const out = [];
  for (let t of sentences.map(x => x.trim()).filter(Boolean)) {
    while (t.length > max) { // a very long sentence: break at the last comma or space before the limit
      const cut = Math.max(t.lastIndexOf(', ', max), t.lastIndexOf(' ', max)); if (cut < 40) break;
      out.push(t.slice(0, cut + (t[cut] === ',' ? 1 : 0)).trim()); t = t.slice(cut + 1).trim();
    }
    if (out.length && (out[out.length - 1] + ' ' + t).length <= max && out[out.length - 1].length < 60) out[out.length - 1] += ' ' + t; // keep very short sentences together
    else out.push(t);
  }
  return out.length ? out : [String(text)];
}

/* ---------------- voices: what this device offers, best first */
const normLang = l => String(l || '').replace(/_/g, '-').toLowerCase();
const isEnglish = v => /^en(-|$)/.test(normLang(v && v.lang));
// Generic quality hints that browsers and operating systems put in voice names or IDs. Only used to sort; never required.
const BETTER = /\b(premium|enhanced|natural|neural)\b/i, WORSE = /\b(compact|espeak|eloquence)\b/i;
// Joke or very old system voices (macOS and iOS list these as English). Sorted last, never picked automatically.
const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|fred|kathy)\b/i;
/** Voices Pathway offers: English, and processed on this device (an online voice would send each instruction to the
 *  browser maker's speech service, and stops working offline). */
function offeredVoices(voices) { return (voices || []).filter(v => v && isEnglish(v) && v.localService !== false); }
function voiceScore(v, langs = []) {
  const lang = normLang(v.lang), id = (v.name || '') + ' ' + (v.voiceURI || ''), device = langs.map(normLang);
  let s = lang === 'en-sg' ? 60 : device.includes(lang) ? 25 : lang === 'en-gb' ? 10 : 5; // language first, then quality
  if (BETTER.test(id)) s += /premium/i.test(id) ? 35 : 30;
  if (WORSE.test(id)) s -= 15;
  if (NOVELTY.test(v.name || '')) s -= 100;
  if (v.default) s += 8;
  return s;
}
/** English on-device voices, most suitable first: Singapore English, then the device's own English, then other English;
 *  within those, voices marked enhanced, premium or natural come first. */
function rankVoices(voices, langs = []) {
  return offeredVoices(voices).map(v => ({v, s: voiceScore(v, langs)})).sort((a, b) => b.s - a.s || String(a.v.name).localeCompare(String(b.v.name))).map(x => x.v);
}
/** Which voice to use for a saved choice: 'auto' (best on-device English voice), 'default' (the device's own choice) or
 *  {uri, name, lang}. A saved voice that isn't on the device now falls back to automatic, and says so. */
function resolveVoice(voices, pref, langs = []) {
  const ranked = rankVoices(voices, langs), best = ranked.find(v => !NOVELTY.test(v.name || '')) || null;
  const auto = {voice: best, lang: best ? best.lang : 'en-SG', mode: 'auto'};
  if (pref === 'default') { const d = (voices || []).find(v => v.default) || null; return {voice: d, lang: d ? d.lang : '', mode: 'default'}; }
  if (pref && typeof pref === 'object' && (pref.uri || pref.name)) {
    const v = ranked.find(x => pref.uri && x.voiceURI === pref.uri) || ranked.find(x => x.name === pref.name && normLang(x.lang) === normLang(pref.lang));
    return v ? {voice: v, lang: v.lang, mode: 'chosen'} : {...auto, mode: 'fallback', missing: pref.name || 'the saved voice'};
  }
  return auto;
}
/** "English (Singapore)" for "en-SG", where the browser can name it. */
function langLabel(tag) {
  try { return new Intl.DisplayNames(['en'], {type: 'language'}).of(String(tag).replace(/_/g, '-')) || tag; } catch { return tag; }
}

/* ---------------- speaker: one channel, queued, deduplicated */
/* Queue rules (tests/audio.test.js):
 * - urgent messages (high priority, asked for by the person, or the response to a button they pressed) stop what's speaking and clear the queue;
 * - a newer message of the same group replaces a waiting one (a newer turn instruction makes an older one out of date);
 * - low-priority guidance (distance milestones) is skipped rather than queued behind something else;
 * - at most 3 messages wait; long messages are spoken sentence by sentence. */
class Speaker {
  constructor({polite, assertive, synth, settings, onState}) {
    this.polite = polite; this.assertive = assertive; this.synth = synth || null; this.settings = settings; this.onState = onState || null;
    this.queue = []; this.recent = new Map(); this.last = ''; this.speaking = false; this.current = null; this.msg = null; this.timer = null;
    this.history = []; // whole messages as spoken by the voice (last 50), for tests; utterances are single sentences
  }
  get channel() { return this.settings().target === 'screenreader' || !this.synth ? 'screenreader' : 'voice'; }
  say(text, {priority = 'normal', key = text, gap = 20000, force = false, group = null, guidance = false, interrupt = false} = {}) {
    if (!text) return false;
    const now = Date.now(), s = this.settings();
    if (!force && now - (this.recent.get(key) || -Infinity) < gap) return false;
    this.recent.set(key, now);
    if (priority !== 'low') this.last = text;
    if (!force && (!s.auto || s.paused)) return 'silent'; // automatic speech off: the caller may hand it to screen readers
    if (this.channel === 'screenreader') { this.announce(text, priority === 'high'); return true; }
    const msg = {text, group, guidance, parts: splitSpeech(speakable(text)), i: 0, retried: false};
    if (this.speaking && this.stuck(now)) this.speaking = false; // an engine that never reported the end
    if (priority === 'high' || force || interrupt) { this.halt(); this.start(msg); return true; } // interrupt: the answer to something the person just did
    if (this.speaking || this.synth.speaking) {
      if (priority === 'low' && guidance) return 'dropped';
      if (group) this.queue = this.queue.filter(m => m.group !== group);
      this.queue.push(msg); if (this.queue.length > 3) this.queue.shift();
      return true;
    }
    this.start(msg); return true;
  }
  start(msg) { this.msg = msg; this.speaking = true; this.history.push(msg.parts.join(' ')); if (this.history.length > 50) this.history.shift(); this.speakPart(); this.changed(); }
  speakPart() {
    const msg = this.msg, s = this.settings(), text = msg.parts[msg.i];
    const u = new root.SpeechSynthesisUtterance(text);
    let pick = msg.retried ? null : s.voice || null;
    if (pick) try { u.voice = pick; } catch { pick = null; msg.retried = true; } // not a voice this engine accepts: use the device's
    const lang = pick ? pick.lang : s.lang === undefined ? 'en-SG' : s.lang; if (lang) u.lang = lang;
    u.rate = Number(s.rate) || 1;
    u.onend = () => this.ended(u);
    u.onerror = e => {
      if (this.current !== u) return;
      const err = e && e.error;
      if (err === 'interrupted' || err === 'canceled') return this.ended(u);
      // The chosen voice can't be used (removed, or its data isn't installed): say it once more with the device's voice.
      if (pick && !msg.retried) { msg.retried = true; if (this.onState) this.onState({voiceError: err || 'error'}); return this.speakPart(); }
      this.ended(u);
    };
    this.current = u; this.startedAt = Date.now();
    clearTimeout(this.timer); // backstop for engines that drop onend: give up after the time the text could take
    this.timer = setTimeout(() => { if (this.current === u && !(this.synth && this.synth.speaking)) this.ended(u); }, 4000 + text.length * 120 / (Number(s.rate) || 1));
    if (this.synth.paused && this.synth.resume) this.synth.resume(); // some engines stay paused after a cancel
    this.synth.speak(u);
  }
  ended(u) {
    if (this.current !== u) return;
    clearTimeout(this.timer); this.current = null;
    if (this.msg && ++this.msg.i < this.msg.parts.length) return this.speakPart();
    this.msg = null; const next = this.queue.shift();
    if (next) return this.start(next);
    this.speaking = false; this.changed();
  }
  stuck(now) { return !(this.synth && (this.synth.speaking || this.synth.pending)) && now - (this.startedAt || 0) > 1500; }
  halt() { this.queue = []; clearTimeout(this.timer); this.current = null; this.msg = null; this.speaking = false; if (this.synth) this.synth.cancel(); }
  changed() { if (this.onState) this.onState({speaking: this.speaking}); }
  announce(text, assertive) {
    const region = assertive ? this.assertive : this.polite; if (!region) return;
    region.textContent = ''; setTimeout(() => { region.textContent = text; }, 60);
  }
  repeat() { return this.last ? this.say(this.last, {force: true, key: 'repeat' + Date.now()}) : false; }
  /** The route changed: guidance for the old route that hasn't been spoken yet is dropped, and stopped if it's speaking. */
  discardGuidance() {
    this.queue = this.queue.filter(m => !m.guidance);
    if (this.msg && this.msg.guidance) { const keep = this.queue; this.halt(); this.queue = keep; const next = this.queue.shift(); if (next) this.start(next); else this.changed(); }
  }
  stop() { this.halt(); this.changed(); }
}

const api = {Speaker, GuidanceTracker, ARRIVE, stepText, upcoming, lead, routeBrief, speakable, splitSpeech, offeredVoices, rankVoices, resolveVoice, voiceScore, langLabel, CAUTION_AGAIN, routeSummary, compareSummary, spokenDistance, spokenRouteDistance, spokenDuration, roundMetres, metres, cumulative, project, CAUTION};
root.PathwayAudio = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
