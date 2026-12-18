# OneMap Barrier-Free Access (BFA) routing: research findings

Researched in Phase 6 (December 2026) from OneMap's public API documentation and terms. **Pathway doesn't use BFA routing.** This page records what's publicly documented, what isn't, and how BFA could be added later without overstating what it proves.

Nothing here was confirmed with SLA directly, and no BFA request returned a route: Pathway has no approved access.

## What it is

OneMap's documentation describes it like this:

> "Developed by the Singapore Land Authority (SLA), Barrier-Free Access (BFA) Routing provides wheelchair-friendly routes that have been tested and verified by wheelchair users."

It "highlight[s] routes that are more suitable for wheelchair users by avoiding common physical barriers such as stairs, steep gradients, and inaccessible walkways."

This is the strongest accessibility routing source found for Singapore. Pathway's own wheelchair-profile route is *computed* from OpenStreetMap tags. BFA paths are described as tested by wheelchair users.

## Findings

| Question | Finding | Source |
|---|---|---|
| **Availability** | "The Barrier-Free Access API is currently only available by request to approved users." Enquiries go through go.gov.sg/bfa-enquiries. The approval criteria, timeline and any cost aren't published. | [BFA API docs](https://www.onemap.gov.sg/apidocs/bfa) |
| **Authentication** | Each request carries a OneMap access token in the `Authorization` header. Tokens come from `POST /api/auth/post/getToken` with a registered email and password. Each token "is valid for 3 days" and "does not auto renew". | [Authentication docs](https://www.onemap.gov.sg/apidocs/authentication) |
| **Coverage** | "Selected areas": Ang Mo Kio, Bedok, Bukit Merah, Chong Pang, Downtown Core, Kallang, Marina South, Museum, NUS Campus, Orchard, Outram, Punggol, Singapore River, Tampines, Tanglin, West Coast, Clementi, Queenstown and Toa Payoh. Hougang, Sengkang and Sembawang are listed as coming next. Outside these areas there is no BFA route. | BFA API docs |
| **Endpoint** | `GET https://www.onemap.gov.sg/api/bfa/routingsvc/route?start=lat,lng&end=lat,lng` | BFA API docs |
| **Errors** | 400 (bad request); 401 / 403 (token or access); 404 with "No BFA route found", "Start location is outside BFA coverage area", "Destination is outside BFA coverage area" or both outside; 429 "Exceeded quota limit". | BFA API docs |
| **Geometry and metadata** | Similar to OneMap's other routing responses. Fields include `route_geometry` (an encoded polyline), `route_instructions` (turn, path name such as "covered footpath", distance, coordinates, heading and instruction text), `route_summary` (`total_time`, `total_distance`) and `legs[].steps[]` with maneuvers and `intersections[].classes` such as `footpath` and `crossing`. | BFA API docs (sample response) |
| **What isn't in the response** | The sample has no explicit fields for lifts, ramps, kerb heights, gradients, lift status or when a path was last checked. Path names sometimes say "covered footpath", which could support a shelter hint. Neither is confirmed for every route. | BFA API docs (sample response) |
| **How it was verified** | Only "tested and verified by wheelchair users". The docs don't say what was tested, by how many people, which wheelchair types, or how recently, and don't say how changes such as works or closed lifts are handled. | BFA API docs |
| **Licensing** | OneMap's API terms place its datasets under the Singapore Open Data Licence and allow use "whether commercially or non-commercially". Users "must utilise the access control credentials issued to you… [and] keep such credentials secure and confidential". The service is provided "as is", with no warranty of accuracy, and access can be monitored or suspended. | [OneMap API terms](https://www.onemap.gov.sg/legal/apitermsofservice.html) |
| **Browser calls (CORS)** | A test request without a token returned 401 with `access-control-allow-origin: *`. A browser could call the API directly, but only by exposing the token. | Request made in Phase 6 |
| **Rate limits** | A 429 "Exceeded quota limit" exists; the quota itself isn't published. | BFA API docs |

## Compared with what Pathway uses now

| | Valhalla wheelchair profile (current) | OneMap BFA |
|---|---|---|
| Data | OpenStreetMap, community-mapped | SLA's BFA network |
| How it's checked | Not checked on site. Avoids stairs that are *mapped* | "Tested and verified by wheelchair users" (details not published) |
| Coverage | All of Singapore, with the gaps that OSM has | Listed areas only |
| Access | Public server, no key | Approved users only, with a secret token |
| Works on GitHub Pages | Yes | No: needs a server to keep the token secret |
| Lift / ramp / kerb details | Lifts and steps if mapped | Not in the documented response |
| Live lift status | No | No |

BFA should **add to** Valhalla, not replace it. Outside BFA areas, and whenever the API returns 404 or 429, Valhalla still has to give a route.

## Can it be integrated now?

**No, not safely.** It needs two things Pathway doesn't have:

1. **Approved access.** Pathway would have to apply through SLA's enquiry form and be accepted.
2. **A small server.** The OneMap password and token have to stay secret, so GitHub Pages can't call BFA directly. Putting the token in the page would break OneMap's terms and the project's own rule against exposing credentials.

## Proposed integration (once access is approved)

1. **A small server endpoint** (for example a serverless function) at `POST /api/bfa-route` that:
   - holds the OneMap email and password as server-side secrets and refreshes the token before its 3-day expiry
   - accepts only Singapore coordinates and rejects out-of-bounds or malformed input
   - rate-limits per client and caches identical requests for a short time
   - passes OneMap's 404 coverage messages and 429 quota errors back as plain reasons
   - logs no coordinates beyond what's needed for debugging and keeps no journey history
2. **In the app**, behind the existing `PathwayProviders.compareRoutes` seam:
   - check whether both ends fall inside a BFA area before calling, to avoid wasted requests
   - request a BFA route **alongside** the Valhalla routes and show it as a third option
   - decode `route_geometry` and turn `route_instructions` into the same step format the route cards, Audio Mode and Ask Pathway already use
   - when BFA has no route or isn't available, say so in one line and keep the Valhalla options
3. **Labelling.** Add a new confidence level, for example *Tested by wheelchair users (SLA)*, separate from *Official* and *Map data*. Its explanation should quote what OneMap says ("tested and verified by wheelchair users") and state what's unknown: when it was tested, live lift status and temporary works. Don't call the route *verified accessible*, *step-free* or *safe*.
4. **Ask Pathway** would then describe a BFA route the same way it describes the others: only from the route's data, with the new label and its limits.
5. **Before release**, compare BFA and Valhalla routes for a handful of journeys inside the listed areas. Where they differ, record why, ideally with wheelchair users on site (see the [research plan](research-plan.md)).

## Open questions for SLA

- What does "tested and verified" cover, and how often are paths re-checked?
- Is there a published quota, and is it per account or per token?
- Is there a way to know whether a point is inside BFA coverage before routing?
- Can the response say which segments use lifts or ramps?
- What attribution should appear next to a BFA route?
