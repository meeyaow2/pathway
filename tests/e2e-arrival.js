// Browser tests for Phase 7: Journey Preview, arrival details and cautious arrival (run like tests/e2e.js).
//   node tests/serve.js &   then   node tests/e2e-arrival.js      Optional: AXE_PATH=/path/to/axe.min.js, SHOT_DIR=…
// Routing (Valhalla) is live; search uses the recorded fixtures. Automated checks don't show that the preview is
// understandable or that arrival messages help on a real street: that needs device and participant testing.
const {chromium, devices} = require('playwright');
const fs = require('fs'), path = require('path');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const OUT = process.env.SHOT_DIR || path.join(__dirname, 'screenshots');
const axeSrc = process.env.AXE_PATH ? fs.readFileSync(process.env.AXE_PATH, 'utf8') : '';
const {useRecordedSearch} = require('./fixtures/search.js');
const results = []; const ok = (name, pass, info = '') => { results.push({name, pass, info}); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const SPEECH = () => {
  window.__spoken = [];
  const fake = {speaking: false, pending: false, paused: false, cancel() { this.speaking = false; }, getVoices: () => [],
    speak(u) { window.__spoken.push(u.text); this.speaking = true; setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 30); }};
  Object.defineProperty(window, 'speechSynthesis', {value: fake, configurable: true});
};
async function pick(page, which, query, nth = 0) {
  const input = page.locator('#' + which + '-search');
  await input.click(); await input.fill(query);
  await page.waitForSelector('#' + which + '-suggestions [role=option]', {timeout: 20000});
  await page.locator('#' + which + '-suggestions [role=option]').nth(nth).click();
}
async function plan(page, from, to) {
  await pick(page, 'start', from); await pick(page, 'end', to);
  await page.waitForSelector('#journey-overview:not(.hidden)', {timeout: 45000});
  await page.waitForFunction(() => { const s = window.__pathway.state; return s.summaries[s.selected] && !s.summaries[s.selected].loading; }, null, {timeout: 60000}).catch(() => {});
}
const text = (page, sel) => page.locator(sel).innerText().then(t => t.replace(/\s+/g, ' ').trim());
const facts = page => page.evaluate(() => {
  const s = window.__pathway.state, r = s.routes[s.selected], a = window.PathwayArrival.describe(r, s.end, {});
  return {label: r.label, gap: a && a.gap, gapRounded: a && a.gapRounded, mention: a && a.mention, kind: a && a.point.kind, last: r.steps[r.steps.length - 1], end: s.end};
});
const NO_CLAIM = /\b(accessible entrance is|step-free entrance|you have arrived|you’ve arrived at|entrance (is|has been) verified|safe to)\b/i;

(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch();
  const gaps = [];

  // ---------------- A + G: Orchard MRT → Paragon (a building with no entrance data), on a phone
  {
    const c = await useRecordedSearch(await browser.newContext({...devices['iPhone 13']}));
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(URL_, {waitUntil: 'networkidle'});
    ok('A: no preview before a route exists', await p.locator('#journey-overview').evaluate(e => e.classList.contains('hidden')));
    await plan(p, 'Orchard MRT', 'Paragon');
    const f = await facts(p); gaps.push(['Orchard MRT Station → Paragon', f.label, f.gapRounded]);
    const pv = await text(p, '#preview-body'), card = await text(p, '.route-card[aria-pressed=true], .route-card.selected');
    ok('A: preview level 1 shows the trip and the selected route', /Orchard MRT Station to Paragon/.test(pv) && pv.includes(f.label), pv.slice(0, 120));
    const [time, dist] = (await p.locator('.preview-route').innerText()).split(' · ').slice(1);
    ok('A: preview time and distance match the selected route card', card.includes(time) && card.includes(dist), time + ' / ' + dist + ' vs ' + card.slice(0, 80));
    ok('A: preview level 2 has recorded facts, arrival and unknowns with confidence labels', /Recorded in map data:/.test(pv) && /Arrival:/.test(pv) && /Not known:/.test(pv) && await p.locator('#preview-body .conf').count() >= 3, pv.slice(0, 260));
    ok('A: the route-end gap is stated from real coordinates (' + Math.round(f.gap) + ' m)', f.mention ? pv.includes('Route ends about ' + f.gapRounded + ' m from Paragon’s map point. Entrance not verified.') : /Route ends at Paragon’s map point\. Entrance not verified\./.test(pv), pv);
    ok('A: level 3 is collapsed by default', !(await p.locator('#preview-more').evaluate(d => d.open)));
    await p.locator('#preview-more > summary').click();
    const det = await text(p, '#preview-detail');
    ok('A: arrival details separate destination, map point, route end and entrance', /Destination Paragon/.test(det) && /Map point .*not an entrance/.test(det) && /Route ends .*measured in a straight line/.test(det) && /Entrance .*Unknown .*no entrance data/.test(det), det.slice(0, 400));
    ok('G: missing entrance data is stated, with sources', /Sources Photon search \(OpenStreetMap data\)\. Route end: Valhalla/.test(det) && /no entrance dataset is connected/.test(det), det.slice(-400));
    ok('A: nothing claims an entrance, arrival or safety', !NO_CLAIM.test(pv + det));
    ok('A: last direction says it is the end of the mapped route, not an arrival', /^End of the mapped route\./.test(f.last.instruction) && f.last.kind === 'arrive', f.last.instruction);
    const acc = (await p.locator('.access-details[data-i="0"]').textContent()).replace(/\s+/g, ' '); // the route card's collapsed details
    ok('A: accessibility summary uses the same arrival wording', f.mention ? acc.includes('Ends about ' + f.gapRounded + ' m from the destination’s map point') : /Ends close to the destination’s map point/.test(acc), acc.slice(-300));
    // The other route option: preview follows the selection.
    const cards = p.locator('.route-card');
    if (await cards.count() > 1) {
      await cards.nth(1).click(); await p.waitForTimeout(400);
      const f2 = await facts(p), pv2 = await text(p, '#preview-body');
      ok('A: preview updates when another route is selected', pv2.includes(f2.label) && f2.label !== f.label, f2.label);
      gaps.push(['Orchard MRT Station → Paragon', f2.label, f2.gapRounded]);
      await cards.nth(0).click();
    }
    // "Show all steps" and "Choose a station exit" go where they say.
    await p.locator('#preview-steps').click();
    ok('A: "Show all steps" opens the directions and moves focus there', await p.locator('#steps-more').evaluate(d => d.open) && await p.evaluate(() => document.activeElement.id) === 'details-title');
    ok('A: no JavaScript errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }

  // ---------------- B: Novena MRT → Tan Tock Seng Hospital (a large site: the map point is not an entrance)
  {
    const c = await useRecordedSearch(await browser.newContext({viewport: {width: 1440, height: 900}}));
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await plan(p, 'Novena MRT', 'Tan Tock Seng');
    const f = await facts(p); gaps.push(['Novena MRT Station → Tan Tock Seng Hospital', f.label, f.gapRounded]);
    await p.locator('#preview-more > summary').click();
    const all = await text(p, '#journey-overview');
    ok('B: hospital arrival is a map point, entrance unknown', /Map point .*not an entrance/.test(all) && /no entrance data for this place/.test(all) && !NO_CLAIM.test(all), all.slice(0, 200));
    await c.close();
  }

  // ---------------- C: an official MRT exit as the destination
  {
    const c = await useRecordedSearch(await browser.newContext({...devices['Pixel 7']}));
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await plan(p, 'Paragon', 'Somerset MRT');
    await p.waitForSelector('#entrances [data-exit-toggle=end]', {timeout: 15000});
    await p.locator('[data-exit-toggle=end]').click(); // Phase 8: exits are collapsed behind "Change exit"
    await p.locator('#exit-list-end [data-exit^="Exit"]').first().click();
    await p.waitForFunction(() => !!(window.__pathway.state.end && window.__pathway.state.end.exit), null, {timeout: 15000});
    await p.waitForSelector('#journey-overview:not(.hidden)', {timeout: 45000});
    await p.waitForTimeout(1500);
    const f = await facts(p); gaps.push([f.end.name + ' (from Paragon)', f.label, f.gapRounded]);
    await p.locator('#preview-more > summary').click();
    const all = await text(p, '#journey-overview');
    ok('C: exit arrival is the official LTA location, access unknown', f.kind === 'exit' && /Official exit location \S* ?Official The official location of Somerset MRT Station Exit/.test(all) && /LTA MRT station exits \(data\.gov\.sg\), updated/.test(all) && /lift or step-free access isn’t in open data/.test(all), all.slice(0, 300));
    ok('C: an exit is never called an entrance with access', !NO_CLAIM.test(all));
    await c.close();
  }

  // ---------------- D + F: audio mode without the map; spoken preview on request; simulated GPS arrival
  {
    const c = await useRecordedSearch(await browser.newContext({...devices['iPhone 13'], permissions: ['geolocation'], geolocation: {latitude: 1.3042, longitude: 103.8321, accuracy: 10}}));
    await c.addInitScript(SPEECH);
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL_ + '?mode=audio', {waitUntil: 'networkidle'});
    await plan(p, 'Orchard MRT', 'Paragon');
    await p.waitForTimeout(1500);
    let spoken = await p.evaluate(() => window.__spoken.join(' | '));
    ok('D: preview shown in audio mode without the map', await p.locator('#journey-overview').isVisible() && !(await p.locator('#map').isVisible()));
    ok('D: the long preview is not spoken automatically', !/Journey preview/.test(spoken) && !/Arrival details/.test(spoken), spoken.slice(0, 200));
    await p.locator('#preview-read').click();
    const sp = await p.evaluate(() => window.__pathway.speaker.history.slice(-1)[0]); // whole message (utterances are single sentences)
    ok('D: "Read aloud" speaks a short preview with the arrival limit', /^Journey preview\. From Orchard MRT Station to Paragon\./.test(sp) && /(The entrance hasn’t been verified|No exit is chosen)/.test(sp) && !/[·±]/.test(sp), sp);
    await p.locator('#preview-more > summary').click(); await p.locator('#preview-read-full').click();
    const full = await p.evaluate(() => window.__pathway.speaker.history.slice(-1)[0]);
    ok('D: full details are spoken only on request', full.length > sp.length * 0.8 && /Unknown/.test(full), full.slice(0, 120));
    await p.locator('#guide-start').click();
    await p.waitForFunction(() => window.__pathway.speaker.history.some(t => t.startsWith('Guidance started')), null, {timeout: 5000});
    const started = await p.evaluate(() => window.__pathway.speaker.history.find(t => t.startsWith('Guidance started')));
    const f = await facts(p);
    ok('F: guidance start mentions the route-end gap once, briefly', f.mention ? /The mapped route ends about \d+ metres from/.test(started) : true, started.slice(-160));
    ok('F: "To route end" replaces "Remaining"', /^To route end:/.test(await p.locator('#journey-distance').innerText()));
    const geo = await p.evaluate(() => { const s = window.__pathway.state, g = s.routes[s.selected].geometry; return g; });
    const n = geo.length, at = i => ({latitude: geo[i][0], longitude: geo[i][1]});
    const badge = () => p.locator('#journey-badge').innerText();
    const saidNear = () => p.evaluate(() => window.__pathway.speaker.history.filter(t => /You appear to be near the end of the mapped route/.test(t)).length);
    const fix = async (pos, accuracy, wait = 2200) => { await c.setGeolocation({...pos, accuracy}); await p.waitForTimeout(wait); };
    const end = at(n - 1), off = (dLat, dLng = 0) => ({latitude: geo[n - 1][0] + dLat, longitude: geo[n - 1][1] + dLng});
    // Approach: a point about 8% of the route before the end, then fixes at the end.
    const near = Math.max(0, n - 1 - Math.ceil(n * 0.08));
    await fix(at(near), 8);
    await fix(end, 40); await fix(off(0.00001), 40);
    const fuzzy = await badge();
    ok('F: imprecise GPS (±40 m) at the end does not count as being near it', fuzzy !== 'NEAR ROUTE END', fuzzy + ' / ' + await p.locator('#journey-message').innerText());
    await fix(end, 25); await fix(off(0.00001), 25);
    ok('F: GPS ±25 m at the end is still too imprecise', await badge() !== 'NEAR ROUTE END', await badge());
    // One good fix is not enough on its own; a second, independent one is.
    await fix(end, 6);
    ok('F: a single good fix at the end does not count', await badge() !== 'NEAR ROUTE END' && (await saidNear()) === 0, await badge());
    await c.setGeolocation({...off(0.00001), accuracy: 6});
    await p.waitForFunction(() => document.getElementById('journey-badge').textContent === 'NEAR ROUTE END', null, {timeout: 15000}).catch(() => {});
    ok('F: two good fixes a couple of seconds apart: "near the route end"', await badge() === 'NEAR ROUTE END', await badge());
    const box = await text(p, '#arrival-now');
    ok('F: arrival notice names the destination, says it only appears near, the entrance isn’t verified, and offers details', await p.locator('#arrival-now').isVisible() && /^Paragon\. You appear to be near the end of the mapped route/.test(box) && /hasn’t been verified/.test(box) && /Arrival details/.test(box), box);
    spoken = await p.evaluate(() => window.__pathway.speaker.history);
    const arrivedSaid = spoken.filter(t => /You appear to be near the end of the mapped route/.test(t));
    ok('F: arrival announced once, as an appearance, never as proof', arrivedSaid.length === 1 && /GPS can be wrong/.test(arrivedSaid[0]) && !NO_CLAIM.test(arrivedSaid[0]) && !/as far as GPS can tell|You’ve reached/.test(arrivedSaid[0]), arrivedSaid.join(' | '));
    ok('F: no turn instruction spoken for the final "arrive" step', !spoken.some(t => /^In about .*End of the mapped route/.test(t) || /You have arrived|Your destination is on the/.test(t)), spoken.slice(-3).join(' | '));
    // Drift: jitter around the end, out past 45 m (about 0.0005° ≈ 55 m) and back.
    for (const [d, a] of [[0.00005, 7], [-0.00012, 12], [0.0002, 15], [0.0005, 9], [0.00001, 6], [0, 6]]) await fix(off(d), a, 1300);
    ok('F: GPS drift and repeated threshold crossings do not repeat the announcement', (await saidNear()) === 1, String(await saidNear()));
    // Temporary signal loss: no new fix for over 30 s (the page's clock is moved on) stops judging arrival.
    await p.evaluate(() => { window.__realNow = Date.now; Date.now = () => window.__realNow.call(Date) + 45000; });
    await p.waitForFunction(() => document.getElementById('journey-badge').textContent === 'WAITING FOR GPS', null, {timeout: 8000}).catch(() => {});
    const lost = await text(p, '#journey-message');
    ok('F: signal loss: the last position is treated as out of date, not as still near the end', await badge() === 'WAITING FOR GPS' && /may be out of date/.test(lost) && await p.locator('#arrival-now').isHidden(), (await badge()) + ' / ' + lost);
    await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
    const askNow = async q => { const k = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', q); await p.press('#ask-input', 'Enter');
      await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k, k, {timeout: 30000}); return text(p, '#ask-log .msg-pathway:last-child'); };
    const staleAsk = await askNow('Have I arrived?');
    ok('F/E: during signal loss Ask doesn’t say you’ve arrived', /hasn’t had a GPS update/.test(staleAsk) && !NO_CLAIM.test(staleAsk), staleAsk.slice(0, 200));
    await p.click('.tabbar [data-page=planner]');
    // Signal returns (the clock is put back, so new fixes are current): arrival needs fresh fixes again, and isn't announced twice.
    await p.evaluate(() => { Date.now = window.__realNow; });
    await fix(off(0.00001), 6); await fix(end, 6);
    ok('F: after signal returns, two fresh fixes give "near the route end" again, without a second announcement', await badge() === 'NEAR ROUTE END' && (await saidNear()) === 1, (await badge()) + ' / ' + await saidNear());
    // Route switching: a reroute from here ends in the same place, so arrival isn't announced again.
    const before = await p.evaluate(() => window.__spoken.length);
    if (await p.locator('#journey-recalculate').isEnabled()) {
      await p.locator('#journey-recalculate').click();
      await p.waitForFunction(n => window.__spoken.length > n, before, {timeout: 30000}).catch(() => {});
      await fix(end, 6); await fix(off(0.00001), 6);
      ok('F: rerouting near the end does not repeat the arrival announcement', (await saidNear()) === 1, (await p.evaluate(n => window.__spoken.slice(n), before)).join(' | ').slice(0, 300));
    }
    await p.locator('#arrival-review').click();
    ok('F: "Arrival details" opens the details and moves focus to them', await p.locator('#preview-more').evaluate(d => d.open) && await p.evaluate(() => document.activeElement.id) === 'arrival-heading');
    // E (with GPS): Ask Pathway reads the same guidance state.
    await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
    const ask = async q => { const k = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', q); await p.press('#ask-input', 'Enter');
      await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k, k, {timeout: 30000}); return text(p, '#ask-log .msg-pathway:last-child'); };
    const arr = await ask('Have I reached my destination?');
    ok('E/F: Ask uses the GPS guidance state and stays cautious', /Your last GPS position \(±\d+ m\) suggests you’re near the end of the mapped route to Paragon\. That isn’t proof/.test(arr) && !NO_CLAIM.test(arr), arr.slice(0, 240));
    ok('D/F: no JavaScript errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }

  // ---------------- E: Ask Pathway without GPS, in the normal layout
  {
    const c = await useRecordedSearch(await browser.newContext({...devices['iPhone 13']}));
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await plan(p, 'Orchard MRT', 'Paragon');
    const pv = await text(p, '#preview-body');
    await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
    const ask = async q => { const k = await p.locator('#ask-log .msg-pathway').count(); await p.fill('#ask-input', q); await p.press('#ask-input', 'Enter');
      await p.waitForFunction(k => document.querySelectorAll('#ask-log .msg-pathway').length > k, k, {timeout: 30000}); return text(p, '#ask-log .msg-pathway:last-child'); };
    const f = await facts(p);
    const end = await ask('Where does this route end?');
    ok('E: "Where does this route end?" gives the measured gap and the entrance limit', (f.mention ? end.includes('about ' + f.gapRounded + ' m from the map point for Paragon') : /within about 15 m/.test(end)) && /no entrance data/.test(end), end.slice(0, 260));
    const ent = await ask('Is the entrance accessible?');
    ok('E: "Is the entrance accessible?" says it isn’t known', /no data on accessible entrances/.test(ent) && !NO_CLAIM.test(ent), ent.slice(0, 200));
    const before = await ask('What should I know before leaving?');
    const arrivalLine = pv.match(/Route ends [^.]+\. Entrance not verified\./);
    ok('E: preview answer matches the planner preview', arrivalLine && before.includes(arrivalLine[0]) && before.includes(f.label), before.slice(0, 260));
    const far = await ask('How far is the journey?');
    ok('E: distance answer uses the route and notes the unmapped gap', /about [\d.]+ (m|km)/.test(far) && (!f.mention || /that last part isn’t mapped or included/.test(far)), far.slice(0, 200));
    const which = await ask('Which exit am I using?');
    ok('E: "Which exit?" says no exit is chosen', /no exit is chosen/.test(which), which.slice(0, 160));
    const missing = await ask('What accessibility information is missing?');
    ok('E: missing information lists the arrival point and lift status', /Arrival point/.test(missing) && /Lift status/i.test(missing), missing.slice(0, 200));
    const there = await ask('Have I reached my destination?');
    ok('E: without guidance, Ask never claims arrival', /Guidance isn’t running/.test(there) && !/As far as GPS can tell/.test(there), there.slice(0, 160));
    await p.locator('#ask-log .msg-pathway:last-child .msg-actions button', {hasText: 'Arrival details'}).count().then(async k => {
      await (await ask('Where does this route end?'));
      await p.locator('#ask-log .msg-actions button', {hasText: 'Arrival details'}).last().click();
      await p.waitForTimeout(600);
      ok('E: the "Arrival details" button opens the planner details with focus on them', await p.evaluate(() => document.activeElement.id) === 'arrival-heading' && await p.locator('#preview-more').evaluate(d => d.open));
    });
    await c.close();
  }

  // ---------------- layouts, large text + contrast, reduced motion, keyboard, axe
  for (const [w, h, name, prefs, extra] of [[320, 640, 'preview-320', {}, {}], [375, 812, 'preview-375', {}, {}], [390, 844, 'preview-390', {}, {}],
    [768, 1024, 'preview-768', {}, {}], [1024, 768, 'preview-1024', {}, {}], [1440, 900, 'preview-1440', {}, {}],
    [320, 640, 'preview-320-large-contrast', {large: true, contrast: true}, {reducedMotion: 'reduce'}]]) {
    const c = await useRecordedSearch(await browser.newContext({viewport: {width: w, height: h}, hasTouch: w < 1100, isMobile: w < 600, bypassCSP: !!axeSrc, reducedMotion: 'reduce', ...extra}));
    await c.addInitScript(p => localStorage.setItem('pathway-v3', JSON.stringify({prefs: {stepfree: true, ...p}})), prefs);
    const p = await c.newPage(); await p.goto(URL_, {waitUntil: 'networkidle'});
    await plan(p, 'Orchard MRT', 'Paragon');
    await p.locator('#preview-more > summary').click(); await p.waitForTimeout(300);
    const m = await p.evaluate(() => {
      const box = document.getElementById('journey-overview'), r = box.getBoundingClientRect();
      const small = [...box.querySelectorAll('button, summary')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 24 || e.getBoundingClientRect().width < 24)).map(e => e.id || e.textContent.trim().slice(0, 20));
      const wide = [...box.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + '.' + e.className).slice(0, 3);
      return {hScroll: document.documentElement.scrollWidth > innerWidth + 1, small, wide, width: Math.round(r.width)};
    });
    ok(name + ': preview fits, no sideways scrolling, targets ≥ 24 px', !m.hScroll && !m.small.length && !m.wide.length, JSON.stringify(m));
    await p.evaluate(() => document.getElementById('journey-overview').scrollIntoView({block: 'start'}));
    await p.waitForTimeout(300);
    await p.screenshot({path: path.join(OUT, name + '.png')});
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run('#planner', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']})).violations.map(x => x.id + '(' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join('; ')));
      ok(name + ': axe WCAG 2.2 AA on the planner with arrival details open', v.length === 0, v.join(' | '));
    }
    if (name === 'preview-1440') {
      // Keyboard only: reach "Read aloud" and the details from the route options, and open them with Enter.
      await p.locator('#preview-more > summary').click(); // close again
      await p.focus('.route-card >> nth=0');
      const seen = []; for (let i = 0; i < 30 && !seen.includes('preview-more'); i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => document.activeElement.id || (document.activeElement.parentElement && document.activeElement.parentElement.id))); }
      ok('keyboard: Tab reaches "Read aloud" then the details', seen.includes('preview-read') && seen.indexOf('preview-read') < seen.indexOf('preview-more'), seen.join(','));
      await p.keyboard.press('Enter');
      ok('keyboard: Enter opens the details; state is exposed', await p.locator('#preview-more').evaluate(d => d.open));
      const hasFocusRing = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' || getComputedStyle(document.activeElement).boxShadow !== 'none');
      ok('keyboard: focused summary has a visible focus style', hasFocusRing);
    }
    await c.close();
  }
  await browser.close();
  console.log('\nRoute-end gaps measured in this run (straight line, rounded to 5 m):');
  for (const g of gaps) console.log('  ' + g.join(' | ') + ' m');
  const failed = results.filter(r => !r.pass);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
