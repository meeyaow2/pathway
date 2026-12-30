# Assumptions register

**Status on 17 December 2026: every entry below is an assumption. None has been tested with disabled people.**
A20–A25 were added on 20 December 2026 for [Ask Pathway](../ask-pathway.md), the experimental text conversation added in Phase 6. They are assumptions too.
A26–A30 were added on 28 December 2026 for the [Journey Preview and arrival details](../journey-preview.md) added in Phase 7. They are assumptions too.
Pathway's design came from personal observation, desk research and the designer's judgement. This register makes those
beliefs explicit so they can be tested, and so nobody (including future me) mistakes them for established user needs.

How to read the evidence column:

| Evidence type | What it can and can't show |
|---|---|
| **Design rationale** | Why a decision was made. Not evidence that it works for anyone. |
| **Automated test** | The software behaves as specified (a button works, axe finds no violations). Says nothing about whether people can use it. |
| **Desk review** | What open data and services return today. Not what is on the ground. |
| **Participant evidence** | What a small number of people did and said in a session. *None collected yet.* |
| **Field evidence** | What was found on site during a walk. *None collected yet.* |

Risk is rated by what happens if the assumption is wrong: **High** = a person could be misled into a journey that
fails or harms them, or can't use Pathway at all; **Medium** = they can't use a feature or draw a wrong conclusion
they'd likely notice; **Low** = friction or wasted effort.

## Summary

| ID | Assumption (short) | Main group | Risk if wrong | Test in |
|---|---|---|---|---|
| A1 | Route facts are enough to decide whether to attempt a route | Wheelchair and mobility-aid users | High | Scenario A, C; interview |
| A2 | People see that a wheelchair-profile route is not a verified step-free route | Wheelchair users; everyone | High | Scenario A explain-back |
| A3 | MRT exit choice is useful without lift information | Wheelchair users, people with limited mobility | High | Scenario A; interview |
| A4 | The whole flow works with VoiceOver and TalkBack | Blind and low-vision screen-reader users | High | Scenario B; device checklist |
| A5 | Confidence labels (Official, Map data, Report, Unknown) are understood | Everyone | High | Explain-back in A, C |
| A6 | The Journey Accessibility Summary is easy to interpret | Everyone | Medium | Scenario A, C |
| A7 | Distance, time and stairs comparisons are meaningful trade-offs | People with limited mobility | Medium | Scenario C |
| A8 | The interface is understandable with different cognitive and sensory needs | Cognitive, Deaf/HoH, older people | Medium | Scenario E; plain-language review |
| A9 | People can find and use recovery options after an unexpected barrier | Everyone, especially wheelchair users | High | Scenario D |
| A10 | The amount of information doesn't overwhelm | Everyone, especially cognitive needs | Medium | Scenario E |
| A11 | "No stairs recorded" is read as *not recorded*, not *no stairs* | Wheelchair and mobility-aid users | High | Scenario A, C; field walks |
| A12 | Getting from the route's end to the actual entrance is manageable | Wheelchair users; blind and low-vision people | High | Field walks; interview |
| A13 | Approximate GPS guidance helps despite its accuracy | Blind and low-vision people; everyone | High | Field walks (accompanied) |
| A14 | Audio mode's updates come at the right time, in the right amount | Blind and low-vision people | Medium | Scenario B |
| A15 | Destination-first planning, then "Use my current location", fits how people plan | Everyone | Low | Scenario E |
| A16 | One card for "same path" is clearer than two near-identical cards | Everyone | Low | Scenario A, C |
| A17 | People find places by name or postal code, and station results first help | Everyone | Medium | Scenario E |
| A18 | Local-only demo reports are understood as not shared | Everyone | Low | Scenario D |
| A19 | The experimental sign reader's uncertainty is understood | Blind and low-vision people | Medium | Optional task |
| A20 | People understand Ask Pathway follows fixed rules and knows no more than the planner | Everyone | High | Scenario F explain-back |
| A21 | People phrase requests in ways Ask Pathway recognises, or recover when it doesn't | Everyone | Medium | Scenario F (messages recorded verbatim) |
| A22 | "Turned on Avoid stairs" is read as a setting that chooses between two routes, not as a promise about the route | Wheelchair and mobility-aid users | High | Scenario F explain-back |
| A23 | For some people, describing needs in a sentence is easier than setting them in the planner | Everyone, especially motor and cognitive needs | Medium | Scenario F comparison question |
| A24 | The conversation works with screen readers, magnifiers and the on-screen keyboard | Blind and low-vision people; switch and voice-control users | High | Device checklist (Ask section); Scenario F |
| A25 | Clarifying questions and "can't help" replies help people recover rather than frustrate them | Everyone, especially cognitive needs | Medium | Scenario F |
| A26 | A short "Before you go" preview helps people decide whether to set off, without overwhelming them | Everyone, especially cognitive needs | Medium | Scenarios A, E explain-back |
| A27 | "Route ends about 30 m from Paragon's map point" is understood as a straight-line gap with no route, not a walk Pathway has checked | Wheelchair users; blind and low-vision people | High | Scenario A explain-back; field walks |
| A28 | "End of the mapped route" is understood as *not* arriving at a usable entrance | Blind and low-vision people; wheelchair users | High | Scenario B; accompanied field walks |
| A29 | The arrival thresholds (80 m, 25 m, GPS ±20 m, two readings 2–30 s apart) announce at a useful moment, neither too early nor too late | Blind and low-vision people | Medium | Accompanied field walks; device checklist |
| A30 | Without entrance data, the arrival details are still worth having | Everyone | Medium | Scenario A comparison question; interview |

## Entries

### A1. The route facts Pathway shows are enough to decide whether to attempt a route
- **Group:** manual and powered wheelchair users; people using walkers, crutches or canes.
- **Why it matters:** this is Pathway's core promise. If the facts shown aren't the ones people decide on, the product doesn't help.
- **Current evidence:** design rationale only. Pathway shows recorded stair sections, lifts, escalators, crossings, roads without a footway, indoor or underground sections and unpaved surfaces from OpenStreetMap, plus a list of unknowns (lift status, kerbs, slopes, covered linkways, seating). Desk review (17 Dec 2026): on 7 of 7 MRT-to-hospital or MRT-to-mall trips, both profiles recorded 0 stairs and 0 lifts. See [singapore-journey-review.md](singapore-journey-review.md).
- **Unknown:** which facts people actually use (kerb ramps, gradients, door types, lift reliability, toilets, shelter, rest points?); whether they'd trust any of it; what they use today instead.
- **Risk if wrong — High:** people may set off on a route that has a barrier Pathway doesn't know about, or ignore Pathway entirely.
- **How to validate:** Scenario A and C tasks with explain-back ("Would you take this route? What would you need to know first?"); interview questions on current decision-making. Support = participants name Pathway's facts among the ones they'd use. Refute = they name other facts as decisive, or say they'd still need to check elsewhere every time.

### A2. People understand that a "wheelchair-profile route" is not a verified step-free route
- **Group:** wheelchair users; anyone reading the route list.
- **Why it matters:** the label could be read as a promise. A wrong reading is a safety issue.
- **Current evidence:** design rationale and copy. Cards, the legend and the safety panel say "Not verified as accessible"; tests check that no overclaiming phrases appear ("step-free route", "fully accessible", "wheelchair accessible").
- **Unknown:** whether people read those caveats, or whether the label alone sets their expectation.
- **Risk if wrong — High.**
- **How to validate:** after Scenario A, ask "In your own words, what does Pathway promise about this route?" Support = most describe it as *avoids recorded steps, not checked*. Refute = any participant describes it as step-free or checked (one is enough to act on).

### A3. Choosing an MRT exit is useful even though Pathway doesn't know which exits have lifts
- **Group:** wheelchair users, people with limited mobility, people with prams or luggage.
- **Why it matters:** the exit is often the difference between a lift and stairs, and the dataset can't say which is which.
- **Current evidence:** desk review. The LTA dataset (data.gov.sg, updated 16 Oct 2026) has 613 exit locations across 188 stations, with no lift or step-free field. Pathway says so in the exit list.
- **Unknown:** whether people already know their exits, whether location-only choice helps, and what source they use for lift exits today.
- **Risk if wrong — High:** a confident-looking exit choice could lead to stairs.
- **How to validate:** Scenario A exit task and interview ("How do you usually find the exit with a lift?"). Refute = participants say an exit list without lifts is not useful or is misleading.

### A4. Blind and low-vision people can complete the whole flow with VoiceOver or TalkBack, independently
- **Group:** screen-reader users; screen-magnifier users.
- **Why it matters:** if the core flow is blocked for assistive technology, Audio mode doesn't matter.
- **Current evidence:** automated tests only. These cover axe WCAG 2.2 AA at five screen widths, in Audio mode and in high contrast; focus order; focus trap and restore in dialogs; combobox arrow keys; live-region behaviour; and 400% zoom. **No VoiceOver, TalkBack, NVDA or JAWS testing has been done.**
- **Unknown:** real screen-reader announcements, gesture navigation, the combobox on mobile screen readers, and the bottom sheet with swipe navigation.
- **Risk if wrong — High.**
- **How to validate:** [device-accessibility-checklist.md](device-accessibility-checklist.md) first (it can be done without participants), then Scenario B with screen-reader users on their own devices and settings.

### A5. The confidence labels (Official, Map data, Report, Unknown) are understood
- **Group:** everyone.
- **Why it matters:** the labels carry the difference between known and guessed. "Map data" could be read as verified.
- **Current evidence:** design rationale; a legend explains each label.
- **Unknown:** whether people notice the labels, distinguish them, and adjust their trust.
- **Risk if wrong — High.**
- **How to validate:** point at two items with different labels and ask what each means and which they'd trust more. Support = correct ordering without opening the legend.

### A6. The Journey Accessibility Summary is easy to interpret
- **Group:** everyone; especially people with cognitive or low-vision needs.
- **Why it matters:** the summary is where trade-offs live. A list that is hard to scan is not used.
- **Current evidence:** design rationale (grouped list, badges with text, no colour-only meaning; no overall score). Automated contrast checks pass.
- **Unknown:** whether people open it, scan it, and come away with the right conclusion; whether listing many unknowns reassures or alarms.
- **Risk if wrong — Medium.**
- **How to validate:** Scenario A and C. Observe whether it's opened unprompted, then ask for a one-sentence summary of the route's accessibility.

### A7. Distance, time and recorded stairs are meaningful trade-offs for people with limited mobility
- **Group:** people with limited mobility, fatigue, pain or breathlessness; older people.
- **Why it matters:** the comparison only helps if it compares what matters to them.
- **Current evidence:** desk review. Times come from Valhalla's default walking speeds; the wheelchair profile assumes a slower pace. Example (17 Dec 2026): Orchard MRT → Paragon, wheelchair profile 1,002 m with 0 recorded stairs vs standard 567 m with 2 stair sections.
- **Unknown:** whether walking time is meaningful at all for someone whose pace varies; whether they need rest points, shade, shelter or gradient instead.
- **Risk if wrong — Medium.**
- **How to validate:** Scenario C. Ask which route they'd choose, and why, and what's missing.

### A8. The interface is understandable for people with different cognitive and sensory needs
- **Group:** people with cognitive or learning disabilities, Deaf and hard-of-hearing people, older people, people under stress.
- **Why it matters:** wording, density and sequencing affect whether anyone can finish the task.
- **Current evidence:** design rationale (a simplified-directions option, plain labels, larger text, high contrast). No reading-level measurement and no testing.
- **Unknown:** comprehension of terms such as "profile", "confidence" and "recorded"; whether simplified directions are simpler for the people they're meant for; whether nothing important is audio-only (relevant for Deaf users).
- **Risk if wrong — Medium.**
- **How to validate:** Scenario E with at least one participant with a cognitive disability (with their chosen support person if they wish), and a plain-language review of key strings.

### A9. People can discover and use the recovery options when a barrier appears
- **Group:** everyone; most critical for wheelchair users.
- **Why it matters:** open data will be wrong sometimes. Recovery is the safety net.
- **Current evidence:** automated tests show the controls work: reroute from GPS, avoid a mapped lift, stair or crossing, choose another exit, report. The panel opens automatically when GPS suggests the person is off route.
- **Unknown:** whether people find "Something changed?" when they aren't off route; whether "avoid this point" covers real barriers (it works only for barriers that are a mapped point on the route).
- **Risk if wrong — High.**
- **How to validate:** Scenario D (hypothetical: "the lift at this exit is out of service").

### A10. The amount of information doesn't overwhelm
- **Group:** everyone; especially people with cognitive needs or under time pressure.
- **Current evidence:** measurement only. Phase 4 reduced the mobile planner from 2,729 px to 1,245 px tall and from 60 to 54 visible controls. That shows less is on screen, not that it's enough or not too much.
- **Risk if wrong — Medium.**
- **How to validate:** Scenario E observation (hesitation, scrolling back and forth, missed items) and a post-task ease rating.

### A11. "No stairs recorded" is read as *not recorded*, not as *no stairs*
- **Group:** wheelchair and mobility-aid users.
- **Why it matters:** most Singapore routes reviewed record no stairs and no lifts at all, which probably means "not mapped", not "absent".
- **Current evidence:** desk review (7 of 7 trips with 0 stairs and 0 lifts on both profiles); the wording says "No stairs recorded", and the Unknowns list is always shown.
- **Risk if wrong — High.**
- **How to validate:** explain-back in Scenarios A and C; field walks on the same routes to see how often unrecorded steps exist.

### A12. People can get from the end of the route to the actual entrance
- **Group:** wheelchair users; blind and low-vision people.
- **Why it matters:** the last 50 m (entrance, kerb, door, ramp) is often where journeys fail.
- **Current evidence:** desk review. Routes ended 17–68 m from the destination point on the 7 trips reviewed. Since Phase 7, Pathway measures that gap on every route and says it can't verify the connection or the entrance (A27, A28). It still has no entrance data.
- **Risk if wrong — High.**
- **How to validate:** field walks, recording where the accessible entrance is relative to the pin and the route end; interview questions on arrival.

### A13. Approximate GPS guidance helps despite its accuracy
- **Group:** blind and low-vision people; everyone using guidance.
- **Current evidence:** design rationale; GPS accuracy is shown and spoken, and guidance never says it's safe to cross. No field data. High-rise areas such as Orchard Road are known to degrade phone GPS.
- **Risk if wrong — High:** false "possibly off route" warnings, or late instructions, could disorient.
- **How to validate:** accompanied field walks only, logging accuracy and warnings at checkpoints, on routes the participant already knows, with their usual mobility aids. Never as the only guide.

### A14. Audio mode gives the right updates at the right time
- **Group:** blind and low-vision people.
- **Current evidence:** automated tests: updates are spoken once, through either Pathway's voice or the screen reader, never both; "Where am I?" gives an approximate place.
- **Unknown:** frequency, length, wording, and whether people prefer their screen reader's voice.
- **Risk if wrong — Medium.**
- **How to validate:** Scenario B, plus asking which channel they'd choose and why.

### A15. Destination-first planning, then "Use my current location", fits how people plan
- **Group:** everyone. **Evidence:** design rationale (Phase 4). **Risk — Low.** **Validate:** Scenario E, by observing which field people fill first.

### A16. One card for "both profiles chose the same path" is clearer than two near-identical cards
- **Group:** everyone. **Evidence:** design rationale; the merge rule is strict (identical stairs, lift, escalator and crossing counts, lengths within 1%, geometry within 3 m both ways). **Risk — Low.** **Validate:** ask whether they expected a choice, and what the single card means.

### A17. People find places by name or postal code, and showing stations first helps
- **Group:** everyone.
- **Evidence:** desk review. Postal codes and well-known names return the right place, but some names rank a related feature first ("Tampines Hub" → "Tampines Hub Running Track"). A substring bug that put MRT stations above "ION Orchard" was fixed in Phase 5.
- **Risk — Medium.** **Validate:** Scenario E with participants' own destinations.

### A18. Local-only demo reports are understood as not shared
- **Group:** everyone. **Evidence:** labelled "Local demo", "only in this browser". **Risk — Low.** **Validate:** ask who they think will see a report.

### A19. The sign reader's uncertainty is understood
- **Group:** blind and low-vision people. **Evidence:** results are framed as possibly wrong; on-device processing is tested. **Risk — Medium.** **Validate:** an optional task with printed signs at a desk, never on the street.

### A20. People understand that Ask Pathway follows fixed rules and knows no more than the planner
- **Group:** everyone.
- **Why it matters:** a conversation can feel like an assistant that knows things. If people think it checks places or has live information, they may trust its replies more than the route cards.
- **Current evidence:** design rationale and copy. The intro, help reply and "not understood" reply say it follows fixed rules and isn't an AI chatbot; every route reply ends with the data caveat. Automated tests check that no reply calls a route step-free, safe or verified.
- **Unknown:** whether people read the intro; what they think it knows after a few replies.
- **Risk if wrong — High.**
- **How to validate:** Scenario F explain-back: *"What do you think Ask Pathway knows about this route that the planner doesn't?"* and *"How do you think it works out its answers?"* Support = they describe it as using the same route information. Refute = anyone says it checks places, knows lift status, or "is AI that understands".

### A21. People phrase requests in ways Ask Pathway recognises, or recover when it doesn't
- **Group:** everyone.
- **Why it matters:** the rules were written from the Phase 6 brief and desk research, not from how people talk. Every miss costs effort, and repeated misses may push people away from a feature built for them.
- **Current evidence:** automated tests only: 26 unit tests of the parser, including the brief's sentences, negations, typos and multiple needs. Known misses are listed in [ask-pathway.md](../ask-pathway.md#supported-and-unsupported-examples).
- **Unknown:** how people actually word journeys and needs, including Singlish, other languages and long messages.
- **Risk if wrong — Medium.**
- **How to validate:** in Scenario F, record every message verbatim (with consent; codes only, no home addresses) and what Pathway did with it. Count *understood as meant*, *misread*, *asked to clarify* and *not understood*. These messages also become the evaluation set for any future decision about a language model (see [phase-6-feasibility.md](phase-6-feasibility.md#what-would-justify-going-ahead)).

### A22. "Turned on Avoid stairs" is read as a setting, not as a promise about the route
- **Group:** wheelchair and mobility-aid users; people with limited mobility.
- **Why it matters:** Pathway always calculates two routes, and most settings only choose between them. "Turned on Avoid stairs" next to a route card could be read as "this route has no stairs" (related to A2 and A11).
- **Current evidence:** design rationale and copy. The reply ends with "These settings choose which of Pathway's two routes to suggest; they don't find new routes or make a route verified."
- **Unknown:** whether that note is read, and whether it's understood.
- **Risk if wrong — High.**
- **How to validate:** after a need is set in Scenario F, ask *"What did Pathway change when you said that?"* Support = they describe a choice between routes or a setting. Refute = anyone says the route now has no stairs, or that Pathway searched for a stair-free route.

### A23. For some people, describing needs in a sentence is easier than setting them in the planner
- **Group:** everyone, especially people with motor or cognitive access needs.
- **Why it matters:** this is the reason Ask Pathway exists. An automated count (`tests/ask-compare.js`) found 2 taps and 54 typed characters against the planner's 7 taps and 18 characters for the same task: fewer taps, more typing. For some people more typing is harder.
- **Current evidence:** automated count only.
- **Unknown:** which path people choose, which they finish, and whether the answer depends on their access needs or their device.
- **Risk if wrong — Medium:** the feature adds complexity without helping anyone.
- **How to validate:** Scenario F comparison question, *"Next time, would you use the conversation, the planner, or neither? Why?"*, plus observed effort (taps, typing, corrections, dictation use). Vary the order: half the participants try the planner first. Refute = nobody prefers the conversation, or it's slower for the people it was meant to help.

### A24. The conversation works with screen readers, magnifiers and the on-screen keyboard
- **Group:** blind and low-vision people; switch and voice-control users.
- **Why it matters:** a conversation that announces twice, hides the field behind the keyboard or loses focus is worse than the planner.
- **Current evidence:** automated tests. Each reply is announced once through the live region; focus stays in the field after typing; route cards have `aria-pressed`; axe passes at five sizes and in Audio Mode. **No VoiceOver, TalkBack, magnifier, switch or voice-control testing, and no test with a real on-screen keyboard.**
- **Unknown:** how long replies sound; whether route cards are easy to find and choose; whether the keyboard hides the latest reply on real phones.
- **Risk if wrong — High.**
- **How to validate:** the Ask section of the [device checklist](device-accessibility-checklist.md#ask-pathway) first, then Scenario F with screen-reader and magnifier users.

### A25. Clarifying questions and "can't help" replies help people recover
- **Group:** everyone, especially people with cognitive or learning disabilities.
- **Why it matters:** questions add turns, and refusals can feel like failure. Phase 6 replaced one generic reply with five kinds, plus answer buttons.
- **Current evidence:** design rationale; automated tests check the replies differ and offer a way on.
- **Unknown:** whether people understand the question, use the buttons, or give up.
- **Risk if wrong — Medium.**
- **How to validate:** in Scenario F, note each clarifying or "can't help" reply and what the person did next: answered, rephrased, switched to the planner, or stopped.

### A26. A short "Before you go" preview helps people decide whether to set off
- **Group:** everyone, especially people with cognitive or learning disabilities.
- **Why it matters:** what to know before leaving was spread across route cards, accessibility details and directions. Phase 7 gathers it into three levels, with the detail collapsed.
- **Current evidence:** design rationale. Automated tests check the preview restates the selected route's data, fits at 320–1440 px and passes axe.
- **Unknown:** whether people read it, whether three rows are too many or too few, and whether they find the collapsed detail.
- **Risk if wrong — Medium.**
- **How to validate:** explain-back after Scenario A, *"Before you left, what did Pathway tell you about this journey?"*; note whether the person opened "Arrival details".

### A27. The route-end gap is read as a straight line, not a checked walk
- **Group:** wheelchair users; blind and low-vision people.
- **Why it matters:** "about 30 m" could be read as 30 m of walkable path. Nothing is routed along that gap, and it may cross a road, a kerb or a wall.
- **Current evidence:** design rationale. The wording says "measured in a straight line" and "Pathway can't verify the connection"; unit tests stop it using walking words.
- **Unknown:** whether people notice the gap, and what they think is in it.
- **Risk if wrong — High.**
- **How to validate:** Scenario A explain-back, *"What does Pathway say happens after the route ends?"*; on field walks, record what actually lies between the route end, the map point and the entrance.

### A28. "End of the mapped route" isn't read as arriving
- **Group:** blind and low-vision people; wheelchair users.
- **Why it matters:** an arrival message is where people stop checking. Phase 7 replaced "You may be near the destination" and Valhalla's "You have arrived" with "End of the mapped route… the entrance hasn't been verified".
- **Current evidence:** design rationale; automated tests check no message claims arrival or an entrance.
- **Unknown:** whether the message is understood on a noisy street, and whether people then know what to do.
- **Risk if wrong — High.**
- **How to validate:** accompanied field walks only, never unaccompanied; note what the person does after the message.

### A29. The arrival thresholds announce at a useful moment
- **Group:** blind and low-vision people.
- **Why it matters:** too early and people stop short; too late and the message is useless. The thresholds (80 m, 25 m, GPS ±20 m or better, two new readings 2–30 s apart, 30 s before a position counts as out of date, 45 m to leave) are judgement, not measurement. They were tightened in the pre-merge review (from ±30 m, and one reading within 10 m) to make an early message less likely; that also makes a late or missing one more likely, which only field walks can weigh.
- **Current evidence:** design rationale; unit and browser tests with simulated positions. **No real-device GPS testing.**
- **Risk if wrong — Medium.**
- **How to validate:** the arrival checks in the [device checklist](device-accessibility-checklist.md#arrival-phase-7), then accompanied field walks recording where each message played.

### A30. Arrival details are worth having without entrance data
- **Group:** everyone.
- **Why it matters:** the details mostly say what Pathway doesn't know. That could help people plan, or feel like noise.
- **Current evidence:** design rationale.
- **Risk if wrong — Medium:** remove the section and keep only the one-line arrival row.
- **How to validate:** Scenario A comparison question, *"Did the arrival details change anything you'd do?"*; in interviews, ask how people find entrances today.

### A31. People would rather choose what helps than say who they are (Phase 8)
- **Group:** everyone, especially disabled people who don't identify with a label, or have several needs.
- **Why it matters:** Phase 8 replaced the identity choices ("Wheelchair user", "Blind") with functional checkboxes and shortcuts named by what they do. Some people may find labels quicker.
- **Current evidence:** design rationale only.
- **Unknown:** whether functional choices are understood, whether anyone misses the old shortcuts, and whether seven route checkboxes are too many.
- **Risk if wrong — Medium:** bring back optional identity shortcuts that only tick functional boxes.
- **How to validate:** in a session, ask the person to set Pathway up for their own next journey; note what they look for first and what they say aloud.

### A32. A one-line preference summary is noticed, and explains the suggestion
- **Group:** everyone.
- **Why it matters:** the starting settings (wheelchair-profile routes, mapped lifts) change which route is suggested. The summary and the "is suggested because…" line are the only places that say so.
- **Current evidence:** design rationale; automated tests check the reason is only given when map data supports it.
- **Unknown:** whether people read either line before choosing a route.
- **Risk if wrong — High:** people may think the slower route is always "best".
- **How to validate:** explain-back after Scenario A, *"Why do you think Pathway suggested that route?"*

### A33. "For this journey only" is understood
- **Group:** Ask Pathway users.
- **Why it matters:** needs said in the conversation no longer change saved preferences unless saved. People may expect the opposite, or not notice the choice.
- **Current evidence:** design rationale.
- **Unknown:** whether people expect a stated need to be remembered, and whether they use "Save for future journeys".
- **Risk if wrong — Medium.**
- **How to validate:** in Scenario F, after a need is stated, reload and ask the person what they expect Pathway to remember.

## What would change the product

Findings that would justify redesign, once observed in sessions (not before):
- Any participant reads a wheelchair-profile route or "No stairs recorded" as verified step-free (A2, A11). Change the wording and presentation before anything else.
- Screen-reader users can't complete planning unaided (A4). Fix that before any new feature.
- People name decisive information Pathway doesn't have (A1, A7). Record it as a data need, not a UI change.
- Any participant thinks Ask Pathway knows more than the route cards, or reads "Turned on Avoid stairs" as a promise that the route has no stairs (A20, A22). Change the wording, or remove the feature, before widening it.
- Ask Pathway misreads a need in a way that changes the suggested route without the person noticing (A21). Fix the rule and add a regression test before the next session.
- Any participant reads the route-end gap as a walkable path, or "End of the mapped route" as arriving at a usable entrance (A27, A28). Change the wording, and stop arrival announcements, before the next session.
