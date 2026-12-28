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
const at = (i, accuracy = 10, offset = 0) => ({lat: 1.3 + offset, lng: 103.83 + i * 0.0001, accuracy});

test('distances are rounded for speech', () => {
  assert.strictEqual(A.spokenDistance(23), '20 metres');
  assert.strictEqual(A.spokenDistance(260), '250 metres');
  assert.strictEqual(A.spokenDistance(1260), '1.3 kilometres');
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
  const arrive = t.evaluate(at(99.9));
  assert.strictEqual(arrive.status, 'arrived');
  assert.match(arrive.events.map(e => e.text).join(' '), /end of the mapped route, as far as GPS can tell\. The entrance hasn’t been verified/);
});

/* ---- Phase 7: arrival is the END OF THE MAPPED ROUTE, judged cautiously */
const arrival = {name: 'Paragon', gap: 34, mention: true, kind: 'place'};
const texts = v => v.events.map(e => e.text).join(' ');
// As providers.js now writes it: Valhalla's "You have arrived" maneuver becomes an 'arrive' step about the route end.
const routeP7 = {...route, steps: route.steps.map((s, i) => i === 3 ? {...s, kind: 'arrive', instruction: 'End of the mapped route. The entrance isn’t verified.', short: 'End of the mapped route.'} : s)};
test('approaching is announced once, names the destination and never claims an entrance', () => {
  const t = new A.GuidanceTracker(routeP7, {arrival});
  t.evaluate(at(80));
  const near = t.evaluate(at(94)); // ~67 m left
  assert.strictEqual(near.status, 'approaching'); assert.strictEqual(near.badge, 'NEARING ROUTE END');
  assert.match(texts(near), /^You’re approaching the end of the mapped route for Paragon, about 70 metres away\.$/);
  assert.match(near.message, /to the end of the mapped route\. Pathway can’t locate the entrance/);
  t.evaluate(at(80)); // walks back out, then in again
  assert.strictEqual(texts(t.evaluate(at(94))), '', 'not announced twice');
  assert.doesNotMatch(texts(near) + near.message + near.latest, /\b(you have arrived|you’ve arrived|reached (the|your) (destination|entrance))\b/i);
});
test('reaching the route end needs good GPS and two fixes in a row (or one very close)', () => {
  const t = new A.GuidanceTracker(route, {arrival});
  t.evaluate(at(90));
  const one = t.evaluate(at(98.5)); // ~17 m left, one fix
  assert.strictEqual(one.status, 'approaching', 'one fix is not enough');
  const two = t.evaluate(at(98.6));
  assert.strictEqual(two.status, 'arrived'); assert.strictEqual(two.badge, 'END OF MAPPED ROUTE');
  assert.match(texts(two), /You’ve reached the end of the mapped route, as far as GPS can tell\. The entrance to Paragon hasn’t been verified\. The destination’s map point is about 30 metres from the route end, in a straight line\. That connection isn’t mapped, so Pathway can’t guide you along it\./);
  assert.match(two.latest, /Pathway can’t guide you beyond it/);
  // GPS jitter around the end doesn't flip the state or repeat the message.
  assert.strictEqual(t.evaluate(at(97.5)).status, 'arrived', 'stays reached within 45 m');
  assert.strictEqual(texts(t.evaluate(at(99))), '');
  const imprecise = new A.GuidanceTracker(route, {arrival});
  imprecise.evaluate(at(90, 40)); imprecise.evaluate(at(98.5, 40));
  const fuzzy = imprecise.evaluate(at(98.6, 40));
  assert.strictEqual(fuzzy.status, 'approaching', 'GPS ±40 m is too imprecise to say the route end is reached');
  assert.match(fuzzy.message, /too imprecise to tell whether you’ve reached it/);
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
  t.evaluate(at(95)); const v = t.evaluate(at(99.5)); // within 10 m: one good fix is enough
  assert.strictEqual(v.status, 'arrived');
  assert.match(texts(v), /Whether this exit has a lift or step-free access isn’t known\./);
  assert.doesNotMatch(texts(v), /straight line/);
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
