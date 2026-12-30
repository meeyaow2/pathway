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
| Deploying the branch to GitHub Pages | The repository's Pages site *is* the live site, so this would replace it. |
| A free static host (uploading `public/`) | Works without the computer staying on, but needs an account with another service, and its terms and clean-up weren't checked for this guide. |

Sources: Cloudflare's [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/),
[TryCloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
and [downloads](https://developers.cloudflare.com/argo-tunnel/downloads) pages, and ngrok's
[browser warning](https://ngrok.com/docs/faq/browser-warning) and
[free plan limits](https://ngrok.com/docs/pricing-limits/free-plan-limits) pages, as summarised by web search on
28 December 2026. The pages themselves couldn't be opened from the environment that wrote this guide, and the steps
haven't yet been run end to end on a phone. If a command differs from what you see, follow Cloudflare's current docs.
