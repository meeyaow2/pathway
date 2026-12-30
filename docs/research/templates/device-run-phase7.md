# Device test run: Journey Preview and arrival (Phase 7)

A blank record for one real-device run of the [Arrival (Phase 7) checks](../device-accessibility-checklist.md#arrival-phase-7).
Copy it per run, for example to `docs/research/device-runs/2027-01-10-iphone13-voiceover.md`, and fill it in as you
go. To get the branch onto a phone, see the [phone preview guide](../../phone-preview.md).

- Mark each check **Pass**, **Partial**, **Fail** or **Not tested**. Never mark something Pass that you didn't do.
- Write what actually happened, not what you think it means. Interpretation goes under *Usability observations*.
- **AR5–AR7 need a real walk to the end of the route. Do them accompanied, never alone, and never as a test of
  whether the route is safe.**
- **Privacy:** screenshots and GPS notes from a walk can show where you were. Before committing a filled-in copy to
  this public repository, crop or blur anything that shows your home or another person, and leave out anything you
  wouldn't publish. Keep notes about other people's travel needs out of it entirely (see the
  [observation notes](observation-notes.md) for participant sessions).

## Run details

| | |
|---|---|
| Test date | |
| Tester (and companion, for the walk) | |
| Device model | |
| Operating system and version | |
| Browser and version | |
| Screen reader or other assistive technology, and settings | (e.g. VoiceOver at 60 % speech rate, Larger Text at the 3rd largest step; or "none") |
| Pathway mode | (planner / Audio mode / both) |
| Tested commit SHA | (the commit you served; `git rev-parse --short HEAD`) |
| How it was served | (e.g. temporary HTTPS tunnel from a computer; local USB port forwarding) |
| Network on the phone | (Wi-Fi / 4G / 5G) |
| Route tested | (e.g. Orchard MRT Station → Paragon; profile chosen) |
| Walk conditions | (open street / tall buildings / covered walkway / underpass; weather; time of day) |

## Results

For AR5–AR6b, read GPS accuracy from the guidance panel ("GPS accuracy: ±… m") and estimate how far you really were
from the end of the mapped route (the end of the purple line) and from the entrance you used. Estimates are fine: say
how you estimated (paces, a map, a landmark).

### AR1. Find "Before you go"

| | |
|---|---|
| Result | |
| Expected behaviour | The heading is reachable by heading navigation; the trip, route, recorded facts, arrival and unknowns are read in order; each confidence label is read with its row. |
| Actual behaviour observed | |
| Screenshots or recordings | |

### AR2. Choose "Read aloud"

| | |
|---|---|
| Result | |
| Expected behaviour | The preview is spoken once, by one voice (Pathway's or the screen reader's, not both), and says the entrance isn't verified. Nothing long is spoken before you ask. |
| Actual behaviour observed | |
| Screenshots or recordings | |

### AR3. Open "Arrival details, directions and sources"

| | |
|---|---|
| Result | |
| Expected behaviour | The expanded state is announced; Destination, map point, Route ends, Entrance and Sources are read as label and value. |
| Actual behaviour observed | |
| Screenshots or recordings | |

### AR4. In Ask, send "Where does this route end?" and "Have I reached my destination?"

| | |
|---|---|
| Result | |
| Expected behaviour | The first gives the same gap as the preview; the second says guidance isn't running and doesn't claim arrival. |
| Actual behaviour observed | |
| Screenshots or recordings | |

### AR5. Start guidance and walk towards the end of the route

| | |
|---|---|
| Result | |
| Expected behaviour | "You appear to be about … from the end of the mapped route…" plays once, at roughly 80 m. With GPS worse than ±20 m it gives no distance. |
| Actual behaviour observed | (what was said, and when) |
| GPS accuracy when it played | ± m |
| Approximate distance from the route end when it played | m (how estimated: ) |
| Screenshots or recordings | |

### AR6. Reach the end of the route

| | |
|---|---|
| Result | |
| Expected behaviour | "You appear to be near the end of the mapped route…" plays once, and only with GPS ±20 m or better. It says the entrance hasn't been verified. |
| Actual behaviour observed | |
| Was "appear" understood as uncertain? | |
| GPS accuracy when it played | ± m |
| Approximate distance from the route end when it played | m (how estimated: ) |
| Approximate distance from the entrance you used | m |
| Screenshots or recordings | |

### AR6a. Stand still near the end for a minute, then walk 60 m away and back

| | |
|---|---|
| Result | |
| Expected behaviour | No second announcement. The badge doesn't flicker between APPROACHING ROUTE END and NEAR ROUTE END. |
| Actual behaviour observed | |
| GPS accuracy range seen | ± m to ± m |
| Screenshots or recordings | |

### AR6b. Lose signal near the end for over 30 seconds

| | |
|---|---|
| Result | |
| Expected behaviour | The panel shows WAITING FOR GPS and says the position may be out of date; nothing says you're near the end until GPS returns. Afterwards, "near the end" isn't announced a second time. |
| Where the signal was lost | (underpass, covered walkway…) |
| Actual behaviour observed | |
| Screenshots or recordings | |

### AR7. Choose "Arrival details" in the guidance panel

| | |
|---|---|
| Result | |
| Expected behaviour | Focus moves to the Arrival details heading. |
| Actual behaviour observed | |
| Screenshots or recordings | |

## Issues discovered

One row per issue. File each Fail or Partial as a GitHub issue with the device, assistive technology, steps and output,
and link it here.

| # | Check | What happened | Expected | Severity (see [findings synthesis](findings-synthesis.md)) | Issue link |
|---|---|---|---|---|---|
| | | | | | |

## Overall usability observations

Observations first, then what you think they mean. Note anything confusing, slow, too long, repeated or missing, even
if every check passed.

-

## Not tested in this run, and why

-
