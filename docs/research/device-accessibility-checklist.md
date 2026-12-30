# Real-device accessibility checklist

A repeatable procedure for testing the **main journey flow** with real devices and assistive technologies (AT).
Run it before participant sessions, after any change to search, the route list, the sheet or Audio mode, and at
least once per release.

**Status (17 December 2026): not yet carried out. No real-device or screen-reader testing has been completed.**
What *has* been done is automated, in a desktop Chromium browser: axe WCAG 2.2 AA at five widths, in Audio mode and in
high contrast; keyboard focus order and focus traps; 320 px reflow with larger text; 400 % zoom (320×256); text
spacing; reduced motion; forced colours. Those results are in [phase-5-evidence.md](phase-5-evidence.md). They don't
replace this checklist.

## How to record results

Make a copy of this file per test run, named for example `device-runs/2027-01-10-iphone13-voiceover.md`. For the
Phase 7 arrival checks, use the [device run template](templates/device-run-phase7.md) instead. To test an unmerged
branch on a phone, see the [phone preview guide](../phone-preview.md). Fill in the
header, then mark each check **Pass**, **Fail**, **Partial** or **Not tested**, with a note. Fail and Partial need what
happened, what was expected, and the AT output if relevant. Never mark something Pass that you didn't do.

| | |
|---|---|
| Date, tester | |
| Device, OS version | |
| Browser and version | |
| AT and settings | (e.g. VoiceOver, speech rate 60 %, Larger Text at the 3rd largest step) |
| Pathway build | (the build ID in `sw.js` on the live site, or the commit) |
| Network | (Wi-Fi / 4G / 5G) |

## The main flow (run it on every platform below)

Use the same route each time so results are comparable: **Orchard MRT Station → Paragon** (two different options on
17 Dec 2026). Check it still gives two options first.

| # | Step | What "Pass" means |
|---|---|---|
| F1 | Open https://meeyaow2.github.io/pathway/ | Page title and purpose are announced or visible; the skip links work. |
| F2 | Enter the start: type "Orchard MRT" and choose the station | Suggestions are announced (count or first item); one can be chosen with the platform's normal gestures or keys; the chosen place is confirmed. |
| F3 | Enter the destination: "Paragon" | As F2; after choosing, focus lands somewhere sensible and the user knows routes are loading. |
| F4 | Hear or read the route options | Both cards are reachable; each card's name includes the time, distance, profile and "Not verified as accessible"; the selected state is announced. |
| F5 | Open Accessibility details for each route | The disclosure state is announced; confidence labels are read as text, not only as colour or icon. |
| F6 | Choose a station exit: "Change exit", then an exit | "Selected: Station centre" is read with the station; the expanded state is announced; the "step-free access isn't in open data" caveat is encountered before or with the exits; choosing one replans and focus returns to "Change exit" with the new choice. |
| F7 | Open "Change" in Your journey preferences, tick one box, then Done | Expanded state announced; each checkbox reads its name, state and what it does; Done returns focus to Change and the summary line reflects the change. |
| F8 | Start guidance, then Stop | Start and stop are announced once (not twice); the progress area is understandable; Stop is easy to find. |
| F9 | Audio mode: switch on, plan the same trip, use Repeat and "Where am I?" | The map isn't required at any point; updates come either from Pathway's voice or from the screen reader, never both. |
| F10 | Recovery: open "Something changed?" and try "Avoid" on a point | Options are reachable and their effects are announced. |
| F11 | Error: search for "zzzz" and then for a place outside Singapore | Errors are announced and say what to do next. |
| F12 | Report a barrier (demo) | The dialog traps focus, returns focus on close, and validation errors are announced. |

## Journey preferences (Phase 8)

Phase 8 isn't deployed. Run these only on a preview of its branch (see [Phone preview](../phone-preview.md)), never on the live site.

| # | Step | What "Pass" means |
|---|---|---|
| P8-1 | Fresh session: plan a route without touching preferences | The invitation is optional and routes appear without answering it; "Not now" hides it and focus goes somewhere sensible. |
| P8-2 | Use a Quick start shortcut | What it turned on is announced once, and the boxes it ticked are shown ticked. |
| P8-3 | Reset preferences | The confirmation is announced and focused before anything changes; Cancel leaves everything as it was. |
| P8-4 | Start guidance, then "Something changed?" → "Compare routes" | During guidance, the guidance controls come first; Compare routes brings the routes back and they can be reached and chosen. |

## Voices (Audio Mode)

Not deployed. Run these only on a preview of the voice branch, never on the live site. Note the device, operating system, browser and the voice names you saw: voices differ on every device.

| # | Step | What "Pass" means |
|---|---|---|
| V-1 | Open *Voice and alert settings* with *Pathway's voice* chosen | The Voice list shows real voice names and languages, Automatic names the voice it uses, and Device default is offered. No voice in another language is listed. |
| V-2 | Choose two different voices and two speeds, pressing **Preview voice** each time | Each preview uses the chosen voice and speed, and sounds understandable. Note which voice sounded most natural. |
| V-3 | Reload, then start guidance on a short walk | The chosen voice and speed are kept, instructions are short and easy to follow, and cautions about crossings, stairs and lifts are still said. |
| V-4 | During a long message, press **Stop speaking**; then press **Repeat** | Speech stops straight away and nothing queued plays afterwards; Repeat says the latest instruction. |
| V-5 | With VoiceOver or TalkBack on, choose *My screen reader* and walk a short route | Only the screen reader speaks; Pathway's voice controls are shown as off with the reason; nothing is announced twice. |
| V-6 | With VoiceOver or TalkBack on and *Pathway's voice* chosen, move through the Voice and speed options | Changing an option doesn't start Pathway speaking over the screen reader. |
| V-7 | Turn on aeroplane mode after loading, then press **Preview voice** | An on-device voice still speaks, or Pathway says nothing and stays usable. Record what happened. |
| V-8 | iPhone only: download an enhanced voice (Settings › Accessibility › Spoken Content › Voices), restart Safari, open the Voice list | The new voice is listed (often first under Automatic). Note whether it appeared without a restart. |

## Ask Pathway

Run these on every platform below, after the main flow, with the same AT. Start from a fresh session (private window, or clear Pathway's data).

| # | Step | What "Pass" means |
|---|---|---|
| AP1 | Open the Ask tab | Focus moves to the "Ask Pathway" heading; the welcome message and the message field are reachable in order. |
| AP2 | Type "Orchard MRT to Paragon, I can't walk far" and send (try dictation too) | The reply is announced **once**; focus stays in the field; the field isn't hidden by the on-screen keyboard, and the latest reply can be reached without closing the keyboard. |
| AP3 | Hear or read the route cards in the reply | Each card is a button whose name includes the route, time, distance and recorded stairs; the selected card's state is announced. |
| AP4 | Choose the other route card | The selection is announced; focus moves to the new reply; the planner shows the same route when you switch to Plan. Older cards are no longer buttons. |
| AP5 | Ask "Is it step-free?" | The reply says Pathway can't confirm it, gives recorded stair counts, and is announced once. |
| AP6 | Send "Raffles" | A clarifying question with answer buttons; the buttons are reachable straight after the question. |
| AP7 | Send "avoid stairs", then "Actually I don't mind stairs", then "undo" | Each change is announced in words; after undo, Avoid stairs is on again; Undo is the last button. |
| AP8 | Send "Book me a taxi" twice | Two different replies, each announced once; the route is still in the planner. |
| AP9 | Turn on Audio mode, then use Ask | The conversation is in the single column; nothing is spoken twice by Pathway's voice and the screen reader. |
| AP10 | Large text, zoom at 200 %, and high contrast | No sideways scrolling; replies, cards and the message field stay readable and reachable. |
| AP11 | Voice control (iOS Voice Control, Android Voice Access) | Route cards and reply buttons can be activated by their visible names. |
| AP12 | Switch access (if available) | The field, Send, cards and reply buttons can be reached in a reasonable number of steps. |
| AP14 | (Phase 8) Say "I can't walk far", then open the planner | The reply says it's for this journey only; the planner reads "For this journey only: Shorter walking"; "Save for future journeys" and "Use my saved preferences" are reachable. |
| AP13 | With a route already planned, send another journey; then scroll up to an older message and send one more | Each message is read as "You…" or "Pathway…" (the label is for screen readers only); the question "Replace it with a route from …?" is read before its buttons; with the keyboard open, the buttons are above the message field. While you're scrolled up, the new reply doesn't pull the conversation down and "Jump to the latest reply" appears. |

## Arrival (Phase 7)

Run these with the same AT, after the main flow, on a route that ends at a building (for example Orchard MRT to Paragon). **AR5–AR7 need a real walk to the end of the route: do them accompanied, never alone, and never as a test of whether the route is safe.**

| # | Step | What "Pass" means |
|---|---|---|
| AR1 | Plan the route and find "Before you go" | The heading is reachable by heading navigation; the trip, route, recorded facts, arrival and unknowns are read in order; each confidence label is read with its row. |
| AR2 | Choose "Read aloud" | The preview is spoken once, by one voice (Pathway's or the screen reader's, not both), and says the entrance isn't verified. Nothing long is spoken before you ask. |
| AR3 | Open "Arrival details, directions and sources" | The expanded state is announced; Destination, map point, Route ends, Entrance and Sources are read as label and value. |
| AR4 | In Ask, send "Where does this route end?" and "Have I reached my destination?" | The first gives the same gap as the preview; the second says guidance isn't running and doesn't claim arrival. |
| AR5 | Start guidance and walk towards the end of the route | "You appear to be about … from the end of the mapped route…" plays once, at roughly 80 m. Note where it played and the distance it gave. |
| AR6 | Reach the end of the route | "You appear to be near the end of the mapped route…" plays once, and only with GPS ±20 m or better. Note how far you really were from the route end and from the entrance, and whether "appear" was understood as uncertain. |
| AR6a | Stand still near the end for a minute, then walk 60 m away and back | No second announcement. Note any flicker between APPROACHING ROUTE END and NEAR ROUTE END. |
| AR6b | Lose signal near the end (an underpass, a covered walkway) for over 30 s | The panel shows WAITING FOR GPS and that the position may be out of date; nothing says you're near the end until GPS returns. |
| AR7 | Choose "Arrival details" in the guidance panel | Focus moves to the Arrival details heading. |

## iPhone

| # | Check | Notes |
|---|---|---|
| I1 | **Safari + VoiceOver:** run F1–F12 with swipe navigation only. | Note the rotor headings and landmarks; whether the search combobox suggestions can be reached by swiping; whether the bottom sheet's content is reachable without dragging. |
| I2 | **VoiceOver + Audio mode:** run F9 with VoiceOver on. | Set Pathway's spoken updates to go through the screen reader, and check nothing is spoken twice. |
| I3 | **Dynamic Type:** set Larger Text to a large step and run F1–F5. | Pathway doesn't currently opt into iOS Dynamic Type (it doesn't use the system font keywords), so the system text size alone isn't expected to enlarge it. Record whether that is a problem for the tester. Then retry with Safari's page zoom (the "Aa" menu, 150–200 %) and with Pathway's own "Larger text". |
| I4 | **On-screen keyboard:** run F2–F3 in the default portrait view. | Check the keyboard doesn't cover the suggestions or the focused field. After a destination-first start, check "Use my current location" is still reachable. |
| I5 | **Rotation:** rotate to landscape after routes load, and back. | Nothing is lost; the sheet is still usable. Note: in landscape the panel opens half-way and covers the To field until it's dragged down; check this is understandable. |
| I6 | **Touch targets:** use the map buttons, sheet handle, route cards and attribution "i" with one finger. | No mis-taps; every target at least 24×24 CSS px (most are 44). |
| I7 | **Focus behaviour:** with a Bluetooth keyboard if available, Tab through the flow. | Focus is always visible and never hidden behind the sheet or tab bar. |
| I8 | **Zoom (Settings > Accessibility > Zoom)** at 200 %. | The page can be panned and read; the sheet and search card aren't trapped off-screen. |
| I9 | **Reduce Motion** on. | No animated map movements or sheet transitions. |
| I10 | **Vibration:** not supported by Safari on iPhone. | Check Pathway doesn't promise vibration on iPhone. |

## Android

| # | Check | Notes |
|---|---|---|
| D1 | **Chrome + TalkBack:** run F1–F12 with swipe navigation only. | Note how suggestion lists and the "Selected" state are announced, and whether the sheet handle is announced as a button with its expanded state. |
| D2 | **TalkBack + Audio mode:** run F9. | As I2. |
| D3 | **Font size and Display size** at the largest settings (and Chrome's text scaling). | Text enlarges; nothing overlaps or is cut off; the sheet's peek height still shows its first control. |
| D4 | **Vibration:** turn on vibration in Pathway's preferences and start guidance. | Vibration happens with guidance events; check it can be turned off, and that nothing is conveyed only by vibration. |
| D5 | **Keyboard behaviour:** Gboard and one other keyboard. | The Enter key chooses the highlighted suggestion; the keyboard doesn't hide the field or the next step. |
| D6 | **Focus management:** after choosing a place, starting guidance and closing a dialog. | TalkBack focus moves somewhere sensible and isn't lost to the top of the page. |
| D7 | **Rotation** as I5, and **touch targets** as I6. | |
| D8 | **Remove animations** (Settings > Accessibility) on. | As I9. |

## Desktop

| # | Check | Notes |
|---|---|---|
| K1 | **Keyboard only** (Chrome or Firefox, then Safari with "Press Tab to highlight each item" turned on): F1–F12. | No traps; logical order (search before map); visible focus throughout; Escape closes suggestions and dialogs. |
| K2 | **NVDA + Firefox or Chrome** (Windows). | F1–F12; listen for duplicated announcements from live regions. |
| K3 | **JAWS + Chrome** (if available). | As K2. |
| K4 | **VoiceOver + Safari** (macOS). | As K2. |
| K5 | **Browser zoom** at 200 % and 400 % (1280-wide window). | At 200 % the phone layout appears: same checks as I5. At 400 %, and at 200 % on shorter screens such as 1366×768, the layout stacks into one scrolling column; no sideways scrolling, and From and To are never covered. |
| K6 | **High contrast:** Windows contrast themes (forced colours), and Pathway's own High contrast. | Selected route, focus ring, pins and confidence labels are still distinguishable. |
| K7 | **Reduced motion** (OS setting). | As I9. |
| K8 | **Text spacing** (a bookmarklet that applies WCAG 1.4.12 spacing). | No clipped or overlapping text. |

## After each run

- File each Fail or Partial as an issue with the device, AT, steps and output.
- Fix a Fail in F1–F5 or F9 before running participant sessions with that AT.
- Fix a Fail in AP1–AP5 before running Scenario F with that AT.
- Re-run the failed checks after the fix, and record the new result in a new run file. Don't edit the old one.
