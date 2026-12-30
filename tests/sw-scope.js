// Browser test: the live app's service worker leaves hosted previews alone. Its scope (/pathway/) covers subfolders
// such as /pathway/phase8-preview/, so without a rule it would serve those pages and store them in the live app's
// cache (a preview could then appear as the live app offline). Uses the real public/sw.js and a stand-in preview.
// Run: node tests/sw-scope.js   (needs Playwright; no network)
const {chromium} = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const SITE = path.join(__dirname, '..', 'public');
const results = []; const ok = (n, p, i = '') => { results.push(p); console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + i : '')); };

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pathway-scope-')), pub = path.join(root, 'pathway');
  fs.cpSync(SITE, pub, {recursive: true});
  fs.writeFileSync(path.join(pub, 'sw.js'), fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8').replace('__BUILD__', 'scope-test'));
  fs.writeFileSync(path.join(pub, 'index.html'), fs.readFileSync(path.join(SITE, 'index.html'), 'utf8').replace('</head>', '<meta name="which" content="LIVE"></head>'));
  // A stand-in preview: its own page and script, no service worker of its own (the worst case: first visit).
  fs.mkdirSync(path.join(pub, 'phase8-preview'));
  fs.writeFileSync(path.join(pub, 'phase8-preview', 'index.html'), '<!doctype html><meta name="which" content="PREVIEW"><script src="app.js"></script><p>Preview</p>');
  fs.writeFileSync(path.join(pub, 'phase8-preview', 'app.js'), 'window.previewLoaded = true;');
  const types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
  const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600'}); r.end(b); }); });
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const url = 'http://127.0.0.1:' + server.address().port + '/pathway/';
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'pathway-profile-')), {viewport: {width: 390, height: 844},
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']}); // map tiles and fonts stay off the network
  const cached = p => p.evaluate(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map(r => r.url); return out; });
  // The live page's cache entry, by absolute URL (a relative './' would resolve against whichever page runs this).
  const shellPage = p => p.evaluate(async live => { const k = (await caches.keys()).find(x => x.startsWith('pathway-shell-')); const r = k && await (await caches.open(k)).match(live); return r ? /name="which" content="(\w+)"/.exec(await r.text())[1] : null; }, url);
  try {
    const p = await ctx.newPage();
    await p.goto(url, {waitUntil: 'networkidle'}); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({waitUntil: 'networkidle'});
    ok('the live app is controlled by its worker and cached', await p.evaluate(() => !!navigator.serviceWorker.controller) && await shellPage(p) === 'LIVE');
    // First visit to a preview, in the same tab, while the live worker is active.
    await p.goto(url + 'phase8-preview/', {waitUntil: 'networkidle'});
    const preview = await p.evaluate(() => ({which: document.querySelector('meta[name=which]').content, js: !!window.previewLoaded}));
    ok('the preview page and its script load from the network', preview.which === 'PREVIEW' && preview.js, JSON.stringify(preview));
    const after = await cached(p), urls = Object.values(after).flat();
    ok('nothing from the preview is stored in any of the live app’s caches', !urls.some(u => u.includes('phase8-preview')), urls.filter(u => u.includes('preview')).join(', '));
    ok('the live app’s cached page is still the live app', await shellPage(p) === 'LIVE');
    // Offline: the live app still opens from its cache; the preview isn't there (it was never stored).
    await ctx.setOffline(true);
    await p.goto(url, {waitUntil: 'domcontentloaded'}).catch(() => {});
    ok('offline, the live app opens from its cache (its offline behaviour is kept)', await p.evaluate(() => document.querySelector('meta[name=which]')?.content).catch(() => null) === 'LIVE');
    // (The browser's own HTTP cache may still show the page for up to 10 minutes; what matters is the worker didn't answer.)
    const offPreview = await p.goto(url + 'phase8-preview/', {waitUntil: 'domcontentloaded'}).catch(() => null);
    ok('offline, the live app’s worker doesn’t answer for the preview', !offPreview || !offPreview.fromServiceWorker(), offPreview ? 'status ' + offPreview.status() : 'no response');
    await ctx.setOffline(false);
  } finally { await ctx.close(); server.close(); }
  console.log(`\n${results.filter(Boolean).length}/${results.length} service-worker scope checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
