/* Pathway arrival details and Journey Preview — where a mapped route really ends, and what to know before leaving.
 *
 * The routing service snaps the destination to the nearest mapped walkway, so a route can end some way short of the
 * place that was searched for. This module measures that gap from the actual coordinates and words it carefully:
 *  - the search result is a map point (an address, building or postal-code point, or an official exit location),
 *    never an entrance;
 *  - the gap is a straight line between two coordinates, not a walking distance, and nothing is routed along it;
 *  - entrance information is reported as unknown, because Pathway has no entrance dataset (see docs/arrival.md).
 *
 * Pure functions only (no DOM), shared by the planner, Ask Pathway and audio mode so they all say the same thing.
 */
(function (root) {
'use strict';
const ARRIVAL = {
  mention: 15, // gaps under this are within coordinate rounding and GPS error, so they aren't reported as a gap
  round: 5,    // gaps are rounded to 5 m: the coordinates aren't more precise than that
};
const EARTH = 6371000;
/** Great-circle distance in metres between {lat, lng} points. */
function metres(a, b) {
  const r = Math.PI / 180, dp = (b.lat - a.lat) * r, dl = (b.lng - a.lng) * r;
  const v = Math.sin(dp / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH * Math.atan2(Math.sqrt(v), Math.sqrt(Math.max(0, 1 - v)));
}
const valid = p => !!p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));
const pt = p => ({lat: Number(p.lat), lng: Number(p.lng)});
const fmtDist = m => { const n = Number(m); return !Number.isFinite(n) ? '—' : n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m'; };
const fmtTime = s => { const n = Number(s); if (!Number.isFinite(n) || n <= 0) return '—'; const m = Math.max(1, Math.round(n / 60)); return m >= 60 ? Math.floor(m / 60) + ' hr ' + (m % 60) + ' min' : m + ' min'; };
const roundGap = m => Math.max(ARRIVAL.round, Math.round(m / ARRIVAL.round) * ARRIVAL.round);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

/** The first or last coordinate of a computed route, as {lat, lng}; null for a straight-line illustration. */
function routePoint(route, which = 'end') {
  const g = route && !route.illustrative && route.geometry;
  if (!g || g.length < 2) return null;
  const [lat, lng] = which === 'end' ? g[g.length - 1] : g[0];
  return {lat, lng};
}
/** Straight-line gap in metres between a chosen place and where the route actually starts or ends. */
function gap(route, place, which = 'end') {
  const p = routePoint(route, which);
  return p && valid(place) ? metres(p, pt(place)) : null;
}

/** What kind of point the destination is, and where that point comes from. */
function pointOf(place, exitsMeta) {
  if (!place) return null;
  if (place.exit) return {kind: 'exit', confidence: 'verified', label: 'Official exit location',
    text: 'The official location of ' + place.station + ' ' + place.exit + '. It marks where the exit is, not whether it has a lift or step-free access.',
    source: 'LTA MRT station exits (data.gov.sg)' + (exitsMeta && exitsMeta.updated ? ', updated ' + exitsMeta.updated : '')};
  if (place.station) return {kind: 'station', confidence: 'unknown', label: 'Station centre',
    text: 'The centre of ' + place.station + ', worked out from its official exit locations. It isn’t an exit or an entrance. Choose an exit for a precise arrival point.',
    source: 'Calculated from LTA MRT station exits (data.gov.sg)'};
  if (place.gps) return {kind: 'gps', confidence: 'unknown', label: 'GPS position', text: 'An approximate GPS position.', source: 'This device’s GPS'};
  const from = place.source === 'nominatim' ? 'OpenStreetMap Nominatim search' : place.source === 'photon' ? 'Photon search (OpenStreetMap data)' : 'the search result';
  return {kind: 'place', confidence: 'community', label: 'Map point',
    text: place.approximate ? 'A street or area from the search result, not a building. The arrival point is approximate.'
      : 'The point the search result gives for this place: an address, building or postal-code point, not an entrance.',
    source: from.charAt(0).toUpperCase() + from.slice(1)};
}
const pointPhrase = (end, kind) => kind === 'exit' ? 'the official location of ' + end.station + ' ' + end.exit
  : kind === 'station' ? 'the centre of ' + end.station : 'the map point for ' + end.name;

/**
 * Arrival details for the selected route and destination.
 * @returns null without a computed route, else
 *   {name, address, point: {kind, label, text, source, confidence}, routeEnd, gap, gapRounded, mention,
 *    entrance: {known: false, text, confidence}, short, sentence, spoken, unknowns}
 */
function describe(route, end, {exitsMeta} = {}) {
  const routeEnd = routePoint(route, 'end');
  if (!routeEnd || !valid(end)) return null;
  const point = pointOf(end, exitsMeta), d = metres(routeEnd, pt(end)), mention = d >= ARRIVAL.mention, g = roundGap(d);
  const where = pointPhrase(end, point.kind);
  const gapSentence = mention
    ? 'The mapped walking route ends about ' + g + ' m from ' + where + ', measured in a straight line. Pathway can’t verify the connection between them' + (point.kind === 'exit' ? '.' : ' or the entrance.')
    // A small gap is still only "close to a map point": it says nothing about where the entrance is or whether it's usable.
    : 'The mapped walking route ends within about ' + ARRIVAL.mention + ' m of ' + where + '. ' + (point.kind === 'exit'
      ? 'That location doesn’t show whether the exit has a lift or step-free access.' : point.kind === 'station' ? 'That point isn’t an exit or an entrance.'
      : 'That point isn’t an entrance, and Pathway can’t verify the entrance.');
  const entrance = point.kind === 'exit'
    ? {known: false, confidence: 'unknown', text: 'Whether ' + end.exit + ' has a lift or step-free access isn’t in open data. Check station signs or ask staff.'}
    : point.kind === 'station'
      ? {known: false, confidence: 'unknown', text: 'No exit chosen. Which exits have lifts or step-free access isn’t in open data.'}
      : {known: false, confidence: 'unknown', text: 'Pathway has no entrance data for this place, so it can’t say where the entrance is or whether it’s step-free.'};
  // Short line for the preview and route summary; spoken line for audio mode (whole words, no symbols).
  const short = point.kind === 'exit'
    ? (mention ? 'Route ends about ' + g + ' m from ' + end.exit + '’s official location.' : 'Route ends close to ' + end.exit + '’s official location.') + ' Lift access at the exit isn’t known.'
    : point.kind === 'station'
      ? (mention ? 'Route ends about ' + g + ' m from the station centre.' : 'Route ends close to the station centre.') + ' No exit chosen.'
      : (mention ? 'Route ends about ' + g + ' m from ' + end.name + '’s map point.' : 'Route ends close to ' + end.name + '’s map point.') + ' Entrance not verified.';
  const spoken = (mention ? 'The mapped route ends about ' + g + ' metres from ' + where + ', in a straight line. ' : 'The mapped route ends within about ' + ARRIVAL.mention + ' metres of ' + where + '. ')
    + (point.kind === 'exit' ? 'Lift or step-free access at this exit isn’t known.' : point.kind === 'station' ? 'No exit is chosen.' : 'The entrance hasn’t been verified.');
  return {name: end.name, address: end.address || '', point, routeEnd, gap: d, gapRounded: g, mention, entrance, short,
    sentence: gapSentence + (point.kind === 'place' && end.approximate ? ' The search result is a street or area, so the arrival point is approximate.' : ''), spoken};
}

/** Where the route starts relative to the chosen start, when that is worth saying. */
function startNote(route, start) {
  const d = gap(route, start, 'start');
  if (d == null || d < ARRIVAL.mention || !start) return '';
  return 'The route starts about ' + roundGap(d) + ' m from ' + (start.exit ? 'the official location of ' + start.station + ' ' + start.exit : start.station && !start.exit ? 'the centre of ' + start.station : start.gps ? 'your GPS position' : 'the map point for ' + start.name) + ', in a straight line.';
}

const UNKNOWN_KEYS = ['lift-status', 'kerbs', 'slopes', 'shelter', 'seating'];
const FLAG_KEYS = ['escalators', 'roadside', 'surface', 'bridges'];
/**
 * Journey Preview: what to know before leaving, built only from the selected route, its accessibility summary and the
 * arrival details. Used by the planner, Ask Pathway and audio mode, so all three say the same thing.
 */
function preview({start, end, route, summary, arrival, otherCount = 0} = {}) {
  if (!route || route.illustrative || !start || !end) return null;
  const ready = summary && !summary.loading && summary.items;
  const item = k => ready && summary.items.find(i => i.key === k);
  let recorded;
  if (!ready) {
    const c = route.counts || {};
    recorded = {loading: true, confidence: 'community', parts: [c.stairs ? plural(c.stairs, 'stair section', 'stair sections') : 'no stairs', c.elevator ? plural(c.elevator, 'lift', 'lifts') : 'no lifts', plural(c.crossing || 0, 'road crossing', 'road crossings')], prefix: 'In the directions:', suffix: 'Checking map data…'};
  } else {
    const st = item('stairs'), li = item('lifts'), cr = item('crossings');
    const parts = [st && st.value ? plural(st.value, 'stair section', 'stair sections') : 'no stairs', li && li.value ? plural(li.value, 'lift', 'lifts') + ' (status unknown)' : 'no lifts', plural(cr ? cr.value || 0 : 0, 'road crossing', 'road crossings')];
    for (const k of FLAG_KEYS) { const it = item(k); if (it) parts.push(it.text.charAt(0).toLowerCase() + it.text.slice(1).replace(/\s*\(.*\)$/, '')); }
    recorded = {loading: false, confidence: summary.complete ? 'community' : 'unknown', parts, prefix: summary.complete ? 'Recorded in map data:' : 'In the directions:', suffix: summary.complete ? '' : 'Segment details didn’t load.'};
  }
  recorded.text = recorded.prefix + ' ' + recorded.parts.join(', ') + '.' + (recorded.suffix ? ' ' + recorded.suffix : '');
  const reports = item('reports');
  const unknownItems = ready ? UNKNOWN_KEYS.map(item).filter(Boolean).map(i => i.label.toLowerCase()) : ['lift status', 'kerbs and ramps', 'slopes', 'covered walkways', 'seating and rest points'];
  return {
    trip: {from: start.name, to: end.name},
    route: {label: route.label, time: fmtTime(route.duration_s), dist: fmtDist(route.distance_m), sameAs: !!route.sameAs, otherCount,
      text: route.label + ' · ' + fmtTime(route.duration_s) + ' · ' + fmtDist(route.distance_m)},
    recorded,
    arrival: arrival ? {text: arrival.short, confidence: arrival.point.kind === 'exit' ? 'verified' : 'unknown', mention: arrival.mention} : null,
    reports: reports ? {text: reports.text, confidence: 'report'} : null,
    unknown: {items: unknownItems, text: 'Not known: ' + unknownItems.join(', ') + '.', confidence: 'unknown'},
  };
}
/** Concise spoken Journey Preview (audio mode, "Read aloud", Ask Pathway). Never longer than a few sentences. */
function spokenPreview(p, arrival) {
  if (!p) return 'No journey preview yet. Choose a start and a destination.';
  const parts = ['Journey preview. From ' + p.trip.from + ' to ' + p.trip.to + '.',
    p.route.label + ', about ' + p.route.time.replace(/\bmin\b/, 'minutes').replace(/\bhr\b/, 'hours') + ', ' + p.route.dist.replace(/ km$/, ' kilometres').replace(/ m$/, ' metres') + '.',
    p.recorded.text.replace(/Checking map data…/, 'Map data is still loading.'),
    arrival ? arrival.spoken : '', p.unknown.text.replace(/^Not known/, 'Unknown')];
  return parts.filter(Boolean).join(' ').replace(/\b(\d+) m\b/g, '$1 metres').replace(/\b([\d.]+) km\b/g, '$1 kilometres');
}

const api = {ARRIVAL, metres, routePoint, gap, pointOf, describe, startNote, preview, spokenPreview, roundGap};
root.PathwayArrival = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
