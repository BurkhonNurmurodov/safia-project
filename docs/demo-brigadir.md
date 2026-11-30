# The demo brigadir

## The demo world — a brigadir login for tutorial videos (2026-11-30)

The operator, 2026-11-30: «Create a test brigadir profile with full mock (fake)
data to make an instruction videos. Fake leaders, cells, SKUs and etc.» Asked
where it should live: production (so it is recorded on the real app), «But not
shown anywhere. It should be for only register as and make a tutorial videos.
Its data shouldn't effect the production data.» — and every page a brigadir
has, filled.

**It is a WORLD of its own, isolated twice — never a unit in `public` hidden
by filters.** A first design (a unit on a «Demo» plant guarded in every query)
was dropped once five read-only scouts mapped what a unit in `public` reaches:
every shift manager's scope, the real cause owners' daily idle DMs, every
leader's «Mening o'rnim» pool, «Brigadirlar KPI», AXO's and logistics'
container screens, the bot's name search, the external API — about twenty
shared paths, any one of them missed being a leak. Instead:

- **its own schema, `demo`** — every `public` table's SHAPE copied (`CREATE
  TABLE demo.t (LIKE public.t INCLUDING ALL)`), holding only invented rows.
  Production asked through the report door (30 Nov): the app's role may create
  a schema, and `public` holds tables only (no extension, enum, view or
  trigger there), so a strict `search_path = demo` loses nothing;
- **its own process** — a uvicorn child the real worker starts on the first
  demo request and forwards every demo request to over a Unix socket of its own
  (`app/demo_world_proc.py`). Its memory, caches and threads are its own: the
  real worker holds ~30 in-process caches (admin ids, dated cell links, unit
  → shift maps…), and a demo refresh of any one of them in the same process
  would have handed demo state to real requests.

**What makes a process THE demo process** (`app/demo_mode.py`, `PROCESS` from
`SAFIA_DEMO_WORLD=1`; a real worker installs NOTHING):

- every connection of every engine runs `SET search_path TO demo` — no
  `public` behind it, so a table missing there fails the demo request instead
  of reading production — with `lock_timeout` 5 s and a 60 s
  idle-in-transaction limit, and a pool of 2 (+1);
- tokens are signed and checked with `demo_key()` (derived from the secret
  key), never `settings.secret_key`: a demo token fails its signature in every
  real worker, a real token in the child — FAIL-CLOSED both ways;
- outbound HTTP refuses (`requests`, `httpx`, `urllib` — Telegram, Verifix,
  Google, the AI providers, Notion), raising the library's own connection error
  so the caller's outage handling takes it; notifications are muted
  (`notify_ctx.notifications_suppressed`);
- its `lifespan` boots nothing — no schema step, one-shot, scheduler or
  webhook — and runs a watchdog: it ends when its parent worker is gone or
  after 30 minutes unused, and is the first process the kernel kills under
  memory pressure (`oom_score_adj` 1000). Its log is `backend/logs/demo/`.

**What reaches the child.** `DemoWorldMiddleware` is the OUTERMOST layer of
the real app: a request whose bearer token is a demo token, and a password
login POST naming a username that starts with `demo.`, are forwarded whole;
nothing else is touched. So the demo brigadir signs in **with its password in
a browser or the Android app — not inside Telegram** (a mini-app session is
the Telegram account's own).

**Ids never collide.** `LIKE … INCLUDING ALL` keeps each column's
`nextval('public.…')` default, so a demo row draws from the same sequence as a
real one and never repeats a real id (production has no identity column).
Hand-assigned unit ids start at `demo_mode.UNIT_ID_FROM` (9,000,001), past any
Verifix id.

**Built, rebuilt, removed** (`services/demo_world.py`):

- `rebuild` runs only inside a demo process (`python -m
  app.services.demo_world rebuild` with the child's environment, one at a time
  — a thread lock and an advisory lock): `DROP SCHEMA demo CASCADE`, the shapes
  copied, a WHITELIST of reference rows copied (`REFERENCE_TABLES`: access
  roles and their perms, `leader_task_defs`, translations, languages, lessons;
  `REFERENCE_SETTINGS`: the role × page matrix, the default plant, cell hours,
  the threshold bands, the turnover rule, the HR contact — nothing with a
  secret or a person in it), then the seed; the schema's COMMENT is stamped
  with the `public` catalog's fingerprint (column names/types + index names —
  defaults print differently under the demo path) and `SEED_VERSION`;
- `ensure` is a boot step of the real worker (`later`): it rebuilds when the
  world is missing or the fingerprint or `SEED_VERSION` changed — a column
  added to production reaches the demo world on the next deploy, and so does a
  changed seed (bump `SEED_VERSION`). **A rebuild erases whatever was done in
  the demo since**: there is no partial reset and no column diffing;
- `keep_fresh` (job `demo-world-fresh`, hourly, in the real worker): a world
  built on an earlier Tashkent day is rebuilt once that day reaches 05:00 —
  its dates are relative to the build day, so every recording day opens on
  «today» with 14 closed days behind it (and yesterday's recording is gone);
- «Demo brigadir» `/panel/demo` (`admin.tab.demo`, `routers/demo_world.py`):
  the status, the login and its password in plain text with copy buttons,
  «Qayta yaratish» (from today) and «O'chirish» (the child stopped, the schema
  dropped; «Yaratish» brings it back).

**The invented world** (`services/demo_seed.py` + `demo_seed_load`,
`demo_seed_leaders`, `demo_seed_records`): plant «Namuna zavodi» (code
`Demo`); unit 9000001 «Fayzullayeva Mohira», shift 1, загрузка on; login
`demo.brigadir`; four cells 4301–4304 with work centres A4301–A4304, each led
(and owned) by one leader — Rahimov Jasur, Tursunova Malika, Ergashev Bekzod,
Nazarova Shahlo; six catalogue lines per team (cakes, pastries, baking,
assembly — code-less, seconds per piece); six workers per cell (ids `DEMO-001`…,
never numeric). Every name was checked against the real plants' people on 30
Nov («Karimova Dilnoza», the first pick, belongs to two of them). Everything is
dated from the build day: 14 closed days before it and today open.
`DEMO_SEED_ONLY=a,b` runs only those page seeds — a developer's knob on a
scratch copy; production never sets it.

**Checked before shipping** (a scratch copy of production, no server): the
demo child ran as a database role with NO right on any `public` table (it
could only draw ids from the sequences); signed in through the real
forwarder, every brigadir page answered from the demo world, and the real key
refused the demo token.
