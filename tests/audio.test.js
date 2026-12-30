// Unit tests for audio guidance logic (no browser): node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const A = require('../public/audio.js');

// A straight east-west route ~1.1 km along latitude 1.3, with 3 maneuvers.
const pts = []; for (let i = 0; i <= 100; i++) pts.push([1.3, 103.83 + i * 0.0001]);
const route = {label: 'Wheelchair-profile route', duration_s: 900, distance_m: 1113, counts: {stairs: 0, elevator: 1, crossing: 1}, geometry: pts, steps: [
  {instruction: 'Walk east on the walkway.', short: 'Walk east.', kind: 'walk', shape_index: 0},
  {instruction: 'Cross Orchard Road.', short: 'Cross.', kind: 'crossing', shape_index: 50},
  {instruction: 'Take the elevator.', short: 'Take the lift.', kind: 'elevator', shape_index: 80},
  {instruction: 'You have arrived.', short: 'Arrived.', kind: 'walk', shape_index: 100}]};
// Each call is a new GPS fix, 3 s after the previous one (the tracker tells fixes apart by their timestamp).
let clock = 1e12;
const at = (i, accuracy = 10, offset = 0, dt = 3000) => ({lat: 1.3 + offset, lng: 103.83 + i * 0.0001, accuracy, t: (clock += dt)});

test('distances are rounded for speech', () => {
  assert.strictEqual(A.spokenDistance(23), '20 metres');
  assert.strictEqual(A.spokenDistance(260), '250 metres');
  assert.strictEqual(A.spokenDistance(1260), '1.3 kilometres');
  // A route's total is spoken with the figure shown on screen, not rounded further.
  assert.deepStrictEqual([A.spokenRouteDistance(728), A.spokenRouteDistance(1240), A.spokenRouteDistance(1000)], ['728 metres', '1.2 kilometres', '1.0 kilometres']);
  assert.strictEqual(A.spokenDuration(61 * 60), '1 hour 1 minutes');
});

test('crossings, stairs and lifts carry uncertainty, never a command to cross', () => {
  const t = A.stepText(route.steps[1]);
  assert.match(t, /can’t tell whether it is safe/);
  assert.doesNotMatch(t, /cross now|is clear|safe to cross\./i);
  assert.match(A.stepText(route.steps[2]), /doesn’t know whether it is working/);
});

test('route summaries are concise and honest', () => {
  const s = A.compareSummary([route, {...route, label: 'Standard walking route', counts: {stairs: 2, elevator: 0}}], 0, 0);
  assert.match(s, /^2 routes found\. Option 1: Wheelchair-profile route, about 15 minutes/);
  assert.match(s, /no stair sections and 1 lift recorded in map data/);
  assert.match(s, /Accessibility is not verified\.$/);
});

test('tracker announces the next instruction once, about 40 m ahead', () => {
  const t = new A.GuidanceTracker(route);
  assert.deepStrictEqual(t.evaluate(at(5)).events.map(e => e.key), []);
  const near = t.evaluate(at(47));
  const step = near.events.find(e => e.key === 'step1');
  assert.ok(step, JSON.stringify(near.events));
  assert.match(step.text, /^In about 30 metres, cross Orchard Road\. Map data shows a road crossing\. Pathway can’t tell whether it is safe/);
  assert.strictEqual(t.evaluate(at(48)).events.filter(e => e.key === 'step1').length, 0, 'not repeated');
});

test('off-route, recovery, low accuracy and arrival are reported on change only', () => {
  const t = new A.GuidanceTracker(route);
  t.evaluate(at(10));
  const off = t.evaluate(at(12, 10, 0.0008));
  assert.strictEqual(off.status, 'off_route');
  assert.strictEqual(off.events[0].priority, 'high');
  assert.strictEqual(t.evaluate(at(12, 10, 0.0009)).events.length, 0, 'no repeat while still off route');
  assert.match(t.evaluate(at(13)).events.map(e => e.text).join(' '), /Back near the route/);
  assert.strictEqual(t.evaluate(at(14, 90)).status, 'low_accuracy');
  t.evaluate(at(99.8));
  const arrive = t.evaluate(at(99.9));
  assert.strictEqual(arrive.status, 'arrived');
  assert.match(arrive.events.map(e => e.text).join(' '), /^You appear to be near the end of the mapped route\. GPS can be wrong, especially near tall buildings\. The entrance hasn’t been verified/);
});

/* ---- Phase 7: arrival is the END OF THE MAPPED ROUTE, judged cautiously */
const arrival = {name: 'Paragon', gap: 34, mention: true, kind: 'place'};
const texts = v => v.events.map(e => e.text).join(' ');
// As providers.js now writes it: Valhalla's "You have arrived" maneuver becomes an 'arrive' step about the route end.
const routeP7 = {...route, steps: route.steps.map((s, i) => i === 3 ? {...s, kind: 'arrive', instruction: 'End of the mapped route. The entrance isn’t verified.', short: 'End of the mapped route.'} : s)};
const CLAIM = /\b(you have arrived|you’ve arrived|you’ve reached|you are at|reached (the|your) (destination|entrance)|entrance is (accessible|step-free)|verified entrance)\b/i;
const allText = v => texts(v) + ' ' + v.message + ' ' + v.latest + ' ' + v.badge;
test('approaching: announced once, after two fixes agree, worded as an estimate', () => {
  const t = new A.GuidanceTracker(routeP7, {arrival});
  t.evaluate(at(80));
  const first = t.evaluate(at(94)); // ~67 m left
  assert.strictEqual(first.status, 'approaching'); assert.strictEqual(first.badge, 'APPROACHING ROUTE END');
  assert.strictEqual(texts(first), '', 'one fix inside 80 m is not enough');
  const second = t.evaluate(at(94.2));
  assert.match(texts(second), /^You appear to be about 60 metres from the end of the mapped route for Paragon\.$/);
  assert.match(second.message, /to the end of the mapped route, by GPS\. Pathway can’t locate the entrance/);
  t.evaluate(at(80)); t.evaluate(at(94)); // walks back out, then in again
  assert.strictEqual(texts(t.evaluate(at(94.2))), '', 'not announced twice');
  assert.doesNotMatch(allText(second), CLAIM);
  const rough = new A.GuidanceTracker(routeP7, {arrival});
  rough.evaluate(at(80, 40)); rough.evaluate(at(94, 40, 0, 60000)); // a minute later: a walkable distance
  assert.match(texts(rough.evaluate(at(94.2, 40))), /^You appear to be getting close to the end of the mapped route for Paragon\. GPS is imprecise here, about 40 metres\.$/, 'no false precision with ±40 m GPS');
});
test('near the route end needs GPS ±20 m or better on two new fixes 2–30 s apart, and is worded as an appearance', () => {
  const t = new A.GuidanceTracker(route, {arrival});
  t.evaluate(at(90));
  const one = t.evaluate(at(98.5)); // ~17 m left, one fix
  assert.strictEqual(one.status, 'approaching', 'one fix is not enough');
  const burst = t.evaluate(at(98.6, 10, 0, 500)); // a second fix only 0.5 s later
  assert.strictEqual(burst.status, 'approaching', 'two fixes in the same second are not independent');
  const two = t.evaluate(at(98.7));
  assert.strictEqual(two.status, 'arrived'); assert.strictEqual(two.badge, 'NEAR ROUTE END');
  assert.match(texts(two), /^You appear to be near the end of the mapped route\. GPS can be wrong, especially near tall buildings\. The entrance to Paragon hasn’t been verified\. The destination’s map point is about 30 metres from the route end, in a straight line\. That connection isn’t mapped, so Pathway can’t guide you along it\. Ask for help if you need it\.$/);
  assert.match(two.message, /^You appear to be near the end of the mapped route \(GPS reports ±10 m, and can be further out near tall buildings\)\./);
  assert.match(two.latest, /^Near the end of the mapped route\. Pathway can’t guide you beyond it/);
  assert.doesNotMatch(allText(two), CLAIM);
  for (const acc of [25, 30]) {
    const fuzzy = new A.GuidanceTracker(route, {arrival});
    fuzzy.evaluate(at(90, acc)); fuzzy.evaluate(at(98.5, acc)); fuzzy.evaluate(at(98.6, acc));
    const v = fuzzy.evaluate(at(98.7, acc));
    assert.strictEqual(v.status, 'approaching', 'GPS ±' + acc + ' m is too imprecise to say you appear to be near the end');
    assert.match(v.message, /too imprecise to tell whether you’ve reached it/);
  }
});
test('the same fix evaluated again (a re-render or route switch) does not count as a second reading', () => {
  const t = new A.GuidanceTracker(route, {arrival});
  t.evaluate(at(90));
  const fix = at(99.5);
  for (let k = 0; k < 4; k++) assert.strictEqual(t.evaluate(fix).status, 'approaching', 'evaluation ' + (k + 1));
  assert.strictEqual(t.evaluate(at(99.6)).status, 'arrived', 'a genuinely new fix does');
});
test('signal loss: fixes either side of a gap are not consecutive; signalLost() starts again', () => {
  const t = new A.GuidanceTracker(route, {arrival});
  t.evaluate(at(90)); t.evaluate(at(98.5));
  assert.strictEqual(t.evaluate(at(98.6, 10, 0, 60000)).status, 'approaching', '60 s gap: not two readings in a row');
  assert.strictEqual(t.evaluate(at(98.7)).status, 'arrived');
  const u = new A.GuidanceTracker(route, {arrival});
  u.evaluate(at(90)); u.evaluate(at(98.5)); u.signalLost();
  assert.strictEqual(u.evaluate(at(98.6)).status, 'approaching');
});
test('GPS drift around the thresholds never flip-flops into repeated announcements', () => {
  const t = new A.GuidanceTracker(routeP7, {arrival}), said = [];
  t.evaluate(at(85));
  // drift between ~22 m and ~32 m from the end: the near-end reading never holds for two fixes
  for (let k = 0; k < 8; k++) said.push(...t.evaluate(at(k % 2 ? 97.1 : 98)).events.map(e => e.key));
  assert.ok(!said.includes('arrived'), said.join());
  assert.ok(said.filter(k => k === 'approach').length <= 1, said.join());
  // reached, then drift 20–40 m and out to ~60 m and back: no second announcement
  t.evaluate(at(99.3)); said.push(...t.evaluate(at(99.4)).events.map(e => e.key));
  for (const i of [97, 96.5, 98, 94.6, 94.5, 99.3, 99.4, 99.5]) said.push(...t.evaluate(at(i)).events.map(e => e.key));
  assert.strictEqual(said.filter(k => k === 'arrived').length, 1, said.join());
  assert.strictEqual(said.filter(k => k === 'approach').length, 1, said.join());
});
test('a looping route: a fix beside the final segment early on is not taken as near the end', () => {
  // East 556 m, north 33 m, then back west to finish 33 m north of the start.
  const g = []; for (let i = 0; i <= 50; i++) g.push([1.3, 103.83 + i * 0.0001]); g.push([1.3003, 103.835]); for (let i = 49; i >= 0; i--) g.push([1.3003, 103.83 + i * 0.0001]);
  const loop = {...route, geometry: g, steps: [{instruction: 'Walk east.', kind: 'walk', shape_index: 0}, {instruction: 'End of the mapped route.', kind: 'arrive', shape_index: g.length - 1}]};
  const t = new A.GuidanceTracker(loop, {arrival}), keys = [];
  for (const [i, drift] of [[0, 0], [1, 0.00012], [2, 0.00018], [2.5, 0.0002], [3, 0.0002], [3.2, 0.0002]]) {
    const v = t.evaluate(at(i, 10, drift));
    keys.push(...v.events.map(e => e.key));
    assert.ok(v.status !== 'arrived' && v.status !== 'approaching', 'at ' + i + ': ' + v.status + ', ' + Math.round(v.remaining) + ' m left');
  }
  assert.ok(!keys.includes('arrived') && !keys.includes('approach'), keys.join());
  // Walking the whole loop (a fix every minute) does reach the end.
  const w = new A.GuidanceTracker(loop, {arrival});
  for (let i = 0; i <= 50; i += 10) w.evaluate({lat: 1.3, lng: 103.83 + i * 0.0001, accuracy: 8, t: (clock += 60000)});
  for (let i = 40; i >= 0; i -= 10) w.evaluate({lat: 1.3003, lng: 103.83 + i * 0.0001, accuracy: 8, t: (clock += 60000)});
  const end = w.evaluate({lat: 1.3003, lng: 103.83002, accuracy: 8, t: (clock += 3000)});
  assert.strictEqual(end.status, 'arrived', Math.round(end.remaining) + ' m left');
});
test('switching routes near the end does not repeat the arrival announcement', () => {
  const a = new A.GuidanceTracker(route, {arrival});
  a.evaluate(at(90)); a.evaluate(at(99.4)); assert.match(texts(a.evaluate(at(99.5))), /appear to be near the end/);
  const b = new A.GuidanceTracker(routeP7, {arrival, announced: a.once}); // the app passes this when both routes end in the same place
  b.evaluate(at(99.5)); const v = b.evaluate(at(99.6));
  assert.strictEqual(v.status, 'arrived'); assert.strictEqual(texts(v), '');
  const c = new A.GuidanceTracker(routeP7, {arrival}); // a different destination: announced afresh
  c.evaluate(at(99.5)); assert.match(texts(c.evaluate(at(99.6))), /appear to be near the end/);
});
test('a route with no length (rerouted from beside the end) is not reported as off route', () => {
  const pt = [1.3, 103.8399], zero = {...route, geometry: [pt, pt], steps: [{instruction: 'End of the mapped route.', kind: 'arrive', shape_index: 1}]};
  const t = new A.GuidanceTracker(zero, {arrival});
  const v = t.evaluate({lat: 1.3, lng: 103.83991, accuracy: 6, t: (clock += 3000)});
  assert.ok(Number.isFinite(v.offBy) && v.offBy < 5, String(v.offBy));
  assert.notStrictEqual(v.status, 'off_route'); assert.doesNotMatch(texts(v), /Infinity/);
  t.evaluate({lat: 1.3, lng: 103.83991, accuracy: 6, t: (clock += 3000)});
  assert.strictEqual(t.evaluate({lat: 1.3, lng: 103.8399, accuracy: 6, t: (clock += 3000)}).status, 'arrived');
  assert.strictEqual(t.measure({lat: 1.3, lng: 103.8399}).remaining, 0);
});
test('the final "arrive" step is never announced as a turn', () => {
  const t = new A.GuidanceTracker(routeP7, {arrival});
  t.evaluate(at(90));
  const v = t.evaluate(at(97));
  assert.ok(!v.events.some(e => e.key === 'step3'), texts(v));
});
test('measure() reports the distance to the route end without changing state', () => {
  const t = new A.GuidanceTracker(route, {arrival});
  const m = t.measure(at(50));
  assert.ok(m.remaining > 540 && m.remaining < 570, m.remaining);
  assert.strictEqual(t.status, null);
});
test('an official exit arrival talks about the exit, not a building entrance', () => {
  const t = new A.GuidanceTracker(route, {arrival: {name: 'Orchard MRT Station, Exit B', gap: 8, mention: false, kind: 'exit'}});
  t.evaluate(at(95)); t.evaluate(at(99.4)); const v = t.evaluate(at(99.5));
  assert.strictEqual(v.status, 'arrived');
  assert.match(texts(v), /Whether this exit has a lift or step-free access isn’t known\./);
  assert.doesNotMatch(texts(v), /straight line/);
  assert.doesNotMatch(allText(v), CLAIM);
});

test('steps already passed are not announced when guidance starts mid-route', () => {
  const t = new A.GuidanceTracker(route);
  const v = t.evaluate(at(60));
  assert.ok(!v.events.some(e => e.key === 'step1'));
});

function fakeSynth() {
  const spoken = []; let current = null;
  return {spoken, speaking: false, cancel() { current = null; this.speaking = false; },
    speak(u) { spoken.push(u.text); current = u; this.speaking = true; setTimeout(() => { if (current === u) { this.speaking = false; u.onend && u.onend(); } }, 5); }};
}
global.SpeechSynthesisUtterance = function (text) { this.text = text; };

test('speaker uses one channel, deduplicates and respects pause and auto settings', async () => {
  const synth = fakeSynth(), polite = {textContent: ''}, assertive = {textContent: ''};
  const settings = {auto: true, target: 'voice', rate: 1, paused: false};
  const sp = new A.Speaker({polite, assertive, synth, settings: () => settings});
  sp.say('One'); sp.say('One'); sp.say('Two');
  await new Promise(r => setTimeout(r, 40));
  assert.deepStrictEqual(synth.spoken, ['One', 'Two']);
  settings.paused = true;
  assert.strictEqual(sp.say('Three'), 'silent');
  assert.ok(sp.repeat(), 'repeat works even when paused');
  settings.paused = false; settings.target = 'screenreader';
  sp.say('Off route', {priority: 'high'});
  await new Promise(r => setTimeout(r, 80));
  assert.strictEqual(assertive.textContent, 'Off route');
  assert.ok(!synth.spoken.includes('Off route'), 'never both channels');
});

test('compareSummary says when both profiles chose the same path', () => {
  const r = {label: 'Walking route', duration_s: 720, distance_m: 596, counts: {stairs: 0, elevator: 0}, sameAs: {profile: 'standard', duration_s: 600}};
  const s = A.compareSummary([r], 0, 0);
  assert.match(s, /One route found: the wheelchair and standard profiles chose the same path\./);
  assert.match(s, /Accessibility is not verified/);
});

/* ---------------- voice quality: voices, wording for the voice, and the speech queue */
const V = (name, lang, extra = {}) => ({name, lang, voiceURI: extra.uri || name, localService: extra.local ?? true, default: !!extra.def});

test('voices: English on-device only, Singapore English first, quality hints sort, novelty voices never automatic', () => {
  const voices = [V('Fred', 'en-US'), V('Samantha', 'en-US', {uri: 'com.apple.voice.compact.en-US.Samantha', def: true}), V('Daniel (Enhanced)', 'en-GB', {uri: 'com.apple.voice.enhanced.en-GB.Daniel'}),
    V('Google UK English Female', 'en-GB', {local: false}), V('Amélie', 'fr-CA'), V('English Singapore', 'en_SG'), V('Bad News', 'en-US')];
  const ranked = A.rankVoices(voices, ['en-US']).map(v => v.name);
  assert.strictEqual(ranked[0], 'English Singapore', 'Singapore English first (also with an underscore tag)');
  assert.ok(!ranked.includes('Amélie') && !ranked.includes('Google UK English Female'), 'no other languages, no online voices');
  assert.ok(ranked.indexOf('Daniel (Enhanced)') < ranked.indexOf('Samantha'), 'enhanced before compact');
  assert.deepStrictEqual(ranked.slice(-2).sort(), ['Bad News', 'Fred'], 'novelty voices last');
  // No Singapore voice: an enhanced voice in the device's own English wins; novelty voices are never picked.
  const noSG = voices.filter(v => v.lang !== 'en_SG');
  assert.strictEqual(A.resolveVoice(noSG, 'auto', ['en-GB']).voice.name, 'Daniel (Enhanced)');
  assert.strictEqual(A.resolveVoice([V('Fred', 'en-US')], 'auto').voice, null, 'only a novelty voice: let the device choose');
  assert.strictEqual(A.resolveVoice([], 'auto').lang, 'en-SG', 'no voices yet: the old behaviour (language only)');
});

test('voices: saved choice, device default, and a saved voice that has gone', () => {
  const voices = [V('Samantha', 'en-US', {def: true}), V('Karen', 'en-AU', {uri: 'karen-uri'})];
  assert.strictEqual(A.resolveVoice(voices, {uri: 'karen-uri', name: 'Karen', lang: 'en-AU'}).mode, 'chosen');
  assert.strictEqual(A.resolveVoice(voices, {uri: 'other-uri', name: 'Karen', lang: 'en-AU'}).voice.name, 'Karen', 'found by name and language if the ID changed');
  const d = A.resolveVoice(voices, 'default'); assert.strictEqual(d.mode, 'default'); assert.strictEqual(d.voice.name, 'Samantha');
  const gone = A.resolveVoice(voices, {uri: 'x', name: 'Moira', lang: 'en-IE'});
  assert.deepStrictEqual([gone.mode, gone.missing, gone.voice.name], ['fallback', 'Moira', 'Samantha']);
  assert.strictEqual(A.resolveVoice([V('Google UK English Female', 'en-GB', {uri: 'g', local: false})], {uri: 'g', name: 'Google UK English Female', lang: 'en-GB'}).mode, 'fallback', 'online voices are never used');
  assert.strictEqual(A.langLabel('en-SG'), 'English (Singapore)');
});

test('wording for the voice: screen shorthand expanded, long text split at sentences, natural upcoming turns', () => {
  assert.strictEqual(A.speakable('GPS reports ±12 m (can be further out). 1.3 km · 7 min'), 'GPS reports about 12 metres, can be further out. 1.3 kilometres, 7 minutes');
  assert.strictEqual(A.speakable('About 1 m'), 'About 1 metre');
  const parts = A.splitSpeech('One. ' + 'This sentence is fairly long and keeps going so that it is well over the limit, which makes it split at a comma, or else at a space near the end of the allowed length.');
  assert.ok(parts.every(p => p.length <= 180), JSON.stringify(parts));
  // Nothing is lost or reordered, including decimals and abbreviations-like dots.
  const start = 'Guidance started. Wheelchair-profile route, about 19 minutes, 1.3 kilometres. Map data records no stair sections and 1 lift. Pathway uses approximate GPS and can’t detect crossings, obstacles or entrances. First, walk southeast on the walkway.';
  const sp = A.splitSpeech(start);
  assert.strictEqual(sp.join(' '), start, JSON.stringify(sp));
  assert.ok(sp.length >= 2 && sp[0].includes('1.3 kilometres'));
  assert.deepStrictEqual(A.splitSpeech('No full stop at the end'), ['No full stop at the end']);
  assert.strictEqual(A.upcoming(40, 'Turn left onto Orchard Road.'), 'In about 40 metres, turn left onto Orchard Road.');
  assert.strictEqual(A.upcoming(40, 'Orchard Road continues.'), 'In about 40 metres, Orchard Road continues.', 'names keep their capitals');
});

test('second crossing gets a shorter reminder that still says Pathway can’t judge it', () => {
  const two = {...route, steps: [route.steps[0], route.steps[1], {...route.steps[1], instruction: 'Cross Scotts Road.', shape_index: route.steps[2].shape_index}, route.steps[route.steps.length - 1]]};
  const t = new A.GuidanceTracker(two), texts = [];
  for (let m = 0; m <= 200; m += 2) t.evaluate(at(m)).events.forEach(e => texts.push(e.text));
  const crossings = texts.filter(x => /road crossing/.test(x));
  assert.strictEqual(crossings.length, 2, texts.join(' | '));
  assert.match(crossings[0], /Use the signals, listen for traffic, or ask for help/);
  assert.match(crossings[1], /Pathway can’t tell when it’s safe to cross\.$/);
});

function voiceSynth({failVoice = false} = {}) {
  const log = []; let current = null;
  const s = {log, speaking: false, pending: false, paused: false, cancel() { if (current) log.push({cancel: current.text}); current = null; this.speaking = false; },
    speak(u) { log.push({text: u.text, voice: u.voice && u.voice.name, lang: u.lang, rate: u.rate}); current = u; this.speaking = true;
      setTimeout(() => { if (current !== u) return; if (failVoice && u.voice) { current = null; this.speaking = false; return u.onerror && u.onerror({error: 'voice-unavailable'}); }
        current = null; this.speaking = false; u.onend && u.onend(); }, 15); }};
  return s;
}
const spoken = synth => synth.log.filter(x => x.text).map(x => x.text);
const wait = ms => new Promise(r => setTimeout(r, ms));

test('speaker uses the chosen voice and speed, and a change applies to the next message', async () => {
  const synth = voiceSynth(), karen = V('Karen', 'en-AU');
  const settings = {auto: true, target: 'voice', rate: 0.9, voice: karen};
  const sp = new A.Speaker({synth, settings: () => settings});
  sp.say('First.'); await wait(30);
  settings.voice = V('Daniel', 'en-GB'); settings.rate = 1.2; sp.say('Second.'); await wait(30);
  assert.deepStrictEqual(synth.log.map(x => [x.voice, x.lang, x.rate]), [['Karen', 'en-AU', 0.9], ['Daniel', 'en-GB', 1.2]]);
  settings.voice = null; settings.lang = ''; sp.say('Third.'); await wait(30);
  assert.strictEqual(synth.log[2].lang, undefined, 'device default: no language forced');
});

test('speaker queue: a newer turn replaces a waiting one, milestones are skipped, urgent messages interrupt', async () => {
  const synth = voiceSynth(), settings = {auto: true, target: 'voice'};
  const sp = new A.Speaker({synth, settings: () => settings});
  sp.say('Speaking now.');
  sp.say('In about 40 metres, turn left.', {group: 'step', guidance: true});
  sp.say('In about 40 metres, turn right.', {group: 'step', guidance: true});
  assert.strictEqual(sp.say('About 500 metres to go.', {priority: 'low', group: 'ms', guidance: true}), 'dropped');
  sp.say('An Ask reply.', {priority: 'low'}); // not guidance: waits its turn
  await wait(80);
  assert.deepStrictEqual(spoken(synth), ['Speaking now.', 'In about 40 metres, turn right.', 'An Ask reply.'], 'rapid events: the latest turn only, no milestone');
  sp.say('A long message whose first sentence is long enough to be its own part. It has two sentences that are each long enough not to be merged.');
  sp.say('You may be off the route.', {priority: 'high', key: 'off'});
  await wait(60);
  assert.ok(synth.log.some(x => x.cancel === 'A long message whose first sentence is long enough to be its own part.'), 'urgent message cancels the current one');
  assert.strictEqual(spoken(synth).slice(-1)[0], 'You may be off the route.');
  assert.ok(!spoken(synth).some(t => /two sentences/.test(t)), 'the rest of the interrupted message is dropped');
  // The response to a button press (Start guidance) cuts off background reading, but still respects automatic speech off.
  sp.say('Accessibility details ready. A long summary that is read sentence by sentence so it takes a while to finish.');
  sp.say('Guidance started.', {interrupt: true}); await wait(60);
  assert.strictEqual(spoken(synth).slice(-1)[0], 'Guidance started.');
  settings.auto = false; assert.strictEqual(sp.say('Rerouted.', {interrupt: true}), 'silent');
});

test('speaker: rapid successive messages never overlap and at most 3 wait', async () => {
  const synth = voiceSynth(), sp = new A.Speaker({synth, settings: () => ({auto: true, target: 'voice'})});
  let overlap = false; const speak = synth.speak.bind(synth); synth.speak = u => { if (synth.speaking) overlap = true; speak(u); };
  for (let i = 0; i < 8; i++) sp.say('Message ' + i + '.');
  await wait(150);
  assert.ok(!overlap, 'never two utterances at once');
  assert.deepStrictEqual(spoken(synth), ['Message 0.', 'Message 5.', 'Message 6.', 'Message 7.']);
});

test('speaker: route change drops old guidance; stop cancels everything; long text is spoken sentence by sentence', async () => {
  const synth = voiceSynth(), sp = new A.Speaker({synth, settings: () => ({auto: true, target: 'voice'})});
  const states = []; sp.onState = st => { if ('speaking' in st) states.push(st.speaking); };
  sp.say('In about 40 metres, turn left onto the old route.', {group: 'step', guidance: true});
  sp.say('Voice resumed.');
  sp.say('About 250 metres to go.', {guidance: true});
  sp.discardGuidance();
  await wait(60);
  assert.deepStrictEqual(spoken(synth), ['In about 40 metres, turn left onto the old route.', 'Voice resumed.'], 'old-route guidance stopped, other messages kept');
  sp.say('Sentence one is long enough to stand on its own as a part. Sentence two is also long enough to be separate.', {force: true});
  await wait(10); sp.stop(); await wait(60);
  assert.ok(!spoken(synth).includes('Sentence two is also long enough to be separate.'), 'stop also drops the remaining sentences');
  assert.strictEqual(states[states.length - 1], false, 'reports that speech stopped');
});

test('speaker: an unusable voice falls back to the device voice once; screen shorthand isn’t read literally', async () => {
  const synth = voiceSynth({failVoice: true}), errors = [];
  const sp = new A.Speaker({synth, settings: () => ({auto: true, target: 'voice', voice: V('Gone', 'en-GB')}), onState: st => st.voiceError && errors.push(st.voiceError)});
  sp.say('About 30 m to the end (GPS ±10 m).'); await wait(60);
  assert.deepStrictEqual(synth.log.map(x => x.voice || null), ['Gone', null]);
  assert.strictEqual(synth.log[1].text, 'About 30 metres to the end, GPS about 10 metres.');
  assert.deepStrictEqual(errors, ['voice-unavailable']);
});

test('speaker: automatic speech off or screen reader chosen means Pathway never speaks', async () => {
  const synth = voiceSynth(), polite = {textContent: ''}, settings = {auto: false, target: 'voice'};
  const sp = new A.Speaker({polite, synth, settings: () => settings});
  assert.strictEqual(sp.say('Turn left.'), 'silent');
  settings.auto = true; settings.target = 'screenreader'; sp.say('Turn right.'); await wait(80);
  assert.strictEqual(polite.textContent, 'Turn right.'); assert.strictEqual(synth.log.length, 0);
});
