// Ask Pathway (rule-based conversation): request matching and replies built only from route data. node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Access = require('../public/access.js');
const Ask = require('../public/ask.js');

/* ------------------------------------------------------------ the requests from the Phase 6 brief */
const P = (t, ctx) => Ask.parse(t, ctx), R = {hasRoute: true};
const on = key => ({key, on: true}), off = key => ({key, on: false});

test('recognises the original example requests and extracts places and preferences', () => {
  let r = P('I want to go from Orchard MRT to Paragon.');
  assert.deepStrictEqual([r.intent, r.from, r.to], ['plan', 'orchard mrt', 'paragon']);
  r = P('I’m at Orchard MRT and use a wheelchair. How do I get to Paragon?');
  assert.deepStrictEqual([r.intent, r.from, r.to, r.prefs], ['plan', 'orchard mrt', 'paragon', [{need: 'wheelchair', on: true}]]);
  r = P('I use a wheelchair. Can you help me compare routes?');
  assert.deepStrictEqual([r.intent, r.prefs], ['compare', [{need: 'wheelchair', on: true}]]);
  assert.deepStrictEqual(P('I prefer less walking.').prefs, [on('shorter')]);
  assert.strictEqual(P('Can you explain why this route is longer?', R).intent, 'compare');
  assert.deepStrictEqual([P('What does no stairs recorded mean?').intent, P('What does no stairs recorded mean?').term], ['term', 'nostairs']);
  r = P('I can’t use this staircase. Is there another route?', R);
  assert.deepStrictEqual([r.intent, r.kinds], ['avoid', ['stairs']]);
  assert.strictEqual(P('Which parts of this route are not verified?', R).intent, 'unverified');
  assert.strictEqual(P('Can you explain the directions more simply?', R).intent, 'simpler');
});

/* Refinement: each case below was misread before (see docs/ask-pathway.md, "Refinement audit"). */
test('refinement brief sentences: casual wording, several needs in one message, and follow-ups about a route', () => {
  const cases = [
    ['I need to get to Paragon but I can’t walk too far', {}, {intent: 'plan', to: 'paragon', prefs: [on('shorter')]}],
    ['I’m at Orchard MRT and I want to avoid stairs', {}, {intent: 'plan', from: 'orchard mrt', prefs: [on('avoidstairs')]}],
    ['easier route for my mum who uses a walker', {}, {intent: 'prefs', prefs: [{need: 'mobility', on: true}]}],
    ['I don’t want to walk too much', {}, {intent: 'prefs', prefs: [on('shorter')]}],
    ['difference between these two routes', R, {intent: 'compare'}],
    ['Is there a way without using the lift?', R, {intent: 'avoid', kinds: ['elevator'], prefs: [off('lifts')]}],
    ['I can’t take this staircase', R, {intent: 'avoid', kinds: ['stairs']}],
    ['Are there any accessible entrances?', R, {intent: 'fact', topic: 'entrance'}],
    ['make the directions easier to follow', R, {intent: 'simpler'}],
    ['What if the lift isn’t working?', R, {intent: 'live', topic: 'lift'}],
    ['Does this route have shelter?', R, {intent: 'live', topic: 'shelter'}],
    ['Is it step free?', R, {intent: 'fact', topic: 'access'}],
    ['where is the nearest lift', R, {intent: 'fact', topic: 'liftwhere'}],
    ['get to Paragon from Orchard MRT', {}, {intent: 'plan', from: 'orchard mrt', to: 'paragon'}],
    ['to paragon', {}, {intent: 'plan', to: 'paragon'}],
    ['I push a pram', {}, {intent: 'prefs', prefs: [{need: 'pram', on: true}]}],
  ];
  for (const [t, ctx, want] of cases) {
    const r = P(t, ctx);
    for (const [k, v] of Object.entries(want)) assert.deepStrictEqual(r[k], v, t + ' → ' + k);
  }
});

test('negation: what someone doesn’t need never switches that setting on', () => {
  assert.deepStrictEqual(P('I do not use a wheelchair, but avoid stairs').prefs, [{need: 'wheelchair', on: false}, on('avoidstairs')]);
  assert.deepStrictEqual(P('I dont use a wheelchair').prefs, [{need: 'wheelchair', on: false}]);
  assert.deepStrictEqual(P('I dont need to avoid stairs').prefs, [off('avoidstairs')]);
  assert.deepStrictEqual(P('Is there a way without using the lift?').prefs, [off('lifts')]); // was: turned Prefer lifts ON
  assert.deepStrictEqual(P('avoid stairs and lifts').prefs, [on('avoidstairs'), off('lifts')]);
  // A question about step-free access is answered from the data, not treated as a setting.
  assert.deepStrictEqual(P('Is it step free?', R).prefs, []);
  // "wheelchair profile route" names a route; it doesn't say the person uses a wheelchair.
  assert.ok(!P('What does wheelchair profile route mean?').prefs.length);
});

test('changing your mind: later wording turns settings off, contradictions in one message are asked about', () => {
  assert.deepStrictEqual(P('Actually stairs are fine').prefs, [off('avoidstairs')]);
  assert.deepStrictEqual(P('Actually I can use stairs').prefs, [off('avoidstairs')]);
  const c = P('I want to avoid stairs but I prefer stairs');
  assert.deepStrictEqual([c.intent, c.about, c.feature, c.prefs], ['clarify', 'conflict', 'stairs', []]);
  for (const t of ['undo', 'Undo that', 'change it back', 'put it back please']) assert.strictEqual(P(t).intent, 'undo', t);
});

test('spelling mistakes in need words are corrected; place names are left as typed', () => {
  assert.deepStrictEqual(P('avoid stiars please').prefs, [on('avoidstairs')]);
  assert.deepStrictEqual(P('I cant wlak far').prefs, [on('shorter')]);
  assert.deepStrictEqual(P('I use a wheelchiar').prefs, [{need: 'wheelchair', on: true}]);
  assert.strictEqual(Ask.fixTypos('stiars elevtor'), 'stairs elevator');
  assert.strictEqual(Ask.fixTypos('form'), 'form'); // short words: only a swapped pair of letters is corrected, and only for need words
  assert.strictEqual(P('Orchard MRT to Paragno').to, 'paragno'); // place search handles place spelling
});

test('ambiguous or incomplete requests get a question, not a guess', () => {
  const about = t => { const r = P(t, R); return [r.intent, r.about]; };
  assert.deepStrictEqual(about('easier'), ['clarify', 'easier']);
  assert.deepStrictEqual(about('stairs'), ['clarify', 'feature']);
  assert.deepStrictEqual(about('take me home'), ['clarify', 'saved']);
  assert.deepStrictEqual(about('I use a cane'), ['clarify', 'cane']);
  assert.deepStrictEqual(about('Raffles'), ['clarify', 'place']);
  assert.deepStrictEqual(P('I am blind').notes, ['vision']);
  assert.deepStrictEqual(P('I am deaf').notes, ['hearing']);
  assert.deepStrictEqual(P('I am blind').prefs, []); // a vision need doesn't change routing
});

test('questions about live conditions are never treated as route requests', () => {
  for (const [t, topic] of [['Is the lift working?', 'lift'], ['Is the lift at Orchard working today?', 'lift'], ['Is it safe to cross here?', 'safe'],
    ['Will it rain?', 'shelter'], ['Is the crossing signal audible?', 'signals'], ['Is the escalator broken?', 'escalator'], ['Is the mall open?', 'hours']]) {
    const r = P(t, R);
    assert.deepStrictEqual([r.intent, r.topic], ['live', topic], t);
  }
});

test('place wording: bare "A to B", current location, answers to a follow-up question, and navigation phrases', () => {
  assert.deepStrictEqual(['from', 'to'].map(k => P('Orchard MRT to Paragon')[k]), ['orchard mrt', 'paragon']);
  const g = P('from my location to Paragon');
  assert.deepStrictEqual([g.fromGPS, g.from, g.to], [true, '', 'paragon']);
  assert.strictEqual(P('Paragon', {awaiting: 'end'}).to, 'paragon');
  assert.strictEqual(P('Orchard MRT', {awaiting: 'start'}).from, 'orchard mrt');
  assert.strictEqual(P('How do I get to Tan Tock Seng Hospital avoiding stairs').to, 'tan tock seng hospital');
  assert.strictEqual(P('Back to the map').intent, 'overview');
  assert.strictEqual(P('Show me the routes').intent, 'overview');
  // "to" followed by a verb isn't a destination
  for (const t of ['the directions are hard to follow', 'I want to avoid stairs']) assert.ok(!P(t).to, t);
});

test('requests outside what Pathway does are named as such; nonsense is not guessed at', () => {
  assert.deepStrictEqual([P('Book me a taxi').intent, P('Book me a taxi').what], ['outside', 'book or order anything']);
  assert.strictEqual(P('What is the capital of France').intent, 'unknown');
  const reply = Ask.unknownReply({});
  assert.match(reply.paras[0], /didn’t understand/);
  assert.match(reply.paras[0], /fixed rules/);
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
  tagLabel: 'Suggested', prefs: {stepfree: true, lifts: true}, exclude: 0, prefLabels: {avoidstairs: 'Avoid stairs', shorter: 'Shorter distance', lifts: 'Prefer lifts', stepfree: 'Step-free where possible'}, ...over});

test('route reply: compact cards whose numbers and labels come from the routes and their summaries', () => {
  const r = Ask.routesReply(snap());
  assert.deepStrictEqual(r.cards.map(c => [c.label, c.time, c.dist, c.selected, c.tags]),
    [['Wheelchair-profile route', '15 min', '1.0 km', true, ['Suggested']], ['Standard walking route', '7 min', '567 m', false, []]]);
  assert.deepStrictEqual(r.cards[1].facts, ['2 stair sections', 'No lifts', '1 crossing']);
  assert.match(r.note, /^From map data\./);
  assert.match(r.note, /can’t verify that any route is step-free/);
  assert.match(Ask.routesReply(snap({prefs: {}})).note, /Not verified as accessible/);
  assert.match(Ask.cardText(r.cards[0]), /^Wheelchair-profile route \(Suggested\), selected: 15 min, 1\.0 km\. No stairs recorded/);
  assert.deepStrictEqual(r.actions.map(a => a.label), ['Show on the map'], 'one decision: choosing a route; follow-up questions are suggestions');
  assert.deepStrictEqual(Ask.suggestions(snap()).slice(0, 2), ['Which route is better?', 'What isn’t known?']);
});

test('trade-off: when two preferences pull in different directions, the reply says so in one line instead of hiding it', () => {
  const r = Ask.routesReply(snap({prefs: {avoidstairs: true, shorter: true}}));
  assert.match(r.after[0], /^Trade-off: the wheelchair-profile route has fewer recorded stairs/);
  assert.match(r.after[0], /435 m longer/);
  assert.deepStrictEqual(Ask.routesReply(snap()).after, []);
});

test('route failure: says routing is unavailable instead of describing the straight line as a route', () => {
  const r = Ask.routesReply(snap({routes: [{illustrative: true, label: 'Straight-line illustration', steps: [], counts: {}}], summaries: []}));
  assert.match(r.paras[0], /routing service didn’t respond/);
  assert.match(r.paras[0], /isn’t a path you can follow/);
  assert.ok(!r.list);
});

test('comparison lists the actual differences, gives no verdict, and says why one is marked best match', () => {
  const r = Ask.compareReply(snap()), text = [].concat(r.paras, r.list, r.after, r.note).join(' ');
  assert.match(r.paras[0], /depends on what matters to you/);
  assert.ok(r.list.includes('Shorter: standard walking (567 m vs 1.0 km).'));
  assert.ok(r.list.includes('Fewer recorded stair sections: wheelchair-profile (none vs 2).'));
  assert.ok(r.list.includes('Fewer road crossings: standard walking (1 vs 3).'));
  assert.match(text, /because wheelchair-profile routing is on/);
  assert.match(r.note, /Unknown for both: lift status/);
  assert.doesNotMatch(text, /step-free route|accessible route|verified route|ramp|safer|you should/i); // nothing the data doesn't record
});

test('comparison while details are loading uses the directions and says so', () => {
  const r = Ask.compareReply(snap({summaries: [{loading: true}, {loading: true}]}));
  assert.ok(r.list.some(l => /stair sections/.test(l)));
  assert.match(r.after.join(' '), /still loading/);
});

test('questions about what the route has are answered from map data, with what it can’t know', () => {
  const access = Ask.factReply('access', snap());
  assert.strictEqual(access.kind, 'nodata');
  assert.match(access.paras[0], /can’t confirm .* step-free/);
  assert.match(access.paras[1], /records no stairs on it, and 2 stair sections/);
  const ent = Ask.factReply('entrance', snap());
  assert.match(ent.paras[0], /no data on accessible entrances/);
  assert.match(ent.paras[0], /destination’s map point, not at a particular entrance/);
  assert.doesNotMatch(Ask.factReply('entrance', {routes: []}).paras[0], /Your route/);
  assert.deepStrictEqual(Ask.factReply('stairs', snap()).list, ['Wheelchair-profile route: none in map data.', 'Standard walking route: 2 stair sections in map data.']);
  assert.match(Ask.factReply('lifts', snap()).note, /working isn’t known/);
  assert.match(Ask.factReply('liftwhere', snap()).paras.join(' '), /can’t search for the nearest lift/);
});

test('settings replies: one short sentence, say whether it is for this journey, and never promise a verified route', () => {
  const r = Ask.prefsReply({on: ['avoidstairs', 'shorter'], off: [], needs: [], before: {x: 1}}, snap());
  assert.strictEqual(r.paras[0], 'I’ll prefer fewer recorded stairs and shorter walking for this journey.');
  assert.deepStrictEqual(r.list, ['Fewer recorded stairs: Pathway suggests the option with the fewest stairs recorded in map data.', 'Shorter walking: Pathway suggests the shorter of the two options. It doesn’t search for other routes.']);
  // Changes from Ask are for this journey only unless saved; Undo stays last.
  assert.deepStrictEqual(r.actions, [{do: 'keepprefs', label: 'Save for future journeys', primary: false}, {do: 'undo', arg: {x: 1}, label: 'Undo', primary: false}]);
  const brief = Ask.prefsReply({on: ['avoidstairs', 'shorter'], off: [], needs: [], before: {}}, snap(), {brief: true});
  assert.deepStrictEqual(brief.paras, ['I’ll prefer fewer recorded stairs and shorter walking for this journey.']); // one line, so what follows stays in view on a phone
  assert.strictEqual(brief.note, '', 'no repeated disclaimer: the routes that follow carry it');
  assert.match(Ask.prefsReply({on: ['lifts'], off: [], needs: [], before: {}}, snap()).paras[1], /recalculates the routes/);
  const wOff = Ask.prefsReply({on: [], off: ['stepfree'], needs: [{need: 'wheelchair', on: false}], before: {}}, snap());
  assert.deepStrictEqual(wOff.paras, ['Noted: not a wheelchair user. I’ll stop preferring wheelchair-profile routes for this journey.']);
  assert.match(Ask.prefsReply({on: [], off: ['lifts'], needs: [], before: {}}, snap()).paras.join(' '), /can’t avoid every lift/);
  assert.deepStrictEqual(Ask.prefsReply({on: [], off: [], needs: [], before: {}}, snap()).actions, []);
  assert.doesNotMatch(Ask.replyText(r), /verified route|guaranteed|safe route/i);
  for (const k of Object.keys(Ask.EFFECTS)) assert.doesNotMatch(Ask.EFFECTS[k].text, /guarantee|verified|safe|accessible route/i, k);
  assert.deepStrictEqual(Object.keys(Ask.EFFECTS).filter(k => Ask.EFFECTS[k].effect === 'route'), ['lifts']); // the only setting that changes the calculation
});

test('vision and hearing needs are noted without changing routes; Audio mode is offered, not switched on', () => {
  const r = Ask.needsReply(['vision', 'hearing']);
  assert.match(r.paras[0], /Turning it on is up to you/);
  assert.match(r.paras[1], /shown as text/);
  assert.deepStrictEqual(r.actions, [{do: 'audiomode', label: 'Turn on Audio mode', primary: false}]);
});

test('clarifying questions offer the likely answers as buttons', () => {
  const c = q => Ask.clarifyReply(q, snap());
  assert.deepStrictEqual(c({about: 'easier'}).actions.map(a => a.label), ['Explain the directions more simply', 'Avoid stairs', 'Less walking']);
  assert.match(c({about: 'conflict', feature: 'stairs'}).paras[0], /haven’t changed anything/);
  assert.match(c({about: 'saved'}).paras[0], /doesn’t keep a home or work address/);
  assert.match(c({about: 'place', place: 'raffles'}).paras[0], /Is “raffles” a place\?/);
  for (const q of [{about: 'easier'}, {about: 'feature', feature: 'stairs'}, {about: 'conflict', feature: 'stairs'}, {about: 'saved'}, {about: 'cane'}, {about: 'place', place: 'x'}]) assert.strictEqual(c(q).kind, 'clarify');
});

test('five kinds of “can’t help”: each is worded differently and none repeats itself', () => {
  const unsupported = Ask.unknownReply(snap(), 0), again = Ask.unknownReply(snap(), 1);
  assert.strictEqual(unsupported.kind, 'unsupported');
  assert.notStrictEqual(again.paras[0], unsupported.paras[0]);
  assert.match(again.paras[0], /planner might be quicker/);
  assert.match(again.paras[0], /Your route is still there/);
  assert.strictEqual(again.actions[0].do, 'overview');
  const o1 = Ask.outsideReply('book or order anything', snap(), 0), o2 = Ask.outsideReply('book or order anything', snap(), 1);
  assert.notStrictEqual(o1.paras[0], o2.paras[0]);
  assert.strictEqual(Ask.liveReply('lift', snap()).kind, 'nodata');
  assert.strictEqual(Ask.clarifyReply({about: 'easier'}, snap()).kind, 'clarify');
  const fail = Ask.routesReply(snap({routes: [{illustrative: true, label: 'Straight-line illustration', steps: [], counts: {}}], summaries: []}));
  assert.strictEqual(fail.kind, 'failure');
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
  assert.ok(Ask.suggestions(snap()).includes('Which route is better?'));
  assert.ok(Ask.suggestions(snap()).includes('I can’t use these stairs'));
});

test('replyText includes a confirmation question after the explanation, so it is spoken and announced too', () => {
  const t = Ask.replyText({paras: ['You already have a route from A to B.'], question: 'Replace it with a route from C to B?'});
  assert.strictEqual(t, 'You already have a route from A to B. Replace it with a route from C to B?');
});

test('a lasting change is recognised ("always", "from now on") and the reply says it was saved', () => {
  assert.strictEqual(Ask.parse('I always want to avoid stairs').permanent, true);
  assert.strictEqual(Ask.parse('From now on avoid stairs').permanent, true);
  assert.strictEqual(Ask.parse('avoid stairs').permanent, false);
  const r = Ask.prefsReply({on: ['avoidstairs'], off: [], needs: [], before: {}, permanent: true}, snap());
  assert.strictEqual(r.paras[0], 'Saved. I’ll prefer fewer recorded stairs on future journeys too.');
  assert.ok(!r.actions.some(a => a.do === 'keepprefs'), 'nothing to keep: it is already saved');
});
