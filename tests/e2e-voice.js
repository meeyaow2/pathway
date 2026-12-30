// Browser tests for Audio Mode voices: choosing a voice from those the device offers, speed, Preview, Stop speaking,
// a saved voice that disappears, voices that load late, rapid messages and a route change while speaking.
// Run like tests/e2e.js:  node tests/serve.js &   then   node tests/e2e-voice.js     Optional: AXE_PATH=…, SHOT_DIR=…
// speechSynthesis is replaced by a fake with a realistic voice list, so these checks show Pathway's logic, not how any
// real voice sounds. Real voices differ by device and browser: see the device checklist in docs/audio-navigation.md.
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const URL_ = process.env.PATHWAY_URL || 'http://127.0.0.1:8765/pathway/';
const OUT = process.env.SHOT_DIR || '';
const KEY = (process.env.STORE_PREFIX || 'pathway-') + 'v3';
const axeSrc = process.env.AXE_PATH ? fs.readFileSync(process.env.AXE_PATH, 'utf8') : '';
const {useRecordedSearch} = require('./fixtures/search.js');
const results = []; const ok = (name, pass, info = '') => { results.push({name, pass, info}); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };

// A fake speech engine. Voices arrive after `delay` ms (as in Chrome), optionally without some, and later with them back.
function fakeSpeech(opts) {
  const o = Object.assign({delay: 400, without: [], backAfter: 0, ms: 60, none: false}, opts || {});
  if (o.none) { delete window.speechSynthesis; Object.defineProperty(window, 'speechSynthesis', {value: undefined, configurable: true}); return; }
  const V = (name, lang, uri, local = true, def = false) => ({name, lang, voiceURI: uri || name, localService: local, default: def});
  const all = [V('Samantha', 'en-US', 'com.apple.voice.compact.en-US.Samantha', true, true), V('Daniel (Enhanced)', 'en-GB', 'com.apple.voice.enhanced.en-GB.Daniel'),
    V('English Singapore', 'en-SG'), V('Karen', 'en-AU'), V('Fred', 'en-US'), V('Google UK English Female', 'en-GB', 'google-uk', false), V('Thomas', 'fr-FR')];
  const listeners = []; let list = [], current = null;
  window.__speech = {log: [], cancels: 0};
  const fire = l => { list = l; listeners.forEach(f => f()); };
  const synth = {speaking: false, pending: false, paused: false, getVoices: () => list, addEventListener: (t, f) => { if (t === 'voiceschanged') listeners.push(f); },
    cancel() { if (current) window.__speech.cancels++; current = null; this.speaking = false; },
    speak(u) {
      if (this.speaking) window.__speech.overlap = true;
      window.__speech.log.push({text: u.text, voice: u.voice ? u.voice.name : null, rate: u.rate, lang: u.lang || ''});
      current = u; this.speaking = true;
      setTimeout(() => { if (current !== u) return; current = null; this.speaking = false; u.onend && u.onend(); }, window.__speech.ms || o.ms);
    }};
  Object.defineProperty(window, 'speechSynthesis', {value: synth, configurable: true});
  window.SpeechSynthesisUtterance = function (t) { this.text = t; }; // the real one only accepts real voices
  setTimeout(() => fire(all.filter(v => !o.without.includes(v.name))), o.delay);
  if (o.backAfter) setTimeout(() => fire(all), o.backAfter);
}
async function open(browser, {w = 390, speech = {}, store = null, audio = true, large = false} = {}) {
  const phone = w < 600;
  const c = await useRecordedSearch(await browser.newContext({viewport: {width: w, height: phone ? 844 : 900}, isMobile: phone, hasTouch: w < 1024, reducedMotion: 'reduce', bypassCSP: !!axeSrc}));
  await c.addInitScript(fakeSpeech, speech);
  if (store || large) await c.addInitScript(([k, s, large]) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem(k, JSON.stringify(s || {prefs: {stepfree: true, lifts: true, large}, prefsV: 4, prefsChosen: true})); sessionStorage.setItem('seeded', '1'); } }, [KEY, store, large]);
  const p = await c.newPage(); const errors = [], urls = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('request', r => urls.push(r.url()));
  await p.goto(URL_ + (audio ? '?mode=audio' : ''), {waitUntil: 'networkidle'});
  await p.waitForTimeout(500); // voices arrive at 400 ms
  await p.evaluate(() => { const d = document.getElementById('voice-settings'); d.open = true; d.scrollIntoView({block: 'start'}); });
  return {c, p, errors, urls};
}
const log = p => p.evaluate(() => window.__speech.log);
const spokenText = async p => (await log(p)).map(x => x.text).join(' ');
const options = p => p.$$eval('#set-voice option', os => os.map(o => ({value: o.value, group: o.parentElement.label || '', text: o.textContent})));
const saved = p => p.evaluate(k => (JSON.parse(localStorage.getItem(k) || 'null') || {prefs: {}}).prefs, KEY);
const shot = async (p, name) => { if (OUT) { fs.mkdirSync(OUT, {recursive: true}); await p.screenshot({path: path.join(OUT, name + '.png')}); } };

(async () => {
  const browser = await chromium.launch();

  // 1. Voices that load late; only English on-device voices; Singapore English first; the device default kept.
  {
    const {p, errors, urls, c} = await open(browser);
    const opts = await options(p);
    ok('1: the list fills in when voices arrive late (voiceschanged)', opts.length >= 6, JSON.stringify(opts.map(o => o.text)));
    ok('1: Automatic names the voice it uses, Singapore English first', opts[0].value === 'auto' && /Automatic: English Singapore/.test(opts[0].text), opts[0].text);
    ok('1: Device default stays an option', opts.some(o => o.value === 'default' && o.text === 'Device default'));
    ok('1: real names and languages; Singapore English grouped first', opts[2].group === 'Singapore English' && opts.some(o => o.text === 'Karen, Australian English' && o.group === 'Other English'), JSON.stringify(opts.slice(2)));
    ok('1: online and non-English voices aren’t offered', !opts.some(o => /Google UK|Thomas/.test(o.text)));
    // Keyboard: change the voice with arrow keys; nothing is spoken on change (it would talk over a screen reader).
    const before = (await log(p)).length;
    await p.focus('#set-voice'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    await p.selectOption('#set-voice', {label: 'Karen, Australian English'}); await p.selectOption('#set-rate', '0.9');
    await p.waitForTimeout(150);
    ok('1: changing voice or speed doesn’t speak by itself', (await log(p)).length === before);
    ok('1: choice saved on this device as a voice ID, name and language', JSON.stringify((await saved(p)).voice) === JSON.stringify({uri: 'Karen', name: 'Karen', lang: 'en-AU'}) && (await saved(p)).rate === 0.9);
    const reqs = urls.length;
    await p.focus('#voice-preview'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    const l = await log(p);
    ok('1: Preview (keyboard) speaks a sample in the chosen voice and speed, sentence by sentence', l.length >= 2 && l.every(x => x.voice === 'Karen' && x.rate === 0.9 && x.lang === 'en-AU') && /Map data shows a lift/.test(l.map(x => x.text).join(' ')), JSON.stringify(l));
    ok('1: choosing and previewing voices makes no network request', urls.length === reqs, urls.slice(reqs).join(', '));
    // Stop speaking, in the middle of a long message.
    await p.evaluate(() => { window.__speech.ms = 400; window.__speech.log = []; });
    await p.click('#voice-preview'); await p.waitForTimeout(100); await p.click('#voice-stop'); await p.waitForTimeout(900);
    const afterStop = await log(p);
    ok('1: Stop speaking cancels the sentence and drops the rest', afterStop.length === 1 && (await p.evaluate(() => window.__speech.cancels)) >= 1, JSON.stringify(afterStop.map(x => x.text)));
    // Offline: on-device voices keep working.
    await c.setOffline(true); await p.evaluate(() => { window.__speech.ms = 30; window.__speech.log = []; });
    await p.click('#voice-preview'); await p.waitForTimeout(250);
    ok('1: offline, the chosen on-device voice still speaks', (await log(p)).length >= 1 && (await log(p))[0].voice === 'Karen');
    await c.setOffline(false);
    await shot(p, 'voice-settings');
    ok('1: no page errors', !errors.length, errors.join(' | '));
    await c.close();
  }

  // 2. A saved voice that isn't on the device now: automatic fallback, said once, choice kept; restored when it returns.
  {
    const store = {prefs: {stepfree: true, lifts: true, voice: {uri: 'Karen', name: 'Karen', lang: 'en-AU'}, rate: 1.1}, prefsV: 4, prefsChosen: true};
    const {p, errors, c} = await open(browser, {store, speech: {without: ['Karen'], backAfter: 2500}});
    const opts = await options(p);
    ok('2: a missing voice isn’t listed as selectable', !opts.some(o => /Karen/.test(o.text)));
    ok('2: the select shows Automatic and the note explains the fallback', await p.inputValue('#set-voice') === 'auto' && /Your saved voice, Karen, isn’t on this device now, so Pathway is using English Singapore/.test(await p.textContent('#voice-note')), await p.textContent('#voice-note'));
    await p.click('#voice-preview'); await p.waitForTimeout(250);
    ok('2: speech uses the fallback voice, at the saved speed', (await log(p))[0].voice === 'English Singapore' && (await log(p))[0].rate === 1.1);
    ok('2: the saved choice is kept', (await saved(p)).voice.name === 'Karen');
    await p.waitForTimeout(2500);
    ok('2: when the voice comes back, it’s used again', await p.$eval('#set-voice', s => s.options[s.selectedIndex].text) === 'Karen, Australian English');
    await shot(p, 'voice-fallback');
    ok('2: no page errors', !errors.length, errors.join(' | '));
    await c.close();
  }

  // 3. Screen reader chosen, and a browser with no speech at all: Pathway's voice controls are off and say why.
  {
    const {p, errors, c} = await open(browser);
    await p.check('#set-target-sr');
    const dis = await p.evaluate(() => ['set-voice', 'set-rate', 'voice-preview'].map(id => document.getElementById(id).disabled));
    ok('3: screen reader chosen: voice, speed and Preview are off, with the reason', dis.every(Boolean) && /screen reader uses its own voice/.test(await p.textContent('#voice-note')));
    await c.close();
    const n = await open(browser, {speech: {none: true}});
    ok('3: no speech in this browser: controls off, screen reader chosen, reason given', await n.p.evaluate(() => document.getElementById('set-voice').disabled && document.getElementById('set-target-sr').checked) && /can’t speak/.test(await n.p.textContent('#voice-note')));
    ok('3: no page errors', !errors.length && !n.errors.length, [...errors, ...n.errors].join(' | '));
    await n.c.close();
  }

  // 4. Rapid guidance messages and a route change while speaking (through the planner's own route switch).
  {
    const {p, errors, c} = await open(browser, {audio: false, store: {prefs: {stepfree: true, lifts: true, spoken: true}, prefsV: 4, prefsChosen: true}});
    await p.evaluate(() => document.querySelector('[data-sample=orchard]').click());
    await p.waitForSelector('.route-card', {timeout: 60000});
    await p.waitForFunction(() => { const s = window.__pathway.state; return s.summaries.length && s.summaries.every(x => x && !x.loading); }, null, {timeout: 60000}).catch(() => {});
    const idle = () => p.waitForFunction(() => !window.__pathway.speaker.speaking && !window.__pathway.speaker.queue.length, null, {timeout: 20000}).catch(() => {});
    await p.waitForTimeout(500); await idle(); // the app's own route and accessibility messages finish first
    const two = await p.$$eval('.route-card', cs => cs.length);
    await p.evaluate(() => { window.__speech.ms = 500; window.__speech.log = []; window.__speech.overlap = false; });
    await p.evaluate(() => { const s = window.__pathway.speaker;
      s.say('Accessibility details are ready.');
      s.say('In about 40 metres, turn left onto Orchard Road.', {group: 'step', guidance: true});
      s.say('In about 40 metres, turn right onto Scotts Road.', {group: 'step', guidance: true});
      s.say('About 500 metres to go.', {group: 'ms', priority: 'low', guidance: true}); });
    await p.waitForTimeout(1300);
    const rapid = (await log(p)).map(x => x.text);
    ok('4: rapid turns: only the latest is spoken, milestone skipped, never overlapping', rapid.join('|') === 'Accessibility details are ready.|In about 40 metres, turn right onto Scotts Road.' && !(await p.evaluate(() => window.__speech.overlap)), rapid.join(' | '));
    if (two > 1) {
      // Guidance for the current route is speaking; switching route stops it and drops what's waiting for the old route.
      await idle(); await p.evaluate(() => { window.__speech.log = []; });
      await p.evaluate(() => { const s = window.__pathway.speaker; s.say('In about 40 metres, take the lift.', {group: 'step', guidance: true}); s.say('About 250 metres to go.', {guidance: true}); });
      await p.evaluate(() => { document.getElementById('app').dataset.sheet = 'full'; document.querySelector('.route-card[aria-pressed=false]').click(); });
      await p.waitForTimeout(700);
      const after = (await log(p)).map(x => x.text);
      ok('4: switching route stops guidance for the old route and drops what was waiting', after[0] === 'In about 40 metres, take the lift.' && !after.includes('About 250 metres to go.') && (await p.evaluate(() => window.__speech.cancels)) >= 1, after.join(' | '));
    } else ok('4: route switch (skipped: routing returned one route)', true);
    ok('4: no page errors', !errors.length, errors.join(' | '));
    await c.close();
  }

  // 5. Layout and automated accessibility of the open settings at 320 px with larger text.
  if (axeSrc) for (const w of [320, 390]) {
    const {p, errors, c} = await open(browser, {w, large: true});
    const over = await p.evaluate(() => { const vs = document.getElementById('voice-settings'), r = vs.getBoundingClientRect();
      return document.documentElement.scrollWidth > innerWidth || [...vs.querySelectorAll('*')].some(e => e.getClientRects().length && e.getBoundingClientRect().right > r.right + 1); });
    ok('5: ' + w + ' px, larger text: voice settings fit without sideways scrolling', !over);
    await p.addScriptTag({content: axeSrc});
    const res = await p.evaluate(() => window.axe.run(document.getElementById('voice-settings'), {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']}));
    ok('5: ' + w + ' px: axe WCAG 2.2 AA on the open voice settings', !res.violations.length, res.violations.map(v => v.id + '(' + v.nodes.length + ')').join(', '));
    if (w === 320) await shot(p, 'voice-settings-320-large');
    ok('5: ' + w + ' px: no page errors', !errors.length, errors.join(' | '));
    await c.close();
  }

  await browser.close();
  const passed = results.filter(r => r.pass).length;
  console.log(`\n${passed}/${results.length} voice checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})();
