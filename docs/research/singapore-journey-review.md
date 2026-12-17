# Singapore journey review and field-testing checklist

## Part 1 — desk review (17 December 2026)

**What this is:** a review of what Pathway's data sources returned for a small set of public Singapore trips, using
the same code and services the live site uses: Photon search, the bundled LTA exit data, and Valhalla routing on
OpenStreetMap.
**What this is not:** a physical check. **No on-site verification has been done.** Statements about what is on the
ground below are marked *to verify on site*.

Scripts: the same provider and access modules as the site, run from Node, and from a browser against the production
site. Requests were spaced at least 1.1 s apart, as the volunteer-run services ask.

### MRT exit data

| | |
|---|---|
| Source | LTA MRT Station Exit (GeoJSON), data.gov.sg, Singapore Open Data Licence v1.0 |
| Dataset updated | 16 Oct 2026 (bundled snapshot retrieved 27 Nov 2026) |
| Coverage | 188 stations (147 MRT, 41 LRT), 613 exits. Median 2 exits per station; Orchard has 13. |
| Fields | Station, exit name, latitude, longitude. **No lift, ramp, step-free or opening-hours fields.** |
| Single-exit entries | Bangkit, Fajar, Fernvale, Jelapang, Keat Hong, Pending, Petir, Phoenix, Segar and Senja LRT; Cashew, Haw Par Villa, Labrador Park, Pasir Panjang and Simei MRT, among others. Some MRT stations listed with one exit may have more on the ground: *to verify against LTA and operator station maps*. |

**Implication:** Pathway can say *where* an exit is, but never *whether* it's the step-free one. The exit list says
so. Assumption A3 (exit choice is useful anyway) is untested.

### Search quality (live Photon plus local station search)

| Query | Top result(s) | Assessment |
|---|---|---|
| ION Orchard | *Before the Phase 5 fix:* Orchard MRT Station, Orchard Boulevard MRT Station, then ION Orchard | **Bug (fixed):** "ion" matched inside "Stat-ion". Choosing the first result from Orchard MRT gave "Start and destination are the same place." |
| Paragon | Paragon, 290 Orchard Road | Correct. |
| Tan Tock Seng Hospital | Tan Tock Seng Hospital, 11 Jalan Tan Tock Seng | Correct; related buildings follow. |
| Singapore General Hospital | Three entries, all "Singapore General Hospital", on different roads | Ambiguous: three points with the same name and no way to tell which is the main or accessible entrance. |
| Jurong Point | Jurong Point, 1 Jurong West Central 2 | Correct. |
| Bedok Polyclinic | Bedok Polyclinic, 212 Bedok North Street 1 | Correct. |
| Changi Airport Terminal 3 | Three "Changi Airport Terminal 3" points (basement drive, departure drive…) | Ambiguous, as above. |
| Tampines Hub | "Tampines Hub Running Track" first, "Our Tampines Hub" second | Ranking problem in Photon: a facility ranks above the building. |
| National Library Building | National Library, 100 Victoria Street | Correct. |
| VivoCity | VivoCity, 1 Harbourfront Avenue | Correct; duplicates follow. |
| 238859, 560123 (postal codes) | "Postal code …" with the right area | Correct, but the point is the postal-code location, not an entrance. |
| Somerset exit B | Somerset MRT Station, Exit B (LTA) | Correct; official exit first. |
| Bishan MRT | Bishan MRT Station (5 exits) | Correct. |

### Route geometry, recorded features and destination placement

"Start gap" and "end gap" are the straight-line distances between the chosen place and where the computed walking
route actually starts or ends. The router snaps each point to the nearest walkable way.

| Trip | Gap (start / end) | Wheelchair profile | Standard | Same path? |
|---|---|---|---|---|
| Orchard MRT Station → Paragon | 29 m / 45 m | 1,002 m · 0 stairs · 0 lifts · 2 crossings | 567 m · **2 stair sections** | No: two cards |
| Novena MRT → Tan Tock Seng Hospital | 3 m / 17 m | 972 m · nothing recorded | identical | Yes: one card |
| Outram Park MRT → Singapore General Hospital | 5 m / 3 m | 754 m · nothing recorded | identical | Yes |
| Boon Lay MRT → Jurong Point | 6 m / 43 m | 188 m · nothing recorded | identical | Yes |
| Bedok MRT → Bedok Polyclinic | 6 m / 43 m | 505 m · nothing recorded | identical | Yes |
| Tampines MRT → "Tampines Hub" (top result: the running track) | 12 m / 68 m | 834 m · 1 crossing | identical | Yes |
| HarbourFront MRT → VivoCity | 13 m / 25 m | 553 m · nothing recorded | identical | Yes |
| Bugis MRT → National Library | 2 m / 39 m | 393 m · nothing recorded | identical | Yes |
| City Hall MRT → Raffles City | 2 m / 5 m | 415 m · 1 crossing | identical | Yes |
| Dhoby Ghaut MRT → Plaza Singapura | 14 m / 35 m | 227 m · nothing recorded | identical | Yes |
| Bugis MRT → Bugis Junction | 2 m / 4 m | 245 m · nothing recorded | identical | Yes |
| GPS near Orchard MRT (1.3045, 103.8320) → Paragon | — | 545 m · **1 lift** | 544 m · **1 stair section** | No |

**Observations (desk only):**
1. **"Nothing recorded" is the norm.** 10 of 12 trips recorded no stairs and no lifts on either profile, including trips that involve leaving a station. This probably means the data doesn't record them, not that they don't exist (*to verify on site*). It's why "No stairs recorded" must never read as "no stairs" (assumption A11).
2. **Routes end short of the building.** End gaps of 17–68 m were common. The final stretch to an entrance, often the hardest part, isn't routed, and Pathway doesn't know where the accessible entrance is (A12). The Journey Accessibility Summary says "Ends at the address point, not a specific entrance."
3. **Indoor and underground links may be missing.** City Hall MRT → Raffles City (415 m), Dhoby Ghaut → Plaza Singapura (227 m) and Bugis → Bugis Junction (245 m) are routed along streets. These malls are generally understood to have direct connections from the station, which are often the lift route. *To verify on site:* whether a shorter indoor step-free connection exists, and whether it's in OpenStreetMap.
4. **The data changes.** With the same start and destination coordinates (1.3045, 103.8320 → 1.3035, 103.8355), the Phase 4 checks shortly before this review got one identical 596 m path on both profiles. In this review they got two: 510 m with a lift, and 509 m with a stair section. Any scenario or claim about a specific route needs re-checking before it is used.
5. **Ambiguous places.** Hospitals and the airport return several same-named points. Choosing the "wrong" one can change the route and arrival point substantially.

### GPS accuracy

**Not measured.** GPS can't be evaluated from a desk. Pathway shows the reported accuracy (for example "±12 m")
and uses it in guidance. In dense high-rise areas such as Orchard Road, phone GPS is commonly worse than in open
areas. This is the main reason guidance must never be the only aid (A13). Field walks below record accuracy at
checkpoints.

## Part 2 — field-testing checklist

For future walks by the designer, or accompanied walks with consenting participants (round 2 of the
[research plan](research-plan.md)). A walk verifies **only that route, on that day**.

### Safety protocol (all walks)

- [ ] Never rely on Pathway alone. Participants use their usual aids and methods, and Pathway runs alongside for comparison.
- [ ] Choose routes the participant already knows, or short routes the designer has walked first. Avoid busy road crossings without signals, construction zones and long distances.
- [ ] A companion walks with the participant; agree beforehand how and when they'll help.
- [ ] Check the weather: avoid midday heat and thunderstorms (lightning risk alerts). Carry water. Agree a shaded rest point.
- [ ] Stopping rules: stop at the participant's request, at any safety concern, or if the route turns out to be unsafe. The task is not "completing the route".
- [ ] Phone charged; the companion has the participant's preferred emergency contact, if they chose to share it.
- [ ] Don't photograph people. Photograph infrastructure only, and avoid capturing faces.

### Before the walk

- [ ] Note the date, time, weather, device, OS, browser and Pathway build.
- [ ] In Pathway, plan the route, and save a screenshot or note of each option: distance, recorded stairs, lifts, crossings, unknowns, and start and end gaps.
- [ ] Note the exit chosen and what the LTA data says about its location.

### At the start (station exit)

- [ ] Is the exit where the LTA point puts it? Record the distance off, roughly.
- [ ] Is there a lift at or near this exit? Is it working? Is it signposted from the platform or concourse?
- [ ] Are there stairs or escalators between the platform and this exit that the route doesn't show?

### Along the route (every ~50 m and at each feature)

| Check | Record |
|---|---|
| Each **recorded** stair section, lift, escalator and crossing | Present? Where? Matches the map? |
| **Unrecorded** barriers | Steps, kerbs without ramps, steep slopes, narrow or blocked paths, construction, broken surfaces, bollards, gates. |
| Crossings | Signalised? Audible or tactile signal? Kerb ramp on both sides? Tactile paving? |
| Shelter and shade | Covered linkway? Long exposed stretches? |
| Rest points | Seating, and how far apart. |
| GPS | Reported accuracy and Pathway's "progress" at checkpoints; any false "possibly off route" warnings; instructions that came late or early. |
| Audio or announcements (if used) | Was each update understandable outdoors, with traffic noise? |

### At the destination

- [ ] Where is the main entrance, and where is the step-free entrance, relative to Pathway's pin and the route's end point? Record the distance.
- [ ] What's between the route's end and the entrance (doors, ramps, kerbs, driveways)?
- [ ] Did the arrival announcement or screen make sense?

### After the walk

- [ ] Compare the record with what Pathway showed. List each mismatch as *missing in data*, *wrong in data* or *Pathway presentation issue*.
- [ ] Consider contributing verified corrections to OpenStreetMap, following its guidelines (observed on site only; no copying from other maps). Record what was contributed, and don't treat it as Pathway verification.
- [ ] Update the [assumptions register](assumptions-register.md) (A11, A12 and A13) with what this one walk shows, and what it doesn't.

### Field record template

| Field | |
|---|---|
| Date, time, weather | |
| Route (start → end), profile chosen | |
| Walkers (codes), aids used | |
| Pathway build, device, OS | |
| Recorded features confirmed | |
| Recorded features not found | |
| Unrecorded barriers found (with location) | |
| Entrance vs pin vs route end | |
| GPS accuracy range and warnings | |
| Stopped early? Why? | |
| Data corrections contributed | |
