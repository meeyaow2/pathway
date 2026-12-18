// Scenario G: the same journey done in Ask Pathway and in the planner, on a phone, counting what the person has to do.
// Task: Orchard MRT Station to Paragon, avoiding stairs, with less walking.
// Usage: PATHWAY_URL=http://127.0.0.1:8765/pathway/ node tests/ask-compare.js [runs]
// Search uses the recorded responses in tests/fixtures/search.js (unless LIVE_SEARCH=1); routing is live, so times include the
// routing service and vary from run to run. These are automated counts, not a usability study: they say nothing about how
// easy either path is for a person, only how many steps and how much typing each needs.
const {chromium, devices} = require('playwright');
const {useRecordedSearch} = require('./fixtures/search.js');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const RUNS = Number(process.argv[2] || 1);

async function fresh(browser) {
  const ctx = await useRecordedSearch(await browser.newContext({...devices['iPhone 13']}));
  await ctx.addInitScript(() => localStorage.setItem('pathway-v3', JSON.stringify({prefs: {}, access: {}})));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL_, {waitUntil: 'networkidle'});
  return {ctx, page, errors};
}
const prefsOk = page => page.evaluate(() => { const p = window.__pathway.state.prefs; return !!(p.avoidstairs && p.shorter); });

async function planner(browser) {
  const {ctx, page, errors} = await fresh(browser); let taps = 0, typed = 0;
  const tap = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.locator(sel).first().tap(); taps++; };
  const type = async (sel, text) => { await page.locator(sel).fill(text); typed += text.length; };
  const t0 = Date.now();
  await tap('#start-search'); await type('#start-search', 'Orchard MRT');
  await page.waitForSelector('#start-suggestions [role=option]'); await tap('#start-suggestions [role=option]');
  await tap('#end-search'); await type('#end-search', 'Paragon');
  await page.waitForSelector('#end-suggestions [role=option]'); await tap('#end-suggestions [role=option]');
  await page.waitForSelector('.route-card', {timeout: 60000});
  // The settings live in the sheet under "Fine-tune preferences".
  if (!(await page.locator('[data-pref=avoidstairs]').isVisible())) {
    if (!(await page.locator('#prefs-more').evaluate(d => d.open))) await tap('#prefs-more > summary');
  }
  await tap('[data-pref=avoidstairs]'); await tap('[data-pref=shorter]');
  await page.waitForSelector('.route-card', {timeout: 60000});
  const ms = Date.now() - t0;
  const out = {path: 'planner', taps, typed, turns: 0, clarifications: 0, ms, prefs: await prefsOk(page), routes: await page.locator('.route-card').count(),
    tradeoffShown: false, caveatShown: /Not verified|can’t verify|isn’t verified/i.test(await page.locator('#sheet').innerText()), errors};
  await ctx.close(); return out;
}

async function chat(browser, message, label) {
  const {ctx, page, errors} = await fresh(browser); let taps = 0, typed = 0, turns = 0, clarifications = 0;
  const replies = () => page.locator('#ask-log .msg-pathway');
  const t0 = Date.now();
  await page.locator('.tabbar [data-page=ask]').tap(); taps++;
  await page.waitForSelector('#ask-log .msg-pathway');
  const send = async text => { const n = await replies().count(); await page.locator('#ask-input').tap(); taps++; await page.fill('#ask-input', text); typed += text.length;
    await page.press('#ask-input', 'Enter'); turns++;
    await page.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n && !document.querySelector('#ask-send').disabled, n, {timeout: 90000});
    return replies().last().innerText(); };
  let t = await send(message);
  // If it asks something back, answer the way a person following the task would.
  for (let i = 0; i < 3 && !(await replies().last().locator('button.route-pick').count()); i++) {
    clarifications++;
    if (/couldn’t find “orchrd/i.test(t)) t = await send('Orchard MRT');
    else if (/did you mean/.test(t)) { const n = await replies().count(); await replies().last().locator('.msg-actions button', {hasText: /Orchard MRT Station|Paragon,/}).first().tap(); taps++; await page.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n && !document.querySelector('#ask-send').disabled, n, {timeout: 90000}); t = await replies().last().innerText(); }
    else break;
  }
  const ms = Date.now() - t0;
  const out = {path: label, taps, typed, turns, clarifications, ms, prefs: await prefsOk(page), routes: await page.locator('.route-card').count(),
    tradeoffShown: /pull in different directions/.test(t), caveatShown: /can’t verify|Not verified/.test(t), replyHeight: Math.round(await replies().last().evaluate(e => e.getBoundingClientRect().height)), errors};
  await ctx.close(); return out;
}

(async () => {
  const browser = await chromium.launch(), rows = [];
  for (let r = 0; r < RUNS; r++) {
    rows.push(await planner(browser));
    rows.push(await chat(browser, 'Orchard MRT to Paragon, avoid stairs, I can’t walk far', 'ask (one message)'));
    rows.push(await chat(browser, 'orchrd mrt to paragon, avoid stiars, i cant wlak far', 'ask (with typos)'));
  }
  await browser.close();
  console.log('| Path | Taps | Characters typed | Messages | Clarifications | Seconds to routes with settings | Settings applied | Trade-off stated | Data caveat shown | Errors |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const x of rows) console.log(`| ${x.path} | ${x.taps} | ${x.typed} | ${x.turns} | ${x.clarifications} | ${(x.ms / 1000).toFixed(1)} | ${x.prefs ? 'yes' : 'no'} | ${x.tradeoffShown ? 'yes' : 'no'} | ${x.caveatShown ? 'yes' : 'no'} | ${x.errors.length} |`);
  console.log(JSON.stringify(rows));
  process.exit(rows.every(x => x.prefs && x.routes > 0 && !x.errors.length) ? 0 : 1);
})();
