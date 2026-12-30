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
  assert.match(step.text, /^In about 30 metres: Cross Orchard Road\. Map data shows a road crossing/);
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
