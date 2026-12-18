# The browser door, the PWA, the boot path and offline mode

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## Browser login (the second door)

The app has two front doors into the **same** session. Telegram is the first:
`initData` proves the caller sits in a real WebView and `app/security.py`
re-verifies it on every request. The second is a username + password at
`production.safiacorporate.uz`, for people at a desk.

- **The credential belongs to the PROFILE**, keyed by `identity.profile_key`
  (`web_credentials` table). Several Telegram accounts holding one profile share
  one login, exactly as they share everything else that profile owns.
- **A browser session is not a different identity.** `web_auth.session_identity()`
  resolves the profile to the very same `(telegram_id, role, role_id, role_ref)`
  tuple a Telegram login produces (a stand-in one when nobody holds it in
  Telegram — «A login without Telegram» below), so page grants, capabilities, factory locks
  and ownership behave identically — nothing to keep in sync. The one difference:
  `roles: []`, because the role-switcher would move the session to a profile the
  password was never issued for.
- **`security.py` accepts exactly ONE thing besides initData**: a JWT carrying
  `web: True`. A Telegram-issued token still cannot be replayed from a browser.
  Because that token is the whole proof, it is checked against the DB on every
  request — a disabled login or a bumped `token_version` dies immediately.
- **A browser can hold SEVERAL sessions at once** — the profile wallet
  (`utils/profileWallet.js`). The header menu's «Yangi profil qo'shish» asks for
  another profile's username + password (Telegram still deep-links the bot's
  register flow), and that profile joins the menu beside the current one instead
  of replacing it; tapping a row swaps the active token, no password. Only the
  JWT is stored, never the password, and each row keeps its OWN «remember me»:
  ticked → localStorage, unticked → sessionStorage, mirroring `session.js` so a
  colleague added for one shift is gone when the tab closes. A switch VALIDATES
  the stored token against `/api/auth/web/session` before committing and puts the
  old one back if it is dead (expired, `token_version` bumped), then re-asks that
  profile's password — a row is never silently dropped. «Chiqish» signs out of
  the ACTIVE profile only and falls back to the next row; the login screen is
  only for the last one. Switching always does a full page load: per-page
  filters, scroll and fetched rows belong to the profile being left.
- **Lifetimes**: 12 hours unticked (sessionStorage), 30 days with «remember
  me» — in a browser. The Android app signs in for good (a year, renewed
  daily); see «The app stays signed in» under «The Android app».
- **`token_version` is the revocation handle.** Bump it to end every browser
  session for a profile (password change, reset, disable, rename, admin
  "sign out everywhere"). Telegram sessions never carry it.
- **A browser token is a session of ONE profile, never of its Telegram account**
  (2026-11-06, the audit). Its `sub` is merely the account that holds the
  profile, so anything that acts on the ACCOUNT is Telegram's door:
  `routers/auth._telegram_session_only` answers 403 to a `web` token on
  `POST /api/auth/switch-role`, `DELETE /api/auth/roles/{id}` and
  `DELETE /api/auth/me`. Before it, whoever knew a leader's browser password
  could post `{"role_ref": 0}` and receive an admin JWT when the account that
  holds that leader profile was also an admin. `POST /api/auth/language` is
  deliberately NOT refused — a browser user's language reaching their DMs is
  the feature.
- **A revoked browser token is refused even beside valid initData**
  (`security._web_token_live`, `_check_init_data`). Valid initData proves only
  that SOME Telegram user opened the mini app — the endpoints behind the guard
  check a token's signature and expiry alone — so a disabled login, a reset
  password or «sign out everywhere» used to be undone by pairing the old token
  with anybody's initData. A `web` token must be live whatever else rides with
  it. Still NOT closed: removing an admin or a profile holder does not bump
  `token_version`, so that browser token stays honoured (it is the next
  finding of the audit, not this one).
- **A standing that cannot be READ is 503, never 401** (2026-11-20; found
  while looking into reported sign-outs, which turned out to be the mini app's
  «no pages» screen — `docs/registration.md` — not this). `_web_token_live` used to read any
  exception of its DB check (the pool full — 15/15 has been measured — or
  Postgres refusing a connection during a worker swap) as «revoked» → 401, and
  `utils/api.js` drops the token on every 401: one busy minute could sign
  browser users out. It now raises 503 («Session check unavailable»), logged as
  `WEB-LOGIN liveness_unreadable`: still refused, token kept. Telegram sessions
  were never affected — initData needs no DB read.
- **«Forgot password» ASKS the holder first** (from 2026-12-07 — before it
  issued a new password at once, once per account per 15 minutes,
  `FORGOT_COOLDOWN`, now gone): see «The sign-in guard» below. The per-IP throttles (login, forgot, impersonate) count
  by `speed_limit.client_ip`, like the action register — not the first
  `X-Forwarded-For` hop, which the caller types. The origin is reachable
  directly, where `CF-Connecting-IP` can be typed too, so from **2026-12-07**
  that header is believed only on a connection that really came from
  Cloudflare's ranges (docs/server-operations.md «The speed limit»).
  Firewalling the origin to Cloudflare's ranges is still the real fix, and is
  still a server step, not in the deploy.
- **An admin browser token ends with the admin row; removing a holder ends the
  holder's tokens** (2026-11-06, the audit). `web_auth.web_session_is_live`
  also asks, for a token whose `role` is `admin`, whether an `Admin` row for its
  `sub` still exists — every `/admin/*` route trusts that claim, and a removed
  admin kept a 30-day browser or 365-day app token. `admin/unassign` (both the
  admin and the role-row branch) bumps the profile's `token_version`
  (`web_auth.revoke_browser_sessions`): the token names the removed holder's
  account, and nothing about it changes when the holder row goes. A NEW
  credential starts at a random `token_version` (`new_token_version`), not 1 —
  a deleted profile's username can be derived again for a new profile, and its
  old `wv=1` tokens came back to life with the old claims.
- **JSON and form bodies are capped at 64 MB** (`app/body_limit`, the outermost
  middleware but one). FastAPI parses a body before any dependency, so the login
  and origin checks came after it, nginx lets 512 MB through for the uploads, and
  the origin is reachable directly: one 400 MB `POST /api/auth/web/login` was read
  into memory on the one worker. Counted on the declared length and on the bytes
  that arrive (chunked); multipart uploads keep nginx's limit; 413 JSON.
- **A token whose identity went stale is RE-ISSUED on the next page load**- **A token whose identity went stale is RE-ISSUED on the next page load**
  (2026-10-02). Every API call is answered from the claims INSIDE the token
  (`role_id`, `role_ref`, `full_name`, `sub`), and renaming a leader or moving
  them to another unit rewrites the profile and its registration rows — never
  a token already issued. `/api/auth/web/session` re-derived only the PAYLOAD,
  so the header showed the new name while every page asked as the person at
  sign-in, for up to 30 days: a renamed leader's cell PC read «Sizga yacheyka
  biriktirilmagan» over an assigned cell, and an admin's «open as» (a fresh
  token) could not reproduce it. Now `/session` compares the token with
  `session_identity` (`web_auth.stale_claims`) and, when they differ, returns
  `token` from `web_auth.reissue_web_jwt` — the current identity with the old
  token's `exp`, `app`/`iat` and `imp` carried over, so a re-issue never extends
  a session — and the boot in `AuthContext` swaps it in (same store, wallet row
  updated). Logged as `WEB-LOGIN claims_refreshed`. Until that reload a leader
  is still resolved right: `identity.viewer_profile_key` finds the registration
  the token names (`role_ref`) BEFORE narrowing by the token's unit, and
  `concerns._own_profile`, `cell_concerns._leader_cells` and
  `worker_concerns._viewer_scope` go through it instead of matching the
  token's (unit, name) themselves — never add a fourth such match.
- Passwords are PBKDF2-HMAC-SHA256 from the stdlib (`web_auth.hash_password`) —
  deliberately no native dependency on a pipeline that deploys straight to prod.
  **No login is locked any more** (2026-12-07): wrong passwords are counted per
  DEVICE (`services/signin_guard.py`, «The sign-in guard» below) — the 5-try /
  15-minute lockout on a login (`register_failure`, `locked_until`) only let a
  stranger shut its owner out once every password was a generated one. The
  per-IP throttle (refusals only) is in-process and deliberately secondary.
- **A new password is DELIVERED only to Telegram.** `web_auth.dm_credentials()`
  DMs every holder of the profile, and no create/reset/bulk response carries it
  back. A profile with no approved holder therefore gets no login — the admin UI
  says so rather than offering one that could not be delivered.
- **No password can be read back — and none is typed** (2026-12-07, «Every
  password is generated; none is readable» below). Until then an admin could
  reveal any password from a sealed copy (`password_enc`); that copy and
  `POST /api/profiles/admin/web-login/reveal` (now 410 `reveal_removed`) are gone.
- Admin surface: the **Profiles tab** (`pages/admin/WebLoginModal.jsx`) — a
  «Sayt logini» column plus one row action for create / reset / rename /
  disable / sign-out-everywhere / delete, and a bulk «create for everyone
  without one» scoped to the rows currently visible. Usernames are derived as
  `surname.initial` (`aripova.m`), widening to `surname.firstname` then a numeric
  suffix. `_deny_admin_profile` still applies: a capability grantee may never
  mint a browser password for an ADMIN profile.
- Self-service: «Profil» → «Yangi parol yaratish» (from 2026-12-07 — it was
  «Change password», a typed one), and «Forgot password» on the login screen,
  which asks the holder in Telegram first and always answers identically so it
  cannot be used as a membership oracle.
- Registration stays Telegram-only — it needs the bot to sign the profile claim.
  `/login` redirects to `/` outside Telegram.
- Audit: every change greps out of `backend/logs/app.log` under `WEB-LOGIN`
  (sign-in, self-reset, self-change, and each admin action with actor + target).
  Passwords never appear in it.
- **Excel exports now branch on the surface**: a browser session downloads the
  file, Telegram still DMs it. One decision point each side —
  `app/xlsx_delivery.py` and `utils/exportXlsx.js` — never re-derived per page.
  This supersedes the older "exports always go to the chat" rule for browsers.
- Telegram-only chrome (expand, fullscreen, safe-area insets) is gated on
  `utils/session.js` `inTelegram()`, which tests `WebApp.platform !== "unknown"`
  — `window.Telegram.WebApp` exists in every browser and proves nothing.

## The browser door as an INSTALLABLE APP (PWA)

From **2026-09-19** the browser door can be installed — «Safia IMS» on a
desktop, a home-screen icon on a phone, standalone (no browser chrome).
`frontend/public/manifest.webmanifest` names it, `public/icons/` is the
launcher art, `src/sw.js` is the service worker, `utils/pwa.js` owns the
runtime half (the `beforeinstallprompt` capture, the `appinstalled` mark, the
registration), `hooks/usePwaInstall.js` is what a component asks, and the ONE
surface is the «Ilovani o'rnatish» row in the header's profile menu — Chrome
and Edge get the captured prompt, an iPhone gets a two-line hint (Safari fires
no event; the route is the share sheet).

- **Never inside Telegram, and the gate fails CLOSED.** `registerWorker`
  registers nothing when `launchedByTelegram()` — the SDK's `platform`, OR
  `tgWebAppData` / `tgWebAppPlatform` in the launch URL, which is what a
  Telegram WebView whose copy of the SDK never loaded (the antivirus-intercept
  case) still carries. The mini-app is the primary device and its boot
  overlay, stale-chunk reload and update prompt were all tuned to a tab with
  no cache layer underneath it; iOS's WKWebView has no service worker anyway.
  Known bound: Telegram WEB (web.telegram.org) frames the same origin, so a
  person who also uses the browser door in that same browser profile has the
  mini-app iframe controlled by the worker they registered there — harmless
  (assets cache-first, navigations network-first), and not a registration.
  Lifting the bound is one condition and a separate decision.
- **`dist/sw.js` is WRITTEN BY THE BUILD** (`emitServiceWorker` in
  `vite.config.js`, a `writeBundle` twin of `emitBuildInfo`): it takes
  `src/sw.js` and fills in the build stamp and the precache list — `/` (the
  shell), every file under `dist/assets`, the icons (listed from `public/`, since
  Vite copies it on its own schedule) and the root statics. ONE cache per build,
  named by the stamp; activation drops every other build's cache, and
  `skipWaiting` + `clients.claim` make that immediate. Precaching is bounded to
  eight fetches at a time. An unchanged hashed asset comes out of the HTTP
  cache (immutable) — but chunk hashes CASCADE (a shared chunk's change renames
  nearly every chunk that imports it). From v4.324.1 the build stamp is out of
  the chunks (see «A deploy renames only what changed»), so a deploy with no
  frontend change renames nothing; a translation or shared-module edit still
  renames most of the graph. The one knob left here is the precache list
  `emitServiceWorker` writes — shrink it to the entry graph and let the rest
  cache on use if that cost ever matters.
- **What the worker does, and what it must never do.** A navigation to an SPA
  route: NETWORK FIRST with a 5 s timeout, the cached shell as the fallback —
  for offline, a slow origin AND an origin 5xx (nginx answers 502 during the
  backend restart every deploy performs, which is exactly when `UpdatePrompt`
  has just asked for a reload); a 4xx is never masked — and a plain offline
  page last. So a reload still fetches the deployed index.html and the reload
  keeps its meaning. `/assets/*`: cache first (content-hashed, immutable). Root
  statics, plus `/logo.png` for the boot screens: network first. **A failing
  Cache API degrades to plain network** (`safeOpen` / `safeMatch` / `safePut`
  in `sw.js`) — a storage refusal inside `respondWith` would otherwise turn a
  reachable server into a dead navigation — and a non-navigation is stored only
  when it is not HTML, because `serve_spa` answers any unknown path with the
  shell and a renamed static would otherwise park index.html under its URL.
  **Not intercepted at all**: anything non-GET, anything cross-origin (the
  worker's own CSP `connect-src` would refuse a font re-fetch), `/api/*`,
  `/bot/*`, `/health`, `/docs`, the backend's `/admin/*` routes (only `/admin`
  and `/admin/upload` are SPA paths — `SPA_ADMIN` in `sw.js` is a hand copy of
  `App.jsx`'s two `/admin` routes and must move with them), `/build.json`,
  `/sw.js`, and any navigation whose path names a file — an export opened in a
  new tab must reach the server on its own terms, because the shell fallback
  would otherwise answer a slow `.xlsx` with index.html.
- **Every cache lookup ignores `Vary`.** The CORS layer stamps `Vary: Origin`
  on assets, the Cache API honours it by default, and a module-script request
  carries an `Origin` header where a plain `fetch()` does not — so the entry
  chunk `fetch()` found was a MISS for the module loader and an offline start
  died on it (found in local testing before the first deploy). Assets are
  content-hashed, identical for every origin; `MATCH = { ignoreVary: true }`.
- **`sw.js` is served `no-store` and the manifest as
  `application/manifest+json`** (`serve_spa`), for the reason `build.json`
  is: Cloudflare caches `.js` by extension, and a pinned worker script pins the
  previous build's precache list for as long as the edge keeps it.
  `updateViaCache: "none"` at registration is the browser-side half.
- **The update model is unchanged.** `useAppUpdate` still polls `build.json`
  (never cached — no route matches it), and when it sees a newer build it
  nudges `registration.update()` so the new worker precaches the new build
  BEFORE the user presses reload. A tab left open keeps its old chunks in the
  old cache until the new worker activates; then a missing chunk 404s and
  `lazyWithReload` reloads, exactly as before.
- **The kill switch is ONE constant, and a ROLLBACK is not one.** There is no
  shell and no toggle: flip `PWA_ENABLED` in `utils/pwa.js` to `false` and
  deploy. The next load of the new bundle unregisters every worker of the
  origin and deletes the `safia-*` caches (`retireWorkers`), in every browser
  that opens the app — the old worker still serves that first load
  network-first, so the new bundle always arrives. It lives in the BUNDLE and
  not in a replacement `sw.js` on purpose: a worker that unregistered itself
  and re-navigated its clients (which, before `clients.claim()`, it does not
  even hold) would be re-registered by the bundle those clients then load, and
  loop. Rolling back to a commit WITHOUT `sw.js` removes nothing:
  `serve_spa` answers a missing file with index.html, the browser's update
  check refuses the HTML, and every registered worker stays exactly as it was
  — harmless (network-first navigations, cache-first hashed assets), but alive.
- **Icons are edge-cached by Cloudflare (~4 h, by extension) under fixed
  paths**, so a regenerated icon must change its file name (and the manifest's
  `src`) or it reaches nobody for hours.
- **Outside Telegram the safe-area insets follow the OS.** `index.css`'s
  `:root` defaults for `--tg-safe-bottom/left/right` are `env(safe-area-inset-*)`,
  because the installed app on an iPhone runs full-bleed under the home
  indicator (`viewport-fit=cover` + standalone) and every bottom-anchored
  surface pads by those variables; a desktop resolves them to 0 and Telegram
  still overwrites them from `main.jsx`. `theme-color` follows the in-app theme
  — `ThemeContext` rewrites the meta from the computed `--bg-base`, so the
  standalone title bar matches the header, and the ES5 boot script in
  `index.html` paints a stored «light» onto `data-theme` and the meta BEFORE
  the bundle runs, so a light-theme user no longer opens on a dark page under a
  dark bar; the manifest carries the dark values because dark is the default
  and a static manifest cannot follow a stored choice.
- **The icons are rendered from `public/logo.png` by `scripts/render-icons.py`**
  (Pillow — `backend/venv/bin/python scripts/render-icons.py`), all of them
  together — the four PWA icons, `favicon.ico`, the two PNG favicons and the
  apple-touch icon. From **2026-10-13** `logo.png` is the Safia IMS EMBLEM
  (the mascot inside a gold gauge ring, a bar chart in the ring's opening,
  on the site's ink `#0F1117`, transparent outside its inscribed circle):
  192/512 `any` keep those transparent corners (the favicon look), 192/512
  `maskable` put it on INK scaled to the 80% safe zone, the apple-touch icon
  is flattened onto ink. Never hand-edit one of them; re-run the script,
  which also deletes the previous tag's files — the outputs carry a suffix
  (`-v2`) that the manifest, index.html and `ROOT_STATICS` name, and a
  re-render bumps it (see the Cloudflare note). The sidebar / loader / login
  copy is `assets/logo-chrome.png` (192 px, palette-quantised, inlined).
  **The light theme has its own drawing** (2026-10-14): the same script
  derives it — the ink ground band becomes cream `#F4EAD9` (the brand gold at
  20% on white), every gold amount kept (the faded track stays gold-over-the-
  ground), the white bar turns light `--text-1` ink; the mascot and the gold
  disc are untouched — into `assets/logo-chrome-light.png` and
  `public/logo-light-v2.png` (the ES5 boot screens, through `palette().logo`).
  `components/ui/BrandLogo.jsx` is THE in-app logo: it renders both drawings
  and index.css shows the one for `data-theme` (CSS, never `useTheme`, so it is
  right from the first frame and outside every provider). Never put a bare
  `<img src={logoChrome}>` in the chrome again.
- An installed iOS app keeps its own storage, so the login is entered once
  more there; nothing else about the session model changes (`webSession`, the
  profile wallet and the JWT are exactly what the browser tab holds).
- Not built, on purpose: push notifications (Telegram is the notification
  channel), an offline data layer (every page is live data; `ProofCamera`'s
  upload queue is the one offline flow and predates this), and a Workbox
  dependency — the worker is ~140 lines whose every rule is stated above, and
  `vite-plugin-pwa` would have added a peer-dependency risk to a pipeline whose
  `npm ci` is a deploy.

## What a page load waits on — the boot path (2026-10-23)

The operator: «IT companies always find a way to reduce the load times». Every
page load used to wait through five steps IN A ROW — the app code (with all four
UI languages inside it) → the sign-in → /api/page-access + /api/my-capabilities
→ the page's own code → the page's data — each a network round trip through
Cloudflare. Four changes, all on the path EVERY page shares:

- **One language per reader.** `src/i18n/translations.js` stays THE file people
  edit (all four languages, one object literal — `const t = { … }; export
  default t;`, which the build plugin enforces), but it is no longer shipped
  whole: `i18nPacks()` in `vite.config.js` cuts it into `virtual:i18n/<lang>`
  modules (`{own, uz, en}` — the language plus whatever LangContext's fallback
  chain would take from Latin Uzbek and English), emitted as `JSON.parse('…')`.
  `src/i18n/packs.js` loads the reader's one; `main.jsx` renders after it
  arrives; an inline script the plugin injects into `index.html` starts its
  download (a `modulepreload`, which also puts it in the boot watchdog's view)
  before any app code runs. Boot JS went from ~2.7 MB to ~1.0–1.2 MB (the shared
  chunk that carried the dictionary, 2.1 MB → 23 KB). **Never import
  `translations.js` from anything a page load runs** — only the admin
  translations editor reads it, through `loadDictionary()` (`i18n/packs.js`)
  when its tab opens. A language switch loads the new pack FIRST, then moves
  `lang`.
- **A pack's file name lives only in `index.html`** (2026-11-03). The packs
  used to be `import("virtual:i18n/<lang>")`ed from `packs.js`, which wrote
  their names into the shared chunk ~220 others import — and a chunk's name
  hashes the names it imports, so ONE new UI string renamed ~234 of ~250
  build files and every phone re-downloaded the app (v4.389.0 did, for three
  strings). Now the build emits the four packs and the whole dictionary
  (`all`, the editor's) as chunks of their own, the plugin's inline script
  publishes their names as `window.__i18nPacks`, and `virtual:i18n/loaders` —
  what `packs.js` imports — reads them from there (dev keeps plain imports).
  A new string now renames those five files plus `index.html`, `sw.js` and the
  build lists, nothing else. **Never import `virtual:i18n/<lang>` or
  `translations.js` directly**: the `i18n-packs` plugin's `generateBundle`
  fails the build if a pack's name lands in any other chunk. The packs are
  emitted with `preserveSignature: 'strict'` — an app build otherwise strips an
  entry's exports, and a pack is nothing but its default export.
- **Not fixed: a page change still renames ~118 files.** The entry chunk
  names every lazy page (and Vite's preload map), and ~110 chunks import the
  entry for the shared code Rolldown put in it — so any change to any page's
  code renames the entry and all of those. Measured 2026-11-03 (one line added
  to `Kaizen.jsx` → 118 renamed); a backend-only deploy renames none.
- **The sign-in answer carries the permissions.** `/api/auth/webapp`,
  `/api/auth/web/session`, `/web/login` and `/web/impersonate` add `boot:
  {page_access, capabilities}` (`routers/settings.boot_extras`, through
  `routers/auth.with_boot`; the two GET endpoints answer from the same
  `page_access_payload` / `capabilities_payload`, so they cannot disagree), and
  `AuthContext.seedBoot` puts them in the query cache under the keys
  `usePageAccess` / `useCapabilities` read. A failure there never fails a
  sign-in — the hooks then fetch for themselves, as before.
- **The opened page's code downloads during the sign-in.** `lazyWithReload`
  gives each page `.preload()`; `ROUTE_PAGES` in `App.jsx` maps a path's first
  segment to its page and `preloadOpenedRoute()` fetches it at boot. «/»
  preloads the page a role without the overview is redirected to (remembered in
  `localStorage.homeRoute` by `RequirePage`). **A new page belongs in
  `ROUTE_PAGES`** — a page missing there still works, one round trip slower.
  The chunk-failure recovery both use is `utils/importRecovery.js`.
- **Inter is served from this site** (`src/assets/fonts/`, four subsets —
  Latin, Latin-ext, Cyrillic, Cyrillic-ext — under `unicode-range`, `@font-face`
  in `index.css`, SIL OFL in `OFL.txt`), not Google Fonts: that stylesheet was a
  render-blocking request to two more hosts before the first paint.

**The three slowest pages, 2026-10-24** (the operator named /staff, /leaders
and /zagruzka; measured on a copy of the 11 Sep production data):

- **/leaders fetches only the days it can show** — `GET /api/leaders?from=`.
  The register went back to 1 April (~20 MB on production, 6 MB on the
  September copy) and every visit downloaded, parsed and scored all of it to
  show one week. The kept build now holds its rows grouped by day
  (`leader_register.encode_days`, newest first — the rows were already sorted
  so), so a window is the front of that list and costs nothing to cut; without
  `from` the answer is byte-identical to before (the exclusion and cutoff admin
  tabs still ask for everything). `data_min` / `data_max` name the whole
  register's span. The page asks from `weekStartISO(startDate − (period + 6))` —
  the Δ chip's previous period and the sparkline's trailing window are the
  deepest it reads — and the window only WIDENS within a visit; an open start
  date asks for the whole history. **Anything new on the Monitoring tab that
  reads further back than that must widen `needFrom` in `Leaders.jsx`.**
- **The /leaders tab badges ask `?status=admin`** — the bare objection /
  late-proof lists are every open appeal plus the newest few hundred settled
  ones with verdicts and notes, downloaded on every visit to count a handful.
- **/staff asks for the unit's day and the live floor side by side**, and
  fetches no table until the day is known (`waitDay` in `Staff.jsx`; the Workers
  tab shows its skeleton meanwhile) — before, `/staff-live/today` waited for
  `/staff-live/live-from`, and the page fetched the date it showed LAST time
  first and the real day after it.
- **/api/heatmap answers are KEPT** (`services/kept_answer.py`, the shift
  report's rule made reusable): as they stand for 60 s, then served at once for
  up to 5 min while one fresh build runs behind them, never to a viewer who
  changed something since (`leader_register.last_write`). /zagruzka and
  Overview both read it. A change made by a background job (the live day's
  minute re-copy, a SAP upload) therefore reaches /zagruzka within one refetch,
  not at once.

## A page opens on what the device holds, and asks only for its period (2026-11-16)

The operator: «the pages that load from the API are still slow». Measured
that morning: the server answers a typical request in 11 ms (median of 179
endpoints on the 9 Nov copy) and the origin in ~20 ms, but every request
through Cloudflare's Warsaw route takes 160–220 ms on a warm connection and
320–410 ms on a new one. So the cure on our side is fewer and smaller round
trips; the route itself is the Cloudflare switch named in
`docs/server-operations.md` «A slow app».

- **The app opens on the last sign-in answer** (`AuthContext`). A token that
  was answered before opens straight away on the payload the device keeps
  (`loadBootPayload`, which used to serve only the offline open), and the
  sign-in is still asked on every open behind it: its answer replaces the
  payload, its 401 / 403 reloads into the login screen, and a re-issued token
  re-reads every query (they were asked with the stale claims). Telegram keeps
  the payload too now (keyed by the token's claims), and opens early only
  while the last token has more than a minute left and was minted for the
  Telegram account launching the app; a different profile in the answer drops
  the kept payload and reloads. Never an impersonated tab. Nothing is trusted
  meanwhile — the server checks every request against the token itself; only
  the menu can show the last permissions for one round trip.
- **Device rows survive releases** (`offlineCache.js`): keyed by MAJOR, not
  MAJOR.MINOR — with ~12 minor releases a day nearly every fresh open found
  the device empty. In return, every restored answer older than a minute is
  confirmed by the server at once whatever its `staleTime`, and a page that
  crashes while an unconfirmed device answer is in play gets ONE retry without
  those rows (`dropUnconfirmed`, `ErrorBoundary`'s `onHeal`) before the crash
  card shows and is reported.
- **/concerns asks from its period** — `GET /api/concerns?from=` sends only
  rows filed on or after it or reached their holder on or after it (the day
  before, in UTC, so the Tashkent day never loses a row); the page applies the
  upper bound itself. `from` is the padded trend window's start, it only WIDENS
  within a visit (the /leaders rule), and «Barcha vaqt» or an open start asks
  for everything. `facets` carries every brigadir and cell of the whole scope,
  so the pickers list what they listed before. On the 9 Nov copy the default
  week was 1,065 of 11,652 rows (1.3 MB instead of 14 MB), with no row the
  page shows missing or changed. Omitted, the answer is unchanged.
- **/staff's minute poll of the FILE register asks `?pending=1`** — only drafts
  and deletion batches still waiting, the one thing that poll shows. The whole
  register was ~2.7 MB a minute on every live day.

Measured and left: /quality (2.9 MB, but its default period is the whole
year), /tasks/board (1.2 MB), and a handful of 100–500 ms answers that would
take a kept answer each (`/downtime/seasonality`, `/tasks/leaders`,
`/leaders/late`, `/brigadirs`, `/summary`, `/live-overview`).

## The app works OFFLINE on what it loaded last (`offlineCache`, `connectivity`)

From **2026-10-16** (the operator: «save caches like Instagram does — it should
show the things loaded when it was online even if there's no single connection
to the internet») every page's last answer is kept ON THE DEVICE and shown
when the server cannot be reached, and the app itself opens with no connection
on the identity it was last signed in with. Reads only: nothing a person
changes is queued — a write made offline fails and says so.

- **`utils/offlineCache.js` is THE store** — one IndexedDB (`safia-cache`,
  store `rows`), two kinds of row. `queryPersister` is the query client's
  default `persister` (App.jsx), so EVERY `useQuery` takes part without
  knowing it: a successful answer is written (one row per query, deferred
  past the paint, at most one write per key per 5 s), and a query that mounts
  with nothing in memory is first answered from the device — with the stored
  answer's own `dataUpdatedAt`, so it re-reads from the server at once when
  that makes it stale — exactly as react-query already treats data a page
  still holds in memory. Deliberately not the TanStack persist plugin, which
  re-serialises the WHOLE cache on every change (the /leaders register alone
  is ~20 MB); here one query moving costs one row.
- **Rows are SCOPED to the profile** (`setCacheScope` / `adoptCacheScope`
  from the session payload; `profile_key`, else role · ref · account) — a
  wallet switch or a colleague on a shared PC is never handed the previous
  person's pages — and **signing out clears them** (`clearCacheScope`, both
  doors in `AuthContext.logout`). An impersonated «open as» tab has no scope
  and caches nothing. **Nothing is stored or restored during an exam**: the
  sandbox is reached under the SAME query keys.
- **A row is trusted for 7 days and for the MAJOR it was written under** —
  the version is in the KEY (`q|4|<scope>|<queryHash>`); other majors' rows
  are purged by key, values never loaded. It was the MINOR until 2026-11-16
  (see «A page opens on what the device holds» below). Only JSON is stored (a Blob — photos, workbooks — is not);
  `meta: { persist: false }` opts a query out; `DENY` lists the keys that must
  never come from yesterday (`build-info`, `exam-me`, `assistant`).
  `cacheable(query)` is that test on its own — the band counts the sections
  still waiting offline over exactly these, so a denied key never reads as a
  section the reader is missing.
- **Every read is BOUNDED (2 s) and the first failure turns the cache off for
  the session**: the read sits inside the query's own fetch, and an IndexedDB
  that hangs (a WebView in a locked-down mode) may cost one slow request,
  never every page. No IndexedDB at all = no cache, nothing else changes.
- **The boot survives offline too** — the browser PWA (the service worker
  holds the shell) and the Android app (the pages are in the APK). The answer
  of `/api/auth/web/session` is kept as the BOOT payload (`saveBootPayload`,
  the token itself never stored), keyed by the token's claims (role · ref ·
  account — stable across the app's daily renewals and a re-issue) and
  re-written after every renewal. When the session check gets no answer (or a
  5xx past the restart wait), `AuthContext` opens on that payload, marks the
  app down, and re-asks the server the moment the connection is back
  (`recheckSession`: a 401/403 then signs out as it always did). No payload
  for this token → the «Aloqa yo'q» screen, as before. Telegram is unchanged
  at boot (a mini app cannot load its shell offline) but its pages restore
  and persist like everybody's.
- **`utils/connectivity.js` is THE answer to «can we reach the server»** —
  `navigator.onLine` cannot give it (true on a Wi-Fi with no internet). A
  request that fails with NO answer (`isNetworkError`: axios ERR_NETWORK, a
  fetch that threw — never a cancel) marks the app DOWN (`reason` network),
  any answer of any status marks it UP (api.js interceptors); while down,
  `/health` is probed every 10 s and at once on `online`, on focus and on the
  page returning to the screen (/health is a server path for the service
  worker and the Android bundle alike). A 5xx at BOOT is `reason: server`,
  lifted only by an answer < 500 — nginx's own 503 fallback must not read as
  the server being back.
- **The query client's rule (App.jsx)**: a network failure is retried for as
  long as it lasts (`retry: true` for it, every `OFFLINE_RETRY_MS` = 5 s while
  down, the usual backoff otherwise) and never becomes an error — a page
  keeps what it has, one with nothing keeps its skeleton; any other failure
  keeps the single retry it always had. **`networkMode: "always"`** on queries
  AND mutations: react-query's own pause follows `navigator.onLine`, a paused
  pending query reads as «loaded, empty» to the pages, and a paused mutation
  would FIRE LATER when the connection returns — an approval replayed behind
  the person's back. Back online after ≥ 3 s down, every active query is
  invalidated (a query sleeping between retries is cancelled and sent now).
- **`components/layout/OfflineBand.jsx`** sits under the header, under
  `ExamBand`: «Internet yo'q» / «Server bilan aloqa yo'q» · since HH:MM ·
  «oxirgi yuklangan ma'lumotlar ko'rsatilmoqda — o'zgartirishlar hozircha
  saqlanmaydi» · «N ta bo'lim hali yuklanmagan» (active queries still pending
  with nothing cached) · «Qayta urinish» (a probe now). Green «Aloqa tiklandi
  — ma'lumotlar yangilanmoqda» for 3.5 s on recovery. A band, not a Toast: a
  state the reader keeps in mind, and the top right holds the update prompt.
- **Consequences to know.** Online, a page now opens on its LAST data and
  refreshes behind it (stale-while-revalidate across reloads, not only within
  the 5-minute in-memory window) — a number can be a minute old for the
  second it takes to refetch. A page that fetches with its own `useEffect` +
  `api.get` (a dozen call sites) is not cached. Pages that render their error
  state ahead of their data never reach it offline (no error is raised), but
  a long outage with the server ANSWERING 5xx still ends in the error state
  it always did. Avatars and photos are not cached here (Blobs).
- Not built, by decision: queuing writes for later (dangerous on approvals and
  attendance), a Web Worker for the serialisation (CSP), caching photos.

## Every password is generated; none is readable (2026-12-07)

After the November–December attack on the sign-in (eight of the weakest
passwords were ones people had chosen themselves), the operator: «Change
everyone's password at once and send them new ones at 3pm today … No one should
be able to set custom passwords anymore. They should be able to generate new
secure passwords anytime for only themselves», and on the readable copies:
«Ok, I approve. It was really bad idea of mine.»

- **Every password is GENERATED** — 12 characters of `_PW_ALPHABET` (no 0/O,
  1/l/I), ≈ 70 bits (`web_auth.PASSWORD_LENGTH`; 10 before). Nobody types one:
  `POST /api/auth/web/password` (the typed change) answers **410
  `custom_password_off`**, and an admin's create / reset ignores a `password`
  in its body.
- **«Yangi parol yaratish»** — `POST /api/auth/web/password/new`, the person's
  OWN login, from a browser, the Android app or Telegram; nothing typed, the
  session is the proof. Every other session ends (`token_version`); a browser
  caller gets a fresh token and sees the password ONCE in the dialog
  (`NewPasswordModal`, `PasswordOnce` in `pages/Profile.jsx`) and also by DM; a
  Telegram caller gets it from the bot (and in the answer only if no DM went
  out, so a password is never delivered nowhere). An «open as» tab is refused
  (`impersonated`): it is not the person.
- **No readable copy is kept.** `web_auth.set_password` clears `password_enc`
  on every write (`keep_copy=True` is the demo world's alone, `demo_seed`), and
  `password_rotation.wipe_copies` clears any left on every boot. A password is
  readable only in the one DM or screen it is delivered to. An admin's create /
  reset that reached NOBODY in Telegram returns `password` in its answer, shown
  once in a dialog for the admin to hand over (`weblogin.adminOnceHint`); the
  card itself says passwords are never stored or shown.
- **The 15:00 change of every password** (`services/password_rotation.py`,
  ⚠ temporary): **the one-time notice** — the operator: «Show this message on
  everyone's screen only the first time when they open the website or the mobile
  app. Only once and close only after they press I read and understood button»:
  `components/layout/PasswordNotice.jsx`, mounted above the routes (the sign-in
  screen shows it first), in a browser and the Android app only (never inside
  Telegram), from 15:00 on 7 Dec, once per DEVICE (`localStorage`
  `safia.notice.passwords-2026-12-07`, nothing sent to the server), no ✕ /
  backdrop / Escape — «O'qidim va tushundim» alone closes it; its own UZ · ЎЗ ·
  RU · EN switch, because it covers the sign-in screen's; copy `pwnotice.*`, in
  the past tense, every button it names drawn as the reader meets it (a site
  control as a key, a bot button with its ✓ / ⊘). **The same words in
  Telegram** — the operator: «send them to everyone's telegrams in their current
  selected language … First send me the Telegram notifications as a test. Don't
  forget to format it before sending»: `services/password_notice_tg.py`, a boot
  step, once (flag `password_notice_tg_2026_12_07`): the four versions
  (`render` — Telegram HTML, a site control as «…», a bot button as «✅ …» /
  «🚫 …») go to the operator ALONE, then one control message with the counts
  and «Hammaga» (every approved profile's account and every admin) · «Faqat
  sayt logini borlarga» (the holders of a login that can sign in — the 15:00
  DMs' set) · «Bekor qilish» («pn:», his button alone); the press takes the
  list then and sends each the version in their bot language
  (`web_auth._holder_lang`), the control message edited with progress and the
  result; a worker swap mid-send resumes from the cursor kept in the flag. The
  copy is `COPY`, word for word `pwnotice.*` — `tests/test_password_notice_tg`
  fails when they part. ⚠ Temporary, like the rotation. At 15:00 Tashkent on
  7 Dec 2026, FIRST, every profile an
  ADMIN's Telegram account held was taken off it except the admin's own admin
  profile — the operator: «At 15:00 also sign-out every-single profile from the
  admins' Telegrams except their own admin profiles» (`strip_admin_holdings`:
  the account's role rows of any status, their registration notices, its demo
  membership; the account opens as admin; same transaction, so no admin got
  another profile's new password and a profile only an admin held went into the
  file; `stripped` in the summary). **It did not run at 15:00**: the deploy
  runner was stuck from 13:41, so the rotation ran on 4.795.1, before this step
  was live — `strip_admins_late` (a boot step, once, flag
  `password_rotation_2026_12_07_admins`) does it at the first boot of the new
  code, only when the rotation reads «done» without «stripped», and DMs the
  operator the count. By then the admins had received, at 15:00, the new
  passwords of the profiles they still held. Then every login in the production
  table got a new password and a bumped `token_version` (every browser and
  Android sign-in ended; Telegram untouched), in ONE transaction; each holder
  got theirs by DM (`dm_credentials(kind="rotation")`); a disabled login, an
  ended leader or an archived unit changed silently; the logins the bot reached
  nobody for went into ONE Excel file to the operator alone
  (`REPORT_CHAT_BURKHON`). Claimed by inserting the app setting
  `password_rotation_2026_12_07` (one worker runs it), never started by a
  worker booting after 18:00 that day, never in a dev checkout. Remove the
  module and its two lifespan lines once the flag reads «done».
- The credential DM says how to get the next password («Profil» → «Yangi parol
  yaratish»), in three occasions: a new login, the rotation, a self-made one
  (`_CRED_HEAD`).

## The sign-in guard: devices, alerts, «Men emas» (2026-12-07)

The second half of the operator's answer to the attack (the first is the
section above). His rulings: wrong passwords per DEVICE — «The device, not a
single username»; at 5 every admin is alerted ONCE, «every other tries should
be recorded and the alert message should be edited at the same time. Whenever
the admin sees the message, it should include up-to-date information. And the
admin should be able to block and unblock the device … with inline buttons»;
«The device automatically gets blocked after 15 wrong guesses»; a notice for a
NEW device only; «forgot» asks «was it you?» and a «No» changes nothing but
alerts the admins with «everything about the requesting device as possible».
One file: `services/signin_guard.py`; three tables: `signin_devices`,
`signin_known_devices`, `signin_requests`.

- **A device** is the random id the page keeps in `localStorage`
  (`safia.device`) and sends as `X-Device` on every `/api/auth/` call
  (`utils/deviceInfo.js`, `utils/api.js`) with what a page may read: time zone,
  languages, screen and pixel ratio, platform, touch points, memory, cores, and
  — Chrome's client hints — the Android model, the system version and the
  browser. Key `d:<id>`. A caller sending none (a tab opened before 7 Dec, a
  script) is `n:<sha256(address|user agent)>` — everything from one address
  and one browser counts as ONE device, which the alert says. **An `n:` key
  never blocks by itself** (it is alerted on, and an admin may block it, warned
  on the alert), and any sign-in that opens from it clears its run: Chrome on
  Android sends ONE user agent from every phone, so at the plant's one address
  every tab opened before 7 Dec is the same key — counting it to a block would
  be the address shut-out CLAUDE.md forbids. **No page can
  read a MAC address**; the operator asked, and approved the list above
  instead. The country is Cloudflare's `CF-IPCountry`, believed only on a
  connection from Cloudflare's ranges (as `client_ip`).
- **Wrong passwords** — a wrong password, a name that does not exist, a
  disabled login — add to the device's run (`fails`) and its lifetime count
  (`fails_total`), per typed name (`logins`). **At 5 (`ALERT_AT`) every admin
  (the `admins` table) gets ONE alert** — the device line, IP and country,
  screen / zone / languages, hardware, the id's first 8 characters, the user
  agent, every login it tried with counts, the last 8 events, the state — with
  ⛔ «Bloklash» (`sg:b:<id>`). **Every later try EDITS that same message in
  every admin's chat** (`alert_msgs`, one timer per device, ~2 s, so a burst is
  one edit). **At 15 (`BLOCK_AT`) a `d:` device is blocked by itself** until an admin
  presses ✅ «Blokdan chiqarish» (`sg:u:<id>`), which also restarts the run; a
  press edits every admin's copy. Only an admin may press (checked on the
  server; any Telegram client can forge a button press). A run under 5 forgets
  itself after a quiet day (`RUN_RESET`), and an alerted run that went quiet a
  day starts a FRESH message (an edit days up the chat is unseen). A sign-in
  that opens clears a run of plain typos (under 5); once alerted, the run
  stays until an admin unblocks — an attacker signing in as themself between
  guesses does not wipe the count, and the alert lists that sign-in.
- **A blocked device** is refused `403 device_blocked` (`weblogin.deviceBlocked`
  on both login forms) even with the right password — and the alert says
  «parol TO'G'RI», the one fact that tells the admins a login is in a
  stranger's hands. A blocked device's «forgot» asks nobody. Neither counts
  against the address throttle: the device is already stopped.
- **The login is never locked.** The owner signs in from their own device
  while the attacker's is blocked.
- **A new device**: a sign-in from a device the profile never used
  (`signin_known_devices`) sends each holder «Hisobingizga yangi qurilmadan
  kirildi» with the device, IP and time and 🚫 «Men emas» (`nm:<request id>`).
  The profile's FIRST device is silent, and `GET /api/auth/web/session` (every
  reload) registers its device silently, so a device in use before 7 Dec is
  not news; a device that sends its id is also remembered by its address +
  browser, so an old tab of the same browser is not news either. «Men emas»
  (a holder only): a new password (`dm_credentials(kind="notme")`), every
  sign-in ended (`token_version`), the device blocked («Men emas» — name), the
  notice redrawn, and the device's alert sent to every admin (or edited) with
  «bu kirish men emasman» at its top.
- **«Forgot password»** (`POST /api/auth/web/forgot`) changes nothing by
  itself: each holder gets «Parolni tiklash so'raldi» with the device, IP and
  time and «✅ Ha, men» / «🚫 Yo'q, men emas» (`fr:y:` / `fr:n:`), live 15
  minutes (`ASK_MINUTES`; one question per login per 15 minutes —
  `ask_reset`). «Ha» → a new password by DM, every other sign-in ended. «Yo'q»
  → nothing changes, and the device's alert goes to every admin with «parolni
  tiklashni men so'ramadim» and everything the device said. Expired (or
  pressed late) → «Muddati o'tdi», nothing changes. Every holder's copy is
  redrawn with the outcome. No holder → nothing at all, as before. The page
  says a confirmation was sent (`weblogin.forgotSent`).
- **Fails open.** Every guard call catches its own failure and logs
  `SIGNIN-GUARD … failed`; the sign-in then decides by its password alone.
- **The action register** carries the device on every sign-in row (`device`,
  `country`, `device_fails`); log lines `SIGNIN-GUARD alert_sent / auto_block
  / admin_b / admin_u / notme / reset_no / reset_asked`.
- **Limits, said to the operator**: a script that sends a NEW id on every try
  is a new device every time (the address throttle, 30 refusals per 5 minutes,
  is what slows that one); clearing a browser's site data makes it a new
  device; the alerts are in Uzbek only.

- **One login is OUT of the guard (2026-12-11)** — the operator: Fozilova
  Dilafruz (head of AXO) was shut out by «many attempts», «take out this kind
  of things … for her account only». A login whose profile carries her name
  (`signin_guard.EXEMPT_NAMES`, every token in one of the profile's four
  spellings — `signin_guard.exempt`) is never refused by the address throttle
  or as a blocked device, on `/login` and `/forgot`, and its wrong passwords
  count on no device and no address (log `WEB-LOGIN fail_exempt`, the register
  row says `status=exempt`). The new-device notice and «forgot» asking her
  first are unchanged. Another person out of the guard is one more set in
  `EXEMPT_NAMES`. Her password is generated, so the throttle it skips guarded
  little for her.

## A password session holds the PROFILE's permissions only (2026-11-11)

Account-level grants («Shaxsiy vakolatlar» → «Hisoblar») exist so ONE person
gets a power and nobody else holding the same profile does — the person is
proven by Telegram. A browser / Android / «open as» session proves only the
profile: `web_auth.session_identity` borrows the first holder's Telegram id as
the token's `sub`, so until v4.465.0 every password session wielded that
holder's personal grants — and those re-opened pages the profile had closed
(PwC's login, hung on a staff account, read leaders, cells and concerns).

- `capabilities.caller_caps` skips `caps_for_user` when the token carries
  `web`. Everything else (pages, tabs, scopes, the deny list's escape hatch)
  reads `caller_caps`, so one line covers them.
- **Consequence**: a person with an account grant uses it in Telegram only; on
  the website and in the Android app they hold what their profile holds.
- Account DENIES still apply to a password session (the borrowed holder's):
  subtracting can only hide a page, never show one.

## A login without Telegram (2026-11-28)

The operator: «We're moving out of Telegram … even when the profile isn't
connected to Telegram, it should be possible to get login and password, also
should be possible to log in as that person. The login should be created
automatically when the profile is created.»

- **A profile nobody holds in Telegram signs in all the same.**
  `web_auth.session_identity` falls back to a STAND-IN identity
  (`_standin_identity`): `sub` and `role_ref` are `web_auth.standin_id(key)` — a
  negative number hashed from the profile key, so never a Telegram id, a
  `telegram_user_roles.id` or `ADMIN_ROLE_REF` (0), and the same after the login
  is deleted and made again. `role_ref` must NOT be empty: a leader's
  own-concerns filter compares it, and NULL would match every concern filed
  without one. `identity._viewer_profile_key` reads a stand-in session's profile
  off its login (`wu`), so a namesake leader in the same unit is never taken.
  Once somebody claims the profile in Telegram the identity becomes theirs and
  live tokens are re-issued (`stale_claims`).
  **A row never STORES the stand-in `role_ref`** (2026-11-30): it runs to
  ~−1.1×10¹² and the `*_role_ref` columns are Integer, so every comment on a
  task or concern, every concern closed with its note and every concern a
  stand-in LEADER filed answered 500 (`integer out of range`) — found by the
  30 Nov demo brigadir (removed 2026-12-18, docs/test-profiles.md), which was one. `web_auth.stored_role_ref`
  gives the role row's id, or None for a stand-in; `task_board.profile_ref`,
  `concerns._profile_ref` and the leader's `leader_role_ref` on create use it.
  Ownership runs on the profile key (`author_profile`, `leader_profile_id`), so
  nothing the stand-in owns is lost; the session's own `role_ref` stays
  non-empty for the filters above.
- **Who still cannot**: an ended leader (`ended_on`), an archived unit, and an
  ADMIN profile with no `admins` row — every admin door checks that row by
  Telegram id. These answer `no_holder` on create / «open as» and
  `profile_unavailable` at sign-in, as before.
- **Every new profile gets a login as it is made** — `web_auth.ensure_login`, in
  a savepoint so a clash never fails the profile's own write: the admin form
  (`POST /api/profiles/admin`), the Verifix sync's new leaders
  (`cell_register.create_leader`) and new units (`verifix_sync._create_unit`).
  Nothing is DM'd; an admin reads the password on the profile page (reveal /
  copy) and hands it over. Admins get none. Profiles that existed
  before got theirs the same way, once, on the operator's «yes, backfill all»
  (`startup.web_logins_backfill_nov28`, v4.696.1: units not archived, leaders
  not ended, top / shift managers, category owners; its count DM'd to admins).
  **Guests were left out of that first pass and that was wrong** — a guest is a
  real person (30 Nov: «Islom Alixo'jayev», `guest:477`, still answered «this
  profile can't sign in»). From v4.701.0 a guest signs in like everyone else,
  and `startup.web_logins_guests_nov30` gave every guest profile a login once —
  except a bot sign-up still PENDING approval, which is a request, not a person.
- **«Parolni unutdim» leaves a holder-less profile's password alone**
  (`/api/auth/web/forgot`): a new password would reach nobody, and anybody who
  typed the username could lock the person out. The answer is the same
  `{"ok": true}` (no membership oracle) and the register says `no_holder`; the
  screen's message tells a person without Telegram to ask an administrator.
- **Consequence**: unlinking the last Telegram account no longer locks a login —
  it signs out its sessions, but the password still works. To shut somebody out,
  «Kirishni o'chirish» (disable), reset or delete the login.
- The card's toast says «sent» only when a DM went out (`sent` in the answer),
  else just «created».

## A profile photo is kept by the browser, at the size it is drawn (2026-11-14)

Found on «Brigadirlar reytingi» (v4.511.0, measured on production 13 Nov): the
page's twenty faces were downloaded again in EVERY session — 637 KB, 0.55–
0.84 s behind the board — and each was the stored 512 px picture, for an
avatar drawn at 30 px. Every page that draws a `ProfileAvatar` paid the same.

- **Why nothing kept them.** `GET /api/profiles/photo/{key}` has always asked
  for `private, max-age=31536000, immutable` (its URL names the photo's
  version, `?v=`), but `NoStoreAPIMiddleware` rewrote every /api answer to
  `no-store`; the service worker never caches /api; `offlineCache` stores no
  Blob; and react-query lets a blob go five minutes after its last avatar
  unmounts. So a photo lived as long as the tab.
- **`app/browser_cache.py` is THE exception, and the only one.** A 200 from a
  path in `PATHS` that itself asks for `private` + `immutable` keeps its
  `Cache-Control`. `private` still forbids every shared cache, the LiteSpeed
  opt-out still rides along, and it gets no `Vary: Authorization` — the token
  changes with every sign-in, and a picture that matched only the token it
  was fetched with would be kept for nothing. A 404 or a 401 from that path is
  `no-store` like the rest. **A new path belongs there only if its answer is
  the same for everybody who may read it AND its URL changes whenever the
  answer does.**
- **Such a request carries `_browserKept`** (`ProfileAvatar` → `utils/api.js`).
  An answer read off the disk replays the headers of the day it was
  downloaded, so the interceptor does not take the server's version or floor
  from it (`compat` — a stale floor would switch the «not served» warning
  off), does not count it as proof of a connection (`connectivity`) or of a
  finished restart, and `requestLog` records no server timing for it. A
  FAILURE of such a request is still news, and is read as before.
- **`?s=` is the size the caller draws at** (`ProfileAvatar`'s `servedSize`:
  up to 48 px → 96, up to 96 px → 192, larger → the stored picture — a podium
  card, a profile hero). The server rounds it up to one of
  `profile_photo.SIZES` (`snap`) and scales once per (photo, version, size),
  kept in memory (`sized`, at most 800 copies of 3–8 KB); nothing is stored
  twice in the database. The twenty faces at 96 px: 53 KB instead of 637. A
  bundle from before this release sends no `s` and gets the stored picture.
- **Fixed with it**: the GET route's function was named `profile_photo` and
  shadowed the service module of the same name inside `routers/profiles.py`,
  so the admin upload (`POST /api/profiles/admin/photo`) called `.store` on a
  function — a 500 since v4.246.0, when the module was introduced. The route
  is `get_profile_photo` now (`tests/test_profile_photo_sizes` holds the name).
- Not done: the Verifix people photos (`/api/people/:id/photo`, `photoUrl`) —
  their URL names no version, so they stay `no-store`.

## A profile's avatar is their photo, wherever it is drawn (2026-12-05)

The operator, on a screenshot of `/cells/:id` whose brigadir and «Boshqaruvchi»
tiles wore initials while both people had a photo on file: «Wherever you show
the avatar for the profile, show the profile picture». The photo reached a
surface only where its payload happened to carry `photo_ver` — the header, the
rankings, the org chart, the chats — and every other one drew initials.

- **The template holds the rule, not the call site.** `ProfileAvatar` takes
  WHO — `profileKey`, `identity.profile_key`'s «supervisor:<unit id>» /
  «<role>:<role_profiles id>» — and finds the photo itself. `photoVer` is now
  three-valued: a number = that photo (a payload that already knows it, no
  lookup); `null` / 0 = known to have none, no request at all; **left out
  (undefined) = the avatar looks the version up**. A new surface that draws a
  person with a profile passes their key and nothing else.
- **The lookup is ONE read, shared**: `usePhotoVersions()` (same file) —
  `GET /api/profiles/photo-versions` for every role in `PROFILE_TYPES`, under
  the one key `PHOTO_VERSIONS_KEY`, five minutes fresh. It is asked only while
  an avatar on screen needs it. `/leaders`, «Uskunalar» and «Brigadirlar KPI»
  each kept a private copy of that read under a key of their own (two roles,
  or one); they call the shared hook now. A photo upload or removal on
  `/profile` invalidates it beside `my-profile-details`.
- **Given a key with this release**: the people tiles of `/cells/:id`
  (brigadir, «Boshqaruvchi», «Egasi») and `/skus/view` (`PersonTile`'s
  `profileKey`), both people columns of `/skus`, the «Rahbariyat vazifalari»
  cards (`p.key` is already «kind:id»), and the «Foydalanuvchilar» register —
  `GET /admin/users` sends each registration's stamped `profile_key`, and the
  row wears the profile's face **only once the request is approved**: the
  claimed person's photo beside a waiting request would vouch for somebody
  nobody has checked.
- **A person with no platform profile has a Verifix face at most** —
  `photoUrl`, behind the door of the page that keeps them. The cell page's
  technologist tile draws it through «Texnologlar biriktiruvi»'s door for a
  viewer who may open that page (`docs/technologists.md`), initials otherwise.
- **Still initials, on purpose**: a profile with no photo; a worker on
  «Yacheyka havotirlari» (no profile, no door of their own); and the «Safia
  Honors» preview (`/gamification`), whose people are invented.

## «Yangilanish kerak» repairs the device before it gives up (2026-11-26)

The operator's installed Safari app («Add to Dock») stood on «Yangilanish
kerak — Ilovani yopib, qaytadan oching» through every reload and re-open, while
the server, the build and the engine were all fine (every code file imported in
a fresh WebKit, with and without the worker). That screen is `staleReload`
(`frontend/index.html`) called twice within 30 s: a code file failed, a reload
did not help. A reload that does not help means the failing answer is STORED ON
THE DEVICE, and «close and reopen» reads the same store.

- **The dead end repairs once, then reports** (`repairStored` in `index.html`):
  for every code file and stylesheet the page asked for it notes the answer as
  stored (`cache: 'force-cache'` — status, type and size) and whether the
  worker's cache holds it, unregisters the worker and drops the `safia-*`
  caches, asks the server for each again (`cache: 'reload'`, which overwrites
  the stored answer), posts what it found to `/api/boot-report` (stage
  `stale-reload`) and reloads. Only a failure within two minutes of that
  repair shows the «close and reopen» text, and reports again. Nothing in
  localStorage is touched, so nobody is signed out.
- **How to read that report.** «Engine said» is the browser's own error for the
  import (Vite's `vite:preloadError`; a script tag writes its own line). A file
  line — «stored: 200 text/html 15 B (worker cache: yes), server: 200
  application/javascript 9680 B» — names the bad copy and which store held it.
  «Every file answered the same» with an engine error means the file loaded and
  THREW, or was not among those checked.
- **What happened on that Mac is NOT known.** Its first report (status only,
  scripts only) read «worker in control: true — 68 files — every file answered
  200, as stored and from the server», and the app opened after the repair. So
  it was not a kept «not found». Left open: a stored copy answering 200 with
  the wrong body, a stylesheet (not checked then), or the worker itself — two
  new workers had been deployed between the stuck screen and that open, so the
  old cache may have been on its way out anyway. macOS does not let the web
  app's container be read, so the next report is the only evidence there is.
- **A missing `/assets` file is answered `no-store`** (`ImmutableStaticFiles`
  in `main.py`, `tests/test_missing_asset_not_cached.py`) — found on the way and
  closed, not the cause above. Its 404 left with no Cache-Control, Cloudflare
  stamped it `max-age=14400` and cached it at the edge, so a browser asking for
  a chunk in a moment it is not on disk would keep «not found» for four hours.
  Check after any change there: two `curl -I` of a made-up `/assets/x.js` must
  both say `no-store` and never `cf-cache-status: HIT`.
- **Not closed:** the worker's install stores whatever answers 200
  (`cache.add` in `src/sw.js` skips `storable`), and nginx's restart fallback
  answers a file missing from disk with `index.html`/200 — together a way to
  park the shell under a code file's name. Nothing ties it to that Mac.
- **Known mislabel:** a stall report from under that overlay says «the session
  check»: the loader AuthGate rendered stays mounted (hidden) while the page's
  code is awaited, and its clock keeps running. Read such a report as «a
  page's code».
