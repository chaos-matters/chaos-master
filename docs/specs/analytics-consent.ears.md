# Analytics consent: EARS requirements

**Version:** 0.9.16 (`packages/app/package.json`), landing 0.3.3 (`packages/landing/package.json`)
**Date:** 2026-12-26
**Scope:** Who the web app and the landing page ask before Google Analytics
starts, what loads before, after and without an answer, how the answer is kept,
changed and carried between tabs, and where the question sits on each site. It
does not cover which events the app sends (unchanged) or the phone apps, which
contain no analytics.

**Source:**

- `packages/core/src/analytics/regions.ts`: the asked countries and the clock lists
- `packages/core/src/analytics/decision.ts`: the decision table and the trace parser
- `packages/core/src/analytics/answerCookie.ts`: the answer cookie, Google's cookies
- `packages/app/src/lib/analytics/analytics.ts`: the runtime both sites share
- `packages/app/src/lib/telemetry.ts`: the app's wiring, ids and hosts
- `packages/app/src/lib/analytics/barSpace.ts` and `packages/app/src/styles/index.css`: the app's strip
- `packages/app/src/components/AnalyticsBar/AnalyticsBar.tsx`: the app's question
- `packages/app/src/components/HelpModal/AnalyticsSetting.tsx`: the Settings row
- `packages/landing/src/lib/analytics.ts`, `packages/landing/src/components/AnalyticsBar.astro`,
  `packages/landing/src/components/Footer.astro`: the landing page's question and switch

**Tests:**

- `packages/core/src/analytics/regions.test.ts`, `decision.test.ts`, `answerCookie.test.ts`
- `packages/app/src/lib/analytics/analytics.test.ts`: the runtime on a fake page, two tabs on one cookie jar, and the real page's time limit and listeners
- `packages/app/src/lib/analytics/barSpace.test.ts`: the strip's room and its resize
- `packages/app/src/lib/telemetry.test.ts`: the app's wiring in happy-dom
- `packages/app/src/components/AnalyticsBar/AnalyticsBar.test.tsx`, `packages/app/src/components/HelpModal/AnalyticsSetting.test.tsx`
- `packages/app/src/components/SessionRecorder/ReplaySpotlight.test.tsx`: the replay spotlight on the shorter page
- `tests/analytics-consent.ci.spec.ts`: the app's production build, Google Analytics routed and counted
- `tests/landing-analytics.ci.spec.ts`: the landing build, Google Analytics routed and counted
- The gaps are listed by ID at the end.

---

## Requirements

### REQ-AC-001: Who is asked

The sites shall ask a visitor whose clock is in the EU, the rest of the EEA,
the UK, Switzerland or Svalbard and Jan Mayen, or is UTC or names no zone,
without looking the country up. Any other clock, a fixed offset such as
`Etc/GMT-1` included, looks the country up; a country inside those regions,
unknown, missing or Tor is asked. Only a clock outside **and** a country
outside count without asking. European zones outside the EU, such as
`Europe/Kyiv` and `Europe/Belgrade`, are asked by their clock;
`Europe/Moscow`, `Europe/Minsk`, `Europe/Istanbul` and the other zones listed
outside are not.

_(`core/src/analytics/regions.ts:122` (`clockAsks`), `:132` (`countryAsks`),
`:101` (`PLACELESS_ZONES`); `core/src/analytics/decision.ts:26` (`decide`). Held by
`core/src/analytics/decision.test.ts:78` (`decide`), which runs the whole table,
`core/src/analytics/regions.test.ts:36` "asks in every EU country, the rest of the EEA, the UK and Switzerland",
`core/src/analytics/regions.test.ts:42` "asks in the EU territories with codes of their own, and Svalbard",
`core/src/analytics/regions.test.ts:141` "leaves an offset with no place to the country",
`tests/analytics-consent.ci.spec.ts:228` "is asked when the clock is outside but the country is inside")_

### REQ-AC-002: The country comes from the page's own address

**When** the clock is outside the regions, the runtime shall read the country
from `/cdn-cgi/trace` on the page's own origin, without credentials, and shall
keep it for that page only. **If** the lookup fails, answers without a `loc`
line or takes longer than 3 seconds, **then** the visitor shall be asked.

_(`lib/analytics/analytics.ts:274` (`traceCountry`), `:170` (`lookUp`), `:95`
(`LOOK_UP_TIMEOUT_MS`). Held by
`lib/analytics/analytics.test.ts:231` "asks when the look-up fails or gives no country",
`lib/analytics/analytics.test.ts:479` "asks when the country look-up takes longer than 3 seconds")_

### REQ-AC-003: No Google Analytics before a yes

**While** a visitor is asked, is waiting for the lookup, or has said no, the
sites shall load no Google Analytics script, create no `dataLayer` or `gtag`,
and make no request to Google's tag or analytics addresses, also on the next
visit after a no.

_(`lib/analytics/analytics.ts:152` (`startCounting`) is the only place the tag
is added. Held by `lib/analytics/analytics.test.ts:130` "asks without a look-up and loads no Google Analytics",
`tests/analytics-consent.ci.spec.ts:138` "no Google Analytics before a yes, after a no, or the next time",
`tests/landing-analytics.ci.spec.ts:119` "no Google Analytics before a yes, after a no, or the next time")_

### REQ-AC-004: Old Google Analytics cookies go

**When** a visitor is asked or says no, the runtime shall expire Google
Analytics' cookies (`_ga`, `_ga_<id>`, `_gid`, `_gat`) on the host and on
every parent domain short of the top-level one. A visitor counted without
asking keeps them.

_(`lib/analytics/analytics.ts:164` (`stopCounting`);
`core/src/analytics/answerCookie.ts:114` (`expiredCookies`). Held by
`lib/analytics/analytics.test.ts:171` "removes Google’s cookies from earlier visits when it asks",
`lib/analytics/analytics.test.ts:249` "leaves Google’s cookies alone when it counts without asking")_

### REQ-AC-005: Events before a yes are dropped

**When** a visitor says yes, the tag shall load once and shall send the page's
own first commands, and no event asked for before the answer: not the app's
`app_init`, not a launch click on the landing page.

_(`lib/analytics/analytics.ts:235` (`answer`). Held by
`lib/analytics/analytics.test.ts:142` "loads the tag once on a yes and never sends what was asked for before",
`tests/analytics-consent.ci.spec.ts:180` "a yes loads the tag once, without what was asked for before it",
`tests/landing-analytics.ci.spec.ts:193` "a launch click before the yes is never sent, one after it is")_

### REQ-AC-006: Events during the lookup are held

**While** the country is looked up, the runtime shall hold up to 32 events;
**when** the visitor turns out not to be asked, it shall send them after the
page's first commands, so `app_init` still counts; **when** the visitor is
asked, it shall drop them.

_(`lib/analytics/analytics.ts:243` (`track`), `:92` (`HELD_EVENTS_MAX`). Held by
`lib/analytics/analytics.test.ts:189` "holds the events while the country is looked up, then sends them",
`lib/analytics/analytics.test.ts:217` "asks and drops the held events when the country is inside",
`lib/telemetry.test.ts:135` "counts a visitor outside without a word, app_init included",
`tests/analytics-consent.ci.spec.ts:208` "is counted as before, with no question, app_init included")_

### REQ-AC-007: The answer cookie

The runtime shall keep the answer in a first-party cookie that holds only the
answer and its version (`v1-yes` or `v1-no`), with `Max-Age` of 182 days,
`Path=/`, `SameSite=Lax` and `Secure`. On `lumenapeiron.com` and
`about.lumenapeiron.com` it is `la_analytics` for `Domain=lumenapeiron.com`;
on `dev.lumenapeiron.com` and `about.dev.lumenapeiron.com` it is
`la_analytics_dev` for `Domain=dev.lumenapeiron.com`; on any other host it is
`la_analytics`, kept to the host. **If** cookies are blocked, **then** the
answer shall hold for the page and the visitor is asked again next time.

The cookie is written by the page's script, so Safari may drop it after seven
days without a visit; 182 days is the most it lasts, and the notice says "up
to six months".

_(`core/src/analytics/answerCookie.ts:37` (`answerCookieSpot`), `:49`
(`answerCookie`), `:19` (`ANSWER_MAX_AGE_SECONDS`). Held by
`core/src/analytics/answerCookie.test.ts:11` "shares one cookie between the two live sites",
`core/src/analytics/answerCookie.test.ts:16` "gives the two dev sites a cookie of their own name and domain",
`lib/analytics/analytics.test.ts:515` "holds the answer for the page, and asks again next time")_

### REQ-AC-008: A stored answer decides

**When** a page starts with a readable stored answer, the runtime shall count
on a yes and stay off on a no, without asking and without a lookup. A dev site
never reads the live cookie.

_(`lib/analytics/analytics.ts:218` (`start`); `core/src/analytics/answerCookie.ts:69`
(`readAnswer`). Held by `lib/analytics/analytics.test.ts:284` "counts on a stored yes without a look-up",
`lib/analytics/analytics.test.ts:293` "keeps everything off on a stored no and removes Google’s cookies",
`lib/analytics/analytics.test.ts:307` "reads the dev cookie on a dev site and not the live one")_

### REQ-AC-009: A no after a yes stops every hit

**When** a counted visitor says no, the runtime shall set
`window['ga-disable-<id>']`, send nothing more, and expire Google Analytics'
cookies.

_(`lib/analytics/analytics.ts:164` (`stopCounting`). Held by
`lib/analytics/analytics.test.ts:323` "stops every hit and removes the cookies on a no after counting",
`tests/landing-analytics.ci.spec.ts:161` "a yes loads the tag once; the footer takes it back")_

### REQ-AC-010: A yes after a no starts at once

**When** a visitor who said no says yes, the runtime shall start counting on
that page, and shall add the tag only the first time.

_(`lib/analytics/analytics.ts:152` (`startCounting`). Held by
`lib/analytics/analytics.test.ts:346` "starts at once on a yes after a no, and loads the tag only once")_

### REQ-AC-011: The app's question

**While** the app's visitor is asked, the app shall show, at the foot of the
window, "Can we count your visits with Google Analytics? It sets cookies.", a
link to the privacy notice, and the buttons No and Yes with one class between
them, nothing focused and nothing to close it unanswered. The question shall
be first in `<body>`, a region named Analytics, and shall be read out once by a
polite status line a moment after it shows. The strip is dark unless the page
is light, and both answers have the same outline, `--neutral-500`: 4.2:1
against the dark strip and 4.5:1 against the light one, computed from the
tokens.

_(`AnalyticsBar/AnalyticsBar.tsx:140,149` (`answer`), `:110` (`setAnnounced`);
`AnalyticsBar/mountAnalyticsBar.tsx:22` (`prepend`);
`AnalyticsBar/AnalyticsBar.module.css:82` (`border`). Held by
`AnalyticsBar/AnalyticsBar.test.tsx:70` "asks with a link to the notice and two equal answers",
`AnalyticsBar/AnalyticsBar.test.tsx:158` "reads the question out once, a moment after it is shown")_

### REQ-AC-012: The app's question has room of its own

**While** the question is open and not stepped aside, the app shall set
`data-analytics-bar` and `--la-analytics-bar` on `<html>`, give `<html>` the
page's background, size `<body>` to the window less the strip and make it the
box fixed layers are placed in. The pages that fill the window, the timeline,
the welcome card, the Arena's panels, and the code that measures the window (the phone
rail, the pull-up menu, the floating actions, the recorder dock, the tour and
the replay spotlight) shall take the shorter page. **When** the strip's height
changes, the app shall send one `resize` event, and none for the same height.

_(`lib/analytics/barSpace.ts:31` (`publishAnalyticsBarSpace`), `:20`
(`stageHeight`); `styles/index.css:65-80` (`data-analytics-bar`);
`SessionRecorder/ReplaySpotlight.tsx:182` (`stageHeight`);
`WelcomeScreen/WelcomeScreen.module.css:32` (`min-height`). Held by
`AnalyticsBar/AnalyticsBar.test.tsx:103` "takes a strip of its own while it is open, and gives it back",
`lib/analytics/barSpace.test.ts:29` "sends one resize per change and none for the same number",
`lib/analytics/barSpace.test.ts:45` "cannot loop through a listener that measures again",
`SessionRecorder/ReplaySpotlight.test.tsx:88` "opens on the control while the analytics strip shortens the page",
and in CI by `tests/analytics-consent.ci.spec.ts:105` "leaves the bottom bar clear of the floating buttons";
the rest of the layout is a gap, below.)_

### REQ-AC-013: The app's question steps aside

**While** show mode is on, or a text field has the focus on a device whose
pointer is coarse, the question shall be hidden and give its room back, and
shall return after.

_(`AnalyticsBar/AnalyticsBar.tsx:81` (`takesRoom`), `:38` (`bringsUpKeyboard`). Held by
`AnalyticsBar/AnalyticsBar.test.tsx:118` "steps out of the way in show mode and comes back after it",
`AnalyticsBar/AnalyticsBar.test.tsx:133` "steps out of the way while a touch keyboard is up")_

### REQ-AC-014: The app's Settings row

**Where** the build has analytics, the Settings modal shall offer a Google
Analytics box with a link to the privacy notice, ticked while visits are
counted; an untick shall be a no and a tick a yes, for every visitor.

_(`HelpModal/AnalyticsSetting.tsx:25` (`analyticsStatus`). Held by
`HelpModal/AnalyticsSetting.test.tsx:43` "shows visits counted without asking, and an untick is a no",
`HelpModal/AnalyticsSetting.test.tsx:56` "shows a no, and a tick is a yes",
`HelpModal/AnalyticsSetting.test.tsx:38` "is not there on a build or a host without analytics")_

### REQ-AC-015: The landing page's question

**While** the landing page's visitor is asked, the page shall show the same
words, the privacy link and two equal buttons at the foot of the window, set
`data-analytics-bar` and `--analytics-bar-h` on `<html>`, keep room for the
strip at the end of the page, shorten the first screen by it and stand its own
fixed buttons on it. Both answers have the same outline, 4.3:1 against the
strip, computed.

_(`landing/src/components/AnalyticsBar.astro:64` (`data-analytics-bar`), `:98`
(`start`), `:151` (`border-color`); `landing/src/styles/global.css:889` (`data-analytics-bar`);
`Hero.astro:111` (`min-height`). Held by
`tests/landing-analytics.ci.spec.ts:119` "no Google Analytics before a yes, after a no, or the next time"; the
layout itself is a gap, below.)_

### REQ-AC-016: The landing footer's switch

**Where** the landing build has analytics, the footer shall offer an Analytics
switch that shows the answer and changes it, for every visitor.

_(`Footer.astro:72` (`data-analytics-switch`), `:137` (`answer`). Held by
`tests/landing-analytics.ci.spec.ts:161` "a yes loads the tag once; the footer takes it back",
`tests/landing-analytics.ci.spec.ts:221` "counts as before, with no question")_

### REQ-AC-017: Builds and hosts without analytics

**Where** a build has no id and no preview flag, or is the phone apps' build,
the sites shall show no question, no Settings row and no footer switch, and
shall load no Google Analytics. On `localhost` the app shall not start
analytics even with an id.

_(`lib/telemetry.ts:90` (`initTelemetry`), `:36` (`isLocalhost`), `:78`
(`showQuestion`); `landing/src/lib/analytics.ts:27` (`analytics`). Held by
`lib/telemetry.test.ts:85` "has none on a build without an id",
`lib/telemetry.test.ts:94` "has none on localhost with an id")_

### REQ-AC-018: A preview build asks without Google Analytics

**Where** a build has no id and `VITE_ANALYTICS_PREVIEW=true` (app) or
`PUBLIC_ANALYTICS_PREVIEW=true` (landing), the sites shall ask, keep the answer
and show the switches as on a live build, on any host including `localhost`,
and shall never touch Google Analytics.

_(`lib/telemetry.ts:90` (`initTelemetry`); `landing/src/lib/analytics.ts:18`
(`askOnly`). Held by `lib/telemetry.test.ts:205` "asks on localhost in a preview build, and never touches Google Analytics",
`lib/analytics/analytics.test.ts:534` "asks and stores the answer, and never touches Google Analytics")_

### REQ-AC-019: The app reports the page without its query

**When** the app's tag starts, it shall configure Google Analytics with
`send_page_view: false` and send one `page_view` whose `page_location` has no
query, so share tokens never reach Google.

_(`lib/telemetry.ts:47` (`configure`). Held by
`lib/telemetry.test.ts:102` "asks a clock inside the regions, and loads nothing before a yes")_

### REQ-AC-020: An answer given elsewhere reaches the page

**When** a page is shown again (`pageshow`, including a return from the
back/forward cache, and `visibilitychange` to visible) or its window gets the
focus back, the runtime shall read the stored answer again and, where it differs from the page's state, apply it:
a no stops counting, expires Google Analytics' cookies and closes the
question; a yes starts counting and closes the question. Events asked for
before it stay unsent. No stored answer (expired, removed) changes nothing
until the next load.

_(`lib/analytics/analytics.ts:200` (`recheck`), `:309` (`watchAnswer`). Held by
`lib/analytics/analytics.test.ts:376` "stops counting here on a no given there",
`lib/analytics/analytics.test.ts:396` "starts counting here on a yes there",
`lib/analytics/analytics.test.ts:413` "closes the question here when the visitor answers there",
`lib/analytics/analytics.test.ts:436` "takes an answer given while it was still looking the country up",
`lib/analytics/analytics.test.ts:451` "changes nothing when the cookie is gone, until the next load",
`lib/analytics/analytics.test.ts:501` "reads the answer again on pageshow, on focus and when the tab is shown")_

### REQ-AC-021: A question that does not load leaves the page usable

**If** the question's chunk does not load, **then** the app shall stay asked,
with Google Analytics off, raise no unhandled error, and take the answer from
Settings.

_(`lib/telemetry.ts:78-88` (`showQuestion`). Held by
`lib/telemetry.test.ts:176` "stays usable when the question’s chunk does not load")_

---

## Coverage gaps

- REQ-AC-012 and REQ-AC-015: the tests read the attribute, the height and the
  resize each strip publishes, and the spotlight's geometry, not the layout.
  That no control, first picture or welcome-card button sits under the strip,
  at 320, 393, 852x393, 820x1180, 1180x820 and 1440x900, with 200% text and
  safe areas, is checked by hand in a browser.
- REQ-AC-011 and REQ-AC-015: the outline ratios are computed from the colour
  values, not measured on screen.
- REQ-AC-013: the touch keyboard is a fake `(pointer: coarse)` in happy-dom.
- REQ-AC-017: that the phone apps' bundle leaves out the question's chunk is
  read from the code (`__NATIVE_BUILD__` in `lib/telemetry.ts`), not measured.
- REQ-AC-020: `pageshow`, `visibilitychange` and `focus` are dispatched by hand
  in happy-dom; a real back/forward cache return and a second real tab are not
  tested.
- REQ-AC-007: Safari's seven-day limit is the browser's, not tested here.
- REQ-AC-004 on the dev sites: expiring Google Analytics' cookies there also
  expires a `_ga` for `Domain=lumenapeiron.com`, the live site's. Only our own
  testing meets it.
