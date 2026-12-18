// Ask Pathway (rule-based conversation): request matching and replies built only from route data. node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Access = require('../public/access.js');
const Ask = require('../public/ask.js');

/* ------------------------------------------------------------ the requests from the Phase 6 brief */
test('recognises the example requests and extracts places and preferences', () => {
  const p = (t, ctx) => Ask.parse(t, ctx);
  let r = p('I want to go from Orchard MRT to Paragon.');
  assert.deepStrictEqual([r.intent, r.from, r.to], ['plan', 'orchard mrt', 'paragon']);
  r = p('I’m at Orchard MRT and use a wheelchair. How do I get to Paragon?');
  assert.deepStrictEqual([r.intent, r.from, r.to, r.prefs], ['plan', 'orchard mrt', 'paragon', [{need: 'wheelchair'}]]);
  r = p('I use a wheelchair. Can you help me compare routes?');
  assert.deepStrictEqual([r.intent, r.prefs], ['compare', [{need: 'wheelchair'}]]);
  assert.deepStrictEqual(p('I prefer less walking.').prefs, [{key: 'shorter'}]);
  assert.strictEqual(p('Can you explain why this route is longer?', {hasRoute: true}).intent, 'compare');
  assert.deepStrictEqual([p('What does no stairs recorded mean?').intent, p('What does no stairs recorded mean?').term], ['term', 'nostairs']);
  r = p('I can’t use this staircase. Is there another route?', {hasRoute: true});
  assert.deepStrictEqual([r.intent, r.kinds], ['avoid', ['stairs']]);
  assert.strictEqual(p('Which parts of this route are not verified?', {hasRoute: true}).intent, 'unverified');
  assert.strictEqual(p('Can you explain the directions more simply?', {hasRoute: true}).intent, 'simpler');
});

test('questions about live conditions are never treated as route requests', () => {
  for (const [t, topic] of [['Is the lift working?', 'lift'], ['Is the lift at Orchard working today?', 'lift'], ['Is it safe to cross here?', 'safe'],
    ['Will it rain?', 'shelter'], ['Is the crossing signal audible?', 'signals'], ['Is the escalator broken?', 'escalator']]) {
    const r = Ask.parse(t, {hasRoute: true});
    assert.deepStrictEqual([r.intent, r.topic], ['live', topic], t);
  }
});

test('place wording: bare "A to B", current location, answers to a follow-up question, and navigation phrases', () => {
  assert.deepStrictEqual(['from', 'to'].map(k => Ask.parse('Orchard MRT to Paragon')[k]), ['orchard mrt', 'paragon']);
  const g = Ask.parse('from my location to Paragon');
  assert.deepStrictEqual([g.fromGPS, g.from, g.to], [true, '', 'paragon']);
  assert.strictEqual(Ask.parse('Paragon', {awaiting: 'end'}).to, 'paragon');
  assert.strictEqual(Ask.parse('Orchard MRT', {awaiting: 'start'}).from, 'orchard mrt');
  assert.strictEqual(Ask.parse('How do I get to Tan Tock Seng Hospital avoiding stairs').to, 'tan tock seng hospital');
  assert.strictEqual(Ask.parse('Back to the map').intent, 'overview');
  assert.strictEqual(Ask.parse('Show me the routes').intent, 'overview');
});

test('negation: "I don’t use a wheelchair" does not turn on wheelchair settings', () => {
  const r = Ask.parse('I do not use a wheelchair, but avoid stairs');
  assert.deepStrictEqual(r.prefs, [{key: 'avoidstairs'}]);
});

test('requests it cannot handle are reported as not understood, not guessed', () => {
  for (const t of ['Book me a taxi', 'What is the capital of France', 'asdfgh']) assert.strictEqual(Ask.parse(t).intent, 'unknown', t);
  const reply = Ask.unknownReply({});
  assert.match(reply.paras[0], /didn’t understand/);
  assert.ok(reply.actions.some(a => a.label === 'Use the planner instead'));
});

/* ------------------------------------------------------------ place matching */
test('a clear match is used; same-name places some way apart, or vague results, become a choice', () => {
  const st = {name: 'Orchard MRT Station', source: 'lta', lat: 1.3042, lng: 103.8320};
  assert.strictEqual(Ask.pickPlace('Orchard MRT', [{name: 'Orchard', lat: 1.3048, lng: 103.8318}, st]).choice, st);
  const para = {name: 'Paragon', lat: 1.3035, lng: 103.8355};
  assert.strictEqual(Ask.pickPlace('Paragon', [para, {name: 'Paragon Medical Suites', lat: 1.3037, lng: 103.8357}]).choice, para);
  const lib = Ask.pickPlace('National Library', [{name: 'National Library', lat: 1.2976, lng: 103.8545}, {name: 'National Library', lat: 1.2600, lng: 103.8200}]);
  assert.strictEqual(lib.options.length, 2);
  assert.strictEqual(Ask.pickPlace('Somewhere', [{name: 'Orchard Road', approximate: true, lat: 1.30, lng: 103.83}]).options.length, 1);
  assert.deepStrictEqual(Ask.pickPlace('x', []).options, []);
});

/* ------------------------------------------------------------ replies only restate route data */
const steps = [{instruction: 'Walk east on the footway.', short: 'Walk east.', kind: 'walk', distance_m: 60, shape_index: 0},
  {instruction: 'Take the stairs.', short: 'Take the stairs.', kind: 'stairs', distance_m: 10, shape_index: 3},
  {instruction: 'Cross the road.', short: 'Cross.', kind: 'crossing', distance_m: 12, shape_index: 5},
  {instruction: 'You have arrived.', short: 'Arrive.', kind: 'arrive', distance_m: 0, shape_index: 8}];
const wheel = {label: 'Wheelchair-profile route', profile: 'wheelchair', distance_m: 1002, duration_s: 900, counts: {stairs: 0, elevator: 0, crossing: 3}, steps: steps.filter(s => s.kind !== 'stairs')};
const standard = {label: 'Standard walking route', profile: 'standard', distance_m: 567, duration_s: 420, counts: {stairs: 2, elevator: 0, crossing: 1}, steps};
const E = (use, len) => ({use, length_m: len, surface: 'paved', tunnel: false, bridge: false, indoor: false, sidewalk: ''});
const sumW = Access.summarise({...wheel, geometry: []}, {edges: [E('footway', 900), E('pedestrian_crossing', 5), E('footway', 50), E('pedestrian_crossing', 5), E('footway', 30), E('pedestrian_crossing', 5)]}, {end: {name: 'Paragon'}});
const sumS = Access.summarise({...standard, geometry: []}, {edges: [E('footway', 300), E('steps', 8), E('footway', 100), E('steps', 6), E('pedestrian_crossing', 5), E('footway', 140)]}, {end: {name: 'Paragon'}});
const snap = (over = {}) => ({start: {name: 'Orchard MRT Station'}, end: {name: 'Paragon'}, routes: [wheel, standard], summaries: [sumW, sumS], selected: 0, recommended: 0,
  tagLabel: 'Best match', prefs: {stepfree: true, lifts: true}, exclude: 0, ...over});

test('route list reply: every number and label comes from the routes and their summaries', () => {
  const r = Ask.routesReply(snap());
  assert.match(r.list[0], /^Wheelchair-profile route \(Best match, selected\): 15 min, 1\.0 km\. No stairs recorded/);
  assert.match(r.list[1], /^Standard walking route: 7 min, 567 m\. 2 stair sections/);
  assert.match(r.note, /Not verified as accessible/);
  assert.ok(r.actions.some(a => a.do === 'select' && a.arg === 1));
});

test('route failure: says routing is unavailable instead of describing the straight line as a route', () => {
  const r = Ask.routesReply(snap({routes: [{illustrative: true, label: 'Straight-line illustration', steps: [], counts: {}}], summaries: []}));
  assert.match(r.paras[0], /routing service didn’t respond/);
  assert.match(r.paras[0], /isn’t a path you can follow/);
  assert.ok(!r.list);
});

test('comparison explains the actual differences and why one is marked best match', () => {
  const r = Ask.compareReply(snap());
  const text = r.paras.join(' ');
  assert.match(text, /8 min longer/);
  assert.match(text, /435 m more walking/);
  assert.match(text, /2 fewer stair sections/);
  assert.match(text, /2 more road crossings/);
  assert.match(text, /because wheelchair-profile routing is on/);
  assert.doesNotMatch(text, /step-free route|accessible route|verified route|ramp|shelter/i); // nothing the data doesn't record
});

test('comparison while details are loading uses the directions and says so', () => {
  const r = Ask.compareReply(snap({summaries: [{loading: true}, {loading: true}]}));
  assert.match(r.paras.join(' '), /2 fewer stair sections/);
  assert.match(r.paras.join(' '), /still loading/);
});

test('lift question: no live lift data, and only offers to avoid lifts the route actually has', () => {
  const r = Ask.liveReply('lift', snap());
  assert.match(r.paras[0], /no live lift information/);
  assert.match(r.paras[0], /don’t include any lifts/);
  assert.deepStrictEqual(r.actions, []);
  const withLift = {...wheel, steps: wheel.steps.concat([{instruction: 'Take the lift.', kind: 'elevator', shape_index: 6}])};
  const r2 = Ask.liveReply('lift', snap({routes: [withLift, standard]}));
  assert.match(r2.paras[0], /include 1 lift\./);
  assert.strictEqual(r2.actions[0].do, 'avoidmenu');
  assert.match(Ask.liveReply('safe', snap()).paras[0], /can’t tell whether a route or crossing is safe/);
});

test('unverified reply lists the unknowns from the summary, and says the rest is unchecked map data', () => {
  const r = Ask.unverifiedReply(snap());
  for (const label of ['Lift status', 'Kerbs and ramps', 'Slopes', 'Covered walkways', 'Seating and rest points']) assert.ok(r.list.some(l => l.startsWith(label + ':')), label);
  assert.match(r.note, /hasn’t been checked on site/);
  assert.ok(Ask.unverifiedReply({routes: []}).list.length >= 5); // with no route: the general list
});

test('avoid: lists only the matching points on the selected route and asks which one', () => {
  const r = Ask.avoidReply(snap({selected: 1}), ['stairs']);
  const avoid = r.actions.filter(a => a.do === 'avoid');
  assert.deepStrictEqual(avoid.map(a => a.arg), [1]);
  assert.match(avoid[0].label, /^Stairs at step 2: Take the stairs\./);
  assert.ok(r.actions.some(a => a.do === 'cancel'));
  const none = Ask.avoidReply(snap({selected: 0}), ['stairs']);
  assert.match(none.paras[0], /don’t list any stairs/);
  assert.ok(Ask.avoidReply({routes: []}).paras[0].startsWith('Plan a route first'));
});

test('directions: simpler wording uses the short instructions from the route', () => {
  const r = Ask.directionsReply(snap({selected: 1}), true);
  assert.deepStrictEqual(r.list, ['1. Walk east, 60 m.', '2. Take the stairs (stairs), 10 m.', '3. Cross (road crossing), 12 m.', '4. Arrive.']);
  assert.match(r.note, /GPS is approximate/);
});

test('every term it explains exists, and unknown terms get the list rather than a guess', () => {
  for (const t of Ask.TERMS) assert.ok(Ask.termReply(t.id).paras[0].startsWith('“' + t.title + '”'));
  assert.match(Ask.termReply(null).paras[0], /I can explain these labels/);
});

test('suggestions change once a route exists', () => {
  assert.ok(Ask.suggestions({routes: []}).includes('Orchard MRT to Paragon'));
  assert.ok(Ask.suggestions(snap()).includes('Why are these routes different?'));
});
