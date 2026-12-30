/* Pathway Journey Accessibility Summary — what is known about a route, and how confident we can be.
 *
 * Every item carries one confidence level:
 *   verified  — authoritative / official source (e.g. LTA MRT exit locations)
 *   community — recorded in OpenStreetMap (community-mapped, may be incomplete or outdated)
 *   report    — a user's observation (in this prototype: local demo reports on this device only)
 *   unknown   — no usable data; never presented as safe
 * Wording rule: describe what the data records ("No stairs recorded in map data"), never certainty
 * ("step-free", "lift working", "sheltered route"). No overall score: there's no validated methodology.
 */
(function (root) {
'use strict';
const CONFIDENCE = {
  verified: {label: 'Official', long: 'Official data'},
  community: {label: 'Map data', long: 'Community-mapped (OpenStreetMap)'},
  report: {label: 'Report', long: 'User report (local demo, unverified)'},
  unknown: {label: 'Unknown', long: 'No usable data'},
};
const UNPAVED = /^(compacted|gravel|dirt|path|unpaved|grass|sand|wood|impassable)$/;
const ROADLIKE = /^(road|turn_channel|service_road|living_street|driveway|alley|parking_aisle|track)$/;
const n = (k, one, many) => k + ' ' + (k === 1 ? one : many);
const m = v => (v >= 1000 ? (v / 1000).toFixed(1) + ' km' : Math.round(v) + ' m');

// Consecutive edges of the same kind are one feature (a crossing is often split into several edges).
function groups(edges, test) {
  let count = 0, length = 0, inRun = false;
  for (const e of edges) { const hit = test(e); if (hit) { length += e.length_m; if (!inRun) count++; } inRun = hit; }
  return {count, length};
}
function distToRoute(p, pts) {
  let best = Infinity; const k = 111320, cos = Math.cos(p.lat * Math.PI / 180);
  for (let i = 1; i < pts.length; i++) {
    const ax = (pts[i - 1][1] - p.lng) * k * cos, ay = (pts[i - 1][0] - p.lat) * k, bx = (pts[i][1] - p.lng) * k * cos, by = (pts[i][0] - p.lat) * k;
    const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * vx, ay + t * vy));
  }
  return best;
}

/**
 * @param route   normalised route (counts, geometry, profile)
 * @param details {edges, retrieved} from PathwayProviders.routeDetails, or null if unavailable
 * @param ctx     {start, end, reports, exitsMeta}
 */
function summarise(route, details, ctx = {}) {
  const items = [], edges = details && details.edges;
  const add = (key, label, text, confidence, extra = {}) => items.push({key, label, text, confidence, ...extra});
  if (edges && edges.length) {
    // Never report fewer stairs or lifts than the route's own directions mention: a lift is often a map node rather
    // than an edge, so the edge list can miss one that the directions tell you to take.
    const c = route.counts || {};
    const steps = groups(edges, e => e.use === 'steps'), nSteps = Math.max(steps.count, c.stairs || 0);
    add('stairs', 'Stairs', nSteps ? n(nSteps, 'stair section', 'stair sections') + ' recorded in map data' + (steps.length ? ' (about ' + m(steps.length) + ')' : '') : 'No stairs recorded in map data', 'community', {value: nSteps, flag: nSteps > 0});
    const lifts = groups(edges, e => e.use === 'elevator'), esc = groups(edges, e => e.use === 'escalator'), nLifts = Math.max(lifts.count, c.elevator || 0);
    add('lifts', 'Lifts', nLifts ? n(nLifts, 'lift', 'lifts') + ' on this route in map data. Working status unknown' : 'No lifts on this route in map data', 'community', {value: nLifts, statusUnknown: nLifts > 0});
    if (esc.count) add('escalators', 'Escalators', n(esc.count, 'escalator', 'escalators') + ' recorded in map data', 'community', {value: esc.count, flag: true});
    const cross = groups(edges, e => e.use === 'pedestrian_crossing');
    add('crossings', 'Road crossings', cross.count ? n(cross.count, 'road crossing', 'road crossings') + ' recorded. Signals, kerbs and tactile paving not known' : 'No road crossings recorded in map data', 'community', {value: cross.count});
    const road = groups(edges, e => ROADLIKE.test(e.use) && !/left|right|both|yes/.test(e.sidewalk));
    if (road.length >= 10) add('roadside', 'Walking along roads', 'About ' + m(road.length) + ' along roads with no separate footway mapped', 'community', {value: road.length, flag: true});
    const tunnel = groups(edges, e => e.tunnel || e.indoor);
    add('underpass', 'Underground or indoor', tunnel.length >= 10 ? 'About ' + m(tunnel.length) + ' underground, indoors or in underpasses (likely sheltered)' : 'No underground or indoor sections recorded', 'community', {value: tunnel.length});
    const bridge = groups(edges, e => e.bridge && !ROADLIKE.test(e.use));
    if (bridge.count) add('bridges', 'Overhead bridges', n(bridge.count, 'bridge section', 'bridge sections') + ' (may involve stairs or lifts)', 'community', {value: bridge.count});
    const rough = groups(edges, e => UNPAVED.test(e.surface));
    if (rough.length >= 10) add('surface', 'Surface', 'About ' + m(rough.length) + ' recorded as unpaved or compacted (may be uneven)', 'community', {value: rough.length, flag: true});
  } else {
    const c = route.counts || {};
    add('stairs', 'Stairs', c.stairs ? n(c.stairs, 'stair section', 'stair sections') + ' in the directions' : 'No stairs in the directions', 'community', {value: c.stairs || 0, flag: c.stairs > 0});
    add('lifts', 'Lifts', c.elevator ? n(c.elevator, 'lift', 'lifts') + ' in the directions. Working status unknown' : 'No lifts in the directions', 'community', {value: c.elevator || 0, statusUnknown: c.elevator > 0});
    add('crossings', 'Road crossings', n(c.crossing || 0, 'crossing', 'crossings') + ' in the directions. Signals and kerbs not known', 'community', {value: c.crossing || 0});
    add('details', 'Detailed route data', 'Couldn’t load segment details; showing what the directions mention', 'unknown');
  }
  // Destination / start entrances
  for (const [which, p] of [['end', ctx.end], ['start', ctx.start]]) {
    if (!p) continue;
    const word = which === 'end' ? 'Ends' : 'Starts';
    const ar = which === 'end' && ctx.arrival && ctx.arrival.mention ? ctx.arrival : null; // the route ends some way from the point (arrival.js)
    if (p.exit) add(which + '-exit', which === 'end' ? 'Arrival point' : 'Starting point', (ar ? 'Ends about ' + ar.gapRounded + ' m from ' : word + ' at ') + p.station + ' ' + p.exit + '. Exit location is official LTA data' +
      (ctx.exitsMeta && ctx.exitsMeta.updated ? ' (updated ' + ctx.exitsMeta.updated + ')' : '') + '. Lift or step-free access at this exit isn’t in open data', 'verified', {accessUnknown: true});
    else if (which === 'end') add('end-entrance', 'Arrival point', p.station ? (ar ? 'Ends about ' + ar.gapRounded + ' m from the station centre' : 'Ends at the station centre') + '. Choose an exit for a more precise arrival point'
      : (ar ? 'Ends about ' + ar.gapRounded + ' m from the destination’s map point (straight line), not at a specific entrance' : 'Ends close to the destination’s map point, not at a specific entrance') + '. Entrance data isn’t available', 'unknown');
  }
  // Local demo reports near the route
  const near = (ctx.reports || []).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng) && distToRoute(r, route.geometry || []) <= 30);
  if (near.length) add('reports', 'Barrier reports', n(near.length, 'demo report', 'demo reports') + ' near this route: ' + near.slice(0, 3).map(r => r.category).join(', ') + '. Saved on this device only; not verified', 'report', {value: near.length, flag: true});
  // Things Pathway cannot know yet — listed so absence of a warning is never read as "fine".
  add('lift-status', 'Lift status', 'Live lift maintenance isn’t connected (official data needs a server)', 'unknown');
  add('kerbs', 'Kerbs and ramps', 'Kerb heights and ramps not known', 'unknown');
  add('slopes', 'Slopes', 'Slope data too coarse to use', 'unknown');
  add('shelter', 'Covered walkways', 'Covered linkways aren’t in this data', 'unknown');
  add('seating', 'Seating and rest points', 'Not known', 'unknown');
  const headline = ['stairs', 'lifts', 'crossings', 'underpass', 'reports'].map(k => items.find(i => i.key === k)).filter(Boolean).slice(0, 4);
  return {items, headline, metrics: Object.fromEntries(items.filter(i => typeof i.value === 'number').map(i => [i.key, i.value])),
    source: edges && edges.length ? 'Map data © OpenStreetMap contributors via Valhalla (FOSSGIS)' + (details.retrieved ? ', checked ' + details.retrieved.slice(0, 10) : '') : 'Directions from Valhalla (FOSSGIS); segment details unavailable',
    complete: !!(edges && edges.length)};
}

// Short chip text for route cards.
function chip(item) {
  const v = item.value || 0;
  switch (item.key) {
    case 'stairs': return v ? n(v, 'stair section', 'stair sections') : 'No stairs recorded';
    case 'lifts': return v ? n(v, 'lift', 'lifts') + ' (status unknown)' : 'No lifts';
    case 'crossings': return n(v, 'crossing', 'crossings');
    case 'underpass': return v >= 10 ? m(v) + ' underground or indoor' : '';
    case 'reports': return n(v, 'report', 'reports') + ' nearby';
    default: return item.text;
  }
}

// Trade-offs between the selected route and another one, in plain words (e.g. for people weighing comfort vs time).
function compare(a, b, ra, rb) {
  if (!a || !b || !a.metrics || !b.metrics) return '';
  const parts = [], dt = Math.round((ra.duration_s - rb.duration_s) / 60), dd = Math.round(ra.distance_m - rb.distance_m);
  if (dt) parts.push(Math.abs(dt) + ' min ' + (dt > 0 ? 'longer' : 'shorter'));
  if (Math.abs(dd) >= 50) parts.push(m(Math.abs(dd)) + ' ' + (dd > 0 ? 'more' : 'less') + ' walking');
  const diff = (k, one, many) => { const d = (a.metrics[k] || 0) - (b.metrics[k] || 0); if (d) parts.push(Math.abs(d) + ' ' + (d > 0 ? 'more ' : 'fewer ') + (Math.abs(d) === 1 ? one : many)); };
  diff('stairs', 'stair section', 'stair sections'); diff('crossings', 'road crossing', 'road crossings'); diff('lifts', 'lift', 'lifts');
  const u = (a.metrics.underpass || 0) - (b.metrics.underpass || 0); if (Math.abs(u) >= 30) parts.push(m(Math.abs(u)) + (u > 0 ? ' more' : ' less') + ' underground or indoor');
  return parts.length ? 'Compared with ' + rb.label.toLowerCase() + ': ' + parts.join(', ') + '.' : '';
}

// Do two computed routes follow the same path? Valhalla's wheelchair and standard profiles often agree, and the
// wheelchair profile then differs only in its slower assumed pace. Showing two "options" would imply a choice that
// doesn't exist. Merging two paths that really differ is worse: it could hide a stair section one of them avoids.
// So this is deliberately conservative. Any doubt means "not the same", and both routes stay visible.
//  - Same number of stairs, lifts, escalators and crossings in the directions.
//  - Lengths within 1% (10 m minimum): the same OpenStreetMap ways give the same length.
//  - Geometry: both lines are filled in every 2 m, so different point spacing compares fairly. Every one of those
//    points must lie within `tol` metres of the other line, in both directions. When both profiles use the same ways,
//    their coordinates match to well under a metre, so 3 m allows for rounding but not for a footway on the
//    other side of the road or a parallel linkway, which can differ in kerbs, crossings and shelter.
const SAME_PATH = {tol: 3, step: 2, lengthPct: 0.01, lengthMin: 10, counts: ['stairs', 'elevator', 'escalator', 'crossing']};
function samePath(ra, rb, tol = SAME_PATH.tol) {
  const a = ra && ra.geometry, b = rb && rb.geometry;
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  if (!(Number.isFinite(ra.distance_m) && Number.isFinite(rb.distance_m))) return false;
  if (Math.abs(ra.distance_m - rb.distance_m) > Math.max(SAME_PATH.lengthMin, SAME_PATH.lengthPct * Math.max(ra.distance_m, rb.distance_m))) return false;
  const ca = ra.counts || {}, cb = rb.counts || {};
  if (SAME_PATH.counts.some(k => (ca[k] || 0) !== (cb[k] || 0))) return false;
  // Local metres around the first point (accurate to centimetres over a city-scale route at Singapore's latitude).
  const k = 111320, lat0 = a[0][0], lng0 = a[0][1], cos = Math.cos(lat0 * Math.PI / 180);
  const xy = line => line.map(([lat, lng]) => [(lng - lng0) * k * cos, (lat - lat0) * k]);
  const A = xy(a), B = xy(b);
  return covers(A, B, tol) && covers(B, A, tol);
}
// Is every point along `from` (filled in every SAME_PATH.step metres) within `tol` of the line `to`?
function covers(from, to, tol) {
  const segs = [];
  for (let i = 1; i < to.length; i++) { const [x1, y1] = to[i - 1], [x2, y2] = to[i];
    segs.push([x1, y1, x2, y2, Math.min(x1, x2) - tol, Math.max(x1, x2) + tol, Math.min(y1, y2) - tol, Math.max(y1, y2) + tol]); }
  let hint = 0; // routes run the same way, so the nearest segment is usually at or just after the previous one
  const near = (px, py) => {
    const test = j => { const [x1, y1, x2, y2, minx, maxx, miny, maxy] = segs[j];
      if (px < minx || px > maxx || py < miny || py > maxy) return false;
      const vx = x2 - x1, vy = y2 - y1, len2 = vx * vx + vy * vy;
      const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2)) : 0;
      return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy)) <= tol; };
    for (let d = 0; d < segs.length; d++) { // search outwards from the hint; checks every segment before giving up
      const f = hint + d, r = hint - d;
      if (f < segs.length && test(f)) { hint = f; return true; }
      if (d && r >= 0 && test(r)) { hint = r; return true; }
    }
    return false;
  };
  for (let i = 0; i < from.length; i++) {
    const [x, y] = from[i];
    if (!near(x, y)) return false;
    if (i + 1 < from.length) {
      const [nx, ny] = from[i + 1], n = Math.floor(Math.hypot(nx - x, ny - y) / SAME_PATH.step);
      for (let s = 1; s <= n; s++) if (!near(x + (nx - x) * s / (n + 1), y + (ny - y) * s / (n + 1))) return false;
    }
  }
  return true;
}

// Spoken summary: concise by default (headline + arrival + what is unknown); full on request.
function spoken(summary, label, {full = false} = {}) {
  const pick = full ? summary.items : summary.items.filter(i => summary.headline.includes(i) || /exit|entrance|roadside|reports/.test(i.key));
  const known = pick.filter(i => i.confidence !== 'unknown').map(i => i.text.replace(/\.$/, ''));
  const unknown = summary.items.filter(i => i.confidence === 'unknown' && !['details', 'end-entrance'].includes(i.key)).map(i => i.label.toLowerCase());
  const arrival = summary.items.find(i => i.key === 'end-entrance');
  return (label ? label + ': ' : '') + known.join('. ') + '. ' + (arrival ? arrival.text + '. ' : '') + 'Unknown: ' + unknown.join(', ') + '.';
}

const api = {summarise, chip, spoken, compare, samePath, SAME_PATH, CONFIDENCE, groups, distToRoute};
root.PathwayAccess = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
