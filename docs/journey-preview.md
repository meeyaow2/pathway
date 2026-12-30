# Journey Preview and arrival details (Phase 7)

**Status, 28 December 2026: built and tested automatically. Not yet tested on real devices, on a real street or with disabled people.** The wording and thresholds below are design judgement; they are assumptions A26–A30 in the [assumptions register](research/assumptions-register.md).

The aim: **a route that ends near a building must never be presented as proof that someone has reached a usable entrance.**

## What was wrong

Found by auditing the journey on `main` (commit `5601cf1`):

| # | Problem | Where |
|---|---|---|
| 1 | Routes end where the routing service snapped the destination onto the nearest mapped walkway, often short of the place. Pathway never measured or showed that gap. The summary said only "Ends at the address point". | `providers.js`, `access.js` |
| 2 | Where a search result came from (Photon, Nominatim, the LTA exit list) and whether it was only an approximate street or area was dropped when the place was chosen. | `app.js` `selectPlace` |
| 3 | Guidance said "You may be near the destination" at 25 m from the route end, on one GPS fix with accuracy as poor as ±50 m. Moving back and forth across the threshold could repeat it. | `audio.js` |
| 4 | Valhalla's last instruction, "You have arrived at your destination" or "Your destination is on the left", was shown in the directions and could be announced as a turn: a false arrival claim. | `providers.js` |
| 5 | There was no pre-departure summary. The From / To / Route / Access lines appeared only once guidance started. | `index.html` |
| 6 | Ask Pathway couldn't answer "What should I know before leaving?", "How far is it?", "Where does this route end?", "Which exit am I using?" or "Have I arrived?". Its entrance answer didn't use where the route ends. | `ask.js` |
| 7 | "Remaining" during guidance didn't say remaining to what. | `app.js` |

## What changed

### Four points, kept distinct

| Point | What it is | Shown as |
|---|---|---|
| **Destination** | The name and address the person chose | "Paragon, Orchard Road…" |
| **Map point** | The search result's coordinate: an address, building or postal-code point, or for an exit, the official LTA exit location. Never an entrance. | *Map point* (*Map data*), *Official exit location* (*Official*), or *Station centre* (*Unknown*) |
| **Route end** | The last coordinate of the computed route | "The mapped walking route ends about 30 m from the map point for Paragon, measured in a straight line." |
| **Verified entrance** | None. Pathway has no entrance data ([research](accessibility-data-sources.md#building-entrances-phase-7)) | *Unknown*: "Pathway has no entrance data for this place…" |

`public/arrival.js` measures the straight-line distance between the route end and the map point (haversine, rounded to 5 m). Gaps under 15 m are within coordinate and GPS error, so they're described as "within about 15 m" ("Route ends close to Paragon's map point") rather than as a gap, and still say that the point isn't an entrance and the entrance isn't verified. The gap is always called a straight line, and the connection is always called unverified: nothing is routed along it, and Pathway gives no instructions for it.

### Journey Preview: "Before you go"

A section in the planner, directly after the route options and the "Not verified" note, and before station exits and Start guidance in reading order. It came after the exits at first; on a 320 px phone that put it about 1,180 px down the panel, past a 436 px exit list. Moving it above the exits brought it about 450 px up (390 px phone: about 380 px), so with the panel fully open the heading and trip are on the first screen and the arrival row is a short scroll away. It still updates when an exit is chosen. Start guidance stays visually at the top of the panel. It uses the existing rows, confidence badges and disclosure pattern: no new card, colour or banner.

1. **Level 1:** the trip ("Orchard MRT Station to Paragon") and the selected route's label, time and distance. A *Read aloud* button sits in the heading row.
2. **Level 2:** three or four rows, each with a confidence label. *Recorded in map data* lists stairs, lifts, crossings and flagged sections. *Arrival* gives the route-end gap and "Entrance not verified". *Reports* lists any local demo reports. *Not known* lists the unknowns.
3. **Level 3 (collapsed):** *Arrival details, directions and sources*. It holds a description list (Destination, the map point, Route ends, Entrance, Sources), the start gap if it's 15 m or more, the station exit note with *Choose a station exit*, *Show all N steps*, *Read full details aloud*, and *Sources and limits*.

Everything comes from the same selected route, Journey Accessibility Summary and arrival details that the route cards use. While segment details load, level 2 says "In the directions: … Checking map data…". A straight-line illustration (when routing fails) gets no preview.

| Before | After |
|---|---|
| ![Phone, before: station exits and then Start guidance; no pre-departure summary](screenshots/phase7/before-phone-route.png) | ![Phone, after: "Before you go" with the trip, route, recorded facts, the arrival gap and unknowns, then station exits](screenshots/phase7/after-phone-route.png) |
| ![Phone, before: the accessibility details say "Ends at the address point"](screenshots/phase7/before-phone-access-details.png) | ![Phone, after: Arrival details with destination, map point, route end, entrance and sources](screenshots/phase7/after-phone-arrival-details.png) |
| ![Desktop, before](screenshots/phase7/before-desktop-route.jpg) | ![Desktop, after: preview and arrival details in the side panel; the route ends short of the B pin](screenshots/phase7/after-desktop-route.jpg) |

### The last direction

Valhalla's destination maneuvers (types 4, 5 and 6) become a step of kind `arrive`: "End of the mapped route. The map puts the destination point on your right. The entrance isn't verified." The side comes from the router's calculation against the map point. The step is never announced as a turn.

### Approaching and reaching the route end

`GuidanceTracker` in `public/audio.js` judges arrival against the end of the mapped route, never the building, and only ever says the person *appears* to be near it. GPS is never treated as proof: the reported accuracy is an estimate, and readings near tall buildings can be further out than it says.

| State | Badge | When | Announced |
|---|---|---|---|
| Approaching | APPROACHING ROUTE END | 80 m or less along the route, on two readings (GPS ±50 m or better) | Once per guidance session. GPS ±20 m or better: "You appear to be about 60 metres from the end of the mapped route for Paragon." Worse: "You appear to be getting close to the end of the mapped route for Paragon. GPS is imprecise here, about 40 metres." (no distance, so no false precision) |
| Close, but GPS too imprecise | APPROACHING ROUTE END | 25 m or less, but GPS worse than ±20 m | Not announced. Screen: "…GPS (±40 m) is too imprecise to tell whether you've reached it." |
| Near the route end | NEAR ROUTE END | 25 m or less along the route, with GPS ±20 m or better, on **two new readings** 2–30 s apart. It stays until the person is 45 m away. | Once per session: "You appear to be near the end of the mapped route. GPS can be wrong, especially near tall buildings. The entrance to Paragon hasn't been verified. The destination's map point is about 30 metres from the route end, in a straight line. That connection isn't mapped, so Pathway can't guide you along it. Ask for help if you need it." |
| No recent GPS | WAITING FOR GPS | No new reading for 30 s while guiding | Not announced (the existing "GPS is unavailable" message covers errors). Screen: "No GPS update for about 45 seconds, so your last position may be out of date. Pathway isn't judging your progress until GPS returns." |

What counts as a reading, and why:

- **Readings are told apart by their timestamp.** The same reading evaluated again (a re-render, a route switch, the map loading) adds nothing. Two readings within 2 s of each other don't count as two: on many phones they come from the same position estimate.
- **A gap of more than 30 s starts the count again.** Readings either side of a signal loss aren't consecutive, and after 30 s without a reading the last position isn't used at all: the notice hides, *Have I arrived?* in Ask says the position may be out of date, and arrival needs two fresh readings once GPS returns.
- **There's no single-reading shortcut.** Phase 7 first accepted one reading within 10 m of the end; one drifting reading could trigger it, so it was removed.
- **Progress can only advance about as fast as someone walks** (3 m/s, plus the reading's accuracy and 40 m). On a route that doubles back, a reading beside a later part of the route isn't taken as being near the end.
- **Announced once, also across a switch.** Each arrival message plays at most once per guidance session. A reroute or route switch that ends within 15 m of the old route end keeps that record; a route to somewhere else starts afresh.
- **±20 m is still loose.** With GPS ±20 m and the 25 m radius, the person may truly be about 45 m from the route end, and further from any entrance. That's why the wording says "appear" and says that GPS can be wrong.

Off-route and low-accuracy checks come first, as before. The crossing, stairs and lift caveats are unchanged. Near the end, a short notice in the guidance panel names the destination, repeats the on-screen message and has an *Arrival details* button that opens the details and moves focus to their heading. The notice is text only: the change itself is announced once, through the single speech channel. "Remaining" became "To route end".

![Phone, Audio mode, simulated GPS at the end of the route: NEAR ROUTE END, the notice and the Arrival details button](screenshots/phase7/after-phone-route-end.png)

Before: "NEAR DESTINATION. You may be near the destination. Confirm the entrance yourself." ([screenshot](screenshots/phase7/before-phone-route-end.png))

### Audio Mode

- *Read aloud* speaks a short preview (trip, route, recorded facts, arrival limit, unknowns), with units in words. *Read full details aloud* speaks the full accessibility summary. Neither plays on its own.
- *Guidance started* adds one sentence about the route-end gap when it's 15 m or more.
- *Where am I?* adds the distance along the route to the route end while guiding, or says you seem to be off the route.
- *Repeat* at the route end repeats the end-of-route message rather than a distance.
- Everything spoken is also on screen, and Pathway's voice and the screen reader are never both used ([audio-navigation.md](audio-navigation.md#one-voice-at-a-time)).

### Ask Pathway

New intents, answered from the planner's preview, arrival details and guidance state (`askActions.snapshot()`). Ask doesn't calculate anything itself.

| Message | Reply |
|---|---|
| What should I know before leaving? / Journey preview | The preview's rows, with *Show the preview* and *Arrival details* |
| How far is the journey? / How long will it take? | Both routes' distance and time; with GPS guidance, the distance left to the route end; notes that the last gap isn't mapped or included |
| Where does this route end? | The gap sentence, what the map point is, the entrance line, the source |
| Which exit am I using? | The chosen exit, or "no exit is chosen, so the route starts near the station centre", plus the open-data limit |
| Is the entrance accessible? | No entrance data, and where the route ends |
| What accessibility information is missing? | The unknowns, now including the arrival point |
| Have I reached my destination? | Without guidance or a GPS fix, or with no update for 30 s: says it can't tell. Near the end: "Your last GPS position (±9 m) suggests you're near the end of the mapped route to Paragon. That isn't proof: GPS can be wrong by more than it reports, especially near tall buildings…"; otherwise how far is left, or that GPS is too imprecise. Never confirms arrival or an entrance. |

## Measured gaps

Measured by `tests/e2e-arrival.js` on 28 December 2026 with live Valhalla routing and recorded search coordinates (straight line, rounded to 5 m). These are routing measurements, not site observations.

| Journey | Route | Route end to map point |
|---|---|---|
| Orchard MRT Station → Paragon | Wheelchair profile | about 30 m |
| Orchard MRT Station → Paragon | Standard | about 30 m |
| Novena MRT Station → Tan Tock Seng Hospital | Walking (one path) | about 15 m |
| Paragon → Somerset MRT Station, Exit B | Walking (one path) | about 60 m |

The Phase 5 [desk review](research/singapore-journey-review.md) found 2–68 m on other trips.

## Accessibility

- The section has its own heading (h3) inside the planner region; the arrival details use an h4 and a description list.
- The collapsed details use a native `<details>`, so their expanded state is exposed. Reading order: route options, preview, exits, Start guidance.
- Buttons are 40 px high (at least 24 px), the same as other compact buttons in the panel. Nothing is swipe-only.
- Confidence badges always have text (*Map data*, *Official*, *Unknown*), not colour alone.
- Large text, high contrast, 320 px and reduced motion were checked automatically, along with keyboard order and focus.
- **Not checked:** VoiceOver, TalkBack, magnifiers, switch or voice control, real GPS. See the [Arrival section of the device checklist](research/device-accessibility-checklist.md#arrival-phase-7).

## Tests

- `tests/arrival.test.js`: gap measurement and rounding, wording for map points, exits, station centres and approximate results, missing entrance data, preview consistency with the summary, spoken preview, and Ask intents and replies.
- `tests/audio.test.js`: approaching once and without false precision, two new readings 2–30 s apart, the ±20 m gate (±25 and ±30 m rejected), the same reading evaluated again, signal loss, drift across the 25, 45 and 80 m thresholds, a route that doubles back, a route switch, a zero-length route, no turn for the `arrive` step, exit wording, and no wording that claims arrival or an entrance.
- `tests/e2e-arrival.js` (browser): scenarios A–G (Orchard → Paragon gap; Novena → Tan Tock Seng Hospital; an official exit; Audio Mode without the map; Ask; simulated GPS at ±40, ±25 and ±6 m, one reading versus two, drift and repeated crossings, 45 s without GPS and its return, a reroute beside the end; missing entrance data), layouts at 320, 375, 390, 768, 1024 and 1440 px, large text with high contrast, reduced motion, keyboard and axe with the details open.

## Limits and future work

- **No entrance data.** Choosing an entrance needs entrance locations, a route to each, and per-entrance accessibility with its source and date. See [what each source offers](accessibility-data-sources.md#building-entrances-phase-7).
- The map point is whatever the search service returns. For large sites (hospitals, malls, campuses) it may be nowhere near a usable entrance, and the gap can be small while the entrance is far away.
- The gap is a straight line. It can cross roads, walls or level changes.
- Thresholds were chosen, not measured (A29). GPS in Singapore's dense centre can be much worse than the reported accuracy, and simulated positions in tests don't behave like real ones (multipath, a phone in a pocket, readings that freeze).
- A zero or small gap only means the route ends close to the map point. It never means the entrance is there, accessible or verified, and the wording says so.
- The map doesn't draw the gap, so that it can't be mistaken for a path.
