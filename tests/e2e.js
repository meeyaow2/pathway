// End-to-end browser test of the static site (as on GitHub Pages, under /pathway/).
// Serve it:  mkdir -p /tmp/site && ln -sfn "$PWD/public" /tmp/site/pathway && python3 -m http.server 8765 -d /tmp/site
// Then:      node tests/e2e.js      (or PATHWAY_URL=https://meeyaow2.github.io/pathway/ node tests/e2e.js)
// Calls the live free providers (Photon, Valhalla) directly from the browser. Optional: AXE_PATH=/path/to/axe.min.js
const {chromium, devices} = require('playwright');
const fs = require('fs'), path = require('path');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const OUT = process.env.SHOT_DIR || path.join(__dirname, 'screenshots');
const AXE = process.env.AXE_PATH;
const results = []; const ok = (name, pass, info = '') => { results.push({name, pass, info}); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const {photonFixture, nominatimFixture} = require('./fixtures/search.js');
// Pairs of regions that must never overlap on screen.
function overlaps() {
  const box = sel => { const e = document.querySelector(sel); if (!e) return null; const st = getComputedStyle(e); if (st.display === 'none' || st.visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
  const hit = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const pairs = [['.map-fabs', '#search-card'], ['.map-fabs', '#sheet'], ['.map-fabs', '.maplibregl-ctrl-attrib'], ['.map-fabs', '.tabbar'], ['#search-card', '#sheet'], ['.quick-picks', '.map-fabs']];
  return pairs.filter(([a, b]) => hit(box(a), box(b))).map(p => p.join(' × '));
}
const ORCHARD = {latitude: 1.3045, longitude: 103.8320, accuracy: 12};

async function pick(page, which, query, how = 'keyboard') {
  const input = page.locator('#' + which + '-search');
  await input.click(); await input.fill(query);
  await page.waitForSelector('#' + which + '-suggestions [role=option]', {timeout: 20000});
  if (how === 'keyboard') { await input.press('ArrowDown'); await input.press('Enter'); }
  else await page.locator('#' + which + '-suggestions [role=option]').first().tap();
}

(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch();
  // Search uses recorded Photon-format responses by default (deterministic, and polite to a free volunteer-run
  // service). LIVE_SEARCH=1 calls the real Photon API instead. Routing (Valhalla) is always live.
  if (!process.env.LIVE_SEARCH) {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async opts => { const c = await newContext(opts); await c.route(/photon\.komoot\.io/, photonFixture); await c.route(/nominatim\.openstreetmap\.org/, nominatimFixture); return c; };
  }
  // ---------------- core journey on an iPhone-sized touch device
  const ctx = await browser.newContext({...devices['iPhone 13'], permissions: ['geolocation'], geolocation: ORCHARD});
  const page = await ctx.newPage(); const errors = [], apiCalls = [];
  page.on('request', r => { if (/\/api\//.test(new URL(r.url()).pathname) && new URL(r.url()).origin === new URL(URL_).origin) apiCalls.push(r.url()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, {waitUntil: 'networkidle'});
  ok('search usable before the map finishes', await page.locator('#start-search').isEditable());
  await page.waitForSelector('#map canvas', {timeout: 30000});
  ok('map canvas rendered (lazy-loaded)', await page.locator('#map canvas').count() > 0);
  await pick(page, 'start', 'Orchard MRT', 'keyboard');
  ok('start chosen with keyboard (ArrowDown + Enter)', (await page.locator('#start-search').inputValue()).length > 2, await page.locator('#start-search').inputValue());
  await pick(page, 'end', 'Somerset MRT', 'touch');
  await page.waitForSelector('.route-card', {timeout: 40000});
  const cards = await page.locator('.route-card').allInnerTexts();
  ok('route options shown with duration', cards.length >= 1 && cards.every(c => /min|hr/.test(c)), cards.map(c => c.replace(/\s+/g, ' ')).join(' | '));
  const st = await page.evaluate(() => { const s = window.__pathway.state, m = window.__pathway.getMap(); const src = m && m.getSource('routes'); return {routes: s.routes.map(r => ({p: r.profile, d: r.distance_m, t: r.duration_s, pts: r.geometry.length, steps: r.steps.length, stairs: r.counts.stairs})), drawn: !!(src && src._data && src._data.features && src._data.features.length)}; });
  ok('route geometry decoded and drawn on map', st.drawn && st.routes.every(r => r.pts > 10), JSON.stringify(st.routes));
  for (const style of ['liberty', 'onemap']) {
    await page.evaluate(st => document.getElementById('provider-' + st).click(), style);
    await page.waitForFunction(() => { const m = window.__pathway.getMap(); return m.isStyleLoaded() && m.getSource('routes'); }, null, {timeout: 30000}).catch(() => {});
  }
  ok('switching map style keeps one map instance and redraws the route', await page.evaluate(() => { const m = window.__pathway.getMap(), src = m.getSource('routes'); return window.__pathway.mapInits() === 1 && !!src && src._data.features.length > 0; }));
  ok('walking instructions listed', await page.locator('#steps li').count() > 2, (await page.locator('#steps li').first().innerText()).replace(/\s+/g, ' '));
  ok('wheelchair profile avoids mapped stairs', (st.routes.find(r => r.p === 'wheelchair') || {}).stairs === 0);
  await page.waitForTimeout(900);
  const pinHits = await page.evaluate(() => { const fabs = [...document.querySelectorAll('.fab')].map(f => f.getBoundingClientRect());
    return [...document.querySelectorAll('.pin-wrap')].filter(e => { const r = e.getBoundingClientRect(); return fabs.some(f => r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top); }).map(e => e.getAttribute('aria-label')); });
  ok('map buttons do not cover the start or destination pin', pinHits.length === 0, pinHits.join(', '));
  ok('route comparison never shows two cards for the same path', await page.evaluate(() => { const r = window.__pathway.state.routes; return r.length < 2 || !window.PathwayAccess.samePath(r[0], r[1]); }));
  ok('before guidance: progress, GPS and guidance controls stay out of the way', await page.locator('#guide-start').isHidden() && await page.locator('#journey-progress').isHidden() && await page.locator('#latest-instruction').isVisible() && await page.locator('#cta-start').isVisible());
  await page.screenshot({path: path.join(OUT, 'mobile-390-route.png')});

  // GPS follow + progress + reroute
  await page.locator('#follow-gps').tap();
  await page.waitForFunction(() => !['NOT STARTED', 'WAITING FOR GPS'].includes(document.getElementById('journey-badge').textContent), null, {timeout: 15000});
  ok('during guidance: progress and controls appear', await page.locator('#journey-progress').isVisible() && await page.locator('#guide-stop').isVisible());
  ok('GPS progress shown', true, await page.locator('#journey-badge').innerText() + ' / ' + await page.locator('#journey-distance').innerText());
  await ctx.setGeolocation({latitude: 1.3150, longitude: 103.8450, accuracy: 12});
  await page.waitForFunction(() => document.getElementById('journey-badge').textContent === 'POSSIBLY OFF ROUTE', null, {timeout: 15000}).catch(() => {});
  ok('off-route warning', await page.locator('#journey-badge').innerText() === 'POSSIBLY OFF ROUTE');
  ok('off-route opens the "Something changed?" recovery options', await page.locator('#recovery').evaluate(d => d.open));
  await page.evaluate(() => { document.getElementById('recovery').open = true; });
  await page.locator('#journey-recalculate').click();
  await page.waitForFunction(() => /Rerouted|failed/.test(document.getElementById('toast').textContent), null, {timeout: 40000});
  ok('reroute from current GPS position', /Rerouted/.test(await page.locator('#toast').innerText()), await page.locator('#toast').innerText());
  await page.locator('#follow-gps').tap();

  // Preferences
  await page.locator('#sheet-handle').click(); await page.locator('#sheet-handle').click();
  // Phase 8: a one-line summary above the routes; the editor opens in place with functional shortcuts and checkboxes.
  ok('preference summary visible, editor closed by default', await page.locator('#prefs-line').isVisible() && await page.locator('#prefs-editor').isHidden() && /Wheelchair-profile route/.test(await page.locator('#prefs-line').innerText()), await page.locator('#prefs-line').innerText());
  await page.locator('#prefs-change').click();
  ok('Change opens the editor in place and moves focus into it', await page.locator('#prefs-editor').isVisible() && await page.locator('#prefs-change').getAttribute('aria-expanded') === 'true' && await page.evaluate(() => document.getElementById('prefs-editor').contains(document.activeElement)));
  await page.locator('#pref-shortcuts > summary').click(); // shortcuts are optional, so they start collapsed
  ok('shortcuts say exactly what each turns on, on screen', /Turns on: wheelchair-profile routes, avoid recorded stairs, prefer mapped lifts/.test(await page.locator('#pref-shortcuts').innerText()));
  await page.locator('[data-shortcut=nosteps]').click();
  ok('shortcut "Avoid steps, use lifts" turns on step-free preferences', await page.locator('[data-pref=stepfree]').isChecked() && await page.locator('[data-pref=lifts]').isChecked() && await page.locator('[data-pref=avoidstairs]').isChecked());
  await page.locator('[data-shortcut=see]').click();
  ok('shortcut "Easier to see" enlarges text', await page.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '19px');
  ok('needs Pathway can’t check are grouped apart, collapsed and labelled', /data not yet available/.test(await page.locator('#pref-nodata summary').innerText()) && !(await page.locator('#pref-nodata').evaluate(d => d.open)) && await page.locator('#pref-nodata [data-pref=shelter]').count() === 0);
  ok('a shortcut opens the collapsed section it changed, so the change is visible', await page.evaluate(() => document.getElementById('pref-display').open) && await page.locator('[data-pref=large]').isVisible());
  await page.locator('[data-pref=large]').uncheck(); await page.locator('[data-pref=contrast]').uncheck();
  await page.locator('#prefs-done').click();
  ok('Done closes the editor and returns focus to Change; summary lists the new preferences', await page.locator('#prefs-editor').isHidden() && await page.evaluate(() => document.activeElement.id === 'prefs-change') && /Avoid recorded stairs/.test(await page.locator('#prefs-line').innerText()), await page.locator('#prefs-line').innerText());

  // Save + saved page + plan again
  await page.locator('#save').click();
  await page.locator('.tabbar [data-page=saved]').tap();
  ok('saved journey listed', await page.locator('#saved-list .item').count() >= 1);
  await page.locator('[data-open]').first().click();
  await page.waitForSelector('.route-card', {timeout: 40000});
  ok('plan again from saved journey', await page.locator('.route-card').count() >= 1);

  // Report submission with map position, then on map
  await page.locator('#report').tap();
  ok('report dialog opens with focus in first field', await page.evaluate(() => document.activeElement.id) === 'where');
  await page.locator('#submit-report').click();
  ok('blur-first validation shows errors', await page.locator('#where').getAttribute('aria-invalid') === 'true');
  await page.fill('#where', 'Lift at Exit B, Orchard MRT'); await page.selectOption('#report-pin', 'end');
  await page.fill('#description', 'Lift out of service, sign says repair this week');
  await page.locator('#submit-report').click();
  await page.waitForSelector('#report-list .item', {timeout: 15000});
  ok('demo report saved and labelled local', /Local demo/.test(await page.locator('#report-list').innerText()) && /only in this browser/.test(await page.locator('#storage-note').innerText()));
  const mapped = await page.evaluate(() => window.__pathway.getMap().getSource('reports')._data.features.length);
  ok('report shown on map', mapped >= 1, mapped + ' feature(s)');
  await page.reload({waitUntil: 'networkidle'}); await page.locator('.tabbar [data-page=reports]').tap();
  await page.waitForSelector('#report-list .item', {timeout: 10000});
  ok('demo report persists on this device after reload', await page.locator('#report-list .item').count() === 1);
  await page.locator('[data-delete]').first().click();
  ok('demo report can be deleted', await page.locator('#report-list .item').count() === 0);
  ok('no calls to a backend /api', apiCalls.length === 0, apiCalls.join(' '));
  ok('no JavaScript errors in journey', errors.filter(e => !/tiles|Failed to load resource/.test(e)).length === 0, errors.join(' | '));
  await ctx.close();

  // ---------------- Scenario A: wheelchair user, MRT station → nearby building; exits, accessibility details, avoiding a point
  {
    const wctx = await browser.newContext({...devices['iPhone 13']});
    await wctx.addInitScript(() => localStorage.setItem('pathway-v3', JSON.stringify({prefs: {stepfree: true, avoidstairs: true, lifts: true, avoidroads: true}, access: {wheelchair: true}})));
    const w = await wctx.newPage(); const werr = []; w.on('pageerror', e => werr.push(e.message));
    await w.goto(URL_, {waitUntil: 'networkidle'});
    await pick(w, 'start', 'Orchard MRT', 'keyboard');
    ok('A: official station result chosen', /^Orchard MRT Station$/.test(await w.locator('#start-search').inputValue()), await w.locator('#start-search').inputValue());
    await pick(w, 'end', 'Paragon', 'keyboard');
    await w.waitForSelector('.route-card', {timeout: 40000});
    await w.waitForSelector('#entrances [data-exit-toggle]', {timeout: 15000});
    ok('A: exits collapsed to the current choice (station centre, not the nearest exit)', /Selected: Station centre/.test(await w.locator('#entrances').innerText()) && await w.locator('#exit-list-start').isHidden());
    await w.locator('[data-exit-toggle=start]').click();
    const exitsText = await w.locator('#entrances').innerText();
    ok('A: station exits offered with official-data label and access caveat', /Official/.test(exitsText) && /step-free access (at exits )?isn’t in open data/.test(exitsText) && /Exit \d/.test(exitsText));
    await w.locator('#entrances [data-exit^="Exit"]').first().click();
    await w.waitForFunction(() => /Exit/.test(document.getElementById('start-search').value), null, {timeout: 10000});
    await w.waitForSelector('.route-card', {timeout: 40000});
    await w.waitForFunction(() => document.querySelectorAll('.access-details').length > 0, null, {timeout: 45000}).catch(() => {});
    const det = await w.locator('.access-details').first().evaluate(d => { d.open = true; return d.innerText; }).catch(() => '');
    ok('A: accessibility details show stairs, lifts, unknowns and the exit caveat', /Stairs\./.test(det) && /Lifts\./.test(det) && /Unknown/.test(det) && /Lift status/.test(det) && /Starts at Orchard MRT Station Exit/.test(det), det.replace(/\s+/g, ' ').slice(-700));
    ok('A: no overclaiming language', !/step-free route|fully accessible|wheelchair accessible|lift is working/i.test(det));
    ok('A: chips on route cards', await w.locator('.route-card .achip').count() > 0);
    await w.locator('#sheet-handle').click(); await w.locator('#sheet-handle').click();
    await w.evaluate(() => { document.getElementById('recovery').open = true; });
    const avoid = w.locator('[data-avoid]');
    if (await avoid.count()) {
      await avoid.first().click();
      await w.waitForFunction(() => window.__pathway.state.exclude.length === 1 && !window.__pathway.state.planning, null, {timeout: 40000});
      ok('A: avoid a lift/stairs/crossing replans around that point', await w.locator('.route-card').count() > 0 && /Avoiding 1 point/.test(await w.locator('#avoid-list').innerText()));
    } else ok('A: avoid list explains when nothing to avoid', /No lifts, stairs or crossings/.test(await w.locator('#avoid-list').innerText()));
    ok('A: no JavaScript errors', werr.length === 0, werr.join(' | '));
    await w.screenshot({path: path.join(OUT, 'scenario-a-wheelchair.png')});
    await wctx.close();
  }

  // ---------------- Destination first (the common case): Pathway says what's next; search comes before map controls in focus order
  {
    const fctx = await browser.newContext({...devices['iPhone 13'], permissions: ['geolocation'], geolocation: ORCHARD});
    const f = await fctx.newPage(); await f.goto(URL_, {waitUntil: 'networkidle'});
    const order = await f.evaluate(() => [...document.querySelectorAll('a[href],button,input,select,summary,canvas,[tabindex]')].filter(e => e.tabIndex >= 0 && !e.disabled && e.offsetParent !== null).map(e => e.id || e.className));
    ok('focus order: From and To come before the map and its buttons', order.indexOf('start-search') > -1 && order.indexOf('start-search') < order.indexOf('locate') && order.indexOf('end-search') < order.findIndex(x => /maplibregl-canvas/.test(x) || x === 'locate'), order.slice(0, 8).join(' > '));
    await pick(f, 'end', 'Paragon', 'touch');
    await f.waitForFunction(() => /Next, choose where you’re starting from/.test(document.getElementById('address-status').textContent), null, {timeout: 5000}).catch(() => {});
    ok('destination first: status says what to do next and focus moves to From', /Next, choose where you’re starting from/.test(await f.locator('#address-status').innerText()) && await f.evaluate(() => document.activeElement.id) === 'start-search');
    ok('destination first: route panel offers "Use my current location"', await f.locator('#next-gps').isVisible());
    await f.locator('#next-gps').tap();
    await f.waitForSelector('.route-card', {timeout: 40000});
    ok('destination first: current location becomes the start and routes load', (await f.locator('#start-search').inputValue()) === 'My location' && await f.locator('.route-card').count() >= 1);
    const routes = await f.evaluate(() => window.__pathway.state.routes.map(r => ({label: r.label, same: !!r.sameAs})));
    if (routes.length === 1 && routes[0].same) ok('same path: one card explains both profiles chose it and why times differ', /same path/.test(await f.locator('.route-card').first().innerText()) && /slower pace/.test(await f.locator('.route-card').first().innerText()));
    else ok('different paths: both profiles shown for comparison', routes.length >= 1, JSON.stringify(routes));
    await f.screenshot({path: path.join(OUT, 'destination-first.png')});
    const g = await fctx.newPage(); await g.goto(URL_, {waitUntil: 'networkidle'});
    await g.locator('#gps-start').tap();
    await g.waitForFunction(() => /Start set to your location/.test(document.getElementById('address-status').textContent), null, {timeout: 10000}).catch(() => {});
    ok('GPS start first: status says to choose a destination next and focus moves to To', /Next, choose a destination/.test(await g.locator('#address-status').innerText()) && await g.evaluate(() => document.activeElement.id) === 'end-search', await g.locator('#address-status').innerText());
    await fctx.close();
  }

  // ---------------- Phase 5 regressions: same-path card on screen, map attribution on phones, 400 % zoom
  {
    // Deterministic same path: send the standard profile's request with the wheelchair costing, so both profiles
    // return the identical route (live data changes, so a real pair can't be relied on).
    const sctx = await browser.newContext({...devices['iPhone 13']});
    await sctx.route(/valhalla1\.openstreetmap\.de\/route\?/, async r => { const u = new URL(r.request().url()), body = JSON.parse(u.searchParams.get('json'));
      body.costing_options = {pedestrian: {type: 'wheelchair'}}; u.searchParams.set('json', JSON.stringify(body)); await r.fulfill({response: await r.fetch({url: u.toString()})}); });
    const s = await sctx.newPage(); await s.goto(URL_, {waitUntil: 'networkidle'});
    await pick(s, 'start', 'Orchard MRT', 'keyboard'); await pick(s, 'end', 'Paragon', 'keyboard');
    await s.waitForSelector('.route-card', {timeout: 40000}); await s.waitForTimeout(600);
    const card = s.locator('.route-card').first(), visible = await card.innerText();
    ok('same path: one card, and the screen says so (not only the screen-reader label)', await s.locator('.route-card').count() === 1 && /same path/.test(visible) && /slower pace/.test(visible) && /same path/.test(await card.getAttribute('aria-label')), visible.replace(/\s+/g, ' ').slice(0, 220));
    await s.waitForSelector('.maplibregl-ctrl-attrib-button', {timeout: 30000});
    const attr = await s.evaluate(() => { const b = document.querySelector('.maplibregl-ctrl-attrib-button'), r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {onTop: h === b || b.contains(h), aboveSheet: r.bottom <= document.getElementById('sheet').getBoundingClientRect().top + 1}; });
    ok('phone: map attribution sits above the journey panel, so it is visible and its focus is not hidden', attr.onTop && attr.aboveSheet, JSON.stringify(attr));
    await s.screenshot({path: path.join(OUT, 'same-path-card.png')});
    await sctx.close();
    // 1280×1024 at 400 % zoom = 320×256 CSS px: the overlay sheet used to cover From and To. 1366×768 at 200 % ≈ 683×330
    // and a short phone-width window (390×400) were still covered by the sheet at its smallest until the threshold was widened.
    for (const [w, h] of [[320, 256], [683, 330], [390, 400]]) {
      const zctx = await browser.newContext({viewport: {width: w, height: h}});
      const z = await zctx.newPage(); await z.goto(URL_, {waitUntil: 'networkidle'});
      const reach = () => z.evaluate(() => ['start-search', 'gps-start', 'end-search', 'swap-address'].filter(id => { const e = document.getElementById(id); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(h === e || e.contains(h)); }));
      const blocked = await reach();
      await pick(z, 'start', 'Orchard MRT', 'keyboard'); await pick(z, 'end', 'Paragon', 'keyboard');
      await z.waitForSelector('.route-card', {timeout: 40000});
      const after = await reach(), hScroll = await z.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      ok(`short window (${w}×${h}): From, To and location buttons are never covered; no sideways scrolling`, !blocked.length && !after.length && !hScroll, JSON.stringify({blocked, after, hScroll}));
      if (w === 320) await z.screenshot({path: path.join(OUT, 'zoom-400.png')});
      await zctx.close();
    }
  }

  // ---------------- Phase 6: Ask Pathway — rule-based conversation over the planner (scenarios A–G from the brief)
  {
    const actx = await browser.newContext({...devices['iPhone 13']});
    await actx.addInitScript(() => {
      localStorage.setItem('pathway-v3', JSON.stringify({prefs: {}, access: {}}));
      window.__said = []; // everything sent to the live regions, to check each reply is announced once
      addEventListener('DOMContentLoaded', () => ['guide-live', 'sr-alert'].forEach(id => new MutationObserver(() => { const t = document.getElementById(id).textContent; if (t) window.__said.push(t); })
        .observe(document.getElementById(id), {childList: true, characterData: true, subtree: true})));
    });
    const a = await actx.newPage(); const aerr = []; a.on('pageerror', e => aerr.push(e.message));
    const askFiles = []; a.on('request', r => { if (/\/ask(-ui)?\.js/.test(r.url())) askFiles.push(r.url()); });
    await a.goto(URL_, {waitUntil: 'networkidle'});
    ok('Ask: conversation code is only downloaded when the Ask tab is opened', askFiles.length === 0, askFiles.join(', '));
    const replies = () => a.locator('#ask-log .msg-pathway');
    const waitReply = n => a.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n && !document.querySelector('#ask-send').disabled, n, {timeout: 90000});
    const send = async t => { const n = await replies().count(); await a.fill('#ask-input', t); await a.press('#ask-input', 'Enter'); await waitReply(n); return replies().last().innerText(); };
    const choose = async label => { const n = await replies().count(); await a.locator('#ask-log .msg-actions button', {hasText: label}).first().click(); await waitReply(n); return replies().last().innerText(); };
    const hasAction = label => a.locator('#ask-log .msg-actions button', {hasText: label}).count().then(c => c > 0);
    await a.click('.tabbar [data-page=ask]'); await a.waitForSelector('#ask-log .msg-pathway');
    ok('Ask: opens at full height on phones, so the conversation isn’t squeezed into half the screen (the handle still collapses it)', await a.evaluate(() => document.getElementById('app').dataset.sheet) === 'full');

    // A — several needs in one casual message: journey + "can't walk far" + "avoid stairs" set up the planner and find routes in one step
    let t = await send('I’m at Orchard MRT and I cant walk far, and I want to avoid stairs. How do I get to Paragon?');
    ok('Ask A: understands the journey and both needs, and finds routes without an extra confirm step', /I’ll prefer fewer recorded stairs and shorter walking for this journey\./.test(t) && (await a.locator('.route-card').count()) > 0, t.slice(0, 200));
    ok('Ask A: the planner shows the same journey and settings', (await a.inputValue('#start-search')) === 'Orchard MRT Station' && (await a.inputValue('#end-search')) === 'Paragon' &&
      await a.evaluate(() => { const p = window.__pathway.state.prefs; return !!(p.avoidstairs && p.shorter); }));
    ok('Ask A: one short line about the preferences, then the routes, with the step-free caveat said once', (t.match(/can’t verify/g) || []).length === 1 && /can’t verify that any route is step-free/.test(t), t.slice(0, 300));
    const cardLabels = await a.locator('.route-card .label').evaluateAll(n => n.map(x => x.firstChild.textContent.trim()));
    const cardTimes = await a.locator('.route-card .time').allInnerTexts();
    const picks = () => replies().last().locator('button.route-pick');
    const pickTimes = await picks().locator('.route-pick-time').allInnerTexts();
    ok('Ask A: route cards in the reply match the planner (same options, same times)', cardLabels.length > 0 && (await picks().count()) === cardLabels.length && cardTimes.every(x => pickTimes.includes(x)), JSON.stringify({cardTimes, pickTimes}));
    ok('Ask A: the selected route card says so to screen readers (aria-pressed)', (await picks().evaluateAll(b => b.filter(x => x.getAttribute('aria-pressed') === 'true').length)) === 1);
    // Mixed needs that pull apart are stated as a trade-off, not hidden
    if (cardLabels.length > 1) ok('Ask A: when “fewer stairs” and “less walking” disagree, the reply says so', /Trade-off: the wheelchair-profile route has fewer recorded stairs/.test(t) || !/wheelchair-profile route has fewer/.test(t), t.slice(0, 400));
    // No sentence anywhere says a route is step-free, safe or accessible (unless it negates it)
    const all = async () => (await replies().allInnerTexts()).join(' ');
    const claims = (await all()).split(/(?<=[.?!])\s+|\n+/).filter(x => /\b(is|are) (step-free|safe|accessible)\b|\bverified accessible\b/i.test(x) && !/n’t|n't|\bnot\b|\bno\b|\bnobody\b|\bnever\b/i.test(x));
    ok('Ask A: never calls a route step-free, safe or verified accessible', claims.length === 0, claims.join(' | '));
    // Choosing a route card selects it on the map and in the planner; the older card becomes plain text
    if (cardLabels.length > 1) {
      const other = await picks().evaluateAll(b => b.findIndex(x => x.getAttribute('aria-pressed') !== 'true'));
      const n = await replies().count(); await picks().nth(other).click(); await waitReply(n);
      ok('Ask: choosing a route card selects it in the planner too', await a.evaluate(i => window.__pathway.state.selected === i, other));
      ok('Ask: earlier route cards become plain text (they can’t act on a changed route)', await a.evaluate(() => [...document.querySelectorAll('#ask-log .msg-pathway')].slice(0, -1).every(m => !m.querySelector('button.route-pick'))));
      ok('Ask: after choosing a card, focus moves to the reply', await a.evaluate(() => document.activeElement.classList.contains('msg-pathway')));
    }
    // Comparison: trade-offs from the data, no verdict
    t = await send('difference between these two routes');
    ok('Ask: comparison lists trade-offs from route data and gives no verdict', cardLabels.length > 1 ? /depends on what matters to you/.test(t) && /(Shorter|Quicker|stair sections)/.test(t) : /same path|One route/.test(t), t.slice(0, 200));
    ok('Ask: comparison invents no ramps or kerb details', !/ramp|kerb/i.test(t.replace(/Unknown for both:[^\n]*/, '')));
    // D — live information it doesn't have
    const before = await a.evaluate(() => window.__said.length);
    t = await send('Is the lift working?');
    ok('Ask D: says live lift information isn’t available', /no live lift information/.test(t), t.slice(0, 120));
    const heard = () => a.evaluate(b => window.__said.slice(b).filter(x => /no live lift information/.test(x)).length, before);
    await a.waitForFunction(b => window.__said.slice(b).some(x => /no live lift information/.test(x)), before, {timeout: 3000}).catch(() => {}); // live regions are set after a short delay
    await a.waitForTimeout(800); // and give a duplicate time to show up
    ok('Ask F: a typed reply is announced exactly once', (await heard()) === 1, String(await heard()));
    ok('Ask F: focus stays in the message field after typing', await a.evaluate(() => document.activeElement.id === 'ask-input'));
    // A question about something the data can't answer gets a "no data" reply, not "I didn't understand"
    t = await send('Are there any accessible entrances?');
    ok('Ask: entrance question says Pathway has no entrance data (and doesn’t claim one)', /no data on accessible entrances/.test(t) && !/didn’t understand/.test(t), t.slice(0, 160));
    // C — an unexpected barrier: choose the staircase to avoid
    if (cardLabels.includes('Standard walking route')) {
      const std = cardLabels.indexOf('Standard walking route');
      if (!(await a.evaluate(i => window.__pathway.state.selected === i, std))) { await send('Show the route options'); await a.click('.route-card >> nth=' + std); await a.click('.tabbar [data-page=ask]'); }
      t = await send('I can’t take this staircase');
      const opts = await a.locator('#ask-log .msg-actions button', {hasText: 'Stairs at step'}).count();
      ok('Ask C: lists the staircases on the route to choose from (nothing changes yet)', opts > 0 && await hasAction('Keep this route') || /don’t list any stairs/.test(t), t.slice(0, 120));
      if (opts) {
        t = await choose('Stairs at step');
        ok('Ask C: recalculates and reports honestly what changed', /Pathway can’t confirm the new route is accessible/.test(t) && /(fewer than before|still has)/.test(t) && await hasAction('Stop avoiding it'), t.slice(0, 200));
        await choose('Stop avoiding it');
      }
    } else ok('Ask C: (only one route returned; avoid flow covered by unit tests)', true);
    // F — changing your mind, then undo
    await send('avoid stairs');
    t = await send('Actually stairs are fine');
    ok('Ask F: “stairs are fine” turns Avoid stairs off', /I’ll stop preferring fewer recorded stairs/.test(t) && await a.evaluate(() => !window.__pathway.state.prefs.avoidstairs), t.slice(0, 120));
    t = await send('undo');
    ok('Ask F: typing “undo” restores the setting', /restored/.test(t) && await a.evaluate(() => !!window.__pathway.state.prefs.avoidstairs), t.slice(0, 120));
    t = await send('I don’t use a wheelchair');
    ok('Ask F: “I don’t use a wheelchair” never turns wheelchair settings on', await a.evaluate(() => !window.__pathway.state.access.wheelchair && !window.__pathway.state.prefs.stepfree), t.slice(0, 120));
    // E — unsupported, then again: a different, shorter reply pointing to the planner; the route is kept
    const routesBefore = await a.locator('.route-card').count();
    t = await send('Book me a taxi');
    ok('Ask E: an unsupported request is named as such, with alternatives', /can’t book or order anything/.test(t) && await hasAction('Open the planner'), t.slice(0, 120));
    const t2 = await send('Order me some food');
    ok('Ask E: asking again doesn’t repeat the same message, and suggests the planner', t2 !== t && /planner might be quicker/.test(t2) && await hasAction('Use the planner'), t2.slice(0, 160));
    t = await send('What is the capital of France');
    ok('Ask E: something it can’t match says so plainly (no guessing)', /(didn’t understand|can’t match)/.test(t), t.slice(0, 120));
    ok('Ask E: the route is still there after unsupported requests', (await a.locator('.route-card').count()) === routesBefore);
    // F — semantics and keyboard
    ok('Ask F: message field has a visible label; log is a list with who-said-what on every message', await a.evaluate(() => {
      const i = document.getElementById('ask-input'), log = document.getElementById('ask-log');
      return i.labels.length === 1 && i.labels[0].offsetParent !== null && log.tagName === 'OL' && [...log.children].every(li => /^(You|Pathway)$/.test(li.querySelector('.who').textContent));
    }));
    ok('Ask F: only the newest reply keeps action buttons (old buttons can’t act on a changed route)', await a.evaluate(() => [...document.querySelectorAll('#ask-log .msg-pathway')].slice(0, -1).every(m => !m.querySelector('.msg-actions'))));
    // Layout on a phone
    const lay = await a.evaluate(() => { const f = document.getElementById('ask-form').getBoundingClientRect(), tb = document.querySelector('.tabbar').getBoundingClientRect();
      const small = [...document.querySelectorAll('#ask .btn, #ask .chip-sm, #ask-input')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 24).length;
      return {clear: f.bottom <= tb.top + 1, small, hScroll: document.documentElement.scrollWidth > innerWidth + 1}; });
    ok('Ask: on a phone the message field sits above the tab bar; targets ≥ 24 px; no sideways scrolling', lay.clear && !lay.small && !lay.hScroll, JSON.stringify(lay));
    await a.screenshot({path: path.join(OUT, 'ask-phone.png')});
    // Switching views keeps the route
    const selBefore = await a.evaluate(() => window.__pathway.state.selected);
    await a.click('.tabbar [data-page=planner]');
    ok('Ask: switching to the planner keeps the routes and the selection', (await a.locator('.route-card').count()) === cardLabels.length && await a.evaluate(s => window.__pathway.state.selected === s, selBefore));
    await a.click('.tabbar [data-page=ask]');
    ok('Ask: the conversation is still there when you come back', (await replies().count()) > 5);
    ok('Ask: no JavaScript errors', !aerr.length, aerr.join(' | '));
    await actx.close();

    // Keyboard only on desktop, conversation beside the map
    const kctx = await browser.newContext({viewport: {width: 1280, height: 860}});
    const kp = await kctx.newPage(); await kp.goto(URL_, {waitUntil: 'networkidle'});
    await kp.locator('.tabbar [data-page=ask]').focus(); await kp.keyboard.press('Enter'); await kp.waitForSelector('#ask-log .msg-pathway');
    ok('Ask (keyboard): opening the tab moves focus to its heading', await kp.evaluate(() => document.activeElement.id === 'ask-heading'));
    // B — an ambiguous place: asks which one, offering the matches as buttons, instead of guessing
    await kp.locator('#ask-input').focus(); await kp.keyboard.type('Raffles to Paragon'); await kp.keyboard.press('Tab');
    ok('Ask (keyboard): Tab goes from the message field to Send', await kp.evaluate(() => document.activeElement.id === 'ask-send'));
    await kp.keyboard.press('Enter'); await kp.waitForSelector('#ask-log .msg-actions button', {timeout: 30000});
    const bt = await kp.locator('#ask-log .msg-pathway').last().innerText();
    const opts = await kp.locator('#ask-log .msg-actions button').allInnerTexts();
    ok('Ask B: an ambiguous place gets a question with the matching places, not a guess', /did you mean by “raffles”/.test(bt) && opts.some(o => /Raffles City/.test(o)) && opts.some(o => /Raffles Place/.test(o)) && (await kp.locator('.route-card').count()) === 0, JSON.stringify(opts));
    ok('Ask (desktop): the map stays visible beside the conversation', await kp.evaluate(() => { const m = document.getElementById('map').getBoundingClientRect(); return m.width > 500 && m.left >= 300; }));
    await kp.locator('#ask-log .msg-actions button', {hasText: 'Raffles City'}).click();
    await kp.waitForFunction(() => document.querySelectorAll('#ask-log .msg-pathway:last-child button.route-pick, #ask-log li:last-child button.route-pick').length > 0 || /routing service/.test([...document.querySelectorAll('#ask-log .msg-pathway')].pop().innerText), null, {timeout: 90000});
    ok('Ask B: after choosing, routes are found from the chosen place', (await kp.inputValue('#start-search')) === 'Raffles City');
    ok('Ask (desktop): reply bubbles stay a readable width', await kp.evaluate(() => Math.max(...[...document.querySelectorAll('#ask-log .msg-pathway')].map(m => m.getBoundingClientRect().width)) <= 720));
    await kp.waitForTimeout(800);
    await kp.screenshot({path: path.join(OUT, 'ask-desktop.png')});
    await kctx.close();
  }

  // ---------------- Search reliability: primary fails → paused suggestions → explicit search uses the backup
  {
    const sctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
    await sctx.route(/photon\.komoot\.io/, r => r.fulfill({status: 429, headers: {'access-control-allow-origin': '*'}, body: '{}'}));
    const sp = await sctx.newPage(); await sp.goto(URL_, {waitUntil: 'networkidle'});
    await sp.fill('#end-search', 'paragon'); await sp.waitForTimeout(1200);
    ok('search: primary failure is explained, not silent', /busy|paused/i.test(await sp.locator('#address-status').innerText()), await sp.locator('#address-status').innerText());
    await sp.locator('#end-search').press('Enter');
    await sp.waitForSelector('#end-suggestions [role=option]', {timeout: 15000}).catch(() => {});
    ok('search: explicit search falls back to the backup service', /backup/.test(await sp.locator('#address-status').innerText()) && /Paragon/.test(await sp.locator('#end-suggestions').innerText()), await sp.locator('#address-status').innerText());
    await sp.fill('#start-search', 'somerset mrt'); await sp.waitForTimeout(1200);
    ok('search: official MRT stations still found while the service is down', /Somerset MRT Station/.test(await sp.locator('#start-suggestions').innerText()));
    await sctx.close();
  }

  // ---------------- Scenario D: Deaf / hard of hearing — visual-only alerts, nothing depends on sound
  {
    const dctx2 = await browser.newContext({...devices['iPhone 13'], permissions: ['geolocation'], geolocation: ORCHARD});
    await dctx2.addInitScript(() => {
      localStorage.setItem('pathway-v3', JSON.stringify({prefs: {stepfree: true, lifts: true, visual: true, spoken: true}}));
      window.__spoken = []; Object.defineProperty(window, 'speechSynthesis', {value: {speaking: false, cancel() {}, getVoices: () => [], speak(u) { window.__spoken.push(u.text); }}, configurable: true});
      window.__toasts = []; addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__toasts.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'), {childList: true, characterData: true, subtree: true}));
    });
    const d2 = await dctx2.newPage(); await d2.goto(URL_, {waitUntil: 'networkidle'});
    await d2.click('[data-sample=orchard]'); await d2.waitForSelector('.route-card', {timeout: 40000});
    await d2.locator('#cta-start').click(); await d2.waitForTimeout(1500);
    const toasts = await d2.evaluate(() => window.__toasts.join(' | '));
    ok('D: guidance updates appear on screen, never spoken', /Guidance started/.test(toasts) && (await d2.evaluate(() => window.__spoken.length)) === 0, toasts.slice(0, 80));
    await dctx2.close();
  }

  // ---------------- audio mode: plan and follow a journey without the map
  {
    const actx = await browser.newContext({...devices['iPhone 13'], permissions: ['geolocation'], geolocation: ORCHARD});
    await actx.addInitScript(() => {
      window.__spoken = [];
      const fake = {speaking: false, pending: false, paused: false, cancel() { this.speaking = false; }, getVoices: () => [],
        speak(u) { window.__spoken.push(u.text); this.speaking = true; setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 30); }};
      Object.defineProperty(window, 'speechSynthesis', {value: fake, configurable: true});
    });
    const a = await actx.newPage(); const aerr = []; a.on('pageerror', e => aerr.push(e.message));
    const tileReqs = []; a.on('request', r => { if (/onemap\.gov\.sg\/maps|openfreemap|maplibre-gl\.js/.test(r.url())) tileReqs.push(r.url()); });
    await a.goto(URL_ + '?mode=audio', {waitUntil: 'networkidle'});
    ok('audio mode: map not downloaded', !(await a.evaluate(() => !!window.maplibregl)) && tileReqs.filter(u => !/maplibre-gl\.js/.test(u)).length === 0, tileReqs.length + ' map requests');
    ok('audio mode: guidance controls visible without map', await a.locator('#guide-start').isVisible() && !(await a.locator('#map').isVisible()));
    await pick(a, 'start', 'Orchard MRT', 'keyboard'); await pick(a, 'end', 'Somerset MRT', 'keyboard');
    await a.waitForSelector('.route-card', {timeout: 40000});
    const label = await a.locator('.route-card').first().getAttribute('aria-label');
    ok('route card has a concise spoken label', /minutes/.test(label) && /Not verified/.test(label), label);
    await a.waitForFunction(() => window.__spoken.some(t => /routes? found/.test(t)), null, {timeout: 5000}).catch(() => {});
    ok('route comparison spoken', (await a.evaluate(() => window.__spoken.join(' | '))).includes('Option 1'));
    await a.waitForFunction(() => window.__pathway.speaker.history.some(t => /^Accessibility details ready/.test(t)), null, {timeout: 45000}).catch(() => {});
    const accSpoken = await a.evaluate(() => window.__pathway.speaker.history.find(t => /^Accessibility details ready/.test(t)) || '');
    ok('B: accessibility summary spoken, separating recorded facts from unknowns', /recorded/.test(accSpoken) && /Unknown: lift status/.test(accSpoken), accSpoken.slice(0, 140));
    await a.locator('#guide-start').click();
    await a.waitForFunction(() => window.__pathway.speaker.history.some(t => t.startsWith('Guidance started')), null, {timeout: 5000});
    ok('guidance start summary includes limits', /can’t detect crossings, obstacles or entrances/.test(await a.evaluate(() => window.__pathway.speaker.history.find(t => t.startsWith('Guidance started')))));
    const pts = await a.evaluate(() => { const r = window.__pathway.state.routes[window.__pathway.state.selected]; const s = r.steps.find((x, i) => i > 1 && x.shape_index > 2); return {p: r.geometry[Math.max(0, s.shape_index - 1)], all: r.geometry}; });
    await actx.setGeolocation({latitude: pts.p[0], longitude: pts.p[1], accuracy: 8});
    await a.waitForFunction(() => window.__spoken.some(t => /^In about/.test(t)), null, {timeout: 15000}).catch(() => {});
    ok('upcoming instruction spoken near the maneuver', await a.evaluate(() => window.__spoken.some(t => /^In about/.test(t))), (await a.evaluate(() => window.__spoken.slice(-2).join(' | '))));
    await a.locator('#guide-pause').click();
    const before = await a.evaluate(() => window.__spoken.length);
    await actx.setGeolocation({latitude: 1.3150, longitude: 103.8450, accuracy: 8});
    await a.waitForFunction(() => document.getElementById('journey-badge').textContent === 'POSSIBLY OFF ROUTE', null, {timeout: 15000}).catch(() => {});
    ok('paused voice stays silent but screen shows off-route', (await a.evaluate(() => window.__spoken.length)) === before && await a.locator('#journey-badge').innerText() === 'POSSIBLY OFF ROUTE',
      await a.locator('#journey-badge').innerText() + ' / ' + await a.locator('#gps-status').innerText() + ' / ' + await a.evaluate(n => window.__spoken.slice(n).join(' | '), before));
    await a.locator('#journey-announce').click();
    ok('repeat speaks the latest instruction even when paused', (await a.evaluate(() => window.__spoken.length)) > before);
    await a.locator('#guide-pause').click();
    await a.locator('#where-am-i').click();
    await a.waitForFunction(() => window.__spoken.some(t => /Approximately near|no nearby place/.test(t)), null, {timeout: 15000}).catch(() => {});
    ok('"Where am I?" speaks an approximate place', await a.evaluate(() => window.__spoken.some(t => /Approximately near|no nearby place/.test(t))), await a.evaluate(() => window.__spoken.slice(-1)[0]));
    await a.locator('#voice-settings summary').click(); await a.locator('#set-target-sr').check();
    const spokenBefore = await a.evaluate(() => window.__spoken.length);
    await actx.setGeolocation({latitude: pts.all[3][0], longitude: pts.all[3][1], accuracy: 8});
    await a.waitForFunction(() => /near the route|Back/.test(document.getElementById('guide-live').textContent + document.getElementById('sr-alert').textContent), null, {timeout: 15000}).catch(() => {});
    ok('screen-reader channel: live region instead of a second voice', (await a.evaluate(() => window.__spoken.length)) === spokenBefore && (await a.evaluate(() => document.getElementById('guide-live').textContent + document.getElementById('sr-alert').textContent)).length > 0, await a.evaluate(() => document.getElementById('guide-live').textContent));
    await a.locator('#guide-stop').click();
    ok('stop ends guidance', await a.locator('#guide-start').isEnabled() && await a.locator('#follow-gps').getAttribute('aria-pressed') === 'false');
    const all = await a.evaluate(() => window.__spoken.join(' '));
    ok('no confident safety commands spoken', !/cross now|path (ahead )?is clear|it is safe to/i.test(all));
    ok('audio mode: no JavaScript errors', aerr.length === 0, aerr.join(' | '));
    await a.locator('#show-map').click(); await a.waitForSelector('#map canvas', {timeout: 30000});
    ok('audio mode: map available on request', await a.locator('#map canvas').isVisible());
    await actx.close();
  }

  // ---------------- keyboard + focus management (desktop)
  const kctx = await browser.newContext({viewport: {width: 1440, height: 900}});
  const k = await kctx.newPage(); await k.goto(URL_, {waitUntil: 'networkidle'});
  await k.keyboard.press('Tab'); ok('skip link is first tab stop', await k.evaluate(() => document.activeElement.className) === 'skip-link');
  await k.focus('#report'); await k.keyboard.press('Enter');
  const seen = new Set(); for (let i = 0; i < 12; i++) { await k.keyboard.press('Tab'); seen.add(await k.evaluate(() => !!document.activeElement.closest('#modal'))); }
  ok('focus trapped in dialog', !seen.has(false));
  await k.keyboard.press('Escape'); ok('focus returns to opener on close', await k.evaluate(() => document.activeElement.id) === 'report');
  await k.fill('#start-search', 'Paragon'); await k.waitForSelector('#start-suggestions [role=option]', {timeout: 20000});
  await k.keyboard.press('ArrowDown'); await k.keyboard.press('ArrowDown');
  ok('aria-activedescendant tracks arrow keys', (await k.getAttribute('#start-search', 'aria-activedescendant')) === 'start-opt-1');
  await k.keyboard.press('Escape'); ok('Escape closes suggestions', await k.getAttribute('#start-search', 'aria-expanded') === 'false');
  // API failure handling
  await k.route('**/valhalla1.openstreetmap.de/**', r => r.fulfill({status: 503, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: '{}'}));
  await k.evaluate(() => { const s = window.__pathway.state; s.start = {name: 'A', lat: 1.3046, lng: 103.8318}; s.end = {name: 'B', lat: 1.3004, lng: 103.839}; });
  await k.evaluate(() => document.getElementById('plan').click()); await k.waitForSelector('.route-card', {timeout: 10000});
  ok('routing failure falls back to labelled illustration', /Straight-line illustration/.test(await k.locator('#routes').innerText()) && /routing service/i.test(await k.locator('#toast').innerText()));
  await kctx.setOffline(true); await k.evaluate(() => dispatchEvent(new Event('offline')));
  ok('offline banner', await k.locator('#offline-banner').isVisible());
  await kctx.close();

  // Experimental on-device text reading (a photo of a sign; no camera stream, nothing uploaded)
  {
    const vctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
    const v = await vctx.newPage(); const uploads = [];
    const allowed = [new URL(URL_).host, 'www.onemap.gov.sg', 'tiles.openfreemap.org', 'photon.komoot.io', 'valhalla1.openstreetmap.de'];
    v.on('request', r => { const u = new URL(r.url()); if (r.method() !== 'GET' || (u.protocol.startsWith('http') && !allowed.includes(u.host))) uploads.push(r.method() + ' ' + r.url()); });
    await v.goto(URL_, {waitUntil: 'networkidle'});
    ok('camera reader not loaded until asked', !(await v.evaluate(() => !!window.PathwayVision || !!window.Tesseract)));
    await v.locator('#sheet-handle').click(); await v.locator('#sheet-handle').click();
    await v.locator('#vision-details summary').click();
    await v.setInputFiles('#vision-input', path.join(__dirname, 'fixtures', 'sign-exit-b.jpg'));
    await v.waitForFunction(() => !document.getElementById('vision-result').hidden || /isn’t available/.test(document.getElementById('vision-status').textContent), null, {timeout: 120000});
    const res = await v.locator('#vision-result').innerText().catch(() => '');
    ok('on-device text reading of a sign photo', /EXIT B/i.test(res) && /Orchard Road/i.test(res) && /may be incomplete or wrong/.test(res), res || await v.locator('#vision-status').innerText());
    ok('no photo upload or non-GET requests', uploads.length === 0, uploads.join(' '));
    await vctx.close();
  }

  // GPS permission denied
  const dctx = await browser.newContext({viewport: {width: 390, height: 844}, permissions: []});
  const d = await dctx.newPage(); await d.goto(URL_, {waitUntil: 'networkidle'});
  await d.click('#locate'); await d.waitForFunction(() => /permission|available|long/i.test(document.getElementById('gps-status').textContent), null, {timeout: 20000}).catch(() => {});
  ok('GPS denial explained', /permission|available|long/i.test(await d.locator('#gps-status').innerText()), await d.locator('#gps-status').innerText());
  await dctx.close();

  // ---------------- zoom / reflow: 320 CSS px (= 1280 px at 400% zoom) with Larger text on
  {
    const c = await browser.newContext({viewport: {width: 320, height: 640}, hasTouch: true, isMobile: true});
    await c.addInitScript(() => localStorage.setItem('pathway-v3', JSON.stringify({prefs: {stepfree: true, lifts: true, large: true}})));
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await p.click('[data-sample=orchard]'); await p.waitForSelector('.route-card', {timeout: 40000}).catch(() => {}); await p.waitForTimeout(800);
    const r = await p.evaluate(() => ({overflow: document.documentElement.scrollWidth > innerWidth + 1, font: getComputedStyle(document.documentElement).fontSize}));
    ok('320px + larger text: no horizontal overflow', !r.overflow && r.font === '19px', JSON.stringify(r));
    const ov = await p.evaluate(overlaps);
    ok('320px + larger text: no overlapping controls', ov.length === 0, ov.join(', '));
    await p.screenshot({path: path.join(OUT, 'reflow-320-large-text.png')});
    await c.close();
  }

  // ---------------- responsive + automated accessibility
  const axeSrc = AXE && fs.existsSync(AXE) ? fs.readFileSync(AXE, 'utf8') : null;
  for (const [w, h, name] of [[375, 812, 'mobile-375'], [390, 844, 'mobile-390'], [768, 1024, 'tablet-768'], [1024, 768, 'tablet-1024'], [1440, 900, 'desktop-1440']]) {
    const c = await browser.newContext({viewport: {width: w, height: h}, hasTouch: w < 1100, isMobile: w < 600, deviceScaleFactor: 1, bypassCSP: !!AXE});
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    if (w < 600) ok(name + ': collapsed sheet shows no empty action before places are chosen', await p.locator('#plan').isHidden());
    if (w === 390) ok('service worker registered under /pathway/', /\/pathway\/$/.test(await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(r => r.scope), new Promise(r => setTimeout(() => r('none'), 8000))]))));
    await p.click('[data-sample=orchard]'); await p.waitForSelector('.route-card', {timeout: 40000}).catch(() => {});
    await p.waitForTimeout(1200);
    const m = await p.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > innerWidth + 1;
      const small = [...document.querySelectorAll('button,input,select,a[href]')].filter(e => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width && r.height && st.visibility !== 'hidden' && !e.closest('.maplibregl-ctrl,.hidden,.visually-hidden,.skip-link') && r.top < innerHeight && r.bottom > 0 && (r.height < 44 && r.width < 44 || r.height < 32); }).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
      return {overflow, small};
    });
    ok(name + ': no horizontal overflow', !m.overflow);
    const ov = await p.evaluate(overlaps);
    ok(name + ': map controls clear of search card, sheet and attribution', ov.length === 0, ov.join(', '));
    ok(name + ': touch targets ≥44px', m.small.length === 0, m.small.join(', '));
    await p.screenshot({path: path.join(OUT, name + '.png')});
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], exclude: [['.maplibregl-canvas-container']]})).violations.map(x => x.id + '(' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join('; ')));
      ok(name + ': axe WCAG 2.2 AA', v.length === 0, v.join(' | '));
    }
    await c.close();
  }
  // Audio mode and the camera panel pass automated checks too
  if (axeSrc) for (const [w, h] of [[390, 844], [1024, 768]]) {
    const c = await browser.newContext({viewport: {width: w, height: h}, hasTouch: true, isMobile: w < 600, bypassCSP: true});
    const p = await c.newPage(); await p.goto(URL_ + '?mode=audio', {waitUntil: 'networkidle'});
    await p.locator('#vision-details summary').click(); await p.locator('#voice-settings summary').click();
    // Look at what was just opened (otherwise the next target can straddle the sticky tab bar at this scroll position).
    await p.evaluate(() => document.getElementById('voice-settings').scrollIntoView({block: 'center'}));
    const m = await p.evaluate(() => [...document.querySelectorAll('button,input,select,summary')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest('.visually-hidden,.skip-link') && getComputedStyle(e).visibility !== 'hidden' && (r.height < 24 || r.width < 24); }).map(e => e.id || e.tagName));
    ok('audio mode ' + w + 'px: targets ≥24px', m.length === 0, m.join(', '));
    await p.screenshot({path: path.join(OUT, 'audio-mode-' + w + '.png'), fullPage: false});
    await p.addScriptTag({content: axeSrc});
    const v = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']})).violations.map(x => x.id + ': ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join('; ')));
    ok('audio mode ' + w + 'px: axe WCAG 2.2 AA', v.length === 0, v.join(' | '));
    await c.close();
  }
  // High-contrast mode still works and passes automated checks
  if (axeSrc) {
    const c = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, bypassCSP: true});
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await p.locator('#sheet-handle').click(); await p.locator('#sheet-handle').click();
    await p.locator('#prefs-change').click(); await p.locator('#pref-display > summary').click(); await p.locator('[data-pref=contrast]').check();
    ok('high-contrast mode applies', await p.evaluate(() => document.documentElement.classList.contains('pw-contrast')));
    await p.screenshot({path: path.join(OUT, 'mobile-390-high-contrast.png')});
    await p.addScriptTag({content: axeSrc});
    const v = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], exclude: [['.maplibregl-canvas-container']]})).violations.map(x => x.id));
    ok('high contrast: axe WCAG 2.2 AA', v.length === 0, v.join(', '));
    await c.close();
  }
  // Ask Pathway: automated checks at phone, tablet and desktop sizes, with high contrast + larger text, in Audio mode,
  // and with reduced motion. (Automated checks don't show that the conversation is usable; see docs/ask-pathway.md.)
  for (const [w, h, name, prefs, extra] of [[390, 844, 'ask-390', {}, {}], [768, 1024, 'ask-768', {}, {}], [1280, 860, 'ask-1280', {}, {}],
    [320, 640, 'ask-320-large-contrast', {large: true, contrast: true}, {reducedMotion: 'reduce'}], [390, 844, 'ask-audio-mode', {}, {}]]) {
    const c = await browser.newContext({viewport: {width: w, height: h}, hasTouch: w < 1100, isMobile: w < 600, bypassCSP: !!axeSrc, ...extra});
    await c.addInitScript(p => localStorage.setItem('pathway-v3', JSON.stringify({prefs: {stepfree: true, lifts: true, ...p}})), prefs);
    const p = await c.newPage(); await p.goto(URL_ + (name === 'ask-audio-mode' ? '?mode=audio' : ''), {waitUntil: 'networkidle'});
    await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
    for (const q of ['What can you do?', 'Orchard MRT to Paragon']) { const n = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', q); await p.press('#ask-input', 'Enter');
      await p.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n, n, {timeout: 30000}); }
    // let the reply's smooth scroll finish: mid-scroll, a chip passing under the fixed tab bar reads as "obscured"
    await p.waitForFunction(() => new Promise(r => { const pos = () => document.getElementById('app').scrollTop + ',' + document.getElementById('sheet-content')?.scrollTop; const a = pos(); setTimeout(() => r(a === pos()), 400); }), null, {timeout: 10000});
    const m = await p.evaluate(() => ({hScroll: document.documentElement.scrollWidth > innerWidth + 1,
      small: [...document.querySelectorAll('#ask button, #ask input')].filter(e => e.offsetParent && !e.closest('.visually-hidden') && (e.getBoundingClientRect().height < 24 || e.getBoundingClientRect().width < 24)).map(e => e.id || e.textContent.trim().slice(0, 20))}));
    ok(name + ': no sideways scrolling, targets ≥ 24 px', !m.hScroll && !m.small.length, JSON.stringify(m));
    if (name === 'ask-320-large-contrast') await p.screenshot({path: path.join(OUT, name + '.png')});
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], exclude: [['.maplibregl-canvas-container']]})).violations.map(x => x.id + '(' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join('; ')));
      ok(name + ': axe WCAG 2.2 AA', v.length === 0, v.join(' | '));
    }
    await c.close();
  }
  await browser.close();
  const failed = results.filter(r => !r.pass);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
