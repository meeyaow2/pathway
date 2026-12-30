# Ask Pathway (experimental)

Ask Pathway is a text conversation for planning and understanding a walking route. It was added in Phase 6 as an **optional** way in. The search fields, map, route cards, Journey Accessibility Summary and Audio Mode work exactly as before.

**It isn't an AI model.** It reads a short message with fixed rules (`public/ask.js`): word lists, a small spelling corrector for need words, and patterns that work out what each part of the message says about stairs, lifts, walking distance and so on. Then it calls the same functions the planner uses (`askActions` in `public/app.js`) and words a reply from the route data those functions return. When a message doesn't match, it says so and suggests what it can do. It never invents route facts, and it never calls a route verified, step-free or safe.

No one with a disability has used it yet. Everything below about accessibility is design intent plus automated checks, not evidence that it works for people (see [Testing](#testing) and [What still needs people](#what-still-needs-people)).

![Ask Pathway on a phone: the conversation in the half-height panel, with the journey in the search card above](screenshots/phase6/ask-phone.png)

## What it understands

A message can carry a journey and one or more needs at once ("I'm at Orchard MRT and I can't walk far, and I want to avoid stairs. How do I get to Paragon?"). Each part is read separately, so "I don't use a wheelchair, but avoid stairs" turns *off* the wheelchair settings and turns *on* Avoid stairs.

| Intent | Example messages | What happens |
|---|---|---|
| **Plan a journey** | "Orchard MRT to Paragon"; "I need to get to Paragon but I can't walk too far"; "get to Paragon from Orchard MRT"; "to Paragon" | Looks the places up with the planner's search (official MRT stations first, then Photon, or Nominatim as a backup). If a name matches places some way apart ("Raffles"), it lists them to choose from and keeps the rest of the message. If the start is missing, it asks, and offers "Use my current location". When both are known and no route is on screen, it **finds routes straight away**. If a route is already shown, it asks before replacing it. |
| **State a need** | "I use a wheelchair"; "easier route for my mum who uses a walker"; "I don't want to walk too much"; "I push a pram"; "avoid stiars please" | Turns on the matching planner settings, names them, and says what they really do (see [What each setting changes](#what-each-setting-changes)). Undo is offered and can also be typed. |
| **Change your mind** | "Actually stairs are fine"; "I don't need to avoid stairs"; "I can use stairs"; "undo"; "change it back" | Turns the setting off, or restores the settings from before the last change. |
| **Ask about the route** | "Is it step-free?"; "Are there any accessible entrances?"; "Does it have stairs?"; "Where is the nearest lift?" | Answers from map data (for example the number of recorded stair sections on each route) and says what isn't known. It never says yes to "Is it step-free?". |
| **Compare** | "Which route is better?"; "difference between these two routes"; "Why is this route longer?" | Lists what's shorter, quicker, has fewer recorded stairs or crossings, with the numbers. It gives no verdict, says why one is marked "Best match", and states any trade-off between the person's own settings. |
| **Avoid a barrier** | "I can't take this staircase"; "Is there a way without using the lift?"; "Is there another route?" | Lists the stairs, lifts or crossings recorded on the selected route and asks which one. Nothing changes until one is chosen. Then it recalculates and reports what changed, for example "still has 2 sets of stairs". |
| **Directions** | "Make the directions easier to follow"; "Read the directions" | Turns on simpler instructions (a display change, not a route change) and shows the steps. |
| **Live conditions** | "Is the lift working?"; "What if the lift isn't working?"; "Does this route have shelter?"; "Is the mall open?" | Says Pathway has no live or on-site information on that, says what the map does record, and offers what it can do instead (for example avoid a particular lift). |
| **Vision and hearing** | "I'm blind"; "I'm deaf" | Notes it without changing routes. Offers Audio Mode for vision needs (a button, never switched on automatically) and says everything is shown as text. |
| **Terms** | "What does no stairs recorded mean?" | Explains Pathway's own labels in the About page's words. |
| **Before you go and arrival** (Phase 7) | "What should I know before leaving?"; "How far is the journey?"; "Where does this route end?"; "Which exit am I using?"; "Have I reached my destination?" | Restates the planner's Journey Preview, arrival details and GPS guidance state ([journey-preview.md](journey-preview.md#ask-pathway)). Without guidance and a GPS fix it never says you've arrived, and it never confirms an entrance. |
| **Other actions** | "Where am I?"; "Swap start and end"; "Show the exits"; "Start guidance"; "Back to the map"; "Start again" | Uses the planner's own actions. Location, guidance and reading aloud only start from a button. |

### When it can't help: five different replies

Earlier, every miss got the same "Sorry, I didn't understand that". Now the reply depends on why it can't help:

| Case | Example | Reply |
|---|---|---|
| **Outside what Pathway does** | "Book me a taxi" | "Pathway can't book or order anything. It plans and explains walking routes in Singapore. Your route is still there." A second such request gets a shorter reply that points to the planner. |
| **A fair question, but no data** | "Is the lift working?"; "Are there accessible entrances?" | Says what's missing and what the map data does record. |
| **Ambiguous** | "Raffles"; "easier"; "stairs"; "take me home"; "I use a cane" | One question with the likely answers as buttons. For "avoid stairs but I prefer stairs" it says it hasn't changed anything and asks which. |
| **Service failure** | Routing or search doesn't respond | Says which service failed and that the straight line on the map isn't a path. Keeps the conversation. |
| **Can't be done safely from a chat** | "Start guidance" | Explains why and offers the planner's own control, which the person starts. |
| **Not understood at all** | "What is the capital of France" | Says it follows fixed rules and lists what it can do. A second miss gets a different, shorter reply suggesting the planner. |

The conversation and the route are kept in every case.

### One decision per reply (30 Dec)

- Each reply asks for at most one decision. With a route already planned, "Orchard MRT to Paragon, I can't walk far" gets: "I'll prefer shorter walking for this journey. You already have a route to Somerset MRT Station. Replace it with a route to Paragon?" The only buttons are **Replace route** and **Keep current route**. New route options appear only after Replace, and Save and Undo come with them.
- A route reply has the route cards (the decision) and one secondary **Show on the map** button. "Which route is better?" and "What isn't known?" are suggestions under the conversation rather than buttons in every reply.
- Caveats are said once per reply: the route note is "From map data. Pathway can't verify that any route is step-free." A trade-off is one line: "Trade-off: the wheelchair-profile route has fewer recorded stairs but is 195 m longer."
- If the planner's routes change after Ask showed options (another exit, a recalculation), those options stop being buttons and say "The routes have changed in the planner since these options." If only the selection changes, "Selected" moves with it.
- All of this is the same fixed intent matching as before. No language model is involved.

### What each setting changes

**Saved or for this journey (Phase 8).** A need said in the conversation changes the preferences for the current journey only. The reply says so in one sentence ("I'll prefer shorter walking for this journey.") and offers **Save for future journeys** before Undo, both as secondary buttons. "Always…", "from now on…" or "save this as my preference" saves straight away. The planner shows the same journey-only change with **Use my saved preferences**. The planner and Ask share one set of preferences; see [personalised planning](personalised-planning.md#ask-pathway).

Pathway always works out exactly two routes: a standard walking route and a wheelchair-profile route (Valhalla's wheelchair costing, which avoids stairs *recorded* in OpenStreetMap). Most settings only choose which of the two to suggest. Replies now say this instead of implying a new search.

| Setting | What it changes | What the reply says |
|---|---|---|
| Prefer lifts | **Routing.** Recalculates both routes without the usual time penalty for lifts | "recalculates the routes so lifts aren't counted as a detour" |
| Step-free where possible | Which route is suggested (the wheelchair-profile one) | "chooses which of Pathway's two routes to suggest; it doesn't find new routes or make a route verified" |
| Avoid stairs, Shorter distance, Fewer turns, Fewer road crossings, Less walking along roads | Which route is suggested | as above |
| More underground or indoor | Which route is suggested. **Experimental:** uses tunnels and indoor ways in OpenStreetMap; covered walkways aren't in the data | as above, plus "experimental" |
| Simpler instructions | **Display only** | "changes how directions are written, not the route" |
| Avoiding one point ("I can't take this staircase") | **Routing**, for that point only | reports what changed after recalculating |

When two settings disagree for the routes on screen, the reply says so: "You asked for fewer stairs and less walking. Here they pull in different directions: the wheelchair-profile route has fewer recorded stairs but is 195 m longer."

## Layout

- **Phones.** "Ask" is a tab in the bottom bar. The conversation opens in the bottom sheet at full height (the handle still collapses it to show the map), and planning a route from Ask leaves the sheet and the conversation where they are. Coming back to the tab opens the conversation at its latest message. The planner's sample-place chips under the search card are hidden while Ask is open on a phone, to leave room for the conversation. Suggestions under the conversation leave out anything the newest reply already offers as a button.
- **Route cards in replies.** Routes appear as compact cards (time, distance, stairs, lifts, crossings) rather than paragraphs. Choosing a card selects that route on the map and in the planner. Cards in older replies turn into plain text, so they can't act on a route that has changed.
- **Desktop.** The conversation sits in the side panel beside the map. Reply bubbles stay within the panel's width.
- **Who's speaking.** Your messages are purple bubbles on the right; Pathway's are neutral bubbles on the left with a small Pathway mark. Each message also starts with a "You" / "Pathway" label that only screen readers read, so side and colour are never the only cue. See [Conversation layout](#conversation-layout-pr-8-december-2026).
- **Audio Mode.** The conversation joins the single readable column.

![Ask Pathway on a desktop: the conversation in the side panel, the route on the map](screenshots/phase6/ask-desktop.png)

## Conversation layout (PR #8, December 2026)

A refinement of how the conversation looks and scrolls. Parsing, routing and accessibility data are unchanged. The request described a mobile screenshot, but no screenshot arrived, so the "before" problems below are from Pathway's own screenshots at 390 px and 1280 px. They are **technical and design findings**, not user research.

| Problem before | Change |
|---|---|
| Every message had an uppercase "PATHWAY" or "YOU" label and the same bordered box, so the sender was hard to see at a glance. | Purple bubbles on the right for you, neutral ones on the left with the Pathway mark. The sender label stays for screen readers but is no longer shown. |
| Planning from Ask shrank the panel to half height, so a route reply filled the visible space and your own message scrolled out of view. | Ask opens at full height on phones and planning from Ask doesn't resize the panel. |
| The confirmation said "This will replace your current route…" with "Replace it" and "Keep current route": a statement, not a question. | "You already have a route from A to B." then, in bold, "Replace it with a route from C to B?", with "Replace route" and "Keep current route" under it. The buttons group is labelled by the question. |
| Each new message was scrolled to the top of the view, even while you were reading an older one. | New messages appear only if you were already at the latest one; otherwise "Jump to the latest reply" appears. When a message is revealed, the question and its answer are shown together if they fit, then the whole reply, then (for a long reply) its start. Focus never moves for this. |
| The composer was fixed for the tab bar but not for the on-screen keyboard, which phone browsers lay over the page. | The composer is lifted by the area the keyboard covers (from the visual viewport). Changes under 80 px, such as the browser toolbar, are ignored. |

| | Before | After |
|---|---|---|
| Phone, confirmation | ![Before: boxed PATHWAY label, statement and two buttons in a half-height panel](screenshots/phase7/before-chat-phone-confirm.png) | ![After: purple user bubble, Pathway bubble with a bold question and buttons under it](screenshots/phase7/after-chat-phone-confirm.png) |
| Phone, route reply | ![Before: the route reply fills the half-height panel](screenshots/phase7/before-chat-phone-routes.png) | ![After: the question and route reply together in a full-height panel](screenshots/phase7/after-chat-phone-routes.png) |
| Desktop side panel | ![Before: desktop conversation with boxed labels](screenshots/phase7/before-chat-desktop-confirm.png) | ![After: desktop conversation with bubbles](screenshots/phase7/after-chat-desktop-confirm.png) |

![At 320 px with large text and high contrast: the confirmation and both buttons above the message field](screenshots/phase7/after-chat-320-large-contrast.png)

Checked by `tests/e2e-chat.js` (85 checks): at 320, 375, 390, 768, 1024 and 1440 px, every message names its sender for screen readers and the bubbles sit on the right sides; the latest reply and its buttons are never behind the composer (or, for a reply taller than the space, its start is in view); buttons are at least 44 × 44 px; no sideways scrolling; a new reply doesn't move the conversation while you're scrolled up; a simulated keyboard lifts the field above it; large text with high contrast at 320 px; keyboard focus moves to a reply after a chosen action; Audio mode speaks each reply once; axe WCAG 2.2 AA on the Ask page. The on-screen keyboard is **simulated**: a real phone keyboard and real screen readers are still to be tested (device checklist AP2 and AP13).

## Refinement (December 2026)

This section records the review of PR #6 before merging: what was found, what was changed and how it was checked. Findings come from walking through the conversation on an emulated phone and from probing the parser with sentences from the brief and variations of them. They are **technical findings**, not user research.

### UX audit (before the refinement)

| Question from the brief | Finding before | After |
|---|---|---|
| Is the purpose obvious? | The intro described a conversation but didn't say what to type. | The intro and welcome say "Type your journey and what you need" with one full example, and that it follows fixed rules and isn't an AI chatbot. |
| Does it feel like a general chatbot? | Mostly not, but the single "didn't understand" reply invited people to keep trying. | Replies name what kind of request it was and what it can do instead. |
| Are supported requests understood? | Many casual phrasings weren't (see the five issues). | All 11 sentences in the brief are handled (unit test "refinement brief sentences"). |
| Are suggestions useful? | Suggestions repeated the reply's own buttons. | Duplicates are removed. |
| Is the conversation too long? | Route replies were long prose: 505 px tall against about 290 px of visible chat on a phone. | Cards plus one line about the settings; the first card is visible in the half-height sheet (see the route-reply screenshot). The whole reply is still taller than the sheet (about 700 px with a trade-off line), so it scrolls. |
| Is it easy to go back to the map? | Yes ("Show on the map"). | Unchanged; also typed ("back to the map"). |
| Are results easy to understand? | A sentence per route mixed time, distance and caveats. | One card per route; trade-offs stated separately. |
| Too many questions? | Yes: a confirm step before every first route. | Routes are found directly when nothing would be replaced. |
| Can errors be recovered? | Undo was the first button; no way to change your mind in words. | Undo is last; "stairs are fine" and "undo" work as text. |
| Is mobile natural? | The sample-place chips and reply buttons took much of the screen. | Sample-place chips hidden on phones in Ask; actions ordered by importance. |
| Is the journey kept? | Yes. | Yes, checked again after unsupported requests. |

### The five highest-impact issues

Ranked by usability impact and accessibility risk, then effort.

1. **Needs were misread or overstated** (high accessibility risk). "Is there a way without using the lift?" turned *on* Prefer lifts. "I dont need to avoid stairs" and the question "Is it step free?" turned *on* Avoid stairs. "I can't walk too far", "I don't want to walk too much" and "a walker" were missed or read as "simpler directions". *Fix:* each clause is read for its stance on each feature (avoid, prefer, fine with), with negation and inability handled before the feature word; questions about the route are answered instead of changing settings.
2. **One dead-end reply for everything** (high impact). Entrances, the nearest lift, "take me home" and "Raffles" all got "Sorry, I didn't understand", and repeating it gave the identical message. *Fix:* the five reply types above, clarifying questions with buttons, and a different reply on a repeat miss.
3. **No way to change your mind** (high impact for people who mis-tap or misspeak). "Actually stairs are fine" and "undo" weren't understood. *Fix:* off-stances, typed undo, and Undo kept as the last button.
4. **Long route prose and confusing button order** (medium impact, high for screen-reader and low-vision users). *Fix:* route cards with `aria-pressed`, one-line settings summary, notes at the end, Undo last.
5. **Extra steps, cramped phone layout, unclear purpose** (medium). *Fix:* no confirm step for a first route, sample-place chips hidden on phones in Ask, clearer intro and welcome, a place typed alongside an unclear start is remembered ("Raffles to Paragon").

### Before and after

Emulated iPhone 13, same messages, before (`f0285e4`) and after the refinement.

| | |
|---|---|
| **First reply** to "I'm at Orchard MRT and want to avoid stairs. I need to get to Paragon but I can't walk too far.": before, "can't walk too far" was missed and a confirm step came first; after, both needs are applied and routes are found. | ![](screenshots/phase6/refinement/first-reply.png) |
| **Route reply**: before, a paragraph per route; after, a one-line settings summary and route cards, with the first card visible in the half sheet. | ![](screenshots/phase6/refinement/route-reply.png) |
| **"Which route is better?"**: before, a verdict-like sentence about the selected route; after, the differences with numbers, the trade-off and the reason for the suggestion (then tagged "Best match", "Suggested" since 30 Dec). | ![](screenshots/phase6/refinement/which-is-better.png) |
| **"Book me a taxi"**: before, "Sorry, I didn't understand"; after, it names what Pathway can't do and offers what it can, without repeating suggestions. | ![](screenshots/phase6/refinement/unsupported.png) |
| **"Orchard MRT to Raffles"**: largely unchanged; both versions list the matching places. The fixes for ambiguity (a bare "Raffles", and keeping the destination after choosing an unclear start) are covered by tests, not this screenshot. | ![](screenshots/phase6/refinement/ambiguous-place.png) |

### Supported and unsupported examples

Every row is a regression test in `tests/ask.test.js`.

| Message | Understood as |
|---|---|
| I need to get to Paragon but I can't walk too far | journey to Paragon + Shorter distance |
| I'm at Orchard MRT and I want to avoid stairs | start Orchard MRT + Avoid stairs; then asks for the destination |
| easier route for my mum who uses a walker | the mobility-aid preset (Avoid stairs, Prefer lifts, Shorter distance) |
| I don't want to walk too much | Shorter distance |
| difference between these two routes | compare |
| Is there a way without using the lift? | with a route: choose a lift on it to avoid; without: Prefer lifts off |
| I can't take this staircase | choose a staircase on the route to avoid |
| Are there any accessible entrances? | no entrance data; gives the measured route-end gap |
| What should I know before leaving? / Journey preview | the Journey Preview |
| Where does this route end? / Which exit am I using? / How far is the journey? | route end, chosen exit, distance (Phase 7) |
| Have I reached my destination? | only answered from GPS guidance; otherwise says it can't tell |
| make the directions easier to follow | simpler instructions (it used to read "follow" as a destination) |
| What if the lift isn't working? / Does this route have shelter? | no live data, with what the map records |
| I do not use a wheelchair, but avoid stairs | wheelchair settings off + Avoid stairs on |
| avoid stiars please / I cant wlak far | spelling corrected for need words only (place names are left to search) |
| avoid stairs and lifts | Avoid stairs on, Prefer lifts off, and a note that it can't avoid every lift |
| I want to avoid stairs but I prefer stairs | asks which, changes nothing |
| Raffles / take me home / stairs / easier / I use a cane | a clarifying question |
| Book me a taxi | outside what Pathway does |
| What is the capital of France | not understood |

**Known misses** (not fixed, listed so nobody assumes otherwise): other languages and Singlish; long stories with several places ("first to the clinic then to my daughter's flat"); relative places ("the mall next to the station"); times ("leave at 3pm"); and spelling mistakes in short words other than a swapped pair of letters.

### Scenario results (A–G)

Automated runs on an emulated iPhone 13 and a desktop keyboard session, with recorded search responses and the live public routing server. Results describe what the software did, not what people would do.

| Scenario | What happened |
|---|---|
| **A. Several needs** ("I'm at Orchard MRT and I cant walk far, and I want to avoid stairs. How do I get to Paragon?") | Both settings applied, routes found in one message, cards match the planner, the trade-off is stated, and the caveat says Pathway can't verify step-free. |
| **B. Ambiguous destination** ("Raffles to Paragon") | Lists Raffles Place MRT Station, Raffles City and Raffles Hotel, plus "None of these". After a choice, it finds routes to Paragon without asking again. **Fixed during this review:** Paragon used to be forgotten after the choice. |
| **C. Unexpected barrier** ("I can't take this staircase") | Lists the staircases on the selected route; after a choice it recalculates and says whether stairs remain. |
| **D. "Is the lift working?"** | Says there's no live lift information; offers to avoid a lift only if the route has one. Announced once to screen readers. |
| **E. Unsupported** ("Book me a taxi", then "Order me some food", then a general question) | Three different replies, the second and third pointing to the planner; the route stays. |
| **F. Changing preferences** (avoid stairs → "Actually stairs are fine" → "undo") | Off, then restored. "I don't use a wheelchair" never turns wheelchair settings on. |
| **G. Conversation vs planner** | See below. |

### Conversation versus the planner (scenario G)

`node tests/ask-compare.js 2` does the same task both ways on an emulated phone: *Orchard MRT Station to Paragon, avoiding stairs, with less walking.* Search uses recorded responses; routing is live, so times include the public routing server and vary.

| Path | Taps | Characters typed | Messages | Clarifications | Seconds to routes with both settings | Trade-off stated |
|---|---|---|---|---|---|---|
| Planner | 7 | 18 | – | 0 | 6.7–7.6 | no |
| Ask, one message | 2 | 54 | 1 | 0 | 3.8–4.6 | yes |
| Ask, with typos ("orchrd mrt to paragon, avoid stiars, i cant wlak far") | 3 | 52 | 1 | 1 (which station) | 4.5–4.7 | depends on the routes |

What this shows and doesn't:

- **Fewer taps, more typing.** Ask needs about a third of the taps but three times the characters. For people who find typing hard (some motor and cognitive needs, or a screen-reader user on a touch keyboard), that may be *more* work, not less. Dictation would change this, untested.
- **Speed** is mostly the routing service. The planner run was slower partly because it calculates once after the places and again after each setting.
- **Information.** Ask states the trade-off between settings; the planner shows it only by comparing cards. The planner shows the full Journey Accessibility Summary, which Ask only summarises.
- **Errors.** A misspelt station in Ask produced a choice of three stations, not a failure. In the planner the same typo gives suggestions in the dropdown. Neither path was tested with people.
- **Complexity.** For a task that fits in one sentence, the conversation reduced steps. For a person who doesn't know what to ask for, the planner's visible settings are probably easier to discover. **This is a hypothesis, not a finding.**

### Accessibility review

Automated checks (axe-core WCAG 2.2 AA rules, target sizes, sideways scrolling, live-region counts) pass at 390, 768 and 1280 px, at 320 px with large text, high contrast and reduced motion, and in Audio Mode. That is not proof of accessibility. What was reviewed by reading the code and output:

| Group | Reviewed | Open questions for people to answer |
|---|---|---|
| **Blind and low vision (screen readers)** | Each reply is announced once through the existing polite live region; the log isn't a live region. Route cards are buttons with `aria-pressed` and a full text label ("Wheelchair-profile route (Best match), selected: 13 min, 728 m. No stairs recorded…"). Focus stays in the field after typing and moves to the reply after a button. Older cards become plain text, removed from the tab order. | Is one announcement of a long route reply too much to hear? Is the card label order right? Untested with VoiceOver or TalkBack. |
| **Deaf and hard of hearing** | Everything is text; nothing depends on sound. "I'm deaf" is acknowledged without changing anything. | None identified, but untested. |
| **Motor** | Reply buttons ≥ 44 px on touch screens; route cards use the same target size. No gestures. Fewer taps for a one-sentence task. | More typing than the planner (see G). Untested with switch access or voice control. |
| **Cognitive** | Replies lead with the answer; questions offer buttons; the same message isn't repeated; Undo is available by button and by text; notes and caveats come last. | Is "These settings choose which of Pathway's two routes to suggest" understood? Is the trade-off sentence understood? Hypotheses only. |
| **Low vision (zoom, large text, contrast)** | At 320 px with large text and high contrast, nothing scrolls sideways and the message field stays above the tab bar. The placeholder text is cut off at 320 px; the visible label isn't. | Long replies need scrolling in the half sheet. |

### What still needs people

These are **design hypotheses or unvalidated needs**, not findings. They extend the [assumptions register](research/assumptions-register.md):

- **A2, A5, A11** (people understand that a wheelchair-profile route isn't verified, the confidence labels, and that "no stairs recorded" means *not recorded*): the conversation repeats these caveats in its own words. Whether that helps or adds noise is unknown.
- **A7** (trade-offs are meaningful): Ask now states them in a sentence. Untested.
- **A8, A10** (understandable for different needs; not overwhelming): replies are shorter, but a route reply still runs past the phone half sheet.
- **A4, A14** (works with VoiceOver and TalkBack; Audio Mode timing): no device testing was done for Ask.
- **New, Ask-specific (now A20–A25 in the register):**
  - **A20:** people understand it follows fixed rules and knows no more than the planner
  - **A21:** people phrase needs in ways the rules cover (the patterns come from the brief and desk research, not from people), or recover when they don't
  - **A22:** people read "Turned on Avoid stairs" as a setting that chooses between two routes, not as a promise about the route
  - **A23:** for some people, typing a sentence is easier than tapping settings
  - **A24:** it works with screen readers, magnifiers and the on-screen keyboard
  - **A25:** clarifying questions and "can't help" replies help people recover

These are tested by the optional [Scenario F](research/session-guide.md#scenario-f--ask-pathway-optional-any-participant) in the Phase 5 sessions and by the [Ask section of the device checklist](research/device-accessibility-checklist.md#ask-pathway). The messages people type in Scenario F, recorded with consent, are also the evaluation set any future language-model decision would need.

| Kind of statement | Examples in this document |
|---|---|
| **Technical finding** | The parser turned Prefer lifts on for "without using the lift". The destination was lost after choosing an ambiguous start. |
| **Automated result** | 66/66 unit tests; 159/159 browser checks; the tap and character counts in scenario G. |
| **Design hypothesis** | One-line settings summaries and route cards are easier to follow than prose. The planner is easier for people who don't know what to ask for. |
| **Unvalidated need** | That people want to describe needs in words at all; that "less walking" means "shorter distance" for them. |

## Privacy

There's no Pathway server and no AI service. Messages stay in the page and are cleared when it's reloaded or closed. Place names in a message are sent to the same search services as the search fields (Photon, or Nominatim as a backup). Coordinates are sent to Valhalla for routing, exactly as in the planner.

## Testing

### Automated (this repository)

- **Unit tests** (`tests/ask.test.js`, 26 tests; full unit suite 66/66): parsing, including every sentence in the refinement brief, negation, changing your mind, spelling, ambiguity and live questions; place choice; and that every reply is built only from the route snapshot passed in, with no verdicts, no "verified" claims and the right reply type for each kind of miss.
- **Conversation layout** (`tests/e2e-chat.js`): 85/85, see [Conversation layout](#conversation-layout-pr-8-december-2026).
- **Browser tests** (`tests/e2e.js`, "Phase 6: Ask Pathway"): scenarios A–F above on an emulated iPhone 13, scenario B with a desktop keyboard session, route-card selection, older cards turning static, single announcements, and layout and axe checks at five sizes and states. **159/159 browser checks pass.**
- **Comparison** (`tests/ask-compare.js`): scenario G counts, above.
- **Service worker** (`tests/sw-upgrade.js`): 5/5.

### Not done

- No testing with screen-reader users, switch or voice-control users, Deaf users, older people, or people with cognitive disabilities.
- No testing with VoiceOver on iOS or TalkBack on Android on real devices, and no test of the on-screen keyboard on a real phone (the emulator doesn't open one).
- No checks of how real people phrase requests.

Passing automated checks isn't evidence that the conversation is accessible or useful. Ask Pathway is now part of the [Phase 5 research plan](research/research-plan.md) (goal 7, Scenario F); no claim should be made until those sessions have run.

## Performance

| | Before refinement (`f0285e4`) | After |
|---|---|---|
| Ask code, loaded only when the Ask tab is first opened | 16 KB transferred | 26 KB transferred (`ask.js` 19 KB, `ask-ui.js` 7 KB compressed) |
| Opening the Ask tab, simulated slow phone (4× CPU, 1.6 Mbps, 150 ms) | about 2.7 s | 1.3–2.7 s (network latency dominates) |
| Reply to a typed message once loaded | about 0.1 s | about 0.1 s |
| Initial page, app files | 81 KB | 82 KB |

`tests/perf.js 3` after the refinement: desktop first paint 108 ms, interactive 92 ms, map complete 3086 ms; mobile 728 ms, 854 ms and 5157 ms. These are within the run-to-run range of the earlier Phase 6 runs (desktop 128 / 113 / 3361 ms, mobile 772 / 877 / 5183 ms).

## How it's built

- `public/ask.js` is the pure engine, with no DOM.
  - `parse(text, {awaiting, hasRoute})` returns an intent with `prefs` as `{key, on}` or `{need, on}` changes.
  - `fixTypos` corrects need words only.
  - `stances` reads each clause's stance on stairs, lifts, escalators, crossings, shelter and turns.
  - Reply builders (`routesReply`, `compareReply`, `factReply`, `prefsReply`, `clarifyReply`, `outsideReply`, `unknownReply` and others) take a snapshot of the planner's state and return `{kind, paras, list, cards, after, note, actions}`.
- `public/ask-ui.js` renders the conversation and route cards, handles buttons and focus, and runs the multi-step flows: resolving places, confirming a replacement, avoiding a barrier, undo.
- `askActions` in `public/app.js` is the only way the conversation touches the planner. A future language model would use the same functions (see [the feasibility notes](research/phase-6-feasibility.md#should-an-llm-replace-the-rules)).
