# Audio mode and nonvisual journey planning

**Goal:** someone who can't see the screen can plan a walk, compare routes and follow approximate progress, without the map and without colour or gestures.

> **Safety:** Pathway's guidance is an *information aid*, not certified navigation for blind travellers. GPS is accurate to several metres at best, and much worse near tall buildings. Walking-route data can't identify tactile paving, safe crossings, obstacles or accessible entrances. Pathway never says "cross now", "the path is clear" or "it is safe". When a route crosses a road, or uses stairs or a lift, it says what map data shows and that it can't confirm safety. Keep using your cane, guide dog, mobility training and usual aids.

## Turning it on
- The **Audio mode** button is in the header: the first control after the two skip links.
- Audio mode is switched on only with its own button (or `?mode=audio`). Since Phase 8, no preference or shortcut turns it on for you; the earlier "Blind" quick-setup need did.
- A link with `?mode=audio` opens straight into it.
- The setting is remembered on the device.

In audio mode:
- **No map:** the map is hidden and **not downloaded** (this saves data and battery). **Show map** brings it back on request.
- **One column:** everything is a single readable column with large controls, a sticky tab bar, headings and landmarks.
- **Speech on by default:** updates are spoken automatically unless switched off.

## Journey flow
1. **From / To:** ARIA combobox fields (`role=combobox`, `aria-autocomplete=list`, `aria-activedescendant`).
   - Results are announced once ("5 suggestions below the field…"); the old "Searching…" chatter is removed.
   - Arrow keys, Enter and Escape on keyboards; swipe on VoiceOver and TalkBack.
   - **Use my location** (the target button) sets GPS as the start.
   - The chosen start and destination are announced, and listed in the guidance summary (From / To / Route).
2. **Route options:** each option is a toggle button with a short spoken label. For example: *"Option 1: Wheelchair-profile route, about 19 minutes, 1.1 kilometres, no stair sections and no lifts recorded in map data. Best match for your needs. Not verified as accessible."* When routes load, a one-sentence comparison of all options is announced.
3. **Journey guidance** (the same panel is used in visual mode). The controls are always in this order:
   - **Start guidance:** speaks a short summary with its limitations, then the first instruction. Starts GPS and, if allowed, keeps the screen on.
   - **Pause voice** (a toggle button, `aria-pressed`; visible label *Pause* / *Paused*): silences automatic speech; GPS progress continues on screen.
   - **Repeat:** speaks the latest instruction and the remaining distance, even when paused.
   - **Stop:** ends GPS and speech.

   Also in the panel:
   - **Where am I?:** one GPS fix plus a nearby place name from OpenStreetMap, described as approximate.
   - **Reroute from here:** new routes from the current position, announced.
   - **Directions:** an ordered list of every step, with Stairs / Lift / Crossing labelled in text.

## What is spoken, and when
`public/audio.js` → `GuidanceTracker` turns each GPS position into a view and a list of events. Events fire **on change only**:

| Event | Example | Notes |
|---|---|---|
| Guidance start | "Guidance started. Wheelchair-profile route, about 24 minutes, 1.3 kilometres. Map data records no stair sections and 1 lift. Pathway uses approximate GPS and can’t detect crossings, obstacles or entrances. First, walk southeast on the walkway." | The limits come before the first instruction, so the instruction is heard last |
| Next instruction | "In about 30 metres, turn right onto the walkway." | Once per step, at about 40 m. Steps already passed are skipped. A newer instruction replaces one still waiting to be spoken |
| Crossing / stairs / lift | "…Map data shows a road crossing. Pathway can’t tell whether it is safe or when to cross. Use the signals, listen for traffic, or ask for help." Later crossings in the same session: "…Map data shows a road crossing. Pathway can’t tell when it’s safe to cross." | Never a command. Stairs and lifts are described every time ("Map data shows a lift. Pathway doesn’t know whether it is working.") |
| Low GPS accuracy | "GPS is imprecise right now, to about 60 metres, so your position on the route may be wrong." | At most once a minute |
| Possibly off route | "You may be off the route, about 50 metres away. Check your surroundings, or choose Reroute from here." | High priority (interrupts), vibrates |
| Back near route | "Back near the route." | Only after off-route or low accuracy |
| Approaching the route end | "You appear to be about 60 metres from the end of the mapped route for Paragon." (With GPS worse than ±20 m, no distance.) | Once per guidance session, at 80 m or less on two readings |
| Near the route end | "You appear to be near the end of the mapped route. GPS can be wrong, especially near tall buildings. The entrance to Paragon hasn’t been verified. The destination’s map point is about 30 metres from the route end, in a straight line…" | Once per session, also across a reroute to the same place; needs GPS ±20 m or better on two new readings 2–30 s apart. Never says "arrived" or names an entrance. See [journey-preview.md](journey-preview.md#approaching-and-reaching-the-route-end) |
| Milestones | "About 500 metres to go." | 2 km / 1 km / 500 m / 250 m. Skipped, not queued, if something else is being said |
| GPS unavailable | "GPS is unavailable right now. Pathway will keep trying…" | Only refused permission stops guidance. After 30 s without a reading, progress and arrival aren't judged until GPS returns |

Distances are rounded for speech: 10 m steps below 100 m, 50 m below 500 m, then 100 m.

## One voice at a time
`Speaker` sends each message through **one** channel, chosen in *Voice and alert settings*:
- **Pathway's voice** (`speechSynthesis`) works without a screen reader. Messages never overlap: they queue (at most 3 waiting), duplicates within 20 s are dropped, and only high-priority alerts or something the person asked for (Repeat, Read aloud, Preview) interrupt. A newer turn instruction replaces an older one still waiting. When the route changes (another route, an exit or a reroute), instructions for the old route stop and are dropped. Long messages are spoken one sentence at a time.
- **My screen reader** sends messages to ARIA live regions (polite, or assertive for alerts), so VoiceOver or TalkBack reads them in its own voice and never over Pathway's.

If automatic speech is off, messages go to screen readers only, so sighted users aren't interrupted and screen-reader users still hear them. Speaking speed, vibration cues (Android only; iOS browsers don't support vibration) and "keep the screen on" (Screen Wake Lock API) are adjustable.

Browsers pause GPS when the phone is locked or Pathway is in the background. Guidance pauses cleanly and announces "Guidance resumed" when Pathway is back on screen.

## Voices and speech quality

Pathway speaks with the voices the phone or browser already has, through the Web Speech API (`speechSynthesis`). No audio is downloaded, there's no voice service or API key, and nothing about the journey is sent anywhere by Pathway.

**Why it sounded robotic (audit, 31 December 2026).**
- No voice was chosen. Each message only set the language to Singapore English (`en-SG`), and few devices have a voice for it, so the browser fell back to whatever it found. On iPhones and Macs that's often a "compact" voice, the smallest and most synthetic one. On some desktops it can be a joke or very old system voice.
- Long messages were sent in one piece. Some browser voices stop after about 15 seconds, and long run-on messages give the engine no natural pauses.
- Screen shorthand reached the voice: "±12 m" was read as "plus-minus twelve m", along with brackets and "·".
- Messages led with figures and caveats ("…no stair sections and 1 lift recorded in map data. First: Walk…"), and every crossing repeated a 27-word caution.

**What changed.**
- **Voice** (in *Voice and alert settings*) lists the English voices this device offers, by their real names and languages, with Singapore English first. Options:
  - **Automatic**, the default, names the voice it picked. It ranks Singapore English, then the device's own English, then British, then other English. Within those, voices the system marks as enhanced, premium or natural come first, and compact ones last. Known joke and very old system voices are listed last and never picked automatically. No single voice name is needed for this to work.
  - **Device default** lets the browser choose, as before.
  - Any listed voice.
- The list can arrive after the page loads (`voiceschanged`; Safari is checked again at 0.3, 1 and 3 s). Voices that aren't on the device aren't listed.
- The choice is saved on this device only, with the other preferences, as the voice's ID, name and language. If it later isn't available, the select shows Automatic and the note under it says "Your saved voice, Karen, isn't on this device now, so Pathway is using … It will use Karen again if it comes back." If a voice fails while speaking, that message is spoken again with the device's voice, and the note says so.
- **Online voices aren't offered.** Some browsers list voices that are processed on the browser maker's servers (for example Chrome's "Google UK English" voices on computers). Using one would send every instruction to that service, and it stops working offline. Pathway lists only voices the browser reports as on-device (`localService`). Browsers that don't report this (Safari and Firefox report every voice as local) are trusted. **Device default** leaves the choice to the browser, which might use an online voice.
- **Speaking speed** has seven steps, from *Much slower* (0.7×) to *Much faster* (1.4×). Older saved speeds map to the nearest step.
- **Preview voice** plays a sample in the chosen voice and speed, including a caution. **Stop speaking** stops what's being said and drops anything waiting. Changing the voice or speed doesn't speak by itself, so it never talks over a screen reader while someone moves through the options.
- **Repeat**, **Pause** and **Start guidance** are unchanged, in the guidance controls.
- With *My screen reader* chosen, or in a browser without speech, the voice, speed and Preview controls are off, and the note says why: a screen reader uses its own voice and speed.
- **Text for the voice:** screen shorthand is expanded only for speech ("about 12 metres", "1.3 kilometres", "7 minutes"). The text on screen is unchanged.
- Messages are split at sentence ends ("1.3 kilometres" stays whole), and very short sentences are kept together.

![Voice and alert settings before and after, at 390 px](screenshots/voice/voice-settings-390.png)

At 320 px with larger text: [screenshot](screenshots/voice/voice-settings-320-large.png). Both use a test voice list, not a real device's.

**Limits.**
- Voice quality, the list, and whether processing happens on the device all depend on the phone, operating system and browser. Pathway can't make a device's voices better.
- On iPhone and iPad, more natural voices can be downloaded in Settings › Accessibility › Spoken Content › Voices. Android voices come from the speech engine set in the system's text-to-speech settings. Browsers may not show newly installed voices until they're restarted.
- "Enhanced", "premium" and "natural" are words that systems put in voice names or IDs. They're used only to sort, not as a promise of quality.
- How fast a 1.0 speed sounds differs between voices.

## Screen-reader audit fixes in this release
- **Live regions cleaned up:** the GPS status line, journey message and route list were live regions that re-announced on every GPS update or re-render. They're now plain text; announcements go only through the speaker or toasts.
- **No double announcements:** errors used both a toast and an alert. Toasts can now be silent, so each error is read once.
- **Route cards** have concise accessible names that include the visible title (WCAG 2.5.3).
- **Skip link** straight to audio guidance; the guidance panel is focusable.
- **Error recovery:** speech-unavailable falls back to screen-reader announcements; GPS errors explain what to do on iPhone and Android.
- **Unchanged and re-tested:** focus restoration after dialogs and focus moving to page headings on tab change.

## Testing status
| Check | Status |
|---|---|
| Unit tests: phrasing, rounding, tracker events, speaker channel, dedupe and pause; voice ranking, saved voice and fallback, wording for the voice, sentence splitting; queue rules (newer turn replaces a waiting one, milestones skipped, urgent interrupts, no overlap, at most 3 waiting, route change drops old guidance, stop, failed voice falls back once) | **Pass** (`node --test tests/*.test.js`) |
| Browser test with a fake speech engine and realistic voice list (`tests/e2e-voice.js`): voices that load late, only English on-device voices, keyboard selection without speech, saved voice and speed, Preview, Stop speaking, offline, a saved voice that disappears and comes back, screen-reader and no-speech states, rapid messages, a route switch while speaking, axe and no overflow at 320 and 390 px with larger text, no network requests from voice settings | **Pass** (30/30) |
| How real voices sound, on real phones (iPhone Safari, Android Chrome) and with VoiceOver or TalkBack running | **Not tested.** Automated tests replace the speech engine, so they show Pathway's logic, not voice quality. See checks V-1 to V-8 in the [device checklist](research/device-accessibility-checklist.md#voices-audio-mode) |
| Browser test: full audio journey in Chromium with emulated GPS and a recording speech stub — summary, upcoming step, pause, repeat, off-route, "Where am I?", screen-reader channel, stop, no unsafe phrases | **Pass** (`tests/e2e.js`) |
| Automated axe WCAG 2.2 AA in audio mode at 390 px and 1024 px; targets ≥ 24 px | **Pass** |
| **VoiceOver on iPhone, TalkBack on Android, VoiceOver on macOS, NVDA or JAWS** | **Not tested.** No real devices or desktop screen readers were available in the development environment. Automated checks don't prove a screen reader works well. Testing with blind and low-vision users on real phones is the most important next step |
| Real GPS walking test in Singapore | **Not tested** |
