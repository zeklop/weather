# Gradus

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="README.ru.md"><strong>Русский</strong></a>
</p>

<p align="center">
  <a href="https://github.com/zeklop/weather/actions/workflows/deploy.yml"><img src="https://github.com/zeklop/weather/actions/workflows/deploy.yml/badge.svg" alt="Deploy" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://www.pwabuilder.com/"><img src="https://img.shields.io/badge/PWA-ready-brightgreen" alt="PWA ready" /></a>
</p>

---

**[Try it live → https://gradus.website](https://gradus.website/)** &nbsp;|&nbsp; [GitHub Pages mirror → https://zeklop.github.io/weather/](https://zeklop.github.io/weather/) &nbsp;|&nbsp; [Google Cloud Run mirror → https://gradus.cloud.run/](https://gradus.cloud.run/)

Gradus shows the weather now, an hourly forecast and an outlook up to 16 days. Saved forecasts stay available offline. The app uses SvelteKit 2, Svelte 5 and Open-Meteo.

| Home | Forecast | Favorites | Settings |
| --- | --- | --- | --- |
| ![Home screen](screenshots/gradus-main.png) | ![Forecast](screenshots/gradus-forecast.png) | ![Favorites](screenshots/gradus-favs.png) | ![Settings](screenshots/gradus-settings.png) |

You can install Gradus on your phone or desktop. The frontend runs on any static host. Background push notifications and the optional statistics dashboard use a separate Cloudflare Worker and D1.

---

## Features

- **Home Screen Hero:** Large temperature display in your chosen unit (Unicode minus `−`), weather conditions, feels-like temperature, wind speed with 8-point compass direction, and current humidity. Initial units follow your browser locale and can be changed in Settings. When you scrub to a future hour, the row shows precipitation probability instead of current humidity.
- **Interactive Hour Scrubber:** Select any hour on the hourly rail to preview conditions in the hero block with a reset button to return to the current hour.
- **Native Mobile Pull-to-Refresh:** Smooth gesture with resistance, haptic feedback (`vibrate`), and animated refresh indicator to reload forecasts on demand.
- **Astronomy (Sun & Moon):** Dynamic SVG sun arc with sunset/sunrise countdown and polar day/night handling, plus Moon Phase with illumination % and days to next full/new moon (hemisphere-aware).
- **Air Quality and Pollen:** European AQI and hourly estimates for six pollutants. Pollen data is shown where available. Within a single open session, responses are cached in memory (fresh for 15 minutes, up to 16 locations) and concurrent requests for the same city are deduplicated. Already shown data stays visible during background refreshes of the same city; cold loads, expired entries, errors, manual refresh, or full reloads still trigger network requests.
- **Coastal Water Temperature:** Sea surface temperature and wave height for coastal cities (Open-Meteo Marine API with 7-day negative caching for inland coordinates). Like AQI, marine lookups reuse an in-memory cache (15 minutes, up to 16 locations) and deduplicate concurrent requests within the same session.
- **Home Screen Layout Customization:** Rearrange sections using up/down controls or toggle visibility in Settings.
- **Compact Sea-Level Pressure:** Collapsed to a single row on Home showing the current reading (mmHg, hPa, or inHg), a trend arrow when a reading is available within ±30 minutes of 6 hours ago, and a chevron on the right. Tap the row to expand details: the 6-hour change, a 24-hour history curve, and a dashed standard sea-level pressure reference (760 mmHg / 1013 hPa / 29.92 inHg). Daily maximum UV index lives in the daily forecast on `/forecast/`, and air quality stays in its own card.
- **Precipitation:** The next two hourly intervals and a 24-hour chart. An end time such as 13:00 describes the preceding hour. The forecast cannot pinpoint the exact minute rain will start.
- **Hourly Forecast:** Scroll through 24 hours and select a time to preview details.
- **Daily Forecast (up to 16 days):** Weekly summary on Home and detailed breakdown on `/forecast/`, including daily maximum UV index and a lower-accuracy note beyond day 10.
- **City Search & Geocoding:** Powered by Open-Meteo Geocoding API (300 ms debounce, queries starting at 2 characters, up to 8 results with region/country, automatic request cancellation, localized queries).
- **Favorites:** Local storage of saved locations (`localStorage`), drag-and-drop or arrow reordering, quick switching, and cached temperature previews on `/favorites/`. Within the same open document, concurrent forecast requests for the same saved city are deduplicated without adding a second persistent cache, and warm re-entries do not block already loaded rows with a loading gate. Fresh fetches still happen when data is missing, stale, or refreshed.
- **Settings:** City selection, GPS geolocation request, last updated status, theme (System / Light / Dark), language switcher (English / Russian), units, section customizer, weather alerts configuration, server push alerts toggle, analytics opt-out, and iOS installation guidance.
- **Languages and Units:** English and Russian. Initial units follow your browser locale and can be adjusted in Settings.
- **Weather Alerts:** Choose notifications while the app is open, background alerts, or both. The channels share rain, frost, severe weather, and quiet hour settings. Quiet hours run from 23:00 to 07:00 in the selected city; severe alerts can still come through.
- **Statistics:** With the Worker configured, Gradus records a random browser ID, platform, language, and timestamp once per UTC day. You can turn this off in Settings. Background push uses a separate subscription with the selected place, rounded coordinates, time zone, wind unit, and delivery details. The Worker cleans up usage events after 90 days and alert history after 30 days. The admin panel at `/stats/` counts active browsers and subscriptions separately and stores the admin token on the device only when explicitly unlocked.
- **Temperature Icons:** The tab icon shows temperature in your chosen unit. The optional app badge shows positive whole numbers only.
- **Platform-Specific PWA Prompts & Onboarding:** Native 1-click install banner on Android (`beforeinstallprompt`), top banner with animated step-by-step instructions for iOS Safari, and push alert onboarding banner on first standalone launch.
- **Precipitation Map:** Gradus lazily loads MapLibre when you open `/map/` (keeping it out of the initial Home bundle) over OpenStreetMap basemap tiles. It shows RainViewer radar imagery where covered and switches to hourly ECCC GDPS (15 km) precipitation forecasts outside radar coverage, including Russia and Belarus. An internet connection is required for the map and layer tiles.
- **Offline Mode & Caching:** Two-layer application cache for forecasts (in-memory `Map` up to 32 entries + versioned `localStorage` with LRU eviction, 8-city cap, and 1 MB budget) with Stale-While-Revalidate behavior (fresh < 15 min, stale < 6 h, offline fallback with timestamp). The Service Worker precaches the app shell and caches same-origin static assets (`CacheFirst`, up to 60 entries, 30 days); weather API responses are cached by the app rather than the Service Worker.
- **Weather Icons:** Bold SVG shapes make rain, snow, and thunderstorms easy to tell apart on small screens. Day and night variants switch at local sunrise and sunset.

---

## Tech Stack

- **Framework:** [SvelteKit](https://kit.svelte.dev/) 2 with Svelte 5 runes (`$state`, `$derived`, `$effect.root`)
- **Language:** TypeScript (strict mode)
- **Bundler & PWA:** [Vite](https://vitejs.dev/) + [@vite-pwa/sveltekit](https://vite-pwa-org.netlify.app/) (Workbox Service Worker, offline fallback)
- **Adapter:** `@sveltejs/adapter-static` (full static prerender of all routes with `trailingSlash: 'always'`)
- **Styling:** Handcrafted CSS with CSS variables, iOS Safe Areas (`env(safe-area-inset-*)`), and zero UI bloat (no Tailwind / bulky component libraries)
- **Weather Data, Geocoding & Air Quality:** [Open-Meteo API](https://open-meteo.com/) (no API keys required)
- **Precipitation & Radar Layers:** [RainViewer](https://www.rainviewer.com/) public radar API where coverage is available, and hourly [ECCC GDPS](https://eccc-msc.github.io/open-data/en/msc-data/nwp_gdps/readme_gdps-geomet/) (`GDPS_15km_Precip-Accum1h`, 15 km model grid) forecasts outside radar coverage, including Russia and Belarus
- **Maps:** [MapLibre GL JS](https://maplibre.org/) with OpenStreetMap basemap tiles
- **Weather icons:** [Gradus SVGs](static/icons/weather/)
- **App Icons:** Original vector SVG + automated PNG generation via `sharp`

---

## Local Development

### Requirements
- Node.js 22.13 or later (the Worker integration tests use `node:sqlite`)
- npm 10+

### Start Dev Server

```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Or start with automatic browser launch
npm run dev -- --open
```

---

## Quality Assurance & Building

```bash
# Check Svelte diagnostics and TypeScript for the frontend and Worker
npm run check

# Run Vitest, including SQLite integration tests
npm test

# Verify PWA icon dimensions and maskable safe-zone invariant (radius <= 0.4 * size)
npm run check:icons

# Regenerate PNG icons from SVG source (static/icons/app/icon-source.svg)
npm run icons

# Build static production bundle (outputs to build/)
npm run build
```

---

## Deployment

### 1. Live Deployments (GitHub Pages & Cloudflare Pages)

Live applications: **`https://gradus.website/`** (root path, Cloudflare Pages), **`https://zeklop.github.io/weather/`** (`/weather` subpath, GitHub Pages) and **`https://gradus.cloud.run/`** (root path, Google Cloud Run via Antigravity Apps; reachable from Russia where the first two are blocked). The Cloud Run deploy is manual: see `deploy/cloudrun/PROMPT.md` (build with `scripts/build-cloudrun.sh`). To redeploy after app changes: push to `main`, then send the same prompt again in the Remote Agents project; it updates the existing service at the same URL. Add any new origin to `APP_ORIGIN` and run `npx wrangler deploy` in `serverless/`.

Both deployments are updated automatically on every push to `main` by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) (or manually via `workflow_dispatch`):

- **`build` job:** runs `npm run check`, `npm test`, and `npm run check:icons`, builds the GitHub Pages subpath variant (`PUBLIC_BASE_PATH=/weather npm run build`), and uploads the Pages artifact.
- **`deploy` job:** publishes that artifact to GitHub Pages and runs the smoke check.
- **`deploy-cloudflare-pages` job:** builds the root variant (`PUBLIC_BASE_PATH='' npm run build`), deploys it to Cloudflare Pages project `weather` (`gradus.website`), and runs the smoke check.

Optional build-time variables (see [`.env.example`](.env.example)):

- `PUBLIC_BASE_PATH` — `''` (root domain) or `'/weather'` (subpath), no trailing slash.
- `PUBLIC_PUSH_WORKER_URL` — Worker URL for background push and `/stats/`; omit for zero-backend mode.
- `PUBLIC_VAPID_KEY` — public VAPID key (base64url) matching the Worker configuration.

GitHub Pages repository setting: `Settings → Pages → Build and deployment → Source: GitHub Actions`.

### 2. Custom Domain / Root Mode (`PUBLIC_BASE_PATH=''`)

When serving from the root of a domain (e.g. `https://weather.example.com/`):

```bash
PUBLIC_BASE_PATH='' npm run build
```

> Note: plain `npm run build` also uses root mode only when `PUBLIC_BASE_PATH` is unset in your shell and `.env` file (`.env.example` sets `PUBLIC_BASE_PATH=/weather`).

All manifest, Service Worker, and static asset paths automatically resolve against the root `/`.

### 3. VPS / Static Web Server (Caddy)

The frontend only needs a static file server. See the example [Caddyfile](Caddyfile).

### 4. Optional Serverless Push & Analytics Backend (Cloudflare Workers + D1)

For autonomous background push delivery on locked devices and self-hosted analytics:

```bash
cd serverless
npx wrangler login
# Create D1 database, then paste the printed database_id into wrangler.toml
npx wrangler d1 create weather_pwa
# Initialize a new remote database. Existing tables need separate migrations.
npx wrangler d1 execute weather_pwa --remote --file=schema.sql
# Generate VAPID keypair (raw base64url format is supported as-is)
npx web-push generate-vapid-keys
# Paste the public key into wrangler.toml (PUBLIC_VAPID_KEY) and set secrets:
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put ADMIN_TOKEN   # protects the /stats/ dashboard
# Deploy worker
npx wrangler deploy
```

Also set `APP_ORIGIN` in `wrangler.toml` to the allowed frontend origins (e.g. `https://gradus.website,https://<user>.github.io,https://gradus.cloud.run`) so CORS only allows your deployments, and keep `APP_BASE_PATH` aligned with the default deployment path (subscriptions also store each client's `base_path`).

Then build the frontend with `PUBLIC_PUSH_WORKER_URL` and `PUBLIC_VAPID_KEY` environment variables. If these variables are omitted, the application runs in 100% static zero-backend mode with graceful fallback.

---

## Installing PWA on iOS (Safari)

1. Open **`https://gradus.website/`** (or **`https://zeklop.github.io/weather/`**) in Safari on iPhone.
2. Tap the **Share** button (box with an upward arrow in the bottom toolbar).
3. Scroll down and select **«Add to Home Screen»**.
4. Tap **«Add»** in the top right corner.
5. Open **Gradus** from your Home Screen. In Settings, you can enable the temperature badge on supported devices.

---

## Installing PWA on Android (Chrome)

1. Open **`https://gradus.website/`** (or **`https://zeklop.github.io/weather/`**) in Chrome on Android.
2. Tap the menu button (**⋮**) and choose **“Add to Home screen”** / **“Install app”** — or tap the install banner that appears at the top of the app.
3. Confirm the installation.
4. Launch the app from your Home Screen — the icon is named **«Gradus»** — for a native standalone fullscreen experience with offline support and a live temperature badge on the icon (badge rendering also depends on your launcher).

---

## Installing PWA on Desktop (Mac / Windows via Chrome)

1. Open **`https://gradus.website/`** (or **`https://zeklop.github.io/weather/`**) in Google Chrome on your Mac or Windows PC.
2. In the right side of the address bar, click the install icon (looks like a screen with a down arrow) or select **"Install Gradus..."** from the Chrome menu.
3. Confirm the installation in the dialog box.
4. The application will be added to your system (Launchpad on Mac, or Start Menu on Windows) and run in its own dedicated window without browser UI.

---

## Attribution & Licenses

- **Weather data, geocoding & air quality:** [Open-Meteo](https://open-meteo.com/) — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Previous weather icon set:** [Meteocons](https://github.com/basmilius/meteocons) by Bas Milius — MIT License.
- **Interactive maps:** [MapLibre GL JS](https://maplibre.org/) — BSD 3-Clause; basemap tiles © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- **Precipitation radar & forecast layers:** [RainViewer](https://www.rainviewer.com/) (radar imagery where available) and [ECCC GeoMet / GDPS](https://eccc-msc.github.io/open-data/en/msc-data/nwp_gdps/readme_gdps-geomet/) (hourly precipitation model forecast outside radar coverage, including Russia and Belarus).
- **Reverse geocoding (GPS → city name):** [BigDataCloud](https://www.bigdatacloud.com/) free client-side API.

Detailed license information is available in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
