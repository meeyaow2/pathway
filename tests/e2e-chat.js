// Browser tests for the Ask Pathway conversation layout (run like tests/e2e.js).
//   node tests/serve.js &   then   node tests/e2e-chat.js      Optional: AXE_PATH=/path/to/axe.min.js, SHOT_DIR=…, WIDTHS=320,390
// Checks who-said-what, the composer never covering a reply or its buttons, scrolling, the on-screen keyboard,
// large text, high contrast, Audio mode and keyboard use. Search uses the recorded fixtures; routing is live.
// These checks don't show that the conversation is easy to follow with a real screen reader or on a real phone
// keyboard: that needs device testing (docs/research/device-accessibility-checklist.md).
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const OUT = process.env.SHOT_DIR || '';
const axeSrc = process.env.AXE_PATH ? fs.readFileSync(process.env.AXE_PATH, 'utf8') : '';
const {useRecordedSearch} = require('./fixtures/search.js');
const results = []; const ok = (name, pass, info = '') => { results.push({name, pass, info}); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const SPEECH = () => {
  window.__spoken = [];
  const fake = {speaking: false, pending: false, paused: false, cancel() { this.speaking = false; }, getVoices: () => [],
    speak(u) { window.__spoken.push(u.text); this.speaking = true; setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 30); }};
  Object.defineProperty(window, 'speechSynthesis', {value: fake, configurable: true});
};
// A stand-in visual viewport, so the on-screen keyboard can be simulated: window.__kb(px) "opens" a keyboard.
const FAKE_VV = () => {
  const vv = new EventTarget(); vv.offsetTop = 0; vv.offsetLeft = 0; vv.scale = 1; vv.width = innerWidth; vv.height = innerHeight;
  Object.defineProperty(window, 'visualViewport', {value: vv, configurable: true});
  window.__kb = px => { vv.height = innerHeight - px; vv.dispatchEvent(new Event('resize')); };
};
const replies = p => p.locator('#ask-log .msg-pathway');
async function ask(p, q, {typed = true} = {}) {
  const n = await replies(p).count();
  if (typed) { await p.fill('#ask-input', q); await p.press('#ask-input', 'Enter'); }
  await p.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n, n, {timeout: 60000});
  await p.waitForTimeout(250);
}
// Is anything of the last reply (text or buttons) hidden behind the composer, or off the bottom of the panel?
const covered = p => p.evaluate(() => {
  const composer = document.getElementById('ask-form').getBoundingClientRect(), panel = document.getElementById('sheet-content').getBoundingClientRect();
  const last = [...document.querySelectorAll('#ask-log .msg-pathway')].pop();
  // A reply taller than the space above the composer can't be shown whole: then its start must be in view.
  const lr = last.getBoundingClientRect();
  if (lr.height > composer.top - panel.top - 12) return lr.top >= panel.top - 1 && lr.top < composer.top - 60 ? [] : ['start of a long reply (top ' + Math.round(lr.top) + ')'];
  const targets = [...last.querySelectorAll('.msg-actions .btn')];
  const lastText = [...last.querySelectorAll('.msg-text,.msg-note,.msg-routes')].pop(); if (!targets.length && lastText) targets.push(lastText);
  return targets.filter(b => { const r = b.getBoundingClientRect(); return r.bottom > composer.top + 1 || r.bottom > panel.bottom + 1 || r.top < panel.top - 1; }).map(b => b.textContent.trim().slice(0, 30));
});
const overflow = p => p.evaluate(() => {
  const d = document.documentElement, s = document.getElementById('sheet-content');
  const wide = [...document.querySelectorAll('#ask *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.id || e.className).slice(0, 3);
  return {page: d.scrollWidth > innerWidth + 1, panel: s.scrollWidth > s.clientWidth + 1, wide};
});
async function open(browser, w, {prefs, init = [], h} = {}) {
  const phone = w < 600;
  const c = await useRecordedSearch(await browser.newContext({viewport: {width: w, height: h || (phone ? (w <= 320 ? 568 : 812) : 900)}, isMobile: phone, hasTouch: w < 1024, reducedMotion: 'reduce', bypassCSP: true}));
  await c.addInitScript(SPEECH); for (const f of init) await c.addInitScript(f);
  if (prefs) await c.addInitScript(p => { if (!localStorage.getItem('pathway-v3')) localStorage.setItem('pathway-v3', JSON.stringify({prefs: p})); }, prefs);
  const p = await c.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(URL_, {waitUntil: 'networkidle'});
  await p.click('.tabbar [data-page=ask]'); await p.waitForSelector('#ask-log .msg-pathway');
  return {c, p, errors};
}

(async () => {
  if (OUT) fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch();

  // 1. Every width: who is speaking, nothing covered, no sideways scrolling, a confirmation that reads as a question.
  for (const w of (process.env.WIDTHS || '320,375,390,768,1024,1440').split(',').map(Number)) {
    const {c, p, errors} = await open(browser, w);
    const tag = 'chat-' + w;
    if (w < 600) ok(tag + ': Ask opens the panel at full height on phones', await p.evaluate(() => document.getElementById('app').dataset.sheet === 'full'));
    await ask(p, 'Orchard MRT to Paragon');
    ok(tag + ': typing keeps focus in the message field', await p.evaluate(() => document.activeElement.id === 'ask-input'));
    ok(tag + ': planning from Ask keeps the panel and the conversation in place', await p.evaluate(() => document.getElementById('app').dataset.sheet === (innerWidth < 600 ? 'full' : document.getElementById('app').dataset.sheet) && !document.getElementById('ask').classList.contains('hidden')));
    const who = await p.evaluate(() => [...document.querySelectorAll('#ask-log > li')].map(li => {
      const label = li.querySelector('.who'), r = li.getBoundingClientRect(), log = document.getElementById('ask-log').getBoundingClientRect();
      const lr = label.getBoundingClientRect();
      return {user: li.classList.contains('msg-user'), text: label.textContent, hidden: lr.width <= 1 && lr.height <= 1, first: li.firstElementChild === label || li.querySelector('.msg-body').firstElementChild === label,
        right: Math.round(log.right - r.right), left: Math.round(r.left - log.left), bg: getComputedStyle(li.classList.contains('msg-user') ? li : li.querySelector('.msg-body')).backgroundColor, avatar: !!li.querySelector('.msg-avatar svg[aria-hidden=true]')};
    }));
    ok(tag + ': every message names its sender first, for screen readers (You / Pathway), without a visible label', who.every(m => m.text === (m.user ? 'You' : 'Pathway') && m.hidden && m.first), JSON.stringify(who.map(m => m.text + (m.hidden ? '' : '(visible)'))));
    const u = who.filter(m => m.user), a = who.filter(m => !m.user);
    ok(tag + ': your messages sit on the right in purple; Pathway’s on the left, neutral, with its mark', u.every(m => m.right <= 1 && m.left > 20 && m.bg === 'rgb(105, 65, 198)') && a.every(m => m.left <= 1 && m.avatar && m.bg !== 'rgb(105, 65, 198)'), JSON.stringify(who.map(m => [m.user ? 'U' : 'P', m.left, m.right, m.bg])));
    const cov = await covered(p);
    ok(tag + ': the reply and its buttons are not hidden behind the composer', cov.length === 0, cov.join(', '));
    await ask(p, 'Somerset MRT to Paragon');
    const conf = await p.evaluate(() => {
      const last = [...document.querySelectorAll('#ask-log .msg-pathway')].pop(), g = last.querySelector('.msg-actions');
      const q = g && document.getElementById(g.getAttribute('aria-labelledby'));
      return {inside: !!g && last.contains(g), q: q && q.textContent, btns: g ? [...g.querySelectorAll('button')].map(b => b.textContent + (b.classList.contains('primary') ? '*' : '')) : [],
        tall: g ? [...g.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44) : false};
    });
    ok(tag + ': the confirmation asks a question, and its buttons sit under it, labelled by it', conf.inside && /^Replace it with a route (from|to) .+\?$/.test(conf.q || '') && conf.btns.join('|') === 'Replace route*|Keep current route', JSON.stringify(conf));
    ok(tag + ': confirmation buttons are at least 44 × 44 px', conf.tall);
    ok(tag + ': confirmation buttons are not hidden behind the composer', (await covered(p)).length === 0, (await covered(p)).join(', '));
    const of = await overflow(p);
    ok(tag + ': no sideways scrolling', !of.page && !of.panel && !of.wide.length, JSON.stringify(of));
    if (OUT) await p.screenshot({path: path.join(OUT, tag + '.png')});
    ok(tag + ': no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // 2. Scrolling: someone reading older messages isn't pulled away by a new reply.
  {
    const {c, p} = await open(browser, 390);
    await ask(p, 'Orchard MRT to Paragon');
    await ask(p, 'Which route is better?');
    const n = await replies(p).count();
    await p.fill('#ask-input', 'Somerset MRT to Paragon');
    await p.evaluate(() => { document.getElementById('ask-form').requestSubmit(); document.getElementById('sheet-content').scrollTop = 0; });
    await p.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n, n, {timeout: 60000}); await p.waitForTimeout(300);
    const st = await p.evaluate(() => ({top: document.getElementById('sheet-content').scrollTop, jump: !document.getElementById('ask-jump').hidden, focus: document.activeElement.id}));
    ok('scroll: reading older messages, a new reply doesn’t move the conversation', st.top === 0, JSON.stringify(st));
    ok('scroll: …and a “Jump to the latest reply” button appears instead', st.jump);
    ok('scroll: …and focus stays in the message field', st.focus === 'ask-input');
    await p.click('#ask-jump'); await p.waitForTimeout(200);
    const after = await p.evaluate(() => ({jump: !document.getElementById('ask-jump').hidden, focus: document.activeElement.classList.contains('msg-pathway') && document.activeElement === [...document.querySelectorAll('#ask-log .msg-pathway')].pop()}));
    ok('scroll: the button shows the latest reply, moves focus to it and goes away', !after.jump && after.focus, JSON.stringify(after));
    ok('scroll: the latest reply’s buttons are then in view, above the composer', (await covered(p)).length === 0, (await covered(p)).join(', '));
    // Consecutive messages from Pathway: closer together, and only the first shows the mark.
    const pair = await p.evaluate(() => { const log = document.getElementById('ask-log'), last = log.lastElementChild, copy = last.cloneNode(true); log.append(copy);
      const r = {avatar: getComputedStyle(copy.querySelector('.msg-avatar')).visibility, gap: Math.round(copy.getBoundingClientRect().top - last.getBoundingClientRect().bottom)}; copy.remove(); return r; });
    ok('consecutive replies: tighter spacing and a single Pathway mark', pair.avatar === 'hidden' && pair.gap <= 8, JSON.stringify(pair));
    await c.close();
  }

  // 3. On-screen keyboard (simulated): the composer is lifted above it and the latest reply stays visible.
  {
    const {c, p} = await open(browser, 390, {init: [FAKE_VV]});
    await ask(p, 'Orchard MRT to Paragon');
    await p.focus('#ask-input');
    await p.evaluate(() => window.__kb(320)); await p.waitForTimeout(200);
    const k = await p.evaluate(() => { const f = document.getElementById('ask-form').getBoundingClientRect(); return {kb: getComputedStyle(document.documentElement).getPropertyValue('--kb').trim(), bottom: Math.round(f.bottom), limit: innerHeight - 320, inputBottom: Math.round(document.getElementById('ask-input').getBoundingClientRect().bottom)}; });
    ok('keyboard open: the message field sits above the keyboard', k.kb === '320px' && k.inputBottom <= k.limit, JSON.stringify(k));
    const vis = await p.evaluate(() => { const last = [...document.querySelectorAll('#ask-log .msg-pathway')].pop().getBoundingClientRect(), f = document.getElementById('ask-form').getBoundingClientRect(), s = document.getElementById('sheet-content').getBoundingClientRect(); return {lastBottom: Math.round(last.bottom), lastTop: Math.round(last.top), composerTop: Math.round(f.top), panelTop: Math.round(s.top)}; });
    ok('keyboard open: some of the latest reply is still visible above the composer', vis.lastBottom > vis.panelTop && vis.lastTop < vis.composerTop, JSON.stringify(vis));
    await p.evaluate(() => window.__kb(0)); await p.waitForTimeout(100);
    ok('keyboard closed: the composer goes back down', await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb').trim() === '0px'));
    const small = await p.evaluate(() => { window.__kb(60); return getComputedStyle(document.documentElement).getPropertyValue('--kb').trim(); });
    ok('a small viewport change (browser toolbar, not a keyboard) is ignored', small === '0px', small);
    await c.close();
  }

  // 4. Large text and high contrast at the narrowest width.
  {
    const {c, p, errors} = await open(browser, 320, {prefs: {large: true, contrast: true}});
    ok('large text + contrast: settings applied', await p.evaluate(() => document.documentElement.classList.contains('pw-large') && document.documentElement.classList.contains('pw-contrast')));
    await ask(p, 'Orchard MRT to Paragon');
    await ask(p, 'Somerset MRT to Paragon');
    const of = await overflow(p);
    ok('large text + contrast: no sideways scrolling at 320 px', !of.page && !of.panel && !of.wide.length, JSON.stringify(of));
    ok('large text + contrast: confirmation buttons not covered', (await covered(p)).length === 0, (await covered(p)).join(', '));
    ok('high contrast: Pathway’s bubble has a visible edge', await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#ask-log .msg-pathway .msg-body')).borderTopWidth) >= 2));
    if (OUT) await p.screenshot({path: path.join(OUT, 'chat-320-large-contrast.png')});
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run('#ask', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']})).violations.map(x => x.id + '(' + x.nodes.length + ')'));
      ok('axe WCAG 2.2 AA on Ask with large text and high contrast', v.length === 0, v.join(' | '));
    }
    ok('large text + contrast: no page errors', errors.length === 0, errors.join(' | '));
    await c.close();
  }

  // 5. Keyboard only, plus announcements: a chosen action moves focus to the reply; a typed message keeps it.
  {
    const {c, p} = await open(browser, 1280);
    ok('the conversation is not itself a live region (each reply is announced once, not twice)', await p.evaluate(() => { const l = document.getElementById('ask-log'); return !l.hasAttribute('aria-live') && !l.querySelector('[aria-live],[role=alert],[role=status]'); }));
    await ask(p, 'Orchard MRT to Paragon');
    await ask(p, 'Somerset MRT to Paragon');
    const n = await replies(p).count();
    await p.focus('#ask-log .msg-actions .btn.primary'); await p.keyboard.press('Enter');
    await p.waitForFunction(n => document.querySelectorAll('#ask-log .msg-pathway').length > n, n, {timeout: 60000}); await p.waitForTimeout(300);
    const f = await p.evaluate(() => { const a = document.activeElement, last = [...document.querySelectorAll('#ask-log .msg-pathway')].pop(); return {onReply: a === last, ring: getComputedStyle(last.querySelector('.msg-body')).outlineStyle}; });
    ok('keyboard: choosing “Replace route” moves focus to the new reply, with a visible focus ring', f.onReply && f.ring !== 'none', JSON.stringify(f));
    if (axeSrc) {
      await p.addScriptTag({content: axeSrc});
      const v = await p.evaluate(async () => (await axe.run('#ask', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']})).violations.map(x => x.id + '(' + x.nodes.length + ')'));
      ok('axe WCAG 2.2 AA on Ask (desktop)', v.length === 0, v.join(' | '));
    }
    if (OUT) await p.screenshot({path: path.join(OUT, 'chat-1280.png')});
    await c.close();
  }

  // 6. Audio mode: the composer is part of the page (no sticky overlay) and each reply is spoken once.
  {
    const {c, p} = await open(browser, 390);
    await p.click('.tabbar [data-page=planner]'); await p.click('#audio-mode'); await p.click('.tabbar [data-page=ask]');
    await p.evaluate(() => { window.__spoken.length = 0; });
    await ask(p, 'Orchard MRT to Paragon'); await p.waitForTimeout(800);
    const s = await p.evaluate(() => { const last = [...document.querySelectorAll('#ask-log .msg-pathway')].pop(); const first = last.querySelector('.msg-text').textContent;
      return {pos: getComputedStyle(document.getElementById('ask-form')).position, times: window.__spoken.filter(t => t.includes(first)).length, spoken: window.__spoken.length}; });
    ok('Audio mode: the composer isn’t sticky', s.pos === 'static', s.pos);
    ok('Audio mode: the reply is spoken exactly once', s.times === 1, JSON.stringify(s));
    const of = await overflow(p);
    ok('Audio mode: no sideways scrolling', !of.page && !of.panel && !of.wide.length, JSON.stringify(of));
    await c.close();
  }

  await browser.close();
  const failed = results.filter(r => !r.pass);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
