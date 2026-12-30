// Recorded search responses shared by the browser tests (search is deterministic unless LIVE_SEARCH=1).
// Photon-format results for a handful of Singapore places. "Raffles" deliberately matches several different
// places, to test that Pathway asks which one is meant instead of guessing.
const PLACES = [
  ['Orchard MRT Station', 'Orchard Road', '238872', 1.30425, 103.83206], ['Orchard', '', '', 1.3048, 103.8318],
  ['Somerset MRT Station', 'Orchard Road', '238885', 1.30062, 103.83864], ['Paragon', 'Orchard Road', '238859', 1.3035, 103.8355], ['Paragon Medical Suites', 'Orchard Road', '238859', 1.3037, 103.8357],
  ['Raffles Place MRT Station', 'Raffles Place', '048618', 1.28393, 103.85134], ['Raffles City', 'North Bridge Road', '179103', 1.2938, 103.85309], ['Raffles Hotel', 'Beach Road', '189673', 1.29486, 103.85442],
  ['Tan Tock Seng Hospital', 'Jalan Tan Tock Seng', '308433', 1.3212689, 103.8465206], // coordinate as OpenStreetMap Nominatim returned it, 2026-12
];
const cors = {'access-control-allow-origin': '*'};
async function nominatimFixture(route) {
  const body = [{lat: '1.3035', lon: '103.8355', name: 'Paragon', addresstype: 'building', address: {road: 'Orchard Road', house_number: '290', postcode: '238859', suburb: 'Orchard', country_code: 'sg'}}];
  await route.fulfill({status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body)});
}
async function photonFixture(route) {
  const u = new URL(route.request().url()), q = (u.searchParams.get('q') || '').toLowerCase();
  const words = q.split(/\s+/).filter(w => w.length > 2), score = n => words.filter(w => n.toLowerCase().includes(w)).length;
  const pick = u.pathname.includes('reverse') ? [PLACES[0]] : PLACES.filter(([n]) => score(n) > 0).sort((a, b) => score(b[0]) - score(a[0]));
  const features = pick.map(([name, street, postcode, lat, lon]) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [lon, lat]},
    properties: {name, street, postcode, district: 'Orchard', city: 'Singapore', countrycode: 'SG', osm_key: 'railway'}}));
  await route.fulfill({status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({type: 'FeatureCollection', features})});
}
/** Use recorded search on a Playwright browser context (unless LIVE_SEARCH=1). */
async function useRecordedSearch(ctx) {
  // Testing a preview build whose storage keys were renamed (e.g. STORE_PREFIX=pathway-phase8- for /phase8-preview/):
  // reads and writes of 'pathway-v3' / 'pathway-v2' in the page go to the renamed keys, so the suites can seed and read
  // preferences unchanged. This also redirects the app's own calls, so it can't show that the preview is isolated:
  // check that separately, without STORE_PREFIX (docs/phone-preview.md).
  if (process.env.STORE_PREFIX) await ctx.addInitScript(prefix => {
    const map = k => k === 'pathway-v3' || k === 'pathway-v2' ? prefix + k.slice(8) : k, S = Storage.prototype;
    const [get, set, del] = [S.getItem, S.setItem, S.removeItem];
    S.getItem = function (k) { return get.call(this, map(k)); }; S.setItem = function (k, v) { return set.call(this, map(k), v); }; S.removeItem = function (k) { return del.call(this, map(k)); };
  }, process.env.STORE_PREFIX);
  if (process.env.LIVE_SEARCH) return ctx;
  await ctx.route(/photon\.komoot\.io/, photonFixture); await ctx.route(/nominatim\.openstreetmap\.org/, nominatimFixture);
  return ctx;
}
module.exports = {PLACES, photonFixture, nominatimFixture, useRecordedSearch};
