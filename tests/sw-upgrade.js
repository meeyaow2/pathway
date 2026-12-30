// Browser test: a new deploy replaces the previous one, even while the browser's HTTP cache still holds the old files.
// GitHub Pages sends "cache-control: max-age=600", so this server does too. Two "deploys" are simulated with the real
// public/sw.js (BUILD stamped as the workflow does) and a marker appended to access.js.
// Run: node tests/sw-upgrade.js   (needs Playwright; no network)
const {chromium} = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const SITE = path.join(__dirname, '..', 'public');
const results = []; const ok = (n, p, i = '') => { results.push(p); console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + i : '')); };

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pathway-sw-')), pub = path.join(root, 'pathway');
  fs.cpSync(SITE, pub, {recursive: true});
  const sw = fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8'), access = fs.readFileSync(path.join(SITE, 'access.js'), 'utf8'), html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  const deploy = (build, marker) => { fs.writeFileSync(path.join(pub, 'sw.js'), sw.replace('__BUILD__', build)); fs.writeFileSync(path.join(pub, 'access.js'), access + '\n/*' + marker + '*/\n');
    fs.writeFileSync(path.join(pub, 'index.html'), html.replace('</head>', '<meta name="deploy" content="' + marker + '"></head>')); };
  const types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
  const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600'}); r.end(b); }); });
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const url = 'http://127.0.0.1:' + server.address().port + '/pathway/';
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'pathway-profile-')), {viewport: {width: 390, height: 844},
    // Keep map tiles and fonts off the network with DNS rules, not request interception: Playwright turns the HTTP cache
    // off whenever routes are intercepted, which would hide exactly the problem this test is about.
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const p = await ctx.newPage();
    deploy('build-one', 'DEPLOY-ONE');
    await p.goto(url, {waitUntil: 'networkidle'}); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({waitUntil: 'networkidle'});
    ok('first deploy cached under its build ID', (await p.evaluate(() => caches.keys())).includes('pathway-shell-build-one'));
    deploy('build-two', 'DEPLOY-TWO'); // within the 10-minute HTTP cache window
    await p.reload({waitUntil: 'networkidle'});
    // Wait for the upgrade itself rather than a fixed time. Chrome checks for a new worker about a second after the page
    // has loaded, then installs it, then activates it (activate deletes old app caches). Measured here: updatefound
    // ~1.4 s after load, activated ~1 s later. Fixed waits of 1.5 s + 0.8 s raced that and failed on slower runs.
    const upgrade = await p.evaluate(() => new Promise(resolve => {
      const sw = navigator.serviceWorker, t0 = performance.now(), log = [], mark = n => log.push(n + '@' + Math.round(performance.now() - t0));
      let reg = null;
      // Done when the new deploy's worker (it created its build's cache while installing) is active and controls the page.
      const check = async () => {
        reg = reg || await sw.getRegistration();
        const installedNew = await caches.has('pathway-shell-build-two');
        if (installedNew && !reg.installing && !reg.waiting && reg.active && reg.active.state === 'activated' && sw.controller === reg.active) resolve({ok: true, log});
      };
      sw.getRegistration().then(r => {
        reg = r;
        const watch = w => w && w.addEventListener('statechange', () => { mark('worker ' + w.state); check(); });
        watch(r.installing); watch(r.waiting); watch(r.active); // the new worker may already be activating
        r.addEventListener('updatefound', () => { mark('updatefound'); watch(r.installing); });
        sw.addEventListener('controllerchange', () => { mark('controllerchange'); check(); });
        check();
      });
      setTimeout(() => resolve({ok: false, log}), 20000);
    }));
    ok('the new deploy’s worker installs, activates and takes control', upgrade.ok, upgrade.log.join(' '));
    await p.reload({waitUntil: 'networkidle'}); // now served by the new worker, which stores this page under its build
    const st = await p.evaluate(async () => { const shell = (await caches.keys()).filter(k => k.startsWith('pathway-shell-'));
      const cached = await (await (await caches.open(shell[0])).match('access.js', {ignoreSearch: true})).text();
      const served = await (await fetch('access.js')).text(), page = document.querySelector('meta[name=deploy]').content;
      const cachedPage = await (await (await caches.open(shell[0])).match('./')).text();
      return {shell, cached: /DEPLOY-(\w+)/.exec(cached)[1], served: /DEPLOY-(\w+)/.exec(served)[1], page: page.slice(7), cachedPage: /DEPLOY-(\w+)/.exec(cachedPage)[1]}; });
    ok('only the new deploy’s app cache remains', st.shell.length === 1 && st.shell[0] === 'pathway-shell-build-two', st.shell.join(', '));
    ok('the new deploy’s files are served and cached, not the previous ones', st.served === 'TWO' && st.cached === 'TWO', JSON.stringify(st));
    ok('the page itself (a navigation request) is the new deploy, live and in the cache', st.page === 'TWO' && st.cachedPage === 'TWO', JSON.stringify({page: st.page, cachedPage: st.cachedPage}));
    await ctx.setOffline(true); await p.reload({waitUntil: 'domcontentloaded'}).catch(() => {});
    const offline = await p.evaluate(async () => /DEPLOY-(\w+)/.exec(await (await fetch('access.js')).text())[1]).catch(e => 'error: ' + e.message);
    ok('offline, the cached copy is the new deploy', offline === 'TWO', offline);
  } finally { await ctx.close(); server.close(); }
  console.log(`\n${results.filter(Boolean).length}/${results.length} service-worker upgrade checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
