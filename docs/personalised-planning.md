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

The editor is one compact view: Quick start, Choosing a route, Display and alerts, and the collapsed group of needs Pathway can't check. Every change applies immediately. **Done** (or Escape) closes it and returns focus to Change. **Reset preferences** asks first, then restores the starting settings (wheelchair-profile routes and mapped lifts) without touching Audio mode or voice settings.

## Storage, privacy and migration

- One store: `pathway-v3` in this browser's `localStorage`, now `prefsV: 4`. The planner and Ask Pathway read and write the same preferences. There is no account, cloud copy, analytics or tracking, and preferences never appear in the page address.
- Saved: functional preferences, voice settings, whether the person has chosen, and whether they dismissed the invitation. **Not saved any more:** the "Your needs" identity labels (wheelchair user, blind and so on). Older data is read once to decide whether to show the invitation, and isn't written back.
- Sent anywhere: nothing about preferences, except that routing is asked to treat lifts normally (`elevator_penalty`) when *Use mapped lifts* is on, as before. Both route profiles are always requested, so the wheelchair profile says nothing about the person. Checked by a browser test that inspects every request.
- Migration (`PathwayPrefs.migrate`, unit-tested): v3 data keeps every setting, including larger text, contrast, Audio mode, map style and voice settings. v2 data is converted as before. Running it twice changes nothing.
- Blocked storage: preferences apply for the visit, and the summary says "This browser isn't letting Pathway save preferences, so they'll apply until you close or reload the page."
- Preview and live site: the Phase 7 phone preview build renames the keys (`pathway-preview-v3`), so it and the live site can't overwrite each other. Phase 8 isn't deployed anywhere. If it's previewed the same way, it must use its own key too. Nothing copies settings between them.

## Recommendation and alternatives

- Ranking is unchanged (`recommendIndex`): preferences choose between the routes Pathway already calculates. Both routes stay listed. When both profiles produce the same path, one route is shown with that explanation.
- `PathwayPrefs.explain` gives a reason only where the data shows the suggested route is better, for example "Wheelchair-profile route is suggested because it's the wheelchair-profile route, and you prefer fewer recorded stairs (0 stair sections recorded, against 2)." It names trade-offs ("It doesn't have fewer road crossings (3 road crossings, against 1)"). It gives no reason when the routes are equal, and says when no route meets a preference ("Every route has stairs recorded in map data. The suggested one has the fewest").
- **Compare routes side by side** shows time, distance, stairs, lifts and crossings for every route, with "Not known for any route: kerbs, ramps, slopes, lift status, shelter".

## Ask Pathway

- A need said in the conversation ("I can't walk far") applies **for this journey only**. The reply says so and offers **Save for future journeys**; Undo stays last. The planner shows "For this journey only: Shorter walking" with **Save for future journeys** and **Use my saved preferences**.
- Saying "always", "from now on" or "save this as my preference" saves straight away, and the reply says "Saved for future journeys on this device."
- Journey-only changes last until saved, dropped, undone or the page is reloaded.

## Accessibility

- The editor uses native checkboxes in fieldsets with legends; each has its effect as a description. Shortcuts are buttons whose description lists what they turn on, and the result is announced ("Turned on: …").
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

## Tests

| Suite | Result |
|---|---|
| Unit (`node --test tests/*.test.js`, including `tests/prefs.test.js`, 14 tests) | 108/108 |
| `tests/e2e-prefs.js` (scenarios A–J, guidance stages, privacy, six widths, axe) | 75/75 |
| `tests/e2e.js` (preference and exit steps updated for the new controls) | 161/161 |
| `tests/e2e-arrival.js` (exit step updated) | 63/63 |
| `tests/e2e-chat.js` | 85/85 |
| `tests/ask-compare.js` | OK |
| `tests/sw-upgrade.js` | 5/5, and 3/5 once: the same intermittent timing failure seen on `main` |

Scenarios: **A** first visit, **B** returning, **C** changing and resetting, **D** a journey-only change from Ask, **E** station exits, **F** alternatives and comparison, **G** Ask and the planner sharing preferences, **H** Audio mode, **I** storage blocked, **J** migration from v3 and v2.

## Limits and assumptions

- No participant has seen this. Whether people prefer functional choices to identity shortcuts, notice the summary, or understand "for this journey only" is unknown: assumptions A31–A33 in the [assumptions register](research/assumptions-register.md).
- Preferences can only choose between at most two calculated routes. "Fewer turns" counts steps in the directions, which is a rough measure of complexity.
- "Reduced visual detail" isn't offered.
- Real-device testing (VoiceOver, TalkBack, switch, voice control, a real on-screen keyboard) hasn't been done.
