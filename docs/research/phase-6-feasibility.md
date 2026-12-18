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
- **Output check.** The browser runs the same claim check as the test suite on every reply. If the reply calls something step-free, safe or verified accessible outside a negated sentence, or mentions a feature missing from the snapshot, the rule-based reply is shown instead.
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
