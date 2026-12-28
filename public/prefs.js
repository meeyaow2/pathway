/* Pathway journey preferences (Phase 8): one list of what each preference does, how saved data is migrated, and how
 * a suggestion is explained. Pure functions only, so they're unit-tested in Node and shared by the planner and Ask.
 *
 * Preferences are stored only in this browser (localStorage), never in the URL and never sent anywhere. Routing gets
 * one fact from them: whether to recalculate with lifts treated as normal (Valhalla's use_lifts), as before Phase 8.
 *
 * Classes: 'route'   (A) chooses which calculated route is suggested, or how routes are calculated;
 *          'display' (B) changes how information is shown or announced;
 *          'nodata'  (C) Pathway has no reliable data, so it's recorded and repeated as unknown, never acted on.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PathwayPrefs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 4;
  /** What a new visitor gets: wheelchair-profile routing and lifts, as since Phase 2. Shown in the summary, never hidden. */
  const DEFAULTS = {stepfree: true, lifts: true};

  const CATALOGUE = [
    {k: 'avoidstairs', cls: 'route', label: 'Avoid recorded stairs', short: 'Fewer recorded stairs', does: 'Suggests the route with fewer stair sections recorded in map data.'},
    {k: 'stepfree', cls: 'route', label: 'Wheelchair-profile routes', short: 'Wheelchair-profile route', does: 'Suggests the route calculated to avoid steps recorded in map data.'},
    {k: 'lifts', cls: 'route', label: 'Use mapped lifts', short: 'Mapped lifts', does: 'Calculates routes so lifts in map data aren’t treated as a detour. Whether a lift is working isn’t known.'},
    {k: 'shorter', cls: 'route', label: 'Shorter walking', short: 'Shorter walking', does: 'Suggests the shorter route.'},
    {k: 'fewercrossings', cls: 'route', label: 'Fewer road crossings', short: 'Fewer crossings', does: 'Suggests the route with fewer road crossings in map data.'},
    {k: 'simpler', cls: 'route', label: 'Fewer turns', short: 'Fewer turns', does: 'Suggests the route with fewer direction changes.'},
    {k: 'avoidroads', cls: 'route', label: 'Less walking along roads', short: 'Less walking along roads', does: 'Suggests the route with less walking beside roads with no separate footway mapped.'},
    {k: 'shelter', cls: 'route', label: 'More underground or indoor (experimental)', short: 'More underground or indoor', does: 'Suggests the route with more underpass, tunnel or indoor footway in map data. Shelter isn’t verified.'},
    {k: 'simple', cls: 'display', label: 'Simpler directions', short: 'Simpler directions', does: 'Shorter wording and larger text for each step.'},
    {k: 'spoken', cls: 'display', label: 'Spoken updates', short: 'Spoken updates', does: 'Reads guidance aloud automatically.'},
    {k: 'large', cls: 'display', label: 'Larger text', short: 'Larger text', does: 'Makes all text larger.'},
    {k: 'contrast', cls: 'display', label: 'High contrast', short: 'High contrast', does: 'Stronger colours and borders.'},
    {k: 'visual', cls: 'display', label: 'Visual-only alerts', short: 'Visual-only alerts', does: 'Shows alerts as text instead of speaking them.'},
    {k: 'vibrate', cls: 'display', label: 'Vibration', short: 'Vibration', does: 'Vibrates for turns and alerts (Android only).'},
    {k: 'ramps', cls: 'nodata', label: 'Ramps', short: 'Ramps'},
    {k: 'slopes', cls: 'nodata', label: 'Gentle slopes and kerbs', short: 'Gentle slopes and kerbs'},
    {k: 'crossings', cls: 'nodata', label: 'Accessible crossing signals', short: 'Accessible crossing signals'},
    {k: 'weather', cls: 'nodata', label: 'Covered linkways', short: 'Covered linkways'},
    {k: 'rest', cls: 'nodata', label: 'Rest stops and seating', short: 'Rest stops and seating'},
  ];
  const BY_KEY = Object.fromEntries(CATALOGUE.map(p => [p.k, p]));
  const ROUTE_KEYS = CATALOGUE.filter(p => p.cls === 'route').map(p => p.k);

  /** Optional starting points, named by what they do rather than who someone is. Each only turns preferences on;
   *  everything stays editable afterwards, and none restricts which routes are shown. */
  const SHORTCUTS = [
    {id: 'nosteps', label: 'Avoid steps, use lifts', keys: ['stepfree', 'avoidstairs', 'lifts']},
    {id: 'lesswalk', label: 'Less walking, fewer crossings', keys: ['shorter', 'fewercrossings', 'avoidstairs']},
    {id: 'listen', label: 'Spoken, simpler directions', keys: ['spoken', 'simple']},
    {id: 'see', label: 'Easier to see', keys: ['large', 'contrast']},
    {id: 'quiet', label: 'Text and vibration instead of sound', keys: ['visual', 'vibrate']},
  ];

  /**
   * Turn whatever is stored into current data, keeping everything people had chosen. Never resets display settings
   * (larger text, contrast, Audio mode). v3 → v4 only adds fields; v2 is mapped as it was before Phase 8.
   * @param {object|null} v3 parsed 'pathway-v3' value
   * @param {object|null} v2 parsed 'pathway-v2' value
   */
  function migrate(v3, v2) {
    if (v3 && typeof v3 === 'object') {
      const prefs = v3.prefs && typeof v3.prefs === 'object' ? {...v3.prefs} : {...DEFAULTS};
      const access = v3.access || {};
      // Someone who changed anything before Phase 8 has already chosen: don't invite them to set up again.
      const chosen = v3.prefsChosen ?? (Object.values(access).some(Boolean) || differs(prefs, DEFAULTS));
      return {data: {...v3, prefs, access, prefsV: VERSION, prefsChosen: !!chosen, inviteDismissed: !!v3.inviteDismissed}, from: v3.prefsV || 3};
    }
    if (v2 && typeof v2 === 'object') {
      const p = v2.preferences || {}, a = v2.access || {};
      const prefs = {stepfree: p.stepfree ?? true, lifts: p.lifts ?? true, shelter: !!p.shelter, rest: !!p.rest, large: !!(v2.large || a.lowvision), contrast: !!v2.contrast, spoken: !!a.blind, simple: !!a.cognitive};
      return {data: {prefs, access: {blind: !!a.blind, lowvision: !!a.lowvision, mobility: !!a.mobility, hearing: !!a.hearing, cognitive: !!a.cognitive}, saved: v2.saved || [],
        prefsV: VERSION, prefsChosen: true, inviteDismissed: false}, from: 2};
    }
    return {data: {prefs: {...DEFAULTS}, access: {}, saved: [], prefsV: VERSION, prefsChosen: false, inviteDismissed: false}, from: 0};
  }
  function differs(prefs, base) {
    const keys = new Set([...Object.keys(prefs), ...Object.keys(base)].filter(k => BY_KEY[k]));
    return [...keys].some(k => !!prefs[k] !== !!base[k]);
  }

  /** Preferences that are on, in catalogue order, grouped by what they do. */
  function active(prefs) {
    const on = CATALOGUE.filter(p => prefs && prefs[p.k]);
    return {route: on.filter(p => p.cls === 'route'), display: on.filter(p => p.cls === 'display'), nodata: on.filter(p => p.cls === 'nodata')};
  }
  /** One short line for the planner's summary: "Wheelchair-profile route · Mapped lifts · Larger text". */
  function summaryLine(prefs) {
    const a = active(prefs);
    return [...a.route, ...a.display].map(p => p.short).join(' · ');
  }

  /** Differences between journey-only settings and saved ones, for "For this journey: …". */
  function overrideLine(override) {
    return Object.entries(override || {}).filter(([k]) => BY_KEY[k]).map(([k, v]) => (v ? '' : 'Not: ') + BY_KEY[k].short).join(' · ');
  }

  const n = (x, one, many) => x + ' ' + (x === 1 ? one : many);
  const m = x => x >= 1000 ? (Math.round(x / 100) / 10) + ' km' : Math.round(x / 10) * 10 + ' m';
  /** The figure for one route-choosing preference, from the route and its accessibility summary (null if unknown). */
  function measure(k, r, metrics) {
    const mt = metrics || {};
    switch (k) {
      case 'avoidstairs': return mt.stairs ?? (r.counts ? r.counts.stairs : null);
      case 'fewercrossings': return mt.crossings ?? (r.counts ? r.counts.crossing : null);
      case 'shorter': return r.distance_m;
      case 'simpler': return r.steps ? r.steps.length : null;
      case 'avoidroads': return mt.roadside ?? (metrics ? 0 : null);
      case 'shelter': return metrics ? -(mt.underpass || 0) : null; // more is better: compare negated
      default: return null;
    }
  }
  const FIG = {
    avoidstairs: (a, b) => n(a, 'stair section', 'stair sections') + ' recorded, against ' + b,
    fewercrossings: (a, b) => n(a, 'road crossing', 'road crossings') + ', against ' + b,
    shorter: (a, b) => m(a) + ', against ' + m(b),
    simpler: (a, b) => n(a, 'step', 'steps') + ' in the directions, against ' + b,
    avoidroads: (a, b) => 'about ' + m(a) + ' along roads, against ' + m(b),
    shelter: (a, b) => 'about ' + m(-a) + ' underground or indoor, against ' + m(-b),
  };
  const REASON = {avoidstairs: 'fewer recorded stairs', fewercrossings: 'fewer road crossings', shorter: 'shorter walking', simpler: 'fewer turns',
    avoidroads: 'less walking along roads', shelter: 'more underground or indoor walking'};

  /**
   * Why the suggested route was suggested, using only differences that are in the route data.
   * @param {object[]} routes  calculated routes
   * @param {object[]} metrics accessibility-summary metrics per route (may be missing while loading)
   * @param {number} chosen    index of the suggested route
   * @param {object} prefs     preferences in effect
   * @returns {{same: boolean, profile: boolean, reasons: {k, text, figures}[], tradeoffs: {k, text, figures}[], unmet: {k, text}[]}}
   *   same: only one path exists, so there's nothing to choose between. profile: wheelchair-profile routing chose it.
   *   reasons: preferences the suggestion does better on. tradeoffs: preferences it does worse on.
   *   unmet: preferences no route meets (for stairs, every route has recorded stairs).
   */
  function explain(routes, metrics, chosen, prefs) {
    const out = {same: false, profile: false, reasons: [], tradeoffs: [], unmet: []};
    const r = routes && routes[chosen]; if (!r) return out;
    const mets = metrics || [];
    if (routes.length < 2) {
      out.same = true;
      if (prefs.avoidstairs || prefs.stepfree) { const s = measure('avoidstairs', r, mets[chosen]); if (s > 0) out.unmet.push({k: 'avoidstairs', text: 'The only route has ' + n(s, 'stair section', 'stair sections') + ' recorded in map data.'}); }
      return out;
    }
    out.profile = !!prefs.stepfree && r.profile === 'wheelchair';
    const others = routes.map((x, i) => i).filter(i => i !== chosen);
    for (const k of Object.keys(REASON)) {
      if (!prefs[k] && !(k === 'avoidstairs' && prefs.stepfree)) continue;
      const a = measure(k, r, mets[chosen]); if (a == null) continue;
      const bs = others.map(i => measure(k, routes[i], mets[i])).filter(x => x != null); if (!bs.length) continue;
      const best = Math.min(...bs), worst = Math.max(...bs);
      const viaStepfree = k === 'avoidstairs' && !prefs.avoidstairs; // stairs counted because of wheelchair routing
      if (a < best && significant(k, a, best)) out.reasons.push({k, text: REASON[k], figures: FIG[k](a, best), viaStepfree});
      else if (a > worst && significant(k, a, worst) && !viaStepfree) out.tradeoffs.push({k, text: REASON[k], figures: FIG[k](a, worst)});
      if (k === 'avoidstairs' && a > 0 && best > 0 && a <= best) out.unmet.push({k, text: 'Every route has stairs recorded in map data. The suggested one has the fewest: ' + n(a, 'stair section', 'stair sections') + '.'});
    }
    return out;
  }
  function significant(k, a, b) {
    const d = Math.abs(a - b);
    return k === 'shorter' ? d >= 50 : k === 'avoidroads' || k === 'shelter' ? d >= 30 : d >= 1;
  }
  /** "Suggested because you prefer fewer recorded stairs (0 stair sections recorded, against 2)." or '' if nothing in the data supports it. */
  function explainText(ex) {
    if (!ex || ex.same) return '';
    const own = ex.reasons.filter(x => !x.viaStepfree);
    const parts = [];
    if (ex.profile) parts.push('it’s the wheelchair-profile route' + (ex.reasons.some(x => x.viaStepfree) ? ' (' + ex.reasons.find(x => x.viaStepfree).figures + ')' : ''));
    if (own.length) parts.push('you prefer ' + own.map(x => x.text + ' (' + x.figures + ')').join(' and '));
    let s = parts.length ? 'Suggested because ' + parts.join(', and ') + '.' : '';
    if (ex.tradeoffs.length) s += (s ? ' ' : '') + 'It doesn’t have ' + ex.tradeoffs.map(x => x.text + ' (' + x.figures + ')').join(' or ') + '.';
    return s;
  }

  /** Rows for "Compare routes": the same facts for every route, with what isn't known stated, not guessed. */
  function compareRows(routes, metrics, fmt) {
    return routes.map((r, i) => {
      const mt = (metrics || [])[i] || null;
      const stairs = measure('avoidstairs', r, mt), cross = measure('fewercrossings', r, mt);
      const lifts = mt && typeof mt.lifts === 'number' ? mt.lifts : r.counts ? r.counts.elevator : null;
      return {label: r.label, duration: fmt.time(r.duration_s), distance: fmt.dist(r.distance_m),
        stairs: stairs == null ? 'Not known' : stairs ? n(stairs, 'section', 'sections') : 'None recorded',
        lifts: lifts == null ? 'Not known' : lifts ? n(lifts, 'lift', 'lifts') + ' (status unknown)' : 'None mapped',
        crossings: cross == null ? 'Not known' : String(cross),
        unknown: 'Kerbs, ramps, slopes, lift status, shelter'};
    });
  }

  /** Can this browser keep preferences? Some block storage (private modes, strict settings). */
  function storageWorks(ls) {
    try { const k = '__pathway_test__'; ls.setItem(k, '1'); ls.removeItem(k); return true; } catch { return false; }
  }

  return {VERSION, DEFAULTS, CATALOGUE, BY_KEY, ROUTE_KEYS, SHORTCUTS, migrate, differs, active, summaryLine, overrideLine, measure, explain, explainText, compareRows, storageWorks};
});
