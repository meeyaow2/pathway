# Phase 5: evidence audit and findings

What was checked on 17 December 2026, what was found, and what was changed, with each change tied to evidence.
Nothing here comes from participants: **no usability sessions or real-device assistive-technology tests have taken
place yet.** Evidence types follow the [assumptions register](assumptions-register.md).

## 1. Phase 4 release: production verification

PR #4 was merged into `main` (merge commit `33aee53`). The GitHub Pages workflow (test → build → deploy) succeeded, and
the live site served the new files (`access.js`, `app.js` and `index.html` byte-identical to `main`; `sw.js` stamped
with build `33aee535`).

| Check (production, https://meeyaow2.github.io/pathway/) | Result |
|---|---|
| Full browser suite against the live site with **live search** (Photon) and live routing | **105/105 passed.** Covers search, start and destination, comparison, the Journey Accessibility Summary, MRT exits, preferences open and closed, guidance start and stop, Audio mode, pins clear of map buttons, focus order, axe WCAG 2.2 AA at 375/390/768/1024/1440 px, Audio mode and high contrast, and service-worker registration. |
| Identical paths show one card | **Pass.** Plaza Singapura → The Cathay and Raffles Place MRT → Lau Pa Sat (both profiles chose the same path) each showed one "Walking route" card, labelled "The wheelchair and standard profiles chose the same path." |
| Different paths stay separate | **Pass.** Orchard MRT → Paragon: wheelchair profile 1,002 m vs standard 567 m with 2 stair sections, as two cards. GPS near Orchard → Paragon: 545 m with 1 lift vs 544 m with 1 stair section, as two cards. The Phase 4 rule requires identical stair, lift, escalator and crossing counts, so a pair like this can't be merged. On these routes the older rule also kept them apart. |
| Desktop 1280 px, keyboard only, live search | **Pass.** Skip links, Audio mode, From, location button, To, in order; both pins in view; no JavaScript errors. |
| Service worker on the live site | **Pass.** It controls the page after reload; one app cache, named for the deployed build; the cached `access.js` is identical to the network copy. |
| Service worker upgrade from an older build | **Problem found** (see P5-1). Not specific to Phase 4: it affects anyone who loaded Pathway in the 10 minutes before any deploy. |

## 2. Audit methods

| Method | Tool | Limits |
|---|---|---|
| Code review against the assumptions | Reading `app.js`, `access.js`, `providers.js`, `sw.js`, `styles.css` | Shows intent, not experience. |
| Automated accessibility | axe-core (WCAG 2.2 A/AA tags) in Playwright Chromium; custom checks for target size, overlap, 400 % zoom (320×256), text spacing (1.4.12), reduced motion, forced colours, and focus not obscured (2.4.11: focused element hit-tested at 5 points) | Desktop Chromium only; no real screen reader; heuristic hit-testing can flag partly visible elements. |
| Short and landscape viewports | 667×375, 844×390, 780×360, 640×400 (1280×800 at 200 %), 683×330 (1366×768 at 200 %), 390×400 (short phone-width window), 320×256 (1280×1024 at 400 %) | Emulated, not real devices or keyboards. |
| Service-worker upgrade | Two simulated deploys of the real `sw.js` behind `cache-control: max-age=600` (GitHub Pages' header) | Chromium only. |
| Singapore data review | Live Photon, Valhalla and the LTA exit snapshot, from Node and the browser ([singapore-journey-review.md](singapore-journey-review.md)) | Desk only; no site visits. |

## 3. Findings, prioritised

Severity and priority use the framework in [templates/findings-synthesis.md](templates/findings-synthesis.md).
Confidence here means how sure we are that the *technical* problem exists, not how much it matters to people.

### Fixed in Phase 5 (clearly reproducible)

| ID | Finding | Evidence | Severity | Fix | Test |
|---|---|---|---|---|---|
| P5-1 | **A new deploy could be served stale for up to 10 minutes, and kept offline.** GitHub Pages sends `max-age=600`; the service worker's network-first fetches went through the browser's HTTP cache, so after a deploy the *new* build's cache was filled with the *old* files. | Reproduced in a browser with the real `sw.js`: after the second deploy, `access.js` served and cached was the old one, online and offline. With `cache-control: no-cache` from the server it didn't happen, which isolates the cause. | Serious (stale or mismatched app files; safety copy could lag a release) | App-file fetches and the install precache use `cache: 'no-cache'`: a conditional request (ETag) that returns 304 when nothing changed. | `tests/sw.test.js` (fails without the fix); new `tests/sw-upgrade.js` browser test (2 of 5 checks fail without the fix: the page itself was new but `access.js` stayed old, live and offline; 5/5 pass with it). |
| P5-2 | **Searching "ION Orchard" offered MRT stations first.** Station matching used substrings, so "ion" matched "Stat**ion**" and every station matched. Pressing Enter picked Orchard MRT Station; planning from Orchard MRT then failed with "Start and destination are the same place." | Live search output; unit test. | Serious (wrong place chosen silently by keyboard users) | Typed words must start a word of the station name (or, from 4 letters, appear inside it, as in "front" → Harbourfront). | `tests/access.test.js`: "ION Orchard" gives no station, while "orch", "harbour front", "One-North", "dhoby", "pioneer", "Bukit Panjang LRT" and "Somerset exit B" still match. |
| P5-3 | **At 400 % zoom the journey panel covered From and To.** At 320×256 CSS px (1280×1024 at 400 %) the overlay sheet covered the search fields and the location button before anything was entered; pointer users couldn't start, and keyboard focus landed on hidden fields. | Hit-testing and screenshots; WCAG 1.4.10 Reflow and 2.4.11 Focus Not Obscured. | Serious (core flow blocked at a WCAG-required zoom level) | On short screens the layout stacks search, panel and map in one scrolling column, as Audio mode already does: below 600 px wide at 440 px tall or less, and 600–899 px wide at 350 px tall or less. A first threshold of 320 px left From and To covered between about 330 and 440 px tall (for example 1366×768 at 200 %, about 683×330), which a sweep of sizes caught during review. | `tests/e2e.js`: "short window (W×H): From, To and location buttons are never covered; no sideways scrolling" at 320×256, 683×330 and 390×400. |
| P5-4 | **Map attribution was hidden behind the panel on phones.** MapLibre's stylesheet loads after Pathway's and reset the attribution position to the bottom edge, under the sheet. The OneMap, SLA and OpenStreetMap credits weren't visible, and keyboard focus moved to the hidden "i" button and links. | Screenshot of the focused attribution under the sheet; `bottom` computed as 0 px. | Moderate (2.4.11 focus hidden; attribution required by data licences not shown) | A more specific selector keeps it above the sheet and tab bar. Map buttons moved up 24 px on phones so they clear a two-line attribution. | `tests/e2e.js`: attribution sits above the panel and is on top at its centre. The existing overlap and axe target-size checks then caught (and now pass) the collisions this exposed at 320, 375 and 768 px. |
| P5-5 | **One "Walking route" card didn't say why there was only one option.** The explanation ("both profiles chose the same path", and the standard profile's estimate) was in the screen-reader label only; CSS hid it on screen. A Phase 4 browser check for the visible text never ran, because live routes for that test differed. | Code (`.route-card .meta.note{display:none}`); production card text on Plaza Singapura → The Cathay. | Moderate (sighted users got less information than screen-reader users) | The note is shown on screen for merged cards only. | `tests/e2e.js`: deterministic same-path test (both profiles sent the same routing request), checking the visible text and the accessible name. |

All automated suites after the fixes: **unit 40/40, browser 110/110, service-worker upgrade 5/5.**

| Before | After |
|---|---|
| ![At 320×256 the journey panel covers From and To](../screenshots/phase5/before-zoom-400.jpg) | ![At 320×256 the tabs, From and To and the panel stack in one scrolling column](../screenshots/phase5/after-zoom-400.jpg) |
| ![On a phone the focused map attribution is hidden behind the panel; no map credits are visible](../screenshots/phase5/before-attribution-hidden.jpg) | ![The OneMap and Singapore Land Authority attribution sits above the panel, and the single route card says both profiles chose the same path](../screenshots/phase5/after-same-path-card.jpg) |

### Not changed: needs participants, devices or field data first

These are real observations, but the right response depends on what people need, so they stay hypotheses.

| ID | Observation | Evidence | Why not changed now | Next step |
|---|---|---|---|---|
| H1 | 10 of 12 sampled trips record no stairs and no lifts. | Desk review | It's a data gap, and the wording already says "recorded". Whether people read it that way is the question. | Explain-back in sessions (A11); field walks. |
| H2 | Routes end 17–68 m before the destination point; entrances are unknown. | Desk review | Needs entrance data, or a design for "last 50 m" uncertainty that participants understand. | Field walks (A12); interview on arrival. |
| H3 | Station-to-mall indoor links (City Hall → Raffles City and others) appear to be routed along streets instead. | Desk review | Needs on-site confirmation that the link exists, and of how it's mapped. | Field checklist; OpenStreetMap contribution if confirmed. |
| H4 | Same-named results (Singapore General Hospital ×3, Changi Airport T3 ×3) give no way to tell them apart. | Desk review | Better disambiguation would be a design change; first learn how people pick. | Scenario E observation (A17). |
| H5 | "Tampines Hub" puts a running track first. | Desk review | Search-provider ranking; local re-ranking risks other errors. | Collect real queries in Scenario E. |
| H6 | On landscape phones and at 200 % zoom, the panel opens half-way after a route loads and covers the To field until dragged down. | Emulated viewports | Common bottom-sheet behaviour; the field stays reachable. A redesign would be speculative. | Device checklist I5 and D7; Scenario E. |
| H7 | iOS Dynamic Type doesn't enlarge Pathway's text. | Code (no system font keywords) | Not a WCAG failure (page zoom and Pathway's Larger text work). Whether it matters to iPhone users is unknown. | Device checklist I3. |
| H8 | On phones, the map's own focus ring is mostly behind the search card and panel when it's focused (part of the map stays visible). | Hit-testing and screenshot | Meets 2.4.11 (not entirely hidden). | Note in device testing. |
| H9 | At 600–899 px the map's scale bar sits behind the floating panel. | Measured | Not interactive; low impact. | Later. |

## 4. Assumptions that remain unvalidated

**All of them.** A1–A19 in the [assumptions register](assumptions-register.md) are untested with people. In particular:

- Route facts are enough to decide (A1), and "wheelchair-profile" and "No stairs recorded" aren't read as verified (A2, A11).
- MRT exit choice helps without lift data (A3).
- The whole flow works with VoiceOver and TalkBack (A4). Only automated desktop checks exist.
- Confidence labels and the summary are understood (A5, A6).
- Comparisons reflect what matters to people with limited mobility (A7).
- The interface is understandable across cognitive and sensory needs (A8), and isn't overwhelming (A10).
- Recovery options are discoverable and useful (A9).
- The last stretch to an entrance is manageable (A12), and GPS guidance helps despite its accuracy (A13).
- Audio mode's timing and amount of speech suit blind and low-vision people (A14).

## 5. Performance after the fixes

Back to back against `main` on the same machine, one run each, two rounds (ms):

| | `main` | Phase 5 branch |
|---|---|---|
| Mobile first visit: interface usable | 804 / 815 | 795 / 821 |
| Mobile first visit: map complete | 4,658 / 4,868 | 4,850 / 4,981 |
| Mobile repeat visit: interface usable | 146 / 244 | 178 / 229 |
| Desktop first visit: map complete | 3,694 / 3,066 | 3,205 / 3,064 |
| App files | 77 KB | 78 KB |

The differences are within run-to-run variation. The service-worker change adds one conditional request (normally
a 304 with no body) per app file on repeat visits. The local test server doesn't send `max-age`, so this benchmark
can't show the effect of the HTTP-cache change on repeat visits either way.
