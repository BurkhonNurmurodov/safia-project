# Test profiles

## Test profiles — a test brigadir and a test leader for tutorial videos (2026-12-18)

The operator, 2026-12-18: «We need to create one test leader and test brigadir
profiles filled with mock data only to make teaching videos for leaders and
brigadirs. These profiles will the same as standard profiles. Not fancy type
login methods which is totally different from other logins and registers. Just
their data won't get mixed up with real data. They won't show on any
statistics.» It REPLACES the demo world of 30 Nov (its own `demo` schema, its
own process, the `demo.brigadir` login, the «demo» row on «Ismingizni toping»,
the «Demo brigadir» switcher row, `/panel/demo`): all of it removed in the same
change, the schema dropped on production by the boot step
`startup.drop_demo_world_schema` (with the `demo_world_members` setting).

**The operator's decisions** (settled before the build): a HIDDEN plant of its
own, shift 1; four cells, four leaders — ONE signable test leader, three
data-only — plus invented data-only people above and beside them (a shift
manager, a waiting-time cause owner, logistics / AXO counterparts) so an action
completes on screen and no real person is told; invented names, checked against
every real person on production; ORDINARY profiles in `public` — the account's
ordinary profile switcher in Telegram, the ordinary generated password in a
browser or the Android app; attached by admins only, on «Test profillar» —
never listed on «Ismingizni toping», the guest picker or the bot's name search;
a history rebuilt every day at 05:00 and by a button; hidden everywhere else,
admins included (plant pickers and «All plants», rankings, reports, exports,
the external API, the Hub `/directory`, the org chart, Users / Profiles /
Permissions, «Jurnal», «Foydalanuvchilar faolligi», digests and reminders);
bot messages to the holding account like a real one's; the real AI reviewer;
Verifix leaves the test plant alone; seeded past days carry no photo bytes.

### How it is kept apart (`app/test_world.py`)

The plant is marked `factories.is_test` (boot step `add_factory_is_test`,
`run`). Everything tied to it — its unit, cells, profiles, their profile keys,
cell codes, names and `TW-…` worker ids — is found once a minute
(`test_world.ids`, read on a connection of its own) and every code path runs in
one of three MODES:

- **`real`** — every real process, every request and job. An ORM
  `do_orm_execute` listener adds to each SELECT / UPDATE / DELETE, and to
  EVERY select nested in it (a `.subquery()`, a `Query.count()` — those are
  compiled with their own options only, so the first build missed them), a
  criterion hiding the rows tied to the test plant. `test_world.links()` says
  which column of which table ties a row: every FK to `managers` / `cells` /
  `role_profiles` / `factories`, the column-name rules (`_BY_NAME`), and a
  short explicit list for name- and code-keyed columns (`_EXPLICIT`).
  `telegram_user_roles` is tied by the unit (leaders and brigadirs) or the
  profile key. **With no test plant `ids()` is empty and nothing is added —
  production read exactly as before until «Yaratish».**
- **`test`** — the test-world process (below): the same listener shows ONLY
  the tied rows of every linked table (a row with no link — settings, access
  roles — is seen as is).
- **`all`** — no criterion: the sign-in paths of a caller who holds a test
  profile, «Test profillar», and the rebuild. Each opts in explicitly
  (`test_world.using`).

Raw SQL is not seen by the listener: a raw reader of a linked table adds
`test_world.sql_hide("<alias>.<col>", "<kind>")` to its WHERE (five did:
concern_workers, kelish's live stamp, closed_day_trace_report, tech_audit's
fines stamp, wc_plan_history_report). **The commit gate
`tests/test_test_world.py` fails** when a FK column is not in `links()`, when a
module's raw SQL names a linked table without `test_world` (or a reasoned
`ALLOWLIST` entry), and its Postgres class checks real / test / all on real
queries — joins, column-only, subqueries, counts.

### The test-world process (`app/test_world_proc.py`)

`TestWorldMiddleware` is the OUTERMOST layer. A request whose bearer token is a
test profile's (role `supervisor` / `leader`, `role_id` = the test unit —
`test_world.is_test_payload`) is forwarded whole over a Unix socket to a child
copy of the app (`SAFIA_TEST_WORLD=1`, default mode `test`), spawned on the
first such request, ended when its parent is gone or after 30 minutes unused,
the first process the kernel kills under memory pressure. **Why a process and
not only the filter**: the real worker holds dozens of in-process caches (cell
links, unit → shift maps, …); one filled by a test-mode request would hand
test-only data to every real request for its lifetime. The child's memory,
caches and threads are its own. It boots nothing (no schema step, one-shot, job
or webhook). Its outbound calls are cut (`install_child`): the AI providers
(`api.anthropic.com`, `generativelanguage.googleapis.com`) pass — the AI review
is real — and Telegram passes only for messages to a chat that holds a test
profile; Verifix, Google, Notion, the audit panel, Tasker, the Hub are refused
with the library's own connection error.

`/api/auth/…` never goes to the child: it runs here in mode `all` when the
caller holds a test profile (its token, its Telegram account `ids().tids`, or
the username of a test login), else `real` — so the guest picker and name
search never see a test profile while a holder's switcher lists it beside their
own profiles. Switching into it mints an ordinary token; its next request is
forwarded.

What a test-mode request may not do to shared state (each closed where it
starts): the kept stores (`kept_store.DbStore` does nothing in test mode —
«Brigadirlar reytingi», «Hisobotlar», Verifix answers keep their real copy),
`kpi_recalc.start` (would refreeze real turnover months off a test-only cell
list), the re-reads of outside sources that replace whole months of shared rows
(`verifix_month_kinds`, `workforce`, `ontime_sync`, `brak_sync`,
`panel_audits`, `tasker_results`), «Jurnal» (`action_log._submit`),
«Foydalanuvchilar faolligi» (`/api/activity/ping`), `capability_uses`, and the
bell / DM of `staff._notify` to anyone but a test profile.

### The test plant and its people (`services/test_world_seed*.py`)

`ensure_core` makes once and then KEEPS (stable ids — accounts and logins are
attached to them): the plant «Bo'ston zavodi» (code `Test`), the unit
(`managers.id` 9,000,001, shift 1, загрузка on), cells `T401`–`T404` (work
centres `AT401`–`AT404`), their leaders, the catalogue, the invented
data-only people and 24 workers `TW-001`…. `reset` deletes every dated row tied
to the test world's OWN ids (table by table, `IN (<ids>)`, never a broad
delete — `tests/test_test_world_seed.py` seeds a real unit beside it and checks
it untouched) and writes the history again: every day from the 1st of last
month to yesterday closed, today open, cut at the build moment. A rebuild runs
as a SUBPROCESS in mode `test` (`python -m app.services.test_world_seed
rebuild`, one at a time), every day at 05:00 Tashkent (job
`test-world-rebuild`) and on «Qayta yaratish»; **it erases whatever was done in
the test profiles since**.

### «Test profillar» `/panel/test-profiles` (`admin.tab.test-profiles`)

`routers/test_profiles.py`, every handler in mode `all`: the plant and its last
build, «Yaratish» / «Qayta yaratish (hozir)», and the two signable profiles —
Test brigadir (the unit) and Test lider (its first leader) — each with its
holders, «Akkauntga biriktirish» (an existing account, searched on the server:
an approved `telegram_user_roles` row like an admin's approval — the profile
appears in that account's ordinary switcher), detach, and «Parol yaratish» (the
standard generated browser password, shown once). To record: attach the profile
to your own account, switch to it, record, switch back.

**Attaching reaches TELEGRAM only** (2026-12-19). A browser or the Android app
holds a profile only by that profile's own login and password (the wallet —
`roles` is empty on a web session, `docs/web-clients.md`), so an account a test
profile is attached to does NOT see it in a browser. Found when Shahzoda
Maxmurova, attached to both test profiles, opened the platform in Chrome and
her switcher listed only her own profile, while the page told her to «attach,
then switch». There: «Parol yaratish», then the profile menu's «Yangi profil
qo'shish» with that login. The page now says both routes (`howTo`,
`attachHint`, `pwNote`), and the empty login reads «Hali yo'q» — the longer
line was cut by its card. Letting a web session switch into a profile attached
to its account was not built: one password would then open another profile,
the operator's call.

### Today's live day, the bot chat and the reminders (2026-12-18, «Cover the missing parts»)

The first build left three gaps; the operator's answer was «Cover the missing
parts», so the test brigadir and leader behave like real ones on camera:

- **Today's live day** (`services/verifix_live.py`). In mode `test` the live
  engine's rows live under their own keys — «test:dir», «test:day:…»
  (`stored_key`, every reader goes through `_row` / `_locked_row`; `day_key_range`
  / `day_of_key` for the readers that scan a range). The seed writes them
  (`test_world_seed_load._store_reads`; the reset deletes only `test:%`). Today's
  row is the WHOLE scripted day, marked `script`, and is cut at the clock on
  every read (`_as_of`) — a row cut at the 05:00 rebuild would show nobody all
  day. The test process never reads Verifix: `_directory` and `day_read` serve
  the stored rows. Its minute pass (`_test_pass`) runs the same notices,
  next-shift reminders and automatic close a real brigadir gets, off those
  rows, and never claims the admins' plant-wide shift summary (a row tied to no
  unit — claiming it would silence the real one).
- **The bot chat** (`app/test_world_bot.py`, `routers/webhook.py`). The real
  process decides per update (`route`, mode `all`, no query for an account
  holding no test profile) and posts a test update whole to the test process
  (`test_world_proc.forward_raw`), which handles it in mode `test`: a button
  that names its record goes to that record's world, a message while a
  checklist capture is open follows the capture, what only the real world has
  stays there (the next two sections), anything else follows the account's
  ACTIVE profile — be switched into the test profile while recording. A
  capture is keyed by account, so a switch of world drops the other world's
  open one (as a fresh /tasks does). A photo proof's relay to the archive
  channel is allowed — that chat, media only.
- **The reminders** (`test_world_proc.JOB_ALLOWLIST`). While a test plant
  exists its process is ALWAYS up — the real worker starts it at boot and
  restarts it within a minute (`start_keeper`) — and runs, in mode `test`, ONLY
  the jobs that remind or brief a leader or brigadir: the per-task close sweep
  (automatic checks, deadlines, the brigadir's digest), «Kutish yechimlari»,
  the container flow, the call forecast, the exam's due-soon and the live
  day's pass. Everything else (syncs, outside reads, purges, AI drains, the
  equipment rounds) is refused by the child scheduler's filter. Its jobs lock is
  its own (`scheduler.TEST_JOBS_LOCK_KEY`), so two processes in a deploy swap
  never both send; a job is skipped while a rebuild holds the build lock. Two
  shared rows got a test twin: AXO's «time to ask» claim
  (`container_flow._ask_last_key`) and the AI drain's lock and heartbeat
  (`leader_ai`, `leader_ai_drain_test`).

**The outbound guard** (`test_world_proc.outbound_refusal`,
`tests/test_test_world_guard.py`) is what keeps every one of these away from
real people: Telegram only to accounts holding a test profile (and the archive
channel for media), the AI providers, nothing else.

### A button goes where its record lives, whichever profile is active (2026-12-22)

Found while fixing the broadcast below, then asked for by the operator («Fix
other bot buttons»). With a test profile left active a tap on any REAL card was
handled in the test process, where the record is hidden: an admin pressing
«Tasdiqlash» read «Bu so'rov allaqachon ko'rib chiqilgan» while the request
stayed pending. `test_world_bot` now places every button:

- **by its record** (`ROWS`, `_row_is_test` — the row is read for the same
  columns that hide it, `test_world.links`): every approval card
  (`ap:<kind>:…`, a registration included), a container request to accept
  (`cac:`), the sign-in questions (`fr:` / `nm:`), the old late-proof /
  objection / forecast cards (`lp:` `ad:` `fa:`). `lt:` carries the leader
  profile, `crv:` and `fc:` the unit;
- **always real** (`REAL_BUTTONS`): the broadcast (`bc:`), the sign-in guard's
  alert (`sg:`), the ops door (`oq:`), claiming an admin profile (`areg:`), the
  sign-up language (`lang:`), three one-off operator cards (`pn:` `acr:` `mrr:`);
- **the admins' commands** (`REAL_COMMANDS`): /pending, /adminreg, /opsdoor,
  /medtest, /buttontest beside /broadcast — /pending answered «no requests
  waiting» while one was;
- **a registration whole**: its form and contact buttons, and a number typed
  while it waits for the contact — a test profile is attached by an admin,
  never registered for;
- **`eq:` by a mark**: a list of machines names no record, so the test process
  adds `:t` to its own buttons (`mark`); one without it is real.

A record that is gone (a won admin claim, a card from before a rebuild) still
follows the active profile: both sides answer «already reviewed». **A button
outside the checklist no longer drops an open capture** — approving a card must
not cost anybody the photos they are sending. **A new button or command must be
placed**: `tests/test_test_world_bot.py` reads every button prefix, command and
approval kind the bot answers and fails on one that is not.

What still follows the active profile, by design: the commands a leader or
brigadir uses (/tasks, /uskunalar, /ojidaniya, /forecast, /start, /register) and
the pages a card's «open» button leads to — switch back to your own profile for
those.

### A broadcast is always the real world's (2026-12-22)

Shahzoda Maxmurova holds «Xabarnoma» on her own profile (a guest's position
grant) and both test profiles. With the test leader left active, her
/broadcast went to the test process, where a real profile's grants are hidden,
and the bot answered «Boshlash uchun /start ni bosing» — read on production
through the report door: the grant was whole, the active profile was the test
leader, and her last broadcast that worked (5 Dec) was older than the test
profiles.

- **The bot's whole /broadcast runs in the real process whichever profile is
  active** (`test_world_bot._only_real`): the command, its `bc:` buttons,
  and a message while a draft is being composed (before an open checklist
  capture, as the bot's own handlers order it; the capture is left standing).
- **So do the picker's two requests** (`test_world_proc._bot_broadcast`):
  `GET /api/broadcast/recipients?bot=1` and `POST /api/broadcast/send-draft` —
  the mini-app signs in as the active profile, so without this the picker
  would answer 403. Who may is still `verify_broadcast_admin`'s answer.
- «Jurnal» names such a send by the ACCOUNT, as a bot tap is named
  (`action_log.act_as_account`), never by the invented test person.
- The «Xabarnoma» ADMIN TAB under a test profile stays the test world's: it
  lists and reaches only the accounts holding a test profile.
- `tests/test_test_world_bot.py` pins it.

### The test leader always has one task to file late (2026-12-23)

The operator: «On test leader make one task's time ran out but leader didn't
submit yet. We need to make a video about late submissions.» The test leader
(team 0) passed everything today, so a «Qayta yaratish» pressed after 08:30
seeded the morning's tasks as submitted and left nothing overdue until 20:00.
Today's story now pins camera task 2 (window 08:00–08:30) as **missed** for
them (`test_world_seed_leaders.TODAY[0]`): from 08:30 to 24:00 (or «Kunni
yopish») it is past its deadline, not done and not late-filed — exactly what
`leader_late_proof.eligible` opens the late door for, both doors (camera and
upload) on offer. A 05:00 build reaches the same state at 08:30 by the clock.
Filing it in a video uses the state up; «Qayta yaratish» gives it back.

### What is still not there

- Task reminders («Eslatish») and concern escalations are presses, not jobs:
  they work as any other press does.
- «Oshxona» reads Verifix's plant-wide report: not a test-unit page.
- An admin holding a test profile sees admin buttons in the test process (the
  `admins` table is shared); a non-admin holder does not.
- The first update after the test process was down waits a few seconds while
  it starts (it is kept up while a test plant exists).
