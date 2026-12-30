'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/prefs.js');

const route = (label, profile, dist, stairs, crossing, steps = 10) => ({label, profile, distance_m: dist, duration_s: dist, counts: {stairs, crossing, elevator: 0}, steps: Array(steps).fill({})});
const fmt = {time: s => Math.round(s / 60) + ' min', dist: d => d + ' m'};

test('every preference has a class, and only route preferences can change the suggestion', () => {
  for (const p of P.CATALOGUE) assert.ok(['route', 'display', 'nodata'].includes(p.cls), p.k);
  assert.deepStrictEqual(P.ROUTE_KEYS, ['avoidstairs', 'stepfree', 'lifts', 'shorter', 'fewercrossings', 'simpler', 'avoidroads', 'shelter']);
  for (const p of P.CATALOGUE.filter(x => x.cls === 'nodata')) assert.ok(!p.does, p.k + ' must not claim to do anything');
});

test('shortcuts are named by what they do, not by who someone is, and only use known preferences', () => {
  for (const s of P.SHORTCUTS) {
    assert.doesNotMatch(s.label, /wheelchair user|blind|deaf|older|elderly|disab|cognitive|low vision/i);
    for (const k of s.keys) assert.ok(P.BY_KEY[k], k);
  }
});

test('migration: v3 data keeps every setting, including large text, contrast and Audio mode', () => {
  const v3 = {prefs: {stepfree: false, large: true, contrast: true, spoken: true, voiceTarget: 'screenreader', rate: 1.2}, access: {}, saved: [{name: 'x'}], audioMode: true, mapStyle: 'liberty', mapStyleChosen: true};
  const {data, from} = P.migrate(v3, null);
  assert.strictEqual(from, 3);
  assert.deepStrictEqual(data.prefs, v3.prefs);
  assert.strictEqual(data.audioMode, true); assert.strictEqual(data.mapStyle, 'liberty'); assert.deepStrictEqual(data.saved, [{name: 'x'}]);
  assert.strictEqual(data.prefsV, P.VERSION);
  assert.strictEqual(data.prefsChosen, true, 'changed settings count as already chosen: no set-up invitation');
});

test('migration: untouched v3 defaults are not treated as a choice', () => {
  assert.strictEqual(P.migrate({prefs: {stepfree: true, lifts: true}, access: {}}, null).data.prefsChosen, false);
  assert.strictEqual(P.migrate({prefs: {stepfree: true, lifts: true}, access: {wheelchair: true}}, null).data.prefsChosen, true);
});

test('migration: v4 data is unchanged on a second load', () => {
  const once = P.migrate({prefs: {shorter: true}, access: {}}, null).data;
  const twice = P.migrate(JSON.parse(JSON.stringify(once)), null).data;
  assert.deepStrictEqual(twice, once);
});

test('migration: v2 and nothing at all', () => {
  const v2 = P.migrate(null, {preferences: {stepfree: false}, access: {lowvision: true, blind: true}, contrast: true, saved: [1]}).data;
  assert.deepStrictEqual([v2.prefs.stepfree, v2.prefs.large, v2.prefs.contrast, v2.prefs.spoken], [false, true, true, true]);
  assert.deepStrictEqual(v2.saved, [1]);
  const none = P.migrate(null, null);
  assert.deepStrictEqual(none.data.prefs, P.DEFAULTS); assert.strictEqual(none.from, 0); assert.strictEqual(none.data.prefsChosen, false);
});

test('summary line lists route preferences first, then display; unsupported ones are left out of it', () => {
  assert.strictEqual(P.summaryLine({large: true, stepfree: true, ramps: true, lifts: true}), 'Wheelchair-profile route · Mapped lifts · Larger text');
  assert.strictEqual(P.summaryLine({}), '');
  assert.deepStrictEqual(P.active({ramps: true}).nodata.map(p => p.k), ['ramps']);
});

test('explain: a reason is given only where the data shows the suggested route is better', () => {
  const routes = [route('Wheelchair-profile route', 'wheelchair', 728, 0, 3), route('Standard walking route', 'pedestrian', 533, 2, 1)];
  const ex = P.explain(routes, [], 0, {stepfree: true, avoidstairs: true, fewercrossings: true});
  assert.strictEqual(ex.profile, true);
  assert.deepStrictEqual(ex.reasons.map(r => r.k), ['avoidstairs']);
  assert.deepStrictEqual(ex.tradeoffs.map(r => r.k), ['fewercrossings']);
  assert.match(P.explainText(ex), /^Suggested because it’s the wheelchair-profile route, and you prefer fewer recorded stairs \(0 stair sections recorded, against 2\)\. It doesn’t have fewer road crossings \(3 road crossings, against 1\)\.$/);
});

test('explain: no reason is invented when routes are equal on a preference', () => {
  const routes = [route('A', 'pedestrian', 500, 1, 2), route('B', 'pedestrian', 520, 1, 2)];
  const ex = P.explain(routes, [], 0, {avoidstairs: true, shorter: true, fewercrossings: true});
  assert.deepStrictEqual(ex.reasons, [], 'a 20 m difference is not a reason; equal stairs and crossings are not reasons');
  assert.strictEqual(P.explainText(ex), '');
  assert.match(ex.unmet[0].text, /Every route has stairs recorded/);
});

test('explain: one path only (both profiles chose the same) has nothing to choose between', () => {
  const ex = P.explain([route('Walking route', 'wheelchair', 500, 1, 0)], [], 0, {stepfree: true});
  assert.strictEqual(ex.same, true); assert.strictEqual(P.explainText(ex), '');
  assert.match(ex.unmet[0].text, /only route has 1 stair section/);
});

test('explain: summary metrics win over route counts when they are loaded', () => {
  const routes = [route('A', 'pedestrian', 500, 3, 0), route('B', 'pedestrian', 500, 0, 0)];
  const ex = P.explain(routes, [{stairs: 0}, {stairs: 2}], 0, {avoidstairs: true});
  assert.deepStrictEqual(ex.reasons.map(r => r.figures), ['0 stair sections recorded, against 2']);
});

test('compare rows say "Not known" rather than guessing', () => {
  const rows = P.compareRows([{label: 'X', distance_m: 100, duration_s: 120, steps: []}], [], fmt);
  assert.deepStrictEqual([rows[0].stairs, rows[0].lifts, rows[0].crossings], ['Not known', 'Not known', 'Not known']);
  const r2 = P.compareRows([route('Y', 'pedestrian', 300, 2, 1)], [{stairs: 2, lifts: 1, crossings: 1}], fmt)[0];
  assert.deepStrictEqual([r2.stairs, r2.lifts, r2.crossings], ['2 sections', '1 lift (status unknown)', '1']);
});

test('storage check copes with blocked storage', () => {
  assert.strictEqual(P.storageWorks({setItem() { throw new Error('blocked'); }, removeItem() {}}), false);
  const mem = {}; assert.strictEqual(P.storageWorks({setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; }}), true);
});

test('override line shows journey-only differences', () => {
  assert.strictEqual(P.overrideLine({shorter: true, stepfree: false, bogus: true}), 'Shorter walking · Not: Wheelchair-profile route');
});

test('reason names the preference that decided it, the map-data figures, and the cost in time; never "best"', () => {
  const routes = [{...route('Wheelchair-profile route', 'wheelchair', 1300, 0, 4), duration_s: 1440}, {...route('Standard walking route', 'pedestrian', 1250, 2, 7), duration_s: 1020}];
  const both = P.reasonText(P.explain(routes, [], 0, {stepfree: true, avoidstairs: true}), {routePrefs: true});
  assert.strictEqual(both, 'Suggested for “Avoid recorded stairs”: 2 fewer recorded stair sections than the standard walking route. About 7 min longer.');
  assert.doesNotMatch(both, /because it’s the wheelchair-profile route/, 'no circular reason');
  const wc = P.reasonText(P.explain(routes, [], 0, {stepfree: true}), {routePrefs: true});
  assert.match(wc, /^Suggested for “Wheelchair-profile routes”: 2 fewer recorded stair sections/);
  const journey = P.reasonText(P.explain(routes, [], 1, {shorter: true}), {routePrefs: true, journey: ['shorter']});
  assert.strictEqual(journey, 'Suggested for “Shorter walking” (this journey): 50 m shorter than the wheelchair-profile route.');
  const same = [{...route('A', 'wheelchair', 500, 1, 2), duration_s: 600}, {...route('B', 'pedestrian', 510, 1, 2), duration_s: 500}];
  assert.match(P.reasonText(P.explain(same, [], 0, {stepfree: true}), {routePrefs: true}), /Map data shows no difference in recorded stairs\. About 2 min longer\.$/);
  assert.strictEqual(P.reasonText(P.explain(same, [], 1, {}), {routePrefs: false}), 'Suggested because it’s faster. You haven’t chosen any route preferences.');
  for (const t of [both, wc, journey]) assert.doesNotMatch(t, /best|safest|fully accessible|guaranteed|verified suitable|score/i);
});

test('summary: two or three by name and "+N more"; the full list is kept for screen readers', () => {
  const many = {avoidstairs: true, shorter: true, fewercrossings: true, lifts: true, large: true, contrast: true};
  const sp = P.summaryParts(many);
  assert.deepStrictEqual(sp.shown, ['Avoid recorded stairs', 'Mapped lifts', 'Shorter walking']);
  assert.strictEqual(sp.more, 3); assert.strictEqual(sp.all.length, 6);
  assert.strictEqual(P.summaryParts({avoidstairs: true, shorter: true, lifts: true, large: true}).more, 0, 'never "+1 more": four are shown in full');
});

test('one distance rule everywhere: whole metres below 1 km, kilometres to one decimal place', () => {
  assert.deepStrictEqual([P.fmtDist(728), P.fmtDist(999.6), P.fmtDist(1000), P.fmtDist(1249)], ['728 m', '1000 m', '1.0 km', '1.2 km']);
});
