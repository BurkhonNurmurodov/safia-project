# Defects — «Nuqsonlar»

## «Nuqsonlar» `/defects` — a cell's brak per SKU per day (2026-11-30)

The floor's paper «Контрольный лист» (defects × days, «брак» and «план» under
them) and its «Парето» and «DPU Smena uchun» sheets, on the platform. Page key
`defects` (ru «Браки», en «Defects»), in the «Sifat» launcher app, **open from
day one** to leader, supervisor, shift-manager and top-manager
(`permissions.DEFAULT_PAGE_ACCESS`). Code: `services/defects.py` (arithmetic,
storage), `routers/defects.py` (reach), `pages/Defects.jsx` +
`pages/defectsText.js` (the page and its words), `tests/test_defects.py`.

The operator's rulings, asked one by one on 2026-11-30:

- **The page needs ONE cell and ONE SKU** — two pinned `FilterPanel` sections;
  a viewer with one cell (or a cell with one SKU) has it picked for them.
- **An SKU is a catalog LINE of the cell** — the line's quantity identity
  (`daily_key`, its work centre, `line_keys`, three columns on every row), so
  one SKU on two lines of a cell (two operations) is TWO entries, named «SKU ·
  operation» («Faza»), else «SKU · Трудоемкость». The lines standing in a cell
  on a day: the unit it stood in (`cell_links`), its work centre
  (`cells.sap_code`), and its letter — a lettered cell takes its letter's lines
  and the unlettered ones. A cell with no work centre is not listed.
- **Listed for a week, typeable on a day, where the line has a ПЛАН OR a ФАКТ**
  — read by the загрузка's own loop (`pp_calc.line_facts` over
  `zagruzka_source._labor_inputs`), so the numbers are «Zagruzka fayli»'s.
- **The week is Monday → Sunday**, the current one by default (`DayStepper
  week`, never past the cell's today).
- **Rows (defects) belong to the cell + SKU** and come from ONE SHARED LIST
  (`defect_names`): pick a name or type a new one, which joins the list with the
  next code — **D01, D02, … given automatically, never changed**. One defect
  per spelling: «Катта размер» and «katta razmer» are the same
  (`defects.name_key`, the Latin form folded).
- **A row stands from the cell's today on** (`defect_rows`, `from_date` …
  `to_date` exclusive) — adding never touches a past day, and removing ends the
  row before today. **Removal is refused while today holds a number** (clear it
  first). A removed defect added back is the SAME defect (a second run): one
  series in the charts, a gap where it was off. Days a row did not stand are
  hatched, not typeable; a past week shows the rows that stood in it.
- **Only admins correct a name** (`page.admin.defects`), and the correction
  reads everywhere, past days included — the same defect, better spelled. The
  row order is DRAGGED (leader, brigadir, admin — the «Tartib» dialog,
  `SortableList`) and applies to every week.
- **Who fills** — numbers AND rows: the cell's leader, the unit's brigadir, an
  admin. Shift managers read their units, top managers everything (their plant
  when pinned to one). The reach is «Kelish»'s (`routers/kelish.py`).
- **Which day may be typed**: not in the future, not closed by the unit's day
  close (`idle_lock` — the close that shuts «Zagruzka fayli»; so yesterday stays
  open until next morning's close), the line had a plan or a fact, the defect
  stood. Closed is closed for admins too; reopening on /staff reopens it here.
- **Counts are in the line's own unit** («O'lchov birligi») — kg and litr take
  one decimal, dona, qozon and an unstated unit whole numbers (refused
  otherwise). **An empty cell and a typed 0 are two things since 2026-12-22**
  (before it «empty always meant 0»): a typed 0 is STORED — «looked, none» —
  and a cleared value is a deleted `defect_counts` row, i.e. not answered. The
  brak figures add up the same either way. Typed like «Zagruzka fayli» (`components/ui/QtyCell.jsx`,
  moved out of `Production.jsx` unchanged).
- **The three bottom rows**: «Brak» (the day's sum), «Ishlab chiqarildi» (the
  line's **ФАКТ** — the operator's answer, against the paper's «план» row) and
  «Brak %» = brak × 100 ÷ ФАКТ, **two decimals**, «—» until the ФАКТ is typed.
  No target, no colour verdict. A day no defect stood reads «—», never 0%.
- **«Hafta» / «Oy» totals**: brak = Σ over the days a defect stood; produced
  and brak % over those of them with a typed ФАКТ — today's brak, typed before
  its ФАКТ, never lifts the week's or the month's %.
- **Pareto** (the week, the same SKU): one bar per defect with brak that week,
  biggest first, each in its code's hue (the same hue as its row's code chip);
  a «Soni / %» toggle — % is each defect's SHARE of the week's brak (adds up to
  100). Upright as on the paper while the names fit, lying down on a narrow card.
- **The month** (its own ‹ month › stepper, the current month first): a table
  of the days — Brak, Ishlab chiqarildi, Brak % — with an «Oy» column, and the
  daily brak % as a line (a day without a ФАКТ is a gap) with the month's own %
  dashed across it.
- **A catalog edit carries the defects with the line**:
  `production._carry_manual_quantities` calls `defects.carry(db, unit, …)` with
  the same old → new identities it moves the typed ПЛАН/ФАКТ by, from the
  edit's day on (a run standing across it is split there). Only THAT unit's
  cells move (another unit may carry the same identity), inside a savepoint: a
  clash stays where it was and never fails the catalog edit. An IMPORT carries
  nothing, as for quantities. Consequence: the week of an edit lists the SKU
  twice (the old identity before the day, the new one from it), and the new
  one's month starts on the edit day.
- **A line with no Трудоемкость is still an SKU** — a plan is a plan (the
  загрузка drops such lines because they have no minutes; this page does not).
- **On a phone (below md) the scope is NOT the FilterPanel** (the operator,
  2026-11-30, as a mobile user: the folded «Filtrlar» button and its chips are
  «really uncomfortable and difficult to use on mobile»): under the week stepper
  sit labelled, finger-sized `StyledSelect`s — «Zavod» (only for a viewer who
  may switch plants), then «Yacheyka» and «SKU» side by side — each drawn only
  when it offers more than one answer (`PhonePickers` in `pages/Defects.jsx`).
  The sheet's head then names neither again («Nazorat varaqasi · O'lchov: …»).
  md and up keep the pinned FilterPanel sections.
- **On a phone (below md)** the sheet is one day at a time: a day toggle (the
  week's days up to today, today first picked), one 44px field per defect
  (`QtyField` — its `label` is now optional), and the day's and the week's
  three figures. The leader's phone menu lists the page among the quiet rows
  after the five job entries (`leaderPhoneMenu`), not as a job of its own.
- Writes are in the «Jurnal» (`defects.count_set`, `row_added`, `row_removed`,
  `rows_ordered`, `name_edited`).

## The leaders' checklist task №14 «Nuqsonlarni kiritish» — Uchtepa (from 2026-12-23)

Filling this page is the Uchtepa leaders' 14th checklist task, 5 points, taken
out of «SOP standarti» (10 → 5). The operator, 2026-12-22: «if we don't make it
mandatory they might just ignore and never fill them» — and there are days with
no defects at all, so a zero has to be SAID. Their rulings:

- **They type the zeros; nothing is prefilled** (a «no defects today» button was
  offered and refused). **Every SKU wants at least one defect line with a typed
  number** — 0 counts, an empty line does not, and a line merely added does not.
- **Every cell that worked**: all the leader's cells, each SKU with a ПЛАН or a
  ФАКТ that day. A cell that did not work owes nothing; a leader none of whose
  cells worked is passed.
- **Checked at the shift's end like «Obxod tsexa»** (task 4): each brigade's own
  closing hour, a night never past 08:00, a leader's earlier hour honoured.
  Both shifts from the checklist day 23 December.

How it is built:

- `defects.progress(db, cells, day)` is the ONE reading of «answered»: the check
  (`leader_auto` `defects`, code `defects_empty`), the ✓ marks in the SKU and
  cell pickers (`/skus` `filled`, `/cells` `left`) and the strip over the sheet
  («Bugun raqam yozilgan SKUlar: 1 / 4», «Keyingi SKU») all use it.
- **A typed 0 is an answer, not a defect**: `overview` leaves it out of the
  register and the counts.
- **The points move by DATE** — `leader_rule_eras.date_weight` / `weight_on`
  (`docs/checklist.md`, «A change of a task's hours counts FROM A DAY»): a day
  before 23 December keeps «SOP standarti» at 10.
- **Its database id is 17, its number is 14** — Almaty's own tasks hold 14–16.
  `leader_tasks.TASK_NO` and `frontend/src/utils/taskNo.js` are the two halves
  of the one map; every screen and message prints a number through `task_no` /
  `taskNo`, never the id.
- The rollout is `services/leader_auto_defects.py`, run once by
  `startup.register_leader_auto_defects` (flag `leader_auto_defects_2026_12_23_v1`)
  with a DM of what it set. Almaty and Keles are untouched; **an Uchtepa unit
  added later starts with the task off** — switch it on at `/panel/ltasks` and
  take the 5 points from «SOP standarti» there too.
- Two known limits: a leader can type 0 where there was brak (the check knows
  only that a number was typed), and a brigadir who closes the day before the
  shift's end locks the page for its leaders.

## «Kiritish» · «Ro'yxat» · «Tahlil» — the page in three tabs (2026-12-02)

The operator: the page was «so specific» — the only way to see a defect was to
pick ONE cell and ONE SKU, so nobody could tell which cells and which SKUs had
brak without opening every pair. The page is now three view tabs
(`SegmentedToggle asTabs`, `?tab=input|register|analytics`, the last one used
remembered per viewer as `defects.tab`):

- **«Kiritish»** (ru «Ввод», en «Input») — the control sheet, Pareto and month
  EXACTLY as before (the operator: «keep the 1st tab as it was»); only the tab
  bar sits in front of its week stepper.
- **«Ro'yxat»** (ru «Реестр», en «Register») — every stored count of the period
  across every cell the viewer may read, ONE row each: date · cell (code ·
  leader, `CellLink`) · brigadir · SKU · defect (its code chip) · brak in the
  line's own unit · the line's ФАКТ that day · brak % of it · who typed it
  (the time on hover). Newest first, sortable, searchable, 50 a page; below
  md each row is a card. **A row opens its control sheet** on «Kiritish» — the
  cell and SKU picked, the week and month of the row's day (a jump into the
  cell's own current week is normalised to «this week», so rows can still be
  added there).
- **«Tahlil»** (ru «Аналитика», en «Analytics») — tiles: brak % of the period,
  cells with brak «of N tracked», SKUs with brak «of N tracked»; then WHERE:
  cells and SKUs ranked by brak % (`RankRow`, eight shown, «Hammasi · N» in the
  card head); WHAT: the defects by HOW OFTEN they were written down («in N
  cells»), each in its code's hue; WHEN: brak % per day (per week past 92
  days, per month past two years) with the period's own % dashed across it.
  A cell or a defect bar narrows «Ro'yxat» to it (on top of the picks already
  made); an SKU bar opens its sheet on the week of its last brak.
- **Units are never added together.** Counts are in each line's own unit (dona,
  kg, litr, qozon), so a cross-cell «total brak» would add kilos to pieces:
  places are compared by brak % and defects by how often. A group's brak %
  POOLS its lines — Σ brak ÷ Σ ФАКТ over the line-days with a typed ФАКТ, the
  sheet's own «Hafta»/«Oy» rule — so a single line's % on «Tahlil» is its % on
  the sheet for the same days. A line or cell with brak but no ФАКТ ranks last,
  its % «—».
- **«Tracked»** = a defect stood on the line on some day of the period (it had
  a control sheet); a cell or SKU «with brak» has at least one count.
- **Period and filters** (shared by the two tabs): `DateRangePicker`, default
  the LAST 30 DAYS (a month-to-date default opened on a day or two of data at
  every month's start), and one `FilterPanel` — plant (viewers who may switch),
  shift → brigadir → cell (each narrowing the next), defect. The lists are what
  the period holds in the viewer's reach before these picks (`facets`).
- **One answer**: `GET /api/defects/overview?date_from&date_to&factory&shift&unit&cell&defect`
  (`routers/defects.py`) — the reach is the page's own (leader: their cells,
  brigadir: their unit, managers: theirs, top-manager/admin: all, a pinned
  plant respected); the arithmetic is `defects.overview`, which reads every
  cell's lines at once through `defects.cells_lines` (one `_labor_inputs` over
  the union of the units; `cell_lines` is now that for one cell). The read
  starts at the period's first defect row, so «Barcha vaqt» costs no more than
  the days defects exist. A count on «Kiritish» refreshes it.
- Code: `components/defects/DefectsRegister.jsx`, `DefectsAnalysis.jsx`,
  `defectsUtil.jsx` (the code hue, the code chip — the sheet uses the same
  `hueOf`); `RankRow` moved from «Auditlar» into `components/ui/Meter.jsx`, so
  both pages rank with one row. Test: `test_the_register_and_the_analysis`.
- **«Hisobotlar» prints this page's brak % in Key figures** (2026-12-03,
  `defects.overview`'s `total.pct` per month — docs/reports-and-ontime.md
  «Brak % and «Lider hisobotlari»»), and its row opens «Tahlil» through a link
  this page reads once: `?tab=analytics&from&to&shift&brig` sets the period and
  the shift / brigadir filters, then the four are dropped from the address bar.
