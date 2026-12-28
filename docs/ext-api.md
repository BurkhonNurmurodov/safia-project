# The external read API

## The external read API (`/api/ext/v1`, 2026-11-11)

The operator asked for an API another system can read: the cells (Verifix
code, SAP code, group), a cell's plan for a date, its SKUs for a date, and the
workers' clock-in/out for a date — «the date also could be today».
`routers/ext_api.py`, three GETs, read-only.

- **The token** (see «Personal tokens» below): `Authorization: Bearer <token>`
  or `X-Api-Key: <token>`. Wrong ones share the report door's throttle (ten in
  ten minutes per address). `/api/ext/` is in `security._EXEMPT_PREFIXES`, so
  no Telegram session is involved; a refusal is `401 bad_token`.
  **A live token is looked up BEFORE the throttle and is never refused by it**
  (v4.468.0): the address the throttle counts can be typed (`CF-Connecting-IP`
  at the origin, see `docs/web-clients.md`) or shared (one NAT, one VPS), so
  ten wrong tokens on it — or one system polling with a revoked token — locked
  out every other system behind it for ten minutes. A token is 32 random bytes,
  so nothing is guessed meanwhile; the price is one indexed digest lookup per
  wrong call from a throttled address.
- **`date=YYYY-MM-DD`** on all three; blank = today on the Tashkent clock. A
  night shift belongs to the date it started on. **`cell=<verifix code>`** on
  the two dated ones narrows to one cell; without it every cell comes back in
  one answer.
- **`GET /cells`** → `{date, cells: [{code, sap_code, group, leader, brigadir,
  shift}]}` — the cells standing that day that carry a SAP code
  (`cell_lookup._cells_on`: the unit, leader and letter OF THAT DAY). The
  Verifix `code` is the key everywhere; a SAP code is not unique.
- **`GET /production`** → per cell `{code, sap_code, group, plan_minutes,
  fact_minutes, skus: [{sap_code, name, unit, plan, fact, plan_minutes,
  shared}]}`. The SKUs are the «Zagruzka fayli» rows of the cell's unit
  (`_build_dashboard`) cut to the cell as a leader's page cuts them
  (`wc_group.in_scope`), **only the lines with a plan or a fact that day**. The
  cell's minutes are `zagruzka_source.cell_labor`; `null` = nothing reaches the
  cell that day, never 0. A line no letter claims is listed under every cell of
  its work centre with its WHOLE quantity and `shared: true`, while the cell's
  minutes carry an even share of it — so a lettered cell's `plan_minutes` is
  not the sum of its SKUs' minutes.
  **A SKU's `containers`** (v4.468.0, for the internal-logistics app, which
  moves them): `{yellow|round|grey|bucket|box: {capacity, count}}`, one entry
  per container the catalog line states a capacity for (`pp_products.cap_*`,
  the «Pozitsiyalar» columns — see «…and a line's four CONTAINERS» in
  `docs/production-quantities.md`); `count` is `pp_containers.count` of the
  line's plan, the figure the page and «Konteynerlar — jami» show, `null`
  without a plan. `{}` = no capacity entered. A `shared` line's count is the
  whole line's, like its `plan`.
- **`/production` builds each unit's page LEAN** (2026-11-27 speed audit, the
  operator's «Yes, apply it»): `_build_dashboard(…, rows_only=True)` stops
  right after the engine and the leader group cut, like `totals_only` does for
  the shift report — the day lock, Verifix staffing, team clocks, unknown /
  archived SKUs and фаза ops only dress the page. Measured on the 25 Nov copy
  (20 units): an all-cells call went 480–780 ms / ~540 queries → ~210 ms /
  ~200, one cell 40–58 ms → ~21 ms; the answers were byte-identical over three
  days. **A field added to a SKU from something computed AFTER the cut** (as
  `op` is) needs that work moved above the `rows_only` return. Still per unit:
  the catalog and cell reads (≈10 queries a unit) — batching them is the next
  step if a system ever polls hard.
- **`GET /attendance`** → per cell `{code, workers: [{employee_id, name, job,
  clock_in, clock_out}]}`, times as `2026-11-09T07:53+05:00`. A unit whose day
  is CLOSED answers from the closed copy (`attendance`: exchanges applied,
  `employee_id: null` — that table holds no Verifix id); a unit still open
  answers from the live Verifix read (`live_staff`), everybody under their HOME
  cell with their Verifix `employee_id`. `clock_in: null` = did not come (yet),
  `clock_out: null` = still inside or no check-out. `live_read_at` is the
  oldest live read answered from. Passport / PINFL never leave.

## Every team: its names, and whether it works (`GET /teams`, 2026-12-28)

The operator: «I need API for the team with Verifix name and IMS name and is
it working or not». A team is a CELL (the word on «Ishlayapti» and «Bo'limlar»).

- **`GET /teams`** → `{date, teams: [{code, verifix_name, ims_name, brigadir,
  shift, working, closed}]}`, every cell of the register by code — one with no
  SAP code and an archived one too, which `/cells` leaves out. No parameters:
  a name and a status are only known as they stand now.
- **`verifix_name`** is the subdivision's name as Verifix writes it («0811
  Горячий пирож», `cells.vfx_meta.name`), `null` for a cell not tied to one;
  **`ims_name`** is the register's name (RU, else uz · uz_cyrl · en). The live
  sync keeps the RU name on Verifix's without the code, so the two usually
  differ by the code alone. This door is an exception to «A cell is its CODE»
  (`docs/cells-and-org.md`): both names were asked for.
- **`working` is «Ishlayapti»** — `cell_status.of_cells`, the /cells pages' own
  answer: a product of the cell has a ПЛАН above 0 today; `date` is that day
  (08:00 → 08:00). `false` is «Reja yo'q», not «nobody is there»: a washing
  cell with no SAP code is always `false`. **`closed`** = archived in the IMS,
  never working.
- It is an endpoint of the «production» API, granted on «Profillar» like any
  other; nobody who had the API gained it, and a token from before endpoints
  were chosen does not read it (`LEGACY_ENDPOINTS` is spelled out now).

## The equipment register on the API (`GET /equipment`, 2026-11-27)

The operator: «We need to make an API for this table» — the «Uskunalar»
register (`docs/equipment.md`). A fourth GET on the same router, same token.

- **`GET /equipment`** → `{equipment: [{id, name_real, name_doc, serial,
  status, inv_code, department, brigadir, leader, cell_code, responsible,
  responsible_id, cell_brigadir, cell_leader, cell_department}]}`, every row
  in register order (`Equipment.id`). `cell_brigadir` / `cell_leader`
  (2026-12-02) are READ off the row's linked cell — its brigadir and leader
  today by the platform's names, `null` where `cell_code` names no platform
  cell (`equipment.DERIVED`, `docs/equipment.md` «An item is linked to its
  cell»); `cell_department` (2026-12-03) is that cell's bo'lim in Uzbek words
  («Keks bo'limi · A blok · 2-qavat»), `null` where no linked cell has one
  (`docs/equipment.md` ««Otdel» is the cell's BO'LIM on the platform»). No `date`,
  no `cell`: the register is not dated. **A blank column is `null`**, as
  everywhere on this API (the table stores `""`); `id` is the stable key —
  serial and INV code are blank on many rows. `status` is the grade letter
  a · b · c, meaning unstated (as on the page).
- **The owner must ALSO be allowed «Uskunalar»** (`api_tokens.owner_ok(db,
  row, "equipment")`) — the register is admin-only by default, and «API» alone
  would have opened it to everybody holding the API page. Otherwise
  **`403 no_page`**; the first key (`KEYS`, no owner) never reads it. `_client`
  hands the token row on as `request.state.ext_token`.
- **The columns ARE the register's** (2026-11-30, superseding «listed once,
  never the page's form»): `ext_api.EQUIPMENT_FIELDS = ("id",
  *routers/equipment.FIELDS)`, the page's own form, so a column added, renamed
  or removed on «Uskunalar» is on the API the moment it deploys — and in the
  manual and the «API» page's tab, which read the same tuple
  (`ext_api_manual._rows`). A column whose words are not written yet reads the
  general `f_eq_any` («a column of the register, as the page shows it») until
  `_EQ_WORDS` names its own. See «Every endpoint follows its structure» below.
- Read-only, like the rest: adding or changing equipment from outside was not
  asked for.

## Every endpoint follows its structure, unasked (2026-11-30)

The operator: «I don't want to tell you every time when the change is made.
Adjust API endpoints also when the original structure is changed. Every API
endpoint should be in sync with the structure itself.» Two halves:

- **`/equipment` follows by itself** — its columns are the register's form
  (above). A rename or removal there renames or removes the field for every
  system reading it, with no warning: that is the asked-for behaviour.
- **`/cells` · `/teams` · `/production` · `/attendance` follow by RULE** — they are
  assembled from several sources (the cells of the day, the «Zagruzka fayli»
  rows, the closed day or the live Verifix read), so no one table can be
  mirrored, and copying their internals out wholesale would push internal ids
  and half-built fields — and the passport / PINFL rule — to other systems.
  **A change to what one of them is built from updates the endpoint and its
  manual (`_FIELDS` + every `_S`) in the SAME change, without the operator
  asking**: a field renamed at the source is renamed here, a removed one
  removed, a new one the endpoint's subject carries added.
- **`tests/test_ext_api.py` holds each answer to its manual**:
  `test_every_endpoint_says_what_the_manual_says` calls the four handlers and
  fails when an answer's keys and the manual's rows differ, or a container type
  the door sends is not named in every language. Not held by any test: a
  `_build_dashboard` row key renamed under `/production` (`r.get("uom")` would
  turn `null` silently) — the rule above is what catches that.

## The «API» page in three tabs (2026-11-27)

The operator: «Split this page into tabs and add it also here», and picked one
tab per API: **«Tokenlar» · «Ishlab chiqarish» · «Uskunalar»**
(`pages/ApiAccess.jsx`, `SegmentedToggle asTabs`, the pick kept per browser as
`apiAccess.tab`).

- «Tokenlar» is the tokens table as before — **one token serves both APIs**.
- Each API tab lists its endpoints (`GET /api/ext/v1/…` + one line each,
  `APIS` in the page) and its OWN manual: `GET /api/api-tokens/manual?part=
  production|equipment` (`ext_api_manual.PARTS`; file
  `safia-ims-api-<part>-<lang>.pdf|md`). A part carries only its endpoints,
  its parameters (none for equipment), its errors (400 for production, 403 for
  equipment) and its rules; **no `part` = every endpoint in one document**, so
  a tab from before the split still downloads a whole manual. A part's own
  words are `subtitle_<part>` / `what_<part>` and `rule_equipment` in `_S`.
- **«Uskunalar» shows only to a viewer who may open `equipment`** — the same
  answer the API gives that viewer's token (403 otherwise); a remembered tab
  the viewer no longer has falls back to «Tokenlar».
- The manual card's how-to sentence (`apiAccess.manualHint`) went with the
  split: the endpoint list says what the manual covers.

## An API's tab IS its reference (2026-11-30)

The operator, on the «Uskunalar» tab: «the page is too empty». The tab showed
one endpoint line and a manual card, while everything an integrator needs sat
only inside the PDF. Now the tab is the reference itself, one card
(`ApiTab` in `pages/ApiAccess.jsx`):

- **The request**: every endpoint as a full URL with a copy button, the
  `Authorization: Bearer` line, and the reader's OWN token that reaches this
  API (the one used last — name, last use, «Nusxalash»), or, with none, a
  «Yaratish» that opens the create dialog with this API's endpoints ticked.
- **What comes back**: per endpoint its fields (name · type · meaning), a
  nested part (`skus`) under its caption; the production tab's `date` /
  `cell` parameters; the errors with what to do.
- **The words are the manual's** — `GET /api/api-tokens/reference?part=&lang=`
  → `ext_api_manual.reference`, built from the same `_FIELDS` / `_S` /
  `_PARAMS` / `_errors` the PDF uses, in the READER's language; only an API
  the profile has (403 otherwise, like the manual's `part`). Never a field
  list typed in the page: a field added to the API reaches the tab by the
  rule that already reaches the manual.
- The manual's downloads moved into the card's head (a language picker +
  «PDF» · «MD»); the separate «Qo'llanma» card is gone. A type wears its ink
  like code (text blue, numbers teal, allowed values purple, `| null` quiet).

## Two tabs and an endpoint picker (2026-12-01)

The operator, on the «API» page: «keep only Tokens and Profiles. And make the
other tabs a selector. We'll add lots of API endpoints, so making one tab for
each isn't professional. Split the production into endpoints and show each as
a separate option.»

- **The tabs are «Tokenlar» · «Profillar» only** (`SegmentedToggle asTabs`);
  beside them ONE `StyledSelect` lists every endpoint of the viewer's APIs
  (`apis` filtered by `tabs`, never typed in the page), **grouped under its
  API** (the select's new option `group`), each row the API's hue dot, `/path`
  and its `EP_DESC` line; searchable once it holds more than 8. Picking one
  shows that endpoint's card (`EndpointCard`); the tabs then show no pill
  and the first tab keeps the keyboard stop (`SegmentedToggle`).
- **One remembered view**, `apiAccess.tab`: `tokens`, `profiles` or an
  endpoint's name. A stored `production` from before opens `/production`; a
  stored `equipment` opens `/equipment`.
- **The card is ONE endpoint**: its path as the title, «API · what it
  returns» under it, its URL, the reader's own token that reaches IT (or
  «Yaratish» with only it ticked), its parameters, «Javob» (its fields), the
  errors. The words still come from `GET /api/api-tokens/reference?part=`,
  asked per API so sibling endpoints share one read. **Each endpoint names the
  parameters its route takes** (`ext_api_manual._takes`, read off the route's
  signature — `/cells` takes `date` only), so the card lists only those.
- The manual downloads in a card's head are still its API's document
  (`part`). Access went per endpoint the same day (below).

## Access per ENDPOINT (2026-12-01)

The operator, asked whether a profile should be able to get a single
endpoint (like just `/cells`): «Yes, per endpoint».

- **`api_access.endpoints`** is THE grant: the /api/ext/v1 endpoints a profile
  may read. `tabs` stays, written in step as the APIs those endpoints belong to
  (`api_tokens.apis_of`) — the manual and the reference are still asked per
  API, and a profile with one endpoint of an API reads that API's manual.
  `endpoints` NULL (an older worker's write) = every endpoint of `tabs`
  (`row_endpoints`).
- **Nobody lost or gained anything**: `startup.add_api_access_endpoints` (a
  `run` step) adds the column and writes out, once, every endpoint of each
  profile's APIs — so an endpoint added to an API later is never granted by
  itself; it is given on «Profillar» like any other.
- **A token reaches an endpoint** only if it was chosen AND its owner profile
  is still granted THAT endpoint (`api_tokens.reaches` →
  `endpoints_for_key`); an owner's admin profile has every one.
- **«Profillar»** lists each profile's endpoints (in their API's hue) and its
  add / change dialog picks endpoints with the create dialog's picker (an API's
  chip still ticks all of its endpoints). `PUT /access` takes `endpoints`; a
  tab from before still sends `tabs`, read as every endpoint of them.
- **A token made for others grants exactly its endpoints** (on top of what the
  profile had) — tick `/cells` alone and the profile gets `/cells` alone.
  `tabs` in that request is no longer read.
- **The page shows a viewer only their endpoints**: the picker, the create
  dialog («for me») and `GET /api/api-tokens` → `endpoints`.

## Personal tokens and the «API» page (`/tokens`, 2026-11-11)

The operator, the same day: «Can we use auth token just like GitHub? The users
with this permission will be able to generate auth tokens for themselves», and
then «on that page they also should be able to download the manual pdf and
documentation as MD file in their selected languages».

- **The permission is the page.** Page key `api` (route `/tokens` — a path
  beginning `/api` would look like an API call), admin-only until opened to
  a role or granted to one person (`page.view.api`) — superseded on 2026-11-27:
  it opens per profile on «Profillar» alone (below). Whoever may open
  it makes tokens for THEMSELVES there; nobody makes one for somebody else.
- **A token** (`services/api_tokens.py`, table `api_tokens`): `sfx_` + 32
  random bytes, shown ONCE in the dialog that made it and kept as a SHA-256
  digest — the page lists a nine-character prefix, never the token. It carries
  a name (the system that will use it) and a lifetime of 30, 90 or 365 days, or «never» (the operator, 2026-11-11:
  «Add an option: never» — `days: 0`, stored as a date a century away so
  `expires_at` stays NOT NULL; the row says `never: true` and the page prints
  the word, with a warning under the toggle while it is picked);
  at most ten active per owner. `last_used_at` is stamped at most once a
  minute, and every accepted call writes an `[EXT]` log line naming the owner
  and the token.
- **A token is its owner PROFILE's, and is asked about on every call**
  (`api_tokens.owner_ok`): the row keeps the maker's session as it stood
  (`payload`) and the owner profile's key. The per-call «does the account
  still hold that profile» check of 11 Nov went with tokens made FOR other
  profiles (v4.685.0 — the maker never holds those); each call now asks that
  the profile still has the tab (see «Profillar» below) **and that the
  profile still stands** (2026-11-30, after the API security review): a
  profile deleted, ended (`role_profiles.ended_on` — a leader Verifix
  dismissed) or a brigadir's unit archived stops its tokens at once
  (`api_tokens._standing`, inside the 30 s `access_rows` cache), and a leader
  Verifix brings back gets them back. «Profillar» still lists such a row
  (`access_rows(every=True)`) so a manager can remove it. A person unbound from
  a profile that stays leaves its tokens with the profile's other holders.
- **Revoking** is the row's ⋮ → «Bekor qilish» (asks first): the owner, or an
  admin, who also sees everybody's tokens with an «Egasi» column. A revoked
  token leaves the list; an expired one stays, red, until revoked.
- **The first key is retired by the first token.** `ext_api.KEYS` (the digest
  shipped in v4.460.0, the key in the operator's `ext-api.key`) is honoured
  only while `api_tokens` holds no row at all.
- **The manual** is ONE document in the four languages
  (`services/ext_api_manual.py`: the structure once, the words per language),
  laid out by `assistant_documents.build` as a PDF or a Markdown file —
  `GET /api/api-tokens/manual?lang=&format=pdf|md`, downloaded in a browser
  and sent to the caller's chat inside Telegram (`xlsx_delivery`). The page's
  language toggle starts on the reader's own language. **A field added to
  `ext_api.py` gets a row in `_FIELDS` and a line in each language of `_S`** —
  a test holds the four to one set of keys.
- Still open: no address restriction (a token works from anywhere), and a
  token reads every cell, not its owner's unit.

## Access per profile and per API — «Profillar» (2026-11-27)

*Per ENDPOINT since 2026-12-01 — see «Access per ENDPOINT» above; below is the
per-API design it replaced.*

The operator's brief, the same day: when an admin makes a token, ask whether
it is for themselves or someone else; for someone else pick profile(s) from
the tree (as on «Xabarnoma»), then the tabs they will have on the page and the
endpoints the token opens; a «Profillar» tab lists who has the page and which
tabs, with an Add button; those profiles make tokens for themselves; a token
holds its endpoints and its expiry. Settled with the operator: a token's owner
can copy it again at any time (only the owner), view-and-revoke for owners,
a lost tab stops that tab's endpoints at once. **The same evening the operator
closed the page to everybody but a closed list of managers** («I've changed my
mind»): `api_tokens.manages` is THE answer, nothing on the Permissions tab
opens it (`page.admin.api` is gone from the catalog), and an admin who is not
on that list opens the page only if a manager gives their profile a tab, like
anyone else.

- **THE registry is `api_tokens.APIS`** — API → endpoints:
  `production` = cells · production · attendance, `equipment` = equipment.
  The page's tabs, the manual's parts (`ext_api_manual.PARTS`) and the door's
  check all read it; `tests/test_ext_api.py` holds every ext route to it. A
  new endpoint is one entry there (and its manual rows).
- **«Profillar»** (`api_access`: profile key → tabs; `GET/PUT /api/api-tokens/access`,
  `DELETE /access/{key}`) — the managers only (`api_tokens.manages`). Add =
  the picked tabs JOIN the profile's; «API'larni o'zgartirish» sets them;
  removing a profile closes its page and stops its tokens (they come back if
  it is added again before they expire). A profile that already has every API
  is not offered.
- **The page opens to a profile only through «Profillar»**: `page.view.api` is
  no longer a grant (`capabilities.CAPABILITIES` skips it), role ticks on
  «API» are ignored (`permissions.PER_PROFILE_PAGES`), and
  `capabilities.capability_pages` adds `api` for a profile with tabs (cached
  30 s, `api_tokens.access_rows`). The profile sees «Tokenlar» (its own) and
  its API tabs only.
- **A token** carries `endpoints` (chosen when made, within the maker's tabs —
  or, made for others, the tabs given with it), `sealed` (the token sealed with
  `web_auth.seal_password`, so its OWNER copies it again —
  `POST /api/api-tokens/{id}/reveal`, refused inside a «log in as» session)
  and `made_by` (the admin who made it for that profile). It belongs to its
  owner PROFILE: whoever holds the profile sees, copies and revokes it.
- **The door** (`ext_api._client`): a live token reaches an endpoint only if it
  was chosen AND its owner profile still has that endpoint's tab
  (`api_tokens.reaches`); else **403 `no_endpoint`**. This replaced the
  «owner must also open «Uskunalar»» gate of v4.680.0.
- **Before 2026-11-27** a token had no endpoints: it reads the production ones
  (`LEGACY_ENDPOINTS`) and cannot be copied again. `startup.api_access_from_tokens`
  (once) gave every profile holding a live token the «Ishlab chiqarish» tab —
  on production that is «3D FACTORY», Azizxon Yoqutxonov's top-manager
  profile, which until then held the page through nothing at all.
- **The make dialog**: a manager chooses «O'zim uchun» / «Boshqa profillar
  uchun»; for others the profile tree (`ProfilePicker`, the broadcast tree with
  the profile as the leaf, `GET /api/api-tokens/profiles`) and the endpoints,
  each API's chips in its own hue (`components/api/apiMeta.js`: Ishlab
  chiqarish blue, Uskunalar orange); the tabs given are the APIs of the chosen
  endpoints. One token per profile; the manager never sees their text. A
  manager's actions here are hidden from other admins' «Jurnal».
- Not done: the «Ilovalar» editor still offers role ticks on «API» (they do
  not stick), and the org chart does not list «API» for profiles with tabs.
