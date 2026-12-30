# Phase 4: product experience audit

This phase was an audit of the live site (https://meeyaow2.github.io/pathway/, `main` at the PR #3 merge) followed by a small number of fixes to the existing journey flow. **No new features were added.** It is written for a portfolio reader, so it is explicit about what was measured, what was assumed and what still needs people with lived experience of disability to test.

## How the audit was done

- **Automated walkthroughs** (Playwright, Chromium) of the full journey at 390 × 664 (iPhone 13), 768, 1024 and 1440 px: open → choose a destination → choose a start → compare → preferences → start guidance → off-route → reroute. Each step was screenshotted and measured (sheet height, number of visible controls, headings, focus order, element overlap).
- **The existing test suites** on unchanged `main`: 28/28 unit tests and 94/94 browser checks passed before any change.
- **Performance**: `tests/perf.js`, 3 runs per profile, desktop (no throttling) and mobile (4× CPU slowdown, ~1.6 Mbps / 150 ms RTT).
- **What it isn't:** there were no usability sessions, interviews, or tests with VoiceOver or TalkBack on real devices. Every finding below comes from inspecting the product, not from user research. The findings are hypotheses about user impact, and they should be checked with disabled people before they're treated as conclusions.

## Audit findings (before)

| Area | What was observed |
|---|---|
| Journey flow | Most people know where they're going before where they are, so they enter a destination first. After choosing only a destination, focus stayed in To, the panel said "Choose both a start and a destination." and nothing suggested using the current location. It was a dead end without a next step. |
| Route comparison | For ION → Paragon (and GPS → Paragon) Valhalla's wheelchair and standard profiles returned **the same 596 m path**. Pathway still showed two cards, tagged the wheelchair one "Best match" and said "Compared with standard walking route: 3 min longer". The only difference was the wheelchair profile's slower assumed pace, so a comparison was implied where no choice existed. |
| Information density | With a route loaded, the planner sheet was **2,729 px tall in a 570 px viewport, with 60 visible controls**. The guidance block (599 px) showed progress, GPS accuracy and disabled Pause/Stop buttons before guidance had started. All 10 directions (742 px) and every route preference (691 px) were always expanded, and preferences came last, after the directions. |
| Map and controls | On phones, the destination pin could sit **under the map buttons** (the four-button row above the sheet). The route was fitted to the sheet edge, not to the button row, and the fit ignored the pins when the searched address was off the route's end point. |
| Keyboard and screen reader | After the skip links, tab order went map canvas → attribution → two map markers → four map buttons → Audio mode → **From** → GPS → **To**. The search fields came after the map's controls because the map came first in the source order. |
| Visual consistency | Tokens, contrast and compact components were in good shape (axe WCAG 2.2 AA passed at all five widths, in audio mode and in high contrast). Quick-pick chips and "Get walking directions" correctly hide until they're relevant. |
| Reliability | Search fallback (Photon → Nominatim, plus local MRT data), routing failure (straight-line illustration) and offline states were already explained and tested. No console errors in any walkthrough. |
| Performance | UI interactive 0.79 s and map complete 4.9 s on simulated mobile; 1.0 s for both on repeat visits (service worker). The remaining cost is OneMap tile download time on a slow connection, which Pathway doesn't control. |

## The five highest-impact opportunities

### 1. Same path presented as two route options
- **Problem:** two cards, a "Best match" tag and a "3 min longer" trade-off for routes that follow the same path.
- **Who it affects:** everyone comparing routes, most of all wheelchair users and people with limited mobility, who may think the wheelchair-profile route avoids something the other doesn't.
- **Why it matters:** this is exactly the overclaiming the project tries to avoid. It implies a benefit that doesn't exist and adds a decision for no reason.
- **Solution:** detect when the two paths match, conservatively (see [How "same path" is decided](#how-same-path-is-decided)). If they match, show one *Walking route* card that says both profiles chose this path, gives the standard profile's time, and explains that the wheelchair profile assumes a slower pace. Explain the profile difference in the card's "About these routes and labels" panel.
- **Complexity:** low (one pure function, unit-tested).
- **Data dependencies:** none new; uses the Valhalla geometry already downloaded.
- **Evaluation:** an automated check that two cards are never the same path; in research, whether people can say correctly what the wheelchair profile does and doesn't account for.

### 2. Destination-first dead end
- **Problem:** after choosing a destination, the panel said nothing useful and focus stayed in the wrong field.
- **Who it affects:** everyone; most of all screen-reader and keyboard users, who rely on focus and status messages to know what to do next.
- **Why it matters:** this is the first step of the main task. A dead end there breaks the "one continuous workflow" goal.
- **Solution:** the status message says what's next ("Next, choose where you're starting from, or use your current location"), focus moves to From, and the route panel offers **Use my current location**, with room for it in the collapsed sheet. The same applies the other way round (start first → "Next: choose a destination").
- **Complexity:** low.
- **Data dependencies:** none. GPS remains opt-in and approximate.
- **Evaluation:** time and number of actions from opening the app to seeing routes; whether screen-reader users hear the next step without having to explore.

### 3. A planner that shows everything at once
- **Problem:** a 2,729 px sheet with 60 controls. Guidance controls showed before guidance, and preferences came after the directions.
- **Who it affects:** people with cognitive or sensory needs, people with low vision using large text, and anyone on a phone.
- **Why it matters:** the brief asks for progressive disclosure and for not overwhelming people with settings before they've planned.
- **Solution:**
  - Before guidance, the visual planner shows the route, the first instruction and the "Something changed?" recovery options. Progress, GPS status and the guidance controls appear once guidance starts.
  - Directions collapse behind "Show all N steps".
  - *(Phase 4; replaced in Phase 8, see [personalised planning](personalised-planning.md).)* *Your needs* moves up to sit right after the routes, matching the flow (compare → preferences → choose). It shows the eight quick choices, with the fine-grained preferences collapsed behind "Fine-tune preferences · 2 route settings on", so it stays visible that settings are affecting the suggestion.
  - **Audio mode keeps everything expanded**: nothing to hunt for by ear.
- **Complexity:** medium (CSS states plus test updates); no logic changes.
- **Data dependencies:** none.
- **Evaluation:** sheet height went from 2,729 px to 1,245 px and visible controls from 60 to 54. In research, whether people find preferences and recovery options when they need them.

### 4. Map buttons covering the destination
- **Problem:** the destination pin could be hidden under the map buttons on phones.
- **Who it affects:** sighted phone users, including people with low vision who rely on the map.
- **Why it matters:** "map prominent, no overlapping floating controls" was an explicit requirement, and the destination is the most important thing on the map.
- **Solution:** on phones, the map fit keeps the route above the button row, and the fit includes both pins as well as the route line.
- **Complexity:** low.
- **Data dependencies:** none.
- **Evaluation:** an automated check that no pin overlaps any map button after a route is fitted.

### 5. Search came after the map in keyboard and screen-reader order
- **Problem:** the four map buttons, two markers and the canvas came before From and To.
- **Who it affects:** keyboard, switch and screen-reader users.
- **Why it matters:** WCAG 2.4.3 (focus order). The primary task should come first.
- **Solution:** the map comes after the journey panel in source order. The layout is unchanged because positioning is explicit in CSS.
- **Complexity:** low.
- **Data dependencies:** none.
- **Evaluation:** an automated focus-order check; manual VoiceOver and TalkBack checks are still needed.

All five were implemented, because each was small, testable and fixed the existing flow rather than adding to it.

## After

| Measure (390 px, GPS → Paragon) | Before | After |
|---|---|---|
| Planner sheet height with a route | 2,729 px | 1,245 px |
| Visible controls in the planner | 60 | 54 |
| Cards for one physical path | 2 ("Best match", "3 min longer") | 1, explaining both profiles agree |
| First field after the skip links | Map canvas | Audio mode toggle, then From |
| After choosing only a destination | Focus stays in To; "Choose both…" | Focus moves to From; next step stated; "Use my current location" offered |
| Destination pin under a map button | Yes | No |

Screenshots: [`screenshots/phase4/`](screenshots/phase4/) (`before-*` from the live site, `after-*` from this branch).

## Scenario testing

These are automated simulations with recorded search responses and live routing. They show the flow works mechanically, not that it works for the people described.

| Scenario | What was run | Result / gap |
|---|---|---|
| 1. Wheelchair user, MRT station → building | Orchard MRT → Paragon with wheelchair preferences; choose an LTA exit; open accessibility details; avoid a point | Passes. **Gap:** which exits have lifts isn't in open data, and Pathway says so. When both profiles agree, there's now one card instead of a false choice. |
| 2. Blind commuter, Audio mode | Plan, hear the comparison and accessibility summary, start, pause, repeat, "Where am I?", switch to the screen-reader channel, stop | Passes; all controls stay expanded in Audio mode. **Gap:** not tested with VoiceOver or TalkBack on real devices. |
| 3. Limited mobility, choosing between routes | Orchard → Somerset: two different paths with a trade-off line (time, stair sections, crossings, underground metres) | Passes. **Gap:** no slope or kerb data, so "fewer stairs" is the only physical-effort signal. |
| 4. Unavailable lift or blocked path | "Something changed?" → avoid a lift, stairs or crossing; reroute from GPS | Passes. **Gap:** Pathway can't know a lift is out of service; the person has to tell it. |
| 5. Primary search unavailable | Photon returns 429 → suggestions pause with an explanation → Enter uses Nominatim → MRT stations still found locally | Passes. |
| 6. Large text / high contrast | 320 px with large text (no overflow or overlap); high contrast with axe | Passes. **Gap:** the needs chips are large at 19 px text; worth checking with low-vision users whether the collapsed fine-tuning is easy to find. |

## Performance (before and after)

`tests/perf.js` on a local server that mimics GitHub Pages, with the OneMap basemap. Measured back to back (`main` and this branch served side by side, alternating, 2 rounds of 3 runs each, medians in ms), after the same-path fix:

| Profile | Metric | `main` round 1 / 2 | Branch round 1 / 2 |
|---|---|---|---|
| Mobile, first visit | UI interactive | 801 / 796 | 810 / 800 |
| | Map complete | 5,000 / 5,200 | 4,900 / 4,860 |
| Desktop, first visit | UI interactive | 89 / 91 | 81 / 96 |
| | Map complete | 3,244 / 3,210 | 3,185 / 3,028 |
| App files (compressed) | | 74 KB | 77 KB |

The same-path comparison runs once per route search, after routing, never at page load. It takes about 0.7 ms for a typical 1.3 km route and about 8 ms for a dense 10 km route (Node, this machine).

These changes are layout and logic only (no new requests, no new dependencies), and the differences above are within run-to-run variation, which mostly comes from OneMap tile download times. The remaining cost on slow mobile connections is OneMap tile download time, which [performance.md](performance.md) covers.

## How "same path" is decided

The first version of the check sampled about 40 points per route with a 15 m tolerance. A review of the PR found that a short bypass, such as a ramp around a stair section, could fall between samples and be merged away. A tolerance that wide could also merge a footway on the other side of a narrow road. The check is now deliberately conservative: **any doubt means "not the same", and both routes stay visible.**

| Rule | Why |
|---|---|
| Same number of stairs, lifts, escalators and crossings in the directions | A different count is a different journey, whatever the geometry says. |
| Lengths within 1% (10 m minimum) | The same OpenStreetMap ways give the same length. |
| Both lines filled in every 2 m, and every one of those points within 3 m of the other line, checked in both directions | When both profiles use the same ways, coordinates match to well under a metre. Different point spacing compares fairly, and no stretch goes unchecked. 3 m allows for rounding but not for a parallel footway or linkway, which can differ in kerbs, crossings and shelter. |

The unit tests cover:
- identical paths with different time estimates
- 1 m vs 25 m point spacing, and spacings that never share a point
- sub-metre offsets
- a 16 m bypass slid along the whole route, with the same reported length so geometry alone must catch it
- parallel paths 4, 8 and 15 m away
- the same start and end with a different way between them
- each count differing on identical geometry
- missing data
- a 10 km dense route compared in well under a second

Every case is checked in both directions. Run against the old implementation, the new tests fail four times (short detour, parallel path, count difference, length).

Live check: GPS → Paragon (both profiles 596 m, no stairs or lifts, identical path) is still one card. ION → Paragon currently returns a wheelchair route with a lift and a standard route with two stair sections at almost the same length (491 m and 494 m), and it is correctly shown as two cards.

## Known limitations

- Pathway was designed from personal observation, desk research and assumptions about access needs. **It has not been validated through research or usability testing with disabled people.**
- Not independently verified, not universally accessible and not safe as someone's only aid for independent navigation. The GPS, crossing, OCR and route-suitability warnings are unchanged.
- The same-path check can only compare what the routing service returns. If OpenStreetMap is missing a stair section or a kerb on both paths, both profiles will miss it too. One card means both profiles chose this path, not that the path is accessible.
- In the map view, "Where am I?" and the GPS status line now appear only once guidance starts (always in Audio mode). Whether sighted users miss them before starting is untested.
- Collapsing directions and preferences saves space but adds a tap. In Audio mode nothing is collapsed.
- Automated accessibility checks (axe) passed, but they can't judge whether the flow makes sense to someone using a screen reader.

## Assumptions to test with people with lived experience

Phase 5 folds these into the full [assumptions register](research/assumptions-register.md) (A15, A16 and others), with a plan for testing them.

1. Destination-first is the common starting point, and offering the current location as the next step helps rather than surprises.
2. One card with "both profiles chose this path" is clearer than two near-identical cards, and people understand what the wheelchair profile does and doesn't consider.
3. Hiding guidance controls until guidance starts reduces confusion for sighted users without hiding anything people look for before starting.
4. *Your needs* after the route list (rather than before planning) is the right moment to ask, and "Fine-tune preferences · N on" is discoverable. *(Superseded in Phase 8: preferences are now summarised above the routes, with an editor that opens in place. See [personalised planning](personalised-planning.md).)*
5. Audio mode users prefer everything expanded over a shorter page.

## Data gaps (unchanged by this phase)

Lift status, which MRT exits have lifts, kerb heights, ramps, slopes, tactile paving, accessible crossing signals, covered linkways and rest seating remain unknown in open data. They're listed as *Unknown*, never as fine. See [accessibility-data-sources.md](accessibility-data-sources.md) and [future-backend.md](future-backend.md).

## Next phase (suggested)

1. **Research before features:** 5–8 moderated sessions covering wheelchair users, blind and low-vision people (with their own VoiceOver or TalkBack set-up), older travellers and people with cognitive needs, built around the six scenarios above.
2. Real-device testing (not possible in this environment):
   - **iPhone and Android:** after tapping a destination, focus moves to From. Check whether the on-screen keyboard opens and covers "Use my current location". If it does, move focus only when the destination was chosen with a keyboard.
   - **VoiceOver and TalkBack:** that the "Next, choose…" status is announced once, and that the collapsed "Show all steps" section and the preference editor ("Change", Phase 8) are announced as expandable.
   - **Sighted users:** whether anyone looks for "Where am I?" or the GPS status before starting guidance.
3. If research supports it, move the "Something changed?" options into a persistent guidance bar while guiding.
4. Only then revisit data: the lift-maintenance proxy described in [future-backend.md](future-backend.md).
