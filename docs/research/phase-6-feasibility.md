# Phase 6 feasibility: conversation, AI and voice

Written December 2026, before and during Phase 6. Covers:

1. the audit of `main` that shaped [Ask Pathway](../ask-pathway.md)
2. whether the OpenAI API could power a future version, and at what cost and risk
3. a tool architecture that maps onto Pathway's real functions
4. voice input

The OneMap Barrier-Free Access research is in [onemap-bfa.md](onemap-bfa.md).

**Nothing in this repository calls an AI service, and no API key exists for one.** Adding one needs the project owner's approval, a server and a budget.

## 1. Audit of `main` (Phase 5 merge, `9ad1223`)

| Area | Finding | Effect on Phase 6 |
|---|---|---|
| Hosting | Static GitHub Pages site. CSP `script-src 'self'`; `connect-src` lists only the map, search and routing hosts. No server. | A conversation has to run in the browser. An AI model can't be called without exposing a key, so it's out of scope for now. |
| Planner logic | Lives in `app.js` (`selectPlace`, `planRoutes`, `recommendIndex`, `loadSummaries`, `renderAvoid`, `whereAmI`). Route facts come from `access.js` (`summarise`, `compare`, `CONFIDENCE`). | A conversation can reuse these directly instead of computing anything new. Phase 6 refactored three of them so they can be called without the UI: `useCurrentLocation`, `avoidStep` and `planRoutes({quiet})`. |
| Data | OpenStreetMap through Valhalla (two profiles), LTA exit locations, recorded Photon responses for tests. No live lift status, kerbs, slopes or shelter data. | Every reply must stay inside this data and say what's unknown. |
| Accessibility | Polite and assertive live regions with a `speaker` that announces to either Pathway's voice or the screen reader, never both. Audio Mode is a single-column layout. | Replies reuse the same announcer, so typed replies are announced once. |
| Bug found | "Where am I?" result only went to speech. People with speech off, and Deaf users, got nothing on screen. | Fixed: the result is now also written to the visible status line. |
| Tests | Unit tests and a Playwright suite with axe-core; routing is live, search recorded. | Extended with the Ask scenarios A–G and five layouts. |

**Feasibility verdict:** a deterministic, rule-based conversation over the existing planner is feasible now, with no new services. An AI model isn't feasible on GitHub Pages without a server. Voice input isn't worth adding until on-device recognition is widely available (see [Voice](#voice)).

## 2. OpenAI API feasibility

Facts below come from OpenAI's official documentation, read on 18 December 2026:

- [Pricing](https://developers.openai.com/api/docs/pricing)
- [Data controls](https://developers.openai.com/api/docs/guides/your-data)
- [Function calling](https://developers.openai.com/api/docs/guides/function-calling)

Prices and models change often; check again before any decision.

### What it would add

- Understanding of looser, longer or multi-part requests ("I'm at Orchard with my mum who uses a walker, we want to get to Paragon without stairs and grab lunch").
- Better phrasing in replies, adapted to the person's words.

It would **not** add any route facts. Pathway's data stays the same, and the model must only describe what the tools return.

### Pricing (official, standard tier, per 1 million tokens)

| Model | Input | Cached input | Output |
|---|---|---|---|
| gpt-6-luna | $0.10 | $0.01 | $0.50 |
| gpt-5.4-nano | $0.20 | $0.02 | $1.25 |
| gpt-5.6-luna | $0.20 | $0.02 | $1.20 |
| gpt-5.4-mini | $0.75 | $0.075 | $4.50 |
| gpt-6.1-terra | $1.00 | $0.05 | $5.00 |

Regional processing (data residency) adds 10% for models released on or after 5 March 2026.

### Cost estimate (an assumption, not a measurement)

Assume one user message needs two model calls (one to pick tools, one to word the reply). Each call carries about 4,000 input tokens: the system prompt, tool definitions, a short history and the route snapshot. Each reply is about 400 output tokens. That's roughly 8,000 input and 400 output tokens per message.

| Model | Per message | 1,000 messages | 10,000 messages |
|---|---|---|---|
| gpt-6-luna | about $0.001 | about $1 | about $10 |
| gpt-5.4-mini | about $0.008 | about $8 | about $80 |
| gpt-6.1-terra | about $0.010 | about $10 | about $100 |

Cached input (the system prompt and tool definitions repeat every call) would lower these. Abuse, such as scripted requests to a public endpoint, would raise them, which is why rate limits and a hard monthly cap are required. The server's hosting cost isn't included.

### Privacy and retention

- **Training.** "As of March 1, 2023, data sent to the OpenAI API is not used to train or improve OpenAI models (unless you explicitly opt in…)."
- **Abuse monitoring.** Logs "may contain certain customer content, such as prompts and responses". They're "retained for up to 30 days" by default, for all API features.
- **Responses API.** It "has a 30 day Application State retention period by default, or when the `store` parameter is set to `true`". Pathway should always send `store: false`.
- **Zero Data Retention and Modified Abuse Monitoring** exclude content from those logs, but are "subject to prior approval" by OpenAI.

What this means for Pathway:

- Messages can reveal where someone is, where they're going and that they have a disability, which is sensitive.
- Without Zero Data Retention, OpenAI may hold prompts and replies for up to 30 days.
- People must be told this before they use an AI mode, and must be able to keep using the rule-based mode instead.
- Coordinates should be rounded or replaced with place names before they're sent.
- Singapore's PDPA would apply to the project as the organisation collecting the data. That's a question for a privacy review, not something this note can settle.

### Deployment

GitHub Pages can't hold a secret, so the model call has to go through a server. A serverless function is enough: one endpoint, no database. The key lives only in that function's secret settings. The site's CSP `connect-src` gains only the function's own origin, never `api.openai.com`.

## Should an LLM replace the rules?

A critical review, written after the Phase 6 refinement had improved the rule-based engine (see [Ask Pathway: Refinement](../ask-pathway.md#refinement-december-2026)). **Recommendation: not now.** Keep improving the deterministic engine, collect how real people phrase requests, and revisit an LLM only for the narrow task where rules demonstrably fail, with the rules kept as the fallback.

### Would an LLM beat improved rules?

After the refinement, every sentence in the brief, its negations, common spelling mistakes in need words, and multi-need messages are handled by rules (26 unit tests). What's left for an LLM is the long tail: longer stories, several places in one message, relative places ("the mall next to the station"), times, other languages and Singlish. Nobody has measured how often people write like that in Pathway, because nobody has used it yet. **Until real phrasing is collected (Phase 5 research plan), there's no evidence that the long tail matters more than its cost and risk.**

### Which tasks could benefit, and which must stay deterministic

| Task | LLM? | Why |
|---|---|---|
| Turning a free-text message into a structured request (places, needs, question type) | **Could benefit** | This is where rules run out. It's also easy to validate: the output is a small structure the app checks. |
| Rewording a reply in simpler or warmer language | Possible, low value | The rule-based replies are already short; rewording risks changing meaning ("no stairs recorded" becoming "no stairs"). |
| Choosing places from search results | **Deterministic** | `pickPlace` asks when places are close or far apart; a model might pick silently. |
| Calculating, ranking or recommending routes | **Deterministic, never AI** | Safety-critical. Valhalla and `recommendIndex` decide; the brief rules out AI here. |
| Describing what a route has (stairs, lifts, crossings) | **Deterministic** | Counts and labels come from `access.js`; a model adds nothing and can add errors. |
| Saying what's unknown or unverified | **Deterministic** | Fixed wording, tested for missing caveats. |
| Starting guidance, using location, reading aloud | **Deterministic, button only** | Needs the person's explicit action. |

### Structured output, then app-level validation (not a text filter)

The earlier [guardrail](#guardrails) proposed scanning the model's reply text for words like "step-free" or "safe". That is weak: text can make a claim in many ways a filter misses, and it puts the model in charge of wording facts. A safer design keeps the model away from route facts entirely:

1. **The model returns only a structured request**, using a strict JSON schema (Structured Outputs / `strict: true` function parameters), for example `{intent: "plan", from: "orchard mrt", to: "paragon", needs: [{key: "avoidstairs", on: true}, {key: "shorter", on: true}], question: null}`. Every field is an enum or a short string; there's no free-text reply field.
2. **The app validates it** exactly as it validates `PathwayAsk.parse` output today: keys must be known preference keys, places go through the normal search and `pickPlace`, intents must be in the supported list, and anything else is rejected.
3. **The reply is built by the existing reply builders** (`routesReply`, `factReply`, `prefsReply` …) from the route snapshot. The model never writes a sentence about a route.
4. **Disagreement is shown, not resolved silently.** If the rules and the model read the same message differently (for example the rules see a negation the model missed), the app asks the person a clarifying question instead of choosing.
5. **Fallback.** On a timeout, an error, a quota limit or a validation failure, the rule-based parser handles the message and the reply says so in one line. The planner never depends on the model.

### Cost, infrastructure and risk, compared

| | Improved rules (today) | LLM for parsing only |
|---|---|---|
| Running cost | None | Small per message (about $0.0004 with gpt-6-luna for parsing alone: one call of about 3,000 input and 100 output tokens, at the prices above) plus hosting; unbounded if abused without caps |
| Infrastructure | None; works on GitHub Pages and offline once cached | A server function, secrets, rate limiting, monitoring, an incident process |
| Privacy | Messages stay in the page | Messages (destination, disability, sometimes location) go to OpenAI and may be kept up to 30 days for abuse monitoring unless Zero Data Retention is approved |
| Offline | Works | Falls back to rules |
| Predictability | Same input, same output; every behaviour has a test | Outputs can vary; needs an evaluation set and regression runs on every model change |
| Coverage | Misses the long tail | Likely better on the long tail (untested) |

### Location and sensitive data

- Send the message text only, never coordinates. Places in the reply are resolved by the app's own search.
- Strip or refuse postal codes and block numbers unless the person typed them as a destination (they can identify a home).
- Tell people before first use that the AI mode sends their message to OpenAI, what may be kept and for how long, and keep the rule-based mode as the default.
- A disability stated in a message is sensitive personal data under most privacy frameworks; Singapore's PDPA obligations need a proper privacy review before launch.

### API security

- Key only in the server's secret store; a project-scoped key with a monthly budget limit in OpenAI's dashboard.
- Origin check, per-client rate limit, 200-character messages, short conversations, a hard daily spend cap that switches to rules when reached.
- No logging of message text; `store: false` on every request.
- The site's CSP `connect-src` gains only the server's own origin.

### What would justify going ahead

- Research shows a meaningful share of real requests that the rules miss, after the rules have been improved for the common ones.
- An evaluation set of real (anonymised, consented) messages exists, with expected structured outputs, and the model beats the rules on it without new safety failures.
- The owner approves the budget, the server and the privacy notice.

## Future AI architecture

The model never touches routing or data directly. It can only call the functions Ask Pathway already uses, and the server returns those results to the browser to run. That way the planner, route cards and map stay the only source of truth.

### Tools, mapped to real functions

| Tool the model sees | Runs in the browser as | Notes |
|---|---|---|
| `searchDestination(query)` | `askActions.search` + `PathwayAsk.pickPlace` | Returns up to 4 candidates. The model must ask the person to choose when there's more than one. |
| `setJourneyEndpoints(start, end)` | `askActions.setPlace` | Only with places from `searchDestination` or "current location". Asks first if a route is shown. |
| `setAccessibilityPreferences(prefs)` | `askActions.apply` | Enum of the planner's preference keys. Reports what changed, with Undo. |
| `calculateRoutes()` | `askActions.plan` | Only after the person confirms. |
| `getRouteSummary()` | `askActions.snapshot` | The route cards' own summaries, confidence labels and unknowns. |
| `compareRoutes()` | `PathwayAsk.compareReply` (data only) | The model may reword, not add facts. |
| `avoidPoint(kind, index)` | `askActions.avoid` | Only for points listed in the snapshot. |
| `chooseStationExit(exit)` | `askActions.exits` | Official exit locations only; lift availability stays unknown. |
| `getDirections(simple)` | `askActions.steps` | |

Every tool uses `strict: true` JSON schemas and enums wherever possible. `tool_choice` defaults to `"auto"`. Starting guidance, using GPS and reading aloud stay **out of the tool list**: they always need the person to press a button.

### Guardrails

- **Facts only from tools.** The system prompt says to describe routes only from tool results, never to call a route verified, step-free or safe, and to say "Pathway doesn't have that information" for anything else.
- **Output check (superseded).** The original idea was to scan the model's reply text for claims such as "step-free" or "safe". The [review above](#should-an-llm-replace-the-rules) replaces this with a stronger design: the model returns only a validated structured request, and the existing reply builders write every sentence about a route.
- **Clear labelling.** An AI reply is labelled as AI-written. The rule-based mode stays the default.
- **Fallback.** On a timeout (about 8 seconds), an error, the quota being hit or the output check failing, Ask Pathway answers with the rule-based engine and says so in one line. The planner never depends on the model.

### Server safeguards

- **Key protection.** The key is held only in the server's secrets, with a project-scoped key and a monthly budget limit set in OpenAI's dashboard.
- **Abuse prevention.** The server:
  - checks the request's origin
  - rate-limits per client
  - limits a message to 200 characters (as the current field does) and a conversation to a few turns
  - caps total spend
  - rejects requests that don't come with a current route snapshot
- **Privacy.** The server:
  - sends `store: false`
  - logs no message text
  - doesn't send exact GPS positions
  - tells people about OpenAI's 30-day abuse-monitoring retention, and applies for Zero Data Retention before any public use

## Voice

- **What exists.** The Web Speech API's `SpeechRecognition` can be asked to recognise speech on the device (`processLocally`). It is experimental and not yet supported in every browser ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally)). Without it, browsers such as Chrome may send the audio to a server for recognition.
- **Decision.** No voice input in Phase 6. Sending audio to a third party without a clear choice would break the project's privacy rules, and on-device support isn't widely available yet.
- **Alternative today.** The operating system's keyboard dictation already works in the message field. The person controls it, and it's covered by their device's own privacy settings.
- **Future work.** Offer a microphone button only when on-device recognition is available:
  - it starts listening only on a press and stops after one request
  - it never listens all the time
  - it shows the recognised text for the person to check and send
- **Safety.** Like everything in Pathway, a spoken request or reply is never proof that a crossing, route or place is safe.

## Risks and assumptions

| Risk or assumption | Mitigation |
|---|---|
| People may think Ask Pathway is an AI and trust it more than the route cards | The intro, help reply, unknown-request reply and About page all say it follows fixed rules. Every reply ends with the route's confidence note. |
| Pattern matching will miss many real phrasings | Clear "I didn't understand" reply with examples and the planner as a way out. Real phrasing needs to be collected in research before widening the patterns. |
| Place-name ambiguity | Up to four choices, plus "None of these". It never picks silently when names are close. |
| Live search outages | The same backup search as the planner; the reply says when search failed. |
| An AI version could state facts the data doesn't hold | Tools-only facts, an output check and a rule-based fallback (above). |
| Cost and abuse of a future AI endpoint | Rate limits, a spending cap, short messages and origin checks. |
| Accessibility assumed from automated checks | Stated as untested with disabled people; added to the Phase 5 research plan. |
