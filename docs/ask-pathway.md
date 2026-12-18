# Ask Pathway (experimental)

Ask Pathway is a text conversation for planning and understanding a walking route. It's added in Phase 6 as an **optional** way in: the search fields, map, route cards, Journey Accessibility Summary and Audio Mode work exactly as before.

**It isn't an AI model.** It matches a short message against a fixed set of patterns (`public/ask.js`). Then it calls the same functions the planner uses (`askActions` in `public/app.js`) and words a reply from the route data those functions return. If a message doesn't match, it says so and suggests what it can do. It never invents route facts, and it never calls a route verified, step-free or safe.

No one with a disability has used it yet. Everything below about accessibility is design intent plus automated checks, not evidence that it works for people (see [Testing](#testing)).

![Ask Pathway on a phone: the conversation in the half-height panel, with the journey in the search card above](screenshots/phase6/ask-phone.png)

## What it understands

| Intent | Example messages | What happens |
|---|---|---|
| **Plan a journey** | "Orchard MRT to Paragon"; "I'm at Orchard MRT and use a wheelchair. How do I get to Paragon?"; "Take me to Bugis Junction" | Looks the places up with the same search as the planner (official MRT stations first, then Photon or Nominatim). If a name matches more than one place, it lists up to four to choose from. If the start is missing, it asks, and offers "Use my current location". Once both are set, it fills in the planner's From and To. **Routes are only calculated when you choose "Find and compare routes".** |
| **State a need** | "I use a wheelchair"; "avoid stairs"; "I prefer less walking"; "fewer road crossings"; "prefer lifts"; "keep me under cover" | Turns on the matching planner preferences and says which ones, with Undo. "I don't use a wheelchair" isn't treated as a wheelchair need. |
| **Show the routes** | "Show me the routes" | Lists the route cards' own options, times, distances, stair sections, lifts and crossings, with each card's confidence note. Buttons: show on the map, select the other route, compare, what isn't verified. |
| **Compare** | "Why are these routes different?"; "Which is better?" | Lists the recorded differences (time, distance, stair sections, lifts, crossings, underground sections) between the selected route and the other. When both profiles take the same path, it says there's only one option. |
| **What isn't verified** | "Which parts aren't verified?" | Lists the unknowns the route card already lists: live lift status, kerbs, slopes, shelter and so on. |
| **Avoid a barrier** | "I can't use this staircase"; "Avoid the lift"; "Is there another route?" | Lists the stairs, lifts or crossings recorded on the selected route and asks which one. Nothing changes until you choose. Then it recalculates and reports honestly, for example "still has 2 sets of stairs; the router may have used a different one". "Stop avoiding it" undoes it. |
| **Directions** | "Explain the directions more simply"; "Read the directions" | Gives the selected route's steps, simplified if asked. Reading aloud uses Pathway's voice only if you've switched spoken updates on. |
| **Explain a term** | "What does no stairs recorded mean?"; "What is a stair section?" | Explains the label in the same words as the About page. |
| **Questions it can't answer** | "Is the lift working?"; "Is it safe to cross?"; "Is it sheltered?"; "Are there toilets?" | Says Pathway has no live or on-site information for that topic, says what the route data does record, and doesn't guess. |
| **Other actions** | "Where am I?"; "Swap start and end"; "Which exit?"; "Start guidance"; "Back to the map"; "Start again" | Uses the planner's own actions. "Where am I?" asks for your location only after you choose the button. "Start guidance" opens the controls but never starts guidance by itself. |
| **Help, greetings, thanks** | "What can you do?"; "Hi"; "Thanks" | Short fixed replies. "What can you do?" lists the examples above. |
| **Anything else** | "Book me a taxi"; "What's the weather?" | "Sorry, I didn't understand that. I only recognise a few kinds of request, and I can't answer general questions." Offers help or the planner. |

### Confirmation rules

- **Replacing a route.** If a route is already shown and you ask for a different journey, it asks first ("Replace it" / "Keep current route").
- **Avoiding a barrier.** It asks which stairs, lift or crossing before recalculating.
- **Location and guidance.** It never requests your location, starts guidance or reads aloud without a button press.
- **Old buttons.** Only the newest reply keeps its buttons, so an old button can't act on a route that has since changed.

### Limitations

- **Narrow language.** Only short, direct requests work. Long or indirect wording, typos in place names, other languages, and several requests in one message often aren't understood.
- **Place names.** Resolving a place depends on the same public search the planner uses. If that's busy, the backup search is slower and may not find small places.
- **No memory.** Each request stands on its own, apart from the waiting slot ("Where are you starting from?"). It doesn't remember earlier conversations, and nothing is saved.
- **No new data.** It knows only what the route cards know: OpenStreetMap through Valhalla, plus LTA exit locations. It has no live lift status, crowding, weather, opening hours, kerb, ramp or slope data.
- **English only.** Wording and patterns are English (Singapore spelling).
- **Not a safety tool.** Like the rest of Pathway, it can't tell whether a crossing, route or place is safe.

## Layout

- **Phones.** "Ask" is a tab in the bottom bar. The conversation opens in the bottom sheet at half height, so the search card and some of the map stay visible. Focusing the message field expands the sheet so the keyboard doesn't cover the conversation. "Show on the map" returns to the map with the route. Switching tabs never clears the route or the conversation.
- **Desktop.** The conversation sits in the side panel beside the map. Routes the conversation finds appear on the map straight away.
- **Audio Mode.** The conversation joins the single readable column. The message field isn't pinned, so it doesn't hide content as the page scrolls.

![Ask Pathway on a desktop: the conversation in the side panel, the route on the map](screenshots/phase6/ask-desktop.png)

## Accessibility design

| Need | What's done |
|---|---|
| **Screen readers** | The log is an ordered list. Every message starts with a visible "You" or "Pathway" label. A typed message keeps focus in the field and the reply is announced once through the app's existing polite live region; the log itself isn't a live region, so nothing is read twice. After a button, focus moves to the new reply. While it works, a status line says what it's doing (for example "Finding routes. This can take a few seconds…"), and the log is marked `aria-busy`. |
| **Deaf and hard of hearing** | Everything is text. Nothing depends on sound, and the voice is never needed. |
| **Cognitive** | Short replies in plain language, one decision at a time, the same structure each time (answer, list, note, buttons). Unsupported requests get the same predictable reply. Every change can be undone. |
| **Motor and dexterity** | Most actions are buttons, so little typing is needed. Suggestions show common requests. Reply buttons are at least 44 px high on touch screens. Suggestion chips are 36 px high with a 48 px touch area. No action needs dragging or precise gestures. |
| **Low vision** | Works with the app's large text and high-contrast settings. At 320 px with both on, the axe target-size check passes and nothing scrolls sideways. |
| **Keyboard** | Tab order follows the reading order. Enter sends. Focus is always visible. No keyboard traps. |
| **Reduced motion** | Replies scroll into view instantly instead of smoothly. |
| **Voice input** | Not built in (see the [feasibility notes](research/phase-6-feasibility.md#voice)). The operating system's keyboard dictation works in the message field. |

![Ask Pathway at 320 px wide with large text and high contrast](screenshots/phase6/ask-320-large-contrast.png)

## Privacy

There's no Pathway server and no AI service. Messages stay in the page and are cleared when it's reloaded or closed. Place names in a message are sent to the same search services as the search fields (Photon, or Nominatim as a backup). Coordinates are sent to Valhalla for routing, exactly as in the planner.

## Testing

### Automated (this repository)

- **Unit tests:** `tests/ask.test.js` has 16 tests of the engine. They cover parsing (including negation, places with trailing clauses, and live-information questions), place choice, and that every reply is built only from the route snapshot passed in. The full unit suite passes 56/56.
- **Browser tests** (`tests/e2e.js`, "Phase 6: Ask Pathway"), run against a live routing server on an emulated iPhone 13 and a desktop keyboard session:
  - **A – natural-language planning.** The journey and need are understood, the planner shows the same places, routes are found only after the button, and the reply matches the route cards' labels and times.
  - **B – mobility preference.** No reply calls a route step-free, safe or verified accessible, outside sentences that negate it.
  - **C – route explanation.** Differences come from route data, with no invented ramps, kerbs or shelter.
  - **D – unknown information.** "Is the lift working?" says there's no live lift information.
  - **E – recovery.** "I can't use these stairs" lists the stairs, changes nothing until one is chosen, and reports the result honestly.
  - **F – screen reader.** A typed reply is announced exactly once, focus stays in the field, every message has a visible label, and only the newest reply keeps buttons.
  - **G – unsupported requests.** "Book me a taxi" gets the "I didn't understand" reply.
  - **Layout and states:** 390, 768 and 1280 px; 320 px with large text, high contrast and reduced motion; and Audio Mode. Each checks no sideways scrolling, targets of at least 24 px, and axe-core WCAG 2.2 AA rules.
  - **Keeping things:** switching between Ask and Plan keeps the route, and no script errors occur.
- **Result:** 145/145 browser checks and 5/5 service-worker upgrade checks pass.

### Not done

- No testing with screen-reader users, switch or voice-control users, Deaf users, or people with cognitive disabilities.
- No testing with VoiceOver on iOS or TalkBack on Android on real devices. The browser tests watch the live regions; they don't run a screen reader.
- No checks of how real people phrase requests. The patterns come from the brief's scenarios and desk research.

Passing automated checks isn't evidence that the conversation is accessible or useful. The [Phase 5 research plan](research/research-plan.md) applies: Ask Pathway should be added to its tasks before any claim is made.

## Performance

Ask's code (`ask.js` and `ask-ui.js`, about 16 KB compressed) loads only when the Ask tab is first opened. The initial page still makes 9 app requests. They grew from 78 KB to 81 KB because of the extra markup and styles.

The simulated slow-phone benchmark (`tests/perf.js 3`, before → after) is within run-to-run noise:

| | Desktop | Mobile |
|---|---|---|
| First contentful paint | 108 → 128 ms | 684 → 772 ms |
| UI interactive | 134 → 113 ms | 842 → 877 ms |
| Map complete | 3285 → 3361 ms | 5170 → 5183 ms |

## How it's built

- `public/ask.js` is the pure engine, with no DOM. `parse(text, {awaiting, hasRoute})` returns an intent. Reply builders (`routesReply`, `compareReply`, `unverifiedReply`, `liveReply`, `avoidReply`, `directionsReply`, `termReply` and others) take a snapshot of the planner's state and return `{paras, list, note, actions}`.
- `public/ask-ui.js` renders the conversation, handles buttons and focus, and runs the multi-step flows: resolving places, confirming a replacement, avoiding a barrier.
- `askActions` in `public/app.js` is the only way the conversation touches the planner. It covers snapshot, search, set place, plan, select, avoid, apply preferences, directions, exits, guidance controls, location, and announcements. A future language model would use the same functions as tools (see [the feasibility notes](research/phase-6-feasibility.md#future-ai-architecture)).
