# Medical checks

## «Tibbiy ko'rik» — when each worker must go for the medical check (2026-12-21)

`/med-check`, page key `med-check`, in the LEADERS app beside «Ish grafigi».
Open by default to top-managers, shift-managers, brigadirs and leaders
(`DEFAULT_PAGE_ACCESS`, both twins); admins always. Built from the operator's
rulings of 2026-12-21, asked one by one over a design canvas
(claude.ai artifact `e1b73c1e-16a2-458a-a697-7d394cba1a51`).

**Telegram notifications were ON HOLD until 2026-12-21** (the operator: «for
now we don't need notifications. I'll tell you after getting a permission from
the top management»). The same day: «Ok now we start building the
notifications» — see «The shift-start notices» at the end of this file. Until
the operator approves the message, only the TEST is sent, to the operator.

### What Verifix gives

`core/employee$list` carries `last_medical_check_date`,
`next_medical_check_date` and `medical_status` (checked on a production sample
through the report door, 2026-12-21). `next` = `last` + six calendar months,
same day of the month. `medical_status` is validity only (F valid, N no date
or past, U rare) — **it is not read**; the state is the platform's own.

The two dates ride on the org read the Verifix sync already keeps
(`verifix_org.read` → `live_verifix_reads` key `org`, re-read every
`ORG_TTL_S` = 10 minutes): a WORKING employee's record gains `med_last` /
`med_next` when Verifix has them, and the read carries `"med": 1`. A stored
read without that marker (the ten minutes after the deploy) makes the page say
«Ko'rik sanalari o'qilmoqda» instead of painting everybody red.

### The rule (`services/med_check.py` is THE definition)

- **`next_medical_check_date` is the FIRST DAY WITHOUT a valid check** — the
  safe reading. «Ko'rik tugaydi» prints `next − 1`.
- **The last day to go = `next − 14`** (`RESULT_DAYS`): the clinic's result
  comes within 14 days, so it is in hand the morning the old check runs out.
  On a Sunday or a public holiday it steps back to the last open day
  (`go_by`). The operator's example: ends 26 Dec, valid needed on the 27th →
  go by the 13th, a Sunday in 2026 → by Saturday 12 Dec.
- **Holidays** (`holidays`): 1 Jan, 8 Mar, 21 Mar, 9 May, 1 Sep, 1 Oct,
  8 Dec, and the first days of both Eids from `kitchen_forecast.calculated`
  (calculated from the moon, as on «Oshxona»). **An extra day off the
  government declares for one year is NOT in it** — the operator confirmed
  this list as right on 2026-12-21.
- **States** (`judge`): `none` (no date — may not work, like expired; listed
  apart since 2026-12-21, see «Sanasi bor · Sanasi yo'q» below) ·
  `expired` (today ≥ `next`) · `late` (the last day to go has passed, the
  check still runs — red) · `soon` (0…`WARN_DAYS` = 5 days left — yellow; the
  operator first said 3, then chose 5) · `ok` · `waiting` / `noresult` (the
  mark below).

### «Klinikaga bordi» — the mark (`med_visits`)

A worker's leader (the cell's «Boshqaruvchi» or «Egasi»), their brigadir and
admins (`page.admin.med-check`, grantable) mark that the worker went to the
clinic, with the visit's date (not in the future, at most 60 days back —
`MARK_BACK_DAYS`). One row per worker, stored with the `next` date Verifix
showed when it was set (`for_next`).

- While it applies the row is grey, «Natija kutilmoqda · 18 dek bordi».
- 14 days after the visit with the same date still in Verifix → red,
  «Natija kelmadi».
- **The mark retires by itself** the moment Verifix shows another `next`
  date (the result came) — `standing_visit`; nobody has to take it off.
- ⋮ → «Belgini olib tashlash» deletes it (asks first). Both actions are in the
  register as `med_check.visit_marked` / `med_check.visit_removed`.

### Who sees whom

**Production workers only (2026-12-21, the operator: «Limit the workers to
only production workers»).** A worker is listed only when their Verifix org
unit's code is a live /cells cell (`tv.unit_code` → `tv.cell_map`; an archived
cell = none) — offices, warehouses and every department standing in no cell
are left out of the board AND refused by the mark and photo doors
(`routers/med_check._listed`, 404). Until then every working person in
Verifix was listed, the ones in no cell under a «Joyi» filter. Reach is
«Xodim kartasi»' (`routers/people._scope`): a cell's workers are seen by its
leader, its brigadir and the managers over it.

### The page (`pages/MedCheck.jsx`, words in `pages/medCheckText.js`)

The go-by day is the page's clock: rows sorted by «Borish muddati» ↑, the
status reads it in days. Three tiles split the rows that need someone and
each FILTERS the table (`KPICard` `selected`): **«Ko'rik muddati o'tgan»** —
every dated row with no valid check today (`!valid`, a marked worker included:
back from the clinic, still may not work; it read «Yaroqli ko'rik yo'q» and
counted the no-date workers too until 2026-12-21) · **«Kechikdi»** — late or no result ·
**«5 kun ichida borishi kerak»**. With all three at zero they give way to one
calm line naming the nearest go-by day. A name search (it also finds a full
name and a cell code); paged at 50. «Qanday hisoblanadi?» holds the rule and
the worked example.

**The app's own filters (2026-12-21).** The scope is the «Liderlar» pages'
org chain, wired like Quality's: plant → shift (`SegmentedToggle fill`) →
brigadir → leader → cell, ONE pick each in `FilterPanel` (group «Kim va
qayerda»), Brigadir and Lider `pinned` on the toolbar. Each level is cut by
the levels above it and says so (`note` ««X» bo'yicha toraytirildi · N»,
`empty` with a button widening to the parent); a pick the narrowed list no
longer offers reads as «all». The picks are remembered per browser
(`usePersistentState` `medCheck.shift` / `.unit` / `.leader` / `.cell`); the
board's `cells` carry `leader_id` for the leader level.

**Names and avatars (2026-12-21, the operator: «shorten the names and show the
avatars per profile as your design showed»).** A row prints surname + first
name (Verifix's ALL-CAPS names title-cased by `nameCase`); the full name is in
the row's `title`, the mark dialog's subtitle and the search, and two rows that
would read alike both print it whole. Each row leads with the worker's
`ProfileAvatar` — 28px on the table, 32px on a phone card — their Verifix face
where the org read holds one (`photo` on the row), initials on the name's hue
otherwise. The face comes through the page's own door
`GET /api/med-check/photo/{employee_id}?size=96` (`require_page("med-check")`,
the worker must be on the viewer's board, then `routers.people.photo_response`),
because a leader holding «Tibbiy ko'rik» need not hold «Xodim kartasi» — the
pattern of `tech_cells.technologist_photo`.

**«Sanasi bor · Sanasi yo'q» — workers with no date stand apart (2026-12-21).**
On production most red rows were workers whose Verifix card carries no
`next_medical_check_date` at all (749 of 3,123 in the admin's reach on the
first day), and with the default sort they filled the top of the list and the
first tile. The operator: «too annoying — put a switch and separate them». So
a `SegmentedToggle` leads the toolbar (only while both kinds exist in reach;
a row's kind is `next` present or not), each option carrying its count under
the filters, and the page opens on **«Sanasi bor»**: tiles, calm line and
table count only dated workers. **«Sanasi yo'q»** is the list alone — no
tiles, no «Borish muddati» / «Ko'rik tugaydi» columns (always «—» there), and
«Holat» shows only the «Klinikaga bordi» mark (a dash for an unmarked row:
the view itself says «no date»); order: «Natija kelmadi», then unmarked, then
«Natija kutilmoqda». A marked no-date worker stays in this view, since the
kind is Verifix's date, not the mark. Nothing in the rule changed: a no-date
worker still may not work, and the «Qanday hisoblanadi?» dialog says so. The
switch takes a row of its own below `sm` (`fill`), so the search keeps its
width; the view is not kept across reloads.

### «Xodimlar» → Excel — and the question it asks (2026-12-21, v4.969.0)

The operator: «Add excel downloading to the lists. While downloading the app
should ask if the filters applied should limit the excel also.» An «Excel»
button sits in the list card's head beside its count — NOT on the toolbar,
where it squeezed the filters' chips off the row (the plant chip was clipped
at 1280 px). When nothing narrows the list it writes the list at once; when
something does — the view (only while both kinds exist), a plant / shift /
brigadir / leader / cell pick (a plant-LOCKED viewer's static plant is not a
pick), a tile, the search — a dialog names each one and asks: **«Filtr
bo'yicha · N»** (primary: the rows on screen, in their on-screen order) or
**«Hammasi · N»** (everyone the viewer reaches — every plant they reach,
both views: dated rows in the current sort, then the no-date rows; the
board is read once more WITHOUT the plant pick to count and order them).

`POST /api/med-check/export.xlsx` `{ids, lang}` writes the ids it is sent,
in that order; the board is read over the viewer's whole reach, so an id
outside it is simply dropped (and a repeat written once). Columns: № ·
Xodim (full name) · Zavod (only when the rows span two plants) · Yacheyka ·
Brigadir · Lider · Smena · Holat (the page's words; the visit day has its
own column, so «Natija kutilmoqda» / «Natija kelmadi» are the short forms;
red / amber ink as on the page) · Borish muddati · Ko'rik tugaydi · Oxirgi
ko'rik · Klinikaga bordi · Verifix ID; dates are date cells, the header
frozen and filterable. A browser downloads `tibbiy-korik-<day>.xlsx`, Telegram
DMs it (`xlsx_delivery`); the action register records it
(`export.med_check`). A failure inside the dialog is written in the dialog,
which stays open.

## «Tibbiy ko'rik» as an app — «Bugun», «Xodimlar», «Tahlil» (2026-12-21)

The operator: «how we can make this a new app and add new features? Use your
full creativity» — then, on the design canvas's four screens, «Build all
four». The page became an app of its own on the launcher, **«Tibbiy ko'rik»**
(nav group `medcheck`), with four screens, all on the one page key `med-check`
(whoever opens the register opens all of them). **Three since the same
afternoon**: «Klinika rejasi» was taken out (below). **A menu tab of the HR app
since 2026-12-22** (the operator: «Move Kitchen and Med check pages to HR app»)
— the three screens, their routes, access and notices unchanged, the tile gone;
a role without the launcher keeps the «Tibbiy ko'rik» group in its sidebar
(`docs/navigation-and-shell.md`).

| Screen | Route | File |
|---|---|---|
| «Bugun» | `/med-check/today` | `pages/medcheck/MedToday.jsx` |
| «Xodimlar» (the register above, unchanged rules) | `/med-check` | `pages/MedCheck.jsx` |
| «Tahlil» | `/med-check/trend` | `pages/medcheck/MedTrend.jsx` |

The screens share ONE scope chain (`pages/medcheck/medShared.jsx` `useMedScope` —
the register's chain moved there, same remembered keys `medCheck.shift|unit|
leader|cell`, so a pick made on one screen holds on the others), the short
names (`useMedNames`) and the avatar (`MedAvatar`). Their words are
`pages/medcheck/medAppText.js` in the four languages. A leader's flat phone
menu names each with the group («Tibbiy ko'rik: bugun» …, `keyFor`).

**Today's clinic trip — `med_plans` (`MedPlan`, `services/med_plan.py`).** One
row per worker: the day they go (`plan_date`), the Verifix `next` it was made
for (`for_next` — a trip RETIRES by itself the moment Verifix shows a new date,
like a «Klinikaga bordi» mark), the cell and plant, `source`, and who set it.
Only `source` «floor» stands (`med_plan.SOURCES`): a worker sent from
«Bugun»'s floor card, for today. Writes are the viewer's who may mark the
worker (`_worker`, the mark rule). The board's rows carry `plan` while it
stands; the register says «bugun klinikaga» beside the last day to go.

**«Klinika rejasi» was taken out (2026-12-21, v4.967.0).** The operator, on
its screen: «This page isn't needed». It was a three-week calendar of clinic
days (`/med-check/plan`, `pages/medcheck/MedPlan.jsx`, built in v4.962.0) —
a queue of workers with no day, a day picked per worker, «Avto reja» (each
worker two open days before their last day to go), and «Klinika ro'yxati»,
the clinic's Excel list — with `GET /plan`, `POST /plan`, `POST /plan/auto`
and `GET /plan.xlsx`. All of it went, with «Bugun»'s «Kelgusi kunlar» (the
next six open days of the plan) and the «with no day yet» wording; the route
now lands on «Bugun». **The plans the calendar saved (`source` «plan») stay in
`med_plans` and nothing reads them** — not «Bugun», not the register, not
/kelish. Kept from it: `POST /send` (the floor's send — no button calls it
since 2026-12-23) and `DELETE /plan/{id}` (taking a worker off today's trip). Before
that, the calendar had a daily limit (12 a day per plant, 2 per cell, the
setting `med_clinic`, `PUT /api/med-check/settings`) until the operator's «No
limitations» took it out in v4.965.0; an `app_settings` row named `med_clinic`
may stand on production — nothing reads it.

**«Bugun»** (`GET /api/med-check/today`, `med_plan.today_view`). Insight: at
08:00 the one problem that cannot wait is a worker at the line without a valid
check. The screen, worst first: **«Ishda, ko'rigi yaroqsiz»** — workers who
came to work today (the live day's stored Verifix reads, `presence` — the same
reads /staff and «Oshxona» use, kept a minute) with no valid check and not on
today's trip, each ONLY STATED — no button (the operator, 2026-12-23: the page
must not say «Liniyadan chiqarib, klinikaga»; asked whether to rename it or
remove it, removed it — so nothing on the page adds a «floor» plan any more,
and «Bugun klinikaga» shows only sends made before; a «floor» entry there
reads «Klinikaga yuborildi»); no-date workers who came are only counted, with a link to the
register's «Sanasi yo'q» view (`/med-check?v=none`); calm (everybody at work
is valid, with today's head count) or unknown (no read yet) otherwise.
**«Bugun klinikaga»** — today's trip, each with **«Bordi»** (the «Klinikaga
bordi» mark for today) and ⋮ «Bugungi ro'yxatdan olib tashlash». Under it one
line: how many must go to the clinic within 14 days (the `due` rows — dated,
not at the clinic, not on today's trip), with «Hamma xodimlar ro'yxati» →
the register.

**«Tahlil»** (`GET /trend`). Insight: a check is valid six months, so whoever
went together expires together — the work comes in waves. Three tiles: valid
share of the dated workers («N dan V»), **«Ko'riksiz ishlangan kunlar»** —
person-days at work without a valid check in the month, read off **`med_days`**
(`MedDay`, one row per cell per day, written every 30 minutes by the job
`med-check-day`; **kept from 2026-12-21 — nothing before that day exists**,
the tile says since when) — and **«Oxirgi kunidan keyin borgan»**: the month's
«Klinikaga bordi» marks whose visit came after the last day to go of the date
they were for (`trend` → per cell `went` / `went_late`, placed by the worker's
cell today), with their share of all marks. **«Kelgusi 26 hafta»**: 26 equal
columns, per week the dated workers whose last day to go falls in it — the
overdue ones (expired, late, not at the clinic) stand in the FIRST week, which
is when they must go — and a dashed line at the average week (named in the
subtitle); the note under it names the busiest week. With no clinic limit
there is no «over capacity»: the yellow weeks and **«To'lqinni tekislash»**
of v4.962.0–v4.964.x (which moved a week's excess over the limit up to eight
weeks earlier) went with the limits. Below, the ranking
one level under the deepest pick — brigadirs, a brigadir's leaders, a leader's
cells — worst valid share first, each with its cells (a cell: its workers) and
its days without a check; a row opens the level below it.

**Drawn as the design canvas (2026-12-21, v4.964.0).** The operator, on the
first build: «I want this actual design you showed me in the platform … use
our data, but I meant the design itself, the template». So the four screens
(three since «Klinika rejasi» went) follow the canvas artifact's composition with the platform's templates and
real data: tiles as `MedTile` (since 2026-12-24 the shared `ui/StatTile.jsx` under its old name; a sentence-case label with a status dot, a
34px figure and its unit, a note; pressable on «Xodimlar», where each filters
the list; on a phone the compact row of three — number over label), cell codes
as chips (`CodeChip`), soft-tinted initials (`MedAvatar`, since 2026-12-24 `ProfileAvatar soft`), card
heads as `SectionHead flush` (no rule under them), the date line with the gold
«Qanday hisoblanadi?» above the register's toolbar, and «Tahlil»'s ranking as
`RankRow` rows with a `note` and a `tail`, headed by `RankHead`. «Bugun» is the
hero card of workers at the line, then today's trip and the line of who is due
soon (on a phone: one column, a full-width action per worker).

**«Ish grafigi» shows the clinic day.** `GET /api/kelish/week` adds a row's
`clinic` days — the days a worker was sent from «Bugun»'s floor (`med_plan.clinic_days`, matched to the list's worker by the
folded name, then surname + first name — `kelish.same_person`), and /kelish
draws a small lime stethoscope in that day's square and «Klinika» in the
worker's week sheet. Nothing about the list's marks changes.

No Telegram notifications came with the app — see «The shift-start notices»
below for the ones being built.

## The shift-start notices (2026-12-21 — the message v4.971.0, the schedule v4.973.0)

The operator's brief, once the hold was lifted: «Everyday, at the start of the
shift each leader gets a list of approaching med check per workers in their
cell. Each brigadir receives a list per their cells summed … The message should
be a rich message». The design was drawn first on the canvas (frames
«Telegram — lider» / «Telegram — brigadir»); asked to check it on a real phone
(«Send me test messages through telegram to check»), the message was built and
sent as a TEST. The operator read it on a phone and said «Looks good build it»;
v4.973.0 sends it at every shift's start (below, «The schedule»).

- **`services/med_notice.py` decides, `services/med_notice_rich.py` draws**
  (pure, the `leader_unit_rich` pattern: an `L` dict in four languages, the
  heading's icon the worst group, a key/value fact table, three columns and
  short names for a phone, a plain-HTML `classic` fallback). The lists are read
  off `med_check.board` over every production cell, so the message and the page
  judge a worker by one rule.
- **The groups — what to do TODAY** (`med_notice.kind`): 🔴 «Ko'rigi
  tugagan, lekin ishda» (the guest's «… lekin hozir ishda») — no valid check;
  the notice only SAYS so, it gives no order to take anyone off the line (the
  operator, 2026-12-23 — it read «Liniyadan chiqarib, klinikaga» before) (a «Klinikaga bordi» worker too, marked
  ⏳: they may not work while the result is on its way), days since it ended;
  🟠 «Muddat o'tdi — bugun borsin» — the last day to go has passed, the check
  still runs (a visit with no result in 14 days joins it), days it has left;
  🟡 «5 kun ichida borsin» — the last day to go and the days to it («bugun» on
  the day). Then two COUNTS, never names: «Natija kutilmoqda» (dated workers
  marked «Klinikaga bordi») and «Verifix'da sanasi yo'q» (no date, marked or not
  — they stand apart as on the page). A group past `CAP` (15) names its first
  15 and says «+ yana N xodim».
- **A leader** gets every worker of the cells they run (`cells.leader_id`,
  «Boshqaruvchi»); a leader of several cells sees each name's cell code. **A
  brigadir** gets a tally per cell («Yacheyka · lider» × 🔴 🟠 🟡, «Jami»),
  then the 🔴 and 🟠 NAMES with their cell, and the 🟡 as one line — the
  leaders hold those names; six cells of them would run to 40 rows. A leader or
  brigadir with nobody due is not in the result (nobody is told «nothing»).
- One button under the message, «Ro'yxatni ochish» → `/med-check/today`
  («Bugun»), a web_app button like the day digest's.
- **The test** (`med_notice.send_test_to`): an intro naming whose lists they
  are, today's richest leader list and brigadir list (every group present
  first, then the most workers), and a line saying whether each went out as a
  rich message or as plain text — `/medtest` in the bot for an admin, any time.
  It also went ONCE to the operator at the deploy of 21 Dec (flag
  `med_notice_test_dm_2026_12_21_v1`); that boot step (`med_notice.send_test`)
  now carries the guest's message instead (below).

### The schedule (v4.973.0)

The defaults stated to the operator with the message and accepted with it:
nothing is sent when nobody is due; each list goes at its OWN shift's start;
each person can switch it off; four languages.

- **When** (`med_notice.sweep`, job `med-check-notice`, every 5 minutes ON THE
  CLOCK — :00, :05 … — so an 08:00 shift hears at 08:00; registered in BOTH
  entrypoints and not in the test world's `JOB_ALLOWLIST`): a leader at the
  EARLIEST start among the live cells they run, a brigadir at the earliest
  among their unit's cells (`med_notice.starts`) — a cell's own «Smena vaqtlari»
  clock, else its brigadir's shift default (`cell_hours.resolve`); a cell with
  neither starts nobody's list. A start is due for `GRACE_MIN` (60) minutes
  after it (`due_day`, across midnight — a 23:30 start read at 00:10 is the day
  it started); a server down for longer sends that shift nothing, because a
  morning list read at noon is noise.
- **Once** (`med_notice_sends`, unique per kind · target · shift day): the row
  is CLAIMED before anything is sent, so two workers or a blue-green twin send
  one notice, and a send that fails is logged and NOT retried. `listed` is the
  number of workers named; a target with nobody due is claimed with 0 and told
  nothing. The board is read only when someone is due and unsent, and while the
  Verifix read it stands on is missing nothing is claimed — the next pass tries.
- **How** (`med_notice.notify` → `staff.notify_profile`): ONE bell row on the
  person's profile (`leader:<role_profiles.id>` / `supervisor:<unit id>`) and
  the rich DM to every holder, each in their own language, `html_fn` = the
  plain `classic` body when rich is refused, the same «Ro'yxatni ochish»
  button. Keys `med_check_leader` / `med_check_unit`, ONE bell template for both
  (`staff._MED_CHECK_STRINGS`): the counts per group and the cells, never the
  names — a bell read days later must not pass for today's list; an empty group
  is None and its row drops. Type `warning` when anyone is 🔴, else `info`.
- **The switch**: a notification category of its own, «Tibbiy ko'rik»
  (`medical`, prefix `med_check_` in `notification_center`, icon Stethoscope in
  `notifMeta.js`, `notif.cat.medical`), so «Sozlamalar» → «Telegram xabarlari»
  silences the DM and the bell page filters it; the bell row opens «Bugun»
  (`link_for("med_check", "today")`). Ghost mode sends nothing (the claim stays).
- Tests: `tests/test_med_notice.py` — the due rule, the bell's rows, and
  (Postgres) the ledger: each target once at its own start, a missing Verifix
  read waiting for the next pass, a failed send not retried.

### The guest's daily message (2026-12-22; sent from 23 December)

The operator: «we've given access to one guest profile for medical check pages …
we need to design a daily notifications for him (Everyday at 9:00AM UTC+5)».
Drawn first on the canvas (frames «Telegram — mehmon, oddiy kun» / «xavfsiz
kun»), then «Build and test on me». A guest runs no cells and has no shift, so
`sweep` never reached them.

**It is ON from 23 December 2026, 09:00** (`med_notice.GUEST_FROM`): the operator
got the test on a phone on the 22nd and answered «Start tomorrow 09:00». That one
constant is the switch — None turns it off.

- **Who** (`med_notice.guests`): every standing guest profile that holds
  `page.view.med-check` at «all» — read live at 09:00, so taking the page away
  stops the message with it; one with «own» sight, a denied page or an
  `ended_on` gets none. On production that is the one profile
  `startup.guest_med_check_by_phone` made (`docs/data-fixes.md`); a second guest
  given the page for the whole plant would hear too.
- **What** (`guest_payload` → `med_notice_rich.guest_body`, over every
  production cell): the heading says how many are AT WORK NOW without a valid
  check; the facts — expired in all beside yesterday's figure, how many worked
  yesterday without a check (the second shift is not in yet at 09:00, so it is
  read there), how many went to the clinic yesterday (`MedVisit.visit_date`);
  the workers inside now by name, longest expired first; the tally per brigadir
  (🔴 🟠 🟡, the 8 worst named and the rest folded into one row with their sums —
  `UNITS_CAP`; one brigadir on both shifts carries the shift; a cell with no
  brigadir is a row of its own); then the counts awaiting a result and with no
  date in Verifix, with how many of those are at work.
- **«At work now»** is `med_plan.on_floor` (the rule «Bugun»'s floor card reads)
  narrowed to people INSIDE at that minute: «Bugun» keeps on its card somebody
  who came today and has left, so it can show one more.
- **It is sent every day**, Sundays and calm days too — a daily message that
  stops arriving reads as a fault. On a calm day the heading is green, «ko'rigi
  tugagan xodim ishda yo'q» (the canvas said «ishdagilarning ko'rigi joyida»,
  which is not known for the workers with no date).
- **An unread morning is never called calm** (`_live_known`): with no read of
  TODAY's attendance in the last 60 minutes the message waits 30 minutes for
  one, then goes out saying who is at work is not known.
- **When and once** (`guest_sweep`, the same 5-minute job): from 09:00 Tashkent
  within `GRACE_MIN`, claimed in `med_notice_sends` as kind «guest».
- **The bell** is `med_check_guest`, category «Tibbiy ko'rik»: the counts only,
  worded «ertalab» since it is read later in the day.
- **The test** (`send_guest_test_to`): the message on today's data to ONE
  account, then a line saying how it went out, who it would go to and whether
  their Telegram is linked — with none linked the message only shows in the
  app's bell. ONCE to the operator at deploy (`send_test`, flag
  `med_notice_guest_test_dm_2026_12_22_v1`, production only — ⚠ TEMPORARY,
  delete it and its call in BOTH entrypoints once the message is running), and
  after the two lists on `/medtest`.
- Tests: `tests/test_med_notice.py` — the four languages, the heading, the
  folded table adding up, the unread morning, who hears, and the once-a-day
  ledger (Postgres).

## Blocking marks in Verifix — the one test (2026-12-23)

The operator wants a button that blocks the marks of workers whose check has
expired (design on the canvas, boards «Bloklash», not yet approved). Verifix's
public API has no «Блокировать отметки»; the operator ruled that the employee
`state` — A «Активный» / P «Пассивный» — is the block, and attached «Сотрудник →
Изменить» to the API role. `startup.vfx_block_test_burkhon` tries it ONCE on the
operator's own Verifix record: `core/employee$update` clears every field it is
not sent, so the eight clearable fields (`first_name`, `last_name`,
`middle_name`, `phone_number`, `email`, `birthday`, `gender`, `address`) are
read raw and sent back with `state: "P"`; passport, ПИНФЛ, ИНН and the rest are
kept by Verifix when omitted and are never sent. The flag is claimed before the
write and never retried; the before-values are kept in
`oneshot:vfx_state_p_test_burkhon_dec23:before`; the result is DM'd to the
operator alone. Whether P stops a terminal mark is his clock-in to tell.
`state` is not `status` — the sync (`verifix_sync`) keys on W/D/U and ends no
one for P.

**What it showed, and the second test (same day).** `state: P` is «Исключен из
статистики» (excluded from statistics), NOT a block — the card's «…» still
offered «Блокировать отметки»; no other field moved (the record's history shows
only its creation). `employee$update` answers 200 with an EMPTY body, which
`verifix.call` raises as `bad_json` — a write must accept it (`startup._vfx_write`).
The operator then named «Закрыть доступ к системе» as the block:
`startup.vfx_access_test_burkhon` (replacing the first one-shot) puts his state
back to A and sends `core/user$edit` `{employee_id: 50958, active: "N"}` — never
the login or a password — once, claimed before the writes.

**The second test was refused, the third (same day).** `core/user$edit` answered
«Нет прав на действие «Изменить»»: the API role had only the SCREEN form
«Пользователи», and the role's whole catalogue (the operator's export, 374
rows) has no API form for users. The «Сотрудники» screen form
(`/vhr/href/employee/employee_list`) carries the action itself —
«Открыть / закрыть доступ к системе» = `change_user_activation`; the operator
attached that form with that one action ticked. Its address is the screen's
own: `POST /b/vhr/href/employee/employee_list$change_user_activation`
(biruni posts a form's action to `path + "$" + key`; `:` is for its queries),
body `{employee_id: [ids], state: "P"}` to close, `"A"` to open — a LIST, so
the modal's whole selection is one call. Beside it on the same form:
`block_employee_tracking` `{employee_id: [ids], begin_date, end_date, note}` =
«Блокировать возможность отметки» and `unblock_employee_tracking`; the list's
rows carry `is_tracking_blocked` Y/N. These are undocumented addresses.
`startup.vfx_access_test_burkhon` now sends the close ONCE on employee 50958
(flag `oneshot:vfx_close_access_screen_burkhon_dec23`) with the API login's
Basic header and leaves access closed for his terminal mark.
