# Navigation and the app shell

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## «Qidiruv» — the header search (2026-10-31)

The operator: a search in the empty header space between the page title and
the icons. `components/layout/GlobalSearch.jsx` — in the header from md up
(Layout mounts it only there), and on a phone at the top of the ☰ drawer
(`drawer`, mounted by Sidebar.jsx only while the drawer is open), because a
phone's header stays the title, the bell and the avatar. One box finds seven kinds of
thing (workers and equipment are described below), each opening where it lives: **pages** (the sidebar's `ALL_LINKS`, by
the viewer's page access) → the page; **admin pages** (`config/adminNav.js`, by
capability) → `/panel/<id>`; **cells** → `/cells/:id`, printed as CODE
+ letter + leader · brigadir, never the workshop (typing a workshop name still
finds the cell, the /cells search rule); **brigadirs** → `/brigadir/:id`, for
a viewer who may open «overview»; **leaders** → `/profile/leader/:id` for
whoever manages profiles, else the cell they run.

- Cells, units and leaders come from ONE read, `GET /api/search/index`
  (`routers/search.py`, any approved session), asked the first time the box is
  used and cached like any query (offline too). Scope is the PLANT lock
  (`scoped_manager_ids`); archived units and cells are left out; a row with no
  unit is shown only to a viewer the plant does not narrow.
- `utils/searchFold.js` is THE match rule, applied to both sides: a word with a
  digit is a code (`latinFold` — «В2942» finds B2942), any other word is
  transliterated to Latin with kh/x→h, q→k, ye→e, yo→o merged. `matchScore`
  ranks; the kinds are ordered by their best match, so a name's own row comes
  before the cells that only mention it.
- Ctrl/⌘ K or «/» focuses it (never over a dialog; «/» not while typing), ↑↓
  walk, Enter opens, Esc clears then closes. At most 6/5/6/5/6 results a kind.
- The drawer variant: 16px text (iOS zooms into anything smaller), rows at
  least 44px, results overlaying the menu at the drawer's width, no shortcut;
  a pick also closes the drawer (`onPick`). A result opens on its CLICK — the
  list's mousedown is prevented so the box keeps focus; opening on mousedown
  let the release land on whatever the closing list uncovered.
- The sidebar's `ALL_LINKS` / `NAV_GROUPS` live in `config/navLinks.js` (the
  sidebar renders the search, the search reads the list — no import loop).
- **Workers** (from 2026-10-31, «Xodim kartasi»): the sixth kind, for a
  viewer who may open `people` — asked of `GET /api/people/search` (the Verifix
  directory, folded on the SERVER, within the viewer's reach) from 2 letters
  on, 250 ms after typing stops; up to 6, opening `/people/:employee_id`.
- **A person is drawn with their face** (2026-11-20, the operator: «when I am
  searching a person, they should appear with their images»). A brigadir, a
  leader and a worker row carry `person` and draw a 28px `ProfileAvatar` in
  the slot the other kinds' icon chip takes — `muted` initials while there is
  no photo, so a row never changes size. A brigadir (`supervisor:<id>`) and a
  leader (`leader:<id>`) show their PROFILE photo: the index carries its
  version as `photo` (`identity.photo_versions`, every profile in one read),
  None where there is none. A worker shows the Verifix photo of «Xodim
  kartasi» (`/api/people/:id/photo?size=96`): each `/api/people/search` row
  says `photo` true / false (the stored org read's hash), so nobody without
  one is asked for. The avatar is `aria-hidden` — the name is beside it. The
  header's people query is keyed with its limit (`["people-search", q, 6]`):
  /people asks the same words for 30 rows, and under one key the header could
  have drawn 30 faces. `tests/test_search_photos.py` holds both payloads.
  /people's own result list still shows names only.
- **Equipment** (2026-12-23, the user: «Equipments also should be searchable
  in our main search bar» — typing an INV code had found nothing): the seventh
  kind, the «Uskunalar» register's machines, for a viewer who may open
  /equipment. They ride in `GET /api/search/index` as `equipment` (the server
  asks `page_allowed(…, "equipment")`; anybody else gets an empty list), whole
  like the register, which has no plant scope. Found by either name, INV code,
  serial, «Mas'ul yacheyka» or the bo'lim — never by a person's name, so typing
  a brigadir does not bury them under their machines. The line under the name is
  INV · S/N · cell · bo'lim, which tells two machines of one name apart. A pick
  opens `/equipment?m=<id>`: the register narrowed to that machine, a clearable
  chip. Saving on the register re-reads the index.
  `tests/test_search_equipment.py`.
- Not built: concerns or tasks by text.

## «Ilovalar» — the app launcher (admins 2026-11-02, top-managers 2026-11-04)

The operator: «separate IMS into different apps just like Odoo … shown as
squares and icons». For an ADMIN and (from 2026-11-04, «split into apps also
for top-management») a TOP-MANAGER, `/` is a grid of app tiles
(`pages/AppLauncher.jsx`); every other role still gets the overview at `/`,
untouched.

- **`utils/launcherRoles.js` is THE list of launcher roles** (`LAUNCHER_ROLES`,
  `usesLauncher`) — a leaf, because App.jsx and DocumentTitle ride in the boot
  chunk and `config/navLinks.js` (the apps, their icons) must not. Every
  «does this viewer have the launcher» question asks it: HomeRoute, the
  sidebar, the header's grid button, the header search's `/overview` path and
  the tab title. A third role is one entry there.
- **A top-manager sees only the apps holding a page they may open** —
  `hooks/useLauncher.js` `may` is the sidebar's own rule (an admin: all;
  anybody else: a page link through the page-access matrix with its grants and
  denies, an admin-app page through a capability naming it, never an
  `adminOnly` link), and `apps` the APPS with at least one such page. The
  tile opens the app's remembered page only if they may open it
  (`appEntry(id, may)`), the sidebar inside lists only their pages
  (`linksOfApp(id, may)`), and an app holding none of them falls back to the
  whole register. Their tiles wait for page access (a loader, never a flash
  of every app); with no app at all the launcher hands «/» to `/overview`'s
  own gate (their first page, or «no access»). The HR tile's /staff badge (the People tile's until 2026-11-15)
  stays an admin's (the sidebar's badge rule — a top-manager approves nothing
  there), and the greeting's typing ends as THEIR last tile settles.

- **An app is a nav group** — `APPS` in `config/navLinks.js` (order, label,
  icon, `hue`). A link's `app` moves it into an app of its own: ARC is a
  one-page app; the users-activity page is the LAST page of the «Overview»
  app (2026-11-15, the operator: «Activity should be also in Overview» — its
  own tile, `apps.activity`, hue `lime`, is gone; page access unchanged); the «Overview» app holds the
  overview and «Hisobotlar» (2026-11-15, the operator: «Reports should be in
  Overview» — `app: "overview"`; it was an app of its own from 2026-11-03,
  out of the Laboratory app, and that tile is gone; its page access is
  unchanged, admins only by default, so a viewer without it has a one-page
  Overview app, and for everybody else it stays in the Laboratory group);
  **a whole GROUP can sit inside another app** (`GROUP_APP` in `navLinks.js`,
  2026-11-15, the operator: «Cells also should be in Overview. People app's
  screens should be in HR app») — the Cells group («Yacheykalar») is in the Overview app after the overview
  itself — «Perenaladka», of the same group, is a page of the Production app
  by its own `app: "prod"` (the operator, same day: «Setup Times should be in
  Production instead of Overview») — and the
  People group («Odam soni»'s three pages, «Davomat») opens the HR app ahead
  of the two KPI pages; the «Cells» and «People» tiles are gone, a new page
  of either group follows it by itself, page access is unchanged, and the
  grouped sidebar of everybody without the launcher is untouched;
  **«Verifix (test)» is a FOLDER inside the HR app** (2026-11-15, the
  operator: «should be in HR app as menu tab with its screens inside») — its
  tile is gone, `GROUP_APP` sends the group to `hr`, and the HR app's
  `sections` (`top`, headerless, then `verifix`) make the sidebar draw HR's
  own pages flush and the eight Verifix pages under a collapsible «Verifix
  (test)» header, open while one of them is; the sidebar seats a link by its
  `section`, else by its nav `group` where a section carries that id, else in
  the first section (admin-only pages, so a top-manager's HR shows no folder);
  **«Planning»** (2026-11-15, the operator: «a new app called Planning (in
  other languages Plan)» — `planning`, `CalendarDays`, hue `sky`, after
  Production) holds «Plan Prognoz» (`/trudoyomkost`), out of the Production app
  by its `app: "planning"` — the operator's correction: «don't put Plan
  fulfillment in Plan app, Plan prognoz should be in that app», so «Plan
  Bajarish» stays in Production (page access unchanged); the **Leaders tile wears the people glyph** `UsersRound`
  (2026-11-15, the operator — the sidebar's Liderlar group keeps its crown);
  **«Projects & Tasks»** («Loyihalar va vazifalar» / «Проекты и задачи»;
  2026-11-15, the operator — `kaizen`, named «Kaizen» for an hour that day,
  `TrendingUp`, hue `blue`, after Quality) holds «Kaizen loyihalari» and «Notion vazifalari», out of the
  Quality app, and «Vazifalar», out of the Liderlar app, by their
  `app: "kaizen"` (page access unchanged; for everybody else each stays in its
  group); «HR» (2026-11-03, the operator — `BriefcaseBusiness`,
  hue `fuchsia`, after Liderlar) holds «Liderlar KPI» and «Brigadirlar KPI»,
  moved out of the Liderlar app by their `app: "hr"` (page access unchanged;
  for everybody else both stay in the Liderlar group), and after them
  «Nomzodlarni baholash» (2026-11-20, the operator: «move Assessment grading
  to HR app» — `/assessment`, out of the Laboratory app by its `app: "hr"`;
  page access unchanged, admins only until `assessment` is opened, and for
  everybody else it stays in the Laboratory group; `/assessment/:id`, the
  grading of one candidate, is the same screen — `screenOf`); «Avtomatika»
  (2026-11-12, the operator: «add one app also called automation, and put the
  Ovens screen in there» — `automation`, `Cpu`, hue `amber`, after the
  Laboratory) holds «Pechlar», moved out of the Laboratory app by its
  `app: "automation"` — page access unchanged, so the tile shows to admins
  only until `ovens` is opened on the org chart's «Ilovalar», and for everybody else the
  page stays in the Laboratory group; **«Oshxona» and «Tibbiy ko'rik» were apps
  of their own until 2026-12-22** and are in the HR app since (below);
  «Konteynerlar» (2026-11-14, the operator — `containers`, `Package`, hue
  `yellow`, after automation) holds the «Konteynerlar» TV board, moved out of
  the Production app by its `app: "containers"` (page access unchanged; for
  everybody else the row stays in the Production group), the admin-only
  «Konteyner berish» and, from 2026-11-21, the logistics people's own row
  «Konteyner taqsimlash» (`/containers/split`; docs/containers-flow.md);
  the `admin` app's pages are `ADMIN_PAGE_LINKS`,
  derived from `config/adminNav.js` (see «The admin app»), and its `sections`
  group them in the sidebar. The assistant has no tile — the header's button
  opens it everywhere. A new page joins its group's app by itself; give it
  `app` only to move it elsewhere. Fourteen tiles fill 3 / 5 / 7 columns and
  the short last row is CENTRED (a wrapping flex row, not a grid), so any
  count sits evenly. **A tile's name is ONE short word where it can be**: a
  name wider than a phone's tile (~96px at 360px) breaks mid-word, which is why
  the automation app was «Avtomatika» / «Автоматика» — until 2026-11-15, when
  the operator asked for «Avtomatizatsiya» / «Автоматизация» in Uzbek and
  Russian knowing that (it fits at 375px and breaks at 360px; do not shorten
  it back unasked). Amber is
  the hue because its look-alikes — the overview's gold by night,
  Production's orange by day — sit a row away; red, green and purple each
  had a twin NEXT to the tile. ARC is the repair department: its icon (tile and sidebar
  row) is `Repair` in `navLinks.js`, a wrench crossed with a screwdriver drawn
  on lucide's grid with `createLucideIcon` — plain `Wrench` is «Perenaladka».
- **«Oshxona» and «Tibbiy ko'rik» moved into the HR app** (2026-12-22, v4.980.0,
  the operator: «Move Kitchen and Med check pages to HR app. Make sure the
  people with access to that pages doesn't lose or some problem doesn't happen
  to them»). «Ishdagilar soni» (`/kitchen`) is one of HR's own screens, behind
  the attendance ones; the medical check's «Bugun · Xodimlar · Tahlil» are a
  MENU TAB «Tibbiy ko'rik» there, ahead of «Verifix (test)» — flat among HR's
  screens, «Bugun» and «Xodimlar» would not say of what. Their two tiles are
  gone. What was kept whole for the people who use them:
  - Page keys, grants, denies, routes and the Telegram notices' links are
    untouched, and so is the sidebar of every role without the launcher (the
    row in the People group, the «Tibbiy ko'rik» group). Only admins' and
    top-managers' tiles changed; whoever opens one of these pages gets the HR
    tile by it, even with no other HR page.
  - The layout saved on the org chart was moved once
    (`startup.kitchen_medcheck_into_hr`, through `nav_layout.move_screen` /
    `move_tab` / `fold_app`); a screen the operator had put in HR by hand
    stayed where it was, and anything else in the two apps went along.
  - `RETIRED_APPS` (`utils/navLayout.js`) drops the two apps from any layout
    that still names them (one read before the move, or saved from an old open
    tab) — their screens then sit where the code puts them. **An app taken out
    of `APPS` goes into that set**, or a saved layout draws it as a tile named
    by its bare id. The menu tab's name and icon are stored WITH the layout, so
    a tab opened before the deploy names it too.
  - The header search finds the pages by the names people know: a link's
    `find` (`config/navLinks.js`) is one more i18n key it answers to —
    «Oshxona» → «Ishdagilar soni», «Tibbiy ko'rik» → its three screens.
- **The launcher's structure is a layout** (2026-11-15, the operator — the
  org chart's «Ilovalar» view, `docs/org-chart.md`). Everything above —
  `APPS`, a link's `app`, `GROUP_APP`, an app's `sections` — is now the
  DEFAULT, what a platform nobody rearranged draws. Over it lies ONE stored
  layout (`services/nav_layout.py`, `app_settings.nav_layout`): which apps
  exist and in what order, each app's own screens and its menu tabs, the
  screens in no app, and the name / icon / colour of anything the operator made
  or renamed. `utils/navLayout.js` `resolveLayout(stored)` is THE answer the
  sidebar, the launcher and `utils/apps.js` read (`useLauncher().layout`;
  every function of `apps.js` takes it as its last argument). **Once the
  operator has saved a layout, a code change to a page's `app` moves nothing
  for them** — it changes the default only; say so when asked to «put X in app
  Y», and do it on the chart or in the stored layout. What the code still
  owns: the REGISTER of screens. A screen is its path; a stored path no bundle
  knows is dropped, and a screen the layout does not place sits where the code
  puts it (its app re-made if the layout no longer has it) — so a new page
  shows up by itself and a stale layout can never hide one. The server keeps
  the SHAPE only (ids, labels, lists of paths) — it holds no list of pages.
  The layout rides in the page-access answer (`settings.page_access_payload`
  `nav`, so the sign-in seeds it and a bundle from before ignores it); an
  admin's tiles now wait for that answer like everybody's. The /staff badge
  sits on whichever app holds `/staff`. Access is untouched by any of it, and
  so is the grouped sidebar of the roles without the launcher.
- **The overview answers at `/overview`** for a launcher role (`adminPath`); the
  sidebar, the header search and `DocumentTitle` map `/` there. `/overview`
  works for every role (same `RequirePage`).
- **Inside an app the sidebar lists that app's pages only**, under its
  name (a one-page app shows just its row). A page no app lists (a profile, a
  notification, a leader's day report) keeps the app it was opened from —
  `utils/apps.js`, sessionStorage `appOpen`; with none, the whole grouped
  register shows as before. The header's grid button (`.hdr-apps`, beside the
  title) and the sidebar logo lead back to `/`. The sidebar footer carries no
  «Admin» link for anybody: admins open the admin app from its tile, and a
  capability grantee sees the admin pages their grants open as rows of their
  own sidebar (see «The admin app»).
- **A tile opens where the app was left** (localStorage `appLastPage`), else
  its first page. The HR tile carries the /staff queue count (same query
  key as the sidebar's badge).
- **A hovered tile shows what is inside its app** (2026-11-15, the operator:
  «when I hover over the app, the screens and menu tabs inside should be
  visible and I should be able to go by pressing to a certain screen») —
  `components/launcher/AppPeek.jsx`, wired in `pages/AppLauncher.jsx`. The
  panel lists the app's own screens under its name, then one column per menu
  tab, in the sidebar's order (`app.tabs` of the viewer's layout, narrowed by
  `may`, so it never offers a screen they cannot open); every row is a link,
  and the `/staff` row carries the tile's count. The tile's own press is
  unchanged (the app where it was left). **Mouse and keyboard only**: the
  handlers ignore every pointer but a mouse, so a phone is untouched.
  - Timing (`PEEK_REST` 240ms, `PEEK_CLOSE` 400ms — 2026-12-23): a tile shows
    its panel only once the pointer RESTS on it — every move starts the wait
    again — so a pointer passing over tiles, on its way to another app or to
    the open panel, opens and switches nothing; it stays 400ms after the
    pointer leaves, long enough to travel off the grid onto it.
  - Keyboard: ↓ on a focused tile opens it on its first screen; ↑ ↓ Home End
    walk; Escape and Tab close it and hand focus back to the tile.
  - **Placement: NEVER over a tile** (2026-12-23, the operator: «the hover
    menu is blocking the app I want to open … make sure nothing blocks the app
    icons» — measured on production that morning, every one of the 16 apps'
    panels covered other tiles, the admin app's 13–15 of them;
    `components/launcher/peekSeat.js`, asserted by
    `node frontend/tools/launcher/seat-check.mjs`). The grid's box holds every
    tile, so the panel sits outside it: BESIDE the grid when a margin holds one
    column (196px — 1440px screens and wider), the side nearer the tile, the
    menu tabs stacked (`.app-peek.is-column`) at up to the screen's height;
    else in the band BELOW or ABOVE the grid — the nearer one that holds it,
    else the taller from 96px, scrolling inside; with no margin at all it
    stays hidden and the tile still opens its app. Never over the header. A
    menu tab of more than ten screens is laid in two or three columns of its
    own (`TALL`) when the panel is not one column.
  - It is portaled to `<body>` — every tile is a stacking context (its arrival
    animation fills), so a panel inside one paints under the next tile. It
    enters as `.pop` and leaves through `useLeaveRef`; the tile stays lifted
    (`.app-tile.is-open`) while its panel is open. Skin: `.app-peek` in
    `index.css`, the launcher's glass a shade more solid, the app's hue on the
    rim, the app's name and the row under the pointer. **No percentage in a
    column's `min-width`** — against the max-content panel it resolves to 0
    while the panel is sized, and the columns wrap.
- **Light by design:** the launcher fetches one count and imports no chart, so
  an admin's start no longer pays for the overview's requests and ApexCharts.
  `preloadOpenedRoute` preloads the launcher, not the overview, once
  `HomeRoute` has marked the device (localStorage `homeLauncher`).
- Tile colours: `[data-app-hue]` in `index.css` — one rgb triple per app,
  darker shades under the light theme; the sidebar's app label reuses it.
- **The look** (2026-11-03, the operator's SECOND pick that day — the first,
  a frosted tile on a cloud by day and a neon tile by night, read «from
  2012»): **Liquid Glass**. ONE recipe for every tile and both themes
  (`.app-glass`): a clear pane with a 7% breath of the app's hue — the
  night mock's transparency in BOTH themes («we liked the opacity on the
  dark mode»), then made clearer still on v4.400.1 («background should be
  visible through the icons»: the cloud behind each tile .14 by day / .3 by
  night, a 4px blur at 125% saturation — the first cut's 18px / 170% smeared
  the cloud across the tile into a solid square) — a SOFT rim in a DARKER
  shade of the app's own colour (`--rim`: 600 by night, 800 by day — the
  operator, 2026-11-03: «border of icons shouldn't be white», then «opacity
  lower and blurry»: a .22 hairline plus a 4px blur inside and out, drawn as
  shadows since a mask re-cuts a blur sharp; no white inset edge line), a
  still specular pool, a backdrop blur taken from 768px up only
  (thirteen blurs over floating art are a repaint every frame on a phone;
  below that the gradients alone are the glass); the glyph wears the hue at
  full strength, never white. The header over the backdrop is the same glass
  — dark by night; by day the SOLID band's chocolate of v4.395.2 (#6a3c25 →
  #4a2714) at ~0.82 with a light 12px blur and no saturation boost (the
  operator, v4.400.3: «I liked the previous color … glassy, but not too
  much» — the lighter .70 glass with saturate 160% read orange), blurred from
  768px up (`.hdr-on-backdrop`). By day the tile NAMES wear that chocolate
  too (#573019, #3d200f on hover). The photos stay for now; a flat SVG cartoon set was
  mocked and approved for a later pass.
  The backdrop (`components/launcher/LauncherBackdrop.jsx`, handed to
  Layout's `backdrop` prop — it must live there, since inside `.page-enter` a
  fixed box is sized to the content column; it runs under the HEADER too —
  `.hdr-on-backdrop`: by night a dark pane, by day a solid CHOCOLATE band,
  the coffee bean's brown (the operator, v4.395.2: «not light like this»),
  which carries its own dark-style colour tokens so the controls and the
  menus that open inside the header read light-on-brown; and it sits at
  `z-index: 20`, because its backdrop-filter makes it a stacking context and
  without that the search results, the bell and the account menu painted AND
  hit-tested under `.page-enter` and the tiles — 2026-11-03, the results
  showed through the tiles and a press on one went to the launcher) follows the operator's reference
  image: a warm golden gradient with Safia's products floating at different
  depths — near ones sharp with a soft shadow, far ones out of focus, the big
  ones cut by the screen edge. Only the TAKEAWAY CUP and MACARONS (pink,
  pistachio, chocolate) float, drawn as CARTOONS in one soft-clay SVG style
  (the operator: «cartoonish like the coffee», v4.396.0; real cut-out photos
  were tried in v4.394.0 and replaced; cakes, a latte, a croissant and a
  coffee bean were dropped in v4.396.1 as «too much distracting» — do not
  bring them back unasked). A hidden sprite of `<symbol>`s (`lo-cup`,
  `Macaron`), no image files; the blur and shadow are SVG filters rasterised
  with each object, so the browser only moves finished layers. A new product
  is one symbol and one `FLOATS` row. They keep to the edges — on a phone only the ones clear of
  the tiles show (`wide` = desktop only). By
  night the same scene sits under a dark veil with gold dust. Motion is slow
  on purpose («loyalty, peace, premium»): the tiles gather in on arrival, the
  clouds breathe and turn one after another as a wave, a band of light
  crosses the tiles in turn, the treats bob and turn a few degrees, a tile
  lifts on hover, the HR tile's badge ripples. **Only opacity and transforms
  animate** — never a CSS filter, blur, box-shadow or backdrop-filter — so a
  phone's compositor carries it; the light pools are size-capped GPU layers;
  prefers-reduced-motion stills all of it. Two
  triples per hue: `--hue` (glyph by night, sidebar label) and `--glow`
  (cloud and day tile, 500 shades), plus `--cloud` where the 500 shade reads
  as a shadow behind its tile (gold → brown, slate → grey). A cloud's
  ellipses must end INSIDE its box, or the box edge cuts a visible rim.
  **Keep the tile clouds faint** — the operator found the first cut «too much
  background shadow» (v4.390.1–2); the golden backdrop with its shadows came
  after, with «don't worry about shadows for background» (v4.392.0). By day
  the gold tile (Overview) takes a deeper gold, or it sinks into the ground.
- **«Xush kelibsiz, {name}!» heads the tiles** (2026-11-03, the operator) —
  `apps.hello`, the signed-in profile's name as the header prints it (`tl`),
  the name and its «!» kept on one line together (`.apps-hello-who`). It is
  TYPED (the operator, same day): each letter `.apps-hello-ch` is held
  invisible for its `--d` and then simply there, on an uneven beat with a
  breath after punctuation (`typingPlan`), stretched to start at 120ms and
  land the LAST letter as the last tile settles (`TYPE_END`, from the tiles'
  own 55ms / 60ms / .9s — keep in step with index.css), a caret after the newest letter
  that blinks four times at the end; never a 1ms step with a fill — float
  rounding left letters hidden. A screen reader reads it once from a
  `sr-only` copy. On a
  phone its height is paid back (smaller top padding, 12px tile padding) so
  the last row still clears the bottom-corner treats.
- **Not built:** the launcher for shift-managers, supervisors and leaders,
  per-app language packs.

## The admin app (`/panel/<id>`, from 2026-11-03)

The operator: «treat the admin as a separate app, and treat these tabs as
pages». Until then the admin tile opened ONE page, `/admin/upload`, whose 29
destinations swapped by `?tab=` behind a sidebar and a bottom sheet of their
own (`pages/admin/AdminPanel.jsx`, deleted). Now every destination is a PAGE
of the `admin` app, exactly like the pages of the other launcher apps. The
plan, and the alternative not taken, is `docs/plan-admin-app.md`.

- **The URL is `/panel/<id>`**, `/panel` the app's home. The operator chose it
  over `/admin/<id>` (2026-11-03): `/admin/*` is still the BACKEND's API
  prefix (`routers/admin.py` and three more routers answer there, and
  `GET /admin/users` is an API route), so pages there would have meant moving
  the API first. `/panel` collides with nothing: no backend route, not in
  `sw.js`'s pass-through list, not a server path for the Android bundle, not
  in nginx's or the supervisor's backend-only list.
- **The old address redirects, permanently** — `/admin/upload?tab=X` →
  `/panel/X` with every other query parameter kept (`LegacyAdminRedirect` in
  `App.jsx`; the bot's registration button carries `status=pending`), and
  `/admin` / `/admin/upload` → `/panel`. Telegram messages already sent hold
  the old URL for as long as the chat exists. `SPA_ADMIN` in `sw.js` and the
  supervisor's `_SPA_ADMIN` stay for exactly these two redirect paths.
  `POST /admin/upload` is still the backend's old attendance upload — a
  different thing at the same path.
- **`ADMIN_NAV` in `config/adminNav.js` is the single source of truth** for
  order, sections, icon, label, description and capability key. Everything
  else derives from it: `ADMIN_PAGE_LINKS` (`config/navLinks.js`, the sidebar
  and `utils/apps.js`), the header search, the tab title (`DocumentTitle`
  imports it lazily so its icons stay out of the boot chunk). `adminPage(id)`
  is the path, `adminAllows(n, isAdmin, capTabs)` THE access test,
  `firstAdminPage` the landing page. Never introduce a second parallel list.
  The ONE other per-page list is `pages/admin/adminPages.js` — the lazy
  component map, id → `lazyWithReload(() => import(...))`, nothing else; a new
  page is an `ADMIN_NAV` entry plus one line there.
- **`pages/admin/AdminPage.jsx` is the frame** every `/panel/<id>` renders
  (`PanelRoute` in `App.jsx`, keyed by id so a move between two admin pages
  mounts a fresh Layout like any other navigation): access per page (an admin
  every page; anybody else only what their capabilities name — a page they
  may not open lands them on the first one they may, with the amber
  `admin.tabDenied` band; none at all → `/`), `Layout title` = the page's own
  name, ONE content column (`max-w-6xl`, so the column's edge never moves),
  the one-line `admin.desc.<id>` with the red «Xavfli» chip on a danger page,
  and a skeleton while the page's chunk loads. A page renders **no frame of
  its own** — no `max-w-*`, no `mx-auto`, no outer padding. The one
  exception to the column is a page marked `wide: true` in `ADMIN_NAV`, which
  gets the full content width — a canvas, not a column of forms (the org
  chart, `docs/org-chart.md`). `AdminHome`
  (`/panel`): an admin lands where the app was left (`appEntry("admin")`),
  else its first page; a grantee on their first allowed page.
- **Each page is its own chunk** (the one 649 KB `AdminPanel` chunk is gone).
  `preloadOpenedRoute` preloads the frame and the page for a `/panel/<id>`
  address.
- **Navigation is the app's sidebar.** Inside the admin app the sidebar
  groups its pages by `APPS.admin.sections` (= `ADMIN_GROUPS`, six folders
  with their own icons, the accordion the register uses), in order of how
  often they are used: **Kunlik ish** (attendance, production, broadcast) →
  **Odamlar va ruxsat** → **Lider nazorati** (the checklist pages and the
  exam) → **Zavod sozlamalari** (factories, shift times, ojidaniya rules) →
  **Ulanishlar** (every outside system: Verifix, Google Sheets, AI keys,
  Tasker, Trello, Notion, ovens) → **Tizim** (registers, audits,
  translations, and LAST the two data-destroying tools, still red icons;
  never put one next to a daily page). Until 2026-11-16 there were four
  folders — «Vositalar» held 19 of the 32 pages and «Xavfli» held two. **The
  six folder ids are new (`adm-*`) on purpose**: a layout saved on the org
  chart names the old four (`daily`, `people`, `tools`, `danger`), and
  `RETIRED_TABS` in `utils/navLayout.js` drops them when it is read, so their
  pages fall into the new folders instead of the saved layout pinning the old
  sidebar. Folder names or icons the operator typed onto those four are
  dropped with them.
- **Retired admin pages land somewhere (2026-11-16, 32 → 29 pages).**
  `RETIRED_ADMIN` in `config/adminNav.js` maps a retired id to the page that
  does its job; `AdminPage.jsx` reads it before `ADMIN_NAV`, so a bookmark, a
  Telegram link or an open tab never hits a dead end. A page retired later is
  one more line there. `access` («Sahifalar (rol bo'yicha)») →
  `/panel/orgchart?v=apps` — the org chart's «Ilovalar» ticks the same role
  matrix (`PUT /admin/page-access`) and reaches every key of
  `config/pages.js`, checked when it was retired; `actions` («Harakatlar
  tarixi») → `/panel/logs?via=grant` — «Jurnal» filtered to what was done
  through a grant (see `docs/admin-registers.md`); `idlesource` («Kutish
  manbasi») → `/panel/idleowners` (see `docs/ojidaniya.md`). The backend
  endpoints of all three stay, so a tab still open on an old page keeps
  working. **Considered and KEPT**: «Davomatni o'chirish» (`cleanup`) wipes a
  CLOSED day too — its confirmation and the live day's close — which the
  Attendance page's delete refuses (`_require_open_day`), and it is the only
  door for a non-admin holding `CAP_CLEANUP`; «Yo'qolgan xodimlar»
  (`lostworkers`) — a Davomat save still wipes a unit's day wholesale, the
  very cause it audits, and it carries the repair.
- **Two pages that were one job are one page with tabs (2026-11-16, 29 →
  27).** «Hisobga olinmaydi» (`ltexclude`: «Kunlar» = the day exclusions,
  «Liderlar» = the leader cut-offs; `/panel/ltcutoff` lands on
  `?t=leaders`) and «Verifix» (`verifixsync`: «Sinxron» and «Ulanish»;
  `/panel/verifix` lands on `?t=connection` — the id stays `verifixsync`
  because the sidebar count, the bot and the notifications link it).
  `pages/admin/AdminTabs.jsx` is THE frame for such a page: view tabs over
  the old pages unchanged, `?t=` the open tab (else the device's last), each
  tab's old one-line description under the toggle, and **a tab stays mounted
  once opened** — a tab switch is no link the leave guard can ask about, so
  unmounting would silently drop a draft (the Verifix login). A third merge
  is one more `TABS` file like `LeaderNotCounting.jsx`.
- **«Hujjatlar tarixi» left the admin app for HR (2026-11-16, 27 → 26).**
  It reads HR documents, so it is a page of the HR app now — `/doc-audit`,
  a `people` link (`adminOnly`, no page key, like «Tarkib»), its endpoint
  still `/api/admin/doc-audit` behind `verify_admin`. `/panel/docaudit`
  lands on it (`RETIRED_ADMIN`).
- **An admin page can sit in another app** (2026-12-09, «SAP fayllari» into
  Production): its `ADMIN_NAV` entry's `app` seats it there by default
  (`ADMIN_PAGE_LINKS` then gives it no admin `section`, which would name a
  menu tab that app does not have). Its address, frame and access stay the
  admin app's. A saved layout needs the move too — a one-shot through
  `nav_layout.move_screen`.
- **On a phone** the ☰ drawer is the same list. A capability grantee has no launcher, so the
  admin pages their grants open are rows of their own sidebar, under an
  «Admin» section (`NAV_GROUPS.admin`) when the list is long enough to group;
  an admin with no app open sees them there too.
- **Unsaved edits: `useLeaveGuard(isDirty)`** (`hooks/useLeaveGuard.js`; the
  provider is `components/layout/LeaveGuard.jsx`, mounted by `Layout`, so any
  page may use it). While any caller is dirty, ONE capture-phase click
  listener asks («Saqlanmagan o'zgarishlar») before an in-app LINK to another
  path is followed — the sidebar rows, the logo, the launcher button, the
  bell, a link inside the page — and `useGuardedNavigate()` does the same for
  code that navigates (the header search). Thirteen admin pages call it (the
  org chart (the page-access matrix until 2026-11-16), translations, permissions, broadcast…); any page holding
  a local draft must. Not covered, as before: the back gesture (it needs a
  data router's `useBlocker`) and closing the tab.
- **Links into the app** use `/panel/<id>` everywhere — the frontend's deep
  links (AI keys, Verifix, Trello, broadcast, profiles, data sources…), the
  bot's buttons, the notification links (`notification_center.link_for`
  `admin_tab`), the server's DMs. A destination added by splitting an
  existing one carries `capKey` pointing at the original id, so the split
  cannot narrow any grantee's access.
- **Sidebar counts on two admin pages (2026-11-06)** — a red number beside
  «Foydalanuvchilar» (registrations waiting: `TelegramUserRole.status =
  'pending'`) and «Verifix sinxron» (suggestions waiting:
  `VerifixSyncItem.status = 'open'`), bubbling onto the collapsed folder and
  showing as a dot on the icon rail, like `/staff`'s. ONE endpoint feeds both,
  `GET /admin/nav-badges` (`verify_admin`, two COUNTs), polled every 60 s from
  `Sidebar.jsx` into its `BADGES` map, keyed by the page's path. **Admins
  only**: a capability grantee who opens the page through `users.manage` sees
  no count. `/admin/users` and `/api/admin/verifix-sync` return whole registers
  — never poll them for a number. A third count is one more key in the
  endpoint and one more line in `BADGES`.

## The profile page is one column (`/profile`, `/profile/:ptype/:pid`, 2026-11-11)

The operator, 2026-11-11: the page «lacks a life» — clean, nothing overlapping
on any screen, several colours with none of them taking the page over.
`pages/Profile.jsx`, both views (own and manage):

- **The identity header** (`ProfileHero`): a band in the ROLE's hue with the
  role's icon faint in it, the photo standing on its edge, the name, the role
  chip, one context line. The hue is `ROLE_COLORS` in `utils/chartPalette.js`
  — the Users register's chips read the same map (admins have none there; the
  header gives them indigo).
- **Three facts under the name** (`ProfileFacts`) answer «can this person get
  in»: Telegram linked · the site login · the last sign-in. So the «bound»
  chip and the cards' «last login» line are gone — said once, at the top. A
  fact's value WRAPS, never cuts: the login or the date is the whole tile.
- **The photo's actions sit on the photo**: a camera badge picks a file; once
  there is a photo, a ⋮ on the band offers replace / delete (`usePhotoActions`
  — one picker, one confirm dialog). The two buttons and the format hint left
  the header (the hint is the badge's tooltip; a refused file says why).
- **One column of full-width cards**, never two side by side — their heights
  follow their content. A card splits in two INSIDE (`@xl:grid-cols-2`), and
  that asks the COLUMN's width, not the viewport's: the page column is a
  `@container`, because the sidebar takes 256px of a tablet and a viewport
  breakpoint would split a 460px column. A new two-column block on this page
  uses `@xl:` / `@2xl:`, never `sm:` / `lg:`.
- **One hue per section**, worn only by its icon chip (`SectionHead`'s `color`):
  details blue, site login purple, Telegram sky, danger red. Gold stays the
  action colour.
- **Save is a bar at the bottom, there only while something is unsaved**
  (`SaveBar`). The header's always-present disabled button is gone, and with
  it the «is the header button on screen» observer. Still ONE save for the
  form and the login rename (`useSaveTarget`).

## On a phone (2026-11-20)

See `docs/leader-phone.md` — a leader's phone menu named for the job («Bugun · Havotirlar · Ish grafigi · Kutish · Natijam»), the «Bugun» landing, the app bar and the profile popover on a phone. md+ is unchanged.

## The back button — in the app bar, on every page, in every opening (2026-12-17)

The operator: «Add back buttons everywhere where it's needed», then, the same
day, on the first cut (an «← Orqaga» in the page and Telegram's own Back):
«we don't always use telegram. We also use mobile apps and websites. I've also
separated this website as an app and it doesn't have the native back buttons.
Always remember. The app isn't for only one type of opening.» An installed
website window has no browser chrome, so without the app's own back a reader
who followed a link (a report figure, a chart, a name, a cell) had no way back
at all.

- **THE back is in the app bar** — `components/layout/HeaderBack.jsx`, an
  arrow chip between the launcher button and the title (☰ · ⊞ · ← · title on a
  phone, 44px like its neighbours). It shows on **every page that has a page of
  ours behind it** (React Router's `history.state.idx` > 0) — menu pages
  included — in a browser tab, the installed app window, the Android app.
  Inside Telegram the bar draws no arrow: Telegram's own Back button at the top
  of the mini app (and Android's back gesture there) runs the same action
  (`hooks/useTelegramBack.js`), so a phone never shows two; a Telegram too old
  for that button (< 6.1) gets the bar's arrow.
- **A page that is OPENED by drilling in declares its back** with
  `components/ui/BackButton.jsx` (`hooks/usePageBack.js`): it renders nothing
  in the page — it hands the bar `to` (where the page goes when opened COLD: a
  bot button, a shared link, a reload — its parent list, or «/» where the route
  is open to every role), `label` (the arrow's tooltip and screen-reader name)
  and `onClick` (a back that is not «the page before»: a lesson → «Darslar», a
  brigadir's day → the shift's board on that day, the KPI preview → «Liderlar
  KPI»). With a declaration the arrow stands even with nothing behind the page.
  Outside a Layout (no bar) `BackButton` still draws its own «← Orqaga».
  `useGoBack(to)` (`hooks/useGoBack.js`) is the same action for an error
  screen's button.
- **It asks before leaving unsaved work**: the bar's back goes through the
  leave guard (`useGuardedNavigate`, which now takes `-1`), like any link.
- **Telegram's Back with a dialog open closes the TOP dialog** — an Escape sent
  to it, so a draft still asks first — and the page stays. ONE dispatcher is
  attached to Telegram (it fires every handler it was given); the newest
  registration answers. The full-screen guide (`EducationGuide`) uses the hook
  directly.
- **Pages that declare a back**: `/cells/:id`, `/skus/view`, `/brigadir/:id`
  (its loading and not-found states too), `/people/:id` and a name pressed
  elsewhere (`/people?find=`), `/profile` and `/profile/:ptype/:pid`,
  `/notifications`, `/tg-user/:tid`, `/targets/:id`, `/hub-tasks/:id`,
  `/assessment/:id`, `/education/:id`, `/broadcast/:id`, the day and unit
  reports (whose bare `navigate(-1)` did nothing on a report opened from a bot
  message), the appeal chat, `/daily?manager_id=`, the KPI preview. Their
  hand-rolled in-page «← Orqaga» copies are gone. The 404's «Ortga» shows only
  where a page stands behind it.
- The camera (`/proof/camera`) and `/broadcast-receivers` keep their own
  full-screen chrome.

## A page's own menu goes INTO the sidebar — never a second one (2026-12-20)

«Mailing» first drew its folders as a column of its own inside the page, beside
the platform's sidebar, which listed one row — «Pochta». The operator: «You
don't need to show pochta as a menu item. Use the current sidebar for the
mail's sidebar. 2 sidebars are actually bad ux».

`Layout` takes `sidebar` — `({ expanded, close }) => node` — and the Sidebar
draws it inside its own shell (brand, pin, the phone's search, the footer stay):

- **inside an app** (a launcher viewer) it IS the list: the app's rows are not
  drawn — «Mailing» opens on «Yangi xat», the folders and the mailbox, no
  «Pochta» row;
- **in the register** (a viewer with no launcher — brigadirs, leaders, shift
  managers — for whom this list is the only way to their other pages) it comes
  first, then a rule, then their pages; the row of the page that drew the menu
  is left out, its menu stands for it;
- a menu that renders nothing (`() => null` — «Mailing» before a mailbox is
  connected) leaves the app's list empty and draws no rule.

`expanded` is false on the desktop icon rail (draw icons, the label folding
like a row's, a dot for a count), `close` shuts the phone drawer after a pick.
A row uses the sidebar's anatomy (`nav-item`, the 16px icon column, `px-2.5
py-3 md:py-2`) in an UNPOSITIONED wrapper (the pill measures `offsetTop`
against the nav), and the current one carries `aria-current="page"`: the
sidebar's one sliding pill then marks it, re-measured on a query change too
(`?f=` is the folder). On a phone the drawer holds the menu, so the page keeps
its primary action in view itself («Yangi xat» beside the list's search).

