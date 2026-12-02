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
nothing else is touched. So the demo brigadir signs in **with its password**
in a browser or the Android app, and inside Telegram by an approved request
(below).

**Inside Telegram — a REQUEST an admin approves, never a password
(2026-11-30).** The operator asked «make it work in Telegram too»; the first
build put a password field on the sign-in page, and the operator struck it the
same day: «what did you put a password field only for this? If you didn't and
when user sent a request what bad thing could happen?» — nothing: the platform
already admits every account by a request an admin approves, and that ties the
demo to ONE Telegram account an admin picked, where a password works from any.

- **The row.** On «Ismingizni toping» (`pages/Login.jsx`, the register
  keyboard's page) a search for «demo» — 4+ letters of «demo brigadir» —
  shows ONE row, «Demo brigadir» («Demo · video uchun»), built on the page
  (`DEMO_ENTRY`), never in the options list, so browsing by unit never lists
  it and nobody searching their name meets it. Confirming sends
  `{role: "demo"}` through `sendData`, like any claim.
- **ONE MORE PROFILE of the account, never a separate account.** The second
  build turned away an account that already held a profile («Demo brigadir
  uchun alohida Telegram akkaunt kerak»), and the operator — an admin asking
  from his own account through /register — answered «Bro are you aware of what
  you're doing. Wtf?» (30 Nov). An account holds several profiles on this
  platform; the demo is one of them, in the same switcher.
- **The request** (`telegram_bot._demo_request`): no profile row is claimed in
  `public`. The account goes on ONE `public` setting, `demo_world_members`
  (`services/demo_world.py` — tid → status, Telegram name, @username, time,
  `active`). An admin's request is approved on the spot («admin_role_added»,
  as every role an admin adds); anybody else's is `pending` — the person gets
  «waiting_approval», every admin «🎬 Demo brigadir so'rovi» with the Telegram
  profile, ✅ / ❌ (`ap:demo:a|r:<tid>`, `_decide_demo`) and a button to «Demo
  brigadir». Refused while the world is not built («claim_failed»). Decisions
  are DMed and written to «Jurnal» as identity approvals / rejections.
- **The switcher.** An account holding the demo gets «Demo brigadir»
  (`routers/auth.DEMO_ROLE_REF` = −9,000,001, `demo_switch_row`) as one more row
  of its own sign-in's switcher (`with_demo_row`; an admin with no other
  profile gets the admin row listed beside it). Picking it is POST
  `/api/auth/switch-role` with that ref, answered by the forwarder
  (`demo_world_proc._switch` → `demo_world.enter`: `active` = true, no token —
  the client reloads). Inside the demo the switcher is the account's OWN
  profiles plus «Demo brigadir», active (`demo_signin_switcher`, patched onto
  the demo process's answer by the forwarder); picking an own profile is
  `demo_world.leave` — `active` = false and that profile becomes the one the
  next sign-in opens. Identity in both is the request's verified initData.
- **The route** (`demo_world_proc._webapp`, ahead of the bearer check): a
  Telegram sign-in with VALID initData goes to the demo process (with
  `x-demo-member: 1`, set by the forwarder alone and stripped from everything
  it forwards) when the account holds the demo AND it is active or the account
  has no profile of its own (`member_route` — such an account opens straight
  into it); a waiting account with no profile of its own is answered
  `{"status": "pending"}`; everything else is the real sign-in. Ahead of the
  bearer check because a launch carries the last session's token.
- **The demo process** (`routers/auth.webapp_login` → `demo_world.ensure_member`,
  only under `demo_mode.PROCESS` and the mark): the account's `telegram_users`
  and `telegram_user_roles` rows are made in `demo` — supervisor of the demo
  unit, approved — and the ordinary Telegram sign-in mints the session. A
  rebuild drops them; the next launch makes them again.
- **Leaving.** «Chiqish» on «Demo brigadir» (DELETE
  `/api/auth/roles/-9000001`, answered by the forwarder — `_leave_demo`) takes
  the account off the list; its next launch is its own profile, or the
  sign-in page when it has none. An admin removes an account on «Demo
  brigadir»'s «Telegram orqali kiradiganlar» list (DELETE
  `/api/admin/demo-world/members/{tid}`, `admin.tab.demo`).

«Shu yerda ochish» on the card stays: it opens the demo in THIS tab for an
admin (`session.openDemoTab`, `tab: true`), and the boot takes the browser path
for that tab only (`session.isDemoTab`); «Chiqish» or closing it is the
admin's own account again. The password stays for a browser and the Android
app.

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
  «today» with every day since the 1st of last month closed behind it (and
  yesterday's recording is gone);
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
never numeric). A shift manager, Mavlonov Sanjar (shift 1), so a concern can be filed to and
moved up to somebody. Every name was checked against the real plants' people
on 30 Nov («Karimova Dilnoza», the first pick, belongs to two of them).
Everything is dated from the build day: every day from the 1st of LAST month
to yesterday closed (`demo_seed.past_days`, 30–61 days — the operator saw
/zagruzka's month empty from 1 to 15 November under the first 14-day world,
30 Nov: «Why empty?») and today
open, CUT AT THE BUILD MOMENT — a task, a stop or a delivery later than the
build is not there yet (so «Qayta yaratish» just before a recording gives a
mid-shift day). `DEMO_SEED_ONLY=a,b` runs only those page seeds — a
developer's knob on a scratch copy; production never sets it.

What each page seed writes, and the choices that are not obvious:

- `demo_seed_load` — the platform builds the people pages from a FAKE VERIFIX
  READ: a Verifix login in the demo's `app_settings`, `live_verifix_reads`
  rows in the live job's shape (`dir` with the four cells' 24 workers, one
  `day:` row per day), each past day closed through `LiveDayClose` +
  `live_projection.close` (so `day_approvals`, `attendance` and
  `live_projections` are the close's own rows), «Odam soni» per team = the
  people who came (typed = counted, no warning flag), ПЛАН/ФАКТ per line
  following from it, Kelish placements through `kelish.track_placements` (their
  `until` stays NULL — the open state the concerns' worker picker reads) and the
  leaders' marks. Two weak days. **The demo process serves stored reads only**
  (`verifix_live.day_read` and `_directory` under `demo_mode.PROCESS`): a read
  attempt would store the seeded day EMPTY, since a demo id asks Verifix
  nothing. Today's «Odam soni» close works only from a build after the shift
  ends (before it, nobody has a check-out). The production calendar has no
  dots (they mark SAP uploads, none seeded). The load was tuned WITH the stops
  `demo_seed_records` writes: change one, re-check the other.
- `demo_seed_leaders` — the unit files PER TASK like every real one (a
  `leader_unit_settings` row and the 13 settings rows real shift-1 units carry,
  whose camera tasks are what put a bot day on the register); every past day per
  leader with a fixed story told over each fortnight counted back from
  yesterday (`MISSED_DAYS` / `_missed`, `PINNED` on the last days — so the
  last two weeks read the same whatever the world's length; missed days, one
  weak leader at ~76 %), AI reviews
  with clocks inside each task's window, two objections and one late proof
  waiting at the brigadir's stage, one settled, three exam results. No photos:
  there are no bytes to serve, so cards show verdicts and times only.
- `demo_seed_records` — 10 leader-tier tasks with threads, concerns at the
  leader and brigadir steps with moves and resolution notes, worker concerns,
  stops on most days (the `cell_ojidaniya_intervals`), «Kutish yechimlari»
  answered but two, changeovers and their standard, six quality complaints
  (they SURVIVE «Yangilash»: the sheet is not configured in the demo, and the
  sync fetches before it deletes), container deliveries with today's 14:00 one
  waiting for «Qabul qilish».

**Checked before shipping** (a scratch copy of production, no server): the
demo child ran as a database role with NO right on any `public` table (it
could only draw ids from the sequences); signed in through the real
forwarder, every brigadir page answered 200 from the demo world, writes (a
task comment, a concern comment, a new concern to the shift manager, a
receipt, a solution) answered 200, the child logged no error, the real key
refused the demo token — and `public`'s insert/update/delete counters read 0
after a full rebuild and the whole session.
