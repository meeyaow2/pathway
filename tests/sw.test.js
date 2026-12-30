// Service-worker strategy tests: runs public/sw.js in a sandbox with fake caches and network. node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
const ORIGIN = 'https://meeyaow2.github.io', SCOPE = ORIGIN + '/pathway/';

function harness({online = true, brokenCaches = false} = {}) {
  const pages = {}; // clientId -> {url}: the page that made a request
  const store = new Map(), listeners = {}, net = {calls: [], modes: [], online, files: {}};
  const keyOf = r => typeof r === 'string' ? new URL(r, SCOPE).href : r.url;
  const strip = u => u.split('?')[0];
  class Res { constructor(body, ok = true) { this.body = body; this.ok = ok; } clone() { return new Res(this.body, this.ok); } }
  const cacheApi = name => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    return {
      match: async (r, o = {}) => { const k = keyOf(r); return m.get(k) || (o.ignoreSearch ? [...m].find(([kk]) => strip(kk) === strip(k))?.[1] : undefined); },
      put: async (r, res) => { m.set(keyOf(r), res); }, add: async r => { m.set(keyOf(r), await sandbox.fetch(r)); },
      keys: async () => [...m.keys()].map(url => ({url})), delete: async r => m.delete(keyOf(r)),
    };
  };
  const sandbox = {
    URL, Request: class extends Request { constructor(u, o) { super(typeof u === 'string' ? new URL(u, SCOPE).href : u, o); } }, setTimeout, clearTimeout, Promise, console,
    location: new URL(SCOPE + 'sw.js'),
    caches: {open: async n => { if (brokenCaches) throw new Error('storage blocked'); return cacheApi(n); }, keys: async () => [...store.keys()], delete: async n => store.delete(n)},
    fetch: async (r, init = {}) => { net.calls.push(keyOf(r)); net.modes.push([keyOf(r), init.cache || r.cache || 'default']); if (!net.online) throw new TypeError('offline'); return new Res(net.files[strip(keyOf(r))] || 'net:' + keyOf(r)); },
    self: {addEventListener: (t, fn) => { listeners[t] = fn; }, skipWaiting: () => {}, clients: {claim: () => {}, get: async id => pages[id] || null}},
  };
  sandbox.addEventListener = sandbox.self.addEventListener;
  vm.runInNewContext(SRC, sandbox);
  const dispatch = async (url, {mode = 'cors', method = 'GET', from} = {}) => {
    let p = null, clientId = '';
    if (from) { clientId = 'c' + Object.keys(pages).length; pages[clientId] = {url: new URL(from, SCOPE).href}; }
    listeners.fetch({request: {url: new URL(url, SCOPE).href, mode, method}, clientId, respondWith: x => { p = x; }});
    return p ? await p : 'not-intercepted';
  };
  return {store, net, dispatch, cache: cacheApi, listeners};
}

test('a new deploy is served immediately: app files are network-first, never a stale mix', async () => {
  const h = harness();
  await h.cache('pathway-shell-__BUILD__').put(SCOPE + 'app.js', {body: 'OLD app.js', ok: true, clone() { return this; }});
  h.net.files[SCOPE + 'app.js'] = 'NEW app.js';
  assert.strictEqual((await h.dispatch('app.js')).body, 'NEW app.js');
  h.net.files[SCOPE] = 'NEW index';
  assert.strictEqual((await h.dispatch(SCOPE, {mode: 'navigate'})).body, 'NEW index');
});

test('offline: the cached page and app files are used', async () => {
  const h = harness();
  h.net.files[SCOPE] = 'index v1'; await h.dispatch(SCOPE, {mode: 'navigate'}); await h.dispatch('app.js');
  h.net.online = false;
  assert.strictEqual((await h.dispatch(SCOPE + '?mode=audio', {mode: 'navigate'})).body, 'index v1');
  assert.match((await h.dispatch('app.js')).body, /app\.js/);
});

test('search, routing and place lookups are never intercepted or stored', async () => {
  const h = harness();
  for (const u of ['https://photon.komoot.io/api/?q=paragon', 'https://photon.komoot.io/reverse?lat=1.3&lon=103.8', 'https://valhalla1.openstreetmap.de/route?json=%7B%7D'])
    assert.strictEqual(await h.dispatch(u), 'not-intercepted');
  assert.strictEqual(await h.dispatch(SCOPE + 'anything', {method: 'POST'}), 'not-intercepted');
  const all = [...h.store.values()].flatMap(m => [...m.keys()]);
  assert.ok(!all.some(k => /photon|valhalla/.test(k)));
});

test('versioned vendor files and map tiles are cache-first; tile cache is capped', async () => {
  const h = harness();
  await h.dispatch('vendor/maplibre-gl-4.7.1/maplibre-gl.js'); await h.dispatch('vendor/maplibre-gl-4.7.1/maplibre-gl.js');
  assert.strictEqual(h.net.calls.filter(u => /maplibre-gl\.js/.test(u)).length, 1);
  for (let i = 0; i < 605; i++) await h.dispatch('https://www.onemap.gov.sg/maps/tiles/Default/16/' + i + '/1.png');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(h.store.get('pathway-tiles-v1').size <= 600);
});

test('a storage failure falls back to the network instead of breaking the site', async () => {
  const h = harness({brokenCaches: true});
  assert.match((await h.dispatch(SCOPE, {mode: 'navigate'})).body, /net:/);
  assert.match((await h.dispatch('app.js')).body, /net:/);
});

test('the service worker script itself is never served from cache', async () => {
  const h = harness();
  assert.strictEqual(await h.dispatch('sw.js'), 'not-intercepted');
});

test('app files bypass the browser HTTP cache (GitHub Pages max-age=600), so a deploy is never served stale', async () => {
  const h = harness();
  let done; h.listeners.install({waitUntil: p => { done = p; }}); await done;
  const pre = h.net.modes.filter(([u]) => u.startsWith(SCOPE));
  assert.ok(pre.length >= 6 && pre.every(([, m]) => m === 'no-cache'), 'precache: ' + JSON.stringify(pre));
  h.net.modes.length = 0;
  await h.dispatch('app.js'); await h.dispatch(SCOPE, {mode: 'navigate'});
  assert.deepStrictEqual(h.net.modes.map(([, m]) => m), ['no-cache', 'no-cache']);
});

test('hosted previews in subfolders are never intercepted or stored by the live app’s worker', async () => {
  const h = harness();
  h.net.files[SCOPE + 'phase8-preview/'] = 'PREVIEW PAGE'; h.net.files[SCOPE + 'phase8-preview/app.js'] = 'PREVIEW JS';
  // The worker's scope (/pathway/) covers these, but they aren't this app: straight to the network.
  assert.strictEqual(await h.dispatch('phase8-preview/', {mode: 'navigate'}), 'not-intercepted');
  assert.strictEqual(await h.dispatch('phase8-preview/index.html', {mode: 'navigate'}), 'not-intercepted');
  assert.strictEqual(await h.dispatch('phase7-preview/app.js'), 'not-intercepted');
  assert.strictEqual(await h.dispatch('some-future-preview/deep/file.css'), 'not-intercepted');
  // Map tiles requested by a preview page go to the network and aren't put in the live app's tile cache.
  h.net.files['https://tiles.openfreemap.org/planet/1/2/3.pbf'] = 'TILE';
  assert.strictEqual((await h.dispatch('https://tiles.openfreemap.org/planet/1/2/3.pbf', {from: 'phase8-preview/'})).body, 'TILE');
  // A preview's check of the live page ("../") is answered from the network and not stored either.
  h.net.files[SCOPE] = 'LIVE PAGE';
  assert.strictEqual((await h.dispatch('./', {from: 'phase8-preview/'})).body, 'LIVE PAGE');
  const stored = [...h.store.values()].flatMap(m => [...m.keys()]);
  assert.deepStrictEqual(stored.filter(k => /preview|openfreemap/.test(k)), [], 'nothing from a preview in any cache');
  assert.ok(!stored.includes(SCOPE), 'the live page key was not written by a preview request');
});

test('the live app keeps its offline behaviour: its page, files, data and vendor folders are still handled', async () => {
  const h = harness();
  h.net.files[SCOPE] = h.net.files[SCOPE + 'index.html'] = 'LIVE PAGE'; h.net.files[SCOPE + 'app.js'] = 'APP'; h.net.files[SCOPE + 'data/mrt-exits.json'] = '{}';
  h.net.files[SCOPE + 'vendor/maplibre-gl-4.7.1/maplibre-gl.js'] = 'ML';
  assert.strictEqual((await h.dispatch('./', {mode: 'navigate'})).body, 'LIVE PAGE');
  assert.strictEqual((await h.dispatch('index.html', {mode: 'navigate'})).body, 'LIVE PAGE');
  assert.strictEqual((await h.dispatch('app.js', {from: './'})).body, 'APP');
  assert.strictEqual((await h.dispatch('data/mrt-exits.json')).body, '{}');
  assert.strictEqual((await h.dispatch('vendor/maplibre-gl-4.7.1/maplibre-gl.js')).body, 'ML');
  h.net.files['https://tiles.openfreemap.org/planet/1/2/3.pbf'] = 'TILE';
  await h.dispatch('https://tiles.openfreemap.org/planet/1/2/3.pbf', {from: './'});
  h.net.online = false;
  assert.strictEqual((await h.dispatch('./', {mode: 'navigate'})).body, 'LIVE PAGE', 'offline: the cached live page');
  assert.strictEqual((await h.dispatch('app.js')).body, 'APP');
  assert.strictEqual((await h.dispatch('https://tiles.openfreemap.org/planet/1/2/3.pbf', {from: './'})).body, 'TILE', 'offline: cached tiles');
});
