# Session guide: interview and usability tasks

For round 1 moderated sessions (45–60 min). Read [research-plan.md](research-plan.md) first. Choose tasks to fit the
participant: usually the warm-up, **one** of Scenarios A to C that matches their experience, then D, then F and/or E. For alternate participants, run F before their A–C scenario instead (see the research plan); note the order. Don't run
every scenario with everyone. Scenario F (Ask Pathway) is optional; see the [research plan](research-plan.md#method) for order and timing.

**These tasks are simulations at a desk. A participant succeeding at them is not evidence that a route is accessible,
or that Pathway is safe to rely on.**

## Before each session

- Re-check every scenario route on the day. Live map data changes: a start near Orchard MRT → Paragon gave one identical path on both profiles during the Phase 4 checks, and two different paths (one with a lift, one with stairs) in the Phase 5 review shortly afterwards.
- Routes as checked on 17 Dec 2026:

| Scenario | Start → destination (as typed) | What Pathway showed on 17 Dec 2026 |
|---|---|---|
| A, C, D | Orchard MRT Station → Paragon | Two options. Wheelchair profile 1,002 m, 0 stairs and 0 lifts recorded, 2 crossings. Standard 567 m with 2 stair sections. 13 station exits offered. |
| B | Novena MRT → Tan Tock Seng Hospital | One card: both profiles chose the same 972 m path; no stairs, lifts or crossings recorded. Unknowns listed. |
| E (fallback) | Bugis MRT → National Library | One card, 393 m, nothing recorded. |

- Have the live site open yourself to follow along: https://meeyaow2.github.io/pathway/
- Ask the participant to clear Pathway's saved data or use a private window, so earlier settings don't carry over (or note what was set).

## Introduction (3 min, script)

> Thanks for joining. I'm designing Pathway, and I want to learn where it falls short, so please be honest. You won't hurt my feelings, and I'm testing the website, not you.
>
> First I'll ask how you get around today. Then I'll ask you to try a few things on your own [phone/computer]. If something is confusing or you'd give up in real life, saying so is really useful. You can take a break or stop at any time.
>
> [Confirm consent and recording choices.]

## Warm-up interview (10 min)

Ask about practice, not opinions of Pathway. Follow their lead and skip what doesn't apply.

1. Tell me about the last time you went somewhere new in Singapore. How did you plan it?
2. What do you check before you set off? Where do you find that information?
3. What tends to go wrong, or surprise you, on a walk or at a station? What do you do then?
4. *(If relevant)* How do you work out which MRT exit or entrance to use?
5. Which apps, websites or people do you rely on? What do they get right or wrong for you?
6. How much do you trust information about lifts, ramps or crossings from apps? Why?
7. Is there anything about getting around that apps never get right for you?

## Task conventions

- Read each task aloud and give it in writing too (in the chat, or on a card). Don't name controls ("tap Accessibility details"); describe the goal.
- Don't help unless the participant asks, or has been stuck for about 2 minutes. Then give the smallest hint, and record it.
- After each task, ask: *"How easy or difficult was that, from 1 (very difficult) to 7 (very easy)?"* and *"What, if anything, would you need to know before doing this for real?"*
- Use the explain-back questions exactly as written; they test assumptions A2, A5 and A11.

---

## Scenario A — wheelchair or mobility-aid user

**Goal:** plan a trip from an MRT station to a nearby building, and decide whether and how you'd do it.

> *"You're meeting a friend at Paragon on Orchard Road. You'll arrive by MRT at Orchard station. Use Pathway to plan the walk from the station, and decide which way you'd go."*

Then, in turn:
1. *"Is there anything here that tells you which exit to use? Choose the one you'd want."*
2. *"Compare the options Pathway gives you. Which would you take, and why?"*
3. *"Find out what Pathway knows, and doesn't know, about lifts on this trip."*

**Observe:**
- Do they find and use the exit list, and what do they make of "step-free access isn't in open data"?
- Do they open Accessibility details unprompted? Do they notice the confidence labels?
- What do they make of "No stairs recorded" against "2 stair sections"? Does the longer route's distance matter to them?
- Do they look for information that isn't there (kerbs, slopes, lift status), and where?

**Explain-back (A2, A5, A11):**
- *"In your own words, what does Pathway promise about the wheelchair-profile route?"*
- *(Point at "No stairs recorded")* *"What does this tell you?"*
- *(Point at an "Official" item and a "Map data" item)* *"What's the difference between these two? Which would you trust more?"*

**Success:** chooses a route and an exit, and gives reasons. A correct explain-back means describing the wheelchair-profile route as avoiding *recorded* steps, not as checked or step-free.

## Scenario B — blind or low-vision participant (screen reader, magnifier or Audio mode)

**Goal:** plan a trip and understand it without looking at the map.

> *"You have an appointment at Tan Tock Seng Hospital and will arrive at Novena MRT. Plan the walk with Pathway, in whichever way you'd normally use your phone. Then find out what the route is like."*

Then:
1. *"Pathway has a mode meant for people who don't use the map. See if you can find it, and try it."* (Only if they haven't already found Audio mode.)
2. *"Get Pathway to tell you a summary of the route."*
3. *"Start guidance as if you were leaving now, and then stop it."* (At the desk only. GPS position will be wrong; say so.)
4. *"Imagine you mistyped the destination. Change it."* (Error recovery.)

**Observe:**
- Search: does the combobox announce suggestions? Can they choose one with their usual gestures or keys?
- Focus: after choosing places, where does focus go, and do they know where they are?
- Route list: are the route card labels understandable read aloud? Is "both profiles chose the same path" clear?
- Announcements: are any duplicated, missed, too long, or too frequent? Pathway voice or screen reader: which do they prefer?
- Is anything reachable only by sight?

**Explain-back:** *"What do you know about this route now? What don't you know?"*

**Success:** plans the route and hears its summary without sighted help. Record every point where they needed a hint, with the screen-reader output if possible.

## Scenario C — person with limited mobility

**Goal:** choose between walking options based on effort.

> *"You're going from Orchard MRT station to Paragon, and long walks are tiring for you. Use Pathway to choose the way you'd go."*

Then:
1. *"Talk me through the differences between the options you see."*
2. *"Is anything missing that you'd want to know to decide?"* (Seating, shade, shelter, gradient, toilets?)
3. *"Pathway offers some preferences. Set it up the way it would suit you, and see whether anything changes."*

**Observe:**
- Do they weigh 1,002 m with no recorded stairs against 567 m with 2 stair sections? Which matters more to them, and do the times shown mean anything for their pace?
- Do they notice "Your journey preferences" above the routes and use "Change"? Do they understand that needs Pathway "can't check yet" never change routes? (Phase 8: A31, A32.)
- Do they read the trade-off line under the selected route?

**Success:** makes a choice with reasons, and identifies what's missing.

## Scenario D — unexpected barrier (hypothetical, any participant)

**Goal:** find recovery options when the plan stops working. Continue from A, B or C.

> *"Imagine you've just left the station and find the lift you planned to use is out of service, or the path is blocked by construction. What would you do with Pathway, if anything?"*

**Observe:**
- Do they find "Something changed?" without a hint? What do they expect each option to do?
- "Avoid this point": do they understand it only works for a lift, stairs or crossing that's on the map?
- Report a barrier: who do they think will see it? (A18: it's a local demo, only in this browser.)
- Would they use Pathway at this moment at all, or call someone or ask a passer-by? Their answer is the finding.

**Success:** finds at least one relevant option, and can say what it will and won't do.

## Scenario E — general use, no instructions (any participant)

> *"Think of somewhere you actually went recently, or will go soon. Use Pathway to plan that trip, however you like."*

(If they'd rather not share real places, use Bugis MRT → National Library.)

**Observe:**
- What do they fill in first, the start or the destination? Do they find "Use my current location"?
- Does search find their places? Note every query and the result picked (A17).
- Which features do they discover naturally, and which do they ignore?
- Signs of overload: hesitation, scrolling back and forth, re-reading, or ignoring whole sections (A10).

## Scenario F — Ask Pathway (optional, any participant)

**Goal:** find out whether people can plan and ask about a route in their own words, whether they understand what the conversation changed and what it knows, and whether they'd use it instead of the planner. Tests A20–A25.

**Before you start:**
- Clear Pathway's saved data (or use a private window), so settings from earlier tasks don't carry over. Note anything left on.
- Don't suggest wording. The examples on screen are part of the product; whether people use them is a finding. Don't say "chat", "AI" or "assistant"; call it "the Ask tab" only if they can't find it after about a minute.
- Ask them to use a place they're comfortable sharing, not their home address.
- If F comes first, suggest the trip from the A–C scenario you'll run next.

> *"There's another way to plan in Pathway, called Ask. Use it to plan a trip of your choice, or the trip from the next/previous task, and tell it anything about how you get around that you'd want it to know."*

Then, in turn:
1. *"Is there anything you'd want to ask about the route? Ask Pathway, the way you'd normally ask."*
2. *"Imagine you've changed your mind about one of the things you told it. Change it."*
3. **Explain-back** (use exactly as written):
   - *"What did Pathway change when you told it about your needs?"* (A22)
   - *"What do you think Ask knows about this route that the planner doesn't?"* (A20)
   - *"How do you think it works out its answers?"* (A20)
4. *"Next time, would you use this, the planner, or neither? Why?"* (A23)

**Observe and record:**
- Every message, verbatim, and what Pathway did: understood as meant, misread, asked to clarify, or not understood (A21). Put personal places in brackets as placeholders.
- After a question or a "can't help" reply: did they answer, rephrase, switch to the planner, or stop? (A25)
- Do they notice the settings line and the note at the end of the reply? Do they choose a route card, or go back to the map?
- Effort: typing, corrections, dictation, scrolling to see the reply (A23, A24).
- **Screen-reader and magnifier users:** is each reply read once? Can they find and choose a route card? Does the keyboard hide the message field or the latest reply? Note the screen reader's output where you can (A24).
- Any sign they think it knows more than the route cards, or that a setting made the route stair-free. **One instance is enough to act on** (A20, A22).

**Success:** plans a route or gets an answer they wanted, and describes accurately what Pathway changed and what it knows.

## Wrap-up (5–10 min)

1. *"What, if anything, would make you use something like Pathway?"*
2. *"What would stop you?"*
3. *"Was anything misleading, or something you think could get someone into trouble?"*
4. *"If you could change one thing, what would it be?"*
5. *"Is there anything I should have asked, but didn't?"*

Thank them, confirm the thank-you payment, and remind them: *"Please don't rely on Pathway as your only guide when travelling."*

## After the session

Complete the [observation notes](templates/observation-notes.md) within 24 hours. Note anything that happened because of the test setup (for example GPS at a desk, or a screen-share delay) so it isn't mistaken for a product problem.
