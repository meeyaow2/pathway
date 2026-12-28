# Pathway: how the product thinking evolved

*Internal process documentation, kept in this repository. It isn't a published case study. Before anything from it
is used elsewhere, check every claim still holds, and keep the limits section with it.*

**Transparency summary (17 December 2026):** Pathway is a personal design-and-development project. **No formal
research or usability testing with disabled people has been conducted.** There are no participants, user quotes,
research findings, accessibility outcomes or impact measures to report. Everything below about users' needs is an
assumption, and is labelled as one.

## 1. The original observation

> **[To complete in your own words.]** Describe the moment or pattern you noticed that started Pathway: where you were, what you saw, and why it stayed with you. Keep it to what you directly observed. Don't attribute feelings or needs to the people involved unless they told you.

What the repository records is the question the project set out to explore:
*"What if finding a route meant finding a route that works for you, not just the shortest way there?"* The README
framed the problem as conventional maps showing *where* to go without the details someone may need to judge whether a
walk is manageable: stairs, a lift out of service, a slope, an exposed walkway, a difficult crossing.

## 2. Assumptions made during initial development

The first versions (the git history starts on 6 November 2026, with the app already in progress) assumed:

- People with different access needs plan walks the same basic way (start, destination, route), and mainly need **more information per route**.
- Open data (OpenStreetMap) records enough about stairs, lifts and crossings in Singapore to be useful.
- Needs could be expressed as **profiles** (wheelchair, low vision, hearing, older people) that map to route preferences, and people can combine them.
- GPS-based guidance would help people follow a route.
- A "wheelchair" routing profile is a reasonable stand-in for "a route a wheelchair user could take".

Several of these were revised during development (see section 5), and all of them still need testing with people
(see the [assumptions register](../research/assumptions-register.md)).

## 3. Why accessibility became the central design consideration

It started as a feature (accessibility preferences on a route planner) and became the organising principle for three
reasons visible in the work:

1. **The data couldn't support confident claims.** Building the route summary showed how little open data says about lifts, kerbs, slopes or entrances. That made *honesty about uncertainty* a design requirement: confidence labels, an always-visible Unknowns list, no overall accessibility score, and no phrases like "step-free route".
2. **An accessibility product has to be accessible itself.** Search, the route list and guidance had to work by keyboard, by screen reader and without the map. That led to Audio mode, focus-order work and automated WCAG 2.2 AA checks.
3. **The cost of being wrong is asymmetric.** A slightly worse route is an inconvenience; a route presented as step-free that isn't can strand someone. That shaped the safety copy and the conservative "same path" rule.

## 4. Features explored and implemented

| Area | What exists now | Explored and changed or dropped |
|---|---|---|
| Planning | Singapore address-to-address search (Photon, with Nominatim fallback); official MRT stations and exits searchable locally; GPS start; destination-first flow | An optional Google Maps renderer and a server-side OneMap token were tried and removed: keys and short-lived tokens didn't fit a keyless static site. Leaflet was replaced by MapLibre. |
| Comparison | Wheelchair-profile and standard walking routes from Valhalla; one card when both profiles choose the same path, under a strict rule | Phase 4 tightened the "same path" check from sampled points at 15 m to whole-geometry comparison at 3 m with identical counts. |
| Accessibility information | Journey Accessibility Summary with Official / Map data / Report / Unknown labels; plain trade-off line; MRT exit choice from LTA data | No combined accessibility score, by design. |
| Guidance | Approximate GPS progress, off-route warnings, reroute, optional vibration (Android), screen wake lock | Never says it's safe to cross. |
| Non-visual use | Audio mode: map-free single column, large controls, spoken summaries, "Where am I?", Pathway's voice *or* the screen reader | |
| Recovery | "Something changed?": reroute, compare, choose another exit, report, avoid a mapped lift, stairs or crossing | |
| Community data | Local-only demo barrier reports | A shared backend existed earlier and was removed with the move to GitHub Pages ([future-backend.md](../future-backend.md)). |
| Experimental | On-device sign reading (OCR), framed as possibly wrong | |

## 5. Technical and UX improvements by phase

| Phase | Merged | Focus | Notable changes |
|---|---|---|---|
| Before phases | Nov 2026 | Address planner, profiles, GPS preview | Debounced Singapore suggestions; GPS progress and off-route warnings; inclusive profiles. |
| 1 (PR #1) | 27 Nov 2026 | Static, keyless, mobile-first | Moved to GitHub Pages; no credentials in the frontend; purple design system; keyboard fixes. |
| 2 (PR #2) | 27 Nov 2026 | Speed and non-visual use | Faster map loading; Audio mode; on-device sign reader; compact mobile UI; service-worker update handling; reliable deploys. |
| 3 (PR #3) | 27 Nov 2026 | Honest accessibility information | Journey Accessibility Summary; MRT exits from LTA; resilient search; recovery options. |
| 4 (PR #4) | 17 Dec 2026 | One continuous flow | Same path shown once (strict rule); destination-first next step; panel height on phones cut from 2,729 px to 1,245 px; search before map in focus order; pins kept clear of buttons. |
| 5 (this branch) | not merged | Validation | Assumptions register, research plan and materials, device and field checklists, Singapore desk review; five reproducible bugs fixed ([phase-5-evidence.md](../research/phase-5-evidence.md)). |

How it was built: designed and directed by the project owner, with AI-assisted development (Claude Code) from
Phase 1 onwards, as recorded in the commit history.

## 6. Limitations of the prototype

- Route facts come from community-mapped OpenStreetMap data; in the Phase 5 desk review, 10 of 12 Singapore trips recorded no stairs and no lifts at all, which most likely means "not mapped".
- No lift status, step-free exits, kerbs, slopes, entrances, shelter or seating data.
- Routes end where the router meets the mapped walkway, often 15–68 m from the place's map point and never at a known entrance. Since Phase 7 Pathway measures and states that gap ([journey-preview.md](../journey-preview.md)).
- GPS is approximate, and has not been measured in the field.
- Automated accessibility testing only: no real-device screen-reader testing yet.
- **Not validated with disabled people.** It should not be anyone's only guide for independent or safety-critical travel.

## 7. The move towards usability validation

By Phase 4 the prototype did a lot, but every design decision still rested on assumptions. Phase 5 deliberately
added no features. Instead it:

- wrote down 19 assumptions, each with the evidence for it (mostly design rationale only), the risk if it's wrong, and how to test it;
- prepared a small, practical research plan for an independent project: 5–8 moderated planning sessions, then optional accompanied walks, with accessible materials, consent and safety rules;
- prepared a repeatable real-device checklist for VoiceOver, TalkBack, keyboard, zoom and contrast;
- reviewed real Singapore trips against the data, separating what the data says from what is on the ground;
- fixed only problems that could be reproduced, and left everything else as hypotheses.

## 8. What still needs to be learned from people with disabilities

- Which information actually decides whether someone attempts a route, and whether Pathway shows it.
- Whether "wheelchair-profile route", "No stairs recorded" and the confidence labels are understood as intended, or read as promises.
- Whether exit choice without lift data helps or misleads.
- Whether screen-reader and magnifier users can plan independently, and how they want updates delivered.
- Whether recovery options are found and trusted when a plan fails.
- How people with limited mobility weigh distance, time, stairs, rest and shade.
- Whether the amount of information helps or overwhelms, across cognitive and sensory needs.
- What people do today, and whether Pathway would add anything to it.

Until those sessions happen, Pathway is best described as **a carefully built prototype that's ready to be tested**,
not as an accessible navigation product.
