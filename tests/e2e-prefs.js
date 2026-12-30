// Browser tests for Phase 8: saved journey preferences, progressive disclosure and the station-exit picker
// (scenarios A–J in docs/personalised-planning.md). Run like tests/e2e.js:
//   node tests/serve.js &   then   node tests/e2e-prefs.js      Optional: AXE_PATH=/path/to/axe.min.js, SHOT_DIR=…
// Search uses the recorded fixtures; routing (Valhalla) is live. These checks don't show that people understand or
// want these preferences: that needs research sessions (docs/research/research-plan.md).
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const OUT = process.env.SHOT_DIR || '';
const axeSrc = process.env.AXE_PATH ? fs.readFileSync(process.env.AXE_PATH, 'utf8') : '';
const {useRecordedSearch} = require('./fixtures/search.js');
const results = []; const ok = (name, pass, info = '') => { results.push({name, pass, info}); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const PREF_WORDS = /avoidstairs|fewercrossings|stepfree|prefsChosen|large=|contrast=|wheelchair/i;

async function open(browser, {w = 390, store, init = [], geo} = {}) {
  const phone = w < 600;
  const c = await useRecordedSearch(await browser.newContext({viewport: {width: w, height: phone ? 844 : 900}, isMobile: phone, hasTouch: w < 1024, reducedMotion: 'reduce', bypassCSP: !!axeSrc,
    ...(geo ? {permissions: ['geolocation'], geolocation: geo} : {})}));
  // Seed storage only on the first load, so reloads show what the app itself saved.
  if (store) await c.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, store);
  for (const f of init) await c.addInitScript(f);
  const p = await c.newPage(); const errors = [], urls = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('request', r => urls.push(r.url()));
  await p.goto(URL_, {waitUntil: 'networkidle'});
  return {c, p, errors, urls};
}
const stored = p => p.evaluate(() => JSON.parse(localStorage.getItem('pathway-v3') || 'null'));
const sample = async p => { await p.evaluate(() => document.querySelector('[data-sample=orchard]').click()); await p.waitForSelector('.route-card', {timeout: 60000});
  await p.waitForFunction(() => { const s = window.__pathway.state; return s.summaries.length && s.summaries.every(x => x && !x.loading); }, null, {timeout: 60000}).catch(() => {}); };
const full = p => p.evaluate(() => { document.getElementById('app').dataset.sheet = 'full'; });
const overflow = p => p.evaluate(() => { const s = document.getElementById('sheet-content'); return document.documentElement.scrollWidth > innerWidth + 1 || s.scrollWidth > s.clientWidth + 1; });

(async () => {
  if (OUT) fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch();

  // A. First visit: an optional invitation; routes work without choosing anything; "Not now" is remembered.
  {
    const {c, p, errors} = await open(browser, {store: {}});
    ok('A: first visit shows an optional invitation, not a set-up step', await p.locator('#prefs-invite').isVisible() && await p.locator('#prefs-editor').isHidden());
    ok('A: the starting settings are shown, not hidden', /Wheelchair-profile route · Mapped lifts/.test(await p.locator('#prefs-line').innerText()), await p.locator('#prefs-line').innerText());
    ok('A: before a route there’s no guidance section in the visual planner', await p.locator('#journey-preview').isHidden() && await p.locator('#details-title').isHidden());
    await sample(p);
    ok('A: routes appear without choosing preferences', await p.locator('.route-card').count() >= 1);
    await full(p); await p.locator('#prefs-invite-no').click();
    ok('A: “Not now” hides the invitation and focus moves to Change', await p.locator('#prefs-invite').isHidden() && await p.evaluate(() => document.activeElement.id === 'prefs-change'));
    await p.reload({waitUntil: 'networkidle'});
    ok('A: …and it stays hidden on the next visit', await p.locator('#prefs-invite').isHidden());
    ok('A: no page errors', errors.length === 0, errors.join(' | '));
    if (OUT) { await sample(p); await full(p); await p.screenshot({path: path.join(OUT, 'a-first-visit-390.png')}); }
    await c.close();
  }

  // B. Returning visitor: saved preferences are applied and summarised on load.
  {
    const {c, p} = await open(browser, {store: {'pathway-v3': {prefs: {shorter: true, fewercrossings: true, large: true}, prefsV: 4, prefsChosen: true}}});
    ok('B: saved preferences summarised on load', /Shorter walking · Fewer crossings · Larger text/.test(await p.locator('#prefs-line').innerText()), await p.locator('#prefs-line').innerText());
    ok('B: larger text applied on load; no invitation', await p.evaluate(() => document.documentElement.classList.contains('pw-large')) && await p.locator('#prefs-invite').isHidden());
    await sample(p);
    const why = await p.locator('#route-why').innerText().catch(() => '');
    ok('B: the suggestion is explained from route data, or not explained at all', /^Suggested for “[^”]+”(?: and “[^”]+”)*(?: \(this journey\))?[:.]|don’t separate these routes|one route|faster/.test(why) && !/best|verified|accessible route|safe/i.test(why), why);
    await c.close();
  }

  // C. Changing preferences: in place, re-ranks immediately, reset asks first; keyboard and Escape.
  {
    const {c, p, errors} = await open(browser, {w: 1440, store: {'pathway-v3': {prefs: {stepfree: true, lifts: true}, prefsV: 4, prefsChosen: true}}});
    await sample(p);
    const before = await p.evaluate(() => window.__pathway.state.selected);
    await p.locator('#prefs-change').click();
    await p.locator('[data-pref=stepfree]').uncheck(); await p.locator('[data-pref=shorter]').check();
    const st = await p.evaluate(() => ({sel: window.__pathway.state.selected, label: window.__pathway.state.routes[window.__pathway.state.selected].label}));
    ok('C: turning off wheelchair routing and on shorter walking re-ranks the routes at once', st.sel !== before || /Standard/.test(st.label), JSON.stringify(st));
    ok('C: the change is saved in this browser', (await stored(p)).prefs.shorter === true && (await stored(p)).prefs.stepfree === false);
    await p.keyboard.press('Escape');
    ok('C: Escape closes the editor and returns focus to Change', await p.locator('#prefs-editor').isHidden() && await p.evaluate(() => document.activeElement.id === 'prefs-change'));
    await p.keyboard.press('Enter');
    ok('C: Enter on Change reopens it', await p.locator('#prefs-editor').isVisible());
    await p.locator('#prefs-reset').click();
    ok('C: reset asks first and moves focus to the question', await p.locator('#prefs-confirm').isVisible() && await p.evaluate(() => document.activeElement.id === 'prefs-confirm') && (await stored(p)).prefs.shorter === true);
    await p.locator('#prefs-reset-yes').click();
    const s = (await stored(p)).prefs;
    ok('C: reset restores the starting settings', s.stepfree === true && s.lifts === true && !s.shorter, JSON.stringify(s));
    ok('C: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // D + G. Ask Pathway: a need said in the conversation is for this journey only, shown in the planner, savable.
  {
    const {c, p, urls} = await open(browser, {store: {'pathway-v3': {prefs: {stepfree: true, lifts: true}, prefsV: 4, prefsChosen: true}}});
    await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
    await p.fill('#ask-input', 'Orchard MRT to Paragon, I can’t walk far'); await p.press('#ask-input', 'Enter');
    await p.waitForFunction(() => document.querySelectorAll('#ask-log .msg-pathway').length > 1 && document.querySelector('#ask-log .msg-pathway:last-child .route-pick'), null, {timeout: 60000});
    const reply = await p.locator('#ask-log .msg-pathway').last().innerText();
    ok('D: Ask says the change is for this journey only and offers to save it', /I’ll prefer shorter walking for this journey\./.test(reply) && await p.locator('#ask-log .msg-actions button', {hasText: 'Save for future journeys'}).count() === 1, reply.slice(0, 160));
    ok('D: saved preferences are unchanged', !(await stored(p)).prefs.shorter);
    await p.click('.tabbar [data-page=planner]');
    ok('G: the planner shows the same journey-only change', /For this journey only: Shorter walking/.test(await p.locator('#prefs-override').innerText()) && await p.evaluate(() => !!window.__pathway.state.prefs.shorter));
    await p.locator('#prefs-revert').click();
    ok('D: “Use my saved preferences” drops it', await p.locator('#prefs-override').isHidden() && await p.evaluate(() => !window.__pathway.state.prefs.shorter));
    await p.click('.tabbar [data-page=ask]');
    await p.fill('#ask-input', 'I always want to avoid stairs'); await p.press('#ask-input', 'Enter');
    await p.waitForFunction(() => /Saved for future journeys/.test([...document.querySelectorAll('#ask-log .msg-pathway')].pop().innerText), null, {timeout: 30000}).catch(() => {});
    ok('D: “always” saves the preference', (await stored(p)).prefs.avoidstairs === true, JSON.stringify((await stored(p)).prefs));
    ok('Privacy: no preference appears in the page address', !new URL(p.url()).search && !new URL(p.url()).hash, p.url());
    // Both routes (standard and wheelchair profile) are always requested, so the profile names say nothing about the
    // person. The one preference routing does receive is lifts (elevator_penalty), as documented.
    const leaks = urls.map(u => decodeURIComponent(u).replace(/"type":"wheelchair"/g, '')).filter(u => PREF_WORDS.test(u));
    ok('Privacy: no request carries the preference profile', !leaks.length, leaks.slice(0, 2).join(' ').slice(0, 300));
    await c.close();
  }

  // E. Station exits: collapsed, never auto-selected, keyboard-friendly, focus returns after choosing.
  {
    const {c, p, errors} = await open(browser, {w: 1440, store: {}});
    await sample(p);
    await p.waitForSelector('[data-exit-toggle=start]', {timeout: 20000});
    ok('E: each station shows its current choice, the station centre, collapsed', /Selected: Station centre/.test(await p.locator('#entrances').innerText()) && await p.locator('#exit-list-start').isHidden() && await p.locator('#exit-list-end').isHidden());
    ok('E: the exit picker adds only one button per station until opened', await p.locator('#entrances button:visible').count() === 2, String(await p.locator('#entrances button:visible').count()));
    await p.locator('[data-exit-toggle=start]').focus(); await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    ok('E: Change exit opens the list with focus on the current choice', await p.locator('#exit-list-start').isVisible() && await p.evaluate(() => document.activeElement.getAttribute('aria-pressed') === 'true' && document.activeElement.dataset.exit === ''));
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok('E: Escape closes it without changing the choice; focus back on Change exit', await p.locator('#exit-list-start').isHidden() && await p.evaluate(() => document.activeElement.dataset.exitToggle === 'start') && !(await p.evaluate(() => window.__pathway.state.start.exit)));
    await p.locator('[data-exit-toggle=start]').click();
    const name = await p.locator('#exit-list-start [data-exit^="Exit"]').first().getAttribute('data-exit');
    await p.locator('#exit-list-start [data-exit^="Exit"]').first().click();
    await p.waitForFunction(() => !!window.__pathway.state.start.exit, null, {timeout: 15000}); await p.waitForTimeout(400);
    ok('E: choosing an exit collapses the list, shows the choice, and returns focus', await p.locator('#exit-list-start').isHidden() && new RegExp('Selected: ' + name).test(await p.locator('#entrances').innerText()) && await p.evaluate(() => document.activeElement.dataset.exitToggle === 'start'), name);
    ok('E: an exit is never described as accessible', !/accessible exit|step-free exit|exit has a lift/i.test(await p.locator('#entrances').innerText()));
    ok('E: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // F. Alternatives: an evidence-based reason, and a side-by-side comparison that never hides a route.
  {
    const {c, p} = await open(browser, {w: 390, store: {'pathway-v3': {prefs: {stepfree: true, lifts: true, avoidstairs: true}, prefsV: 4, prefsChosen: true}}});
    await sample(p); await full(p);
    const n = await p.locator('.route-card').count(), why = await p.locator('#route-why').innerText().catch(() => '');
    ok('F: both calculated routes stay listed', n === 2 || (n === 1 && /same path/.test(why)), n + ' routes');
    ok('F: the reason quotes map-data figures as a difference, and names the time cost', /\d+ fewer recorded stair sections? than the standard walking route|faster|don’t separate|one route/.test(why) && (!/fewer recorded stair/.test(why) || /min longer|\.$/.test(why)), why);
    if (n === 2) {
      await p.locator('#compare-routes > summary').click();
      const t = await p.locator('#compare-routes').innerText();
      ok('F: comparison shows time, distance, stairs, lifts and crossings for every route, and what isn’t known', /Time/.test(t) && /Stairs/.test(t) && /Lifts/.test(t) && /Road crossings/.test(t) && /Not known for any route/.test(t) && (await p.locator('.compare-table thead th').count()) === 3);
      ok('F: comparison fits at 390 px', !(await overflow(p)));
      if (OUT) await p.screenshot({path: path.join(OUT, 'f-compare-390.png')});
    }
    await c.close();
  }

  // H. Audio mode: everything stays expanded and preferences work the same way.
  {
    const {c, p, errors} = await open(browser, {store: {'pathway-v3': {prefs: {stepfree: true, lifts: true}, prefsV: 4, prefsChosen: true, audioMode: true}}});
    ok('H: Audio mode keeps the guidance section visible before a route', await p.locator('#journey-preview').isVisible() && await p.locator('#prefs-summary').isVisible());
    await p.locator('#prefs-change').click(); await p.locator('#pref-display > summary').click(); await p.locator('[data-pref=simple]').check();
    ok('H: preferences can be changed in Audio mode', (await stored(p)).prefs.simple === true && (await stored(p)).audioMode === true);
    ok('H: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // I. Storage blocked: preferences still apply for the visit, and the summary says they won't be kept.
  {
    const block = () => { const fail = () => { throw new DOMException('blocked', 'SecurityError'); }; Storage.prototype.setItem = fail; Storage.prototype.getItem = fail; };
    const {c, p, errors} = await open(browser, {init: [block]});
    ok('I: the page loads and explains preferences won’t be saved', /isn’t letting Pathway save preferences/.test(await p.locator('#prefs-note').innerText()), await p.locator('#prefs-note').innerText());
    await p.locator('#prefs-change').click(); await p.locator('#pref-display > summary').click(); await p.locator('[data-pref=large]').check();
    ok('I: preferences still apply for this visit', await p.evaluate(() => document.documentElement.classList.contains('pw-large')));
    ok('I: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // J. Migration: older saved data keeps every setting, including Audio mode, larger text and contrast.
  {
    const {c, p, errors} = await open(browser, {store: {'pathway-v3': {prefs: {stepfree: true, lifts: true, large: true, contrast: true, voiceTarget: 'screenreader', rate: 1.2}, access: {lowvision: true}, saved: [], audioMode: true, mapStyle: 'onemap'}}});
    ok('J: v3 data loads with larger text, contrast and Audio mode kept', await p.evaluate(() => document.documentElement.classList.contains('pw-large') && document.documentElement.classList.contains('pw-contrast') && document.getElementById('app').classList.contains('audio-mode')));
    ok('J: someone who had chosen before isn’t invited to set up again', await p.locator('#prefs-invite').isHidden());
    await p.locator('#prefs-change').click(); await p.locator('[data-pref=shorter]').check();
    const s = await stored(p);
    ok('J: saving writes version 4, keeps voice settings, and no longer stores identity labels', s.prefsV === 4 && s.prefs.voiceTarget === 'screenreader' && s.prefs.rate === 1.2 && s.prefs.large === true && !('access' in s), JSON.stringify(s));
    ok('J: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
    const v2 = await open(browser, {store: {'pathway-v2': {preferences: {stepfree: false}, access: {lowvision: true}, saved: []}}});
    ok('J: v2 data still migrates (larger text from low vision, wheelchair routing off)', await v2.p.evaluate(() => document.documentElement.classList.contains('pw-large') && !window.__pathway.state.prefs.stepfree));
    await v2.c.close();
  }

  // Stages during guidance: guidance first; planning tools return when "Something changed?" asks for them.
  {
    const {c, p, errors} = await open(browser, {store: {}, geo: {latitude: 1.3046, longitude: 103.8318, accuracy: 10}});
    await sample(p); await full(p);
    await p.locator('#cta-start').click();
    await p.waitForFunction(() => document.getElementById('app').classList.contains('guiding'), null, {timeout: 15000});
    ok('Guidance: route cards, preview, exits and preferences are tucked away', await p.locator('#routes').isHidden() && await p.locator('#journey-overview').isHidden() && await p.locator('#entrances').isHidden() && await p.locator('#prefs-summary').isHidden());
    ok('Guidance: controls and progress are shown', await p.locator('#guide-stop').isVisible() && await p.locator('#journey-progress').isVisible() && await p.locator('#journey-accuracy').isVisible());
    await p.evaluate(() => { document.getElementById('recovery').open = true; });
    await p.locator('#rec-compare').click();
    ok('Guidance: “Compare routes” brings the routes and comparison back', await p.locator('#routes').isVisible() && await p.locator('#compare-routes').evaluate(d => d.open));
    await p.locator('#guide-stop').click();
    ok('After guidance: the planner is back', await p.locator('#routes').isVisible() && await p.locator('#prefs-summary').isVisible());
    ok('Guidance: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // Layout and automated accessibility checks with the editor and comparison open, at six widths.
  for (const w of [320, 375, 390, 768, 1024, 1440]) {
    const {c, p, errors} = await open(browser, {w, store: {'pathway-v3': {prefs: {stepfree: true, lifts: true, large: w === 320}, prefsV: 4, prefsChosen: true}}});
    await sample(p); if (w < 600) await full(p);
    await p.locator('#prefs-change').click(); await p.evaluate(() => { document.querySelectorAll('#pref-groups details').forEach(d => { d.open = true; }); const k = document.getElementById('compare-routes'); if (k) k.open = true; });
    await p.locator('[data-exit-toggle=start]').click().catch(() => {});
    ok('layout ' + w + ': no sideways scrolling with the editor, exits and comparison open' + (w === 320 ? ' (larger text)' : ''), !(await overflow(p)));
    const small = await p.evaluate(() => [...document.querySelectorAll('#prefs-summary button, #prefs-summary input, #entrances button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 24 || r.width < 24); }).map(e => e.id || e.textContent.trim().slice(0, 20)));
    ok('layout ' + w + ': controls are at least 24 × 24 px (WCAG 2.5.8)', !small.length, small.join(', '));
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run('#planner', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']})).violations.map(x => x.id + '(' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join('; ')));
      ok('axe ' + w + ': WCAG 2.2 AA on the planner with everything open', v.length === 0, v.join(' | '));
    }
    if (OUT && (w === 390 || w === 1440)) await p.screenshot({path: path.join(OUT, 'editor-' + w + '.png')});
    ok('layout ' + w + ': no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // K. One selected route everywhere: route card, Before you go, directions, Audio summary and Ask agree on time and
  // distance after switching routes, changing the exit and recalculating. The figures come from the router; these
  // checks only make sure every view shows the same route, not that the route is right.
  {
    const {c, p, errors} = await open(browser, {store: {'pathway-v3': {prefs: {stepfree: true, lifts: true}, prefsV: 4, prefsChosen: true}}});
    await sample(p); await full(p);
    const views = () => p.evaluate(() => {
      const s = window.__pathway.state, r = s.routes[s.selected], txt = id => (document.getElementById(id) || {}).textContent || '';
      const d = r.distance_m >= 1000 ? (r.distance_m / 1000).toFixed(1) + ' km' : Math.round(r.distance_m) + ' m';
      const card = document.querySelector('.route-card[aria-pressed=true]');
      const sm = s.summaries[s.selected], lifts = sm && !sm.loading ? sm.metrics.lifts || 0 : null;
      return {d, label: r.label, card: card ? card.textContent : '', name: card ? card.getAttribute('aria-label') : '', preview: txt('journey-overview'), detail: txt('route-detail'), title: txt('details-title'), sum: txt('sum-route'), lifts};
    });
    const agree = (tag, v) => {
      const where = {card: v.card.includes(v.d), preview: v.preview.includes(v.d) && v.preview.includes(v.label), directions: v.detail.includes(v.d) && v.title.includes(v.label), audioSummary: v.sum.includes(v.d) && v.sum.includes(v.label)};
      ok('K ' + tag + ': card, Before you go, directions and Audio summary show the same route and distance (' + v.label + ', ' + v.d + ')', Object.values(where).every(Boolean), JSON.stringify(where));
      if (v.lifts != null) ok('K ' + tag + ': the card’s spoken name and its chips give the same lift count', (v.lifts ? new RegExp('\\b' + v.lifts + ' lifts? recorded') : /no lifts recorded/).test(v.name), v.name.slice(0, 160));
    };
    const askFar = async () => {
      await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
      const n = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', 'How far is it?'); await p.press('#ask-input', 'Enter');
      await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k, n, {timeout: 20000});
      const t = await p.locator('#ask-log .msg-pathway').last().innerText(); await p.click('.tabbar [data-page=planner]'); await full(p); return t;
    };
    let v = await views(); agree('first plan', v);
    ok('K first plan: Ask gives the same distance for the selected route', (await askFar()).includes('is about ' + v.d), v.d);
    // Switch to the other route.
    await p.locator('.route-card[aria-pressed=false]').first().click(); await p.waitForTimeout(300);
    v = await views(); agree('after switching route', v);
    ok('K after switching route: Ask follows the new selection', (await askFar()).includes('The ' + v.label.toLowerCase() + ' is about ' + v.d), v.label + ' ' + v.d);
    // A new journey from Ask (confirmed), then the planner recalculates (a different exit): Ask's options stop being buttons.
    await p.click('.tabbar [data-page=ask]');
    let n = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', 'Orchard MRT to Paragon'); await p.press('#ask-input', 'Enter');
    await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k, n, {timeout: 60000});
    n = await p.locator('#ask-log .msg-pathway').count(); await p.locator('#ask-log .msg-actions button', {hasText: 'Replace route'}).click();
    await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k && document.querySelector('#ask-log .msg-pathway:last-child button.route-pick'), n, {timeout: 60000});
    const hadPicks = await p.locator('#ask-log button.route-pick').count();
    await p.click('.tabbar [data-page=planner]'); await full(p);
    await p.waitForFunction(() => window.__pathway.state.summaries.every(x => x && !x.loading), null, {timeout: 60000}).catch(() => {});
    v = await views(); agree('after a new journey from Ask', v);
    const before = await p.evaluate(() => window.__pathway.state.routes.map(r => r.distance_m).join());
    await p.locator('[data-exit-toggle=start]').click(); await p.locator('#exit-list-start [data-exit^="Exit"]').first().click();
    await p.waitForFunction(b => { const s = window.__pathway.state; return !!s.start.exit && !s.planning && s.routes.length && s.routes.map(r => r.distance_m).join() !== b && s.summaries.every(x => x && !x.loading); }, before, {timeout: 60000}).catch(() => {});
    await p.waitForTimeout(300);
    v = await views(); agree('after changing the exit', v);
    ok('K after changing the exit: Before you go names the chosen exit', new RegExp((await p.evaluate(() => window.__pathway.state.start.exit))).test(v.preview));
    ok('K after changing the exit: Ask’s earlier route options are no longer buttons and say they’re out of date', hadPicks > 0 && await p.locator('#ask-log button.route-pick').count() === 0 && /routes have changed in the planner/.test(await p.locator('#ask-log').innerText()), 'had ' + hadPicks);
    ok('K after changing the exit: Ask gives the recalculated distance', (await askFar()).includes('is about ' + v.d), v.d);
    // Recalculate with a route preference that changes the calculation (mapped lifts).
    await p.locator('#prefs-change').click(); const prev = await p.evaluate(() => window.__pathway.state.routes.map(r => r.distance_m + ':' + r.duration_s).join());
    await p.locator('[data-pref=lifts]').uncheck();
    await p.waitForFunction(b => { const s = window.__pathway.state; return !s.planning && s.routes.length && s.summaries.every(x => x && !x.loading) && (s.routes.map(r => r.distance_m + ':' + r.duration_s).join() !== b || performance.now() > 0); }, prev, {timeout: 60000});
    await p.waitForFunction(() => !window.__pathway.state.planning, null, {timeout: 60000}); await p.waitForTimeout(500);
    await p.locator('#prefs-done').click();
    v = await views(); agree('after recalculating without mapped lifts', v);
    ok('K: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  await browser.close();
  const failed = results.filter(r => !r.pass);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
