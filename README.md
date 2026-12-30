# Pathway

**Move through Singapore, your way.**

[Explore Pathway](https://meeyaow2.github.io/pathway/) · [Accessibility & data sources](docs/accessibility-data-sources.md)

Pathway is a mobile-first journey-planning project exploring one question: **What if finding a route meant finding a route that works for you—not just the shortest way there?**

## Why Pathway?

Getting from one address to another is not the same experience for everyone. A short walk might involve stairs, an out-of-service lift, a steep slope, an exposed walkway, or a crossing that is difficult to navigate. Conventional maps can show where to go, but they don't always communicate the accessibility details someone needs to decide whether a journey is manageable.

Pathway explores a more inclusive approach to wayfinding in Singapore: starting with individual needs, making route information easier to understand, and being clear about the difference between **known, community-mapped, and unverified** accessibility information.

## Who is it for?

Pathway is designed with a broad range of people in mind, including wheelchair users, people with limited mobility, blind and low-vision users, Deaf and hard-of-hearing users, older people, and anyone who benefits from simpler directions, fewer obstacles, or more opportunities to rest.

**No one has to choose just one disability category.** People can combine preferences that make sense for their journey.

## What can you explore?

- **Singapore address-to-address planning.** Search for addresses, postal codes, buildings, and landmarks; choose a start and destination; or use your current GPS location.
- **Compare walking options.** View a standard walking route alongside a wheelchair-profile route designed to avoid steps that are recorded in OpenStreetMap data. Both are computed, not independently verified. When both profiles choose the same path, Pathway shows one route and says so, instead of implying a choice that doesn't exist.
- **One flow, shown as it becomes relevant.** Start with the destination and Pathway asks for a start next, offering your current location. Guidance controls appear when guidance starts, directions and fine-grained preferences are one tap away, and Audio mode keeps everything expanded.
- **Journey Accessibility Summary.** Every route shows what map data records, from stairs and lifts to road crossings, roads without a footway, underground or indoor sections and unpaved surfaces. Each item carries a confidence label (*Official*, *Map data*, *Report* or *Unknown*), and a plain trade-off line compares the routes. Unknowns such as lift status, kerbs, slopes, covered linkways and seating are listed, never hidden. There's no made-up accessibility score.
- **Before you go.** A short Journey Preview gathers the trip, the selected route, what map data records, where the route really ends and what isn't known, with arrival details, directions and sources one tap away. If the route ends 30 m from a building's map point, Pathway says so, calls it a straight line, and says the entrance isn't verified. Guidance announces "the end of the mapped route", only with good GPS, and never claims you've reached an entrance.
- **Choose an MRT exit.** Official LTA exit locations let you start or end at a specific exit. Each station shows the current choice (the station centre unless you change it) and a "Change exit" button. Which exits have lifts isn't in open data, and Pathway says so.
- **Search that keeps working.** Official MRT stations are always searchable. Suggestions back off when the search service is busy, and an explicit search falls back to OpenStreetMap Nominatim.
- **When something changes.** Reroute from your position, compare options, choose another exit, report a barrier, or **avoid a specific lift, stairs or crossing** and get routes around it.
- **Understand the journey.** See estimated walking times, distances, route geometry, and directions, with available map observations about stairs, lifts, and crossings.
- **Your preferences.** Say what would make your journey easier (fewer recorded stairs, mapped lifts, shorter walking, fewer crossings, larger text, spoken updates and more), with optional shortcuts named by what they do. A one-line summary sits above the routes, and each suggestion says which preference it meets, using map-data figures. Preferences are saved only in your browser and choose between the routes Pathway calculates; they never make a route verified. Needs said to Ask Pathway apply to that journey unless you save them.
- **Plan and follow a journey without the map.** *Audio mode* is built for blind and low-vision people. It hides the map, uses one readable column with large Start, Pause, Repeat and Stop controls, and reads concise updates:
  - route comparisons and upcoming instructions
  - distance to the end of the mapped route, GPS accuracy, possible off-route, and a cautious end-of-route message
  - **Where am I?** (an approximate nearby place)

  Updates come either from Pathway's own voice or through your screen reader, never both at once. Pathway's voice uses the English voices already on your device: choose one (Singapore English first where available), set the speed and preview it. No voice service, download or account is involved. Crossings, stairs and lifts are described with their uncertainty. Pathway never says it's safe to cross.
- **Try GPS journey guidance.** Approximate progress, the current step, off-route warnings, rerouting, and optional vibration cues on Android.
- **Experimental: read a sign.** Take a photo of printed text, such as an exit sign or building name, and Pathway reads it **on your device**. Photos are never uploaded or saved, and the result is presented as a possibly-wrong interpretation. It doesn't detect obstacles, vehicles or crossings.
- **Experimental: Ask Pathway.** Type your journey and needs in one message, such as *“Orchard MRT to Paragon, I can’t walk far”*, or ask *“Which route is better?”*, *“Is it step-free?”* or *“I can’t take this staircase”*. Ask Pathway fills in the planner, shows the same route cards, and says what each setting really changes and what the data can’t tell. It follows a fixed set of rules and **isn’t an AI model**. It only words what the route data already says, asks when a request is unclear, says when it can’t help and why, and asks before replacing a route. The search fields, map and Audio Mode work as before.
- **Explore community reporting.** Create a test barrier report in your browser to see how community observations might support better accessibility information in the future. These demo reports are not shared or verified.

## Accessibility is more than one feature

Pathway's long-term vision includes better information about accessible ramps and entrances, lift status, kerbs, slopes, sheltered connections, rest stops, and safer crossings. These are **not currently verified route features**. Where reliable data is missing, Pathway should say so instead of implying that an option is safe.

Accessibility also guides the product interface: a mobile-first layout, descriptive controls, keyboard interaction, readable information hierarchy, and multiple ways of receiving journey updates. Automated checks are a starting point, not a replacement for real testing with people with disabilities or assistive technologies.

## A purple identity, with purpose

Pathway uses purple as part of an identity centred on inclusion, dignity, and individual choice. The interface combines this with clear labels, icons, and contrast-aware components—because colour should never be the only way important route information is conveyed.

## Important: prototype and safety

**Pathway is a personal design-and-development project, not a certified accessible navigation service.**

Routes use community-contributed OpenStreetMap data and public routing services. Coverage may be incomplete or outdated. A *wheelchair-profile* route is **not proof** of a continuous step-free journey, a working lift, a suitable kerb or ramp, or a safe crossing. GPS is approximate and does not detect obstacles. Pathway should not be used as a person's only source of guidance for independent or safety-critical travel.

Pathway was designed from personal observation, desk research and assumptions about access needs. **It hasn't been validated through research or usability testing with disabled people.** The assumptions behind the design, and the plan for testing them with disabled people and on real devices, are in [docs/research](docs/research/README.md). No sessions have taken place yet.

This project is intended to demonstrate the opportunities—and responsibilities—of designing more inclusive digital experiences.

## Built with

Pathway is a lightweight static website hosted on GitHub Pages. It uses MapLibre GL JS with Singapore's OneMap basemap (default, fastest in Singapore) or OpenFreeMap, Photon for OpenStreetMap-based location search, Valhalla for walking-route calculations, browser capabilities for GPS, speech, vibration and screen wake lock, and on-device Tesseract text recognition for the experimental sign reader. Service availability, rate limits, data coverage, and third-party terms apply.

The website does not require an account. Saved journeys and simulated barrier reports are stored locally in the visitor's browser, not shared with other visitors.

## For developers

The website source lives in [`public/`](public/), with design and research notes in [`docs/`](docs/).

| Resource | Description |
|---|---|
| [Design system](docs/design-system.md) | Purple palette, accessible components, and interaction guidelines |
| [Accessibility data research](docs/accessibility-data-sources.md) | Potential Singapore sources, limitations, and data gaps |
| [Audio mode and nonvisual planning](docs/audio-navigation.md) | How audio guidance works, what is spoken and when, and testing status |
| [Map performance](docs/performance.md) | Root cause of slow map loading, before/after measurements, third-party limits |
| [Visual assistance research](docs/visual-assistance.md) | Camera, OCR and AI options, privacy rules, and the experimental sign reader |
| [Journey accessibility](docs/journey-accessibility.md) | Journey Accessibility Summary, confidence labels, station exits, search reliability, recovery, scenario testing |
| [Deployment](docs/deployment.md) | GitHub Pages workflow, the artifact failure root cause, service-worker updates |
| [Product experience audit](docs/product-experience.md) | Phase 4 audit, five priorities, before/after, scenarios, assumptions to test, data gaps |
| [Usability validation (Phase 5)](docs/research/README.md) | Assumptions register, research plan, participant materials, device and field checklists, Singapore data review, evidence audit |
| [Phone preview](docs/phone-preview.md) | Testing an unmerged branch on a phone: the hosted `/phase7-preview/` and `/phase8-preview/` folders (how they're kept apart from the live site, updated and removed), or a temporary HTTPS tunnel |
| [Journey Preview and arrival](docs/journey-preview.md) | Phase 7: "Before you go", where routes really end, arrival states, entrance-data limits, tests |
| [Personalised planning (Phase 8)](docs/personalised-planning.md) | Saved journey preferences, what each one really does, storage and migration, exits, suggestions and comparison, measurements |
| [Ask Pathway](docs/ask-pathway.md) | The experimental rule-based conversation: what it understands, limits, accessibility design, testing |
| [Phase 6 feasibility](docs/research/phase-6-feasibility.md) | Audit, OpenAI API feasibility, costs and security, future AI architecture, voice input |
| [OneMap Barrier-Free Access routing](docs/research/onemap-bfa.md) | What SLA's BFA routing offers, access and licensing, and a proposed integration |
| [Process write-up](docs/process/pathway-process.md) | Internal notes on how the product thinking evolved, and its limits |
| [Future backend](docs/future-backend.md) | What a production-ready data and moderation architecture would require |

### Run locally

```bash
node tests/serve.js
```

Open http://127.0.0.1:8765/pathway/. This mimics GitHub Pages: it serves under the `/pathway/` path with gzip compression and the same cache lifetime.

Any static server also works, for example `python3 -m http.server 8765 -d public`. Add `?mode=audio` to open audio mode directly. To open a branch on a phone (GPS needs HTTPS), see [Phone preview](docs/phone-preview.md).

### Run tests

Unit tests (no network, no dependencies):

```bash
node --test tests/*.test.js
```

End-to-end browser test, with a local site running (it includes the Ask Pathway scenarios A–G and layout checks). It needs Playwright. Routing is live; search uses recorded Photon-format responses unless you set `LIVE_SEARCH=1`:

```bash
node tests/e2e.js
```

Journey Preview and arrival browser test (Phase 7 scenarios A–G, layouts from 320 to 1440 px, keyboard; optional `AXE_PATH`):

```bash
node tests/e2e-arrival.js
```

Journey preferences and progressive disclosure test (Phase 8 scenarios A–J, privacy, six widths; optional `AXE_PATH`):

```bash
node tests/e2e-prefs.js
```

Ask Pathway conversation layout test (who's speaking, the composer never covering a reply, scrolling, a simulated on-screen keyboard, large text, high contrast, Audio mode and keyboard use, from 320 to 1440 px; optional `AXE_PATH`):

```bash
node tests/e2e-chat.js
```

Audio Mode voice test (a fake speech engine with a realistic voice list: voices loading late, choosing and saving a voice and speed, Preview, Stop speaking, a saved voice that disappears, rapid messages, a route change while speaking; optional `AXE_PATH`):

```bash
node tests/e2e-voice.js
```

Service-worker upgrade test (needs Playwright, no network): checks that a new deploy replaces the previous one even while the browser's 10-minute HTTP cache still holds the old files:

```bash
node tests/sw-upgrade.js
```

Ask Pathway compared with the planner for the same task (taps, typing and time to routes, on an emulated phone):

```bash
node tests/ask-compare.js
```

Performance benchmark (simulated slow phone and network):

```bash
node tests/perf.js
```

To test the published site instead, set `PATHWAY_URL`:

```bash
PATHWAY_URL=https://meeyaow2.github.io/pathway/ node tests/e2e.js
```

### GitHub Pages publishing

The GitHub Actions workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes **only the `public/` directory** on pushes to `main`, stamping the commit ID into the service worker so returning visitors get the new version. In repository **Settings → Pages → Build and deployment → Source**, select **GitHub Actions** for the canonical URL to serve the application directly.

A root `index.html` redirect is also included as a fallback for repositories still configured to publish the `main` branch root. It sends visitors to `/pathway/public/` until GitHub Actions publishing is enabled.

**Made as an exploration of more inclusive navigation in Singapore.**
