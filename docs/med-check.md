# Medical checks

## «Tibbiy ko'rik» — when each worker must go for the medical check (2026-12-21)

`/med-check`, page key `med-check`, in the LEADERS app beside «Ish grafigi».
Open by default to top-managers, shift-managers, brigadirs and leaders
(`DEFAULT_PAGE_ACCESS`, both twins); admins always. Built from the operator's
rulings of 2026-12-21, asked one by one over a design canvas
(claude.ai artifact `e1b73c1e-16a2-458a-a697-7d394cba1a51`).

**Telegram notifications are ON HOLD.** Nothing is sent to anybody until the
operator brings top management's permission (the operator: «for now we don't
need notifications. I'll tell you after getting a permission from the top
management»). The page is the whole feature until then.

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

## «Tibbiy ko'rik» as an app — «Bugun», «Klinika rejasi», «Xodimlar», «Tahlil» (2026-12-21)

The operator: «how we can make this a new app and add new features? Use your
full creativity» — then, on the design canvas's four screens, «Build all
four». The page became an app of its own on the launcher, **«Tibbiy ko'rik»**
(`APPS` id `medcheck`, hue lime, nav group `medcheck`), with four screens, all
on the one page key `med-check` (whoever opens the register opens all four):

| Screen | Route | File |
|---|---|---|
| «Bugun» | `/med-check/today` | `pages/medcheck/MedToday.jsx` |
| «Klinika rejasi» | `/med-check/plan` | `pages/medcheck/MedPlan.jsx` |
| «Xodimlar» (the register above, unchanged rules) | `/med-check` | `pages/MedCheck.jsx` |
| «Tahlil» | `/med-check/trend` | `pages/medcheck/MedTrend.jsx` |

The four share ONE scope chain (`pages/medcheck/medShared.jsx` `useMedScope` —
the register's chain moved there, same remembered keys `medCheck.shift|unit|
leader|cell`, so a pick made on one screen holds on the others), the short
names (`useMedNames`) and the avatar (`MedAvatar`). Their words are
`pages/medcheck/medAppText.js` in the four languages. A leader's flat phone
menu names each with the app («Tibbiy ko'rik: bugun» …, `keyFor`). **A stored
launcher layout wins over the code**: where the operator has saved one on the
org chart, the three new screens appear where the code puts them and «Xodimlar»
stays where the layout had «Tibbiy ko'rik» — move them on «Ilovalar».

**The clinic plan — `med_plans` (`MedPlan`, `services/med_plan.py`).** One row
per worker: the day they go (`plan_date`), the Verifix `next` it was made for
(`for_next` — a plan RETIRES by itself the moment Verifix shows a new date,
like a «Klinikaga bordi» mark), the cell and plant, `source` «plan» (set on
the calendar) or «floor» (sent from «Bugun»), and who set it. Writes are the
viewer's who may mark the worker (`_worker`, the mark rule). The board's rows
carry `plan` while it stands; the register shows it beside the last day to go
(«23 dek rejada»).

**The clinic's limits — placeholders until the operator names the real
ones.** The clinic takes **12 people a day per plant** and a cell may send
**2 a day** (`DEFAULT_PER_DAY`, `DEFAULT_PER_CELL`): numbers chosen by the
build, not given. They are stored as the app setting `med_clinic` and edited
on «Klinika rejasi»'s capacity chip by the page's admins
(`PUT /api/med-check/settings`, `page.admin.med-check`, each 1…500). Every
calendar save is checked against both under an advisory lock, all or nothing
— a full day refuses the whole save (409 `full`, naming the day and which
limit). Sending from the floor is never refused: that worker may not work.

**«Bugun»** (`GET /api/med-check/today`, `med_plan.today_view`). Insight: at
08:00 the one problem that cannot wait is a worker at the line without a valid
check. The screen, worst first: **«Ishda, ko'rigi yaroqsiz»** — workers who
came to work today (the live day's stored Verifix reads, `presence` — the same
reads /staff and «Oshxona» use, kept a minute) with no valid check and not on
today's trip, each with **«Liniyadan chiqarib, klinikaga»** (`POST /send`: a
«floor» plan for today; the design canvas's own wording, taken with the design
on 2026-12-21 — it was «Klinikaga yuborish» in v4.962.0); no-date workers who came are only counted, with a link to the
register's «Sanasi yo'q» view (`/med-check?v=none`); calm (everybody at work
is valid, with today's head count) or unknown (no read yet) otherwise.
**«Bugun klinikaga»** — today's trip, each with **«Bordi»** (the «Klinikaga
bordi» mark for today) and ⋮ «Rejadan olib tashlash». **«Kelgusi kunlar»** —
the next six open days as faces, opening the plan; under them how many are due
within 14 days with no day yet.

**«Klinika rejasi»** (`GET /plan`, `POST /plan`, `DELETE /plan/{id}`,
`POST /plan/auto`, `GET /plan.xlsx`). Three working weeks from this Monday
(Monday → Saturday; Sundays never, holidays hatched). Left, **«Rejada yo'q»**:
the workers this viewer may plan, dated, not at the clinic, with no day from
today on, whose last day to go falls inside the window or has passed — a
missed plan says so. Pick one and the days that still have room light up
(green; amber «muddatdan keyin» past their last day); tap a day to place them.
A face on a day picks that worker to move or remove. **«Avto reja»** proposes a
day for every one of them at once: two open days before each last day,
searching earlier and then later, never past either limit, never on today; a
late worker gets the first day with room within 14 days (`place_all`) —
nothing stored, the proposal joins the draft. The draft is the bar under the
calendar («N ta o'zgarish saqlanmagan» · «Bekor qilish» / «Saqlash»). Each day
shows «klinika used/cap» for the plants in scope — everybody's, the clinic
being one. **«Klinika ro'yxati»** is the Excel list for the clinic: date,
worker, cell, brigadir, leader, check ends, who planned (≤ 92 days, the reader's
language, DMed in Telegram, downloaded on the web).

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
subtitle). A week above the capacity the picks can use (the plants' daily
limit, never more than the cells' own limit allows, × the week's open days)
is yellow; the capacity is in each column's tooltip. **«To'lqinni tekislash»** shows, without
storing anything, what sending each over-capacity week's excess up to eight
weeks earlier would do (gold) and what still would not fit. Below, the ranking
one level under the deepest pick — brigadirs, a brigadir's leaders, a leader's
cells — worst valid share first, each with its cells (a cell: its workers) and
its days without a check; a row opens the level below it.

**Drawn as the design canvas (2026-12-21, v4.964.0).** The operator, on the
first build: «I want this actual design you showed me in the platform … use
our data, but I meant the design itself, the template». So the four screens
follow the canvas artifact's composition with the platform's templates and
real data: tiles as `MedTile` (a sentence-case label with a status dot, a
34px figure and its unit, a note; pressable on «Xodimlar», where each filters
the list; on a phone the compact row of three — number over label), cell codes
as chips (`CodeChip`), soft-tinted initials (`MedAvatar`'s `fallback`), card
heads as `SectionHead flush` (no rule under them), the date line with the gold
«Qanday hisoblanadi?» above the register's toolbar, and «Tahlil»'s ranking as
`RankRow` rows with a `note` and a `tail`, headed by `RankHead`. «Bugun» is the
hero card of workers at the line, then the trip and the next days side by side
(on a phone: one column, a full-width action per worker); «Klinika rejasi» the
queue beside day tiles (holidays striped, a day with room lit gold).

**«Ish grafigi» shows the clinic day.** `GET /api/kelish/week` adds a row's
`clinic` days (`med_plan.clinic_days`, matched to the list's worker by the
folded name, then surname + first name — `kelish.same_person`), and /kelish
draws a small lime stethoscope in that day's square and «Klinika» in the
worker's week sheet. Nothing about the list's marks changes.

**Still no Telegram notifications** — the operator's standing word; nothing in
the app sends one.
