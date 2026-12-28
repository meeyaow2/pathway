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
// Typo tolerance for the words the rules depend on (not for place names, which go to search unchanged).
// Only words of 6+ letters are corrected, and only to a word with the same first letter, so short everyday
// words ("stops", "walked") are never turned into something else.
const VOCAB = ['wheelchair', 'wheelchairs', 'stairs', 'staircase', 'staircases', 'elevator', 'elevators', 'escalator', 'escalators', 'crossing', 'crossings',
  'directions', 'different', 'difference', 'verified', 'unverified', 'sheltered', 'shelter', 'entrance', 'entrances', 'accessible', 'instructions', 'compare', 'between'];
function editDistance(a, b) { // Damerau–Levenshtein (adjacent transpositions count as one edit)
  const d = Array.from({length: a.length + 1}, (_, i) => [i].concat(Array(b.length).fill(0)));
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// Short words are only corrected for a swapped pair of letters ("wlak", "fra"), which rarely turns one real word into another.
const SHORT = ['walk', 'far', 'lift', 'lifts', 'steps', 'stair', 'ramp', 'route', 'cross', 'avoid', 'less', 'shorter', 'easy'];
const swapped = (a, b) => a.length === b.length && a !== b && [...a].some((_, i) => a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2) === b);
function fixTypos(low) {
  low = low.replace(/\b[a-z]{3,5}\b/g, w => SHORT.includes(w) ? w : SHORT.find(v => v[0] === w[0] && swapped(w, v)) || w);
  return low.replace(/[a-z]{6,}/g, w => {
    if (VOCAB.includes(w)) return w;
    const max = w.length >= 9 ? 2 : 1;
    const hit = VOCAB.filter(v => v[0] === w[0] && Math.abs(v.length - w.length) <= max).find(v => editDistance(w, v) <= max);
    return hit || w;
  });
}

// What Pathway's route settings actually do. Pathway always works out two routes (standard and wheelchair profile).
// Only "Use mapped lifts" (prefs key lifts) changes how they are calculated; the others choose which of the two to suggest.
const EFFECTS = {
  stepfree: {effect: 'choose', text: 'suggests the wheelchair-profile route, which avoids stairs recorded in map data'},
  avoidstairs: {effect: 'choose', text: 'suggests the option with the fewest stairs recorded in map data'},
  lifts: {effect: 'route', text: 'recalculates the routes without the usual time penalty for lifts, so routes through lifts are more likely'},
  shorter: {effect: 'choose', text: 'suggests the shorter of the two options. It doesn’t search for other routes'},
  simpler: {effect: 'choose', text: 'suggests the option with fewer turns'},
  fewercrossings: {effect: 'choose', text: 'suggests the option with fewer road crossings recorded in map data'},
  avoidroads: {effect: 'choose', text: 'suggests the option with less walking along roads, from map data'},
  shelter: {effect: 'choose', text: 'experimental: suggests the option with more walking recorded as underground or indoor. Covered walkways aren’t in the data'},
};
// Needs people describe in their own words. `keys` are the route settings Pathway can apply for that need.
const NEEDS = {
  wheelchair: {label: 'wheelchair user', preset: 'wheelchair'},
  mobility: {label: 'walking aid or limited walking', preset: 'mobility'},
  pram: {label: 'pram or stroller', keys: ['avoidstairs', 'lifts']},
  vision: {label: 'blind or low vision', keys: []},
  hearing: {label: 'Deaf or hard of hearing', keys: []},
};
// Features someone can ask to avoid, prefer or say are fine. Matched against the typo-fixed text.
const FEATURE = {
  stairs: /\b(stairs?|steps|staircases?|stairways?|stairwells?|step[- ]?free|no[- ]steps?)\b/g,
  lifts: /\b(lifts?|elevators?)\b/g,
  escalators: /\bescalators?\b/g,
  crossings: /\b(road )?crossings?\b|\bcross(ing)? (the |a |busy )?roads?\b/g,
  shelter: /\b(sheltered|shelter|covered|indoors?|underground|under cover|undercover|out of the (rain|sun))\b/g,
  turns: /\b(turns|turning|corners)\b/g,
};
// Stance words before a feature. The match ending closest to the feature wins (ties: the longer phrase), so
// "I can't use stairs and prefer lifts" reads as stairs: avoid, lifts: prefer.
const STANCE = [
  [/\b(don'?t|do not|no need to|needn'?t|not)\s+(need\s+|have\s+|want\s+)?(to\s+)?(avoid|skip)\b/g, 'ok'],
  [/\b(fine|ok|okay|happy|comfortable|alright)\s+(with|using|to use|taking|to take|climbing|to climb)\b/g, 'ok'],
  [/\b(can|could)\s+(use|manage|climb|take|do|handle|walk up)\b/g, 'ok'],
  [/\b(don'?t|do not|doesn'?t|never)\s+(mind|need|use|require)\b/g, 'ok'],
  // An inability or refusal includes the verb after it, so "can't use stairs" isn't read as "use stairs".
  [/\b(can'?t|cannot|can not|couldn'?t|unable to|not able to|won'?t be able to|struggle (with|to|on)|have trouble (with)?|hard to|difficult to)(\s+(use|climb|take|do|manage|handle|go up|go down|walk up|walk down|deal with|cope with|get up|get down))?\b/g, 'avoid'],
  [/\b(don'?t|do not|doesn'?t)\s+(want|like)(\s+(to\s+)?(use|take|climb|using|taking|climbing))?\b|\brather not( use| take)?\b|\bhate\b/g, 'avoid'],
  [/\b(without|not|no|avoid|avoiding|instead of)\s+(using|taking|use|take|climbing)\b/g, 'avoid'],
  [/\b(avoid|avoiding|skip|skipping|bypass|without|no|not|fewer|less|least|minimi[sz]e|away from|instead of|other than|except)\b/g, 'avoid'],
  [/\b(prefer|preferring|use|using|take|taking|want|need|needs|with|via|through|keep me|stay|staying|would like|like|more)\b/g, 'prefer'],
];
// Said after the feature: "stairs are fine", "stairs are hard for me".
const AFTER = [[/^\W*(are|is)\s+(fine|ok|okay|alright|no problem|not a problem)\b/, 'ok'], [/^\W*(are|is)\s+(hard|difficult|a problem|an issue|tough|painful|impossible|not (ok|okay|possible))\b/, 'avoid']];
const WALK_LESS = /\b(can'?t|cannot|unable to|not able to|struggle to|don'?t want to|do not want to|rather not|hard to|difficult to)\s+walk(ing)?\s+(too |very |that |so )?(far|much|long|a lot|a long way)\b|\b(less|least|minimi[sz]e|minimum|not much|not too much|shorter|shortest|little)\s+walk(ing)?\b|\bnot too far\b|\bshort(er|est)? (route|distance|way|walk)\b|\bget(s)? tired\b|\btires? easily\b|\bshort distances?\b/;
const WALK_OK = /\b(don'?t mind|happy to|fine|ok|okay|no problem)\b[^.?!]{0,15}\bwalk(ing)?\b|\bcan walk (far|a lot|long)\b|\bwalking (is|'?s) (fine|ok|okay)\b/;
const ROADS_LESS = /\b(away from|avoid|avoiding|less|fewer|not along|off)\b[^.?!]{0,12}\b(roads?|traffic|cars)\b/;
const NOT_ME = /\b(don'?t|do not|doesn'?t|not|no longer|never|isn'?t|aren'?t|am not|'m not)\b[^.?!]{0,18}$/;
const WHEELCHAIR = /\bwheel ?chairs?\b(?![- ]?(profile|route|accessible|friendly))/;
const MOBILITY = /\b(walkers?|rollators?|walking (frames?|sticks?|aids?)|zimmer( frames?)?|crutch(es)?|mobility (aids?|scooters?)|bad (knees?|hips?|legs?|back)|knee problems?|hip problems?|limp)\b/;
const PRAM = /\b(prams?|strollers?|buggy|buggies|pushchairs?)\b/;
const VISION = /\b(blind|low vision|visually impaired|vision impair(ed|ment)|partially sighted|can'?t see|poor (eye)?sight|sight loss|screen ?reader|white cane|guide dog)\b/;
const HEARING = /\b(deaf|hard of hearing|hearing (aid|loss|impair(ed|ment)))\b/;
const QUESTION = /^(is|are|will|does|do|can|could|would|should|has|have|was|were|any|how|what|which|where|why|when)\b|\?\s*$/;
// A question that asks Pathway to do something ("is there a way without stairs?") rather than asks about the data.
const REQUEST_Q = /^(is there|are there) (a|an|any)?\s*(other |another |different |alternative )?(way|route|path|option)|^(can|could|would|will) you\b|^(how )?(can|could) (i|we) (avoid|skip|get|go)\b|^please\b/;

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
// Questions about route features. These get an answer from the route data, never a settings change.
const FACTS = [
  {topic: 'entrance', re: /\b(accessible )?(entrances?|doors?|ways? in|exits? with (a )?lifts?)\b/},
  {topic: 'access', re: /\b(step[- ]?free|wheel ?chair[- ]?(accessible|friendly)|accessible|barrier[- ]free)\b/},
  {topic: 'liftwhere', re: /\b(where|nearest|closest)\b[^?]*\b(lifts?|elevators?)\b|\b(lifts?|elevators?)\b[^?]*\bwhere\b/},
  {topic: 'stairs', re: /\b(stairs?|steps|staircases?)\b/},
  {topic: 'lifts', re: /\b(lifts?|elevators?)\b/},
  {topic: 'crossings', re: /\bcrossings?\b/},
];
// Things Pathway has no live data for. Checked before anything else, so "is the lift working?" never gets a route answer.
const LIVE = [
  {topic: 'lift', re: /\b(lifts?|elevators?)\b[^?]*\b(work|working|broken|out of (service|order)|down|running|open|closed|available|maintenance)\b|\b(working|broken|out of service|out of order)\b[^?]*\b(lifts?|elevators?)\b/},
  {topic: 'escalator', re: /\bescalators?\b[^?]*\b(work|working|broken|out of (service|order)|down|running)\b/},
  {topic: 'safe', re: /\b(safe|safely|safety|dangerous|danger|risky)\b/},
  {topic: 'signals', re: /\b(traffic lights?|signals?|beeping|audible|tactile)\b/},
  {topic: 'kerbs', re: /\b(kerbs?|curbs?|ramps?|slopes?|steep|gradients?|hills?|uneven)\b/},
  {topic: 'shelter', re: /\b(sheltered|shelter|covered|rain|raining|weather|sunny|hot)\b/},
  {topic: 'crowds', re: /\b(crowd|crowded|busy|queue|people)\b/},
  {topic: 'hours', re: /\b(open now|opening hours|closing|closed|open today)\b|^(is|are)\b[^?]*\bopen\??$/},
  {topic: 'toilets', re: /\b(toilets?|restrooms?|washrooms?|benches?|seats?|seating|rest)\b/},
];
// Common requests that are outside what Pathway does, so the reply can say so specifically.
const OUTSIDE = [
  {what: 'book or order anything', re: /\b(book|order|buy|pay|reserve|call (a|me)|taxi|grab|cab|delivery|food)\b/},
  {what: 'plan bus or train journeys', re: /\b(bus|buses|train times?|mrt times?|timetable|next train|public transport|fare)\b/},
  {what: 'answer general questions', re: /\b(news|joke|who are you|are you (an? )?(ai|robot|human|chatgpt)|tell me about|recommend (a|some)|restaurant|shopping)\b/},
];
const ALSO = [ // a second request in the same message, offered as a button instead of answered silently
  {intent: 'compare', label: 'Why are the routes different?', re: /\bwhy\b|\bdiffer|\bcompare\b|\bwhich (route|one|option) is better\b/},
  {intent: 'unverified', label: 'What isn’t known about this route?', re: /\bverified\b|\bunknown\b|\bwhat (isn'?t|is not) known\b/},
  {intent: 'directions', label: 'Show the directions', re: /\bdirections?\b|\binstructions?\b/},
];
const PLACE_WORDS = /^(home|my home|my house|my place|work|my work|my office|the office|office|school|my school)$/;

/* ------------------------------------------------------------ parsing */
function cleanPlace(s) {
  let p = normalise(s).toLowerCase();
  p = p.split(/[,.;!?]|\s+(?:and|but|please|with|without|avoiding|using|via|because|so|then|if|in a wheel ?chair|by wheel ?chair|on foot|though|although)\b/)[0];
  p = p.replace(/^(the|a)\s+/, '').replace(/\s+(please|thanks|thank you)$/, '').trim();
  return p.length >= 2 && p.length <= 80 ? p : '';
}
// "easier to follow", "hard to read": "to" followed by a verb isn't a destination.
const TO_VERB = /^(follow|read|understand|use|do|see|hear|find|walk|climb|manage|reach|get|go|take|avoid|cross|make|be|know|say|ask)\b/;
const NOT_PLACE = /\b(directions?|instructions?|easier|simpler|clearer|harder|hard|able|want|need|have to|going|used)\b/;
const GPS = /^(here|my (current )?(location|position)|where i am( now)?|current location|me|my place)$/;
function places(low) {
  let from = '', to = '', m;
  if ((m = low.match(/\bfrom\s+(.+?)\s+to\s+(.+)/))) { from = m[1]; to = m[2]; }
  else {
    m = low.match(/\b(?:get|go|going|walk|walking|travel|travelling|traveling|head|heading|route|routes|directions|way|navigate|take me|bring me|guide me|lead me)\s+(?:me\s+|myself\s+|back\s+)?to\s+(.+)/) ||
        low.match(/\b(?:reach|find my way to)\s+(.+)/) || low.match(/^(?:to|towards)\s+(.+)/);
    if (m && !TO_VERB.test(m[1])) to = m[1];
    // "… to Paragon from Orchard": the start comes after the destination.
    if (to && (m = to.match(/^(.+?)\s+from\s+(.+)$/))) { to = m[1]; from = m[2]; }
    m = low.match(/\b(?:i'?m|i am|we'?re|we are|starting|start|leaving|i'?ll be|i will be)\s+(?:at|from|in|near|outside|by|beside)\s+(.+)/) ||
        (!from && /^from\s/.test(low) ? low.match(/^from\s+(.+)/) : null);
    if (m) from = m[1];
    if (!from && !to && (m = low.match(/^(.{2,40}?)\s+to\s+(.{2,60})$/)) && !QUESTION.test(m[1]) && !/^(i|we|you|want|need|like|have|how|go|get|make|is|it)\b/.test(m[1]) && !NOT_PLACE.test(m[1]) && !TO_VERB.test(m[2])) { from = m[1]; to = m[2]; }
  }
  from = cleanPlace(from); to = cleanPlace(to);
  return {from: GPS.test(from) ? '' : from, fromGPS: GPS.test(from), to: GPS.test(to) ? '' : to};
}
function clauses(low) {
  // Split where the subject or stance changes; keep "avoid stairs and crossings" together.
  return low.split(/[.;!?]+|,|\s+(?:but|though|although|however|except that|whereas)\s+|\s+and\s+(?=(?:i|i'm|im|we|she|he|they|my|prefer|want|need|avoid|use|can|could|would|don'?t|do not|no|fewer|less|keep|stay)\b)/).map(c => c.trim()).filter(Boolean);
}
/** Stance for each feature mentioned: {stairs: 'avoid'|'prefer'|'ok'|'mention', …} (several mentions: the last wins, conflicts are reported). */
function stances(low) {
  const out = {}, conflict = new Set();
  for (const c of clauses(low)) {
    for (const [f, re] of Object.entries(FEATURE)) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(c))) {
        let st = /step[- ]?free|no[- ]steps?/.test(m[0]) ? 'avoid' : 'mention';
        if (st === 'mention') {
          const before = c.slice(Math.max(0, m.index - 45), m.index); let best = null;
          for (const [sre, s] of STANCE) { sre.lastIndex = 0; let k; while ((k = sre.exec(before))) { const end = k.index + k[0].length; if (!best || end > best.end || end === best.end && k[0].length > best.len) best = {end, len: k[0].length, s}; } }
          const after = c.slice(m.index + m[0].length), post = AFTER.find(([are]) => are.test(after));
          st = post ? post[1] : best ? best.s : 'mention';
        }
        if (out[f] && out[f] !== st && st !== 'mention' && out[f] !== 'mention') conflict.add(f);
        if (!out[f] || st !== 'mention') out[f] = st;
      }
    }
    if (WALK_OK.test(c)) out.walking = 'ok'; else if (WALK_LESS.test(c)) out.walking = 'avoid';
    if (ROADS_LESS.test(c)) out.roads = 'avoid';
  }
  return {stance: out, conflicts: [...conflict]};
}
/** Route-setting changes and stated needs. Changes are {key, on} or {need, on}; nothing is turned on for a need someone says they don't have. */
function needsIn(fixed) {
  const changes = [], notes = [], {stance, conflicts} = stances(fixed);
  const set = (key, on) => { if (!changes.some(c => c.key === key)) changes.push({key, on}); };
  const neg = re => { const m = fixed.match(re); return m && NOT_ME.test(fixed.slice(0, m.index)); };
  if (WHEELCHAIR.test(fixed)) { if (neg(WHEELCHAIR)) changes.push({need: 'wheelchair', on: false}); else changes.push({need: 'wheelchair', on: true}); }
  if (MOBILITY.test(fixed) && !neg(MOBILITY)) changes.push({need: 'mobility', on: true});
  if (PRAM.test(fixed) && !neg(PRAM)) changes.push({need: 'pram', on: true});
  if (VISION.test(fixed) && !neg(VISION)) notes.push('vision');
  if (HEARING.test(fixed) && !neg(HEARING)) notes.push('hearing');
  const s = stance;
  if (s.stairs === 'avoid') set('avoidstairs', true); else if (s.stairs === 'ok') set('avoidstairs', false);
  if (s.lifts === 'prefer') set('lifts', true); else if (s.lifts === 'avoid' || s.lifts === 'ok' && /\bneed\b/.test(fixed)) set('lifts', false);
  if (s.walking === 'avoid') set('shorter', true); else if (s.walking === 'ok') set('shorter', false);
  if (s.crossings === 'avoid') set('fewercrossings', true); else if (s.crossings === 'ok') set('fewercrossings', false);
  if (s.roads === 'avoid') set('avoidroads', true);
  if (s.shelter === 'prefer') set('shelter', true); else if (s.shelter === 'ok' || s.shelter === 'avoid') set('shelter', false);
  if (s.turns === 'avoid') set('simpler', true);
  return {changes, notes, stance, conflicts: conflicts.filter(f => ({stairs: 1, lifts: 1, crossings: 1, shelter: 1})[f])};
}
function kindsIn(low) {
  const k = [];
  if (/\b(stairs?|steps|staircases?)\b/.test(low)) k.push('stairs');
  if (/\b(lifts?|elevators?)\b/.test(low)) k.push('elevator');
  if (/\bescalators?\b/.test(low)) k.push('escalator');
  if (/\bcrossings?\b/.test(low)) k.push('crossing');
  return k;
}
const alsoIn = (fixed, primary) => ALSO.filter(a => a.intent !== primary && a.re.test(fixed)).map(({intent, label}) => ({intent, label}));

/**
 * @param text  what the person typed or chose
 * @param ctx   {awaiting: 'start'|'end'|null, hasRoute: bool}
 * @returns     {intent, text, from, to, fromGPS, prefs: [{key|need, on}], permanent, notes, kinds, topic, term, also, conflicts, what}
 *              permanent: the person asked for a lasting change ("always", "from now on"); otherwise preference
 *              changes are for this journey only.
 */
function parse(text, ctx = {}) {
  const raw = normalise(text), low = raw.toLowerCase(), fixed = fixTypos(low);
  const res = {intent: 'unknown', text: raw, prefs: [], notes: [], from: '', to: '', fromGPS: false, also: [],
    permanent: /\b(always|from now on|every time|for all (my )?(journeys|trips|routes)|for future (journeys|trips)|in future|by default|save (this|that|these|it) (as|to) my (preferences?|settings))\b/.test(fixed)};
  let m;
  if (!low) return {...res, intent: 'empty'};
  if (/^(restart|start (over|again)|clear( (the )?(chat|conversation))?|reset|new (chat|conversation))\b/.test(fixed)) return {...res, intent: 'restart'};
  if (/^(help|\?|what can you do|what can i (ask|say)|how does this work|what do you do)\b/.test(fixed)) return {...res, intent: 'help'};
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b[!. ]*$/.test(fixed)) return {...res, intent: 'greeting'};
  if (/^(thanks|thank you|ok|okay|great|cool)\b[!. ]*$/.test(fixed)) return {...res, intent: 'thanks'};
  if (/^(please )?(undo( that| it| this| the last (change|settings?))?|change (it|that) back|put (it|that) back|revert( that)?)( please)?[.! ]*$/.test(fixed)) return {...res, intent: 'undo'};
  // "What does X mean?" — only explain terms Pathway itself uses.
  if (/\bmean(s|ing)?\b|\bwhat (is|are|does) (a |an |the )?["']?(no stairs|stair section|map data|official|unknown|best match|same path|wheel ?chair[- ]?profile|standard|approximate|straight)|\bexplain (the |this )?(term|label|word|tag|badge)/.test(fixed)) {
    const term = TERMS.find(t => t.re.test(fixed));
    return {...res, intent: 'term', term: term ? term.id : null};
  }
  const isQ = QUESTION.test(fixed), request = REQUEST_Q.test(fixed);
  const live = LIVE.find(l => l.re.test(fixed));
  if (live && (isQ || /\b(tell me|know|check)\b/.test(fixed) || /^what if\b/.test(fixed)) && !request && !/\b(from|to)\b.+\b(to|from)\b/.test(fixed)) return {...res, intent: 'live', topic: live.topic, also: alsoIn(fixed, 'live')};
  if (/\bwhere am i\b|\bmy (current )?location\??$/.test(fixed) && !/\bto\b/.test(fixed)) return {...res, intent: 'where'};
  const OVERVIEW = /\b(back to|return to|go to|show( me)?|open|see|view)\b[^.?!]*\b(map|overview|route options|routes|planner|route cards|options)\b/;
  if (OVERVIEW.test(fixed) && !/\bfrom\b|\bdiffer|\bcompare\b|\bwhy\b/.test(fixed) && /\b(the|my)?\s*(map|overview|route options|routes|planner|route cards|options)[.!?]*$/.test(fixed)) return {...res, intent: 'overview'};
  const need = needsIn(fixed), base = {...res, prefs: need.changes, notes: need.notes, conflicts: need.conflicts};
  if (need.conflicts.length) return {...base, intent: 'clarify', about: 'conflict', feature: need.conflicts[0], prefs: []};
  const pl = places(low);
  if (pl.to || pl.from || pl.fromGPS) return {...base, intent: 'plan', ...pl, also: alsoIn(fixed, 'plan')};
  // Journey Preview and arrival questions, answered from the same preview and arrival details the planner shows.
  if (/\b(have|did) (i|we) (arrived?|reached|got(ten)? there|made it)\b|\b(am i|are we) (there|here|at (the|my) destination)\b|\bhave i got to\b|\bis this (the|my) destination\b/.test(fixed)) return {...res, intent: 'arrived'};
  if (/\bbefore (i|we) (leave|go|set off|start)\b|\bbefore (leaving|going|setting off|starting)\b|\bwhat should i know\b|\b(journey|route|trip) (preview|summary|overview)\b|\bpreview\b|\bsummari[sz]e (the |my |this )?(journey|route|trip)\b/.test(fixed)) return {...res, intent: 'preview'};
  if (/\bwhere (does|do|will) (the |this |my )?(route|walk|path|journey|directions?)( \w+)? (end|finish|stop|take me)\b|\b(route|walk|path|journey)('s| s)? end( point)?\b|\bend of the (mapped )?route\b|\bwhere (will|do) i (end up|arrive|finish)\b/.test(fixed)) return {...res, intent: 'routeend'};
  if (/\b(which|what) (station )?exit\b|\bexit (am i|are we|is it|do i)\b/.test(fixed)) return {...res, intent: 'exitwhich'};
  if (/\bhow (far|long|many (metres|meters|minutes|km|kilometres))\b|\b(total|walking) (distance|time)\b|\bdistance\b[^.?!]*\b(journey|route|walk|trip|left|remaining)\b|\bhow much (further|farther|longer)\b/.test(fixed) && !/\b(lift|elevator|wait|queue)\b/.test(fixed)) return {...res, intent: 'distance'};
  const kinds = kindsIn(fixed);
  // "I can't use this staircase", "avoid that lift", "is there a way without the lift?", "is there another route?"
  if (ctx.hasRoute && ((/\b(can'?t|cannot|unable to|won'?t be able to|don'?t want to|do not want to)\s+(use|climb|take|do|manage|go up|go down|get up|get down)\b|\bavoid (this|that|these|those|the)\b|\bwithout (using |taking )?(this|that|these|those|the|a|any)\b|\b(blocked|out of (service|order)|broken|closed)\b/.test(fixed) ||
      request && /\bwithout\b/.test(fixed)) && kinds.length ||
      /\b(another|other|different|alternative|alternate)\s+(route|way|option|path)\b|\bis there another\b|\bsomething else\b/.test(fixed) && !need.changes.length)) return {...base, intent: 'avoid', kinds};
  // A question about what the route has ("is it step-free?", "are there accessible entrances?"): answered from the data.
  if (isQ && !request) { const f = FACTS.find(x => x.re.test(fixed)); if (f && !/\bwhy\b|\bdiffer|\bcompare\b|\bwhich\b/.test(fixed)) return {...res, intent: 'fact', topic: f.topic}; }
  // A comparison question never changes route settings; only a need stated alongside it ("I use a wheelchair, which is better?") does.
  if (/\bwhy\b|\bdiffer|\bcompare\b|\bcomparison\b|\bwhich (route|one|option|is better|should)\b|\btrade.?offs?\b|\bpros and cons\b|\bbetter\b/.test(fixed)) return {...base, intent: 'compare', prefs: need.changes.filter(c => c.need)};
  if (/\b(not|un|n'?t)\s?verified\b|\bunverified\b|\bverified\b(?=[^.!]*\?|$)|\bunknown\b|\bmissing\b|\bnot (known|recorded|checked)\b|\bwhat (info|information|data)\b|\bwhat don'?t you know\b|\bhow (sure|reliable|accurate|certain)\b|\bcan i trust\b|\bconfiden/.test(fixed)) return {...res, intent: 'unverified'};
  const directionsWord = /\bdirections?\b|\binstructions?\b|\bturn[- ]by[- ]turn\b|\bfollow\b/.test(fixed);
  if (/\bsimpl|\bplain (english|language|words)\b|\bmore clearly\b|\bshorter (words|instructions|sentences)\b|\bclearer\b/.test(fixed) && !need.changes.length || /\beasier\b/.test(fixed) && directionsWord) return {...res, intent: 'simpler'};
  // "An easier route" could mean easier directions or an easier route to walk: ask, unless a need says which.
  if (/\beasier\b|\beasiest\b/.test(fixed) && !need.changes.length) return {...res, intent: 'clarify', about: 'easier', notes: need.notes};
  if ((directionsWord || /\bsteps\b(?![^.?!]*\bavoid)|\bread (me )?(the )?(route|directions)\b/.test(fixed)) && !need.changes.length) return {...res, intent: 'directions'};
  if (OVERVIEW.test(fixed)) return {...res, intent: 'overview'};
  if (/\b(swap|reverse|switch|flip)\b|\bway back\b|\breturn journey\b|\bgo back home\b/.test(fixed)) return {...res, intent: 'swap'};
  if (/\bexits?\b/.test(fixed)) return {...res, intent: 'exits'};
  if (/\b(start|begin)\b[^.?!]*\b(guidance|navigation|navigating)\b|\bnavigate\b|\bguide me\b/.test(fixed)) return {...res, intent: 'guidance'};
  if (need.changes.length) return {...base, intent: 'prefs', also: alsoIn(fixed, 'prefs')};
  if (need.notes.length) return {...base, intent: 'needs'};
  // Answering "Where are you going?" with just a place name.
  if (ctx.awaiting && !isQ && low.split(' ').length <= 7) {
    const place = cleanPlace(low);
    if (GPS.test(place) && ctx.awaiting === 'start') return {...res, intent: 'plan', fromGPS: true};
    if (place && !GPS.test(place)) return {...res, intent: 'plan', [ctx.awaiting === 'start' ? 'from' : 'to']: place};
  }
  // Places Pathway can't know ("take me home") and words with two meanings ("a cane"): ask rather than guess.
  if (/\b(take me|go|get|going|head|heading|walk|route)\s+(back\s+)?(home|to work|to the office|to school)\b/.test(fixed)) return {...res, intent: 'clarify', about: 'saved'};
  if (/\b(canes?|sticks?)\b/.test(fixed) && !/\b(white|walking)\s+(cane|stick)/.test(fixed)) return {...res, intent: 'clarify', about: 'cane'};
  if ((m = low.match(/^where(?:'s| is| are)\s+(?!the (nearest|closest))(.{2,40}?)\??$/)) && !/\b(lifts?|elevators?|toilets?|exits?|entrances?)\b/.test(low)) return {...res, intent: 'clarify', about: 'place', place: cleanPlace(m[2])};
  const out = OUTSIDE.find(o => o.re.test(fixed));
  if (out) return {...res, intent: 'outside', what: out.what};
  // A feature on its own ("stairs", "the lift"): ask what the person wants to do about it.
  const mentioned = Object.keys(need.stance).find(f => ({stairs: 1, lifts: 1, crossings: 1})[f]);
  if (mentioned && low.split(' ').length <= 4) return {...res, intent: 'clarify', about: 'feature', feature: mentioned};
  // A few words that could be a place ("paragon", "ion orchard"): ask instead of guessing.
  if (!isQ && /^[a-z0-9][a-z0-9 '&@.-]{1,40}$/.test(low) && low.split(' ').length <= 4 && !/\b(i|you|me|my|we|it|this|that|please|want|need|can|help)\b/.test(low)) return {...res, intent: 'clarify', about: 'place', place: cleanPlace(low)};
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
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const metricsOf = (snap, i) => (ready(snap, i) || {}).metrics || {stairs: snap.routes[i].counts.stairs || 0, crossings: snap.routes[i].counts.crossing || 0, lifts: snap.routes[i].counts.elevator || 0};

/** Compact route cards for a reply: the same facts as the planner's cards, and a button to select each. */
function cards(snap) {
  const multi = snap.routes.length > 1;
  return snap.routes.map((r, i) => {
    const sm = ready(snap, i);
    const facts = sm ? sm.headline.map(Access.chip).filter(Boolean) : [plural(r.counts.stairs || 0, 'stair section', 'stair sections') + ' in the directions', 'details loading'];
    return {index: i, label: r.label, time: fmtTime(r.duration_s), dist: fmtDist(r.distance_m), facts,
      tags: [multi && i === snap.recommended ? snap.tagLabel : ''].filter(Boolean), selected: multi && i === snap.selected};
  });
}
const cardText = c => c.label + (c.tags.length ? ' (' + c.tags.join(', ') + ')' : '') + (c.selected ? ', selected' : '') + ': ' + c.time + ', ' + c.dist + '. ' + c.facts.join(', ') + '.';
function routesReply(snap, {lead} = {}) {
  if (!snap.routes || !snap.routes.length) return {paras: ['No routes are loaded yet.'], actions: [{do: 'compare', label: 'Find routes'}]};
  if (snap.routes[0].illustrative) return {kind: 'failure', paras: ['I couldn’t get walking routes: the routing service didn’t respond. The map shows only a straight line between the two places, which isn’t a path you can follow.'],
    actions: [{do: 'compare', label: 'Try again'}, {do: 'overview', label: 'Open the planner'}]};
  const one = snap.routes.length === 1, r0 = snap.routes[0], clash = tradeoff(snap);
  return {
    paras: [lead || ((one ? 'One route' : snap.routes.length + ' route options') + ' from ' + placeName(snap.start) + ' to ' + placeName(snap.end) + (one ? ':' : '. Choose one to select it:'))]
      .concat(one && r0.sameAs ? ['Both route profiles chose the same path.'] : []),
    cards: cards(snap), after: clash ? [clash] : [],
    note: ((snap.prefs || {}).stepfree || (snap.prefs || {}).avoidstairs ? 'The wheelchair-profile route avoids stairs recorded in map data. Pathway can’t verify that any route is step-free.' : 'From OpenStreetMap map data. Not verified as accessible.') + (snap.exclude ? ' Avoiding ' + plural(snap.exclude, 'point', 'points') + ' you chose.' : ''),
    actions: [{do: 'overview', label: 'Show on the map'}].concat(one ? [] : [{do: 'ask', label: 'Which route is better?'}], [{do: 'ask', label: 'What isn’t known?'}]),
  };
}
/** When two chosen settings pull in different directions on these routes, say so instead of hiding it. */
function tradeoff(snap) {
  const p = snap.prefs || {};
  if (!hasRoutes(snap) || snap.routes.length < 2 || !(p.stepfree || p.avoidstairs) || !p.shorter) return '';
  const rec = snap.recommended, other = rec === 0 ? 1 : 0, a = snap.routes[rec], b = snap.routes[other];
  if (a.distance_m - b.distance_m < 50) return '';
  return 'You asked for fewer stairs and less walking. Here they pull in different directions: the ' + a.label.toLowerCase() + ' has fewer recorded stairs but is ' + fmtDist(a.distance_m - b.distance_m) + ' longer.';
}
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
/** Trade-offs, not a verdict: which option is ahead on each thing the data records, and what neither route's data knows. */
function compareReply(snap) {
  if (!hasRoutes(snap)) return {paras: ['There are no routes to compare yet. Tell me where you’re going, for example “Orchard MRT to Paragon”.'], actions: []};
  const rs = snap.routes;
  if (rs.length === 1) return {paras: [rs[0].sameAs ? 'There’s only one option because the wheelchair and standard profiles chose the same path. The wheelchair profile just assumes a slower pace (' + fmtTime(rs[0].duration_s) + ' instead of about ' + fmtTime(rs[0].sameAs.duration_s) + ').'
    : 'There’s only one route option for this journey.'], actions: [{do: 'ask', label: 'What isn’t known?'}]};
  const [a, b] = rs, ma = metricsOf(snap, 0), mb = metricsOf(snap, 1), list = [];
  const name = r => r.label.replace(/ route$/, '').toLowerCase();
  const ahead = (k, fewer, va, vb, fmt = v => v === 0 ? 'none' : String(v)) => { if (va === vb) return; const w = va < vb ? a : b; list.push(fewer + ': ' + name(w) + ' (' + fmt(Math.min(va, vb)) + ' vs ' + fmt(Math.max(va, vb)) + ').'); };
  ahead('dist', 'Shorter', Math.round(a.distance_m), Math.round(b.distance_m), fmtDist);
  if (Math.round(a.duration_s / 60) !== Math.round(b.duration_s / 60)) ahead('time', 'Quicker', a.duration_s, b.duration_s, fmtTime);
  ahead('stairs', 'Fewer recorded stair sections', ma.stairs || 0, mb.stairs || 0);
  ahead('crossings', 'Fewer road crossings', ma.crossings || 0, mb.crossings || 0);
  const la = ma.lifts || 0, lb = mb.lifts || 0;
  list.push(la || lb ? 'Lifts in map data: ' + name(a) + ' ' + la + ', ' + name(b) + ' ' + lb + '. Whether they’re working is unknown.' : 'Neither route’s map data includes a lift.');
  if (Math.abs((ma.underpass || 0) - (mb.underpass || 0)) >= 30) ahead('under', 'Less underground or indoor', ma.underpass || 0, mb.underpass || 0, fmtDist);
  if (list.length === 1 && !(a.distance_m !== b.distance_m)) list.unshift('Map data shows no difference in distance, recorded stairs or crossings.');
  const why = reasons(snap), rec = rs[snap.recommended], p = snap.prefs || {};
  const paras = ['Which is better depends on what matters to you. From map data:'];
  const after = [rec.label + ' is marked “' + snap.tagLabel + '” because ' + (why.length ? why.join(' and ') : 'no route settings are on') + '.' + ((p.stepfree || p.avoidstairs) && why.length > 1 ? ' When these disagree, Pathway puts fewer stairs first.' : '')];
  if (rs.some(r => r.profile === 'wheelchair')) after.push('The wheelchair-profile time assumes a slower pace.');
  if (!ready(snap, 0) || !ready(snap, 1)) after.push('Accessibility details are still loading, so this uses what the directions mention.');
  const clash = tradeoff(snap); if (clash) after.unshift(clash);
  return {paras, list, after, note: 'Unknown for both: lift status, kerbs, slopes and covered walkways.', actions: [{do: 'overview', label: 'Show on the map'}, {do: 'select', arg: snap.selected === 0 ? 1 : 0, label: 'Select ' + rs[snap.selected === 0 ? 1 : 0].label.toLowerCase(), primary: false}]};
}
const ALWAYS_UNKNOWN = ['Live lift status', 'Kerb heights and ramps', 'Slopes', 'Covered walkways', 'Crossing signals and tactile paving', 'Seating and rest points'];
function unverifiedReply(snap) {
  if (!hasRoutes(snap)) return {paras: ['For any route, Pathway has no data on:'], list: ALWAYS_UNKNOWN, note: 'Stairs, lifts and crossings come from community map data that nobody has checked on site.', actions: [{do: 'ask', label: 'What does map data mean?'}]};
  const i = snap.selected, sm = ready(snap, i), r = snap.routes[i];
  if (!sm) return {paras: ['Accessibility details for this route are still loading. Ask me again in a moment.'], actions: [{do: 'ask', label: 'What isn’t known?'}]};
  const unknown = sm.items.filter(it => it.confidence === 'unknown').map(it => it.label + ': ' + lc(it.text.replace(/\.$/, '')) + '.');
  const official = sm.items.filter(it => it.confidence === 'verified').map(it => it.text.replace(/\.$/, '') + '.');
  return {paras: ['For the ' + r.label.toLowerCase() + ', Pathway has no data on:'], list: unknown,
    note: 'Everything else, including stairs, lifts and crossings, comes from community map data and hasn’t been checked on site.' + (official.length ? ' Official: ' + official.join(' ') : ''),
    actions: [{do: 'ask', label: 'What does map data mean?'}]};
}
function count(snap, kind, i = snap.selected) { const r = hasRoutes(snap) && snap.routes[i]; return r ? r.steps.filter(s => s.kind === kind).length : null; }
function liveReply(topic, snap) {
  const route = hasRoutes(snap), sm = route && ready(snap, snap.selected);
  const crossings = count(snap, 'crossing');
  switch (topic) {
    case 'lift': case 'escalator': {
      const kind = topic === 'lift' ? 'elevator' : 'escalator', word = topic === 'lift' ? 'lift' : 'escalator', n = count(snap, kind);
      return {kind: 'nodata', paras: ['Pathway has no live ' + word + ' information, so I can’t tell whether a ' + word + ' is working.' +
        (n === null ? '' : n ? ' The directions for this route include ' + plural(n, word, word + 's') + '.' : ' The directions for this route don’t include any ' + word + 's.'),
        'Check signs at the station or building, or ask staff.' + (n ? ' If one is out of service, I can look for a route that avoids it.' : '')],
        actions: n ? [{do: 'avoidmenu', arg: kind, label: 'Avoid a ' + word + ' on this route'}] : []};
    }
    case 'safe': return {kind: 'nodata', paras: ['I can’t tell whether a route or crossing is safe. Pathway doesn’t know about traffic, signals, kerbs, lighting or obstacles, and its map data isn’t verified.' + (crossings ? ' The directions for this route include ' + plural(crossings, 'road crossing', 'road crossings') + '.' : ''),
      'Please use your usual judgement and aids.'], actions: []};
    case 'signals': return {kind: 'nodata', paras: ['Pathway doesn’t know whether crossings have traffic lights, audible signals or tactile paving.' + (crossings ? ' This route has ' + plural(crossings, 'road crossing', 'road crossings') + ' in its directions.' : '')], actions: []};
    case 'kerbs': return {kind: 'nodata', paras: ['Kerb heights, ramps and slopes aren’t in Pathway’s data, so I can’t say how steep or level a route is.'], actions: []};
    case 'shelter': {
      const u = sm && sm.metrics.underpass;
      return {kind: 'nodata', paras: ['Covered walkways aren’t in Pathway’s data, and it has no weather information.' + (u >= 10 ? ' Map data records about ' + fmtDist(u) + ' underground or indoors on this route, which is likely sheltered.' : ''),
        'You can turn on “More underground or indoor”. It’s experimental and only uses what the map records as tunnels or indoor ways.'], actions: snap.prefs && snap.prefs.shelter ? [] : [{do: 'pref', arg: 'shelter', label: 'Prefer underground or indoor'}]};
    }
    case 'crowds': return {kind: 'nodata', paras: ['Pathway has no live information about crowds or queues.'], actions: []};
    case 'hours': return {kind: 'nodata', paras: ['Pathway has no information about opening hours.'], actions: []};
    case 'toilets': return {kind: 'nodata', paras: ['Pathway has no data on toilets, seating or rest points yet.'], actions: []};
  }
  return {kind: 'nodata', paras: ['Pathway has no live information about that.'], actions: []};
}
/** Questions about what a route has, answered only from its data, with what that data can't tell. */
function factReply(topic, snap) {
  const route = hasRoutes(snap), sel = route && snap.routes[snap.selected], m = route && metricsOf(snap, snap.selected);
  const noRoute = {kind: 'nodata', actions: [{do: 'ask', label: 'Orchard MRT to Paragon', primary: false}]};
  switch (topic) {
    case 'entrance': {
      const station = snap.end && snap.end.station || snap.start && snap.start.station, ar = route && snap.arrival;
      return {kind: 'nodata', paras: ['Pathway has no data on accessible entrances, so I can’t tell you which entrance has a ramp, lift or step-free door, or whether this one does.' +
        (route ? ar ? ' ' + ar.sentence + (ar.point.kind === 'place' ? ' That point isn’t a particular entrance.' : '') : ' Your route ends at the destination’s map point, not at a particular entrance.' : ''),
        station ? 'For MRT stations, Pathway has the official exit locations. They show where each exit is, not whether it has a lift.' : 'Check with the building, or look for signs on arrival.'],
        actions: (route && ar ? [{do: 'arrival', label: 'Arrival details'}] : []).concat(station ? [{do: 'exits', label: 'Show station exits', primary: false}] : [])};
    }
    case 'access': {
      if (!route) return {...noRoute, paras: ['I can’t confirm that any route is step-free or accessible. Pathway can show what map data records about stairs, lifts and crossings once you plan a route.']};
      const other = snap.routes.length > 1 ? snap.routes[snap.selected === 0 ? 1 : 0] : null, mo = other && metricsOf(snap, snap.selected === 0 ? 1 : 0);
      return {kind: 'nodata', paras: ['I can’t confirm that the ' + sel.label.toLowerCase() + ' is step-free or accessible. Nobody has checked it on site.',
        'Map data records ' + (m.stairs ? plural(m.stairs, 'stair section', 'stair sections') : 'no stairs') + ' on it' + (other ? ', and ' + (mo.stairs ? plural(mo.stairs, 'stair section', 'stair sections') : 'no stairs') + ' on the ' + other.label.toLowerCase() : '') + '. Unmapped stairs, kerbs and slopes can still be there.'],
        actions: [{do: 'ask', label: 'What isn’t known?'}]};
    }
    case 'stairs': case 'lifts': case 'crossings': {
      if (!route) return {...noRoute, paras: ['Plan a route first, then I can tell you what map data records about ' + topic + ' on it.']};
      const key = topic, word = {stairs: ['stair section', 'stair sections'], lifts: ['lift', 'lifts'], crossings: ['road crossing', 'road crossings']}[key];
      const lines = snap.routes.map((r, i) => r.label + ': ' + (metricsOf(snap, i)[key] ? plural(metricsOf(snap, i)[key], word[0], word[1]) : 'none') + ' in map data.');
      const caveat = {stairs: 'Stairs that nobody has mapped won’t show up.', lifts: 'Whether a lift is working isn’t known.', crossings: 'Signals, kerbs and tactile paving aren’t known.'}[key];
      return {kind: 'nodata', paras: ['What map data records:'], list: lines, note: caveat,
        actions: (key === 'stairs' && m.stairs) || (key === 'lifts' && m.lifts) || (key === 'crossings' && m.crossings) ? [{do: 'avoidmenu', arg: {stairs: 'stairs', lifts: 'elevator', crossings: 'crossing'}[key], label: 'Avoid one of them'}] : []};
    }
    case 'liftwhere': {
      if (!route) return {...noRoute, paras: ['Pathway can’t search for the nearest lift. It only knows lifts that map data records along a planned route.']};
      const lifts = sel.steps.map((st, i) => ({st, i})).filter(({st}) => st.kind === 'elevator');
      return {kind: 'nodata', paras: [lifts.length ? 'Map data records ' + plural(lifts.length, 'lift', 'lifts') + ' on the ' + sel.label.toLowerCase() + ':' : 'The ' + sel.label.toLowerCase() + ' doesn’t use any lift recorded in map data.',
        'Pathway can’t search for the nearest lift, and it doesn’t know whether lifts are working.'].slice(0, lifts.length ? 1 : 2),
        list: lifts.map(({st, i}) => 'Step ' + (i + 1) + ': ' + (st.short || st.instruction).replace(/\.\s*$/, '') + '.'), note: lifts.length ? 'Pathway can’t search for the nearest lift, and it doesn’t know whether lifts are working.' : '', actions: []};
    }
  }
  return liveReply(topic, snap);
}
function avoidReply(snap, kinds = []) {
  if (!hasRoutes(snap)) return {paras: ['Plan a route first. Then I can look for one that avoids a staircase, lift, escalator or crossing on it.'], actions: []};
  const r = snap.routes[snap.selected], want = kinds.length ? kinds : Object.keys(KIND);
  const points = r.steps.map((s, i) => ({s, i})).filter(({s}) => want.includes(s.kind) && s.shape_index != null);
  const other = snap.routes.length > 1 ? (snap.selected === 0 ? 1 : 0) : -1;
  const otherAction = other >= 0 ? [{do: 'select', arg: other, label: 'Select ' + snap.routes[other].label.toLowerCase(), primary: false}] : [];
  if (!points.length) {
    const what = kinds.length ? kinds.map(k => KIND[k].toLowerCase() + (k === 'stairs' ? '' : 's')).join(' or ') : 'stairs, lifts, escalators or crossings';
    return {paras: ['The directions for the selected route don’t list any ' + what + ', so there’s nothing to avoid on it.' + (other >= 0 ? ' The other option is the ' + snap.routes[other].label.toLowerCase() + '.' : '')], actions: otherAction};
  }
  return {paras: [points.length === 1 ? 'Is this the one you can’t use? I’ll look for routes that avoid it.' : 'Which one can’t you use? I’ll look for routes that avoid it.',
    'Pathway can’t confirm a new route is accessible.'],
    actions: points.slice(0, 6).map(({s, i}) => ({do: 'avoid', arg: i, label: KIND[s.kind] + ' at step ' + (i + 1) + ': ' + (s.short || s.instruction), primary: false})).concat(otherAction, [{do: 'cancel', label: 'Keep this route', primary: false}])};
}
function directionsReply(snap, simple) {
  if (!hasRoutes(snap)) return {paras: ['There are no directions yet. Tell me where you’re going first.'], actions: []};
  const r = snap.routes[snap.selected], steps = r.steps, max = 8;
  const text = s => String(simple ? (s.short || s.instruction) : s.instruction).replace(/\.\s*$/, '') + (KIND[s.kind] ? ' (' + KIND[s.kind].toLowerCase() + ')' : '') + (s.distance_m ? ', ' + fmtDist(s.distance_m) : '') + '.';
  return {paras: [(simple ? 'Simpler directions for the ' : 'Directions for the ') + r.label.toLowerCase() + ', ' + fmtTime(r.duration_s) + ' and ' + fmtDist(r.distance_m) + ':'],
    list: steps.slice(0, max).map((s, i) => (i + 1) + '. ' + text(s)), ordered: true,
    note: (steps.length > max ? plural(steps.length - max, 'more step', 'more steps') + ' in the full list. ' : '') + 'GPS is approximate. Pathway can’t see crossings, obstacles or entrances.',
    actions: [{do: 'steps', label: 'Show all steps'}, {do: 'read', label: 'Read directions aloud', primary: false}]};
}
function termReply(id) {
  const t = TERMS.find(x => x.id === id);
  if (!t) return {kind: 'clarify', paras: ['I can explain these labels: ' + TERMS.slice(0, 8).map(x => '“' + x.title + '”').join(', ') + '. Which one?'], actions: [{do: 'ask', label: 'What does no stairs recorded mean?'}]};
  return {paras: ['“' + t.title + '”: ' + t.text], actions: []};
}

/** What changed after someone described a need, and what each setting really does. res: from the app's apply(). */
function prefsReply(res, snap, {brief = false} = {}) {
  const reply = prefsReplyBody(res, snap, {brief});
  if (!res.on.length && !res.off.length) return reply;
  // Saved preferences vs this journey: say which, and offer to keep a journey-only change.
  const scope = res.permanent ? 'Saved for future journeys on this device.' : 'For this journey only: your saved preferences haven’t changed.';
  reply.note = scope + (reply.note ? ' ' + reply.note : '');
  if (!res.permanent) reply.actions = [{do: 'keepprefs', label: 'Save for future journeys', primary: false}].concat(reply.actions || []);
  return reply;
}
function prefsReplyBody(res, snap, {brief = false} = {}) {
  const labels = (snap && snap.prefLabels) || {}, name = k => labels[k] || k;
  const needs = (res.needs || []).filter(n => n.on).map(n => NEEDS[n.need] ? NEEDS[n.need].label : n.need);
  const notNeeds = (res.needs || []).filter(n => !n.on).map(n => NEEDS[n.need] ? NEEDS[n.need].label : n.need);
  const paras = [], list = [];
  if (needs.length) paras.push('Noted: ' + needs.join(', ') + '.');
  if (notNeeds.length) paras.push('Noted: not a ' + notNeeds.join(', ') + '.');
  const quoted = ks => ks.map(k => '“' + name(k) + '”').join(ks.length === 2 ? ' and ' : ', ');
  if (brief && res.on.length) {
    const routed = res.on.filter(k => EFFECTS[k] && EFFECTS[k].effect === 'route'), chosen = res.on.filter(k => !routed.includes(k));
    // Kept to one line so the route cards that follow are visible on a phone; what the settings do goes in the note at the end.
    paras.push((needs.length ? paras.pop() + ' ' : '') + 'Turned on ' + quoted(res.on) + '.' + (res.off.length ? ' Turned off ' + quoted(res.off) + '.' : ''));
    const note = (chosen.length ? (chosen.length === 1 ? quoted(chosen) + ' chooses which of Pathway’s two routes to suggest; it doesn’t' : 'These settings choose which of Pathway’s two routes to suggest; they don’t') + ' find new routes or make a route verified.' : '') +
      (routed.length ? (chosen.length ? ' ' : '') + '“' + name('lifts') + '” recalculates the routes so lifts aren’t counted as a detour.' : '');
    return {paras, note, actions: [{do: 'undo', arg: res.before, label: 'Undo settings', primary: false}]};
  }
  if (res.on.length) {
    paras.push((res.on.length === 1 ? 'Turned on “' + name(res.on[0]) + '”.' : 'Turned on:'));
    if (res.on.length === 1) paras[paras.length - 1] += ' Pathway ' + EFFECTS[res.on[0]].text + '.';
    else res.on.forEach(k => list.push(name(k) + ': Pathway ' + (EFFECTS[k] ? EFFECTS[k].text : 'uses this when suggesting a route') + '.'));
  }
  if (res.off.length) paras.push('Turned off: ' + res.off.map(k => '“' + name(k) + '”').join(', ') + '.' + (res.on.length ? '' : ' Pathway won’t use ' + (res.off.length === 1 ? 'it' : 'them') + ' when suggesting a route.'));
  if (!res.on.length && !res.off.length) paras.push(needs.length || notNeeds.length ? 'The related route settings were already set that way.' : 'Those settings were already set that way.');
  if (res.off.includes('lifts')) paras.push('Pathway can’t avoid every lift. With a route planned, I can avoid a particular lift on it.');
  const chooses = res.on.some(k => EFFECTS[k] && EFFECTS[k].effect === 'choose');
  return {paras, list, note: res.on.length ? (chooses ? 'Pathway works out two routes, standard and wheelchair profile, and these settings choose between them. ' : '') + 'Route settings don’t make a route verified.' : '',
    actions: res.on.length || res.off.length ? [{do: 'undo', arg: res.before, label: 'Undo', primary: false}] : []};
}
function needsReply(notes) {
  const paras = [], actions = [];
  if (notes.includes('vision')) { paras.push('Noted. Pathway has an Audio mode for planning and following a route without the map, with large controls and spoken updates. Turning it on is up to you.'); actions.push({do: 'audiomode', label: 'Turn on Audio mode', primary: false}); }
  if (notes.includes('hearing')) paras.push('Noted. Everything in Pathway, including guidance, is shown as text, and spoken updates are off unless you turn them on.');
  paras.push('Tell me where you’re going whenever you’re ready.');
  return {paras, actions};
}
function clarifyReply(q, snap) {
  const route = hasRoutes(snap);
  switch (q.about) {
    case 'easier': return {kind: 'clarify', paras: ['Do you mean easier directions, or a route that’s easier to walk?'],
      actions: [{do: 'ask', label: 'Explain the directions more simply', primary: false}, {do: 'ask', label: 'Avoid stairs', primary: false}, {do: 'ask', label: 'Less walking', primary: false}]};
    case 'feature': {
      const f = q.feature, word = {stairs: 'stairs', lifts: 'lifts', crossings: 'road crossings'}[f];
      return {kind: 'clarify', paras: ['What would you like to know or change about ' + word + '?'],
        actions: [{do: 'ask', label: {stairs: 'Avoid stairs', lifts: 'Prefer lifts', crossings: 'Fewer road crossings'}[f], primary: false}].concat(route ? [{do: 'ask', label: 'Does this route have ' + word + '?', primary: false}] : [],
          route && f !== 'crossings' ? [{do: 'avoidmenu', arg: f === 'stairs' ? 'stairs' : 'elevator', label: 'Avoid one on this route', primary: false}] : [])};
    }
    case 'conflict': {
      const word = {stairs: 'stairs', lifts: 'lifts', crossings: 'road crossings', shelter: 'underground or indoor walking'}[q.feature];
      const on = {stairs: 'Avoid stairs', lifts: 'Prefer lifts', crossings: 'Fewer road crossings', shelter: 'Prefer underground or indoor'}[q.feature];
      const off = {stairs: 'Stairs are fine for me', lifts: 'I don’t need lifts', crossings: 'Crossings are fine', shelter: 'I don’t need shelter'}[q.feature];
      return {kind: 'clarify', paras: ['I’m not sure whether you want to avoid ' + word + ' or not, so I haven’t changed anything.'], actions: [{do: 'ask', label: on, primary: false}, {do: 'ask', label: off, primary: false}]};
    }
    case 'saved': return {kind: 'clarify', paras: ['Pathway doesn’t keep a home or work address. Type the address, building name or six-digit postal code, for example “Orchard MRT to 238859”.'], actions: [{do: 'overview', label: 'Use the planner search', primary: false}]};
    case 'cane': return {kind: 'clarify', paras: ['Do you use a white cane, or a walking stick for support? They need different things from Pathway.'],
      actions: [{do: 'ask', label: 'I’m blind or have low vision', primary: false}, {do: 'ask', label: 'I use a walking stick', primary: false}]};
    case 'place': return {kind: 'clarify', paras: ['Is “' + q.place + '” a place? I can plan a route to it or from it.'],
      actions: [{do: 'ask', label: 'Go to ' + q.place, primary: false}, {do: 'ask', label: 'Start from ' + q.place, primary: false}, {do: 'ask', label: 'What can you do?', primary: false}]};
  }
  return unknownReply(snap, 0);
}
function examples(snap) {
  return hasRoutes(snap) ? ['Which route is better?', 'I can’t use these stairs', 'What isn’t known?'] : ['Orchard MRT to Paragon', 'I can’t walk far', 'What can you do?'];
}
/** Not understood. Says what Pathway can do and offers next steps; gets shorter, not louder, when it happens again. */
function unknownReply(snap, misses = 0) {
  const ex = examples(snap).map(label => ({do: 'ask', label, primary: false}));
  if (misses >= 1) return {kind: 'unsupported', paras: ['I still can’t match that to anything I can do. The planner might be quicker: it has the search fields, route cards and all the settings.' + (hasRoutes(snap) ? ' Your route is still there.' : '')],
    actions: [{do: 'overview', label: 'Use the planner'}].concat(ex.slice(0, 2))};
  return {kind: 'unsupported', paras: ['I didn’t understand that. I follow fixed rules, so I only recognise requests about walking routes: planning a journey, describing a need such as avoiding stairs, comparing routes, and what Pathway does and doesn’t know.'],
    actions: ex.concat([{do: 'overview', label: 'Use the planner instead', primary: false}])};
}
/* ---------------------------------------------------------- Journey Preview and arrival (Phase 7)
 * Built from snap.preview and snap.arrival, which the planner makes with arrival.js from the selected route. Nothing here
 * calculates a route, a distance or an arrival of its own. */
const planFirst = (what) => ({paras: ['Plan a route first. Then I can ' + what + '. For example “Orchard MRT to Paragon”.'], actions: [{do: 'ask', label: 'Orchard MRT to Paragon', primary: false}]});
function previewReply(snap) {
  const p = hasRoutes(snap) && snap.preview;
  if (!p) return planFirst('tell you what to know before you leave');
  return {paras: ['From ' + p.trip.from + ' to ' + p.trip.to + '. ' + p.route.label + ': about ' + p.route.time + ', ' + p.route.dist + '.'],
    list: [p.recorded.text, p.arrival ? p.arrival.text : '', p.reports ? p.reports.text + '.' : '', p.unknown.text].filter(Boolean),
    note: 'From map data and the routing service. Nothing here has been checked on site.',
    actions: [{do: 'preview', label: 'Show the preview'}, {do: 'arrival', label: 'Arrival details', primary: false}]};
}
function distanceReply(snap) {
  if (!hasRoutes(snap)) return planFirst('tell you how far it is');
  const i = snap.selected, r = snap.routes[i], other = snap.routes.length > 1 ? snap.routes[i === 0 ? 1 : 0] : null, g = snap.guidance || {}, ar = snap.arrival;
  const paras = ['The ' + r.label.toLowerCase() + ' is about ' + fmtDist(r.distance_m) + ', about ' + fmtTime(r.duration_s) + ' at the pace the router assumes.' +
    (other && !r.sameAs ? ' The ' + other.label.toLowerCase() + ' is about ' + fmtDist(other.distance_m) + ', ' + fmtTime(other.duration_s) + '.' : '')];
  if (g.active && g.hasFix && g.status !== 'low_accuracy' && g.status !== 'off_route') paras.push(g.status === 'arrived' ? 'By GPS, you appear to be near the end of the mapped route.' : 'From your last GPS position, about ' + fmtDist(g.remaining) + ' is left to the end of the mapped route (GPS ±' + Math.round(g.accuracy) + ' m).');
  return {paras, note: 'Distances are along the mapped route.' + (ar && ar.mention ? ' It ends about ' + ar.gapRounded + ' m from ' + (ar.point.kind === 'place' ? 'the destination’s map point' : ar.point.kind === 'exit' ? 'the exit’s official location' : 'the station centre') + ', in a straight line; that last part isn’t mapped or included.' : ''), actions: []};
}
function routeEndReply(snap) {
  const ar = hasRoutes(snap) && snap.arrival;
  if (!ar) return planFirst('tell you where the route ends');
  return {paras: [ar.sentence, ar.point.text, ar.entrance.text], note: 'The gap is a straight line between two coordinates, not a walking distance. Source: ' + ar.point.source + '.',
    actions: [{do: 'arrival', label: 'Arrival details'}]};
}
function exitWhichReply(snap) {
  const s = snap.start || {}, e = snap.end || {};
  if (!s.station && !e.station) return {paras: [snap.start && snap.end ? 'Neither your start nor your destination is an MRT station, so this route doesn’t use a station exit.' : 'Station exits appear when your start or destination is an MRT station.'], actions: []};
  const line = (p, word) => p.exit ? word + ' ' + p.station + ' ' + p.exit + '.' : p.station ? word + ' ' + p.station + ', but no exit is chosen, so the route ' + (word === 'Leaving from' ? 'starts' : 'ends') + ' near the station centre.' : '';
  return {paras: [[line(s, 'Leaving from'), line(e, 'Arriving at')].filter(Boolean).join(' '), 'Exit locations are official LTA data. Whether an exit has a lift or step-free access isn’t in open data, so check station signs or ask staff.'],
    actions: [{do: 'exits', label: s.exit || e.exit ? 'Choose another exit' : 'Choose an exit'}]};
}
function arrivedReply(snap) {
  const route = hasRoutes(snap), g = snap.guidance || {}, ar = snap.arrival, name = snap.end ? snap.end.name : 'your destination';
  const limit = 'Even at the end of the mapped route, Pathway can’t confirm that you’ve reached ' + (ar && ar.point.kind === 'exit' ? 'the exit' : 'an entrance') + '.';
  if (!route) return {kind: 'nodata', paras: ['There’s no route yet, so I can’t check. Plan a route and start guidance, and Pathway can follow your approximate GPS position.'], actions: []};
  if (!g.active) return {kind: 'nodata', paras: ['Guidance isn’t running, so Pathway isn’t following your position and I can’t say whether you’ve arrived.', limit], actions: [{do: 'guidance', label: 'Open journey guidance'}]};
  if (g.stale) return {kind: 'nodata', paras: ['Pathway hasn’t had a GPS update' + (g.age ? ' for about ' + g.age + ' seconds' : ' for a while') + ', so your last position may be out of date and I can’t say whether you’ve arrived.', limit], actions: []};
  if (!g.hasFix) return {kind: 'nodata', paras: ['Pathway doesn’t have a GPS position yet, so I can’t say whether you’ve arrived.', limit], actions: []};
  const acc = Math.round(g.accuracy), notProof = ' That isn’t proof: GPS can be wrong by more than it reports, especially near tall buildings.';
  const paras = {
    arrived: ['Your last GPS position (±' + acc + ' m) suggests you’re near the end of the mapped route to ' + name + '.' + notProof + (ar ? ' ' + ar.entrance.text : ''), ar && ar.mention ? ar.sentence : limit],
    approaching: ['Probably not yet: your last GPS position (±' + acc + ' m) is about ' + fmtDist(g.remaining) + ' from the end of the mapped route.', limit],
    on_route: ['Not yet: your last GPS position (±' + acc + ' m) is about ' + fmtDist(g.remaining) + ' along the route from the end of the mapped route.', limit],
    low_accuracy: ['GPS accuracy is about ' + acc + ' m, too imprecise to tell where you are on the route.', limit],
    off_route: ['You seem to be away from the route, so I can’t say whether you’ve arrived. You can reroute from the planner.', limit],
  }[g.status] || ['I can’t tell from the GPS position.', limit];
  return {kind: g.status === 'arrived' ? 'answer' : 'nodata', paras, actions: ar ? [{do: 'arrival', label: 'Arrival details'}] : []};
}
function outsideReply(what, snap, misses = 0) {
  if (misses >= 1) return {...unknownReply(snap, 1), paras: ['Pathway can’t ' + what + ' either. The planner might be quicker: it has the search fields, route cards and all the settings.' + (hasRoutes(snap) ? ' Your route is still there.' : '')]};
  return {kind: 'unsupported', paras: ['Pathway can’t ' + what + '. It plans and explains walking routes in Singapore.' + (hasRoutes(snap) ? ' Your route is still there.' : '')],
    actions: examples(snap).slice(0, 2).map(label => ({do: 'ask', label, primary: false})).concat([{do: 'overview', label: 'Open the planner', primary: false}])};
}
function helpReply(snap) {
  return {paras: ['I help you plan and understand walking routes, using fixed rules and only Pathway’s own route data. I’m not an AI chatbot. You can:'],
    list: ['Plan a journey: “Orchard MRT to Paragon”', 'Describe a need: “I use a wheelchair”, “I can’t walk far”, “avoid stairs”', 'Compare: “Which route is better?”',
      'Before you go: “What should I know before leaving?”, “Where does this route end?”', 'Check the data: “What isn’t known?”, “Is it step-free?”', 'Change the route: “I can’t use this staircase”', 'Directions: “Explain the directions more simply”'],
    note: 'Everything here also works in the planner.', actions: []};
}
function suggestions(snap) {
  if (hasRoutes(snap)) return ['Journey preview', 'Which route is better?', 'Where does the route end?', 'I can’t use these stairs'];
  return ['Orchard MRT to Paragon', 'I use a wheelchair', 'I can’t walk far', 'What can you do?'];
}

const KIND_WORDS = {stairs: ['set of stairs', 'sets of stairs'], elevator: ['lift', 'lifts'], escalator: ['escalator', 'escalators'], crossing: ['road crossing', 'road crossings']};
const kindWord = (kind, n) => (KIND_WORDS[kind] || ['point', 'points'])[n === 1 ? 0 : 1];
/** Everything a reply says, as one string (for announcements and the claim check in tests). */
const replyText = r => [].concat(r.paras || [], r.list || [], (r.cards || []).map(cardText), r.after || [], r.note || [], r.question || []).join(' ');
const api = {kindWord, parse, pickPlace, routesReply, compareReply, unverifiedReply, liveReply, factReply, previewReply, distanceReply, routeEndReply, exitWhichReply, arrivedReply, avoidReply, directionsReply, termReply, prefsReply, needsReply,
  clarifyReply, unknownReply, outsideReply, helpReply, suggestions, reasons, tradeoff, cards, cardText, replyText, fixTypos, stances, needsIn,
  TERMS, LIVE, FACTS, EFFECTS, NEEDS, fmtTime, fmtDist, PLACE_WORDS};
root.PathwayAsk = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
