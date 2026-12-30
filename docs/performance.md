# Map loading performance

## Method
`tests/perf.js` (Playwright + Chrome DevTools Protocol) loads Pathway with an empty cache and records:
- **Search usable:** when the search field and app code are ready.
- **Map loaded:** when the style and visible tiles are loaded.
- every network request, including those from MapLibre's web workers.

| Profile | Settings |
|---|---|
| Desktop | 1440×900, no throttling |
| Mobile | 390×844 at 3× density, **4× CPU slowdown**, **1.6 Mbps / 150 ms RTT** (slow 4G) |
| Repeat visit | The same browser reloads after 8 s; the service worker is allowed |

First visits run with the service worker **blocked**, so every request goes through the throttled network. Medians of 2–3 runs.

```bash
PATHWAY_URL=https://meeyaow2.github.io/pathway/ node tests/perf.js 3
MAPSTYLE=liberty ONLY=mobile node tests/perf.js 2   # force a basemap or a profile
```

## Root cause
| Finding | Evidence |
|---|---|
| **Basemap tile weight (main cause).** OpenFreeMap's vector tiles over central Singapore are very dense | 150–416 KB per tile; desktop downloaded 9 tiles (**2.35 MB**), mobile 3 tiles (763 KB, ~5 s on slow 4G) before anything drew |
| Fonts and icon images queued behind the tiles | 3 font files (135 KB) + high-resolution icon images on phones (121 KB) |
| The map library blocked the planner | `maplibre-gl.js` (803 KB, 210 KB gzipped) loaded as a blocking script before `app.js`, so search wasn't usable until it had downloaded and run (2.4 s on mobile) |
| Short cache lifetime | GitHub Pages sends `Cache-Control: max-age=600` and headers can't be changed, so repeat visits after 10 minutes re-checked every file |
| "Minimal" style is no lighter | It uses the same vector tiles (1,026 KB on mobile) |
| No repeated map setup found | The map is created once; routes and markers update GeoJSON data rather than reloading the style |

## Changes
1. **OneMap is the default basemap.** It's Singapore's official raster map, served locally to Singapore users: about **140–300 KB** for a phone screen versus about 1 MB. It also shows Singapore detail such as numbered MRT exits. Streets and Minimal (OpenFreeMap) stay one tap away in the Layers menu, and an explicit choice is remembered.
2. **Lazy map.** `maplibre-gl.js` and its CSS are no longer render-blocking. The planner (`providers.js`, `audio.js`, `app.js`) runs first and then starts the map. `<link rel="preload" fetchpriority="low">` starts the download early without delaying the app.
3. **Instant placeholder.** A CSS-only street-grid placeholder (no requests) and a status card ("Loading map… You can search and plan routes now"), with Retry and "Use OneMap" if loading is slow or fails.
4. **Audio mode skips the map entirely** unless the person asks for it.
5. **Service worker** (`sw.js`):
   - App files and the map library: served from cache and refreshed in the background. The deploy workflow stamps the commit ID into the cache name, so each release replaces it.
   - Map tiles, fonts and icon images: cache-first, capped at 600 entries.
   - Search, routing and place lookups: never intercepted or stored.
6. **High-density screens** render at most 2× (not 3×), which keeps route lines crisp at lower GPU cost.

## Results

**Before:** the live site (`main` at 89feb79) on GitHub Pages. **After:** this branch served with the same gzip compression and 10-minute cache headers by `tests/serve.js`. Tiles come from the same third-party servers in both cases.

| Profile | Metric | Before | After |
|---|---|---|---|
| **Mobile** | First paint | 0.65–0.71 s | 0.61 s |
| | **Search usable** | **2.43–2.51 s** | **0.69 s** |
| | **Map loaded (default basemap)** | **9.2–9.6 s** (OpenFreeMap Streets) | **5.5 s** (OneMap) |
| | Map loaded if the person picks Streets | 9.2–9.6 s | 6.8 s (lazy loading only) |
| | Map data downloaded | 1,026 KB | 295 KB |
| | Repeat visit, map loaded | 2.4 s | **1.2 s** |
| **Desktop** | **Search usable** | **1.17–1.23 s** | **0.09 s** |
| | Map loaded | 3.5–3.8 s | 3.5 s |
| | Map data downloaded | 2,543 KB | 605 KB |
| | Repeat visit, map loaded | 1.8–1.9 s | 1.1–1.2 s |

**After the compact redesign** (same method, mobile, median of 3): search usable 0.72 s, map loaded 4.8 s, repeat-visit map 1.05 s. The performance gains are unchanged.

**Phase 7 (Journey Preview and arrival, 28 December 2026).** Same method, local server, median of 3 runs, measured twice against `main` back to back:

| Profile | Metric | `main` | Phase 7 |
|---|---|---|---|
| Mobile | First paint | 0.71–0.75 s | 0.71–0.76 s |
| | Search usable | 0.84–0.86 s | 0.89 s |
| | Map loaded | 5.03–5.07 s | 4.99–5.16 s |
| Desktop | Search usable | 0.10 s | 0.10 s |
| | Map loaded | 3.2–3.3 s | 3.3–3.4 s |
| Both | App files | 9 files, 82 KB compressed | 10 files, 91 KB compressed |

`arrival.js` (4 KB compressed) first loaded as a deferred script, which made mobile "search usable" about 170 ms slower because the first screen waited for one more request. It now loads straight after start-up, alongside the map, and the planner waits for it only before building the accessibility summary. The remaining ~40 ms on the throttled phone is the extra code in `app.js`, `ask.js` and `audio.js`. No dependencies were added. After the pre-merge arrival review (one run of 3, same method): mobile search usable 0.90 s, map loaded 5.05 s, app files 93 KB compressed, so within run-to-run noise.

**Phase 8 (journey preferences, 28–29 December 2026).** Same method, measured back to back against the Phase 7 branch, median of 5: mobile search usable 0.89 s → 0.94 s; first paint 0.71 s → 0.73 s; map loaded unchanged within noise; desktop search usable about 0.1 s for both. App files: 10 files, 94 KB → 11 files, 102 KB compressed. The first Phase 8 build took 1.07 s. CPU-only throttling showed no difference, so the cost was network: on HTTP/1.1 (6 connections per host) the new `prefs.js` was the 7th startup request, and `app.js` waited for a free connection. `index.html` now preloads `app.js` straight after the stylesheet, so the largest file starts first. GitHub Pages serves HTTP/2, without that limit. Details in [personalised planning](personalised-planning.md#measurements).

**Phase 8 refinement (30 December 2026).** Back to back against `8d50bc3`: first paint, search usable, map loaded, repeat visits, tap-to-frame and scrolling all unchanged within noise. App files 102 KB → 105 KB compressed. Details in [personalised planning](personalised-planning.md#refinement-pass-30-december-2026).

**Audio Mode voices (31 December 2026).** Back to back against `f563e12`, slow phone profile, 6 cold loads and 2 repeat visits each. App files 105 KB → 111 KB compressed (`audio.js` +3.6 KB, `app.js` +1.8 KB). Search usable on a cold load 1.00 s → 1.03 s, a small but consistent cost of the extra code. First paint 0.78 → 0.79 s. Map loaded and repeat visits are unchanged within noise. No audio is downloaded: voices come from the device.

**Map style switching** reuses the single map instance; the browser test checks that the map is created exactly once. Styles are applied with `setStyle(…, {diff: false})`. The default "diff" mode silently dropped the route and report layers, because it doesn't fire `style.load`. That was a bug, now fixed.

The desktop map time barely changed in this test environment because every OneMap tile request took about 1 s to reach the test machine, which is outside Singapore. Phones and computers in Singapore should see much shorter tile times, but that wasn't measured. **Re-run `tests/perf.js` against the live URL after deployment** to confirm the numbers on GitHub Pages.

## Third-party limits
- **OneMap tiles:** no published speed guarantee. Tiles are 256 px only (no high-resolution variant), so text on very dense phone screens looks slightly softer than on vector maps. Streets is available for anyone who prefers sharper labels.
- **OpenFreeMap:** free, no key. Dense-city tiles are large by nature (full building and point-of-interest detail at zoom 14).
- **Valhalla (FOSSGIS):** at most 1 request per second, no uptime guarantee. Pathway spaces its two route requests 1.1 s apart, so a comparison takes at least 1.1 s.
- **Photon:** fair use, no SLA.
- **GitHub Pages:** the 10-minute HTTP cache can't be changed; the service worker works around it.
