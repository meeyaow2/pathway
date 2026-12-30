# Personalised journey planning and progressive disclosure (Phase 8)

**Status, 28 December 2026: in review, not merged or deployed. Built and tested automatically. Not tested on real devices or with disabled people.** Nothing here is a research finding: the problems below come from walking through Pathway on an emulated phone and desktop, and from reading the code.

## Dependency on Phase 7

Phase 8 is built on the Phase 7 branch (`claude/phase-7-journey-preview`, PR #8, unmerged at commit `0c20094`) because it reorganises the Journey Preview and station exits that Phase 7 added. Its pull request targets that branch, so the Phase 8 diff shows only Phase 8 changes. Merge PR #8 first; GitHub then retargets the Phase 8 pull request to `main`. If PR #8 changes again, Phase 8 needs those commits merged in before it's reviewed.

## Audit (before Phase 8)

Measured with Orchard MRT → Somerset MRT (a sample journey with station exits at both ends), on an emulated iPhone-size screen (390 × 844) with the panel fully open, and at 1440 × 900.

| | Phone (390 px) | Desktop (1440 px) |
|---|---|---|
| Controls in the panel before planning | 54 (35 on screen) | 53 (32 on screen) |
| Controls in the panel with a route | 96 (18 on screen) | 96 (17 on screen) |
| Panel length with a route | 2,390 px: 3.2 screens | 2,399 px: 3.5 screens |
| Panel order with a route | Start guidance · Route options · Before you go · Station exits (both stations, 14 exit buttons) · Your needs · Journey guidance · Read a sign · Walking directions | same |
| Actions to see routes | 4 (choose From, choose To; routes are found automatically) | 4 |
| Actions to change one route preference | 3 plus scrolling past the exits (scroll to *Your needs*, open *Fine-tune preferences*, choose) | 3 |
| Actions to compare routes | 0: both route cards are shown | 0 |

### The five highest-impact problems

1. **Preferences are asked for as disability identities.** *Your needs* offers eight labels such as "Wheelchair user", "Blind" and "Older traveller". Each quietly turns on a bundle of settings, turning one off doesn't undo its bundle, and "Blind" also switches on Audio mode. People have to categorise themselves to get a functional result, and can't see what changed. The functional settings are hidden behind *Fine-tune preferences*.
2. **The settings shaping the suggestion are out of sight.** Wheelchair-profile routing and *Prefer lifts* are on by default. That's why a 24-minute route is marked "Best match" over a 17-minute one, but the only clue is "· 2 route settings on" in a collapsed section 1,500 px further down. The route card never says *which* preference made it the suggestion.
3. **Station exits take over the panel.** For a station-to-station journey, both stations' exits are expanded at once: two groups of seven buttons plus "All 13 exits", before anyone has said they care which exit. On a phone this pushes preferences and guidance two screens down.
4. **One long page for every stage.** Before a route exists, the planner shows Journey guidance ("NOT STARTED"), voice settings, the camera tool and empty directions. During guidance, the route cards, Journey Preview, exits and preferences stay above the guidance controls. Audio mode deliberately keeps everything expanded; the visual planner has no reason to.
5. **Duplicated and conflicting controls.**
   - *Spoken updates* (a preference chip) and *Speak updates automatically* (a voice-settings checkbox) are the same setting in two places.
   - Ask Pathway changes the same saved preferences as the planner. Saying "I can't walk far" for one trip changes every later journey, and the only way back is Undo in that conversation.
   - Preferences that Pathway can't act on (ramps, kerbs, crossing signals, covered linkways, rest stops) are toggles next to ones it can, so choosing one looks as if it does something.

## Preference classification

| Preference | Class | What Pathway actually does |
|---|---|---|
| Avoid recorded stairs | A: changes the suggestion | Suggests the route with fewer stair sections recorded in OpenStreetMap |
| Wheelchair-profile routes | A | Suggests the route Valhalla calculates to avoid recorded steps |
| Use mapped lifts | A: changes the calculation | Recalculates so lifts in map data aren't treated as a detour. Lift status is unknown |
| Shorter walking | A | Suggests the shorter route |
| Fewer road crossings | A | Suggests the route with fewer crossings in map data |
| Fewer turns | A | Suggests the route with fewer direction changes |
| Less walking along roads | A | Suggests the route with less footway mapped beside roads |
| More underground or indoor (experimental) | A | Suggests the route with more mapped underpass, tunnel or indoor footway |
| Simpler directions | B: changes presentation | Shorter step wording, larger step text |
| Spoken updates | B | Reads guidance aloud |
| Larger text, High contrast | B | Page display |
| Visual-only alerts, Vibration | B | Alerts shown, not spoken; vibration on Android only |
| Ramps, gentle slopes and kerbs, accessible crossing signals, covered linkways, rest stops | C: no data | Recorded as a need and repeated as unknown. Never changes routes |
| Reduced visual detail | Not offered | Not built. Audio mode is the closest option |

Pathway calculates at most two routes (standard and wheelchair profile, or alternatives that avoid one point). Class A preferences **choose between those routes**; they don't find a new one.

## What changed

| Problem | Change |
|---|---|
| 1. Identities instead of needs | *Your needs* is gone. The editor asks "What would make your journey easier?" with plain checkboxes grouped by what they do (see the classification above). Five optional **Quick start** shortcuts are named by function, such as "Avoid steps, use lifts" and "Easier to see". Each only turns preferences on; nothing is turned on without you seeing it ticked. Identity labels are no longer stored. |
| 2. Hidden settings | **Your journey preferences** sits at the top of the planner, above the routes: one line ("Wheelchair-profile route · Mapped lifts") and a **Change** button that opens the editor in place. Above the route cards, one sentence says why the suggested route was suggested, quoting map-data figures. |
| 3. Exits take over | Each station shows "Selected: Station centre" with **Change exit**. The list opens only when asked for, sorted by straight-line distance, with the current choice focused. Choosing an exit closes it and returns focus to Change exit. |
| 4. One page for every stage | Before a route: the visual planner hides the guidance section and its skip link. During guidance: route cards, Journey Preview, exits and preferences are hidden until **Something changed? → Compare routes / Choose another exit** brings them back. After guidance: everything returns. Audio mode still shows everything. |
| 5. Duplicates and conflicts | Ask Pathway changes are **for this journey only** unless saved (see below). Preferences Pathway can't check sit in a collapsed "Needs Pathway can't check yet" group that says they never change routes. *Spoken updates* is still offered both in the editor and in Voice and alert settings, as the same setting kept in sync. |

| | Before | After |
|---|---|---|
| Phone, with a route | ![Before: Start guidance, then route options; preferences far below](screenshots/phase8/before-phone-route.png) | ![After: the preference summary and the reason for the suggestion above the route cards](screenshots/phase8/after-phone-route.png) |
| Station exits | ![Before: fourteen exit buttons for two stations](screenshots/phase8/before-phone-exits.png) | ![After: each station shows its current choice and Change exit](screenshots/phase8/after-phone-exits.png) |
| Desktop | ![Before: desktop planner](screenshots/phase8/before-desktop-route.jpg) | ![After: desktop planner with the preference summary](screenshots/phase8/after-desktop-route.jpg) |

| First visit (invitation) | Editor | Compare routes |
|---|---|---|
| ![The optional invitation: Choose preferences or Not now](screenshots/phase8/after-phone-first-visit.png) | ![The editor: quick start shortcuts and route checkboxes, each with what it does](screenshots/phase8/after-phone-editor.png) | ![Two routes side by side: time, distance, stairs, lifts, crossings](screenshots/phase8/after-phone-compare.png) |

### Set-up

There's no onboarding. On a first visit the summary shows the starting settings and an invitation: "What would make your journey easier? Choosing is optional…" with **Choose preferences** and **Not now**. Routes work without answering. *Not now* is remembered. Anyone who had changed a setting before Phase 8 isn't shown the invitation.

The editor is one compact view (refined 30 Dec):
- **Journey preferences**, open: *Avoid recorded stairs*, *Shorter walking*, *Fewer road crossings*, *Prefer mapped lifts* and *Wheelchair-profile routes*. *Fewer turns*, *Less walking along roads* and *More underground or indoor* are in **More journey preferences**, collapsed unless one is on.
- **Display and guidance**, collapsed unless one is on (simpler directions, spoken updates, larger text, high contrast, visual-only alerts, vibration).
- **Additional needs: data not yet available**, collapsed (ramps, slopes and kerbs, crossing signals, covered linkways, rest stops).
- **Shortcuts (optional)**, collapsed, last. Each shows "Turns on: …" on screen. A shortcut only turns preferences on, never off, and opens the section it changed so the change is visible.

Collapsed sections show how many are on ("2 on"). Every change applies immediately. **Done** (or Escape) closes it and returns focus to Change. **Reset preferences** asks first, then restores the starting settings (wheelchair-profile routes and mapped lifts) without touching Audio mode or voice settings.

## Storage, privacy and migration

- One store: `pathway-v3` in this browser's `localStorage`, now `prefsV: 4`. The planner and Ask Pathway read and write the same preferences. There is no account, cloud copy, analytics or tracking, and preferences never appear in the page address.
- Saved: functional preferences, voice settings, whether the person has chosen, and whether they dismissed the invitation. **Not saved any more:** the "Your needs" identity labels (wheelchair user, blind and so on). Older data is read once to decide whether to show the invitation, and isn't written back.
- Sent anywhere: nothing about preferences, except that routing is asked to treat lifts normally (`elevator_penalty`) when *Use mapped lifts* is on, as before. Both route profiles are always requested, so the wheelchair profile says nothing about the person. Checked by a browser test that inspects every request.
- Migration (`PathwayPrefs.migrate`, unit-tested): v3 data keeps every setting, including larger text, contrast, Audio mode, map style and voice settings. v2 data is converted as before. Running it twice changes nothing.
- Blocked storage: preferences apply for the visit, and the summary says "This browser isn't letting Pathway save preferences, so they'll apply until you close or reload the page."
- Preview and live site: the hosted previews rename the keys (Phase 7 `pathway-preview-v3`, Phase 8 `pathway-phase8-v3`), so they and the live site can't overwrite each other. Nothing copies settings between them. See [phone-preview.md](phone-preview.md#hosted-previews-on-github-pages).

## Recommendation and alternatives

- Ranking is unchanged (`recommendIndex`): preferences choose between the routes Pathway already calculates. Both routes stay listed. When both profiles produce the same path, one route is shown with that explanation.
- The suggested card has a **Suggested** tag (spoken as "Suggested for your preferences"). There's no "best", "safest" or score.
- The reason is one muted line under the suggested card, not a panel above the routes (`PathwayPrefs.reasonText`). It names the preference that decided it, gives the difference from map data, and states the cost in time or any preference it does worse on: "Suggested for “Avoid recorded stairs”: 2 fewer recorded stair sections than the standard walking route. About 7 min longer." A journey-only change says "(this journey)". When wheelchair-profile routing chose a route but map data shows no stair difference, it says so. There's no reason when routes are equal, and a note when no route meets a preference ("Every route has stairs recorded in map data. The suggested one has the fewest").
- Before 30 Dec the reason was circular ("…is suggested because it's the wheelchair-profile route, and you prefer fewer recorded stairs (0 stair sections recorded, against 2)") and sat in a panel above the cards.
- **How the routes differ** (collapsed) lists only the facts that differ, as a table. Facts that are the same go on one line ("Same on both: lifts (none mapped)"), with "From map data, not verified. Not known for any route: …". The cards no longer repeat a "Compared with…" line.

## One route, the same figures everywhere

The route cards, Before you go, directions, Audio mode's summary and Ask's answers all read the selected route's `distance_m` and `duration_s`, with one rule: whole metres below 1 km, then km to one decimal place. Screen readers hear the same figure ("728 metres"); only live guidance rounds further, because GPS is approximate. When a route changes in the planner (another exit, a recalculation), route options already shown in Ask stop being buttons and say "The routes have changed in the planner since these options." Stair and lift counts never show fewer than the route's own directions mention. Valhalla often maps a lift as a node rather than an edge, and before 30 Dec a card could say "No lifts" while its directions said "Take the elevator". Routing geometry isn't changed to make figures agree. A different exit gives a genuinely different route and distance. Browser test K in `tests/e2e-prefs.js` checks all of this after switching routes, a new journey from Ask, changing an exit and recalculating.

## Ask Pathway

- A need said in the conversation ("I can't walk far") applies **for this journey only**, in one sentence: "I'll prefer shorter walking for this journey." **Save for future journeys** and Undo are secondary buttons, Undo last. The planner shows "For this journey only: Shorter walking" with **Save for future journeys** and **Use my saved preferences**.
- One decision per reply. With a route already planned, "Orchard MRT to Paragon, I can't walk far" gets: "I'll prefer shorter walking for this journey. You already have a route to Somerset MRT Station. Replace it with a route to Paragon?", with only **Replace route** and **Keep current route**. Routes for the new journey are found once, after Replace. Save and Undo come with them.
- Saying "always", "from now on" or "save this as my preference" saves straight away: "Saved. I'll prefer fewer recorded stairs on future journeys too."
- Journey-only changes last until saved, dropped, undone or the page is reloaded.

## Accessibility

- The editor uses native checkboxes in fieldsets with legends; each has its effect as a description. Collapsed sections are native `<details>`. Shortcuts are buttons described by their visible "Turns on: …" line, and the result is announced ("Turned on: …").
- The summary shows up to three preferences and "+N more" (four are shown in full). Screen readers get the whole list instead of the shortened one.
- Change, Done, Escape, Change exit and choosing an exit all move focus predictably and return it to the control that opened the view. Reset asks first and moves focus to the question.
- Targets are at least 24 × 24 px (checkboxes) and 44 px tall (buttons). No sideways scrolling at 320–1440 px with everything open, including large text at 320 px.
- Audio mode still shows everything; preferences work the same there.
- Automated WCAG checks (axe, WCAG 2.2 AA) pass on the planner with the editor, exits and comparison open at six widths. **That doesn't establish usability with real assistive technologies**: see the device checklist (F7, P8-1 to P8-4).

## Measurements

Same journey and method as the audit, local server, emulated devices.

| | Before (Phase 7) | After (Phase 8) |
|---|---|---|
| Controls in the panel before planning (phone) | 54 | 20 |
| Controls in the panel with a route (phone / desktop) | 96 / 96 | 52 / 52 |
| Panel length with a route (phone / desktop) | 2,390 / 2,399 px | 2,141 / 2,150 px |
| Actions to see routes | 4 | 4 |
| Actions to change one route preference | 3, after scrolling about 1,500 px | 2 (Change, tick), no scrolling |
| Actions to compare routes | 0 (cards) | 0 (cards), 1 for the side-by-side table |
| Planner path in `tests/ask-compare.js` | 7 taps | 7 taps |
| App files on first load | 10 files, 94 KB compressed | 11 files, 102 KB compressed |
| Phone search usable (4× CPU, slow 4G, median of 5, back to back) | 0.89 s | 0.94 s (1.07 s before the fix below) |
| Phone first paint | 0.71 s | 0.73 s |
| Phone first paint / map loaded | 0.72 / 5.13 s | 0.72 / 5.10 s |

The panel is only about 10% shorter: the Journey Preview, guidance and directions are still there once a route exists.

**Startup.** Phase 8 first made search usable about 0.18 s later on the slow phone profile. Throttling CPU and network separately showed it was all network: with CPU throttling alone both versions were ready in about 0.18 s. The local test server, like many hosts, uses HTTP/1.1, which allows 6 connections per host. `prefs.js` became the 7th startup request, so the `app.js` request waited for a free connection (it started 320 ms later). A `<link rel="preload">` for `app.js` straight after the stylesheet starts it first. On the slow profile that gave 0.94 s instead of 1.07 s, first paint about 30 ms later, and map loading unchanged within noise. The remaining 0.05 s is the 8 KB of extra compressed code. GitHub Pages uses HTTP/2, which has no such connection limit, so the difference there is expected to be smaller; see [the hosted preview measurements](phone-preview.md#hosted-previews-on-github-pages).

### Refinement pass (30 December 2026)

Measured back to back against the previous Phase 8 commit (`8d50bc3`) on the same machine and local server, slow phone profile (4× CPU, slow 4G), 9 cold loads and 5 repeat visits each:

| | Before (`8d50bc3`) | After |
|---|---|---|
| First paint (cold) | 0.84 s | 0.82 s |
| Search usable (cold) | 1.01 s | 1.02 s |
| Map loaded (cold) | 5.55 s | 5.40 s |
| Search usable (repeat visit, service worker) | 0.20 s | 0.22 s |
| App files on first load | 11 files, 102 KB compressed | 11 files, 105 KB compressed |
| Tap a route card to the next frame (median of 6) | 52 ms | 50 ms |
| Open the preference editor to the next frame (median of 6) | 130 ms | 120 ms |
| Frames over 50 ms while scrolling the full panel | 0 | 0 |

All differences are within the run-to-run spread (repeat-visit search usable ranged 0.16–0.26 s before and 0.18–0.31 s after). There's no measurable regression, and the 3 KB of extra code is the comparison and reason wording. These are emulated devices on a test machine outside Singapore, not real phones.

Before and after, same script and data (`8d50bc3` on the left):

| | |
|---|---|
| **Route cards:** the reason panel above the cards and the "Compared with…" line under each card are gone. One muted line under the suggested card says which preference decided it and what it costs. "Best match" became "Suggested". The lift that the directions mention now shows on the card. | ![](screenshots/phase8/refinement/planner-route.png) |
| **Preference editor:** grouped into Journey preferences, then collapsed Display and guidance, Additional needs (data not yet available) and Shortcuts. | ![](screenshots/phase8/refinement/preference-editor.png) |
| **Station exits:** one source line for the panel, then the selected exit and Change exit per station. | ![](screenshots/phase8/refinement/station-exits.png) |
| **How the routes differ:** only the facts that differ, then what's the same and what isn't known. | ![](screenshots/phase8/refinement/route-comparison.png) |
| **Ask, replacing a route:** one decision, two buttons. Before, the reply had a disclaimer paragraph and four buttons. | ![](screenshots/phase8/refinement/ask-confirmation.png) |
| **Ask, route reply:** the route cards and one secondary button. | ![](screenshots/phase8/refinement/ask-route-reply.png) |

## Tests

| Suite | Result (30 Dec) |
|---|---|
| Unit (`node --test tests/*.test.js`, including reason wording, the summary's "+N more" and the shared distance rule) | 112/112 |
| `tests/e2e-prefs.js` (scenarios A–J, K route consistency, guidance stages, privacy, six widths, axe) | 91/91 |
| `tests/e2e.js` | 163/163 |
| `tests/e2e-arrival.js` | 63/63 |
| `tests/e2e-chat.js` | 85/85 |
| `tests/ask-compare.js` | OK |
| `tests/sw-upgrade.js` | 5/5 in a row (see [deployment](deployment.md) for why it used to fail intermittently) |

Scenarios: **A** first visit, **B** returning, **C** changing and resetting, **D** a journey-only change from Ask, **E** station exits, **F** alternatives and comparison, **G** Ask and the planner sharing preferences, **H** Audio mode, **I** storage blocked, **J** migration from v3 and v2, **K** the same route and figures in the cards, Before you go, directions, the summary and Ask after switching routes, a new journey from Ask, another exit and a recalculation.

## Limits and assumptions

- No participant has seen this. Whether people prefer functional choices to identity shortcuts, notice the summary, or understand "for this journey only" is unknown: assumptions A31–A33 in the [assumptions register](research/assumptions-register.md).
- Preferences can only choose between at most two calculated routes. "Fewer turns" counts steps in the directions, which is a rough measure of complexity.
- "Reduced visual detail" isn't offered.
- Real-device testing (VoiceOver, TalkBack, switch, voice control, a real on-screen keyboard) hasn't been done.
