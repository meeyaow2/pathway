/* Ask Pathway — a small, rule-based conversation layer over Pathway's own planner (experimental).
 *
 * This is NOT an AI model. It recognises a short list of request types with plain rules, and every answer is
 * built from Pathway's own data: the routes Valhalla returned, the Journey Accessibility Summary (access.js) and
 * the official LTA exit list. It never writes route facts of its own. When it doesn't recognise a request it says
 * so and offers the controls that can help.
 *
 * Pure functions only (no DOM): ask-ui.js renders the conversation and runs the actions through app.js.
 *   parse(text, ctx)          -> what was asked: {intent, from, to, prefs, need, topic, kinds, term}
 *   pickPlace(query, results) -> {choice} when one search result clearly matches, else {options}
 *   reply builders            -> {paras, list, note, actions} built only from a snapshot of the app state
 */
(function (root) {
'use strict';
const Access = root.PathwayAccess || (typeof require === 'function' ? require('./access.js') : null);

/* ------------------------------------------------------------ helpers */
const fmtDist = m => { const n = Number(m); return !Number.isFinite(n) ? '—' : n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m'; };
const fmtTime = s => { const n = Number(s); if (!Number.isFinite(n) || n <= 0) return '—'; const m = Math.max(1, Math.round(n / 60)); return m >= 60 ? Math.floor(m / 60) + ' hr ' + (m % 60) + ' min' : m + ' min'; };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const KIND = {stairs: 'Stairs', elevator: 'Lift', escalator: 'Escalator', crossing: 'Road crossing'};
const normalise = t => String(t || '').replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------ vocabulary */
// Route preferences someone can state in words. Keys are app.js preference keys; `need` is a "Your needs" preset.
const PREFS = [
  {need: 'wheelchair', re: /\bwheel ?chairs?\b|\bwheelchair user\b/, negate: /\b(don'?t|do not|doesn'?t|not|no longer|never)\b[^.?!]{0,18}\bwheel ?chair/},
  {key: 'avoidstairs', re: /\b(avoid|avoiding|no|without|skip|not|never|can'?t|cannot|unable to)\b[^.?!]{0,16}\b(stairs?|steps|staircases?)\b|\bstep[- ]?free\b|\bno[- ]step\b/},
  {key: 'shorter', re: /\b(less|least|shorter|shortest|minimi[sz]e|minimum|little)\b[^.?!]{0,10}\bwalk|\bshortest\b|\bshorter (route|distance|way)\b/},
  {key: 'fewercrossings', re: /\b(fewer|less|least|avoid|avoiding|no|minimi[sz]e)\b[^.?!]{0,10}\b(road )?crossings?\b/},
  {key: 'lifts', re: /\b(prefer|use|using|take|taking|want|need)\b[^.?!]{0,10}\b(lifts?|elevators?)\b/},
  {key: 'simpler', re: /\bfewer turns\b|\bsimpler route\b|\bfewer corners\b|\bless turning\b/},
  {key: 'avoidroads', re: /\b(away from|avoid|avoiding|less|fewer)\b[^.?!]{0,12}\b(roads?|traffic|cars)\b/},
  {key: 'shelter', re: /\b(prefer|want|need|would like|keep me|stay|staying|via|through)\b[^.?!]{0,16}\b(sheltered|covered|indoors?|underground|under cover|undercover)\b/},
];
// Terms used on route cards and in the accessibility details. Explanations restate what access.js and the
// About page already say; they make no claims about any particular place.
const TERMS = [
  {id: 'nostairs', re: /no stairs( recorded)?|stairs recorded|step[- ]?free/, title: 'No stairs recorded',
    text: 'The community map Pathway uses (OpenStreetMap) has no stairs mapped along that route. Stairs can still be there if nobody has mapped them, so it doesn’t mean the route is step-free.'},
  {id: 'section', re: /stair sections?/, title: 'Stair section',
    text: 'One continuous run of steps recorded in the map. It could be a few steps or a long staircase: the map data doesn’t say how many.'},
  {id: 'liftstatus', re: /status unknown|lift status/, title: 'Lift status unknown',
    text: 'The map records where a lift is, not whether it is working today. Pathway has no live lift information.'},
  {id: 'mapdata', re: /map data|community|openstreetmap|\bosm\b/, title: 'Map data',
    text: 'Information from OpenStreetMap, which volunteers map. It can be missing, incomplete or out of date, and nobody has checked it on site for Pathway.'},
  {id: 'official', re: /\bofficial\b/, title: 'Official',
    text: 'Data from a government source. In Pathway that is only the LTA list of MRT station exit locations. It shows where an exit is, not whether it has a lift or step-free access.'},
  {id: 'unknown', re: /\bunknown\b/, title: 'Unknown',
    text: 'Pathway has no usable data, for example for live lift status, kerb heights, slopes, covered walkways and seating. Unknown never means fine.'},
  {id: 'wheelchair', re: /wheel ?chair[- ]?profile|wheelchair route/, title: 'Wheelchair-profile route',
    text: 'A route the Valhalla router calculates to avoid stairs recorded in map data. It also assumes a slower pace, so its time is longer. It doesn’t know kerb heights, slopes or ramps, and it isn’t verified as accessible.'},
  {id: 'standard', re: /standard (walking )?(route|profile)/, title: 'Standard walking route',
    text: 'The usual pedestrian route. It can include stairs.'},
  {id: 'same', re: /same path/, title: 'Same path',
    text: 'Both route profiles chose the same path, so Pathway shows one option. The wheelchair profile only assumes a slower pace.'},
  {id: 'best', re: /best match|\bfastest\b|recommended|suggested/, title: 'Best match',
    text: 'The option that best fits the route settings you turned on, such as avoiding stairs. With no route settings on, Pathway marks the fastest option instead. It ranks map data; it isn’t a safety rating.'},
  {id: 'verified', re: /verif/, title: 'Not verified',
    text: 'Nobody has checked on site that the route is accessible. Routes come from map data, so kerbs, slopes, lifts and crossings still need checking.'},
  {id: 'straight', re: /straight[- ]?line|illustration/, title: 'Straight-line illustration',
    text: 'When the routing service can’t be reached, Pathway draws a straight line between the two places. It isn’t a path you can follow.'},
  {id: 'approx', re: /approximate/, title: 'Approximate result',
    text: 'A street or area rather than a building, so the pin can be some way from where you want to go.'},
  {id: 'crossing', re: /crossings?/, title: 'Road crossing',
    text: 'A crossing recorded in map data. Pathway doesn’t know whether it has signals, dropped kerbs or tactile paving.'},
];
// Things Pathway has no data for. Checked before anything else, so "is the lift working?" never gets a route answer.
const LIVE = [
  {topic: 'lift', re: /\b(lifts?|elevators?)\b[^?]*\b(work|working|broken|out of (service|order)|down|running|open|closed|available|maintenance)\b|\b(working|broken|out of service|out of order)\b[^?]*\b(lifts?|elevators?)\b/},
  {topic: 'escalator', re: /\bescalators?\b[^?]*\b(work|working|broken|out of (service|order)|down|running)\b/},
  {topic: 'safe', re: /\b(safe|safely|safety|dangerous|danger|risky)\b/},
  {topic: 'signals', re: /\b(traffic lights?|signals?|beeping|audible|tactile)\b/},
  {topic: 'kerbs', re: /\b(kerbs?|curbs?|ramps?|slopes?|steep|gradients?|hills?|uneven)\b/},
  {topic: 'shelter', re: /\b(sheltered|shelter|covered|rain|raining|weather|sunny|hot)\b/},
  {topic: 'crowds', re: /\b(crowd|crowded|busy|queue|people)\b/},
  {topic: 'hours', re: /\b(open now|opening hours|closing|closed|open today)\b/},
  {topic: 'toilets', re: /\b(toilets?|restrooms?|washrooms?|benches?|seats?|seating|rest)\b/},
];
const QUESTION = /^(is|are|will|does|do|can|could|would|should|has|have|was|were|any|how|what|which|where|why|when)\b|\?\s*$/;

/* ------------------------------------------------------------ parsing */
function cleanPlace(s) {
  let p = normalise(s).toLowerCase();
  p = p.split(/[,.;!?]|\s+(?:and|but|please|with|without|avoiding|using|via|because|so|then|if|in a wheel ?chair|by wheel ?chair|on foot)\b/)[0];
  p = p.replace(/^(the|a)\s+/, '').replace(/\s+(please|thanks|thank you)$/, '').trim();
  return p.length >= 2 && p.length <= 80 ? p : '';
}
const GPS = /^(here|my (current )?(location|position)|where i am( now)?|current location|me|my place)$/;
function places(low) {
  let from = '', to = '', m;
  if ((m = low.match(/\bfrom\s+(.+?)\s+to\s+(.+)/))) { from = m[1]; to = m[2]; }
  else {
    m = low.match(/\b(?:get|go|going|walk|walking|travel|travelling|traveling|head|heading|route|routes|directions|way|navigate|take me|bring me|guide me|lead me)\s+(?:me\s+|myself\s+|back\s+)?to\s+(.+)/) ||
        low.match(/\b(?:reach|find my way to)\s+(.+)/);
    if (m) to = m[1];
    m = low.match(/\b(?:i'?m|i am|we'?re|we are|starting|start|leaving|i'?ll be|i will be)\s+(?:at|from|in|near|outside|by|beside)\s+(.+)/) || (!to || !/\bfrom\b/.test(low) ? null : low.match(/\bfrom\s+(.+)/));
    if (m) from = m[1];
    if (!from && !to && (m = low.match(/^(.{2,40}?)\s+to\s+(.{2,60})$/)) && !QUESTION.test(m[1]) && !/^(i|we|you|want|need|like|have|how|go|get)\b/.test(m[1])) { from = m[1]; to = m[2]; }
  }
  from = cleanPlace(from); to = cleanPlace(to);
  return {from: GPS.test(from) ? '' : from, fromGPS: GPS.test(from), to: GPS.test(to) ? '' : to};
}
function prefsIn(low) {
  const out = [];
  for (const p of PREFS) if (p.re.test(low) && !(p.negate && p.negate.test(low))) out.push(p.need ? {need: p.need} : {key: p.key});
  return out;
}
function kindsIn(low) {
  const k = [];
  if (/\b(stairs?|steps|staircases?)\b/.test(low)) k.push('stairs');
  if (/\b(lifts?|elevators?)\b/.test(low)) k.push('elevator');
  if (/\bescalators?\b/.test(low)) k.push('escalator');
  if (/\bcrossings?\b/.test(low)) k.push('crossing');
  return k;
}

/**
 * @param text  what the person typed or chose
 * @param ctx   {awaiting: 'start'|'end'|null, hasRoute: bool}
 */
function parse(text, ctx = {}) {
  const raw = normalise(text), low = raw.toLowerCase();
  const res = {intent: 'unknown', text: raw, prefs: [], from: '', to: '', fromGPS: false};
  if (!low) return {...res, intent: 'empty'};
  if (/^(restart|start (over|again)|clear( (the )?(chat|conversation))?|reset|new (chat|conversation))\b/.test(low)) return {...res, intent: 'restart'};
  if (/^(help|\?|what can you do|what can i (ask|say)|how does this work|what do you do)\b/.test(low)) return {...res, intent: 'help'};
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b[!. ]*$/.test(low)) return {...res, intent: 'greeting'};
  if (/^(thanks|thank you|ok|okay|great|cool)\b[!. ]*$/.test(low)) return {...res, intent: 'thanks'};
  // "What does X mean?" — only explain terms Pathway itself uses.
  if (/\bmean(s|ing)?\b|\bwhat (is|are|does) (a |an |the )?["']?(no stairs|stair section|map data|official|unknown|best match|same path|wheel ?chair[- ]?profile|standard|approximate|straight)|\bexplain (the |this )?(term|label|word|tag|badge)/.test(low)) {
    const term = TERMS.find(t => t.re.test(low));
    return {...res, intent: 'term', term: term ? term.id : null};
  }
  const live = LIVE.find(l => l.re.test(low));
  if (live && (QUESTION.test(low) || /\b(tell me|know|check)\b/.test(low)) && !/\b(from|to)\b.+\b(to|from)\b/.test(low)) return {...res, intent: 'live', topic: live.topic};
  if (/\bwhere am i\b|\bmy (current )?location\??$/.test(low) && !/\bto\b/.test(low)) return {...res, intent: 'where'};
  const OVERVIEW = /\b(back to|return to|go to|show( me)?|open|see|view)\b[^.?!]*\b(map|overview|route options|routes|planner|route cards|options)\b/;
  if (OVERVIEW.test(low) && !/\bfrom\b/.test(low) && /\b(the|my)?\s*(map|overview|route options|routes|planner|route cards|options)[.!?]*$/.test(low)) return {...res, intent: 'overview'};
  const pl = places(low), prefs = prefsIn(low);
  if (pl.to || pl.from || pl.fromGPS) return {...res, intent: 'plan', ...pl, prefs};
  const kinds = kindsIn(low);
  // "I can't use this staircase", "avoid that lift", "is there another route?"
  if (ctx.hasRoute && (/\b(can'?t|cannot|unable to|won'?t be able to|don'?t want to|do not want to)\s+(use|climb|take|do|manage|go up|go down|get up|get down)\b|\bavoid (this|that|these|those|the)\b|\b(blocked|out of (service|order)|broken|closed)\b/.test(low) && kinds.length ||
      /\b(another|other|different|alternative|alternate)\s+(route|way|option|path)\b|\bis there another\b|\bsomething else\b/.test(low))) return {...res, intent: 'avoid', kinds, prefs};
  if (/\bwhy\b|\bdiffer|\bcompare\b|\bcomparison\b|\bwhich (route|one|option|is better|should)\b|\btrade.?offs?\b|\bpros and cons\b/.test(low)) return {...res, intent: 'compare', prefs};
  if (/\b(not|un|n'?t)\s?verified\b|\bunverified\b|\bunknown\b|\bmissing\b|\bnot (known|recorded|checked)\b|\bwhat (info|information|data)\b|\bwhat don'?t you know\b|\bhow (sure|reliable|accurate|certain)\b|\bcan i trust\b|\bconfiden/.test(low)) return {...res, intent: 'unverified'};
  if (/\bsimpl|\bplain (english|language|words)\b|\beasier\b|\bmore clearly\b|\bshorter (words|instructions|sentences)\b/.test(low)) return {...res, intent: 'simpler'};
  if (/\bdirections?\b|\bsteps\b(?![^.?!]*\bavoid)|\binstructions?\b|\bturn[- ]by[- ]turn\b|\bread (me )?(the )?(route|directions)\b/.test(low) && !prefs.length) return {...res, intent: 'directions'};
  if (OVERVIEW.test(low)) return {...res, intent: 'overview'};
  if (/\b(swap|reverse|switch|flip)\b|\bway back\b|\breturn journey\b|\bgo back home\b/.test(low)) return {...res, intent: 'swap'};
  if (/\bexits?\b/.test(low)) return {...res, intent: 'exits'};
  if (/\b(start|begin)\b[^.?!]*\b(guidance|navigation|navigating)\b|\bnavigate\b|\bguide me\b/.test(low)) return {...res, intent: 'guidance'};
  if (prefs.length) return {...res, intent: 'prefs', prefs};
  // Answering "Where are you going?" with just a place name.
  if (ctx.awaiting && !QUESTION.test(low) && low.split(' ').length <= 7) {
    const place = cleanPlace(low);
    if (GPS.test(place) && ctx.awaiting === 'start') return {...res, intent: 'plan', fromGPS: true};
    if (place && !GPS.test(place)) return {...res, intent: 'plan', [ctx.awaiting === 'start' ? 'from' : 'to']: place};
  }
  return res;
}

/* ------------------------------------------------------------ place matching */
const core = s => String(s || '').toLowerCase().replace(/\b(mrt|lrt)\b|\bstation\b|\bexit\b.*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const metres = (a, b) => { const k = 111320, dx = (a.lng - b.lng) * k * Math.cos(a.lat * Math.PI / 180), dy = (a.lat - b.lat) * k; return Math.hypot(dx, dy); };
/** One clear match is used directly (and the person can change it); anything less clear is a choice for the person. */
function pickPlace(query, results) {
  const list = (results || []).filter(r => r && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)));
  if (!list.length) return {options: []};
  const q = core(query), wantsStation = /\b(mrt|lrt|station)\b/i.test(query);
  const exact = list.filter(r => core(r.name) === q && !r.exit);
  const stations = list.filter(r => r.source === 'lta' && !r.exit && core(r.name) === q);
  if (wantsStation && stations.length === 1) return {choice: stations[0]};
  // Same name, different places (e.g. two "National Library" results some way apart): ask.
  const distinct = exact.filter((r, i) => exact.findIndex(o => metres(o, r) < 150) === i);
  if (distinct.length === 1 && !(wantsStation && list.some(r => r.source === 'lta' && core(r.name) === q && r !== distinct[0]))) return {choice: distinct[0]};
  if (list.length === 1 && !list[0].approximate) return {choice: list[0]};
  return {options: list.slice(0, 4)};
}

/* ------------------------------------------------------------ replies (from a snapshot of app state only) */
/** snapshot: {start, end, routes, summaries, selected, recommended, tagLabel, prefs, prefLabels, planning, exclude} */
const ready = (snap, i) => { const s = snap.summaries && snap.summaries[i]; return s && !s.loading ? s : null; };
const hasRoutes = snap => !!(snap.routes && snap.routes.length && !snap.routes[0].illustrative);
const placeName = p => p ? p.name : '';

function routeLine(snap, r, i) {
  const sm = ready(snap, i), multi = snap.routes.length > 1;
  const tags = [multi && i === snap.recommended ? snap.tagLabel : '', multi && i === snap.selected ? 'selected' : ''].filter(Boolean);
  const facts = sm ? sm.headline.map(Access.chip).filter(Boolean).join(', ') : plural(r.counts.stairs || 0, 'stair section', 'stair sections') + ' in the directions (details still loading)';
  return r.label + (tags.length ? ' (' + tags.join(', ') + ')' : '') + ': ' + fmtTime(r.duration_s) + ', ' + fmtDist(r.distance_m) + '. ' + facts + '.';
}
function routesReply(snap) {
  if (!snap.routes || !snap.routes.length) return {paras: ['No routes are loaded yet.'], actions: [{do: 'compare', label: 'Find routes'}]};
  if (snap.routes[0].illustrative) return {paras: ['I couldn’t get walking routes: the routing service didn’t respond. The map shows only a straight line between the two places, which isn’t a path you can follow.'],
    actions: [{do: 'compare', label: 'Try again'}, {do: 'overview', label: 'Open the planner'}]};
  const one = snap.routes.length === 1, r0 = snap.routes[0];
  return {
    paras: [(one ? 'Here is the route' : 'Here are the ' + snap.routes.length + ' options') + ' from ' + placeName(snap.start) + ' to ' + placeName(snap.end) + ':'],
    list: snap.routes.map((r, i) => routeLine(snap, r, i)).concat(one && r0.sameAs ? ['Both route profiles chose the same path.'] : []),
    note: 'From OpenStreetMap map data. Not verified as accessible.' + (snap.exclude ? ' Avoiding ' + plural(snap.exclude, 'point', 'points') + ' you chose.' : ''),
    actions: [{do: 'overview', label: 'Show on the map'}].concat(one ? [] : [{do: 'select', arg: snap.selected === 0 ? 1 : 0, label: 'Select ' + snap.routes[snap.selected === 0 ? 1 : 0].label.toLowerCase()},
      {do: 'ask', label: 'Why are they different?'}], [{do: 'ask', label: 'What isn’t verified?'}]),
  };
}
const metricsOf = (snap, i) => ready(snap, i) || {metrics: {stairs: snap.routes[i].counts.stairs || 0, crossings: snap.routes[i].counts.crossing || 0, lifts: snap.routes[i].counts.elevator || 0}};
function reasons(snap) {
  const p = snap.prefs || {}, out = [];
  if (p.stepfree) out.push('wheelchair-profile routing is on');
  if (p.avoidstairs && !p.stepfree) out.push('you chose to avoid stairs');
  if (p.shorter) out.push('you chose a shorter distance');
  if (p.fewercrossings) out.push('you chose fewer road crossings');
  if (p.avoidroads) out.push('you chose less walking along roads');
  if (p.simpler) out.push('you chose fewer turns');
  if (p.shelter) out.push('you chose more underground or indoor walking');
  return out;
}
function compareReply(snap) {
  if (!hasRoutes(snap)) return {paras: ['There are no routes to compare yet. Tell me where you’re going, for example “Orchard MRT to Paragon”.'], actions: []};
  const rs = snap.routes;
  if (rs.length === 1) return {paras: [rs[0].sameAs ? 'There’s only one option because the wheelchair and standard profiles chose the same path. The wheelchair profile just assumes a slower pace (' + fmtTime(rs[0].duration_s) + ' instead of about ' + fmtTime(rs[0].sameAs.duration_s) + ').'
    : 'There’s only one route option for this journey.'], actions: [{do: 'ask', label: 'What isn’t verified?'}]};
  const sel = snap.selected, other = sel === 0 ? 1 : 0, a = rs[sel], b = rs[other];
  const diff = Access.compare(metricsOf(snap, sel), metricsOf(snap, other), a, b);
  const paras = [diff ? 'The selected option, ' + a.label.toLowerCase() + ', is ' + diff.replace(/^Compared with [^:]+: /, '').replace(/\.$/, '') + ' compared with the ' + b.label.toLowerCase() + '.'
    : 'Map data shows no difference in time, distance, recorded stairs, lifts or crossings between the two options.'];
  if (rs.some(r => r.profile === 'wheelchair') && rs.some(r => r.profile === 'standard')) paras.push('The wheelchair-profile route avoids stairs recorded in map data, which can mean a longer way round. It also assumes a slower pace, so its time is longer even over the same distance.');
  const why = reasons(snap), rec = rs[snap.recommended];
  paras.push(why.length ? rec.label + ' is marked “' + snap.tagLabel + '” because ' + why.join(' and ') + '.' : rec.label + ' is marked “Fastest” because no route settings are on.');
  if (!ready(snap, 0) || !ready(snap, 1)) paras.push('Accessibility details are still loading, so this uses what the directions mention.');
  return {paras, note: 'Based on map data, not checked on site.', actions: [{do: 'select', arg: other, label: 'Select ' + b.label.toLowerCase()}, {do: 'overview', label: 'Show on the map'}]};
}
const ALWAYS_UNKNOWN = ['Live lift status', 'Kerb heights and ramps', 'Slopes', 'Covered walkways', 'Crossing signals and tactile paving', 'Seating and rest points'];
function unverifiedReply(snap) {
  if (!hasRoutes(snap)) return {paras: ['For any route, Pathway has no data on:'], list: ALWAYS_UNKNOWN, note: 'Stairs, lifts and crossings come from community map data that nobody has checked on site.', actions: [{do: 'ask', label: 'What does map data mean?'}]};
  const i = snap.selected, sm = ready(snap, i), r = snap.routes[i];
  if (!sm) return {paras: ['Accessibility details for this route are still loading. Ask me again in a moment.'], actions: [{do: 'ask', label: 'Which parts aren’t verified?'}]};
  const unknown = sm.items.filter(it => it.confidence === 'unknown').map(it => it.label + ': ' + it.text.replace(/\.$/, '') + '.');
  const official = sm.items.filter(it => it.confidence === 'verified').map(it => it.text.replace(/\.$/, '') + '.');
  return {paras: ['For the ' + r.label.toLowerCase() + ', Pathway has no data on:'], list: unknown,
    note: 'Everything else, including stairs, lifts and crossings, comes from community map data and hasn’t been checked on site.' + (official.length ? ' Official: ' + official.join(' ') : ''),
    actions: [{do: 'ask', label: 'What does map data mean?'}]};
}
function count(snap, kind) { const r = hasRoutes(snap) && snap.routes[snap.selected]; return r ? r.steps.filter(s => s.kind === kind).length : null; }
function liveReply(topic, snap) {
  const route = hasRoutes(snap), sm = route && ready(snap, snap.selected);
  const lifts = count(snap, 'elevator'), crossings = count(snap, 'crossing');
  switch (topic) {
    case 'lift': case 'escalator': {
      const kind = topic === 'lift' ? 'elevator' : 'escalator', word = topic === 'lift' ? 'lift' : 'escalator', n = count(snap, kind);
      return {paras: ['Pathway has no live ' + word + ' information, so I can’t tell whether a ' + word + ' is working.' +
        (n === null ? '' : n ? ' The directions for this route include ' + plural(n, word, word + 's') + '.' : ' The directions for this route don’t include any ' + word + 's.'),
        'Check signs at the station or building, or ask staff.' + (n ? ' If one is out of service, I can look for a route that avoids it.' : '')],
        actions: n ? [{do: 'avoidmenu', arg: kind, label: 'Avoid a ' + word + ' on this route'}] : []};
    }
    case 'safe': return {paras: ['I can’t tell whether a route or crossing is safe. Pathway doesn’t know about traffic, signals, kerbs, lighting or obstacles, and its map data isn’t verified.' + (crossings ? ' The directions for this route include ' + plural(crossings, 'road crossing', 'road crossings') + '.' : ''),
      'Please use your usual judgement and aids.'], actions: []};
    case 'signals': return {paras: ['Pathway doesn’t know whether crossings have traffic lights, audible signals or tactile paving.' + (crossings ? ' This route has ' + plural(crossings, 'road crossing', 'road crossings') + ' in its directions.' : '')], actions: []};
    case 'kerbs': return {paras: ['Kerb heights, ramps and slopes aren’t in Pathway’s data, so I can’t say how steep or level a route is.'], actions: []};
    case 'shelter': {
      const u = sm && sm.metrics.underpass;
      return {paras: ['Covered walkways aren’t in Pathway’s data, and it has no weather information.' + (u >= 10 ? ' Map data records about ' + fmtDist(u) + ' underground or indoors on this route, which is likely sheltered.' : ''),
        'You can turn on “More underground or indoor”. It’s experimental and only uses what the map records as tunnels or indoor ways.'], actions: snap.prefs && snap.prefs.shelter ? [] : [{do: 'pref', arg: 'shelter', label: 'Prefer underground or indoor'}]};
    }
    case 'crowds': return {paras: ['Pathway has no live information about crowds or queues.'], actions: []};
    case 'hours': return {paras: ['Pathway has no information about opening hours.'], actions: []};
    case 'toilets': return {paras: ['Pathway has no data on toilets, seating or rest points yet.'], actions: []};
  }
  return {paras: ['Pathway has no live information about that.'], actions: []};
}
function avoidReply(snap, kinds = []) {
  if (!hasRoutes(snap)) return {paras: ['Plan a route first. Then I can look for one that avoids a staircase, lift, escalator or crossing on it.'], actions: []};
  const r = snap.routes[snap.selected], want = kinds.length ? kinds : Object.keys(KIND);
  const points = r.steps.map((s, i) => ({s, i})).filter(({s}) => want.includes(s.kind) && s.shape_index != null);
  const other = snap.routes.length > 1 ? (snap.selected === 0 ? 1 : 0) : -1;
  const otherAction = other >= 0 ? [{do: 'select', arg: other, label: 'Select ' + snap.routes[other].label.toLowerCase()}] : [];
  if (!points.length) {
    const what = kinds.length ? kinds.map(k => KIND[k].toLowerCase() + (k === 'stairs' ? '' : 's')).join(' or ') : 'stairs, lifts, escalators or crossings';
    return {paras: ['The directions for the selected route don’t list any ' + what + ', so there’s nothing to avoid on it.' + (other >= 0 ? ' The other option is ' + snap.routes[other].label.toLowerCase() + '.' : '')], actions: otherAction};
  }
  return {paras: [points.length === 1 ? 'Is this the one you can’t use? I’ll look for routes that avoid it.' : 'Which one can’t you use? I’ll look for routes that avoid it.',
    'Pathway can’t confirm a new route is accessible.'],
    actions: points.slice(0, 6).map(({s, i}) => ({do: 'avoid', arg: i, label: KIND[s.kind] + ' at step ' + (i + 1) + ': ' + (s.short || s.instruction)})).concat(otherAction, [{do: 'cancel', label: 'Keep this route'}])};
}
function directionsReply(snap, simple) {
  if (!hasRoutes(snap)) return {paras: ['There are no directions yet. Tell me where you’re going first.'], actions: []};
  const r = snap.routes[snap.selected], steps = r.steps, max = 8;
  const text = s => String(simple ? (s.short || s.instruction) : s.instruction).replace(/\.\s*$/, '') + (KIND[s.kind] ? ' (' + KIND[s.kind].toLowerCase() + ')' : '') + (s.distance_m ? ', ' + fmtDist(s.distance_m) : '') + '.';
  return {paras: [(simple ? 'Simpler directions for the ' : 'Directions for the ') + r.label.toLowerCase() + ', ' + fmtTime(r.duration_s) + ' and ' + fmtDist(r.distance_m) + ':'],
    list: steps.slice(0, max).map((s, i) => (i + 1) + '. ' + text(s)), ordered: true,
    note: (steps.length > max ? plural(steps.length - max, 'more step', 'more steps') + ' in the full list. ' : '') + 'GPS is approximate. Pathway can’t see crossings, obstacles or entrances.',
    actions: [{do: 'steps', label: 'Show all steps'}, {do: 'read', label: 'Read directions aloud'}]};
}
function termReply(id) {
  const t = TERMS.find(x => x.id === id);
  if (!t) return {paras: ['I can explain these labels: ' + TERMS.slice(0, 8).map(x => '“' + x.title + '”').join(', ') + '. Which one?'], actions: [{do: 'ask', label: 'What does no stairs recorded mean?'}]};
  return {paras: ['“' + t.title + '”: ' + t.text], actions: []};
}
function helpReply(snap) {
  return {paras: ['I can help you plan and understand a walking route. I follow a small set of rules and use only Pathway’s own route data. I’m not an AI model, so keep requests short.'],
    list: ['Plan a journey: “Orchard MRT to Paragon”', 'Set a need: “I use a wheelchair” or “I prefer less walking”', 'Compare routes: “Why are these routes different?”',
      'Check the data: “Which parts aren’t verified?” or “What does no stairs recorded mean?”', 'Change route: “I can’t use this staircase”', 'Directions: “Explain the directions more simply”'],
    note: 'Everything here also works in the planner, with the search fields, route cards and map.', actions: []};
}
function unknownReply(snap) {
  return {paras: ['Sorry, I didn’t understand that. I only recognise a few kinds of request, and I can’t answer general questions.'],
    actions: [{do: 'ask', label: 'What can you do?'}, {do: 'overview', label: 'Use the planner instead'}]};
}
function suggestions(snap) {
  if (hasRoutes(snap)) return ['Why are these routes different?', 'Which parts aren’t verified?', 'Is the lift working?', 'I can’t use these stairs', 'Explain the directions more simply'];
  return ['Orchard MRT to Paragon', 'I use a wheelchair', 'What does no stairs recorded mean?', 'What can you do?'];
}

const KIND_WORDS = {stairs: ['set of stairs', 'sets of stairs'], elevator: ['lift', 'lifts'], escalator: ['escalator', 'escalators'], crossing: ['road crossing', 'road crossings']};
const kindWord = (kind, n) => (KIND_WORDS[kind] || ['point', 'points'])[n === 1 ? 0 : 1];
const api = {kindWord, parse, pickPlace, routesReply, compareReply, unverifiedReply, liveReply, avoidReply, directionsReply, termReply, helpReply, unknownReply, suggestions, reasons, TERMS, LIVE, PREFS, fmtTime, fmtDist};
root.PathwayAsk = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
