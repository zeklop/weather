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

**[Try it live → https://gradus.website](https://gradus.website/)**

Gradus shows the weather now, an hourly forecast and an outlook up to 16 days. Saved forecasts stay available offline. The app uses SvelteKit 2, Svelte 5 and Open-Meteo.

| Home | Forecast | Favorites | Settings |
| --- | --- | --- | --- |
| ![Home screen](screenshots/gradus-main.png) | ![Forecast](screenshots/gradus-forecast.png) | ![Favorites](screenshots/gradus-favs.png) | ![Settings](screenshots/gradus-settings.png) |

You can install Gradus on your phone or desktop. The frontend runs on any static host. Background push notifications and the optional statistics dashboard use a separate Cloudflare Worker and D1.

---

## Features

- **Home Screen Hero:** Large temperature display in °C with Unicode minus (`−`), weather conditions, feels-like temperature, wind speed in m/s with 8-point compass direction, and current humidity. When you scrub to a future hour, the row shows precipitation probability instead of current humidity.
- **Interactive Hour Scrubber:** Select any hour on the hourly rail to temporarily preview conditions in the hero block with an instant `✕ Now` reset button.
- **Native Mobile Pull-to-Refresh:** Smooth gesture with resistance, haptic feedback (`vibrate`), and animated status pill to refresh forecasts on the fly.
- **Astronomy (Sun & Moon):** Dynamic SVG sun arc with sunset/sunrise countdown and polar day/night handling, plus Moon Phase with illumination % and days to next full/new moon (hemisphere-aware).
- **Air quality and pollen** — European AQI and hourly estimates for six pollutants. Pollen data is shown where available.
- **Coastal Water Temperature:** Sea surface temperature and wave height for coastal cities (Open-Meteo Marine API with negative caching for inland locations).
- **Home Screen Layout Customization:** Rearrange sections using up/down controls or toggle visibility in Settings.
- **Sea-Level Pressure:** Dedicated card showing the current reading (mmHg, hPa, or inHg), a 24-hour history curve, the 6-hour change and trend when a reading is available within ±30 minutes of 6 hours ago, and a dashed standard sea-level pressure reference (760 mmHg / 1013 hPa / 29.92 inHg). Daily maximum UV index is shown in the daily forecast on `/forecast/`, and air quality stays in its own card.
- **Precipitation** — The next two hourly intervals and a 24-hour chart. An end time such as 13:00 describes the preceding hour. The forecast cannot pinpoint when rain will start.
- **Hourly forecast** — Scroll through 24 hours and select a time to see the details.
- **Daily Forecast (up to 16 days):** Weekly summary on Home and detailed breakdown on `/forecast/`, including daily maximum UV index and a lower-accuracy note beyond day 10.
- **City Search & Geocoding:** Powered by Open-Meteo Geocoding API (300 ms debounce, queries starting at 2 characters, up to 8 results with region/country, automatic request cancellation, localized queries).
- **Favorites:** Fast local storage of favourite locations (`localStorage`), quick switching, and cached temperature previews on `/favorites/`.
- **Settings:** City selection, GPS geolocation request, last updated status, theme (System / Light / Dark), language switcher (English / Russian), section customizer, weather alerts configuration, server push alerts toggle, and iOS installation guidance.
- **Languages and units** — English and Russian. Initial units follow your browser locale. Adjust them in Settings.
- **Weather alerts** — Choose notifications while the app is open, background alerts, or both. The channels share rain, frost, severe weather and quiet hour settings. Quiet hours run from 23:00 to 07:00 in the selected city. Critical alerts can still come through.
- **Statistics** — With the Worker configured, Gradus records a random browser ID, platform, language and time once per UTC day. You can turn this off in Settings. Background push uses a separate subscription with the selected place, rounded coordinates, time zone and delivery details. The Worker cleans up usage events after 90 days and alert history after 30 days. The admin panel at `/stats/` counts active browsers and subscriptions separately. New sessions save the admin token on the device only if requested.
- **Temperature icons** — The tab icon shows temperature in your chosen unit. The optional app badge shows positive whole numbers only.
- **Platform-Specific PWA Prompts & Onboarding:** Native 1-click install banner on Android (`beforeinstallprompt`), top banner with animated step-by-step instructions for iOS Safari, and smart push alert onboarding banner on first standalone launch.
- **Precipitation Map:** Gradus loads MapLibre when you open `/map/` over OpenStreetMap basemap tiles. It shows RainViewer radar imagery where covered and switches to hourly ECCC GDPS (15 km) precipitation forecasts outside radar coverage, including Russia and Belarus. A connection is required for map and layer tiles.
- **Offline Mode & Caching:** Two-layer cache (in-memory `Map` + versioned `localStorage` with LRU eviction, 8-city cap, and 1 MB budget), SWR strategy (fresh < 15 min, stale < 6 hours, offline fallback with timestamp).
- **Weather icons** use bold shapes to make rain, snow and thunderstorms easy to tell apart on small screens. Day and night variants switch at local sunrise and sunset.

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

### 1. GitHub Pages (Primary)

Live applications: **`https://gradus.website/`** and **`https://zeklop.github.io/weather/`**

Both deployments are updated automatically on every push to `main`: one workflow builds two variants (root for the custom domain, `/weather` subpath for GitHub Pages) and deploys each to its target.

To build for a repository subpath deployment:

```bash
PUBLIC_BASE_PATH=/weather npm run build
```

Automated CI/CD is configured in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It runs on pushes to `main` or manual trigger (`workflow_dispatch`), validates checks and tests, generates static assets, and deploys to GitHub Pages.

Repository configuration: `Settings → Pages → Build and deployment → Source: GitHub Actions`.

### 2. Custom Domain / Root Mode (`PUBLIC_BASE_PATH=''`)

When serving from the root of a domain (e.g. `https://weather.example.com/`):

```bash
PUBLIC_BASE_PATH='' npm run build
# or simply:
npm run build
```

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

Also set `APP_ORIGIN` in `wrangler.toml` to the frontend origin (e.g. `https://<user>.github.io`) so CORS only allows the app, and keep `APP_BASE_PATH` in sync with `PUBLIC_BASE_PATH` (`/weather` on GitHub Pages, `""` for root deploys).

Then build the frontend with `PUBLIC_PUSH_WORKER_URL` and `PUBLIC_VAPID_KEY` environment variables. If these variables are omitted, the application runs in 100% static zero-backend mode with graceful fallback.

---

## Installing PWA on iOS (Safari)

1. Open **`https://gradus.website/`** in Safari on iPhone.
2. Tap the **Share** button (box with an upward arrow in the bottom toolbar).
3. Scroll down and select **«Add to Home Screen»**.
4. Tap **«Add»** in the top right corner.
5. Open **Gradus** from your Home Screen. In Settings, you can enable the temperature badge on supported devices.

---

## Installing PWA on Android (Chrome)

1. Open **`https://gradus.website/`** in Chrome on Android.
2. Tap the menu button (**⋮**) and choose **“Add to Home screen”** / **“Install app”** — or tap the install banner that appears at the top of the app.
3. Confirm the installation.
4. Launch the app from your Home Screen — the icon is named **«Gradus»** — for a native standalone fullscreen experience with offline support and a live temperature badge on the icon (badge rendering also depends on your launcher).

---

## Installing PWA on Desktop (Mac / Windows via Chrome)

1. Open **`https://gradus.website/`** in Google Chrome on your Mac or Windows PC.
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
