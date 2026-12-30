// Journey Accessibility Summary + search reliability (no network): node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const Access = require('../public/access.js');
const P = require('../public/providers.js');

const route = {label: 'Wheelchair-profile route', profile: 'wheelchair', duration_s: 1200, distance_m: 1300, counts: {stairs: 0, elevator: 1, crossing: 2},
  geometry: [[1.3046, 103.8318], [1.3030, 103.8350], [1.3004, 103.8390]]};
const E = (use, len, extra = {}) => ({use, length_m: len, surface: 'paved', tunnel: false, bridge: false, indoor: false, sidewalk: '', ...extra});
const edges = [E('footway', 80, {tunnel: true}), E('footway', 60, {tunnel: true}), E('pedestrian_crossing', 4), E('pedestrian_crossing', 5), E('footway', 100),
  E('elevator', 3), E('steps', 12), E('footway', 50, {surface: 'compacted'}), E('road', 40), E('pedestrian_crossing', 6), E('footway', 30, {bridge: true})];

test('summary describes what map data records, with a confidence level on every item', () => {
  const s = Access.summarise(route, {edges, retrieved: '2026-11-27T00:00:00Z'}, {});
  const by = k => s.items.find(i => i.key === k);
  assert.strictEqual(by('stairs').text, '1 stair section recorded in map data (about 12 m)');
  assert.match(by('lifts').text, /1 lift on this route in map data\. Working status unknown/);
  assert.match(by('crossings').text, /^2 road crossings recorded/); // consecutive crossing edges count once
  assert.match(by('underpass').text, /About 140 m underground/);
  assert.match(by('roadside').text, /40 m along roads/);
  assert.match(by('surface').text, /50 m recorded as unpaved or compacted/);
  assert.match(by('bridges').text, /1 bridge section/);
  for (const i of s.items) assert.ok(['verified', 'community', 'report', 'unknown'].includes(i.confidence), i.key);
  for (const k of ['lift-status', 'kerbs', 'slopes', 'shelter', 'seating']) assert.strictEqual(by(k).confidence, 'unknown');
  assert.ok(!s.items.some(i => /step-free|accessible route|working lift|safe/i.test(i.text.replace(/Working status unknown|isn’t in open data/g, ''))), 'no overclaiming words');
  assert.ok(!('score' in s), 'no overall score');
});

test('no stairs is phrased as "none recorded", never "step-free"', () => {
  const s = Access.summarise(route, {edges: [E('footway', 300)]}, {});
  assert.strictEqual(s.items.find(i => i.key === 'stairs').text, 'No stairs recorded in map data');
  assert.strictEqual(Access.chip(s.headline[0]), 'No stairs recorded');
});

test('official MRT exit arrival is "verified" for location only; access stays unknown', () => {
  const s = Access.summarise(route, {edges}, {end: {name: 'Somerset MRT Station, Exit B', station: 'Somerset MRT Station', exit: 'Exit B'}, exitsMeta: {updated: '2026-10-16'}});
  const end = s.items.find(i => i.key === 'end-exit');
  assert.strictEqual(end.confidence, 'verified');
  assert.match(end.text, /official LTA data \(updated 2026-10-16\)\. Lift or step-free access at this exit isn’t in open data/);
  const plain = Access.summarise(route, {edges}, {end: {name: 'Paragon'}});
  assert.strictEqual(plain.items.find(i => i.key === 'end-entrance').confidence, 'unknown');
});

test('nearby demo reports appear as "report", far ones do not', () => {
  const reports = [{category: 'Lift not working', lat: 1.3030, lng: 103.8351}, {category: 'Blocked path', lat: 1.32, lng: 103.86}];
  const s = Access.summarise(route, {edges}, {reports});
  const r = s.items.find(i => i.key === 'reports');
  assert.strictEqual(r.confidence, 'report'); assert.match(r.text, /^1 demo report near this route: Lift not working\. Saved on this device only; not verified/);
});

test('without segment details, the summary says so instead of guessing', () => {
  const s = Access.summarise(route, null, {});
  assert.strictEqual(s.items.find(i => i.key === 'details').confidence, 'unknown');
  assert.ok(!s.complete);
});

test('trade-offs and spoken summary separate recorded facts from unknowns', () => {
  const a = Access.summarise(route, {edges}, {}), b = Access.summarise({...route, duration_s: 900, distance_m: 1000}, {edges: [E('steps', 10), E('steps', 1, {}), E('footway', 5), E('steps', 8)]}, {});
  const line = Access.compare(a, b, route, {label: 'Standard walking route', duration_s: 900, distance_m: 1000});
  assert.match(line, /^Compared with standard walking route: 5 min longer, 300 m more walking, 1 fewer stair section/);
  const sp = Access.spoken(a, 'Option 1');
  assert.match(sp, /^Option 1: 1 stair section recorded/); assert.match(sp, /Unknown: lift status, kerbs and ramps, slopes, covered walkways, seating and rest points\.$/);
});

// ---- search reliability
const EXITS = fs.readFileSync(path.join(__dirname, '..', 'public', 'data', 'mrt-exits.json'), 'utf8');
function mockFetch(handlers) {
  const calls = [];
  global.fetch = async url => { calls.push(String(url)); for (const [re, fn] of handlers) if (re.test(url)) return fn(url); throw new TypeError('no route'); };
  return calls;
}
const ok = body => ({ok: true, status: 200, json: async () => (typeof body === 'string' ? JSON.parse(body) : body)});
const NOM = [{lat: '1.3035', lon: '103.8355', name: 'Paragon', addresstype: 'building', address: {road: 'Orchard Road', house_number: '290', postcode: '238859', country_code: 'sg'}},
  {lat: '48.85', lon: '2.35', name: 'Paris', address: {country_code: 'fr'}}];

test('official MRT stations are found locally, closest name first, with exits', async () => {
  mockFetch([[/mrt-exits/, () => ok(EXITS)]]);
  const r = await P.searchLocal('orchard mrt');
  assert.strictEqual(r[0].name, 'Orchard MRT Station'); assert.strictEqual(r[0].source, 'lta');
  const ex = await P.searchLocal('somerset exit b');
  assert.ok(ex.length >= 1);
});

test('station search matches whole words or word starts, not letters inside "Station"', async () => {
  mockFetch([[/mrt-exits/, () => ok(EXITS)]]);
  // "ion" is inside "Stat-ion": it used to match every station, so "ION Orchard" picked Orchard MRT Station first.
  assert.deepStrictEqual((await P.searchLocal('ION Orchard')).map(r => r.name), []);
  assert.deepStrictEqual((await P.searchLocal('ion')).map(r => r.name), []);
  // Still found: as-you-type prefixes, multi-word names, names written as one word or two, LRT stations.
  assert.strictEqual((await P.searchLocal('orch'))[0].name, 'Orchard MRT Station');
  assert.strictEqual((await P.searchLocal('harbour front'))[0].name, 'Harbourfront MRT Station');
  assert.strictEqual((await P.searchLocal('harbourfront mrt'))[0].name, 'Harbourfront MRT Station');
  assert.strictEqual((await P.searchLocal('one north'))[0].name, 'One-North MRT Station');
  assert.strictEqual((await P.searchLocal('dhoby'))[0].name, 'Dhoby Ghaut MRT Station');
  assert.ok((await P.searchLocal('pioneer')).some(r => r.name === 'Pioneer MRT Station'));
  assert.ok((await P.searchLocal('bukit panjang lrt')).some(r => /Bukit Panjang/.test(r.name)));
  assert.strictEqual((await P.searchLocal('somerset exit b'))[0].name, 'Somerset MRT Station, Exit B');
});

test('Photon failure pauses suggestions; explicit search uses Nominatim; everything down still finds stations', async () => {
  global.sessionStorage = {getItem: () => null, setItem: () => {}};
  const calls = mockFetch([[/mrt-exits/, () => ok(EXITS)], [/photon/, () => ({ok: false, status: 429, json: async () => ({})})], [/nominatim/, () => ok(NOM)]]);
  P.photonState.pausedUntil = 0; P.photonState.failures = 0;
  const s1 = await P.search('paragon orchard', {mode: 'suggest'});
  assert.strictEqual(s1.status, 'degraded'); assert.match(s1.message, /Press Enter/);
  assert.ok(P.photonState.pausedUntil > Date.now() + 20000, 'backs off');
  const before = calls.filter(u => /photon/.test(u)).length;
  await P.search('paragon', {mode: 'suggest'});
  assert.strictEqual(calls.filter(u => /photon/.test(u)).length, before, 'no Photon calls while paused');
  assert.ok(!calls.some(u => /nominatim/.test(u)), 'never autocompletes with Nominatim');
  const s2 = await P.search('paragon', {mode: 'submit'});
  assert.strictEqual(s2.status, 'fallback'); assert.strictEqual(s2.results.length, 1, 'non-Singapore result dropped');
  assert.match(calls.find(u => /nominatim/.test(u)), /countrycodes=sg/);
  mockFetch([[/mrt-exits/, () => ok(EXITS)], [/photon|nominatim/, () => { throw new TypeError('down'); }]]);
  const s3 = await P.search('somerset mrt', {mode: 'submit'});
  assert.strictEqual(s3.status, 'degraded'); assert.ok(s3.results.some(r => r.name === 'Somerset MRT Station'));
});

// ---- samePath: when may the wheelchair and standard routes be shown as one? (conservative: doubt → not the same)
// Routes are built in local metres east (x) and north (y) of a point in Orchard, then converted to [lat, lng].
const O = [1.3040, 103.8320], KM = 111320, COS = Math.cos(O[0] * Math.PI / 180);
const ll = ([x, y]) => [O[0] + y / KM, O[1] + x / (KM * COS)];
const lenOf = pts => pts.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
// A polyline through the given corner points, with a shape point every `spacing` metres (like a decoded polyline6 route).
function walk(corners, spacing = 2) {
  const out = [corners[0]];
  for (let i = 1; i < corners.length; i++) { const [x1, y1] = corners[i - 1], [x2, y2] = corners[i], n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / spacing));
    for (let s = 1; s <= n; s++) out.push([x1 + (x2 - x1) * s / n, y1 + (y2 - y1) * s / n]); }
  return out;
}
const mkRoute = (pts, counts = {}, extra = {}) => ({geometry: pts.map(ll), distance_m: Math.round(lenOf(pts)), duration_s: Math.round(lenOf(pts) / 1.2), counts: {stairs: 0, elevator: 0, escalator: 0, crossing: 0, ...counts}, ...extra});
const both = (a, b) => { const ab = Access.samePath(a, b), ba = Access.samePath(b, a); assert.strictEqual(ab, ba, 'samePath must give the same answer in both directions'); return ab; };
const L = [[0, 0], [400, 0], [400, 300], [900, 300]]; // a 1.2 km walk with two turns

test('samePath: the same path with different time estimates is one path, in both directions', () => {
  const w = mkRoute(walk(L)), s = {...mkRoute(walk(L)), duration_s: 600};
  assert.strictEqual(both(w, s), true);
});

test('samePath: different geometry resolution (dense, sparse, extra collinear points) is still the same path', () => {
  assert.strictEqual(both(mkRoute(walk(L, 1)), mkRoute(walk(L, 25))), true, '1 m vs 25 m point spacing');
  assert.strictEqual(both(mkRoute(walk(L, 2)), mkRoute(L)), true, 'dense polyline vs corners only');
  assert.strictEqual(both(mkRoute(walk(L, 7)), mkRoute(walk(L, 3))), true, 'offset spacings that never share a point');
});

test('samePath: rounding-level offsets (under a metre) are the same path', () => {
  assert.strictEqual(both(mkRoute(walk(L)), mkRoute(walk(L).map(([x, y]) => [x + 0.4, y - 0.4]))), true);
});

test('samePath: a short detour (e.g. a ramp around a stair section) is never merged, wherever it falls', () => {
  const base = walk(L, 2);
  for (let start = 20; start < base.length - 20; start += 7) { // slide a 16 m long, 12 m wide bypass along the whole route
    // push sideways (perpendicular to the route's local direction), up to 12 m out
    const det = base.map((p, i) => { if (i < start || i > start + 8) return p;
      const q = base[i + 1] || p, r = base[i - 1] || p, dx = q[0] - r[0], dy = q[1] - r[1], len = Math.hypot(dx, dy) || 1, h = 12 * Math.sin((i - start) / 8 * Math.PI);
      return [p[0] - dy / len * h, p[1] + dx / len * h]; });
    const a = mkRoute(base), b = {...mkRoute(det), distance_m: a.distance_m}; // same reported length: geometry alone must catch it
    assert.strictEqual(both(a, b), false, 'detour at point ' + start);
  }
});

test('samePath: a parallel footway a few metres away (other side of the road, a linkway) is not the same path', () => {
  for (const off of [4, 8, 15]) {
    const shifted = walk(L).map(([x, y], i, all) => i > 40 && i < all.length - 40 ? [x, y + off] : [x, y]);
    const a = mkRoute(walk(L)), b = {...mkRoute(shifted), distance_m: a.distance_m};
    assert.strictEqual(both(a, b), false, off + ' m parallel offset');
  }
});

test('samePath: same start and end but a different way between them is not the same path', () => {
  const other = [[0, 0], [0, 300], [500, 300], [900, 300]]; // same length (1.2 km), different streets
  const a = mkRoute(walk(L)), b = mkRoute(walk(other));
  assert.strictEqual(a.distance_m, b.distance_m, 'test routes have equal length');
  assert.strictEqual(both(a, b), false);
});

test('samePath: a different count of stairs, lifts, escalators or crossings is never merged, even on identical geometry', () => {
  for (const k of ['stairs', 'elevator', 'escalator', 'crossing']) assert.strictEqual(both(mkRoute(walk(L)), mkRoute(walk(L), {[k]: 1})), false, k);
});

test('samePath: lengths more than 1% apart are not the same path; missing data is not the same path', () => {
  const a = mkRoute(walk(L));
  assert.strictEqual(both(a, {...mkRoute(walk(L)), distance_m: a.distance_m + 20}), false);
  assert.strictEqual(Access.samePath(a, null), false);
  assert.strictEqual(Access.samePath(a, {geometry: [ll([0, 0])], distance_m: 0}), false);
  assert.strictEqual(Access.samePath(a, {...a, distance_m: undefined}), false);
});

test('samePath: fast enough for long, dense routes', () => {
  const long = [[0, 0], [3000, 0], [3000, 2000], [6000, 2000], [6000, 4000]]; // 10 km
  const a = mkRoute(walk(long, 1)), b = mkRoute(walk(long, 3)), t = process.hrtime.bigint();
  assert.strictEqual(both(a, b), true);
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  assert.ok(ms < 250, '10 km dense comparison (4 runs) took ' + ms.toFixed(1) + ' ms');
});

test('a route never shows fewer stairs or lifts than its own directions mention', () => {
  // Valhalla often maps a lift as a node, so the edge list has no "elevator" edge while the directions say "Take the elevator".
  const r = {label: 'Wheelchair-profile route', profile: 'wheelchair', duration_s: 600, distance_m: 700, counts: {stairs: 1, elevator: 1, crossing: 0}, geometry: [], steps: []};
  const s = Access.summarise(r, {edges: [E('footway', 300), E('footway', 400)]}, {});
  assert.strictEqual(s.metrics.lifts, 1); assert.strictEqual(s.metrics.stairs, 1);
  assert.match(s.items.find(i => i.key === 'lifts').text, /^1 lift on this route in map data\. Working status unknown/);
  assert.match(s.items.find(i => i.key === 'stairs').text, /^1 stair section recorded in map data$/);
});
