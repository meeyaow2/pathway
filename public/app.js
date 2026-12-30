(() => {
'use strict';
const $ = id => document.getElementById(id);
const qs = (s, root = document) => [...root.querySelectorAll(s)];
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SG = {latMin: 1.15, latMax: 1.48, lngMin: 103.59, lngMax: 104.1};
const inSG = p => p && p.lat >= SG.latMin && p.lat <= SG.latMax && p.lng >= SG.lngMin && p.lng <= SG.lngMax;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Colours come from the design tokens in styles.css (so high-contrast mode restyles the map too).
const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ------------------------------------------------------------ preferences */
// status: 'applied' changes routing/ranking, 'display' changes presentation, 'data' needs datasets Pathway doesn't have yet.
// Grouped by what each preference actually does, so the status is stated once per group (not under every chip).
const P8 = window.PathwayPrefs; // preference catalogue, migration and explanations (prefs.js)
// What a need described to Ask Pathway turns on ("I use a wheelchair"). The planner offers functional shortcuts instead.
const PRESETS = {
 wheelchair: ['stepfree', 'avoidstairs', 'lifts', 'avoidroads'], mobility: ['avoidstairs', 'lifts', 'shorter'], blind: ['spoken', 'simple'],
 lowvision: ['large', 'contrast'], hearing: ['visual', 'vibrate'], elderly: ['avoidstairs', 'lifts', 'shorter', 'large', 'fewercrossings'],
 fatigue: ['shorter', 'lifts', 'shelter', 'rest'], cognitive: ['simple', 'simpler'],
};
const SAMPLES = {
 orchard: [{name: 'Orchard MRT Station', address: 'Orchard Road', lat: 1.3046, lng: 103.8318}, {name: 'Somerset MRT Station', address: 'Orchard Road', lat: 1.3004, lng: 103.839}],
 ion: [{name: 'ION Orchard', address: '2 Orchard Turn, Singapore 238801', lat: 1.30395, lng: 103.83191}, {name: 'Paragon', address: '290 Orchard Road, Singapore 238859', lat: 1.3035, lng: 103.8355}],
};

const state = {
 prefs: {...P8.DEFAULTS}, access: {}, saved: [], reports: [], mapStyle: 'onemap', mapStyleChosen: false, showReports: true, audioMode: false,
 start: null, end: null, routes: [], selected: 0, planning: false, status: null, summaries: [], userPicked: false, exclude: [],
 // Phase 8: state.base is what's saved; state.override holds journey-only changes (from Ask) until saved or dropped;
 // state.prefs is what's in effect (base plus override). Only state.base is ever stored.
 base: {...P8.DEFAULTS}, override: {}, prefsChosen: false, inviteDismissed: false, storageOK: true,
};
state.storageOK = P8.storageWorks((() => { try { return localStorage; } catch { return null; } })() || {setItem() { throw Error('no storage'); }, removeItem() {}});
try {
 const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
 const v3 = read('pathway-v3'), {data} = P8.migrate(v3, v3 ? null : read('pathway-v2'));
 // OneMap is the default (fastest in Singapore); an earlier saved style is only kept if the person picked it themselves.
 Object.assign(state, {base: data.prefs, saved: data.saved || [], mapStyle: data.mapStyleChosen && data.mapStyle ? data.mapStyle : 'onemap', mapStyleChosen: !!data.mapStyleChosen,
  showReports: data.showReports !== false, audioMode: !!data.audioMode, prefsChosen: data.prefsChosen, inviteDismissed: data.inviteDismissed});
} catch { /* storage unavailable: defaults */ }
state.prefs = {...state.base};
// "Your needs" identities (wheelchair user, blind…) are no longer stored: only the functional preferences they turned on.
const save = () => { try { localStorage.setItem('pathway-v3', JSON.stringify({prefs: state.base, prefsV: P8.VERSION, prefsChosen: state.prefsChosen, inviteDismissed: state.inviteDismissed, saved: state.saved, mapStyle: state.mapStyle, mapStyleChosen: state.mapStyleChosen, showReports: state.showReports, audioMode: state.audioMode})); } catch {} };

/* ------------------------------------------------------------ feedback */
let toastTimer;
function toast(text, silent = false) { const t = $('toast'); t.setAttribute('aria-live', silent ? 'off' : 'polite'); t.textContent = text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4200); }
function alertSR(text) { const a = $('sr-alert'); a.textContent = ''; setTimeout(() => { a.textContent = text; }, 50); }
const A = window.PathwayAudio, Access = window.PathwayAccess;
let Arrival = window.PathwayArrival || null; // arrival.js loads after the interface is ready (see ensureArrival)
const guide = {active: false, paused: false, tracker: null, wake: null, resumeOnVisible: false, waitingAnnounced: false};
const autoSpeak = () => state.prefs.spoken ?? state.audioMode; // audio mode speaks by default unless switched off
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
// Voices this device offers (see audio.js: English, processed on the device). The list arrives asynchronously.
const voices = {list: [], ranked: [], res: A.resolveVoice([], 'auto'), sig: null, error: false};
const speaker = new A.Speaker({polite: $('guide-live'), assertive: $('sr-alert'), synth,
 settings: () => ({auto: !!autoSpeak(), target: state.prefs.voiceTarget || 'voice', rate: Number(state.prefs.rate || 1), paused: guide.paused, voice: voices.res.voice, lang: voices.res.lang}),
 onState: st => { if (st.voiceError) { voices.error = true; voiceNote(); } }});
// notify: speak (if automatic speech is on) or, otherwise, hand the text to screen readers — never both.
function notify(text, opts = {}) {
 if (state.prefs.visual && !opts.force) { if (opts.priority !== 'low') toast(text, true); speaker.announce(text, opts.priority === 'high'); return 'visual'; } // visual-only alerts: on screen, never spoken
 const r = speaker.say(text, opts); if (r === 'silent') speaker.announce(text, opts.priority === 'high'); return r;
}
function speak(text, force = false) { return speaker.say(text, {force, key: force ? 'f' + Date.now() : text}); }
// Pathway's own voice only (screen-reader users already hear role=status updates for these).
function voiceOnly(text) { if (!state.prefs.visual && speaker.channel === 'voice' && autoSpeak() && !guide.paused) speaker.say(text, {key: text, gap: 3000}); }
function buzz(pattern) { if (state.prefs.vibrate && navigator.vibrate) try { navigator.vibrate(pattern); } catch {} }

const P = window.PathwayProviders;
const reportStore = new P.LocalReportStore(); // swap for a backend store later; same list/add/remove interface
const fmtDist = m => { const n = Number(m); return !Number.isFinite(n) ? '—' : n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m'; };
const fmtTime = s => { const n = Number(s); if (!Number.isFinite(n) || n <= 0) return '—'; const m = Math.max(1, Math.round(n / 60)); return m >= 60 ? Math.floor(m / 60) + ' hr ' + (m % 60) + ' min' : m + ' min'; };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

/* ------------------------------------------------------------ map */
const ONEMAP_ATTR = '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" alt="" style="height:20px;width:20px;vertical-align:middle"> <a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a> © contributors | <a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>';
const STYLES = {
 liberty: 'https://tiles.openfreemap.org/styles/liberty',
 positron: 'https://tiles.openfreemap.org/styles/positron',
 onemap: {version: 8, sources: {onemap: {type: 'raster', tiles: ['https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 11, maxzoom: 19, bounds: [103.596, 1.1443, 104.1, 1.4835], attribution: ONEMAP_ATTR}},
  layers: [{id: 'bg', type: 'background', paint: {'background-color': '#ECE8F2'}}, {id: 'onemap', type: 'raster', source: 'onemap'}]},
};
let map = null, markerA = null, markerB = null, gpsMarker = null, mapInits = 0;
let mapLoadTimer = null;
let mapHasRendered = false;
function mapLoading(message, actionable = false) {
 const panel = $('map-load-status');
 if (!panel) return;
 panel.hidden = false;
 $('map-load-message').textContent = message;
 $('map-retry').hidden = !actionable;
 $('map-try-onemap').hidden = !actionable || state.mapStyle === 'onemap';
}
function mapReady() {
 mapHasRendered = true;
 clearTimeout(mapLoadTimer);
 const panel = $('map-load-status'); if (panel) panel.hidden = true;
}
function mapTimeout() {
 if (!mapHasRendered) mapLoading('The map is taking longer than expected. You can retry or use Singapore OneMap. Search and route information remain available.', true);
}
/* The map library (~210 KB compressed) is loaded lazily so search and planning never wait for it. */
const MAPLIBRE = 'vendor/maplibre-gl-4.7.1/maplibre-gl';
let mapLibPromise = null, mapRequested = false;
function loadMapLibrary() {
 if (window.maplibregl) return Promise.resolve();
 if (mapLibPromise) return mapLibPromise;
 mapLibPromise = new Promise((resolve, reject) => {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = MAPLIBRE + '.css'; document.head.appendChild(css);
  const js = document.createElement('script'); js.src = MAPLIBRE + '.js'; js.async = true;
  js.onload = () => window.maplibregl ? resolve() : reject(Error('Map library missing'));
  js.onerror = () => { mapLibPromise = null; js.remove(); reject(Error('Map library failed to download')); };
  document.head.appendChild(js);
 });
 return mapLibPromise;
}
async function ensureMap() {
 if (map || mapRequested) return; mapRequested = true;
 mapLoading('Loading map… You can search and plan routes now.');
 try { await loadMapLibrary(); setupMap(); }
 catch { mapRequested = false; mapLoading('The map couldn’t download. Search, routes and directions still work.', true); }
}
$('map-retry').addEventListener('click', () => {
 if (!map) return ensureMap();
 mapHasRendered = false;mapLoading('Retrying map tiles…');
 map.setStyle(STYLES[state.mapStyle], {diff: false});
 clearTimeout(mapLoadTimer);mapLoadTimer = setTimeout(mapTimeout, 9000);
});
$('map-try-onemap').addEventListener('click', () => { selectStyle('onemap'); });


function setupMap() {
 if (!window.maplibregl) { $('map').innerHTML = '<div class="map-fallback"><p>The map couldn’t load. Directions are still listed as text in the journey panel.</p></div>'; return; }
 $('map').innerHTML = '';
 mapHasRendered = false;
 mapLoading('Loading Singapore map…');
 clearTimeout(mapLoadTimer);
 mapLoadTimer = setTimeout(mapTimeout, 9000);
 try {
  const mobile = matchMedia('(max-width: 700px)').matches; mapInits++;
  map = new maplibregl.Map({container: 'map', style: STYLES[state.mapStyle] || STYLES.liberty, center: [103.8318, 1.3046], zoom: mobile ? 12.5 : 13.5,
   minZoom: 10, maxZoom: 19, maxBounds: [[103.3, 1.0], [104.5, 1.7]], attributionControl: {compact: true}, dragRotate: false, pitchWithRotate: false,
   pixelRatio: Math.min(window.devicePixelRatio || 1, 2), // crisp route lines without 3x canvas cost
   fadeDuration: 0, renderWorldCopies: false, maxTileCacheSize: mobile ? 35 : 60});
 } catch (e) { clearTimeout(mapLoadTimer); $('map').innerHTML = '<div class="map-fallback"><p>This browser can’t display the interactive map (WebGL unavailable). Directions are still listed as text.</p></div>'; mapLoading('Map rendering is unavailable in this browser. Text directions remain available.', false); map = null; return; }
 map.touchZoomRotate.disableRotation();
 if (matchMedia('(min-width: 600px)').matches) map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');
 map.addControl(new maplibregl.ScaleControl({unit: 'metric'}), 'bottom-left');
 map.on('style.load', addOverlays);
 map.on('load', () => { mapReady(); drawMarkers(); if (lastGPS) gpsUpdate({coords: {latitude: lastGPS.lat, longitude: lastGPS.lng, accuracy: lastGPS.accuracy}, timestamp: lastGPS.ts}); fitView(); });
 map.on('idle', () => { if (map && map.isStyleLoaded()) mapReady(); });
 map.on('error', e => { if (e && e.error) console.warn('Map:', e.error.message); });
 map.getCanvas().setAttribute('aria-label', 'Interactive map. Use arrow keys to pan and plus or minus to zoom.');
 map.on('click', 'reports-circle', e => {
  const f = e.features && e.features[0]; if (!f) return;
  const el = document.createElement('div');
  const h = document.createElement('strong'); h.textContent = f.properties.category;
  const flag = document.createElement('p'); flag.textContent = 'Local demo report (this device only)'; flag.className = 'popup-flag';
  const d = document.createElement('p'); d.textContent = f.properties.location + ' — ' + f.properties.description; d.style.margin = '0';
  el.append(h, flag, d);
  new maplibregl.Popup({offset: 12}).setLngLat(e.lngLat).setDOMContent(el).addTo(map);
 });
 map.on('click', 'exits-circle', e => {
  const f = e.features && e.features[0]; if (!f) return;
  const el = document.createElement('div'); const h = document.createElement('strong'); h.textContent = f.properties.title;
  const t = document.createElement('p'); t.style.margin = '4px 0 0'; t.textContent = 'Official LTA exit location. Lift or step-free access not in open data.';
  el.append(h, t); new maplibregl.Popup({offset: 10}).setLngLat(e.lngLat).setDOMContent(el).addTo(map);
 });
 map.on('mouseenter', 'reports-circle', () => { map.getCanvas().style.cursor = 'pointer'; });
 map.on('mouseleave', 'reports-circle', () => { map.getCanvas().style.cursor = ''; });
}
function addOverlays() {
 if (!map) return;
 const empty = {type: 'FeatureCollection', features: []};
 if (!map.getSource('routes')) map.addSource('routes', {type: 'geojson', data: empty});
 if (!map.getSource('reports')) map.addSource('reports', {type: 'geojson', data: empty});
 if (!map.getSource('exits')) map.addSource('exits', {type: 'geojson', data: empty});
 const add = layer => { if (!map.getLayer(layer.id)) map.addLayer(layer); };
 // Alternative = thinner, dashed, grey-violet; selected = solid purple with a white casing (pattern + width, not colour alone).
 add({id: 'route-alt', type: 'line', source: 'routes', filter: ['==', ['get', 'selected'], false], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': token('--map-route-alt'), 'line-width': 4, 'line-dasharray': [1.5, 1.5]}});
 add({id: 'route-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'selected'], true], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': token('--map-route-casing'), 'line-width': 10}});
 add({id: 'route-main', type: 'line', source: 'routes', filter: ['all', ['==', ['get', 'selected'], true], ['!', ['get', 'illustrative']]], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': token('--map-route'), 'line-width': 6}});
 add({id: 'route-illustrative', type: 'line', source: 'routes', filter: ['all', ['==', ['get', 'selected'], true], ['get', 'illustrative']], layout: {'line-cap': 'round'}, paint: {'line-color': token('--map-route'), 'line-width': 5, 'line-dasharray': [1, 2]}});
 add({id: 'reports-circle', type: 'circle', source: 'reports', paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 9], 'circle-color': token('--map-report'), 'circle-stroke-color': token('--map-pin-border'), 'circle-stroke-width': 2.5}});
 add({id: 'exits-circle', type: 'circle', source: 'exits', paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 4, 18, 8], 'circle-color': token('--map-pin-border'), 'circle-stroke-color': token('--map-route'), 'circle-stroke-width': 2.5}});
 drawRoutes(false); drawReports(); drawExits();
}
async function drawExits() {
 if (!map || !map.getSource('exits')) return;
 let data = null; try { data = await P.loadExits(); } catch { return; }
 const names = ['start', 'end'].map(w => state[w] && state[w].station).filter(Boolean);
 const features = names.flatMap(nm => (data.byName.get(nm.toLowerCase()) || {exits: []}).exits.map(e => ({type: 'Feature', properties: {title: e.station + ' ' + e.exit}, geometry: {type: 'Point', coordinates: [e.lng, e.lat]}})));
 map.getSource('exits').setData({type: 'FeatureCollection', features});
}
function restyleMap() { // re-read tokens, e.g. after high-contrast mode changes
 if (!map || !map.getLayer('route-main')) return;
 map.setPaintProperty('route-alt', 'line-color', token('--map-route-alt'));
 map.setPaintProperty('route-main', 'line-color', token('--map-route'));
 map.setPaintProperty('route-illustrative', 'line-color', token('--map-route'));
}
function drawRoutes(fit = true) {
 if (!map || !map.getSource('routes')) return;
 const features = state.routes.map((r, i) => ({type: 'Feature', properties: {selected: i === state.selected, illustrative: !!r.illustrative},
  geometry: {type: 'LineString', coordinates: r.geometry.map(([lat, lng]) => [lng, lat])}}));
 features.sort((a, b) => a.properties.selected - b.properties.selected);
 map.getSource('routes').setData({type: 'FeatureCollection', features});
 if (fit) setTimeout(fitView, 320); // wait for the bottom sheet to settle
}
function drawReports() {
 if (!map || !map.getSource('reports')) return;
 const features = state.showReports ? state.reports.filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng)).map(r => ({type: 'Feature',
  properties: {category: r.category, location: r.location, description: r.description}, geometry: {type: 'Point', coordinates: [r.lng, r.lat]}})) : [];
 map.getSource('reports').setData({type: 'FeatureCollection', features});
}
function pin(label, cls, aria) { const el = document.createElement('div'); el.className = 'pin-wrap'; el.innerHTML = '<div class="pin ' + cls + '"><span>' + label + '</span></div>'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', aria); return el; }
function drawMarkers() {
 if (!map) return;
 for (const [which, label, cls] of [['start', 'A', 'pin-a'], ['end', 'B', 'pin-b']]) {
  const p = state[which]; let m = which === 'start' ? markerA : markerB;
  if (!p) { if (m) m.remove(); m = null; }
  else {
   const aria = (which === 'start' ? 'Start: ' : 'Destination: ') + p.name;
   if (!m) m = new maplibregl.Marker({element: pin(label, cls, aria), anchor: which === 'start' ? 'center' : 'bottom'});
   m.getElement().setAttribute('aria-label', aria);
   m.setLngLat([p.lng, p.lat]).setPopup(new maplibregl.Popup({offset: 24}).setText(aria)).addTo(map);
  }
  if (which === 'start') markerA = m; else markerB = m;
 }
}
function mapPadding() {
 const wide = matchMedia('(min-width: 900px)').matches, mid = matchMedia('(min-width: 600px)').matches;
 if (wide) return {top: 60, bottom: 60, left: 60, right: 100}; // clear of the map button column
 if (matchMedia('(max-width: 599px) and (max-height: 440px), (min-width: 600px) and (max-height: 350px)').matches) return {top: 30, bottom: 30, left: 30, right: 30}; // stacked layout: nothing overlays the map
 const top = ($('search-card').getBoundingClientRect().bottom || 160) + 20;
 const sheetTop = $('sheet').getBoundingClientRect().top || innerHeight * .5;
 if (mid) return {top: 40, bottom: 40, left: 460, right: 80};
 // The map buttons sit in a row just above the sheet on phones: fit the route above them, not underneath.
 const fabs = document.querySelector('.map-fabs'), fabTop = fabs && fabs.offsetParent ? fabs.getBoundingClientRect().top : sheetTop;
 return {top: Math.min(top, innerHeight * .4), bottom: Math.max(40, innerHeight - Math.min(sheetTop, fabTop) + 16), left: 30, right: 30};
}
function fitView() {
 if (!map) return;
 // Fit the route and both pins: a searched address can sit some way off the route's snapped end point.
 const pins = [state.start, state.end].filter(Boolean).map(p => [p.lng, p.lat]);
 const pts = (state.routes[state.selected]?.geometry?.map(([lat, lng]) => [lng, lat]) || []).concat(pins);
 if (!pts.length) return;
 // One point: centre it in the area left clear by the panels and map buttons. A one-off offset, not easeTo's
 // padding option, which would stay on the map and be added to every later fitBounds.
 if (pts.length === 1) { const pd = mapPadding(); return map.easeTo({center: pts[0], zoom: 16, offset: [(pd.left - pd.right) / 2, (pd.top - pd.bottom) / 2], duration: reducedMotion ? 0 : 500}); }
 const b = new maplibregl.LngLatBounds(pts[0], pts[0]); pts.forEach(p => b.extend(p));
 try { map.fitBounds(b, {padding: mapPadding(), maxZoom: 17, duration: reducedMotion ? 0 : 600}); } catch { map.fitBounds(b, {padding: 30, maxZoom: 17}); }
}
function selectStyle(style) {
 if (!STYLES[style]) return;
 state.mapStyle = style; state.mapStyleChosen = true; save();
 ['liberty', 'positron', 'onemap'].forEach(s => $('provider-' + s).setAttribute('aria-pressed', String(s === style)));
 if (map) { mapHasRendered = false; mapLoading('Loading '+(style === 'onemap' ? 'OneMap' : 'map')+' tiles…'); clearTimeout(mapLoadTimer);mapLoadTimer=setTimeout(mapTimeout,9000);map.setStyle(STYLES[style], {diff: false}); } // full reload fires style.load, which re-adds the route and report layers
}

/* ------------------------------------------------------------ bottom sheet + pages */
const app = $('app');
// Mirror the journey stage on <html>, so the skip link to guidance is hidden while there's nothing to skip to.
new MutationObserver(() => { const h = document.documentElement; h.classList.toggle('pw-route', app.classList.contains('has-route')); h.classList.toggle('pw-audio', app.classList.contains('audio-mode')); })
 .observe(app, {attributes: true, attributeFilter: ['class']});
const SHEET_ORDER = ['peek', 'half', 'full'];
function setSheet(s) {
 app.dataset.sheet = s;
 const h = $('sheet-handle'); h.setAttribute('aria-expanded', String(s !== 'peek'));
 $('sheet-handle-label').textContent = s === 'full' ? 'Collapse journey panel' : 'Expand journey panel';
 if (map) setTimeout(() => map.resize(), 280);
}
$('sheet-handle').addEventListener('click', () => { if (dragMoved) return; const i = SHEET_ORDER.indexOf(app.dataset.sheet); setSheet(i === 2 ? 'peek' : SHEET_ORDER[i + 1]); });
let dragStart = null, dragMoved = false;
$('sheet-handle').addEventListener('pointerdown', e => { dragStart = {y: e.clientY, h: $('sheet').getBoundingClientRect().height}; dragMoved = false; $('sheet-handle').setPointerCapture(e.pointerId); });
$('sheet-handle').addEventListener('pointermove', e => {
 if (!dragStart) return; const dy = dragStart.y - e.clientY; if (Math.abs(dy) > 6) dragMoved = true; if (!dragMoved) return;
 $('sheet').classList.add('dragging'); $('sheet').style.height = Math.max(120, Math.min(innerHeight - 80, dragStart.h + dy)) + 'px';
});
$('sheet-handle').addEventListener('pointerup', () => {
 if (!dragStart) return; const sheet = $('sheet'); const h = sheet.getBoundingClientRect().height;
 sheet.classList.remove('dragging'); sheet.style.height = ''; dragStart = null;
 if (dragMoved) { const r = h / innerHeight; setSheet(r < .36 ? 'peek' : r < .72 ? 'half' : 'full'); setTimeout(() => { dragMoved = false; }, 50); }
});

const PAGES = ['planner', 'ask', 'reports', 'saved', 'about'];
function changePage(page, focus = true) {
 PAGES.forEach(p => $(p).classList.toggle('hidden', p !== page));
 qs('[data-page]').forEach(b => b.dataset.page === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
 app.dataset.page = page;
 if (page === 'reports') loadReports();
 if (page === 'saved') renderSaved();
 if (page === 'ask') openAsk();
 // Ask opens at full height on phones (a conversation squeezed into half the screen is hard to follow; the handle still
 // collapses it to show the map). The other pages need the full sheet too.
 setSheet(page === 'planner' ? (state.routes.length ? 'half' : 'peek') : page === 'ask' ? (app.dataset.sheet === 'full' || !matchMedia('(min-width: 600px)').matches ? 'full' : 'half') : 'full');
 // Back in Ask, the conversation opens at its latest message; other pages open at the top.
 $('sheet-content').scrollTop = page === 'ask' ? $('sheet-content').scrollHeight : 0;
 if (focus) { const h = $(page).querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); } }
}
qs('.tabbar [data-page]').forEach(b => b.addEventListener('click', () => changePage(b.dataset.page)));

/* ------------------------------------------------------------ address search (ARIA combobox) */
const combos = {};
function setupCombo(which) {
 const input = $(which + '-search'), list = $(which + '-suggestions');
 const c = combos[which] = {items: [], active: -1, timer: null, seq: 0};
 const open = () => { list.classList.remove('hidden'); input.setAttribute('aria-expanded', 'true'); };
 const close = () => { list.classList.add('hidden'); input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); c.active = -1; };
 c.close = close;
 const render = () => {
  const tag = r => r.source === 'lta' ? ' <span class="opt-tag">Official station data</span>' : r.approximate ? ' <span class="opt-tag warn">Approximate: street or area</span>' : '';
  list.innerHTML = c.items.length ? c.items.map((r, i) => '<div role="option" id="' + which + '-opt-' + i + '" data-i="' + i + '" aria-selected="' + (i === c.active) + '"><strong>' + esc(r.name) + '</strong><small>' + esc(r.address) + '</small>' + tag(r) + '</div>').join('')
   : '<div class="empty">' + esc(c.message || 'No matches. Try a six-digit postal code, a building name or a street.') + '</div>';
  if (c.active >= 0) { input.setAttribute('aria-activedescendant', which + '-opt-' + c.active); $(which + '-opt-' + c.active)?.scrollIntoView({block: 'nearest'}); }
  else input.removeAttribute('aria-activedescendant');
  open();
 };
 const choose = r => { close(); selectPlace(which, r); };
 // mode 'suggest' = as you type (Photon + official station list); 'submit' = explicit search (adds the backup service).
 const run = async (mode = 'suggest') => {
  const q = input.value.trim(); if (q.length < 3) { close(); return; }
  const seq = ++c.seq; input.setAttribute('aria-busy', 'true');
  if (c.ctrl) c.ctrl.abort(); c.ctrl = new AbortController(); // cancel the previous in-flight suggestion request
  if (mode === 'submit') $('address-status').textContent = 'Searching…';
  try {
   const data = await P.search(q, {mode, signal: c.ctrl.signal});
   if (seq !== c.seq) return;
   c.items = data.results || []; c.active = -1; c.status = data.status; c.message = data.message || ''; render();
   const count = c.items.length, approx = c.items.some(r => r.approximate);
   const hint = ' Use the down arrow key, or swipe right with a screen reader, to review them.';
   $('address-status').textContent =
    data.status === 'unavailable' ? data.message :
    !count ? (data.status === 'degraded' ? data.message : 'No matches found. Try a six-digit postal code, a building name or a street.') :
    (data.status === 'fallback' ? plural(count, 'result', 'results') + ' from the backup search.' : data.status === 'degraded' ? data.message + ' ' + plural(count, 'station match', 'station matches') + ' below.' : plural(count, 'suggestion', 'suggestions') + ' below the field.') +
    (approx ? ' Some are approximate (a street or area).' : '') + hint;
  } catch (e) {
   if (seq !== c.seq || e.kind === 'aborted') return;
   close(); $('address-status').textContent = e.message;
  } finally { if (seq === c.seq) input.removeAttribute('aria-busy'); }
 };
 c.run = run;
 input.addEventListener('input', () => {
  if (state[which]) { state[which] = null; clearRoutes(); drawMarkers(); }
  clearTimeout(c.timer); c.seq++;
  if (input.value.trim().length >= 3) c.timer = setTimeout(run, 350); else { close(); $('address-status').textContent = ''; }
 });
 input.addEventListener('keydown', e => {
  const isOpen = !list.classList.contains('hidden') && c.items.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); if (!c.items.length) return; c.active = Math.min(c.active + 1, c.items.length - 1); render(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen) return; c.active = Math.max(c.active - 1, -1); render(); }
  else if (e.key === 'Enter') {
   e.preventDefault(); clearTimeout(c.timer);
   if (isOpen && (c.active >= 0 || c.status === 'ok' || c.status === 'fallback')) choose(c.items[Math.max(c.active, 0)]);
   else run('submit'); // explicit search: may use the backup service
  }
  else if (e.key === 'Escape') { if (!list.classList.contains('hidden')) { e.stopPropagation(); close(); } }
 });
 input.addEventListener('blur', () => setTimeout(close, 160));
 list.addEventListener('mousedown', e => e.preventDefault()); // keep focus in the input while tapping/clicking an option
 list.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) choose(c.items[Number(o.dataset.i)]); });
}
setupCombo('start'); setupCombo('end');

function selectPlace(which, r, {plan = true, announce = true} = {}) {
 const p = {name: r.name || r.address || 'Selected place', address: r.address || '', lat: Number(r.lat), lng: Number(r.lng)};
 if (r.station) p.station = r.station; if (r.exit) p.exit = r.exit; if (r.base) p.base = r.base;
 if (r.source) p.source = r.source; if (r.approximate) p.approximate = true; if (r.gps) p.gps = true; // what the point is, for arrival details
 if (r.exit && !r.base) p.base = {name: r.station, address: '', station: r.station, lat: p.lat, lng: p.lng}; // station centre unknown here; refined below
 if (!inSG(p)) { toast('That place is outside Singapore.'); return; }
 state[which] = p; $(which + '-search').value = p.name; state.exclude = [];
 clearRoutes(); drawMarkers();
 if (p.station) P.loadExits().then(d => { const st = d.byName.get(p.station.toLowerCase()); if (st && p.base && p.exit) Object.assign(p.base, {lat: st.lat, lng: st.lng}); renderEntrances(); }).catch(() => {});
 else { detectStation(which); renderEntrances(); }
 if (announce) {
  $('address-status').textContent = (which === 'start' ? 'Start' : 'Destination') + ': ' + p.name + (p.address ? ', ' + p.address : '') + '.' +
   (!plan ? '' : which === 'end' && !state.start ? ' Next, choose where you’re starting from, or use your current location.' : which === 'start' && !state.end ? ' Next, choose a destination.' : '');
  voiceOnly($('address-status').textContent);
 }
 updateSummary();
 if (state.start && state.end && plan) planRoutes();
 else { fitView(); if (plan) (state.end ? $('start-search') : $('end-search')).focus(); }
}

$('swap-address').addEventListener('click', () => {
 [state.start, state.end] = [state.end, state.start];
 $('start-search').value = state.start?.name || ''; $('end-search').value = state.end?.name || '';
 clearRoutes(); drawMarkers();
 $('address-status').textContent = 'Start and destination swapped.';
 if (state.start && state.end) planRoutes();
});
qs('[data-sample]').forEach(b => b.addEventListener('click', () => {
 const [a, z] = SAMPLES[b.dataset.sample]; selectPlace('start', a, {plan: false}); selectPlace('end', z);
}));

/* ------------------------------------------------------------ GPS helpers */
function gpsErrorText(err) {
 if (!window.isSecureContext) return 'Location needs a secure (https) connection.';
 if (!err) return 'Location isn’t available in this browser.';
 if (err.code === 1) return 'Location permission is off. Allow location for this site in your browser settings (iPhone: Settings → Privacy & Security → Location Services → Safari Websites).';
 if (err.code === 2) return 'Your position isn’t available right now. Check that Location Services is on, or move somewhere with a clearer sky view.';
 if (err.code === 3) return 'Finding your position took too long. Please try again.';
 return 'Your location couldn’t be found.';
}
function getPosition(opts = {}) {
 return new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(null);
  navigator.geolocation.getCurrentPosition(resolve, reject, {enableHighAccuracy: true, timeout: 15000, maximumAge: 10000, ...opts});
 });
}
/** Use the current GPS position as the start. Returns {ok, text}; `plan` false when Ask Pathway asks for confirmation first. */
async function useCurrentLocation({plan = true} = {}) {
 $('address-status').textContent = 'Asking for your current location…'; $('gps-start').setAttribute('aria-busy', 'true');
 try {
  const pos = await getPosition();
  const p = {name: 'My location', address: 'GPS ±' + Math.round(pos.coords.accuracy || 0) + ' m', lat: pos.coords.latitude, lng: pos.coords.longitude, gps: true};
  if (!inSG(p)) { const t = 'Your location appears to be outside Singapore, so it can’t be used as a start.'; $('address-status').textContent = t; return {ok: false, text: t}; }
  lastGPS = {lat: p.lat, lng: p.lng, accuracy: Math.round(pos.coords.accuracy || 0), ts: Number.isFinite(pos.timestamp) ? pos.timestamp : null, t: Date.now()};
  selectPlace('start', p, {plan});
  const t = 'Start set to your location (accuracy ±' + lastGPS.accuracy + ' m). GPS may not match an accessible entrance.';
  $('address-status').textContent = t + (state.end ? '' : ' Next, choose a destination.');
  return {ok: true, text: t};
 } catch (e) { const t = gpsErrorText(e); $('address-status').textContent = t; return {ok: false, text: t}; }
 finally { $('gps-start').removeAttribute('aria-busy'); }
}
$('gps-start').addEventListener('click', () => useCurrentLocation());

/* ------------------------------------------------------------ routing */
function clearRoutes() {
 state.routes = []; state.selected = 0; state.summaries = []; state.userPicked = false; summaryRun++; app.classList.remove('has-route');
 refreshJourneyRoute(); renderRoutes(); drawRoutes(false);
}
function recommendIndex(routes) {
 const p = state.prefs, physical = p.stepfree || p.avoidstairs;
 const met = i => (state.summaries[i] && state.summaries[i].metrics) || {};
 const score = (r, i) => { const m = met(i), stairs = m.stairs ?? r.counts.stairs, cross = m.crossings ?? r.counts.crossing;
  return (p.stepfree && r.profile !== 'wheelchair' ? 1e6 : 0) + (physical ? stairs * 1e4 : 0) + (p.shorter ? r.distance_m : 0) + (p.simpler ? r.steps.length * 60 : 0) +
   (p.fewercrossings ? cross * 300 : 0) + (p.avoidroads ? (m.roadside || 0) * 3 : 0) - (p.shelter ? (m.underpass || 0) * 2 : 0) + r.duration_s / 10; };
 let best = 0; routes.forEach((r, i) => { if (score(r, i) < score(routes[best], best)) best = i; }); return best;
}
const routePrefsOn = () => ['stepfree', 'avoidstairs', 'shorter', 'simpler', 'fewercrossings', 'avoidroads', 'shelter'].some(k => state.prefs[k]);

/* Arrival details: where the selected route really ends compared with the destination's map point (arrival.js). */
let exitsMeta = null, arrivalLoading = null;
function arrivalInfo(i = state.selected) { return Arrival ? Arrival.describe(state.routes[i], state.end, {exitsMeta}) : null; }
/** arrival.js is only needed once a route exists, so it isn't one of the scripts the first screen waits for. */
function ensureArrival() {
 if (Arrival) return Promise.resolve();
 return arrivalLoading || (arrivalLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'arrival.js';
  s.onload = () => { Arrival = window.PathwayArrival; renderPreview(); res(); }; s.onerror = () => { s.remove(); arrivalLoading = null; rej(Error('arrival.js')); }; document.head.appendChild(s); }));
}
/* Journey Accessibility Summary: loaded after the routes appear (one extra, throttled Valhalla request per route). */
let summaryRun = 0;
async function loadSummaries() {
 const run = ++summaryRun, routes = state.routes;
 const reports = await reportStore.list().catch(() => []);
 exitsMeta = await P.loadExits().then(d => d.meta).catch(() => exitsMeta);
 await ensureArrival().catch(() => {}); // the summary's arrival item uses the measured gap
 for (let i = 0; i < routes.length; i++) {
  if (routes[i].illustrative) continue;
  let details = null; try { details = await P.routeDetails(routes[i]); } catch { details = null; }
  if (run !== summaryRun || state.routes !== routes) return; // routes changed meanwhile: never attach old details to new routes
  state.summaries[i] = Access.summarise(routes[i], details, {start: state.start, end: state.end, reports, exitsMeta, arrival: arrivalInfo(i)});
  renderRoutes(); updateSummary();
 }
 if (run !== summaryRun) return;
 document.dispatchEvent(new CustomEvent('pathway:summaries', {detail: {run}}));
 if (!state.userPicked && routes.length > 1) { const rec = recommendIndex(routes); if (rec !== state.selected) { state.selected = rec; refreshJourneyRoute(); renderRoutes(); drawRoutes(false); } }
 const spokenParts = routes.map((r, i) => state.summaries[i] && !state.summaries[i].loading ? Access.spoken(state.summaries[i], 'Option ' + (i + 1)) : '').filter(Boolean);
 if (!spokenParts.length || state.quiet) return;
 if (state.audioMode || autoSpeak()) notify('Accessibility details ready. ' + spokenParts.join(' '), {key: 'acc' + run});
 else speaker.announce('Accessibility details are ready for ' + plural(spokenParts.length, 'route', 'routes') + '.');
}
async function planRoutes(opts) {
 // Ask Pathway reports the result in the conversation itself, so the planner's own announcement is skipped then.
 state.quiet = !!(opts && opts.quiet);
 if (!state.start || !state.end) { toast('Choose a start and a destination first.'); (state.start ? $('end-search') : $('start-search')).focus(); return; }
 if (state.start.lat === state.end.lat && state.start.lng === state.end.lng) { toast('Start and destination are the same place.'); return; }
 const btn = $('plan'); state.planning = true; summaryRun++; // cancel any details still loading for the previous routes
 btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Finding routes…';
 $('routes').setAttribute('aria-busy', 'true'); $('routes').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
 if (app.dataset.page === 'planner') setSheet('half'); // planning from Ask leaves the conversation where it is
 try {
  const data = await P.compareRoutes(state.start, state.end, {preferLifts: !!state.prefs.lifts, exclude: state.exclude});
  state.routes = mergeSamePath(data.routes); state.summaries = data.routes.map(() => ({loading: true})); state.userPicked = false; state.selected = recommendIndex(state.routes);
  app.classList.add('has-route');
  const r = state.routes[state.selected];
  const msg = plural(state.routes.length, 'route', 'routes') + ' found. Suggested: ' + r.label + ', ' + fmtTime(r.duration_s) + ', ' + fmtDist(r.distance_m) + '. Accessibility not verified.';
  if (!state.quiet) notify(A.compareSummary(state.routes, state.selected, recommendIndex(state.routes))); buzz(60);
  if (!matchMedia('(min-width: 600px)').matches && app.dataset.page === 'planner') setSheet('peek');
  if (!state.audioMode && app.dataset.page === 'planner') $('sheet-content').scrollTop = 0; // collapsed sheet shows Start + the new route, not where you last scrolled
 } catch (e) {
  state.routes = [illustrative()]; state.selected = 0;
  toast('Routing unavailable: ' + e.message, true);
  if (!state.quiet) notify('Routing unavailable. ' + e.message + ' A straight-line illustration is shown instead; it is not a walking route.', {priority: 'high', key: 'route-fail'});
 } finally {
  state.planning = false; btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = 'Get walking directions';
  $('routes').removeAttribute('aria-busy');
  refreshJourneyRoute(); renderRoutes(); drawRoutes(); renderAvoid();
  if (state.routes.length && !state.routes[0].illustrative) loadSummaries();
  else document.dispatchEvent(new CustomEvent('pathway:summaries', {detail: {run: summaryRun}}));
 }
}
/* When the wheelchair and standard profiles choose the same path, show one route, not two "options" that only differ
 * in the wheelchair profile's slower assumed pace (which made it look like a longer, different route). */
function mergeSamePath(routes) {
 if (routes.length !== 2 || !Access.samePath(routes[0], routes[1])) return routes;
 const w = routes.find(r => r.profile === 'wheelchair') || routes[0], other = routes.find(r => r !== w);
 return [{...w, label: 'Walking route', sameAs: {profile: other.profile, label: other.label, duration_s: other.duration_s},
  note: 'The wheelchair and standard profiles chose the same path. The standard profile estimates about ' + fmtTime(other.duration_s) +
   '; the wheelchair profile assumes a slower pace. Not verified as accessible.'}];
}
function illustrative() {
 const a = state.start, b = state.end, R = 6371000, rad = Math.PI / 180;
 const d = 2 * R * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2));
 return {illustrative: true, label: 'Straight-line illustration', profile: 'none', distance_m: d, duration_s: 0, geometry: [[a.lat, a.lng], [b.lat, b.lng]], steps: [], counts: {stairs: 0, elevator: 0, escalator: 0, crossing: 0}, warnings: ['Not a walking route. The routing service couldn’t be reached.'], provider: 'none', attribution: ''};
}
$('plan').addEventListener('click', planRoutes);

const CONF_ICON = {verified: '✓', community: '', report: '⚑', unknown: '?'}; // community = CSS half-filled circle
const confBadge = c => '<span class="conf c-' + c + '"><span class="ci" aria-hidden="true">' + CONF_ICON[c] + '</span> ' + Access.CONFIDENCE[c].label + '</span>';
/** Identifies the current set of routes, so a view built from an earlier set (an Ask reply) can tell it's out of date. */
const routeSig = () => [state.start && state.start.name + '|' + (state.start.exit || ''), state.end && state.end.name + '|' + (state.end.exit || '')]
 .concat(state.routes.map(r => r.profile + ':' + Math.round(r.distance_m) + ':' + Math.round(r.duration_s))).join('/');
function renderRoutes() {
 const box = $('routes');
 queueMicrotask(() => document.dispatchEvent(new CustomEvent('pathway:routes', {detail: {sig: routeSig(), selected: state.selected}})));
 const rec = state.routes.length > 1 ? recommendIndex(state.routes) : 0;
 const physical = routePrefsOn();
 if (!state.routes.length) {
  box.innerHTML = state.planning ? box.innerHTML : state.end && !state.start
   ? '<div class="notice next-step"><p><strong>Next: where are you starting from?</strong> Type a place in From, or use your current location.</p><button type="button" class="btn" id="next-gps"><svg class="icon" aria-hidden="true"><use href="#i-locate"/></svg>Use my current location</button></div>'
   : '<p class="notice">' + (state.start ? '<strong>Next: choose a destination</strong> in the To field.' : 'Search for a start and a destination above, or try a sample journey.') + '</p>';
  $('next-gps')?.addEventListener('click', () => $('gps-start').click());
  app.classList.toggle('needs-start', !state.planning && !!state.end && !state.start);
  $('route-source').textContent = state.end && !state.start ? 'Start needed' : state.start && !state.end ? 'Destination needed' : 'Awaiting addresses';
  renderDetails(); return;
 }
 app.classList.remove('needs-start');
 const openDetails = new Set(qs('.access-details[open]', box).map(d => d.dataset.i));
 const first = state.routes[0];
 $('route-source').textContent = first.illustrative ? 'Offline illustration' : 'OpenStreetMap data';
 const legend = first.illustrative ? '' : '<details class="conf-legend"><summary>About these routes and labels</summary><ul class="plain small">' +
  Object.entries(Access.CONFIDENCE).map(([k, v]) => '<li>' + confBadge(k) + ' ' + esc(v.long) + '</li>').join('') +
  '<li>No overall accessibility score is given: there’s no validated way to combine these.</li>' +
  '<li><strong>Wheelchair-profile vs standard:</strong> the wheelchair profile avoids steps recorded in map data and assumes a slower pace, so its time is longer even on the same path. Neither profile knows kerb heights, slopes, ramps or whether lifts are working.</li></ul></details>';
 const wc = whyAndCompare(rec);
 box.innerHTML = state.routes.map((r, i) => {
  const sm = state.summaries[i], ready = sm && !sm.loading;
  // "Suggested", never "best": the reason underneath says which preference and which map-data figures led to it.
  const tag = state.routes.length > 1 && i === rec ? '<span class="tag">Suggested</span>' : '';
  const warn = (r.warnings || []).map(w => '<div class="warn">' + esc(w) + '</div>').join('');
  const chipsHtml = r.illustrative ? '' : !ready ? '<span class="achips"><span class="achip loading">Checking accessibility details…</span></span>' :
   '<span class="achips">' + sm.headline.map(it => { const t = Access.chip(it); return t ? '<span class="achip c-' + it.confidence + (it.flag ? ' flag' : '') + '">' + esc(t) + '</span>' : ''; }).join('') + '</span>';
  // Once the summary is in, the spoken name uses the same stair and lift figures as the chips.
  const name = A.routeSummary(ready ? {...r, counts: {...r.counts, stairs: sm.metrics.stairs ?? r.counts.stairs, elevator: sm.metrics.lifts ?? r.counts.elevator}} : r, i) + (r.sameAs ? ' The wheelchair and standard profiles chose the same path.' : '') + (tag ? ' ' + (physical ? 'Suggested for your preferences.' : 'Suggested: faster.') : '') + ' ' + (ready ? sm.headline.map(Access.chip).filter(Boolean).join(', ') + '.' : '') + ' ' + (r.warnings || []).join(' ') + (r.illustrative ? '' : ' Not verified as accessible.');
  const details = ready ? '<details class="access-details" data-i="' + i + '"' + (openDetails.has(String(i)) ? ' open' : '') + '><summary>Accessibility details</summary><ul class="access-list">' +
   sm.items.map(it => '<li>' + confBadge(it.confidence) + '<span><strong>' + esc(it.label) + '.</strong> ' + esc(it.text) + '.</span></li>').join('') +
   '</ul><p class="source small muted">' + esc(sm.source) + '.</p><button type="button" class="btn read-access" data-i="' + i + '"><svg class="icon" aria-hidden="true"><use href="#i-speaker"/></svg>Read details aloud</button></details>' : '';
  return '<div class="route-item"><button type="button" class="route-card' + (r.sameAs ? ' same' : '') + '" data-route="' + i + '" aria-pressed="' + (i === state.selected) + '" aria-label="' + esc(name) + '">' +
   '<span class="top"><span class="label">' + esc(r.label) + '<span class="selected-mark" aria-hidden="true">✓ Selected</span></span><span class="time">' + (r.illustrative ? '—' : esc(fmtTime(r.duration_s))) + '</span></span>' +
   '<span class="meta"><span>' + esc(r.illustrative ? 'Straight line ' + fmtDist(r.distance_m) : fmtDist(r.distance_m)) + '</span>' + (tag ? tag : '') + '</span>' + chipsHtml +
   (r.illustrative ? '' : '<span class="meta note"><span>' + esc(r.note) + '</span></span>') + warn + '</button>' +
   (i === rec ? wc.why : '') + details + '</div>';
 }).join('') + (state.routes.length < 2 ? wc.why : '') + wc.compare + legend + (first.illustrative ? '<button type="button" class="btn" id="retry-route">Try routing again</button>' : '');
 qs('[data-route]', box).forEach(b => b.addEventListener('click', () => {
  state.selected = Number(b.dataset.route); state.userPicked = true; refreshJourneyRoute(); renderRoutes(); drawRoutes(); renderAvoid();
  const r = state.routes[state.selected], sm = state.summaries[state.selected];
  notify('Selected. ' + A.routeSummary(r) + (sm && !sm.loading ? ' ' + Access.spoken(sm) : ''), {key: 'sel' + Date.now()});
 }));
 qs('.read-access', box).forEach(b => b.addEventListener('click', () => { const i = Number(b.dataset.i); speak(Access.spoken(state.summaries[i], 'Option ' + (i + 1) + ', ' + state.routes[i].label, {full: true}), true); }));
 $('retry-route')?.addEventListener('click', planRoutes);
 renderDetails();
}

/** Why the suggested route is suggested (only what the route data supports), and how the routes differ. */
function whyAndCompare(rec) {
 const routes = state.routes; if (!routes.length || routes[0].illustrative) return {why: '', compare: ''};
 const metrics = state.summaries.map(sm => sm && !sm.loading ? sm.metrics : null);
 const ex = P8.explain(routes, metrics, rec, state.prefs), lines = [];
 if (ex.same) lines.push(routes[0].sameAs ? 'Both route profiles chose the same path, so there’s one route.' : '');
 else lines.push(P8.reasonText(ex, {journey: Object.keys(state.override).filter(k => state.override[k]), routePrefs: routePrefsOn()}));
 ex.unmet.forEach(u => lines.push(u.text));
 const text = lines.filter(Boolean);
 const why = text.length ? '<p class="route-why small" id="route-why">' + text.map(esc).join(' ') + '</p>' : '';
 if (routes.length < 2) return {why, compare: ''};
 const rows = P8.compareRows(routes, metrics, {time: fmtTime, dist: fmtDist});
 const facts = [['Time', 'duration'], ['Distance', 'distance'], ['Stairs', 'stairs'], ['Lifts', 'lifts'], ['Road crossings', 'crossings'],
  ['Along roads, no mapped footway', 'roadside'], ['Underground or indoor', 'underpass'], ['Unpaved or compacted', 'surface']];
 // Only what differs goes in the table; what's the same is one line, so the comparison adds to the cards rather than repeating them.
 const differ = facts.filter(([, k]) => new Set(rows.map(r => r[k])).size > 1), same = facts.filter(([, k]) => new Set(rows.map(r => r[k])).size === 1);
 const table = differ.length ? '<div class="compare-scroll" tabindex="0" role="region" aria-label="How the routes differ (table; may scroll sideways)"><table class="compare-table"><caption class="visually-hidden">How the routes differ, from map data</caption><thead><tr><th scope="col"><span class="visually-hidden">Fact</span></th>' +
  rows.map((r, i) => '<th scope="col">' + esc(r.label) + (i === rec ? ' <span class="tag">Suggested</span>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
  differ.map(([label, k]) => '<tr><th scope="row">' + esc(label) + '</th>' + rows.map(r => '<td>' + esc(r[k]) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="small">The routes don’t differ on anything map data records.</p>';
 const sameLine = same.length ? '<p class="small"><strong>Same on both:</strong> ' + same.map(([label, k]) => esc(label.toLowerCase()) + ' (' + esc(rows[0][k].toLowerCase()) + ')').join(', ') + '.</p>' : '';
 return {why, compare: '<details class="compare" id="compare-routes"' + (compareOpen ? ' open' : '') + '><summary>How the routes differ</summary>' + table + sameLine +
  '<p class="small muted">From map data, not verified. Not known for any route: ' + esc(rows[0].unknown.toLowerCase()) + '.</p></details>'};
}
let compareOpen = false;
document.addEventListener('toggle', e => { if (e.target.id === 'compare-routes') compareOpen = e.target.open; }, true);

/* Station exits: official LTA exit locations; choose one as the precise start or arrival point. */
async function detectStation(which) {
 const p = state[which]; if (!p || p.station) return;
 if (!/\b(MRT|LRT)\b|station/i.test(p.name)) return;
 const near = await P.nearbyStations(p, 300);
 const word = p.name.toLowerCase().split(/[\s,]+/)[0];
 const st = near.find(s => s.name.toLowerCase().startsWith(word)) || (near.length === 1 ? near[0] : null);
 if (st && state[which] === p) { p.station = st.name; renderEntrances(); }
}
async function renderEntrances() { // returns a promise: callers that move focus wait for the new markup
 const box = $('entrances'), parts = [];
 let data = null; try { data = await P.loadExits(); } catch { data = null; }
 for (const which of ['start', 'end']) {
  const p = state[which]; if (!data || !p || !p.station) continue;
  const st = data.byName.get(p.station.toLowerCase()); if (!st) continue;
  const other = state[which === 'start' ? 'end' : 'start'];
  const exits = st.exits.map(e => ({...e, d: other ? P.metresApprox(e, other) : null}));
  if (other) exits.sort((a, b) => a.d - b.d);
  const btn = e => '<button type="button" class="chip" data-exit-which="' + which + '" data-exit="' + esc(e.exit) + '" aria-pressed="' + (p.exit === e.exit) + '">' + esc(e.exit) +
   (e.d != null ? '<small> · ' + esc(fmtDist(e.d)) + '</small>' : '') + '</button>';
  // Collapsed to the current choice; "Change exit" opens the list. The station centre is the default: the nearest
  // exit is never chosen for you, because exit lifts and step-free access aren't in open data.
  const open = exitOpen[which], chosen = p.exit || 'Station centre';
  const mem = exitMemory[which], reset = mem && mem.exit && mem.station !== st.name ? 'Exit choice reset to the station centre because the station changed.' : '';
  exitMemory[which] = {station: st.name, exit: p.exit || ''};
  parts.push('<div class="exit-group" role="group" aria-labelledby="exits-' + which + '"><p class="exit-title" id="exits-' + which + '">' + (which === 'start' ? 'Leaving from ' : 'Arriving at ') + '<strong>' + esc(st.name) + '</strong></p>' +
   '<div class="exit-current"><p>Selected: <strong id="exit-chosen-' + which + '">' + esc(chosen) + '</strong></p><button type="button" class="btn btn-sm" data-exit-toggle="' + which + '" aria-expanded="' + !!open + '" aria-controls="exit-list-' + which + '" aria-describedby="exits-' + which + ' exit-chosen-' + which + '">' + (open ? 'Close' : 'Change exit') + '</button></div>' +
   (reset ? '<p class="small exit-reset" role="status">' + esc(reset) + '</p>' : '') +
   '<div class="exit-list" id="exit-list-' + which + '"' + (open ? '' : ' hidden') + '><p class="small muted">' + (other ? 'Nearest first, by straight-line distance ' + (which === 'start' ? 'to your destination' : 'from your start') + ', not walking distance. ' : '') +
    'Official LTA exit locations (updated ' + esc(data.meta.updated) + '). Lift or step-free access at each exit isn’t in open data: check station signs or ask staff.</p><div class="chips">' +
   '<button type="button" class="chip" data-exit-which="' + which + '" data-exit="" aria-pressed="' + !p.exit + '">Station centre</button>' + exits.slice(0, 6).map(btn).join('') + '</div>' +
   (exits.length > 6 ? '<details class="more-exits"><summary>All ' + exits.length + ' exits</summary><div class="chips">' + exits.slice(6).map(btn).join('') + '</div></details>' : '') + '</div></div>');
 }
 box.classList.toggle('hidden', !parts.length);
 $('rec-exit').classList.toggle('hidden', !parts.length);
 if (!parts.length) { box.innerHTML = ''; drawExits(); return; }
 // One short source line; the update date, distances and what isn't known are in each station's exit list.
 box.innerHTML = '<h3 class="h3" id="entrances-heading">Station exits</h3><p class="small muted exit-source">' + confBadge('verified') + ' Exit locations from LTA. Lift or step-free access at exits isn’t in open data.</p>' + parts.join('');
 qs('[data-exit-which]', box).forEach(b => b.addEventListener('click', () => { exitOpen[b.dataset.exitWhich] = false; exitReturn = b.dataset.exitWhich; chooseExit(b.dataset.exitWhich, b.dataset.exit); }));
 qs('[data-exit-toggle]', box).forEach(b => b.addEventListener('click', () => {
  const w = b.dataset.exitToggle; exitOpen[w] = !exitOpen[w]; renderEntrances().then(() => {
   const t = box.querySelector('[data-exit-toggle="' + w + '"]'), list = $('exit-list-' + w);
   if (exitOpen[w]) (list.querySelector('[aria-pressed=true]') || list.querySelector('button')).focus(); else t.focus();
  });
 }));
 qs('.exit-list', box).forEach(l => l.addEventListener('keydown', e => { if (e.key === 'Escape') { const w = l.id.replace('exit-list-', ''); exitOpen[w] = false; renderEntrances().then(() => box.querySelector('[data-exit-toggle="' + w + '"]').focus()); } }));
 // After choosing an exit, focus goes back to "Change exit" for that station, with the new choice read out.
 if (exitReturn) { const t = box.querySelector('[data-exit-toggle="' + exitReturn + '"]'); exitReturn = null; if (t) t.focus({preventScroll: true}); }
 drawExits();
}
const exitOpen = {start: false, end: false}, exitMemory = {start: null, end: null};
let exitReturn = null;
async function chooseExit(which, exitName) {
 const cur = state[which]; if (!cur) return;
 const base = cur.base || cur, data = await P.loadExits();
 const st = data.byName.get(base.station.toLowerCase());
 const e = exitName && st.exits.find(x => x.exit === exitName);
 state[which] = e ? {name: st.name + ', ' + e.exit, address: 'Official LTA exit location', lat: e.lat, lng: e.lng, station: st.name, exit: e.exit, base} : {...base};
 $(which + '-search').value = state[which].name;
 state.exclude = [];
 drawMarkers(); renderEntrances(); updateSummary();
 const msg = e ? (which === 'start' ? 'Starting from ' : 'Arriving at ') + st.name + ' ' + e.exit + '. Lift or step-free access at this exit isn’t in open data.' : 'Using the station centre.';
 $('address-status').textContent = msg; voiceOnly(msg);
 if (state.start && state.end) planRoutes();
}

/* "Something changed?" — avoid a specific lift, stair or crossing on the route and look for another way. */
const AVOID_LABEL = {elevator: 'Lift', stairs: 'Stairs', escalator: 'Escalator', crossing: 'Crossing'};
/** Look for routes that avoid one lift, stair, escalator or crossing in the selected route's directions. */
function avoidStep(stepIndex, {quiet = false} = {}) {
 const r = state.routes[state.selected], s = r && r.steps[stepIndex];
 if (!s || !AVOID_LABEL[s.kind] || s.shape_index == null) return Promise.resolve(false);
 const pt = r.geometry[Math.min(s.shape_index + 1, r.geometry.length - 1)];
 state.exclude.push({lat: pt[0], lng: pt[1]});
 if (!quiet) notify('Looking for routes that avoid that ' + AVOID_LABEL[s.kind].toLowerCase() + '. Pathway can’t confirm the new route is accessible.', {key: 'avoid' + Date.now()});
 return planRoutes({quiet}).then(() => true);
}
function renderAvoid() {
 const r = state.routes[state.selected], list = $('avoid-list'), LABEL = AVOID_LABEL;
 const items = r && !r.illustrative ? r.steps.map((s, i) => ({s, i})).filter(({s}) => LABEL[s.kind] && s.shape_index != null) : [];
 list.innerHTML = (state.exclude.length ? '<p class="small">Avoiding ' + plural(state.exclude.length, 'point', 'points') + '. <button type="button" class="btn" id="clear-avoid">Stop avoiding</button></p>' : '') +
  (items.length ? '<p class="small muted">If a lift is out of service or a way is blocked, choose it to look for routes that avoid it. Pathway can’t confirm the new route is accessible.</p><div class="chips">' +
   items.map(({s, i}) => '<button type="button" class="chip" data-avoid="' + i + '">Avoid ' + esc(LABEL[s.kind].toLowerCase()) + ' (step ' + (i + 1) + ')</button>').join('') + '</div>' :
   '<p class="small muted">No lifts, stairs or crossings listed in the directions for this route.</p>');
 qs('[data-avoid]', list).forEach(b => b.addEventListener('click', () => avoidStep(Number(b.dataset.avoid))));
 $('clear-avoid')?.addEventListener('click', () => { state.exclude = []; planRoutes(); });
}
function renderCta() {
 const ready = state.routes.length && !state.routes[state.selected]?.illustrative;
 $('plan').classList.toggle('hidden', !!ready); $('cta-start').classList.toggle('hidden', !ready);
 $('cta-start').disabled = guide.active;
 // Nothing to plan until both places are chosen; keeps the collapsed sheet clean.
 $('plan').parentElement.classList.toggle('hidden', !ready && !(state.start && state.end));
 $('safety').classList.toggle('hidden', !state.routes.length); // the verification note belongs with a route
}
function renderDetails() {
 renderCta();
 const r = state.routes[state.selected];
 const simple = !!state.prefs.simple; $('steps').classList.toggle('simple', simple); $('planner').classList.toggle('simple', simple);
 if (!r) { $('details-title').textContent = 'Walking directions'; $('route-detail').textContent = 'Choose a start and destination to see step-by-step directions.'; $('steps').innerHTML = ''; $('steps-summary').textContent = 'Show steps'; return; }
 $('details-title').textContent = r.illustrative ? 'No directions available' : 'Directions: ' + r.label;
 $('route-detail').textContent = r.illustrative ? 'The dashed line only connects the two points. It is not a path you can follow.' :
  fmtTime(r.duration_s) + ' · ' + fmtDist(r.distance_m) + '. ' + r.evidence;
 const KIND = {stairs: 'Stairs', elevator: 'Lift', escalator: 'Escalator', crossing: 'Crossing'};
 $('steps-summary').textContent = r.illustrative ? 'No steps' : 'Show all ' + plural(r.steps.length, 'step', 'steps');
 $('steps').innerHTML = r.steps.map((s, i) => '<li data-step="' + i + '"><span>' + esc(simple ? (s.short || s.instruction) : s.instruction) +
  (KIND[s.kind] ? '<span class="kind ' + s.kind + '">' + KIND[s.kind] + '</span>' : '') + '</span><span class="dist">' + (s.distance_m ? esc(fmtDist(s.distance_m)) : '') + '</span></li>').join('');
 renderPreview();
}
/* Journey Preview ("Before you go"): what to know before leaving, in three levels.
 * 1. The trip and the selected route. 2. What map data records, where the route ends and what isn't known, each with a
 * confidence label. 3. Arrival details, exits, directions and sources, behind one disclosure.
 * Built by arrival.js from the same route, summary and arrival data that the route cards, Ask Pathway and audio mode use. */
function currentPreview() {
 const r = state.routes[state.selected];
 if (!Arrival) return null;
 return Arrival.preview({start: state.start, end: state.end, route: r, summary: state.summaries[state.selected], arrival: r ? arrivalInfo() : null, otherCount: Math.max(0, state.routes.length - 1)});
}
function renderPreview() {
 const box = $('journey-overview'), pv = currentPreview();
 box.classList.toggle('hidden', !pv);
 if (!pv) { for (const id of ['preview-body', 'preview-detail']) { $(id).innerHTML = ''; delete $(id).dataset.html; } return; }
 const ar = arrivalInfo(), sm = state.summaries[state.selected], r = state.routes[state.selected];
 const row = (conf, label, text) => '<li>' + confBadge(conf) + '<span><strong>' + esc(label) + '</strong> ' + esc(text) + '</span></li>';
 const setHTML = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; return true; } return false; }; // keep focus when nothing changed
 setHTML($('preview-body'),
  '<p class="preview-trip"><span class="pt-place">' + esc(pv.trip.from) + '</span> <span class="pt-to">to</span> <span class="pt-place">' + esc(pv.trip.to) + '</span></p>' +
  '<p class="preview-route">' + esc(pv.route.label) + ' · ' + esc(pv.route.time) + ' · ' + esc(pv.route.dist) + '</p>' +
  '<ul class="access-list preview-facts">' +
  row(pv.recorded.confidence, pv.recorded.prefix, pv.recorded.text.slice(pv.recorded.prefix.length + 1)) +
  (pv.arrival ? row(pv.arrival.confidence, 'Arrival:', pv.arrival.text) : '') +
  (pv.reports ? row('report', 'Reports:', pv.reports.text + '.') : '') +
  row('unknown', 'Not known:', pv.unknown.items.join(', ') + '.') + '</ul>');
 const dd = (label, html) => '<div><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>';
 const start = Arrival.startNote(r, state.start), station = (state.start && state.start.station) || (state.end && state.end.station);
 if (!setHTML($('preview-detail'), (ar ? '<h4 class="h4" id="arrival-heading" tabindex="-1">Arrival details</h4><dl class="arrival-dl">' +
  dd('Destination', esc(ar.name) + (ar.address && ar.address !== ar.name ? '<span class="muted">, ' + esc(ar.address) + '</span>' : '')) +
  dd(ar.point.label, confBadge(ar.point.confidence) + ' ' + esc(ar.point.text)) +
  dd('Route ends', esc(ar.sentence)) +
  dd('Entrance', confBadge('unknown') + ' ' + esc(ar.entrance.text)) +
  dd('Sources', esc(ar.point.source) + '. Route end: Valhalla routing (FOSSGIS) on OpenStreetMap data.') + '</dl>' : '') +
  (start ? '<p class="small muted">' + esc(start) + '</p>' : '') +
  (station ? '<p class="small">' + (state.start && state.start.exit ? 'Leaving from ' + esc(state.start.name) + '. ' : '') + (state.end && state.end.exit ? 'Arriving at ' + esc(state.end.name) + '. ' : '') +
   'Exit locations are official LTA data; lift and step-free access at exits aren’t.</p><div class="btn-row"><button type="button" class="btn" id="preview-exits">Choose a station exit</button></div>' : '') +
  '<h4 class="h4">Directions</h4><div class="btn-row"><button type="button" class="btn" id="preview-steps">Show all ' + esc(plural(r.steps.length, 'step', 'steps')) + '</button>' +
  '<button type="button" class="btn" id="preview-read-full"><svg class="icon" aria-hidden="true"><use href="#i-speaker"/></svg>Read full details aloud</button></div>' +
  '<h4 class="h4">Sources and limits</h4><ul class="plain small preview-sources">' +
  '<li>Route: ' + esc(sm && !sm.loading ? sm.source : 'Valhalla routing (FOSSGIS) on OpenStreetMap data') + '.</li>' +
  '<li>The gap between the route end and a map point is a straight line between two coordinates, not a walking distance. Nothing is routed along it.</li>' +
  '<li>Entrances: no entrance dataset is connected. OpenStreetMap entrance tags are community-mapped and their coverage in Singapore hasn’t been checked, so Pathway doesn’t use them yet.</li>' +
  '<li>GPS is approximate. Nothing here has been checked on site.</li></ul>')) return;
 $('preview-exits')?.addEventListener('click', () => $('rec-exit').click());
 $('preview-steps').addEventListener('click', () => { $('steps-more').open = true; if (!state.audioMode) setSheet('full'); const h = $('details-title'); h.setAttribute('tabindex', '-1'); h.scrollIntoView({block: 'start'}); h.focus({preventScroll: true}); });
 $('preview-read-full').addEventListener('click', () => {
  const i = state.selected, s2 = state.summaries[i];
  speak(s2 && !s2.loading ? Access.spoken(s2, state.routes[i].label, {full: true}) : Arrival.spokenPreview(currentPreview(), arrivalInfo()), true);
 });
}
$('preview-read').addEventListener('click', () => speak(Arrival.spokenPreview(currentPreview(), arrivalInfo()), true));
/** Open Arrival details in the preview and move focus to them (from guidance, Ask Pathway or the arrival notice). */
function showArrivalDetails() {
 changePage('planner', false); if (!state.audioMode) setSheet('full');
 $('preview-more').open = true;
 const h = $('arrival-heading') || $('preview-heading'); h.setAttribute('tabindex', '-1'); h.scrollIntoView({block: 'start'}); h.focus({preventScroll: true});
}
$('read-summary').addEventListener('click', () => {
 const r = state.routes[state.selected];
 if (!r) return speak('No route loaded yet. Choose a start and a destination.', true);
 speak(A.routeSummary(r) + ' Accessibility is not verified. ' + r.steps.map((s, i) => 'Step ' + (i + 1) + '. ' + A.stepText(s, !!state.prefs.simple)).join(' '), true);
});

/* ------------------------------------------------------------ journey guidance (GPS + audio) */
let watchId = null, lastGPS = null, staleTimer = null;
const GPS_STALE = 30000; // no new fix for this long: the last position isn't used to judge progress or arrival
const gpsStale = () => !!(lastGPS && guide.active && Date.now() - lastGPS.t > GPS_STALE);
function refreshJourneyRoute() {
 const r = state.routes[state.selected], old = guide.tracker;
 if (old && old.route !== r) speaker.discardGuidance(); // instructions for the previous route are out of date
 const ar = r && arrivalInfo();
 // A switch or reroute that still ends in the same place keeps what was already announced, so arrival isn't repeated.
 const sameEnd = old && guide.active && r && r.geometry && r.geometry.length > 1 && A.metres([old.end().lat, old.end().lng], r.geometry[r.geometry.length - 1]) < 15;
 guide.tracker = r && !r.illustrative && r.geometry.length > 1 ? new A.GuidanceTracker(r, {simple: !!state.prefs.simple, arrival: ar && {name: state.end.name, gap: ar.gap, mention: ar.mention, kind: ar.point.kind}, announced: sameEnd ? old.once : null}) : null;
 guide.last = null;
 updateSummary(); updateJourney();
}
function updateSummary() {
 const r = state.routes[state.selected];
 $('sum-from').textContent = state.start ? state.start.name : 'Not chosen';
 $('sum-to').textContent = state.end ? state.end.name : 'Not chosen';
 $('sum-route').textContent = r ? (r.illustrative ? 'No walking route available' : r.label + ', about ' + fmtTime(r.duration_s) + ', ' + fmtDist(r.distance_m)) : 'None yet';
 const sm = state.summaries[state.selected];
 $('sum-access').textContent = !r || r.illustrative ? '—' : !sm || sm.loading ? 'Checking…' : sm.headline.map(Access.chip).filter(Boolean).join(' · ') + ' (map data; not verified)';
 renderPreview();
}
function highlightStep(i) { qs('#steps li').forEach(li => li.classList.toggle('current', Number(li.dataset.step) === i)); }
function updateJourney() {
 const badge = $('journey-badge'), t = guide.tracker;
 if (app.classList.contains('guiding') !== guide.active) app.classList.remove('show-planning');
 app.classList.toggle('guiding', guide.active); // live guidance details (progress, controls, GPS) show only while guiding, or always in audio mode
 const set = (label, text, pct = 0, tone = '') => {
  badge.textContent = label; badge.className = 'flag ' + tone; $('journey-message').textContent = text;
  $('journey-progress').setAttribute('aria-valuenow', String(Math.round(pct))); $('journey-fill').style.width = pct + '%';
 };
 $('guide-start').disabled = guide.active; $('guide-stop').disabled = !guide.active; $('guide-pause').disabled = !guide.active; $('cta-start').disabled = guide.active;
 $('journey-recalculate').disabled = !(lastGPS && state.end);
 if (!t) {
  $('latest-instruction').textContent = state.routes[0]?.illustrative ? 'No walking route is available right now. Try again in a moment.' : 'Choose a start and destination to hear the route.';
  $('journey-distance').textContent = 'To route end: —'; $('journey-accuracy').textContent = 'GPS accuracy: —'; $('arrival-now').hidden = true;
  return set('NOT STARTED', 'Load a walking route, then choose Start guidance.');
 }
 if (!lastGPS || (!guide.active && watchId === null && !lastGPS)) {
  $('latest-instruction').textContent = A.lead('First', t.firstInstruction());
  $('journey-distance').textContent = 'To route end: ' + fmtDist(t.length); $('journey-accuracy').textContent = 'GPS accuracy: —'; $('arrival-now').hidden = true; $('journey-message').hidden = false;
  return set(guide.active ? 'WAITING FOR GPS' : 'NOT STARTED', guide.active ? 'Waiting for your position. This can take a little while outdoors.' : 'Choose Start guidance to follow your approximate progress with GPS.');
 }
 if (gpsStale()) {
  // Signal lost: don't judge progress or arrival from an old position. Arrival needs fresh fixes again.
  t.signalLost(); guide.last = {status: 'stale', stale: true, remaining: null, accuracy: lastGPS.accuracy, age: Math.round((Date.now() - lastGPS.t) / 1000)};
  $('arrival-now').hidden = true; $('journey-message').hidden = false;
  $('latest-instruction').textContent = 'Waiting for a new GPS position.';
  $('journey-distance').textContent = 'To route end: —'; $('journey-accuracy').textContent = 'GPS accuracy: no recent fix';
  return set('WAITING FOR GPS', lastGPS.t < (guide.startedAt || 0) ? 'Waiting for your position. This can take a little while outdoors.'
   : 'No GPS update for about ' + guide.last.age + ' seconds, so your last position may be out of date. Pathway isn’t judging your progress until GPS returns.');
 }
 const v = t.evaluate(lastGPS); guide.last = guide.active ? v : null;
 $('latest-instruction').textContent = v.latest;
 $('journey-distance').textContent = 'To route end: about ' + fmtDist(v.remaining);
 $('journey-accuracy').textContent = 'GPS accuracy: ±' + Math.round(v.accuracy) + ' m';
 set(v.badge, v.message, v.pct, v.tone);
 // Near the end: the destination, what's left of the mapped route and what isn't known, with a way to the details.
 // Shown as text only: the change itself is announced once by the tracker's events below.
 const nearEnd = guide.active && (v.status === 'approaching' || v.status === 'arrived'), ar = nearEnd && arrivalInfo();
 $('arrival-now').hidden = !nearEnd; $('journey-message').hidden = nearEnd;
 if (nearEnd) $('arrival-now-text').innerHTML = '<strong>' + esc(state.end ? state.end.name : 'Destination') + '.</strong> ' + esc(v.message) +
  (v.status === 'approaching' && ar && ar.mention ? ' ' + esc('The route ends about ' + ar.gapRounded + ' m short of ' + (ar.point.kind === 'exit' ? 'the exit location' : ar.point.kind === 'station' ? 'the station centre' : 'the destination’s map point') + ', in a straight line.') : '');
 if (!guide.active) return;
 highlightStep(v.stepIdx);
 for (const e of v.events) {
  if (e.key === 'off') $('recovery').open = true; // offer recovery options when the person may be off route
  notify(e.text, {priority: e.priority || 'normal', key: e.key, group: e.key.replace(/\d+$/, ''), guidance: true}); if (e.vibrate) buzz(e.vibrate);
 }
}
function gpsUpdate(p) {
 const lat = p.coords.latitude, lng = p.coords.longitude; if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
 // t is when this page received the reading (device timestamps aren't always on the page's clock); the same reading
 // delivered again (a cached fix, the map-load replay) keeps its time, so it isn't counted as a new one.
 const ts = Number.isFinite(p.timestamp) ? p.timestamp : null, same = lastGPS && ts != null && ts === lastGPS.ts && lat === lastGPS.lat && lng === lastGPS.lng;
 lastGPS = {lat, lng, accuracy: Math.round(p.coords.accuracy || 0), ts, t: same ? lastGPS.t : Date.now()}; guide.waitingAnnounced = false;
 if (map) {
  if (!gpsMarker) { const el = document.createElement('div'); el.className = 'gps-dot'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Your approximate location'); gpsMarker = new maplibregl.Marker({element: el}); }
  gpsMarker.setLngLat([lng, lat]).addTo(map);
  if (guide.active) map.easeTo({center: [lng, lat], duration: reducedMotion ? 0 : 400});
 }
 $('gps-status').textContent = (guide.active ? 'GPS on' : 'Last GPS fix') + ' · accuracy ±' + lastGPS.accuracy + ' m. Location is never stored or sent anywhere.';
 updateJourney();
}
async function keepAwake(on) {
 try {
  if (on && state.prefs.wake !== false && 'wakeLock' in navigator) guide.wake = await navigator.wakeLock.request('screen');
  else if (!on && guide.wake) { await guide.wake.release(); guide.wake = null; }
 } catch { guide.wake = null; }
}
function watchGPS() {
 watchId = navigator.geolocation.watchPosition(gpsUpdate, err => {
  const msg = gpsErrorText(err);
  $('gps-status').textContent = msg;
  // Only a refused permission ends guidance; "unavailable" and "timeout" are often temporary (indoors, under cover).
  if (err && err.code !== 1) { if (!guide.waitingAnnounced) { guide.waitingAnnounced = true; notify('GPS is unavailable right now. Pathway will keep trying. ' + msg, {key: 'gps-wait', gap: 60000}); } updateJourney(); return; }
  stopGuidance('Guidance stopped. ' + msg);
 }, {enableHighAccuracy: true, maximumAge: 3000, timeout: 20000});
}
function setFollowButton(on) { const f = $('follow-gps'); f.setAttribute('aria-pressed', String(on)); f.setAttribute('aria-label', on ? 'Stop guidance' : 'Start guidance and follow my location'); }
function startGuidance() {
 if (!guide.tracker) { notify('Choose a start and a destination first, then start guidance.', {force: true}); (state.start ? $('end-search') : $('start-search')).focus(); return; }
 if (!navigator.geolocation || !window.isSecureContext) { const m = gpsErrorText(null); $('gps-status').textContent = m; notify(m, {force: true, priority: 'high'}); return; }
 const r = state.routes[state.selected];
 guide.active = true; guide.paused = false; guide.waitingAnnounced = false; guide.startedAt = Date.now(); guide.tracker.reset(); setPause(false);
 const ar = arrivalInfo(); // the arrival-point limit, once, in a sentence: details stay in the preview
 // Live guidance speaks only the immediate instruction. A full route narration is a separate opt-in action.
 // Introduce GPS uncertainty briefly, then wait for fresh positions before any next maneuver.
 notify('GPS guidance started. Position is approximate; Pathway cannot verify crossings, obstacles or entrances. ' +
  A.lead('First', guide.tracker.firstInstruction()), {key: 'start' + Date.now(), interrupt: true});
 watchGPS(); keepAwake(true); setFollowButton(true);
 clearInterval(staleTimer); staleTimer = setInterval(() => { if (gpsStale() && !(guide.last && guide.last.stale)) updateJourney(); }, 5000); // notice a lost signal
 $('gps-status').textContent = 'Asking for your location…';
 updateJourney();
}
function stopGuidance(message) {
 clearInterval(staleTimer); staleTimer = null;
 if (watchId !== null) navigator.geolocation.clearWatch(watchId);
 const was = guide.active; watchId = null; guide.active = false; guide.resumeOnVisible = false; guide.paused = false;
 keepAwake(false); speaker.stop(); setFollowButton(false); setPause(false); highlightStep(-1);
 $('gps-status').textContent = message || 'GPS is off. Location is never stored.';
 if (was) notify(message || 'Guidance stopped.', {force: true, key: 'stop' + Date.now()});
 updateJourney();
}
function setPause(on) {
 guide.paused = on; const b = $('guide-pause');
 b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Paused' : 'Pause'; // name stays "Pause voice"; aria-pressed carries the state
 b.querySelector('use').setAttribute('href', on ? '#i-play' : '#i-pause');
}
$('guide-start').addEventListener('click', startGuidance);
$('rec-exit').addEventListener('click', async () => {
 app.classList.add('show-planning'); setSheet('full');
 const w = $('exit-list-end') ? 'end' : 'start'; exitOpen[w] = true; await renderEntrances();
 $('entrances').scrollIntoView({block: 'start'}); const l = $('exit-list-' + w); if (l) (l.querySelector('[aria-pressed=true]') || l.querySelector('button')).focus();
});
$('rec-compare').addEventListener('click', () => {
 if (!state.routes.length) return speak('No routes loaded yet. Choose a start and a destination.', true);
 app.classList.add('show-planning'); compareOpen = true; renderRoutes(); setSheet('half'); $('routes-heading').scrollIntoView({block: 'start'});
 const parts = state.routes.map((r, i) => A.routeSummary(r, i) + (state.summaries[i] && !state.summaries[i].loading ? ' ' + Access.spoken(state.summaries[i]) : ''));
 speak(parts.join(' ') + ' Choose an option in the route list.', true);
});
$('rec-report').addEventListener('click', () => { openModal(); if (lastGPS) $('report-pin').value = 'gps'; });
$('rec-overview').addEventListener('click', () => { $('recovery').open = false; setSheet('half'); $('journey-summary').scrollIntoView({block: 'start'}); $('journey-heading').setAttribute('tabindex', '-1'); $('journey-heading').focus(); });
$('arrival-review').addEventListener('click', showArrivalDetails);
$('cta-start').addEventListener('click', () => { startGuidance(); if (!matchMedia('(min-width: 900px)').matches) setSheet('half'); $('journey-preview').scrollIntoView({block: 'start', behavior: reducedMotion ? 'auto' : 'smooth'}); });
$('guide-stop').addEventListener('click', () => stopGuidance());
$('guide-pause').addEventListener('click', () => {
 const on = !guide.paused; setPause(on);
 if (on) { speaker.stop(); speaker.announce('Voice paused. GPS guidance continues on screen.'); }
 else speaker.say('Voice resumed.', {force: true, key: 'resume' + Date.now()});
});
$('follow-gps').addEventListener('click', () => {
 if (guide.active) return stopGuidance();
 if (!guide.tracker) { toast('Load a route first. Showing your location.'); return $('locate').click(); }
 startGuidance();
});
$('locate').addEventListener('click', async () => {
 try { const p = await getPosition(); gpsUpdate(p); if (map) map.easeTo({center: [p.coords.longitude, p.coords.latitude], zoom: 16, duration: reducedMotion ? 0 : 500}); }
 catch (e) { const t = gpsErrorText(e); $('gps-status').textContent = t; toast(t); }
});
// Browsers suspend GPS in the background: pause cleanly and resume when Pathway is visible again.
document.addEventListener('visibilitychange', () => {
 if (document.hidden && guide.active && watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; guide.resumeOnVisible = true; }
 else if (!document.hidden && guide.resumeOnVisible) { guide.resumeOnVisible = false; watchGPS(); keepAwake(true); notify('Guidance resumed. Waiting for an updated GPS position.', {key: 'resumed' + Date.now()}); }
});
$('journey-announce').addEventListener('click', () => {
 const t = guide.tracker;
 if (!t) return speak('No route loaded yet. Choose a start and a destination.', true);
 const parts = [$('latest-instruction').textContent];
 if (lastGPS && guide.active) parts.push(guide.last && guide.last.status === 'arrived' ? '' : 'About ' + A.spokenDistance(guide.last ? guide.last.remaining : t.length) + ' to the end of the mapped route.', $('journey-badge').textContent.toLowerCase() === 'low gps accuracy' ? 'GPS accuracy is low.' : '');
 else parts.push('Total distance ' + A.spokenDistance(t.length) + '.');
 if (guide.last && guide.last.status === 'arrived') parts.push($('journey-message').textContent);
 speak(parts.filter(Boolean).join(' '), true);
});
/** "Where am I?": approximate place name near the GPS position. Shown as text as well as spoken (not audio-only). */
async function whereAmI({say = true} = {}) {
 const b = $('where-am-i'); b.setAttribute('aria-busy', 'true');
 try {
  const p = await getPosition({maximumAge: 5000});
  gpsUpdate(p);
  const acc = Math.round(p.coords.accuracy || 0);
  let place = '';
  try { place = await P.reverse(p.coords.latitude, p.coords.longitude); } catch { place = ''; }
  // While guiding, also how far the end of the mapped route is (along the route), from the same position.
  const mm = guide.active && guide.tracker ? guide.tracker.measure({lat: p.coords.latitude, lng: p.coords.longitude}) : null;
  const onRoute = mm ? (mm.offBy > 35 ? ' You seem to be about ' + A.spokenDistance(mm.offBy) + ' from the route.' : ' About ' + A.spokenDistance(mm.remaining) + ' along the route to the end of the mapped route.') : '';
  const t = (place ? 'Approximately near ' + place + '. ' : 'Your position was found, but no nearby place name is available. ') + 'GPS accuracy about ' + A.spokenDistance(acc) + '.' + onRoute + ' Place names come from OpenStreetMap and may be imprecise.';
  $('gps-status').textContent = t; if (say) speak(t, true);
  return {ok: true, text: t};
 } catch (e) { const t = gpsErrorText(e); $('gps-status').textContent = t; if (say) speak(t, true); return {ok: false, text: t}; }
 finally { b.removeAttribute('aria-busy'); }
}
$('where-am-i').addEventListener('click', () => whereAmI());
$('journey-recalculate').addEventListener('click', async () => {
 if (!lastGPS || !state.end) return;
 const prev = {start: state.start, routes: state.routes, selected: state.selected, value: $('start-search').value};
 const here = {name: 'My location', address: 'GPS', lat: lastGPS.lat, lng: lastGPS.lng, gps: true};
 if (!inSG(here)) return toast('Your location appears to be outside Singapore.');
 $('journey-recalculate').disabled = true;
 try {
  const data = await P.compareRoutes(here, state.end, {preferLifts: !!state.prefs.lifts});
  const profile = state.routes[state.selected]?.profile;
  state.start = here; $('start-search').value = here.name; state.routes = mergeSamePath(data.routes);
  state.selected = Math.max(0, state.routes.findIndex(r => r.profile === profile));
  drawMarkers(); refreshJourneyRoute(); renderRoutes(); drawRoutes();
  toast('Rerouted from your location. Accessibility is still unverified.', true);
  notify('Rerouted from your location. ' + A.routeBrief(state.routes[state.selected]) + ' ' + A.lead('First', guide.tracker.firstInstruction()), {key: 'reroute' + Date.now(), interrupt: true});
 } catch (e) { Object.assign(state, {start: prev.start, routes: prev.routes, selected: prev.selected}); $('start-search').value = prev.value; toast('Rerouting failed: ' + e.message, true); notify('Rerouting failed. ' + e.message, {priority: 'high', key: 'reroute-fail'}); }
 finally { updateJourney(); }
});

/* ------------------------------------------------------------ audio mode + voice settings */
function setAudioMode(on, {announce = true} = {}) {
 state.audioMode = on; save(); if (on) $('steps-more').open = true;
 app.classList.toggle('audio-mode', on); app.classList.remove('map-visible');
 $('audio-mode').setAttribute('aria-pressed', String(on));
 syncVoiceSettings();
 if (on) { setSheet('full'); if (announce) notify('Audio mode on. The map is hidden. Search for a start and destination, then choose Start guidance.', {key: 'am' + Date.now()}); }
 else { ensureMap(); setSheet(state.routes.length ? 'half' : 'peek'); if (map) setTimeout(() => map.resize(), 60); if (announce) speaker.announce('Audio mode off. Map view restored.'); }
}
$('audio-mode').addEventListener('click', () => setAudioMode(!state.audioMode));
$('show-map').addEventListener('click', () => {
 const on = !app.classList.contains('map-visible'); app.classList.toggle('map-visible', on);
 $('show-map').lastChild.textContent = on ? 'Hide map' : 'Show map';
 if (on) { ensureMap(); if (map) setTimeout(() => { map.resize(); fitView(); }, 60); }
});
function syncVoiceSettings() {
 $('set-auto').checked = !!autoSpeak();
 $('set-target-' + ((state.prefs.voiceTarget || 'voice') === 'voice' ? 'voice' : 'sr')).checked = true;
 const rates = [...$('set-rate').options].map(o => Number(o.value)), rate = Number(state.prefs.rate || 1);
 $('set-rate').value = String(rates.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a))); // an older saved speed: the nearest
 $('set-vibrate').checked = !!state.prefs.vibrate; $('set-wake').checked = state.prefs.wake !== false;
 if (!synth) { $('set-target-voice').disabled = true; $('set-target-sr').checked = true; }
 loadVoices(); voiceNote();
}
/* Voice choice. Saved as 'auto', 'default' or {uri, name, lang}; only voices on this device now are listed. */
const deviceLangs = () => (navigator.languages && navigator.languages.length ? [...navigator.languages] : [navigator.language || 'en-SG']);
const voiceName = v => (/english/i.test(v.name) ? v.name : v.name + ', ' + A.langLabel(v.lang));
function loadVoices() {
 let list = []; try { list = synth ? synth.getVoices() || [] : []; } catch {}
 voices.list = list; voices.ranked = A.rankVoices(list, deviceLangs());
 voices.res = A.resolveVoice(list, state.prefs.voice || 'auto', deviceLangs());
 const sig = voices.ranked.map(v => v.voiceURI + '|' + v.lang).join(',') + '#' + list.length + JSON.stringify(state.prefs.voice || 'auto');
 if (sig === voices.sig) return; voices.sig = sig;
 const sel = $('set-voice'), opt = (v, t) => '<option value="' + esc(v) + '">' + esc(t) + '</option>';
 const auto = A.resolveVoice(list, 'auto', deviceLangs()).voice, sg = v => /^en[-_]sg$/i.test(v.lang);
 const group = (label, vs) => (vs.length ? '<optgroup label="' + label + '">' + vs.map(v => opt('v' + voices.ranked.indexOf(v), voiceName(v))).join('') + '</optgroup>' : '');
 sel.innerHTML = opt('auto', 'Automatic' + (auto ? ': ' + auto.name : ' (device chooses)')) + opt('default', 'Device default') +
  group('Singapore English', voices.ranked.filter(sg)) + group('Other English', voices.ranked.filter(v => !sg(v)));
 const r = voices.res; sel.value = r.mode === 'chosen' ? 'v' + voices.ranked.indexOf(r.voice) : r.mode === 'default' ? 'default' : 'auto';
 voiceNote();
}
/** What the voice setting is doing now, as the select's description (read when it's focused, not announced on change). */
function voiceNote() {
 const sr = (state.prefs.voiceTarget || 'voice') !== 'voice', r = voices.res, off = !synth || sr;
 ['set-voice', 'set-rate', 'voice-preview'].forEach(id => { $(id).disabled = off; });
 $('voice-stop').disabled = !synth;
 $('voice-note').textContent = !synth ? 'This browser can’t speak, so updates go to your screen reader instead.'
  : sr ? 'Your screen reader uses its own voice and speed. Change them in its settings (VoiceOver or TalkBack).'
  : voices.error ? 'The chosen voice couldn’t be used just now, so the device’s own voice was used instead.'
  : r.mode === 'fallback' ? 'Your saved voice, ' + r.missing + ', isn’t on this device now, so Pathway is using ' + (r.voice ? r.voice.name : 'the device’s voice') + '. It will use ' + r.missing + ' again if it comes back.'
  : !voices.list.length ? 'This browser hasn’t listed its voices yet, so the device chooses.'
  : !voices.ranked.length ? 'No English voice on this device was found, so the device chooses. Online voices aren’t offered, because they send what’s spoken to the browser maker.'
  : 'Voices come from this device, so the list differs between phones and browsers.';
}
if (synth) { // the list can arrive late, and Safari doesn't always say when
 if (synth.addEventListener) synth.addEventListener('voiceschanged', loadVoices); else synth.onvoiceschanged = loadVoices;
 [300, 1000, 3000].forEach(t => setTimeout(loadVoices, t));
}
const VOICE_SAMPLE = 'This is how Pathway’s guidance will sound. In about 40 metres, turn left onto Orchard Road. Map data shows a lift. Pathway doesn’t know whether it is working.';
$('set-voice').addEventListener('change', e => {
 const v = e.target.value, chosen = /^v\d+$/.test(v) && voices.ranked[Number(v.slice(1))];
 setPref('voice', chosen ? {uri: chosen.voiceURI, name: chosen.name, lang: chosen.lang} : v === 'default' ? 'default' : 'auto');
 voices.error = false; loadVoices(); voiceNote(); // used from the next sentence; Preview plays it
});
$('voice-preview').addEventListener('click', () => speaker.say(VOICE_SAMPLE, {force: true, priority: 'low', key: 'preview' + Date.now()}));
$('voice-stop').addEventListener('click', () => speaker.stop());
$('set-auto').addEventListener('change', e => { togglePref('spoken', e.target.checked); });
qs('[name=voice-target]').forEach(r => r.addEventListener('change', () => { setPref('voiceTarget', r.value); speaker.stop(); voiceNote(); }));
// No sample on change: it would talk over a screen reader while someone moves through the options. Preview plays it.
$('set-rate').addEventListener('change', e => { setPref('rate', Number(e.target.value)); });
$('set-vibrate').addEventListener('change', e => { togglePref('vibrate', e.target.checked); if (e.target.checked) buzz(60); });
$('set-wake').addEventListener('change', e => { setPref('wake', e.target.checked); if (guide.active) keepAwake(e.target.checked); });

/* ------------------------------------------------------------ experimental: read a sign (on-device OCR) */
let visionLib = null, visionRun = 0;
function loadVision() {
 if (window.PathwayVision) return Promise.resolve();
 return visionLib || (visionLib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vision.js'; s.onload = res; s.onerror = () => { visionLib = null; rej(Error('The camera reader could not be downloaded.')); }; document.head.appendChild(s); }));
}
$('vision-take').addEventListener('click', () => { $('vision-input').value = ''; $('vision-input').click(); });
$('vision-cancel').addEventListener('click', async () => {
 visionRun++; $('vision-cancel').hidden = true; $('vision-take').disabled = false;
 if (window.PathwayVision) await PathwayVision.stop();
 $('vision-status').textContent = 'Stopped. Nothing was saved.';
});
$('vision-input').addEventListener('change', async e => {
 const file = e.target.files && e.target.files[0]; e.target.value = '';
 if (!file) return;
 const run = ++visionRun, status = $('vision-status'), out = $('vision-result');
 $('vision-take').disabled = true; $('vision-cancel').hidden = false; out.hidden = true;
 status.textContent = 'Reading text on this device…';
 let lastPct = -1;
 const progress = m => {
  if (run !== visionRun || !m || typeof m.progress !== 'number') return;
  const pct = Math.floor(m.progress * 4) * 25; // announce in 25% steps only
  if (pct === lastPct) return; lastPct = pct;
  status.textContent = (/recogniz/.test(m.status) ? 'Reading text' : 'Preparing the text reader (first use downloads about 6 MB)') + '… ' + pct + '%';
 };
 try {
  await loadVision();
  // A stalled download or an engine error inside the worker must never leave the person waiting forever.
  const r = await Promise.race([PathwayVision.readText(file, progress), new Promise((_, rej) => setTimeout(() => rej(Error('Reading took too long.')), 120000))]);
  if (run !== visionRun) return;
  const msg = r.text ? 'Text found. This may be incomplete or wrong: ' + r.text + (r.confidence < 60 ? '. Low confidence; try again closer, steadier, or with more light.' : '.')
   : 'No readable text found. Try moving closer, holding the phone steady, and making sure there is enough light.';
  out.textContent = msg; out.hidden = false; status.textContent = 'Done. The photo was not saved.';
  out.focus(); speak(msg, true);
 } catch (err) {
  if (run !== visionRun) return;
  status.textContent = 'The text reader isn’t available: ' + (err.message || 'unknown error') + ' It needs a recent browser with WebAssembly SIMD (for example iOS 16.4+ or Chrome 91+).';
 } finally { if (run === visionRun) { $('vision-take').disabled = false; $('vision-cancel').hidden = true; } }
});
addEventListener('pagehide', () => { if (window.PathwayVision) PathwayVision.stop(); });

/* ------------------------------------------------------------ needs & display */
/* ------------------------------------------------------------ journey preferences (Phase 8)
 * One summary line above the routes, with an editor that opens in place. Shortcuts only turn preferences on. Saved
 * in this browser only; journey-only changes from Ask are shown separately until saved or dropped. */
/** Change one preference. Saved by default; journey: true keeps it for this journey only (Ask Pathway). */
function setPref(k, v, {journey = false} = {}) {
 state.prefs[k] = v;
 if (journey) { if (!!state.base[k] === !!v) delete state.override[k]; else state.override[k] = v; return; }
 state.base[k] = v; delete state.override[k]; save();
}
const prefRow = p => {
 const unsupported = p.k === 'vibrate' && !navigator.vibrate ? 'This browser can’t vibrate (iPhone browsers don’t support it).' : '';
 const id = 'pref-' + p.k, desc = unsupported || p.does || '';
 return '<label class="check pref-check" for="' + id + '"><input type="checkbox" id="' + id + '" data-pref="' + p.k + '"' + (state.prefs[p.k] ? ' checked' : '') +
  (unsupported ? ' disabled' : '') + (desc ? ' aria-describedby="' + id + '-d"' : '') + '><span><span class="pref-label">' + esc(p.label) + '</span>' +
  (desc ? '<small id="' + id + '-d">' + esc(desc) + '</small>' : '') + '</span></label>';
};
function renderPrefs() {
 // The editor is closed on load: build its controls only when it's opened (or already open), and just apply settings now.
 if ($('prefs-editor').hidden) { $('pref-groups').innerHTML = ''; applyDisplay(); return; }
 const cat = cls => P8.CATALOGUE.filter(p => p.cls === cls);
 const route = P8.EDITOR_ORDER.map(k => P8.BY_KEY[k]).concat(cat('route').filter(p => !P8.EDITOR_ORDER.includes(p.k)));
 // Collapsed sections remember whether they were open; Display opens by itself when something in it is on.
 const was = id => { const d = $(id); return d ? d.open : null; };
 const onIn = list => list.filter(p => state.prefs[p.k]).length;
 const count = n => n ? ' <span class="pref-count">' + n + ' on</span>' : '';
 const displayOpen = was('pref-display') ?? onIn(cat('display')) > 0;
 const section = (id, title, open, inner, n) => '<details class="pref-more" id="' + id + '"' + (open ? ' open' : '') + '><summary><span>' + title + count(n) + '</span></summary>' + inner + '</details>';
 $('pref-groups').innerHTML =
  '<fieldset class="pref-set"><legend>Journey preferences</legend><p class="small muted">Pathway calculates up to two routes. These choose which one it suggests; they can’t find a new route.</p>' + route.slice(0, 5).map(prefRow).join('') +
   section('pref-route-more', 'More journey preferences', was('pref-route-more') ?? onIn(route.slice(5)) > 0, route.slice(5).map(prefRow).join(''), onIn(route.slice(5))) + '</fieldset>' +
  section('pref-display', 'Display and guidance', displayOpen, '<fieldset class="pref-set"><legend class="visually-hidden">Display and guidance</legend>' + cat('display').map(prefRow).join('') + '</fieldset>', onIn(cat('display'))) +
  section('pref-nodata', 'Additional needs: data not yet available', !!was('pref-nodata'), '<fieldset class="pref-set"><legend class="visually-hidden">Additional needs: data not yet available</legend>' +
   '<p class="small muted">There’s no reliable Singapore data for these, so they never change routes. Tick them and Pathway reminds you they’re unknown.</p>' + cat('nodata').map(prefRow).join('') + '</fieldset>', onIn(cat('nodata'))) +
  section('pref-shortcuts', 'Shortcuts (optional)', !!was('pref-shortcuts'), '<p class="small muted" id="shortcut-help">Each shortcut only turns the preferences listed on. It turns nothing off, and you can untick any of them above.</p><ul class="shortcuts plain">' +
   P8.SHORTCUTS.map(sc => '<li><button type="button" class="chip" data-shortcut="' + sc.id + '" aria-describedby="sc-' + sc.id + '">' + esc(sc.label) +
    '</button><span class="small muted" id="sc-' + sc.id + '">Turns on: ' + esc(sc.keys.map(k => P8.BY_KEY[k].label.toLowerCase()).join(', ')) + '</span></li>').join('') + '</ul>');
 qs('[data-pref]', $('pref-groups')).forEach(b => b.addEventListener('change', () => togglePref(b.dataset.pref, b.checked)));
 qs('[data-shortcut]', $('pref-groups')).forEach(b => b.addEventListener('click', () => {
  const sc = P8.SHORTCUTS.find(x => x.id === b.dataset.shortcut), turned = sc.keys.filter(k => !state.prefs[k]);
  turned.forEach(k => setPref(k, true)); state.prefsChosen = true; save();
  renderPrefs(); afterPrefChange(turned);
  // Show what the shortcut changed: open any collapsed section it turned something on in.
  turned.forEach(k => { const d = $('pref-' + k)?.closest('details'); if (d) d.open = true; });
  alertSR(turned.length ? 'Turned on: ' + turned.map(k => P8.BY_KEY[k].label).join(', ') + '.' : 'Those preferences were already on.');
 }));
 applyDisplay();
}
/** Re-rank routes and refresh what depends on the changed preferences. */
function afterPrefChange(keys) {
 if (state.routes.length > 1 && keys.some(k => P8.ROUTE_KEYS.includes(k) && k !== 'lifts')) { state.selected = recommendIndex(state.routes); state.userPicked = false; refreshJourneyRoute(); renderRoutes(); drawRoutes(false); }
 else if (state.routes.length) renderRoutes();
 if (keys.includes('simple')) { renderDetails(); refreshJourneyRoute(); }
 syncVoiceSettings();
 if (keys.includes('lifts') && state.routes.length && !state.routes[0].illustrative) planRoutes();
}
function togglePref(k, value) {
 setPref(k, value ?? !state.prefs[k]); state.prefsChosen = true; save();
 qs('[data-pref="' + k + '"]').forEach(b => { b.checked = !!state.prefs[k]; });
 applyDisplay(); afterPrefChange([k]);
}
function applyDisplay() {
 document.documentElement.classList.toggle('pw-large', !!state.prefs.large);
 document.documentElement.classList.toggle('pw-contrast', !!state.prefs.contrast);
 restyleMap();
 const nodata = P8.active(state.prefs).nodata.map(p => p.label.toLowerCase());
 $('accessibility-note').textContent = (nodata.length ? 'Not applied, because reliable Singapore data isn’t connected: ' + nodata.join(', ') + '. ' : '') +
  'Preferences choose between the routes Pathway calculates. They never make a route verified.' + (state.prefs.vibrate && !navigator.vibrate ? ' Vibration isn’t supported in this browser.' : '');
 renderPrefSummary();
 if (map) setTimeout(() => map.resize(), 50);
}
function renderPrefSummary() {
 const sp = P8.summaryParts(state.base), nodata = P8.active(state.base).nodata;
 // Long selections are shortened on screen ("+3 more"); screen readers get the whole list instead.
 $('prefs-line').innerHTML = !sp.all.length ? 'None chosen. Pathway suggests the fastest route.' : !sp.more ? esc(sp.all.join(' · ')) :
  '<span aria-hidden="true">' + esc(sp.shown.join(' · ')) + ' <span class="pref-more-n">+' + sp.more + ' more</span></span><span class="visually-hidden">' + esc(sp.all.join(', ')) + '</span>';
 $('prefs-invite').hidden = state.prefsChosen || state.inviteDismissed || !$('prefs-editor').hidden;
 const ov = P8.overrideLine(state.override);
 $('prefs-override').hidden = !ov;
 $('prefs-override-text').textContent = ov ? 'For this journey only: ' + ov + '.' : '';
 const notes = [];
 if (nodata.length) notes.push('Noted but not checked (no data): ' + nodata.map(p => p.label.toLowerCase()).join(', ') + '.');
 if (!state.storageOK) notes.push('This browser isn’t letting Pathway save preferences, so they’ll apply until you close or reload the page.');
 $('prefs-note').hidden = !notes.length; $('prefs-note').textContent = notes.join(' ');
}
function openPrefEditor(open, {focus = true} = {}) {
 $('prefs-editor').hidden = !open; $('prefs-change').setAttribute('aria-expanded', String(open));
 if (open) renderPrefs();
 $('prefs-change').textContent = open ? 'Close' : 'Change';
 $('prefs-confirm').hidden = true; $('prefs-actions').hidden = false;
 renderPrefSummary();
 if (open && focus) { const f = $('pref-groups').querySelector('input:not(:disabled), button'); (f || $('prefs-done')).focus(); }
 else if (!open && focus) $('prefs-change').focus();
}
$('prefs-change').addEventListener('click', () => openPrefEditor($('prefs-editor').hidden));
$('prefs-done').addEventListener('click', () => openPrefEditor(false));
$('prefs-editor').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); openPrefEditor(false); } });
$('prefs-invite-yes').addEventListener('click', () => openPrefEditor(true));
$('prefs-invite-no').addEventListener('click', () => { state.inviteDismissed = true; save(); renderPrefSummary(); $('prefs-change').focus(); });
$('prefs-reset').addEventListener('click', () => { $('prefs-actions').hidden = true; $('prefs-confirm').hidden = false; $('prefs-confirm').focus(); });
$('prefs-reset-no').addEventListener('click', () => { $('prefs-confirm').hidden = true; $('prefs-actions').hidden = false; $('prefs-reset').focus(); });
$('prefs-reset-yes').addEventListener('click', () => {
 const before = {...state.prefs}, keep = Object.fromEntries(Object.entries(state.base).filter(([k]) => !P8.BY_KEY[k])); // voice settings stay
 state.base = {...keep, ...P8.DEFAULTS}; state.override = {}; state.prefs = {...state.base}; save();
 renderPrefs(); afterPrefChange(Object.keys({...before, ...state.prefs}).filter(k => !!before[k] !== !!state.prefs[k]));
 $('prefs-confirm').hidden = true; $('prefs-actions').hidden = false; $('prefs-reset').focus();
 alertSR('Preferences reset to Pathway’s starting settings: wheelchair-profile routes and mapped lifts.');
});
$('prefs-keep').addEventListener('click', () => {
 Object.assign(state.base, state.override); state.override = {}; state.prefsChosen = true; save(); renderPrefs();
 alertSR('Saved for future journeys on this device.'); $('prefs-change').focus();
});
$('prefs-revert').addEventListener('click', () => { useSavedPrefs(); alertSR('Using your saved preferences.'); $('prefs-change').focus(); });
function useSavedPrefs() {
 const changed = Object.keys(state.override); state.override = {}; state.prefs = {...state.base};
 renderPrefs(); afterPrefChange(changed);
}

/* ------------------------------------------------------------ saved journeys */
$('save').addEventListener('click', () => {
 if (!state.start || !state.end) return toast('Choose a start and destination before saving.');
 const r = state.routes[state.selected];
 state.saved.unshift({id: Date.now(), from: state.start, to: state.end, profile: r?.profile || null, created: new Date().toLocaleDateString('en-SG')});
 state.saved = state.saved.slice(0, 40); save(); toast('Journey saved on this device.');
});
function renderSaved() {
 const name = p => typeof p === 'string' ? p : p?.name || 'Unknown';
 $('saved-list').innerHTML = state.saved.length ? state.saved.map(x => {
  const label = name(x.from) + ' to ' + name(x.to), canPlan = typeof x.from === 'object' && typeof x.to === 'object';
  return '<div class="item"><div><strong>' + esc(name(x.from)) + ' → ' + esc(name(x.to)) + '</strong><p class="small muted">Saved ' + esc(x.created) + ' · Not a verified route</p></div><div class="actions">' +
   (canPlan ? '<button type="button" class="btn primary" data-open="' + x.id + '" aria-label="Plan again: ' + esc(label) + '">Plan again</button>' : '') +
   '<button type="button" class="btn" data-remove="' + x.id + '" aria-label="Remove saved journey ' + esc(label) + '">Remove</button></div></div>';
 }).join('') : '<p class="notice">No saved journeys yet. Plan a route and press the heart button to save it.</p>';
 qs('[data-remove]').forEach(b => b.addEventListener('click', () => { state.saved = state.saved.filter(x => String(x.id) !== b.dataset.remove); save(); renderSaved(); toast('Saved journey removed.'); $('saved-heading').focus(); }));
 qs('[data-open]').forEach(b => b.addEventListener('click', () => {
  const x = state.saved.find(s => String(s.id) === b.dataset.open); if (!x) return;
  changePage('planner', false); selectPlace('start', x.from, {plan: false}); selectPlace('end', x.to);
 }));
}

/* ------------------------------------------------------------ reports */
let lastFocus = null;
function openModal() {
 lastFocus = document.activeElement; $('modal').classList.remove('hidden');
 const pin = $('report-pin');
 pin.querySelector('[value=gps]').disabled = !lastGPS; pin.querySelector('[value=end]').disabled = !state.end; pin.querySelector('[value=start]').disabled = !state.start;
 if (pin.selectedOptions[0]?.disabled) pin.value = map ? 'center' : 'none';
 $('where').focus();
}
function closeModal() { if ($('modal').classList.contains('hidden')) return; $('modal').classList.add('hidden'); lastFocus?.focus(); }
$('modal').addEventListener('keydown', e => {
 if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
 if (e.key !== 'Tab') return;
 const f = qs('button,input,select,textarea', $('modal')).filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return;
 const first = f[0], last = f[f.length - 1];
 if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
 else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
$('report').addEventListener('click', openModal); $('new-report').addEventListener('click', openModal);
$('close-modal').addEventListener('click', closeModal); $('cancel-report').addEventListener('click', closeModal);
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(); });
function fieldError(el, msg) {
 el.setAttribute('aria-invalid', msg ? 'true' : 'false');
 if (el.id === 'description') { $('description-error').textContent = msg || ''; $('description-error').classList.toggle('hidden', !msg); }
 return !msg;
}
const validators = {
 where: v => v.trim().length >= 3 ? '' : 'Enter where the obstacle is (at least 3 characters).',
 description: v => v.trim().length >= 10 ? '' : 'Describe what you noticed in at least 10 characters.',
};
Object.keys(validators).forEach(id => {
 $(id).addEventListener('blur', () => fieldError($(id), validators[id]($(id).value)));
 $(id).addEventListener('input', () => { if ($(id).getAttribute('aria-invalid') === 'true' && !validators[id]($(id).value)) fieldError($(id), ''); });
});
function reportPosition() {
 const v = $('report-pin').value;
 const p = v === 'center' && map ? (c => ({lat: c.lat, lng: c.lng}))(map.getCenter()) : v === 'gps' ? lastGPS : v === 'end' ? state.end : v === 'start' ? state.start : null;
 return p && inSG(p) ? {lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6))} : null;
}
$('report-form').addEventListener('submit', async e => {
 e.preventDefault();
 const bad = Object.keys(validators).filter(id => !fieldError($(id), validators[id]($(id).value)));
 if (bad.length) { $(bad[0]).focus(); if (bad.includes('where')) toast(validators.where('')); return; }
 const pos = reportPosition();
 if ($('report-pin').value !== 'none' && !pos) toast('Map position is outside Singapore, so it wasn’t attached.');
 const payload = {location: $('where').value.trim(), category: $('category').value, description: $('description').value.trim(), ...(pos || {})};
 const btn = $('submit-report'); btn.disabled = true; btn.setAttribute('aria-busy', 'true');
 try {
  await reportStore.add(payload);
  $('report-form').reset(); closeModal(); changePage('reports', false); toast('Demo report saved on this device only. It isn’t shared with anyone.');
 } catch (err) { toast(err.message, true); alertSR('Demo report not saved. ' + err.message); }
 finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
});
async function loadReports() {
 const list = $('report-list');
 if (!list.children.length) list.innerHTML = '<div class="skeleton"></div>';
 try {
  state.reports = await reportStore.list();
  $('report-count').textContent = state.reports.length;
  const STATUS = {local_demo: 'Local demo', unverified: 'Unverified', under_review: 'Under review', resolved: 'Reported resolved'};
  list.innerHTML = state.reports.length ? state.reports.map(x => '<div class="item"><div><strong>' + esc(x.category) + '</strong><p>' + esc(x.location) + ' · ' + esc(new Date(x.created_at * 1000).toLocaleDateString('en-SG')) + '</p><p class="muted">' + esc(x.description) + '</p></div><div class="actions"><span class="flag">' + esc(STATUS[x.status] || 'Unverified') + '</span>' +
   (Number.isFinite(x.lat) ? '<button type="button" class="btn" data-show="' + esc(x.id) + '" aria-label="Show ' + esc(x.category) + ' demo report on the map">Map</button>' : '') +
   '<button type="button" class="btn" data-delete="' + esc(x.id) + '" aria-label="Delete ' + esc(x.category) + ' demo report">Delete</button></div></div>').join('')
   : '<p class="notice">No demo reports yet. Use the warning button on the map to try reporting an obstacle. Reports stay on this device.</p>';
  qs('[data-delete]', list).forEach(b => b.addEventListener('click', async () => { await reportStore.remove(b.dataset.delete); toast('Demo report deleted.'); await loadReports(); $('reports-heading').focus(); }));
  qs('[data-show]', list).forEach(b => b.addEventListener('click', () => {
   const r = state.reports.find(x => x.id === b.dataset.show); if (!r || !map) return;
   setSheet('peek'); map.easeTo({center: [r.lng, r.lat], zoom: 17, duration: reducedMotion ? 0 : 500});
  }));
  drawReports();
 } catch (e) { list.innerHTML = '<p class="callout">Couldn’t load reports: ' + esc(e.message) + ' <button type="button" class="btn" id="retry-reports">Try again</button></p>'; $('retry-reports').addEventListener('click', loadReports); }
}

/* ------------------------------------------------------------ layers menu, keyboard, connectivity */
$('layers').addEventListener('click', () => { const m = $('layer-menu'), open = m.classList.toggle('hidden'); $('layers').setAttribute('aria-expanded', String(!open)); if (!open) $('provider-' + state.mapStyle).focus(); });
['liberty', 'positron', 'onemap'].forEach(s => $('provider-' + s).addEventListener('click', () => selectStyle(s)));
$('show-reports').checked = state.showReports;
$('show-reports').addEventListener('change', e => { state.showReports = e.target.checked; save(); drawReports(); });
document.addEventListener('keydown', e => {
 if (e.key === 'Escape' && !$('layer-menu').classList.contains('hidden')) { $('layer-menu').classList.add('hidden'); $('layers').setAttribute('aria-expanded', 'false'); $('layers').focus(); }
});
document.addEventListener('click', e => { if (!e.target.closest('#layer-menu,#layers')) { $('layer-menu').classList.add('hidden'); $('layers').setAttribute('aria-expanded', 'false'); } });
function connectivity() { $('offline-banner').classList.toggle('hidden', navigator.onLine); }
addEventListener('online', () => { connectivity(); toast('Back online.'); }); addEventListener('offline', connectivity);

/* ------------------------------------------------------------ Ask Pathway (experimental, rule-based)
 * The conversation (ask.js + ask-ui.js) is loaded only when the Ask tab is first opened. It can't change anything
 * directly: it calls these actions, which are the same functions the planner's own buttons use. A future AI
 * integration would call the same small set (see docs/ask-pathway.md); route facts always come from here. */
const PREF_LABELS = Object.fromEntries(P8.CATALOGUE.map(p => [p.k, p.label]));
function waitForSummaries(ms = 9000) {
 return new Promise(res => { const t = setTimeout(done, ms); function done() { clearTimeout(t); document.removeEventListener('pathway:summaries', done); res(); } document.addEventListener('pathway:summaries', done); });
}
function reselect() { if (state.routes.length > 1) { state.selected = recommendIndex(state.routes); refreshJourneyRoute(); renderRoutes(); drawRoutes(false); } }
const askActions = {
 snapshot: () => ({
  start: state.start && {name: state.start.name, station: state.start.station, exit: state.start.exit},
  end: state.end && {name: state.end.name, station: state.end.station, exit: state.end.exit},
  routes: state.routes.map(r => ({label: r.label, profile: r.profile, distance_m: r.distance_m, duration_s: r.duration_s, illustrative: !!r.illustrative, sameAs: r.sameAs || null,
   counts: {...r.counts}, steps: r.steps.map(s => ({instruction: s.instruction, short: s.short, kind: s.kind, distance_m: s.distance_m, shape_index: s.shape_index}))})),
  summaries: state.summaries, selected: state.selected, recommended: state.routes.length > 1 ? recommendIndex(state.routes) : 0,
  tagLabel: 'Suggested', sig: routeSig(), prefs: {...state.prefs}, saved: {...state.base}, override: {...state.override}, access: {...state.access}, prefLabels: PREF_LABELS,
  planning: state.planning, exclude: state.exclude.length, guiding: guide.active,
  // Phase 7: the same Journey Preview and arrival details the planner shows, and the GPS guidance state (never guessed).
  preview: currentPreview(), arrival: state.routes.length ? arrivalInfo() : null, startNote: Arrival ? Arrival.startNote(state.routes[state.selected], state.start) : '',
  guidance: {active: guide.active, hasFix: !!(guide.active && guide.last && !guide.last.stale && !gpsStale()), stale: !!(guide.active && (gpsStale() || (guide.last && guide.last.stale))),
   status: guide.last && !guide.last.stale ? guide.last.status : null, remaining: guide.last ? guide.last.remaining : null, accuracy: guide.last ? guide.last.accuracy : null,
   age: lastGPS ? Math.round((Date.now() - lastGPS.t) / 1000) : null},
 }),
 search: q => P.search(q, {mode: 'submit'}), // explicit search: falls back to the backup service when Photon is busy
 setPlace(which, r) { selectPlace(which, r, {plan: false, announce: false}); return state[which]; },
 async plan() { const p = planRoutes({quiet: true}); await p; if (state.routes.length && !state.routes[0].illustrative) await waitForSummaries(); },
 select(i) { if (!state.routes[i]) return; state.selected = i; state.userPicked = true; refreshJourneyRoute(); renderRoutes(); drawRoutes(); renderAvoid(); },
 async avoid(stepIndex) { const ok = await avoidStep(stepIndex, {quiet: true}); if (ok && state.routes.length && !state.routes[0].illustrative) await waitForSummaries(); return ok; },
 async clearAvoid() { state.exclude = []; await askActions.plan(); },
 /** Apply what someone said about their needs: a need (wheelchair, mobility) with the preferences it implies, or one
  *  preference turned on or off. "I don't use a wheelchair" only turns wheelchair routing off. Changes are for this
  *  journey only unless saved (permanent: true, from "always…", or the reply's "Save for future journeys").
  *  Returns what changed, so the reply can say exactly that, and whether routes must be recalculated. */
 apply(changes, {permanent = false} = {}) {
  const before = {prefs: {...state.prefs}, base: {...state.base}, override: {...state.override}, access: {...state.access}}, on = [], off = [], needs = [];
  const turn = (k, v) => { if (!PREF_LABELS[k] || !!state.prefs[k] === v) return; setPref(k, v, {journey: !permanent}); (v ? on : off).push(k); };
  for (const c of changes) {
   if (c.need) {
    needs.push({need: c.need, on: c.on !== false});
    if (c.on === false) { if (c.need === 'wheelchair') { state.access.wheelchair = false; turn('stepfree', false); } continue; }
    if (PRESETS[c.need]) { state.access[c.need] = true; PRESETS[c.need].forEach(k => turn(k, true)); }
    else (c.keys || []).forEach(k => turn(k, true));
   } else if (c.key) turn(c.key, c.on !== false);
  }
  if (permanent && (on.length || off.length)) { state.prefsChosen = true; save(); }
  renderPrefs(); reselect(); syncVoiceSettings();
  const routed = state.routes.length && !state.routes[0].illustrative;
  return {on: [...new Set(on)], off: [...new Set(off)], needs, before, permanent, journeyOnly: !permanent && Object.keys(state.override).length > 0,
   replan: !!(routed && (on.includes('lifts') || off.includes('lifts')))};
 },
 restore(before) {
  const replan = !!before.prefs.lifts !== !!state.prefs.lifts;
  state.prefs = {...before.prefs}; state.base = {...(before.base || before.prefs)}; state.override = {...(before.override || {})}; state.access = {...before.access};
  save(); renderPrefs(); reselect(); syncVoiceSettings(); renderDetails();
  return {replan: replan && state.routes.length && !state.routes[0].illustrative};
 },
 /** Keep this journey's changes for future journeys (the reply's "Save for future journeys"). */
 keepPrefs() { const keys = Object.keys(state.override); Object.assign(state.base, state.override); state.override = {}; if (keys.length) { state.prefsChosen = true; save(); } renderPrefs(); return keys; },
 /** Drop this journey's changes and go back to the saved preferences. */
 useSaved() { const replan = 'lifts' in state.override; const keys = Object.keys(state.override); useSavedPrefs(); return {keys, replan: replan && state.routes.length && !state.routes[0].illustrative}; },
 setSimple(on) { setPref('simple', on, {journey: true}); renderPrefs(); renderDetails(); refreshJourneyRoute(); },
 audioMode() { if (!state.audioMode) setAudioMode(true); },
 overview() { changePage('planner', false); setSheet(state.routes.length ? 'half' : 'peek'); const h = $('routes-heading'); h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); h.scrollIntoView({block: 'start'}); },
 steps() { changePage('planner', false); setSheet('full'); $('steps-more').open = true; const h = $('details-title'); h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); h.scrollIntoView({block: 'start'}); },
 exits() { if ($('rec-exit').classList.contains('hidden')) return false; changePage('planner', false); $('rec-exit').click(); return true; },
 preview() { changePage('planner', false); if (!state.audioMode) setSheet('full'); const h = $('preview-heading'); h.setAttribute('tabindex', '-1'); h.scrollIntoView({block: 'start'}); h.focus({preventScroll: true}); },
 arrival: () => showArrivalDetails(),
 guidance() { changePage('planner', false); setSheet('half'); const h = $('journey-heading'); h.setAttribute('tabindex', '-1'); $('journey-preview').scrollIntoView({block: 'start'}); h.focus({preventScroll: true}); },
 useLocation: () => useCurrentLocation({plan: false}),
 whereAmI: () => whereAmI({say: false}),
 swap() { [state.start, state.end] = [state.end, state.start]; $('start-search').value = state.start?.name || ''; $('end-search').value = state.end?.name || ''; state.exclude = []; clearRoutes(); drawMarkers(); renderEntrances(); updateSummary(); },
 clearJourney() { state.start = state.end = null; $('start-search').value = $('end-search').value = ''; state.exclude = []; clearRoutes(); drawMarkers(); renderEntrances(); updateSummary(); $('address-status').textContent = ''; },
 read: text => speak(text, true),
 voiceOn: () => !!autoSpeak() && (state.prefs.voiceTarget || 'voice') === 'voice' && !state.prefs.visual && 'speechSynthesis' in window,
 say: text => notify(text, {priority: 'low', key: 'ask' + Date.now()}), // spoken if automatic speech is on, otherwise announced once to screen readers
 setSheet,
 isPhone: () => !matchMedia('(min-width: 600px)').matches,
};
let askLoading = null;
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(Error(src)); }; document.head.appendChild(s); });
function openAsk() {
 if (window.PathwayAskUI) return;
 askLoading = askLoading || loadScript('ask.js').then(() => loadScript('ask-ui.js')).then(() => window.PathwayAskUI.mount(askActions))
  .catch(() => { askLoading = null; $('ask-status').textContent = 'Ask Pathway couldn’t load. Check your connection and open the Ask tab again. The planner still works.'; });
}
$('ask-form').addEventListener('submit', e => e.preventDefault()); // until ask-ui.js has loaded

/* ------------------------------------------------------------ start */
async function startup() {
 ['liberty', 'positron', 'onemap'].forEach(s => $('provider-' + s).setAttribute('aria-pressed', String(s === state.mapStyle)));
 if (state.audioMode || new URLSearchParams(location.search).get('mode') === 'audio') { state.audioMode = true; app.classList.add('audio-mode'); $('audio-mode').setAttribute('aria-pressed', 'true'); $('steps-more').open = true; }
 connectivity(); renderPrefs(); syncVoiceSettings(); renderRoutes(); refreshJourneyRoute(); setSheet(state.audioMode ? 'full' : 'peek');
 // The planner is usable now; the map follows (skipped entirely in audio mode unless asked for).
 if (!state.audioMode) requestAnimationFrame(() => setTimeout(ensureMap, 0));
 registerServiceWorker();
 loadReports();
}
function registerServiceWorker() {
 if (!('serviceWorker' in navigator) || location.protocol !== 'https:' && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
 // updateViaCache 'none': always check sw.js itself on the network, so a new deploy is picked up on the next visit.
 addEventListener('load', () => navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).catch(() => {}));
}
window.__pathway = {state, speaker, getMap: () => map, mapInits: () => mapInits}; // hook for automated tests
startup();
setTimeout(() => ensureArrival().catch(() => {}), 0); // fetched alongside the map, not before the first screen
})();
