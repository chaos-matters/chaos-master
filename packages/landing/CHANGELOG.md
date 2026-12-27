# Changelog — Chaos Master landing

Versioned independently from the app. Tag a release as `vA.B.C-web` (e.g.
`v0.1.0-web`) to deploy to production via the GitHub Actions workflow; pushes to
`main` that touch this package auto-deploy to the dev environment.

This file is internal (not surfaced anywhere on the site).

## [0.3.4] - 2026-12-27

### Added

- **Analytics choice and footer switch.** The landing page no longer puts the
  Google Analytics tag in `<head>`. It uses the shared analytics runtime
  (`packages/app/src/lib/analytics/analytics.ts`, `packages/core/src/analytics/`),
  showing a strip at the foot of the window (`AnalyticsBar.astro`) to ask
  visitors in the EU, the EEA, the UK, Switzerland and wherever their region
  can't be determined before loading Google Analytics, while reserving room at
  the bottom of the page and lifting fixed controls above it (`Hero.astro`,
  `Arcade.astro`, `global.css`). No Google Analytics script, request or cookie
  loads before a yes, declining clears existing Google Analytics cookies, and
  launch CTA clicks (`click_launch_app`, `click_launch_arcade`) go through the
  same runtime (`Base.astro`). The choice is shared with `lumenapeiron.com` via
  a first-party cookie (`la_analytics`, or `la_analytics_dev` on dev hosts) for
  up to six months, and the footer adds an **Analytics** switch
  (`Footer.astro`) so every visitor on a build with analytics can see and
  change it.

### Changed

- **Self-hosted Inter font.** `Base.astro` imports the shared `inter.css` from
  `packages/app/src/assets/fonts/inter/` and preloads the Latin subset instead
  of fetching stylesheets and fonts from Google Fonts.
  `scripts/generate-og-cover.mjs` embeds the local Latin woff2 as a `data:` URL
  so regenerating the social card needs no network.
- **Privacy Notice (`/privacy/`).** Updated (December 27, 2026) to describe
  where both sites ask before analytics starts, how the shared choice cookie
  works and how to turn analytics off in the app's Settings or the landing
  footer, and to update stored share-link retention to two years (or later if
  extended), deleted up to 90 days after that.
- **Dependencies and build config.** `astro` 7.4.7 -> 7.5.3 and
  `@astrojs/check` 0.9.10 -> 0.9.12 (`@astrojs/solid-js` stays on 7.1.2).
  Shared with app 0.9.17: `solid-js` 1.9.20 -> 1.9.21, `valibot` 1.4.2 ->
  1.6.0, `structurajs` 0.12.6 -> 0.12.10, `wgpu-matrix` 3.4.2 -> 3.4.3,
  `@webgpu/types` 0.1.69 -> 0.1.74 and `vite` 8.3.8 -> 8.4.6. `wrangler` is
  pinned to `4.157.0`. Removed `esbuild` and `esbuildOptions` targets ignored
  by Vite 8 from `astro.config.mjs`.

## [0.3.3] — 2026-12-25

### Fixed

- The Privacy and Help pages start below the header on phones. It covered the
  upper half of "Back to Lumen Apeiron", its middle included (#203).
- Phones narrower than 372 px no longer scroll sideways once the Studio demo
  has loaded, and "Launch app" in the header stays on one line there (#203).
- Links and buttons get at least 44 px on touch screens. With a mouse the
  page looks as it did (#203).

### Changed

- TypeGPU 0.12.0 -> 0.12.12 with its plugins (#186), and Vite 8.3.5 -> 8.3.8
  (#193), both shared with app 0.9.16.

## [0.3.2] — 2026-12-10

### Security

- Dependency updates shared with app 0.9.15: astro 7.4.5 -> 7.4.7,
  @astrojs/solid-js 7.0.2 -> 7.1.2, solid-js 1.9.18 -> 1.9.20.

### Changed

- The hero hides the Product Hunt badge for now, as the launch is over. The
  `SHOW_PRODUCT_HUNT_BADGE` constant in `Hero.astro` brings it back, with
  the same link, image and styles, for the next launch. Without it the tech
  pills sit under the buttons with the spacing they had before the badge.

## [0.3.1] — 2026-11-03

### Security

- Dependency updates shared with app 0.9.14 (#181): astro 7.3.2 -> 7.4.5,
  solid-js 1.9.11 -> 1.9.18, wrangler 4.103.0 -> 4.157.0.

### Changed

- The deploy workflows build on Node 24, as the app's workflows do. Astro
  7.4.5 refuses to run on a Node 22 release older than 22.23.4.

## [0.3.0] — 2026-10-31

### Product Hunt

- The hero carries the Product Hunt badge for the Lumen Apeiron launch, between
  the two buttons and the tech pills. Their own image, keyed to the launch post
  id (1252539); `theme=dark` is the variant drawn on `#221D21`, so it sits on
  the black hero instead of punching a white card through it. Nothing to add to
  a CSP — this package ships no `_headers`.

### Lumen Arcade

- Beats, Director and Arena join Teach, Cinema and Duel as live modes, each
  with a paragraph on what the agent does in it. The "On the horizon" row
  shows only while a mode is still to come, so it is gone for now.

### Privacy and support

- `/privacy` and `/support`, linked from the footer. The privacy notice says
  what stays on the device, what the site and app handle and why, how long it
  is kept and who runs it; the support page covers requirements on the web,
  iPhone, iPad and Android, saving flames, purchases and how to reach us.

### Search

- `llms.txt` at the site root: a plain-text map of the site for language
  model tools, alongside the app host's own.
- `robots.txt` is generated at build time (`src/pages/robots.txt.ts`):
  production allows crawling and names its sitemap, while the dev deploy,
  built with `build:review`, answers `Disallow: /` and marks every page
  `noindex, nofollow`.

### Fixes

- A 2D flame turns with its own `camera.rotation`, on every mount
  (`FlameView.tsx`), as it does in the app.

### Tooling

- `astro check` type-checks the landing as part of the root `typecheck`, with
  the app's and core's sources resolved through `tsconfig.json`.
- `valibot` `1.2.0` to `1.4.2` (dependabot).

## [0.2.1] — 2026-09-10

### Security

- **astro** bumped `^5.18.2` → `^7.2.8` and `@astrojs/solid-js` bumped `^5.1.0` → `^7.0.2` to resolve GHSA-26w7-cxv4-gfx2 (RCE via libheif in AVIF image optimization).
- Aligned workspace Vite dependency to `^8.3.0` matching Astro 7 runtime requirements.

## [0.2.0] — 2026-09-04

### Lumen Arcade

- A section between Features and Studio for the WebMCP story: what an agent
  can do in the editor, the three live modes, and a CTA to
  `lumenapeiron.com/arcade`. Its clicks are counted as their own
  `click_launch_arcade` event — the existing handler matched the site root
  only, so every Arcade click would have gone unrecorded.

### Brand

- **The Deep C mark** replaces the infinity ribbon in the favicon and the nav
  lockup: a heavy band with three ember marks in its mouth, two flat inks and
  no gradient, so it survives being 16 pixels tall.
- **Deep C palette.** The chrome drops the app's blue ramp for ember as its
  single accent. Ember is never a solid behind white text (2.68:1); the
  primary CTA is frosted ember glass instead. The navy tints behind flame
  plates, the modal and the orbit cards become graphite at equal luminance.
  Solar, rose and the rest land as data colours only.
- **Social card rebuilt** around the mark: hero flame, then mark, wordmark and
  "The Chaos Master" as a subtitle. The mark is read from `favicon.svg` at
  generation time, so the card cannot drift from the favicon. 269 KB, under
  the 300 KB where WhatsApp stops showing a large preview.
- "Formerly Chaos Master" is gone from the hero and the meta description, and
  the third hero badge is now WebMCP.

### Maintenance

- A `landing-dev` entry in `.claude/launch.json`: the package had no preview
  config, so any visual change needed a full build to see.

## [0.1.3] — 2026-07-24

### Analytics

- **GA4** wired into the base layout (`PUBLIC_GA_ID`, committed default in
  `.env`): gtag snippet plus a `click_launch_app` event for CTA clicks through
  to the app, matched on the `lumenapeiron.com` hostname _and_ the site root so
  neither in-page nav clicks (`#features`, `#gallery`, …) nor the Discord
  invite (served by the app Worker at `lumenapeiron.com/discord`) count as
  conversions.

### Maintenance

- **astro** bumped `^5.6.1` → `^5.18.2` — aligns the manifest with the version
  the lockfile already resolves and clears the Dependabot alerts.
- Legacy `about.chaos-master.com` route dropped from `wrangler.jsonc` after
  the zone redirect cutover.

## [0.1.2] — 2026-07-17

### Rebrand

- The site is now **Lumen Apeiron** (formerly Chaos Master): wordmark, hero
  lede, CTAs, gallery kicker, and "Open in…" labels renamed; app links point at
  `lumenapeiron.com` and the site moves to `about.lumenapeiron.com` (`astro.config`
  `site`, `wrangler.jsonc` custom domains — the legacy `about.chaos-master.com`
  route stays bound until the zone redirect flips).
- **SEO/OG baseline**: canonical URLs, `robots.txt` + `sitemap.xml`, landscape
  branded `og-cover.jpg` (2400×1260) with dimensions/alt/site_name —
  regenerable via `scripts/generate-og-cover.mjs`.

### Features section

- **Audio flames**, **Flame genetics**, and **Sonification** promoted from
  "coming soon" to the shipped grid (now a full 3×3) with new stroke-style SVG
  icons (lineage motif, speaker-wave).
- **Fractal Universe** added to the "On the horizon" row (ringed-planet icon),
  alongside VR fractal worlds, Flame games, and Server-side HQ render.

## [0.1.1] — 2026-06-26

### Studio

- **Animate** now rolls a non-repeating random preset (die icon) with two new
  moves.
- Transform **probability** and **variation weights** are scrubbable like the
  affine coefficients; probability shows its normalized share, and reset restores
  all of them.
- **Open in Chaos Master** button encodes the live Studio flame into the app's
  `?flame=` link.

### Changed

- **Footer version pill**: version + commit-sha chip mirroring the app.
- **Static-preview notice**: a subtle chip explains when previews are stills (no
  WebGPU / GPU device-loss) so the page doesn't read as frozen.
- Community lede reworded to mention custom variations; redundant license line
  dropped.

### Fixed

- **Enchanted Rose** now renders the app's `example34` (red rose) instead of the
  unrelated yellow `example44` — colour / grade match the app, poster
  regenerated, `example34` camera descriptor restored, and `cliffordCsch2` author
  corrected (`deluksic` → `unknown`).

## [0.1.0] — 2026-06-25

Initial marketing landing page (`about.chaos-master.com`) for the Chaos Master
WebGPU IFS flame generator.

### Live rendering

- Real-time GPU flames using the **app's actual renderer** (Flam3 / AutoCanvas /
  WheelZoomCamera), not a custom one — hero, gallery, community cards, and an
  interactive Studio demo.
- **Static-poster fallback** ("live by default, poster on failure"): every flame
  has a high-res poster rendered from the real renderer; shown when WebGPU is
  unavailable or the GPU device is lost. Posters generated via a headed-Playwright
  capture harness (`scripts/capture-posters.mjs`).
- **Device-tiered point budget** (`pointCountPerBatch`): 1e5 on mobile / 1e6 on
  desktop, for smooth motion without OOM. Off-screen flames unmount to bound
  concurrent GPU contexts.

### Interactivity

- Hero: live flame with cursor parallax + scroll drift.
- Gallery: hover-tilt plates; the 3D Shells plate spins (hover / tap) with
  drag-orbit + pinch-zoom.
- Community 3D cards (Enchanted Rose, Earth Flame): drag-orbit, pinch-zoom,
  hover-spin (desktop) / tap-to-toggle-spin (touch).
- Studio "the math, live": scrubbable affine transforms, drag-pan + pinch/scroll
  zoom on the viewport, and an "animate" button that morphs the flame.
- **Explore Earth Flame** modal: 6 palette variants with a poster-thumbnail
  switcher and an auto-play that morphs between them.
- "Open in Chaos Master" share links on every flame.

### Content & assets

- IFS-inspired SVG favicon + nav brand mark; footer with app icon set.
- New app variations used by the landing's Earth Flame: `sphere3D`, `starfield3D`.
- Landing-only flame overrides (camera / grade) that leave the shared app
  examples untouched (`overrideFlame`).

### Mobile / touch

- HTTPS dev server (basic-ssl) so phones get a secure context (WebGPU requires
  one) + a scannable QR on `pnpm start`.
- Touch: pinch-zoom (iOS-safe), tap-to-spin, Android-robust affine scrubbing.
- Dev-only remote console piping to the dev terminal (`PUBLIC_REMOTE_LOG`).

### Deploy

- Cloudflare static-assets workers: prod `about.chaos-master.com`, dev
  `about.dev.chaos-master.com`.
- GitHub Actions: prod on a `vA.B.C-web` tag, dev on `main` pushes touching the
  landing package.
