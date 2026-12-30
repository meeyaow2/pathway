// Arrival details and Journey Preview (no network): node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Ar = require('../public/arrival.js');
const Access = require('../public/access.js');
const Ask = require('../public/ask.js');

// Orchard MRT Station Exit → Paragon. The route geometry ends where the router snapped Paragon's map point to a walkway.
const paragon = {name: 'Paragon', address: '290 Orchard Road', lat: 1.3035, lng: 103.8355, source: 'nominatim'};
const route = {label: 'Wheelchair-profile route', profile: 'wheelchair', distance_m: 474, duration_s: 480, counts: {stairs: 0, elevator: 1, crossing: 1},
  geometry: [[1.30425, 103.83206], [1.3040, 103.8335], [1.30380, 103.83530]], steps: []};
const start = {name: 'Orchard MRT Station, Exit B', station: 'Orchard MRT Station', exit: 'Exit B', lat: 1.30425, lng: 103.83206};

test('the gap is measured between the route end and the map point, rounded to 5 m', () => {
  assert.ok(Math.abs(Ar.metres({lat: 1.3, lng: 103.8}, {lat: 1.3, lng: 103.801}) - 111.2) < 0.5);
  const a = Ar.describe(route, paragon);
  assert.ok(a.gap > 35 && a.gap < 45, a.gap);
  assert.strictEqual(a.gapRounded, 40); assert.ok(a.mention);
  assert.deepStrictEqual(a.routeEnd, {lat: 1.30380, lng: 103.83530});
});

test('a meaningful gap is worded as a straight line that Pathway can’t verify, never as a walk', () => {
  const a = Ar.describe(route, paragon);
  assert.strictEqual(a.sentence, 'The mapped walking route ends about 40 m from the map point for Paragon, measured in a straight line. Pathway can’t verify the connection between them or the entrance.');
  assert.strictEqual(a.short, 'Route ends about 40 m from Paragon’s map point. Entrance not verified.');
  assert.match(a.spoken, /^The mapped route ends about 40 metres from the map point for Paragon, in a straight line\. The entrance hasn’t been verified\.$/);
  const all = [a.sentence, a.short, a.spoken, a.point.text, a.entrance.text].join(' ');
  assert.doesNotMatch(all, /\b(walk (the|about) \d+|accessible entrance|step-free entrance|you have arrived|verified entrance)\b/i);
  assert.strictEqual(a.point.label, 'Map point'); assert.strictEqual(a.point.confidence, 'community');
  assert.match(a.point.text, /not an entrance/); assert.match(a.point.source, /Nominatim/);
});

test('a small gap is not reported as a gap, and still says the entrance isn’t verified', () => {
  const close = {...paragon, lat: 1.30382, lng: 103.83532};
  const a = Ar.describe(route, close);
  assert.ok(!a.mention);
  assert.strictEqual(a.sentence, 'The mapped walking route ends within about 15 m of the map point for Paragon. That point isn’t an entrance, and Pathway can’t verify the entrance.');
  assert.strictEqual(a.short, 'Route ends close to Paragon’s map point. Entrance not verified.');
});

test('a zero gap never implies the entrance is there, accessible or verified', () => {
  const exact = {...paragon, lat: route.geometry[2][0], lng: route.geometry[2][1]};
  const a = Ar.describe(route, exact);
  assert.ok(a.gap < 0.5 && !a.mention);
  const all = [a.sentence, a.short, a.spoken, a.point.text, a.entrance.text].join(' ');
  assert.match(all, /isn’t an entrance/); assert.match(all, /Entrance not verified/); assert.match(a.spoken, /The entrance hasn’t been verified/);
  assert.doesNotMatch(all, /\b(at the entrance|entrance is (here|accessible|step-free)|accessible entrance|step-free entrance|verified entrance|you have arrived|ends at (Paragon|the entrance))\b/i);
  assert.strictEqual(a.entrance.known, false); assert.strictEqual(a.entrance.confidence, 'unknown');
  const sum = Access.summarise(route, {edges: [E('footway', 400)]}, {end: exact, arrival: a});
  const end = sum.items.find(i => i.key === 'end-entrance');
  assert.strictEqual(end.confidence, 'unknown'); assert.match(end.text, /^Ends close to the destination’s map point, not at a specific entrance\. Entrance data isn’t available/);
  const p = Ar.preview({start, end: exact, route, summary: sum, arrival: a});
  assert.strictEqual(p.arrival.confidence, 'unknown', 'a small gap is still "unknown", never "verified"');
  const exitExact = Ar.describe(route, {name: 'Somerset MRT Station, Exit B', station: 'Somerset MRT Station', exit: 'Exit B', lat: exact.lat, lng: exact.lng});
  assert.match(exitExact.sentence, /doesn’t show whether the exit has a lift or step-free access/);
  assert.match(exitExact.short, /Lift access at the exit isn’t known/);
});

test('missing entrance data is stated plainly for every kind of destination', () => {
  assert.match(Ar.describe(route, paragon).entrance.text, /no entrance data for this place/);
  assert.strictEqual(Ar.describe(route, paragon).entrance.known, false);
  const exit = Ar.describe(route, {name: 'Somerset MRT Station, Exit B', station: 'Somerset MRT Station', exit: 'Exit B', lat: 1.30382, lng: 103.83532}, {exitsMeta: {updated: '2026-10-16'}});
  assert.strictEqual(exit.point.kind, 'exit'); assert.strictEqual(exit.point.confidence, 'verified');
  assert.match(exit.point.source, /LTA .* updated 2026-10-16/);
  assert.match(exit.entrance.text, /lift or step-free access isn’t in open data/);
  assert.match(exit.short, /Route ends close to Exit B’s official location\. Lift access at the exit isn’t known\./);
  const station = Ar.describe(route, {name: 'Somerset MRT Station', station: 'Somerset MRT Station', lat: 1.3010, lng: 103.8390});
  assert.strictEqual(station.point.kind, 'station'); assert.match(station.point.text, /isn’t an exit or an entrance/);
  const approx = Ar.describe(route, {...paragon, approximate: true});
  assert.match(approx.point.text, /street or area/); assert.match(approx.sentence, /arrival point is approximate/);
});

test('no computed route, no arrival details (a straight-line illustration has no route end)', () => {
  assert.strictEqual(Ar.describe(null, paragon), null);
  assert.strictEqual(Ar.describe({...route, illustrative: true}, paragon), null);
  assert.strictEqual(Ar.describe(route, {name: 'x'}), null);
});

test('start gap is mentioned only when it matters', () => {
  assert.strictEqual(Ar.startNote(route, start), '');
  assert.match(Ar.startNote(route, {...start, lat: 1.3046}), /^The route starts about \d+ m from the official location of Orchard MRT Station Exit B, in a straight line\.$/);
});

const E = (use, len) => ({use, length_m: len, surface: 'paved', tunnel: false, bridge: false, indoor: false, sidewalk: ''});
const arrival = Ar.describe(route, paragon);
const summary = Access.summarise(route, {edges: [E('footway', 200), E('elevator', 3), E('pedestrian_crossing', 5), E('footway', 260)]}, {start, end: paragon, arrival});

test('the accessibility summary and the preview use the same arrival wording', () => {
  const end = summary.items.find(i => i.key === 'end-entrance');
  assert.strictEqual(end.confidence, 'unknown');
  assert.match(end.text, /^Ends about 40 m from the destination’s map point \(straight line\), not at a specific entrance\. Entrance data isn’t available/);
  const p = Ar.preview({start, end: paragon, route, summary, arrival, otherCount: 1});
  assert.deepStrictEqual(p.trip, {from: 'Orchard MRT Station, Exit B', to: 'Paragon'});
  assert.strictEqual(p.route.text, 'Wheelchair-profile route · 8 min · 474 m');
  assert.strictEqual(p.recorded.text, 'Recorded in map data: no stairs, 1 lift (status unknown), 1 road crossing.');
  assert.strictEqual(p.arrival.text, arrival.short); assert.strictEqual(p.arrival.confidence, 'unknown');
  assert.match(p.unknown.text, /^Not known: lift status, kerbs and ramps, slopes, covered walkways, seating and rest points\.$/);
});

test('while details load, the preview uses the directions and says so; with no route there is no preview', () => {
  const p = Ar.preview({start, end: paragon, route, summary: {loading: true}, arrival});
  assert.strictEqual(p.recorded.text, 'In the directions: no stairs, 1 lift, 1 road crossing. Checking map data…');
  assert.strictEqual(Ar.preview({start, end: paragon, route: {...route, illustrative: true}}), null);
  assert.strictEqual(Ar.preview({start, end: null, route}), null);
});

test('the spoken preview is short and has no symbols', () => {
  const sp = Ar.spokenPreview(Ar.preview({start, end: paragon, route, summary, arrival}), arrival);
  assert.match(sp, /^Journey preview\. From Orchard MRT Station, Exit B to Paragon\. Wheelchair-profile route, about 8 minutes, 474 metres\./);
  assert.match(sp, /The mapped route ends about 40 metres from the map point for Paragon/);
  assert.match(sp, /Unknown: lift status/);
  assert.doesNotMatch(sp, /[·±]/);
  assert.ok(sp.split('. ').length <= 8, sp);
});

/* ---- Ask Pathway: the same data, deterministic replies */
const snap = (over = {}) => ({start, end: paragon, routes: [route], summaries: [summary], selected: 0, recommended: 0, prefs: {},
  preview: Ar.preview({start, end: paragon, route, summary, arrival}), arrival, guidance: {active: false, hasFix: false}, ...over});
const R = {hasRoute: true};
test('journey and arrival questions are recognised; trips still plan', () => {
  for (const [t, intent] of [['What should I know before leaving?', 'preview'], ['Give me a journey summary', 'preview'], ['How far is the journey?', 'distance'],
    ['How long will it take?', 'distance'], ['Where does this route end?', 'routeend'], ['Where will I end up?', 'routeend'], ['Which exit am I using?', 'exitwhich'],
    ['Have I reached my destination?', 'arrived'], ['Am I there yet?', 'arrived'], ['Have I arrived?', 'arrived'],
    ['Is the entrance accessible?', 'fact'], ['Are there stairs recorded?', 'fact'], ['What accessibility information is missing?', 'unverified']])
    assert.strictEqual(Ask.parse(t, R).intent, intent, t);
  assert.strictEqual(Ask.parse('How do I get to Paragon from Orchard MRT?', R).intent, 'plan');
  assert.strictEqual(Ask.parse('Is the lift working?', R).intent, 'live');
  assert.strictEqual(Ask.parse('Show me the exits', R).intent, 'exits');
});
test('preview, distance and route-end replies restate the planner’s data', () => {
  const p = Ask.previewReply(snap());
  assert.match(p.paras[0], /^From Orchard MRT Station, Exit B to Paragon\. Wheelchair-profile route: about 8 min, 474 m\.$/);
  assert.ok(p.list.includes(arrival.short)); assert.match(p.note, /hasn’t|Nothing here has been checked on site/);
  const d = Ask.distanceReply(snap());
  assert.match(d.paras[0], /about 474 m, about 8 min/); assert.match(d.note, /ends about 40 m from the destination’s map point, in a straight line; that last part isn’t mapped or included/);
  const e = Ask.routeEndReply(snap());
  assert.strictEqual(e.paras[0], arrival.sentence); assert.match(e.paras[2], /no entrance data/);
  for (const r of [Ask.previewReply({routes: []}), Ask.routeEndReply({routes: []}), Ask.distanceReply({routes: []})]) assert.match(r.paras[0], /^Plan a route first/);
});
test('the entrance answer uses the arrival details and never claims access', () => {
  const r = Ask.factReply('entrance', snap());
  assert.match(r.paras[0], /no data on accessible entrances/); assert.match(r.paras[0], /ends about 40 m from the map point for Paragon/);
  assert.ok(r.actions.some(a => a.do === 'arrival'));
  assert.doesNotMatch(Ask.replyText(r), /\b(is|are) (accessible|step-free)\b/);
});
test('which exit: the chosen exit, with what open data doesn’t say', () => {
  const r = Ask.exitWhichReply(snap());
  assert.match(r.paras[0], /^Leaving from Orchard MRT Station Exit B\.$/); assert.match(r.paras[1], /isn’t in open data/);
  assert.match(Ask.exitWhichReply(snap({start: {name: 'Orchard MRT Station', station: 'Orchard MRT Station'}})).paras[0], /no exit is chosen, so the route starts near the station centre/);
  assert.match(Ask.exitWhichReply(snap({start: {name: 'Home'}})).paras[0], /Neither your start nor your destination is an MRT station/);
});
test('“have I arrived?” never says yes without guidance and a GPS fix, and never confirms an entrance', () => {
  assert.match(Ask.arrivedReply(snap()).paras[0], /Guidance isn’t running/);
  assert.match(Ask.arrivedReply(snap({guidance: {active: true, hasFix: false}})).paras[0], /doesn’t have a GPS position yet/);
  assert.match(Ask.arrivedReply(snap({guidance: {active: true, hasFix: true, status: 'on_route', remaining: 300, accuracy: 12}})).paras[0], /^Not yet: your last GPS position \(±12 m\) is about 300 m/);
  assert.match(Ask.arrivedReply(snap({guidance: {active: true, hasFix: true, status: 'low_accuracy', remaining: 20, accuracy: 70}})).paras[0], /too imprecise/);
  const yes = Ask.arrivedReply(snap({guidance: {active: true, hasFix: true, status: 'arrived', remaining: 8, accuracy: 9}}));
  assert.match(yes.paras[0], /^Your last GPS position \(±9 m\) suggests you’re near the end of the mapped route to Paragon\. That isn’t proof: GPS can be wrong by more than it reports, especially near tall buildings\. Pathway has no entrance data/);
  const stale = Ask.arrivedReply(snap({guidance: {active: true, hasFix: false, stale: true, age: 45, status: null}}));
  assert.match(stale.paras[0], /hasn’t had a GPS update for about 45 seconds, so your last position may be out of date/);
  assert.match(Ask.distanceReply(snap({guidance: {active: true, hasFix: true, status: 'arrived', remaining: 6, accuracy: 8}})).paras[1], /^By GPS, you appear to be near the end of the mapped route\.$/);
  assert.strictEqual(yes.paras[1], arrival.sentence);
  for (const g of [{active: false}, {active: true, hasFix: true, status: 'arrived', remaining: 5, accuracy: 5}])
    assert.doesNotMatch(Ask.replyText(Ask.arrivedReply(snap({guidance: g}))), /(^|\. )(Yes|You have arrived|You’ve arrived|You’ve reached the entrance)\b/);
  assert.match(Ask.arrivedReply({routes: []}).paras[0], /no route yet/);
});
