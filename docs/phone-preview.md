# Testing a branch on a phone (temporary HTTPS preview)

How to open an unmerged branch, such as Phase 7 (`claude/phase-7-journey-preview`), on an iPhone or Android phone
for the [device checks](research/device-accessibility-checklist.md). Record each run in the
[device run template](research/templates/device-run-phase7.md).

The live site only changes when `main` is deployed, so it can't be used to test a branch. A phone also needs HTTPS
before it allows GPS or the offline service worker, so a plain `http://` address on your Wi-Fi won't do.

## Recommended: a Cloudflare Quick Tunnel from your computer

Your computer serves the branch with the local test server, and `cloudflared` gives it a temporary
`https://<random-words>.trycloudflare.com` address. It's free and needs no Cloudflare account. Nothing changes on
GitHub, in the repository's settings or on the live Pathway site. The phone needs no cable: it reaches the preview
over its own mobile data, so it works on a walk.

**What it exposes, and what it doesn't**

- Only the `public/` folder, through `tests/serve.js`, which listens on `127.0.0.1` and refuses paths outside
  `/pathway/`. No other file on your computer is reachable.
- Pathway has no API keys or credentials: it's a static site that calls keyless public services (routing, search, map
  tiles) directly from the phone. There's nothing secret to leak.
- **The address is public while the tunnel runs.** Anyone who has the address can open the page. The random name
  makes it hard to guess, but it isn't access control. Don't share it, and stop the tunnel when you've finished.

**Limits.** Cloudflare describes Quick Tunnels as being for testing, with no uptime guarantee. The address stops
working as soon as `cloudflared` stops, and a new run gives a new address. Your computer must stay switched on,
awake and online for the whole walk. Once the page has loaded on the phone, routing, map tiles and GPS don't go
through your computer, so a short drop shouldn't stop guidance. A reload would need the tunnel, though, and this
hasn't yet been tried on a phone.

### 1. Install `cloudflared` (once)

On macOS (with [Homebrew](https://brew.sh)):

```bash
brew install cloudflared
```

On Windows:

```bash
winget install --id Cloudflare.cloudflared
```

If you already have a `config.yaml` in your `.cloudflared` folder for a named tunnel, rename it while you use a
Quick Tunnel: Quick Tunnels don't run while it's there.

### 2. Serve the branch

In the repository, check out the branch and note the commit for the run record:

```bash
git fetch origin claude/phase-7-journey-preview
```

```bash
git checkout claude/phase-7-journey-preview
```

```bash
git rev-parse --short HEAD
```

Start the local server and leave it running:

```bash
node tests/serve.js
```

### 3. Start the tunnel

In a second terminal:

```bash
cloudflared tunnel --url http://127.0.0.1:8765
```

After a few seconds it prints an address ending in `trycloudflare.com`. Leave this running too.

### 4. Open it on the phone

1. On the phone, open the printed address **followed by `/pathway/`**, for example
   `https://example-words-here.trycloudflare.com/pathway/`. The bare address shows "Not found". Add `?mode=audio`
   to start in Audio mode.
2. Allow location when asked. On iPhone, Location Services for Safari Websites must be on (Settings › Privacy &
   Security › Location Services).
3. Plan a route and start guidance once, at home, to check that GPS and speech work.

### 5. Before the walk

- **Keep the computer awake.** On macOS, run `caffeinate -dims` in a third terminal, or keep the lid open and the
  charger in. On Windows, set sleep to "Never" while plugged in. Stay on a stable home network.
- **Test on mobile data:** turn the phone's Wi-Fi off and reload the page once before you leave.
- **Keep the phone's screen on during guidance.** Pathway asks the browser to keep the screen awake. If the screen
  locks, the browser may pause the page and guidance with it.
- Do the walking checks (AR5–AR7) accompanied, never alone, and never as a test of whether the route is safe.

## Hosted previews on GitHub Pages

The Pages workflow on `main` ([`.github/workflows/pages.yml`](../.github/workflows/pages.yml)) can publish a pinned commit of an unmerged branch into a subfolder of the live site, next to the unchanged live app:

| Preview | Address | Built from |
|---|---|---|
| Phase 7 | `https://meeyaow2.github.io/pathway/phase7-preview/` | the commit pinned in the "Checkout reviewed Phase 7 preview commit" step |
| Phase 8 (includes Phase 7) | `https://meeyaow2.github.io/pathway/phase8-preview/` | the commit pinned in the "Checkout reviewed Phase 8 preview commit" step |

These addresses are **public**: anyone with the link can open them. `noindex` discourages search engines, but it isn't access control.

**How a preview is kept apart from the live site.** All three share one origin (`meeyaow2.github.io`), so the workflow renames everything the preview stores:

- **Saved preferences and journeys:** the Phase 8 preview uses `pathway-phase8-v3` and `pathway-phase8-v2`, the Phase 7 preview `pathway-preview-v3` and `pathway-preview-v2`, and the live site `pathway-v3` and `pathway-v2`. Nothing is copied between them; each starts empty.
- **Phase 8 also renames** demo reports (`pathway-phase8-demo-reports`) and its short-lived search caches (`pw8-s:`, `pw8-n:`). The Phase 7 preview doesn't, so it shares demo reports and search caches with the live site.
- **Service worker:** each preview registers its own `sw.js`, whose scope is its own folder. Its caches are renamed (`pathway-phase8-shell-…`, `-vendor-…`, `-tiles-…`), and it only deletes older caches with its own prefix.
- **The build** fails if the live site's files differ from `main`, if the Phase 7 preview's files change while the Phase 8 preview is prepared, or if a live-site storage or cache name is left in the preview's scripts.

**The live site's service worker covers the whole `/pathway/` path, including the preview folders.** The first time a browser that already has the live site opens a preview, before the preview's own worker is installed, the live worker handles that page and stores it as its offline copy of the live home page. The live site opened offline afterwards would then show the preview's page, which doesn't work there. For Phase 8, the workflow adds `preview-guard.js` (preview only, not part of the app): when the live worker handled the page, it asks that worker to fetch the live page again. A browser check confirmed the live site opened offline then shows its own page. The Phase 7 preview has no guard, so opening it can still cause this until the live site is next opened online. The lasting fix is in the live site's `sw.js`: handle only the app's own files and leave other subfolders to the network. It's proposed separately, with migration and rollback notes, in [meeyaow2/pathway#10](https://github.com/meeyaow2/pathway/pull/10), and isn't merged or deployed.

**Checked on 30 December 2026** (deployed from `main` at `5c8b31a`; Phase 8 preview built from `0a0a808`, the Phase 7 preview still from `bc85c00`):

- The live site's files were byte-for-byte the same as before the deploy, apart from the `sw.js` build stamp, which changes on every deploy. In the Phase 7 preview only `index.html` changed (the fix below). Its scripts and `sw.js` are the same.
- **Phase 7 security policy fixed.** Its workflow step used to write a literal `\n` before the viewport tag. Browsers treated that text as page content, closed `<head>` early and ignored the Content-Security-Policy tag. The step now writes a real line break. A new build step parses all three pages and fails if the policy tag isn't inside `<head>`, before any stray text, or if a literal `\n` comes before a tag. With the old step, it fails as intended. In Chromium, on all three hosted pages, an inline script and `eval` were blocked, and the app's own scripts, styles and routing worked with no errors. The policy itself is unchanged.
- Isolation checks in a browser that had used the live site and the Phase 7 preview first passed 17 of 17: separate keys and caches, nothing copied, preview-only service worker, offline use, live settings unchanged.
- Against the hosted Phase 8 preview, with `STORE_PREFIX=pathway-phase8-`: `tests/e2e-prefs.js` 91/91, `tests/e2e-chat.js` 85/85 and `tests/e2e-arrival.js` 63/63. `tests/e2e.js` wasn't re-run against the host, because it seeds the live site's key and scope. It passed 163/163 locally.
- Still true of the Phase 7 preview: it shares demo reports and search caches with the live site. That's left as deployed.

**To update a preview** to a newer reviewed commit, change the full commit ID in its checkout step (`ref:`) and the short ID it stamps into `sw.js`, then push to `main`. That redeploys the live site from `main` as well, unchanged.

**To remove a preview**, delete its two steps ("Checkout reviewed … preview commit" and "Prepare separate … preview folder") and its syntax-check line from the workflow, then push to `main`. The folder disappears at the next deploy. Its worker unregisters itself the next time a browser checks for an update, because `sw.js` then returns 404. Saved settings stay in each browser until the site's data is cleared (see "Removing the preview afterwards" below; search for `meeyaow2.github.io`).

## Removing the preview afterwards

1. Stop the tunnel (Ctrl+C in its terminal). The address stops working straight away and isn't reused.
2. Stop the local server (Ctrl+C), and `caffeinate` if you used it.
3. On the phone, clear the preview site's data, which removes the cached app and its saved settings, and its
   location permission:
   - iPhone: Settings › Apps › Safari › Advanced › Website Data, search for `trycloudflare`, then delete.
   - Android (Chrome): open the preview address, tap the icon beside the address bar, then Site settings › Delete
     data (or Clear & reset).
4. Optionally, switch back with `git checkout main` and uninstall `cloudflared` (`brew uninstall cloudflared`, or
   `winget uninstall --id Cloudflare.cloudflared`).

There's nothing to remove on GitHub or the live site, because neither was changed. The preview's address is a
different site from the live one, so its cache and settings never mix with the live site's on the phone.

## Other options, and why they aren't recommended

| Option | Why not |
|---|---|
| Android Chrome USB port forwarding (`chrome://inspect`) | Free and private, but it only works while the cable is connected, so a walk relies on the page staying loaded after you unplug. No iPhone equivalent. |
| ngrok (free plan) | Needs an account, and free addresses show visitors an ngrok warning page first. |
| Deploying the whole branch to GitHub Pages | The repository's Pages site *is* the live site, so this would replace it. Use a [hosted preview folder](#hosted-previews-on-github-pages) instead. |
| A free static host (uploading `public/`) | Works without the computer staying on, but needs an account with another service, and its terms and clean-up weren't checked for this guide. |

Sources: Cloudflare's [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/),
[TryCloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
and [downloads](https://developers.cloudflare.com/argo-tunnel/downloads) pages, and ngrok's
[browser warning](https://ngrok.com/docs/faq/browser-warning) and
[free plan limits](https://ngrok.com/docs/pricing-limits/free-plan-limits) pages, as summarised by web search on
28 December 2026. The pages themselves couldn't be opened from the environment that wrote this guide, and the steps
haven't yet been run end to end on a phone. If a command differs from what you see, follow Cloudflare's current docs.
