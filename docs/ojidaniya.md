# Ojidaniya (waiting time)

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## Which ojidaniya categories the загрузка counts

`sheets_reader.OJIDANIYA_ONLY_CATS` is **THE list** of categories that show on
the Ojidaniya page and nowhere else. Every KPI door reads that one set —
`build_metrics_list`, `/api/downtime`'s `kpi_only`, `idle_source`'s pre-union
drop, `/zagruzka-cell` — so a category enters or leaves the загрузка on every
surface at once. Never re-spell the rule at a call site: two lists is how the
fleet page and the Daily donut start disagreeing about the same minutes.

- **From 2026-10-16 the set is EMPTY** — Cat H («Тозалаш», cleaning) joined the
  загрузка by the operator's directive («count idle time Category H on workload
  also»), so every category counts. The set and every door reading it STAY: a
  category is taken back out with one line in `sheets_reader.py` and nowhere
  else, and `kpi_only` stays on every endpoint (a no-op while the set is
  empty) so the Daily donut, the deck's `DECK_KPI_ONLY` and an older tab keep
  working. A Tozalash minute enters the way every other figure already counts
  it (see «Tozalash counts its CLEANERS»): at its crew where the entry carries
  «Tozalovchilar» — `people_pieces` inside the fleet mean, which `unit_downtime`
  already applied to the KPI `total` — and at the whole cell where it carries
  none (every entry filed before 2026-09-29). **`/zagruzka-cell` counts it the
  same way**: its per-cell figure is `cell_share_minutes` of the same
  person-minutes, by the N its roll-up multiplies back (the typed O. SONI from
  the floor, the counted attendance before it — `idle_source.rows_headcount`,
  the twin of `compute_metrics`' `verifix_hc`), so the reconciliation twin
  stays the fleet's; a day with no count reads the union it always read. The
  «Cat H: N daq hisobga olinmadi» note never prints now; «Tozalovchilar: −N
  daq» (`crew_min` / `diagnostics.ojidaniya_crew_min`) names what a crew count
  took off the whole-cell union instead, the gap against /idle-cell's
  «To'xtaganda» total. **The Ojidaniya page's «Barchasi / Zagruzkada
  hisoblanadi» toggle is NOT drawn while the set is empty** —
  `OJIDANIYA_ONLY_CATS` in `components/idle/categories.js` is the client twin
  (the `cleaners`
  flag's precedent; flag a category `notInLoad` there the day the backend's set
  gains one): the two views would be one view, and a control that reports a
  change and changes nothing is worse than an absent one. The export then names
  its scope «Barchasi»; the deck's confirm still names the загрузка scope,
  which is what the deck reads. **Consequence to know: past загрузка figures
  change** — on every stored day that carried Tozalash minutes, back to the
  sheet era, because nothing is stored (the Cat I precedent): idle UP, net
  utilisation DOWN, the 50-min flag may newly fire, and days before the count
  existed are billed at the whole cell. The deck carries Tozalash from the next
  Wednesday's press.
- (Until 2026-10-16.) From **2026-08-22** the set was **`{"Cat H"}`**. Cat I
  («Олдинги смена иши тугашини кутиш» — waiting for the previous shift to
  finish) COUNTS in the загрузка from that day by user directive: that wait is
  time the shift stood still, so it belongs there like any other stoppage.
- (Until 2026-10-16.) Cat H («Тозалаш» — cleaning) was what remained: planned
  work the shift does, not a stoppage it suffered.
- **Nothing is stored, so nothing needs a re-sync.** `equip_downtime` and the
  category breakdowns are derived per request from `DowntimeData` /
  `cell_ojidaniya_intervals`, so every historical day re-reads under the new
  rule the moment the backend restarts — the fleet heatmap, the comparison, the
  brigadir profile, the Daily donut, `/summary`, the bot `/ojidaniya` card and
  the weekly svodka all move together. **Consequence to know: past загрузка
  figures change.** Idle goes UP and net utilisation DOWN on every day that
  carried Cat I minutes, and the 50-min idle flag may newly fire on them.
- (SUPERSEDED 2026-10-16 — the toggle is not drawn while the set is empty, see
  the first bullet.) The Ojidaniya page's «Barchasi / Zagruzkada hisoblanadi»
  toggle was unchanged by the Cat I move and still said which scope was on
  screen; Cat H was then the only thing that separated the two views.
  `/zagruzka-cell`'s «Cat H: N daq hisobga olinmadi» note named the remaining
  category, and its reconciliation delta shrank accordingly.

## Tozalash counts its CLEANERS («Tozalovchilar»)

From **2026-09-29** (the operator's rulings, asked one by one) a Tozalash (Cat H)
ojidaniya must say HOW MANY PEOPLE cleaned, and every figure counts those people
— not the whole cell — for the minutes cleaning alone covered. Not everybody in a
cell cleans: 2 of 10 cleaning for 20 minutes is 40 person-minutes, and the
whole-cell reading billed 200. Leaders were already typing the count into the
reason by hand (65 of 96 Tozalash entries on the 11 Sep copy: «2 ta odam
tozaladi»), and the old shift sheet asked it beside Cat H («Нечта одам
тозалади?») and never read it.

- **`sheets_reader.CLEANERS_CATS` is THE list** of categories that carry a count
  (today `{"Cat H"}`), beside `OJIDANIYA_ONLY_CATS`; the client twin is the
  `cleaners` flag in `components/idle/categories.js`. Tozalash stayed OUT of the
  загрузка until 2026-10-16 — this changed who a cleaning minute is counted
  for, not whether it counted there; since that day it counts there too, at the
  same crew (see «Which ojidaniya categories the загрузка counts»).
- **The count is `cell_ojidaniya_intervals.cleaners`** (nullable int,
  `startup.add_idle_interval_cleaners`, both entrypoints). **NULL is the whole
  cell** — every other cause, and every Tozalash filed before the count existed
  (the operator's call: old entries stay whole cell, so no history moved).
- **`idle_intervals.people_pieces` is THE arithmetic** — the union split by how
  many people stood in each minute. A minute any whole-cell row covers counts the
  whole cell ONCE (a cleaning inside another cause's stop adds nothing); a minute
  only Tozalash rows cover counts the Σ of their counts (two groups cleaning at
  once), never above the cell's people — which is also what a count left above
  a number the brigadir LOWERED later is read as. With no count on a day it is
  exactly N × the union, the figure every reader had before. `person_minutes` and
  `cell_share_minutes` fold it; never re-spell the per-minute rule.
- **Where it moves a number**: `idle_source.unit_downtime` (the weighted mean —
  «Barchasi» on /downtime, its bar modal, the Ojidaniya workbook, /live's
  waiting, and the weekly svodka — every all-categories view; a `kpi_only`
  reader such as the Daily donut had no Cat H in it until 2026-10-16);
  «Toifalar bo'yicha» (a Tozalash minute is its SHARE of the cell's people — 20
  minutes by 2 of 10 read 4, so the row stays comparable with causes that stop
  everybody); «Xarajat» (priced at the crew — and priced even where the cell's
  own number was never typed, because the crew is on the entry; a row folding
  whole-cell and crew minutes prints their minute-weighted `hc` with `*`).
  Unchanged THEN: the загрузка and everything on it, the weekly deck (no Cat H),
  /zagruzka-cell — all three count Tozalash since 2026-10-16, at the crew, the
  per-cell page through `cell_share_minutes` by its roll-up's own N.
- **The entry rule is `routers/idle_cell._cleaners_for`**: required on every
  Tozalash save (create AND edit — an old entry is asked for its count the first
  time somebody edits it), a whole number from 1 to the cell's people that day
  (`idle_source.cell_headcount` over EVERY cell of the unit, rounded UP so an
  even work-centre share never blocks a whole person), and up to 200 (a typo
  guard) while the brigadir has not typed that number. Refusals are structured
  (`cleaners_required` / `cleaners_above_people` + `max` / `cleaners_invalid`)
  and `utils/idleErrors.errText` words them. **A body with NO `cleaners` key is a
  tab from before the count existed** and is never refused over it (the
  `wc_group` precedent): a new entry is read as the whole cell, an edit keeps the
  row's count. The current bundle always sends the key. On create the rule runs
  AFTER the live recorder's replay answer, never before — a record already
  stored is not refused because the cell's people changed since.
- **Both doors ask it with ONE control** — `ui/CountStepper.jsx`: the form, right
  under the category, with the cell's people and the cap as its hint
  (`cells[].people` / `cleaners_max` on `GET /api/idle-cell/cells`); «Jonli» at ▶
  with the category (the operator's call), correctable at ■. A record started
  before the count existed carries no key and is sent without one; **a record the
  server refuses now opens for correction** («Tuzatish» on the failed row → the
  finish sheet, showing the refusal) instead of offering only a blind retry or a
  delete that loses the stop.
- **It is shown wherever an entry is listed**: the /idle-cell register (a chip;
  AMBER with the reason on hover when the count now stands above the cell's
  people — `over_people`, the server's answer — because the figures then count
  the cell's people), the bar modal, the «Xarajat» entries (its `hc`), both
  workbooks' event sheets («Tozalovchilar» column), and the brigadir's
  new-entry DM card + bell text (a line `_render_body` drops when blank).
- **/live: a running Tozalash is NOT a stopped cell** — `cleaning_now` with the
  crew («tozalanmoqda · 2 kishi»), no pulse, no red alarm; `stopped_now` and its
  alerts are the other causes only.

## Ojidaniya comes from the CELLS (`idle_source`)

From **2026-08-27** — `idle_source.CELLS_FROM`, the user's directive — **every**
supervisor's ojidaniya minutes come from the per-cell interval model
(`cell_ojidaniya_intervals`, what the leaders file on `/idle-cell`). The
«Смена отчёт» sheet row (`DowntimeData`) is **not read for any unit on any day
from that date on**, and nothing turns it back on. **The sheet itself is
disconnected since 2026-11-17** (docs/zagruzka.md «The загрузка's Google Sheets
are DISCONNECTED»): `downtime_data` is frozen at the last Refresh (2 Oct 2026,
25 Mar → 1 Oct) and is the only answer for the days before the floor.

- **The floor is a CONSTANT with no override**, the shape the AI review floor
  and the client-compat floor already use: a rule a per-unit toggle can quietly
  undo is a rule nobody can read off the platform. Moving it is a one-line
  edit; it must never be moved LATER, which would hand days back to the sheet
  that have already been read off the cells.
- **Days BEFORE the floor are untouched, and they are all the per-supervisor
  register still governs.** `IdleSourceSetting` (the «Kutish manbasi» tab) can
  start a unit EARLIER — that is where the pilot, **Suvonov Elshod OF (manager
  5) from 2026-08-21**, still lives, seeded by `startup.seed_idle_source_pilot`
  (insert-only, flag-guarded) — and a `sheet` row keeps that unit's earlier
  days on the sheet. Neither can reach a day the floor covers. History is never
  rewritten and one day is never answered by two sources.
- **The «Kutish manbasi» admin page is RETIRED (2026-11-16)** — its address
  lands on «Kutish mas'ullari» (`RETIRED_ADMIN`). The register and its rows
  stay and are still read for the days before the floor; nothing edits them
  now (the endpoint below stays for a tab left open). Changing a unit's
  pre-floor source means rewriting brigadir KPIs from August, which is a
  ruling, not a setting. `CAP_IDLE_SOURCE_MANAGE` still exists as a grant and
  opens no page.
- **The tab did not present a setting the platform stopped honouring**, so
  `GET /api/admin/idle-source` carries `cells_from` (the floor) and each row's
  `effective_from` — `idle_source.start_day`, the ONE definition of "which day
  does this unit actually start reading its cells", never re-derived on the
  client.
- **Consequence to know: the sheet number is gone from 27 Aug for everyone.**
  A unit whose leaders file nothing on `/idle-cell`, whose cells carry no
  counted attendance (`ΣN == 0`), or that owns no cells at all now reads **0
  minutes** — idle DOWN and net utilisation UP on exactly those units. That is
  the directive, not a bug; the fix for a unit reading 0 is its leaders filing
  intervals, not a fallback.
- **`services/idle_source.py` is THE definition** — `CELLS_FROM`, `cell_units`,
  `start_day`, `uses_cells`, `unit_downtime`. `cell_units` returns EVERY unit
  (at the floor, or earlier where the register moved it), so a consumer that
  asks "is this unit switched" gets one answer and the floor cannot be missed.
  The unit figure is the **headcount-weighted mean of its cells**: `Σ(Nᵢ·Tᵢ) ÷ ΣNᵢ`, N = the people who ACTUALLY worked cell i that
  day (direct-role attendance matched by `verifix_code`, the `verifix_hc`
  rule), T = that cell's UNION of stopped ranges. **All** the unit's cells
  count (`in_load` ignored, as on `/zagruzka-cell`); a cell with N = 0 is on
  neither side; ΣN = 0 ⇒ no key ⇒ consumers read 0. The Ojidaniya-only
  categories are dropped BEFORE the union for the KPI `total`; `total_all`
  keeps them for the Ojidaniya page without `kpi_only`. Per-category minutes use the same weighted
  rule per category (they may sum to more than the total when causes overlap);
  the «To'xtamaganda» half is the weighted plain sum per category. Legacy
  minutes-only rows are never read. All merging stays in `idle_intervals`.
- **A day with no interval on any cell is 0 minutes** — no marker, no sheet
  fallback. The override in `build_metrics_list` and `get_downtime` writes the
  derived value EVEN WHEN it is absent, or the sheet row leaks back.
- **Everywhere switches through the two doors**: `build_metrics_list`
  (Overview, Zagruzka heatmap/comparison, brigadir profile, Daily performance
  block, `/summary`) and `get_downtime` (+ seasonality) — which is what the
  Daily donut, the bot `/ojidaniya` card and the weekly svodka read. Any new
  consumer of ojidaniya minutes must go through one of them, never
  `DowntimeData` directly. No source label on payloads (the user's call); the
  50-min flag and the flat 480 base are unchanged; `/zagruzka-cell` is the test
  twin (its reconciliation delta should read ~0 from the floor on, for every
  unit — and it now serves every unit, not one). The sheet keeps IMPORTING for everybody — it feeds
  nothing here any more, and it is what makes the two answers comparable.
- **The approval step on `/idle-cell` is GONE (same day).** A leader's entry
  counts the moment it is saved (status written `approved`); leaders cannot
  edit or delete their own rows — only the unit's brigadir, an admin or a
  `CAP_IDLE_APPROVE` grantee (now a delegated editor, same reach as before).
  The brigadir is told per entry (`idle_request_new` → «Yangi kutish
  kiritildi») and the close-day `ConfirmDialog` on Daily and Staff prints
  «Bugun liderlar N ta kutish kiritdi — ko'rib chiqdingizmi?» from
  `GET /api/idle-cell/day-summary`; closing the day IS the review, and it
  still proceeds. Pending rows were auto-approved once
  (`startup.approve_pending_idle_requests`); rejected rows stay rejected and
  visible. `decide` / `decide-all` / `pending-count` and the sidebar badge no
  longer exist, and `close_day` no longer gates on them.

Related memory: `idle-source-switch`.

## What a supervisor's ojidaniya bar is MADE OF (the detail modal)

From **2026-08-30** pressing a supervisor's bar on `/downtime` opens
`components/idle/UnitOjidaniyaModal.jsx` — the unit's waiting date by date, and
inside a date cell by cell, the table of that cell's own events. The bar was a
number with no way in — 464 minutes over a fortnight and nothing about which
cell stopped, when or why.

- **It serves the EVENTS; it never computes a second "how much".**
  `GET /api/downtime/cell-detail` answers only "what did the cells file". The
  figure the CHART counted for a date stays the page's own `/api/downtime` row —
  which is where the headcount-weighted unit mean and the sheet row both come
  from — so the modal can never state a total the bar it was opened out of
  disagrees with. `/api/downtime`'s `rows` and `summary` gained `manager_id` for
  exactly this: the sheet spells brigadirs in two alphabets, so a name is not an
  address.
- **Two totals per date, both named** (the user's call). The unit's day is the
  headcount-weighted MEAN of its cells (`Σ(N·T)÷ΣN`), so the cells listed under
  it add up to something else — usually much more. Printing one of them either
  contradicts the bar or leaves an unexplained gap on screen, so «Diagrammada»
  and «Yacheykalar» sit side by side and each says what it is.
- **A day the unit does not read from its cells says so.** Before
  `idle_source.CELLS_FROM` (earlier where the register moved a unit) the number
  came from the «Смена отчёт» row, which carries category minutes and no
  endpoints. `cells_days` on the payload is what tells a sheet day from a cells
  day nobody filed anything on — the two are indistinguishable from emptiness
  alone, and reading one as the other makes a reported day look silent. A sheet
  date shows its category table plus a notice, never an empty cell list.
- **It MIRRORS the page** — the To'xtaganda/To'xtamaganda half, the
  «загрузкада / hammasi» scope and the doughnut's category picks all narrow it,
  **server-side**. This is a zoom-in on one bar, not a second view of the
  register: an event the bar did not count has no business being totalled
  underneath it. Pressing a category SEGMENT carries that category in as well
  (only when the segment has minutes — in the Total view every category series
  is a row of zeros).
- **The `/idle-cell` TIMELINE is gone from it** (the operator's call,
  2026-09-08). It drew each cell's events to scale across the cell's whole day,
  so the stops this register exists to show — a few tens of minutes — were
  slivers, and every cell block on every date paid a fixed strip of height for
  them. The clock is already on every row in figures, twice. `DayTimeline` is
  untouched and still THE timeline on `/idle-cell`; only this caller stopped
  drawing one, and `summary` stays on the payload because a bundle still open
  on 4.65.0 renders it. `idle_intervals.merged_spans` is unchanged and still
  the one definition of the union — the header total on a cell is that union,
  and `stopped_only=False` is still what the To'xtamaganda half needs, where
  the recorded fact IS the subject.
- **Minutes are WHOLE here** (same call). The page's own `fmt` carries one
  decimal, which is right on a KPI card averaging a fortnight and wrong in this
  register: a filed event is picked to the minute and the unit figure beside it
  is a weighted mean, so «27.4» claims a precision neither number has. The
  modal passes `fmt(v, 0)`; in «hrs» the page's formatter ignores the argument,
  so that half is untouched, and the page itself keeps its decimal.
- Only cells that have waiting appear; dates are newest-first, collapsible, the
  newest open. A cell's header total is the UNION of the rows shown, with the
  plain sum in its tooltip where an overlap makes the two differ.
- **A cell's header names how many PEOPLE stood in it** (2026-09-08) —
  `idle_source.cell_headcount`, THE weight the unit's mean divides by and not a
  second count, beside the total. «—» and never 0 where there is no answer: a
  cell whose work centre nobody typed enters neither side of that mean. The
  leader's name beside the code is shortened by `utils/personName.shortPerson`,
  the platform's one rule, with the full spelling on hover. Both facts are on
  the «Yacheykalar» sheet of the page's own workbook too.
- **The modal carries NO export** (the operator's call, 2026-09-03): its footer
  is the close button alone. The page's own «Excel» button one level up is the
  export for this register, and it already carries these events on its
  «Yacheykalar» sheet — a second file offering one bar's slice of the same rows
  is a second answer to «what did the cells file». `POST
  /api/downtime/cell-detail/export.xlsx` still exists and still works (one row
  per EVENT on a cells day, one row per CATEGORY on a sheet day, marked as such,
  delivered by `app/xlsx_delivery.py`), but nothing in the UI calls it — putting
  the button back is one `Button` in the footer, deleting the endpoint is a
  separate decision.
- Scoped exactly as the page is: `manager_id` is a query parameter, so
  `scoped_manager_ids` re-decides it server-side — a viewer who cannot see the
  unit on the chart cannot read its cells here either.

## The weekly deck (`/downtime` → «Haftalik hisobot»)

From **2026-09-03** the toolbar of `/downtime` carries a second export beside
«Excel»: a fourteen-slide PowerPoint report of the week — `POST
/api/downtime/export.pptx` → `services/ojidaniya_deck.py`, with the prose
written in `services/deck_narrative.py` by the AI the «AI kalitlari» tab gives
feature `deck_ojidaniya` (Gemini, or Claude, from 2026-10-19 — Gemini alone
before; «Gemini» below means that model). It replaces a deck somebody
was building by hand every week (read every leader's entry, total the minutes
per category and per brigadir, find the three that matter, write the root
causes, lay out the slides).

- **It is a FIXED report, not a view of the page.** One plant, both shifts,
  every supervisor, the stopped half as the headline with the not-stopped half
  named beside it. The toolbar's filters change nothing — which is exactly why
  the button never fires without its `ConfirmDialog`, which writes the whole
  scope out.
- **Its categories are the ЗАГРУЗКА's, not the page's «Barchasi»** (the
  operator's ruling, 2026-09-04). Whatever `sheets_reader.OJIDANIYA_ONLY_CATS`
  holds is out of the deck entirely: no total, no ranking, no chart, no
  glossary row — «Cat H», Тозалаш, until 2026-10-16; since then the set is
  EMPTY and Tozalash is in the deck like every other cause (the set is now
  imported by `ojidaniya_deck`, never restated). It is expressed as
  **`DECK_KPI_ONLY` in `routers/downtime.py`**,
  i.e. the platform's own `kpi_only` flag on the two readers the deck already
  goes through, and applied BEFORE the per-cell union so a dropped category
  cannot survive inside a merged span. `ojidaniya_deck` filters nothing itself
  and must not start — that flag IS the one door for «which categories the
  загрузка counts», and a second spelling is how the file and the page start
  disagreeing about one week. The confirm dialog names this scope
  (`downtime.scopeZagruzka`), because a confirm that exists to write the scope
  out must not write it out wrongly. **Consequence to know:** the deck's totals
  no longer match `/downtime` with «Barchasi» selected — they match
  «Zagruzkada hisoblanadi», which is what the page opens on.
- **No text on a slide can land on other text, and that is structural.**
  Everything is absolutely positioned and a PowerPoint text box does not clip,
  so a string longer than its box is drawn straight over what sits underneath.
  On 2026-09-04 that reached the operator: an event note capped at 96
  CHARACTERS took two lines in a box built for one, and its second line landed
  on the «61 min · 8811 · 30-avgust» meta line nailed 0.21" below it. A
  character cap cannot express «one line» — the card is a third of the page on
  one slide and a quarter of it on another — and there were forty such guesses.
  The rule now lives in two places, neither of which is a call site:
  - **`services/deck_text.py` measures**, and `_text` is where it bites: it
    works out from the BOX how many lines fit, wraps to the box's own width and
    trims the rest with an ellipsis at a word boundary. A caller cannot opt out
    and does not have to remember to. Widths are Calibri's own advance table
    (with Cyrillic — the register spells brigadirs in two alphabets) biased
    WIDE by `SAFETY`: over-estimating breaks a line one word early, which
    nobody notices; under-estimating puts text back on top of text. **Never
    tune those numbers to make something fit — widen the box.** Lines are
    broken here and drawn as explicit `<a:br/>` breaks (each stamped with the
    run's own size, or the theme's 18pt default makes the block taller than was
    measured), so the lines measured are the lines drawn.
  - **`deck_text.check_layout` verifies the other half on the finished file** —
    no text box off the page, no two text boxes intersecting. Trimming alone
    only promises a string stays inside its own rectangle; if two rectangles
    overlap, two well-behaved strings still collide. It runs inside `build()`
    on the real week and LOGS its findings rather than raising: an operator
    waiting on Wednesday's report is not served by being handed nothing.
  - **A stack of variable-height items is drawn against a BUDGET, never a
    constant step.** `_events` measures each note (up to `EV_NOTE_LINES`),
    places the meta line at whatever height that note actually took, and stops
    when the next event would cross the `bottom` it was given. The old constant
    0.5" step was only correct while every note happened to be one line.
  - A person's name shortens rather than truncates (`short_name`): the full
    name where it fits, then trailing parts to initials one at a time.
    «Абдурахмонова Г. Ш.» says who this is; «Абдурахмонова Гулнора Шухрат…»
    says the platform ran out of room. `GET /api/downtime/deck-window` serves the
  period to that dialog rather than the browser computing it: the window is a
  RULE, and a JavaScript copy of it would drift until the confirm named one
  week and the file carried another.
- **`services/report_week.py` is THE window** — last Wednesday back to the
  Wednesday before it, **both included**, so eight calendar days and two
  consecutive reports SHARE their boundary day (the operator's call, mirroring
  the hand-made deck it replaces). `last_wednesday` is strictly before today,
  so a Wednesday press is about the week that just closed. The comparison
  window is the eight days ending where this one begins — same length, so the
  percentage means something.
- **Every figure comes from the page's own computation.** `_downtime()` and
  `_cell_detail()` are what `/downtime` itself reads; the deck module is HANDED
  their output and never queries. The router does the fetching, so nothing in
  `services/` imports a router.
- **Two totals, and both are named.** A unit's day is the headcount-weighted
  mean of its cells, so the events listed under a brigadir add up to something
  else — usually much more. The KPI slides carry the weighted figure the page
  charts; the per-cell and per-event slides carry the cells' own sums and SAY
  so. Same rule `UnitOjidaniyaModal` already follows.
- **The deck says NOTHING about where a figure came from, and that is a
  ruling — do not "fix" it.** No slide names the «Смена отчёт» row or the
  cells, none carries a comparability caveat, and `_RULES` rule 5 forbids the
  model raising it either. The operator decided this on 2026-09-03, having
  been shown the consequence in full.
  **The consequence, stated plainly so nobody rediscovers it as a bug:** across
  `idle_source.CELLS_FROM` the week-over-week percentage sets two DIFFERENT
  measurements against each other. On the first real run the comparison week
  was **100%** sheet-based, the delta read −64.5%, and the deck reports that as
  a 65% improvement — on the cover, on the KPI card, under a «Yaxshilandi»
  heading, and in Gemini's own prose. Nobody caused it, and the following week
  it climbs back. A guard for this was built (`comparable`, a red caveat, a
  prompt instruction) and then removed at the operator's direction; re-adding
  any of it needs a new decision, not a bug fix.
- **Gemini writes the commentary AROUND the notes; it never rewrites one.**
  A leader's note is the recorded evidence of a shift, so it is quoted verbatim
  — transliterated to Latin where it was typed in Cyrillic (about a third of
  them are, in the same column), and otherwise reproduced with its typos. The
  model is given the already-computed figures and told to reuse them as given;
  it is asked for synthesis only. `_VOCAB` hands it the plant's own words
  (yacheyka, sklad, bozorlik, zayavka, smena topshiruvi) because a general
  model reaches for dictionary synonyms and a report that renames the shopfloor
  reads as though written by somebody who has never been on it, and `_STYLE`
  demands Uzbek that sounds native rather than translated.
- **A Gemini failure must not cost the operator the deck.** `write()` returns
  None on anything — the feature switched off, quota, malformed answer — and each prose slot
  falls back to a plain statement of its own numbers. `narrative: false` on the
  body skips the call outright.
- **`cat_key()` normalises whatever spelling the model returns** («Cat D3» /
  «D3» / «D3 — Otdellararo mahsulot»), because it answers differently in
  different fields of the SAME response, and a strict lookup silently dropped
  the root-cause line off a slide.
- **Always Uzbek Latin**, whoever presses it, so the words live in the module
  rather than travelling from the client as they do for the workbook. The
  category labels are a copy of the `downtime.cat.*` uz bundle and the colours
  mirror `catColor()` — keep them in step.
- **Admin only**, checked in the endpoint and not merely by hiding the button:
  the deck covers the whole plant — every unit's minutes, cells and note text —
  which `/downtime` deliberately withholds from a supervisor, and the endpoint
  is reachable without the UI.
- **The plant is resolved by NAME, never by id** (`DECK_FACTORY = "Uchtepa"`,
  matched against `code` and all four name columns). An unresolved name is a
  hard 500 naming the factories that DO exist — a silent fallback to «all
  factories» would produce a file that looks right and carries another plant's
  units. Ids differ between a checkout and production; `startup.MANAGERS`
  already records that lesson.
- Deliberately NOT built: a scheduled weekly send (the operator chose the
  button), a PDF (`soffice` is the route if it is ever wanted), and slide 12 of
  the original deck — it scored whether each problem was FIXED, off a «yechim
  sanasi» column in the old Google-Sheets journals that
  `cell_ojidaniya_intervals` has no equivalent of. Adding one is a schema and
  form change, not a deck change.
- Logged as `export.ojidaniya_deck`; delivered by `xlsx_delivery.deliver_file`
  (browser downloads, Telegram DMs), which is the old `deliver_xlsx`
  generalised over the MIME type — the WHERE decision stays in one place.

## The Ojidaniya page as a workbook (`/downtime` → «Excel»)

From **2026-09-03** the toolbar of `/downtime` carries an «Excel» button at its
right edge (icon-only on a phone) — `POST /api/downtime/export.xlsx` →
`services/ojidaniya_export.py`. It does, once, what a person otherwise does by
hand before a raw dump is fit to forward — freeze the header, widen the
columns, format the numbers, sort by the biggest, add totals, zebra the rows,
add filters, turn codes into words, pull out the per-person and per-category
summaries, colour what is over the threshold, add the chart, name the sheets,
and put a title with the period and the filters on top — so the file opens
ready to read and ready to print.

- **Every number comes from the page's own code.** `routers/downtime.py`
  `_downtime()` IS the page's computation, refactored out of `GET /api/downtime`
  so the endpoint and the export read ONE function; the events come from
  `_cell_detail`, the bar modal's own reader. The client sends the SCOPE (its
  filter state) and the WORDS (supervisor names in the viewer's alphabet via
  `tl`, the labels, each category's label/note/colour off `catColor`) — never
  a figure. The formatter is pure and imports its primitives from
  `quality_export.py` (the house report style: gold banner, scope strip, KPI
  cards, sections, zebra, data bars, native charts, no gridlines, print setup).
- **Five tabs in the page's reading order**: Umumiy (banner · scope strip ·
  six KPI cards · per-brigadir table with data bars + a bar chart coloured
  red/indigo by the 50-min flag · category share with a doughnut in the
  category colours) · Kunlik (brigadir × date matrix under a colour scale,
  >50 in red, a fleet-total row, and the trend as a table + line chart with the
  50-min dashed line) · Reyestr (one row per brigadir-day, a column per
  category, autofilter, frozen header) · Yacheykalar (one row per EVENT the
  cells filed — cell, leader, clock, note; a day still read off the shift
  report is one row per category marked «Smena hisoboti», so the file is never
  shorter than the screen) · Toifalar izohi (what each category means and
  whether the загрузка counts it).
- **The doughnut's category picks narrow the totals exactly as the chart does**
  (a bar = the sum of the picked categories); the 50-min flag stays a fact about
  the unit's WHOLE day, as on the page. `stopped` / `kpi_only` ride in like
  every other narrowing.
- `rows[].source` («cells» | «sheet») was added to `/api/downtime` for the
  export — additive. The period is capped at 400 days. Logged as
  `export.ojidaniya`; delivered by `xlsx_delivery` (browser downloads,
  Telegram DMs).

## The «Toifalar bo'yicha» matrix (`/downtime`, page view tab 2)

From **2026-09-04** `/downtime` is TWO views over one register, switched by a
`SegmentedToggle asTabs` that is the page's FIRST row — above the filters,
because every filter, and both the To'xtaganda/To'xtamaganda and
Zagruzkada/Barchasi toggles, narrow BOTH views. «Tahlil» is the page as it was.
«Toifalar bo'yicha» is a matrix: categories down (expandable to their
brigadirs), the days of a MONTH across.

- **Its figure is NOT the one the rest of the platform reads, and that is the
  operator's ruling, not an oversight.** A leaf cell is a brigadir's minutes in
  one category on one day **divided by the cells that had people standing in
  them that day** — an UNWEIGHTED mean over a cell count. Every other ojidaniya
  number here is the headcount-weighted mean `Σ(Nᵢ·Tᵢ) ÷ ΣN` (`idle_source`),
  where a 20-person cell outweighs a 2-person one. **Consequence to know: this
  tab's totals do not match the Analysis tab's**, and the card says so in its
  own words before anybody reads a cell.
- **So the tab carries NO KPI cards and no charts.** «Jami ojidaniya» on those
  cards is the day's UNION; this table's total is the sum of the category rows,
  and per-category minutes overlap (one cell stopped for two causes is counted
  under both). Two totals of two different kinds, one above the other, read as
  a bug — which is exactly why `UnitOjidaniyaModal` names both of its own.
- **`idle_source.cell_counts` is THE divisor**, for a cells day and a «Смена
  отчёт» day alike — one function, so the two sources can never be divided by
  two different things. It is deliberately not `unit_downtime`'s own
  `cells_with_att` (a sheet day never reaches that function at all), but shares
  its cell→unit map, its `_counted_hc` predicate and its weight test, so for a
  cells day the two answers are identical by construction. **A (unit, day) with
  no counted attendance is ABSENT from it** — that day has no average, and the
  matrix prints «·», never 0.
- **`unit_downtime` gained `by_category_sum` / `by_category_ns_sum`** — the same
  per-category minutes UNWEIGHTED, i.e. the numerator. The weighted pair beside
  them is what every KPI reads; mixing the two up is the one mistake this
  feature can make silently.
- **`_downtime(with_avg=True)`** attaches `by_category_avg`,
  `by_category_ns_avg` and the divisor `cells_att` to every row. Off by default
  (`?avg=1`), because the Analysis tab asks for up to 400 days and has no use
  for it, so every existing caller's payload is byte-identical.
- **`services/ojidaniya_matrix.build()` owns every roll-up** and is handed
  `_downtime`'s output — it never queries, exactly as `ojidaniya_deck` is
  handed the page's own numbers. A category row is the **sum of the brigadir
  averages** under it (so it scales with how many brigadirs are in scope and is
  not itself an average); the last row is the **sum of the category rows**, i.e.
  the whole column. Categories sort by month total, brigadirs by theirs.
- **EVERY brigadir in scope is listed under EVERY category** (the operator's
  call, 2026-09-05) — the ones who waited nothing in it, and the ones who filed
  nothing all month (a row of «·»). The group used to end with «yana N
  brigadirda bu toifada kutish yo'q» and fold them away, on the reading that
  fifteen all-zero rows bury the two that carry the category; the row set then
  changed from category to category, so two groups could not be read against
  each other and a brigadir could not be followed down the sheet. The fold's
  argument is answered by the ORDER instead — carriers sort to the top of each
  group, so a long group is read from the top exactly as the short one was.
  `_downtime` attaches `managers` (the scope's own unit list) for this, under
  the same `with_avg` flag as the averages, so every other caller's payload is
  byte-identical; with no such key the matrix falls back to the units its rows
  name. `hidden` is gone from the payload, both renderers and all four locales.
- **A Tozalash minute enters as its SHARE of the cell's people** (from
  2026-09-29): 20 minutes cleaned by 2 of 10 read 4 — `idle_source`'s
  `by_category_sum` is `idle_intervals.cell_share_minutes`. See «Tozalash counts
  its CLEANERS».
- **Blank means ZERO, «·» means NO DIVISOR, and a HATCHED column is a day that
  has not happened yet.** Keeping the zeros blank is what lets the non-zero
  values read across 31 columns; all three are named in the legend under the
  table and in the workbook's own footnote, because none of them is guessable.
- **The ramp is GOLD and carries no threshold.** The 50-daq flag is defined over
  a unit's whole-day UNION, so it says nothing about a per-category average — a
  red cell here would be a number pretending to be a verdict. `--brand-rgb` was
  added to both themes for it (`rgba(var(--brand-rgb), a)`); `_MX_BANDS`
  (green→red) must NOT be reused for this table. Category rows and brigadir
  rows get their own ramp DOMAIN: a category row is the sum of the rows under
  it and always larger, so one shared scale washes every brigadir row out.
- **Minutes only, one decimal.** The page's min/hrs switch is deliberately not
  applied — «1 soat 35 daq» cannot be read in a 46px column.
- **The period is a MONTH**, via `DateRangePicker`'s new `month` mode (a year
  stepper + a 12-month grid) — the same template with a prop, never a second
  control; the day-calendar path is untouched by it. The tab keeps its OWN
  month key, so switching views never rewrites the period the other one was
  read at.
- **A month still running keeps ALL of its columns** (the operator's call,
  2026-09-04): on the 4th of September the table and the workbook both carry
  thirty. The period used to be clamped to today, on the reading that an empty
  future column would be taken for «nothing waited» — but the fix for that is to
  SAY which columns are days that have not happened, not to hide the shape of
  the month, and a reader comparing two exports could not tell a short month
  from a truncated one. **`ojidaniya_matrix` decides it and nothing else does**:
  `future`, one flag per date against the plant's own wall clock (`today_local`,
  Tashkent — the box's zone is not contracted anywhere), rides beside `dates` to
  the tab and, through the export endpoint, into the workbook. Deriving it a
  second time from the browser's clock is how the file and the screen would
  disagree about one month. **TODAY is never future** — it is a day in progress
  and its figures are real as far as they go — and a date that will not parse is
  an ordinary column, never a silently blanked month. Such a column carries **no
  value at all**: on screen a faint diagonal hatch (one slate at low alpha, so
  it reads in both themes) under a dimmed date, in the file an empty cell on a
  slate ground under a greyed header. Neither existing glyph could say it —
  blank would read as «cells ran and nothing waited», «·» as «no cell had
  anybody in it». The DateRangePicker's `max` still stands, so a month entirely
  in the future is not selectable.
- **Its own Excel button**, `POST /api/downtime/matrix.xlsx` →
  `ojidaniya_export.build_matrix_workbook` — the same table, with the brigadirs
  as a collapsible Excel outline under each category, **opening COLLAPSED** as
  the tab's own categories do (2026-09-05): the sheet lists every brigadir in
  scope under every category, so an expanded file would bury the summary the
  reader came for under a few hundred rows. Excel reads a closed group as a
  PAIR — `hidden` + `outlineLevel` on the detail rows and `collapsed` on the
  summary row, which is the one ABOVE them because `summaryBelow` is False —
  and either half alone leaves the gutter and the rows disagreeing about the
  state. A SEPARATE file from the
  five-tab report beside it, because it carries a different measure; two
  measures in one workbook is how a reader compares two columns that cannot be
  compared. Logged as `export.ojidaniya_matrix`.
- **The file reads A-Z, the tab biggest-first** (the operator, 2026-11-06):
  categories by their printed label, and the brigadirs under each by their
  printed name, both A-Z — sorted in `export_downtime_matrix`, so the tab
  keeps `ojidaniya_matrix.build`'s carriers-first order.
- Visible to everyone who can open `/downtime` and scoped exactly as the page is
  (`_downtime` calls `scoped_manager_ids`), so a supervisor sees their own row
  under each category. The period is capped at `_MATRIX_MAX_DAYS` (62).

## «Kutish xaritasi» — people × minutes (`/downtime` → «Tahlil», 2026-10-23)

The operator's request, with Our World in Data's «GDP 1950 vs 2016» scatter
and NPR's GDP bubbles as the picture: a bubble chart of the ojidaniya — x =
how many people waited, y = how long, size = the two multiplied (person-hours),
colour = the category (`catColor`). A full-width card under the bar chart and
the doughnut. `services/ojidaniya_bubbles.py` computes, `GET
/api/downtime/bubbles` scopes (plant / shift / brigadir through
`scoped_manager_ids`, the category lock through `idle_scope`, the half and the
doughnut's picks mirrored), `components/idle/IdleBubbleChart.jsx` draws (plain
SVG).

- **Nothing new is measured.** Minutes are the union per (cell, day, category)
  (`idle_intervals`), summed over days; people are `idle_source.cell_headcount`
  with a Tozalash minute at its «Tozalovchilar» (`people_pieces`). x is the
  minute-weighted mean (person-minutes ÷ minutes), so x × y IS the size. On a
  seeded copy the cell grain's person-minutes equal «Xarajat»'s category sums
  to the minute (`ojidaniya_cost.build` with rate 60).
- **Three grains** (`downtime_bubble_grain`): «Yacheyka» (a cell × cause over
  the period, default), «Brigadir» (a unit's cells × cause — its y is minutes
  SUMMED over cells, not the unit's weighted mean the bars show), «Hodisa» (one
  filed stop, capped at `MAX_EVENTS` 1500, the cut counted).
- **Log axes both ways, so the dashed diagonals are equal person-hours** (log x
  + log y = const) — the OWID guide lines, turned the other way. Each guide's
  label goes where the line crosses the fewest bubbles.
- **A minute with no headcount is not drawn and is COUNTED** (`unplaced`, under
  the chart and in the tooltip); days a unit reads from the «Смена отчёт» row
  have no cells and are counted as `sheet_days`. Categories are summed across
  each other (a minute with two causes is in both), and the total line says so.
- Hover previews, a tap pins the card, whose «Batafsil» opens
  `UnitOjidaniyaModal` on that unit and cause (and day, for a stop). The legend
  chips are the page's category filter (the doughnut's); hovering one lights
  only that cause — twelve hues in one scatter need it. ←/→ walk the bubbles
  biggest first, Enter opens. The ten biggest are labelled (a cell once).
- Not built: an export of the chart, a table view, the «Toifalar bo'yicha» /
  «Xarajat» tabs.

## What waiting COST (`/downtime`, page view tab 3)

From **2026-09-09** `/downtime` carries a third view, «Xarajat», which prices
stopped waiting in wages:

    xarajat(yacheyka, kun) = union_minutes ÷ 60 × odam soni × w(kun)

(From 2026-09-29 the minutes only a Tozalash covers are priced at its
«Tozalovchilar», not the whole cell — see «Tozalash counts its CLEANERS».)

`services/ojidaniya_cost.py` is THE computation and `services/wage_rate.py` owns
the last term. Nothing here is a new measurement — the minutes are
`idle_intervals`' union, the people are `idle_source.cell_headcount` (the very
weight `unit_downtime` divides by), and the day gate is the same `uses_cells`
`_downtime` applies.

- **The register is read CAUSE-first: toifa → brigadir → yacheyka**, and a tap
  on the CELL row opens the events (the operator's restructure, 2026-09-09; it
  was brigadir → yacheyka → toifa, with the toifa row opening the modal).
  Nothing was re-measured: the leaf is the (cell, category) pair `cat_acc`
  already held and the entries endpoint already answered for — the tree is the
  same figures folded the other way up, by `_fold`, which is now THE fold at
  every level of both trees and again after a cell pick.
- **`cat_rows` is that tree; `rows` (brigadir-first) is still served.** It costs
  one extra roll-up off the same accumulators, so the two cannot disagree, and
  it is what keeps this a MINOR: a browser tab open on an older bundle renders a
  table rather than an empty one. The workbook reads both.
- **So the tab prints TWO sums, each named.** With the cause at the top level
  the rows on screen add up to `cat_minutes` / `cat_cost` — a minute stopped for
  two causes is named under both — while the bill stays the union in `minutes` /
  `cost`. «Toifalar yig'indisi» is printed above «Jami» only when they differ,
  with the overlap stated in words under the table. Printing one alone is either
  a column that visibly does not add up or a total that overstates what is owed.
  The KPI cards are the BILL and did not move.
- **A share is taken over the level ABOVE** — a category over Σ categories (so
  they sum to 100%), a brigadir over its category, a cell over its brigadir.
  Against the union bill the top rows could not share out to 100%: they overlap
  it. `hc` stays blank above a cell row, unchanged: a headcount folded over
  several units is a number nobody typed.
- **`narrow()` re-folds every parent it keeps.** The old cell filter re-listed a
  brigadir's cells while leaving that brigadir's own figures — and the grand
  total built from them — covering every cell of the unit, so picking one cell
  printed a total the rows under it did not add up to. Fixed with the
  restructure; both trees are narrowed together, or one payload would carry two
  answers describing two scopes.

- **It is a SUM, and every other ojidaniya figure on this platform is a
  headcount-weighted MEAN.** So its minutes do NOT match the «Tahlil» tab's, the
  same relationship «Toifalar bo'yicha» already has — the card says so before
  anybody reads a figure. (Pricing Cat H widened the gap further until
  2026-10-16, when the загрузка started counting it too.)
- **Only a STOPPED cell costs** (the operator's premise), so `stopped` is fixed
  and the page's To'xtaganda/To'xtamaganda toggle is not offered here. **Every
  category is priced, Cat H included** — a cell stopped for cleaning pays the
  same wages — so `OJIDANIYA_ONLY_CATS` is deliberately NOT applied and the
  «Zagruzkada hisoblanadi» switch does not reach this tab. The category
  checkboxes are how a reader takes one out.
- **Each minute is paid ONCE.** A cell's figure is the UNION of its stopped
  ranges; a CATEGORY row unions within its own category but categories are
  summed ACROSS each other, because a minute genuinely has two causes and both
  deserve naming. So a cell row on this tab is that cell's minutes for ONE
  cause, and the causes over a cell can total MORE than the cell's own union.
  Never "fix" that by summing the categories: the union is the money.
- **The rate is a contiguous TIMELINE of periods, never one setting.**
  `wage_rate_periods`, edited admin-only through the ⚙ on the toolbar: the
  admin puts a BORDER on a date, which SPLITS the period containing it, so a gap
  is unrepresentable. Each DAY is priced at the rate in force on that day, so a
  raise entered today does not rewrite last month. Editing a PAST period still
  does — deliberately possible, never silent: the Save confirm names how many
  days move (`wage_rate.affected_days`). `effective_from IS NULL` is the open
  first period and `uq_wage_rate_from` folds it with COALESCE, the `uq_ltask_day`
  rule, because NULLs are DISTINCT in a Postgres unique key.
- **An unset rate and an unknown headcount are «—» and a NAMED count, never
  0.** `rate_uzs IS NULL` means nobody has said what that period costs, which is
  not the same as costing nothing; a cell whose headcount nobody typed already
  leaves both sides of the загрузка's own mean. Both keep their MINUTES and lose
  their COST, and the gap rides every level as `unpriced_minutes` and shows on
  the «Narxlanmagan» KPI card. A 0 there would understate the plant's bill by
  exactly the days nobody has configured.
- **The tab keeps its OWN filter state** (`dtcost_*`) — the operator asked for a
  multi-select brigadir and a cascading cell picker, which the other two views
  do not carry, and switching tabs must not rewrite what they were showing.
  Sections: `useFactorySection()` → smena → brigadir → yacheyka (cascading, with
  `note`/`empty`, and a pick the narrowed list drops) → toifa.
- **Admins and shift managers ONLY** (from 2026-10-04, the operator's
  directive — it was everyone who can open /downtime). `COST_ROLES` in
  `routers/downtime.py` is checked by all four cost endpoints (403
  `cost_forbidden`); the page offers the tab only to those roles and reads a
  saved «cost» view as «Tahlil» for anybody else. Supervisors, leaders,
  top-managers and «Kutish mas'uli» keep the other two tabs. Scoped as the page
  is: a shift manager prices their shift ∩ plant. Only the RATE is admin-only,
  checked in the endpoint and not merely by hiding the ⚙. **The /reports
  «Xarajat» section follows the same list** (2026-10-26, `reports._sees_cost`
  imports `COST_ROLES`): absent from that payload for anybody else.
- **The cell code is NOT a `CellLink` here**: the row is a disclosure, and a link
  inside it would navigate away mid-drill-down — the `IdleCell` accordion's own
  reasoning. And cost carries **no traffic-light colour**: no threshold for
  "expensive" exists, so red would be a verdict the platform has not defined.
  Brand gold only (a single-metric accent), amber only for unpriced.
- Endpoints: `GET /api/downtime/cost` (the tree + the filter option lists),
  `GET /api/downtime/cost/entries` (the modal — a separate call, it can be
  thousands of rows) — weighed over EVERY cell of the unit, the set
  the tree prices with, so its headcount and cost equal the tree's, `GET`/`PUT /api/downtime/wage-rates`, and
  `POST /api/downtime/cost.xlsx` — a SEPARATE workbook from the page's own
  «Excel», because it carries a different measure. THREE sheets, one measure
  each: «Umumiy» (KPI + the category table the screen leads with, Σ by cause),
  «Tafsilot» (that tree flattened, the pre-floor lumps included and marked), and
  «Brigadirlar» (the union bill per unit). The two sums never share a table. Logged as
  `export.ojidaniya_cost` / `config.wage_rate_saved`.
- **Before `zagruzka_source.ZAGRUZKA_FROM` (2 Sep) a unit is priced WHOLE, never
  per cell** (the operator's directive, 2026-09-09). The typed «Odam soni fakt»
  is what makes a per-cell headcount knowable and it does not exist earlier, so
  those days carry ONE figure per brigadir: the unit's own ojidaniya minutes ×
  its «Одам сони» sheet headcount (`HeadcountData.official_hc`, resolved through
  `sheet_alias_map` — exactly what the загрузка divided by then). The MINUTES are
  handed in from `_downtime` (`_pre_floor_rows`), never re-derived: that function
  is the page's one answer to «how much did this unit wait» and already merges
  the cells era with the «Смена отчёт» era. `mean × ΣN = Σ(Nᵢ·Tᵢ)`, so the two
  regimes are the same arithmetic at two levels of detail.
  A period straddling the cut puts both halves under ONE brigadir: its cells from
  the cut on, then a marked **«2-sentabrgacha»** row — pinned LAST (it is a
  different kind of row, so it is appended after the cost sort), not expandable,
  no share, and excluded from every «N yacheyka» count. A unit-day the sheet has
  no headcount row for stays unpriced and is counted, never 0.
- **«Odam soni» is a FACT and is never printed with a `~`** — it is the number
  somebody typed. A row folding days that carried DIFFERENT headcounts shows the
  minute-weighted mean with a `*` and names the range on hover (`hc_varies` /
  `hc_lo` / `hc_hi`); every other row prints the figure plain.
- **A union is only ever taken within ONE date.** Clocks are wall-clock "HH:MM"
  read as minutes-of-day, so 17:10–17:25 filed on the 3rd and again on the 7th
  merge into a single 15-minute span. `_union_by_day` folds per date first — the
  entries modal spans a period, and unioning it flat once reported 25 minutes
  against a sum of 75 and fired the overlap note on a cell with no overlap.
- Days before `idle_source.CELLS_FROM` reach the tab through the same pre-floor
  path (their minutes are the «Смена отчёт» row); the date picker is deliberately
  not clamped, and the empty state names the floor instead.

## «Kutish yechimlari» — which cause hurts, who answers, what they will do (`/idle-solutions`, 2026-11-03)

The operator: an analytics row beside Ojidaniya showing which waiting category
costs most, who is assigned to it (the «Kutish mas'uli» register) and a place
for that person to write their solution. `routers/idle_solutions.py`
(`GET /api/idle-solutions/analysis`, `POST` / `PUT /api/idle-solutions[/{id}]`),
table `idle_category_solutions` (a log per category: text, open · doing · done,
author snapshot), `pages/IdleSolutions.jsx` + `pages/idleSolutionsText.js`.
**No page key of its own**: five roles open it (`READER_ROLES` — admin,
«Kutish mas'uli» through their own causes, shift-manager, top-manager, and a
brigadir through their own unit, without the Tahlil tab; opened 2026-11-07 … 09),
and from 2026-11-13 every one of them writes — see «everybody writes their own
solution» below. Minutes are `/downtime`'s own (`_downtime`, the
stopped half) summed per category; nothing new is measured. All 12 categories
are listed (quiet ones dimmed); filters: period, plant, shift, brigadirs
(multi). Not built: deadlines per solution, notices to owners.

- **A problem is (category × brigadir)** (2026-11-03, the operator: «4 problems
  → the responsible person writes 4 solutions»). Opening a cause lists one block
  per brigadir who lost minutes to it — their minutes, then **the brigadirs' own
  comments** (the `note` of every filed stop on /idle-cell, read through
  `downtime._cell_detail`, newest first, 3 shown + «yana N ta izoh»), then that
  problem's solutions and a composer. `idle_category_solutions.manager_id`
  (NULL = a general solution for the whole cause, shown under «Umumiy
  yechimlar»; `startup.add_idle_solution_manager`). The KPI «Yechimsiz
  muammolar» counts problems without a solution, not causes.
- **Every filed stop is its own problem** (2026-11-05, the operator: «responsible
  person should write a reason … to every problem» — a block showed 3 stops and
  hid a fourth behind «yana 1 ta izoh»). `idle_category_solutions.event_id`
  (`startup.add_idle_solution_event`) = the `cell_ojidaniya_intervals.id` a
  solution answers; each (category, brigadir) block lists ALL its stops
  (`events`, comment or not, newest first, ≤ 100) with their own solutions and
  composer; «Yechimsiz muammolar» counts stops without one. Older
  brigadir-level rows (`event_id` NULL) stay, read under «Brigadir bo'yicha
  umumiy yechimlar», and count toward no stop.
- **Cleaning (Cat H, «Tozalash») is not on this page** (2026-11-05, the operator:
  «cleaning is part of the work, we don't need a solution for that»):
  `idle_solutions.EXCLUDED` drops it from the causes, the totals, the brigadir
  table and the write door (400). Nothing else moves — /downtime keeps it.
- **«Tahlil» tab** (2026-11-05 — this first design was replaced on 2026-11-07 and
  again on 2026-11-13, see the two sections further down; kept as the record of
  what was asked: is the reason repeating, did the solution work, if not change
  the approach) — `GET /api/idle-solutions/analytics`
  + `components/idle/SolutionAnalytics.jsx`, nothing new measured (`_downtime`
  rows and `analysis()`'s stops). Weekly minutes per cause with a falling /
  rising / flat verdict; **repeating reasons** = a (cause, brigadir) on
  `REPEAT_DAYS` (3) or more separate days, or one cell that often; **effect per
  written solution** = minutes per day in the `WINDOW` (14) days before it was
  written against the days since (at most 14): ≤ −30% works, ≥ +15% worse,
  between = weak, under `MIN_AFTER_DAYS` (7) too early (`_verdict`; choices, one
  constant each). A solution marked doing / done that is weak or worse is
  flagged «rethink». It reads the solution's own brigadir × cause (a
  whole-cause solution: the cause across every unit in scope).


## WHO answers for a waiting category (`idle-owner`)

From **2026-09-10** (the operator's directive) each ojidaniya category has ONE
named person answerable for driving it down — the **«Kutish mas'uli»**, a role
of its own. Two separate things follow, and `services/idle_scope.py` is THE
definition of both, for the reason `factory_scope` is the one definition of the
plant: if each page decided for itself what «Cat D3's owner» means they would
disagree the first time a category changed hands, and nobody could tell which
page was lying.

1. **The NAME.** Every by-category surface prints its owner beside the category:
   the «Xarajat» tree, the «Toifalar bo'yicha» matrix and all three workbooks. A
   cost figure with nobody's name against the cause is a number nobody owns.
2. **The SCOPE.** A viewer holding the role reads `/downtime` and `/idle-cell`
   through their own categories and no others. Applied server-side and never by
   hiding a control — `?cats=` is a query parameter anyone can type.

**They read the pages everyone else reads, narrowed.** A page of the role's own
(«Mening toifam», `/idle-owner`) was built and WITHDRAWN the same day, on the
operator's call: narrowing the two pages people already know beat teaching them
a third. `routers/idle_owner.py` survives with the ADMIN register alone, and
the `idle-owner` PAGE KEY is gone from `PAGE_KEYS` — a stored role × page matrix
still naming it is dropped harmlessly by `get_page_access`, which walks
`PAGE_KEYS`, so no migration was needed. Do not resurrect the page without a
new decision; the two locks below are the feature.

- **`idle_category_owners.category` is UNIQUE, and that unique key IS the rule.**
  «One for each category» is the operator's own wording, so it is a guarantee of
  the schema rather than of whoever last edited the writer — the shape
  `uq_wage_rate_from` is an expression index for. Re-assigning REPLACES; there is
  never a second owner to disambiguate between. A person may own SEVERAL
  categories (twelve causes, fewer people); the inverse is what the key forbids.
- **The owner is a PROFILE, keyed by `identity.profile_key`** — a person, not an
  account, so every holder of that profile is named. The `"role:id"` STRING and
  not `role_profiles.id`, because a supervisor lives in the `managers` namespace
  and may perfectly well own a cause; `WebCredential` already handles both.
- **Nothing is denormalised and NO figure moves, ever.** The owner is resolved on
  read, so re-assigning a category re-labels every past surface at once with no
  migration and no re-sync — the property `wage_rate` and `idle_source` already
  have. What the assignment decides is who is NAMED and what one role may look
  at, never what anything costs. The admin Save says so.
- **`None` is «no narrowing»; an EMPTY LIST is a real answer.** The convention
  `factory_scope.scoped_manager_ids` already uses, and the trap it marks: an
  owner whose categories were all re-assigned matches NOTHING, and reading that
  empty list as «no filter» hands them the whole plant. Every caller tests it
  with `idle_scope.empty_scope`, and both cost endpoints answer with an empty
  unit set rather than letting `ojidaniya_cost.build` read `cats=[]` as «no pick».
- **A PICK and a LOCK are two arguments and never one**, and this is the mistake
  the feature made twice. `resolve_cats` returns the intersection for the QUERY;
  `viewer_categories` is what narrows the OPTION LIST (`cat_lock`) and what the
  payload publishes as `cat_locked`. A pick must not shorten the list it was
  picked from — the rule `ojidaniya_cost.build` already keeps — while a lock
  must. Conflating them once emptied every unlocked reader's category filter,
  and once told an ADMIN who clicked one slice of the doughnut that they may
  only see the categories they answer for.
- **The 50-minute flag does not survive a narrowing.** `flagged` is a fact about
  a unit's WHOLE-day UNION, so it says nothing about one category's share of that
  day — the reasoning that keeps a traffic-light ramp off «Toifalar bo'yicha». A
  payload `narrow_downtime` touched carries `flagged: False`, and the page swaps
  the flag KPI for «how many brigadirs did this cause reach» rather than showing
  a 0 that reads as «nobody exceeded a threshold» about a threshold never
  applied. Its totals are re-summed from the kept categories (the SUM, not a
  union — the convention the doughnut picks already use), and `cat_all` keeps the
  whole option list beside the narrowed `cat_names`.
- **A narrowed register must SAY it is narrowed** — `components/idle/CatLockNotice.jsx`,
  first thing on both pages. Every other narrowing on them is a control the
  reader set and can see; this one is not, so without the notice a fraction of a
  day reads as a quiet shift, and «this cause was calm» and «the other causes
  are hidden from me» are opposite conclusions about one screen. It renders from
  the payload's `cat_locked`, never from the viewer's role.
- **On `/idle-cell` an owner is READ-ONLY, and that is stated rather than
  inherited.** `_may_decide` already answered False for them (they hold no
  unit), so edit and delete were shut by accident; CREATE is gated on the day
  being open, not on a unit, so `_require_unlocked` is its own guard on all four
  writers. `can_add` is served False for them too — a button drawn and then
  403-ing is worse than no button. The lock filters BOTH row models: the legacy
  minutes-only rows carry a category as well.
- Locked endpoints: `/downtime`, `/downtime/matrix`, `/downtime/seasonality`,
  `/downtime/cell-detail`, `/downtime/cost`, `/downtime/cost/entries`,
  `/idle-cell/cells`, all four workbooks, and the «Kutish» section of
  `/api/reports` and its document (from 2026-10-26). The PPTX deck is
  admin-only and an admin is never locked.
- **Registration is the roster, not the bot branch.** `registration-options`
  builds the name-first login list from supervisors, leaders and the two manager
  tiers; a role missing from it has profiles nobody can claim, however well the
  bot's own branch accepts it. That was shipped broken and fixed in v4.97.2 —
  any future role needs BOTH.
- Admin: «Kutish mas'ullari» (`/panel/idleowners`), one row per
  category, everything a DRAFT until Save. **Admin-only and NOT grantable** — no
  `capKey`, so `capTabs.includes(capKey ?? id)` can never admit a grantee (the
  `permissions` / `logs` / `ltdaily` model): the assignment decides what a whole
  role may read, so handing it out is handing out the ability to widen somebody's
  scope. `POST` re-checks `role == "admin"` itself, the endpoint being reachable
  without the UI.
- **`OwnerChip` renders NOTHING where nobody is assigned** — never «—» and never
  an empty chip. Twelve categories with two owners between them would otherwise
  grow ten placeholders saying only that the register is unfinished, which is a
  fact for the destination that manages it. The WORKBOOKS do print «—», because a
  blank cell in a spreadsheet reads as «this column did not apply here».
- Deliberately unchanged: every figure on every existing surface, the categories
  themselves (`sheets_reader.SHIFT_CATEGORY_ORDER` is still the one list), and
  who may FILE an ojidaniya.

Related memory: `idle-category-owner-role`.

**A profile may READ another owner's categories** (`idle_scope.sees_as`,
2026-11-18 — the operator: Yusuf aka's idle time «same with Nuriddin aka»).
The unique key forbids a second owner, so the link widens the LOCK only:
`viewer_categories` returns the viewer's own categories plus those of every
profile in the `idle_scope.sees_as` setting (JSON `{viewer_key: [owner_key, …]}`),
read live, so re-assigning a category moves both views at once. The NAME
(`owner_labels`), what waits on a cause's owner and its reminders stay with the
owner alone. No admin screen yet — set by a one-shot
(`startup.yusuf_sees_nuriddin`).

## «Kutish yechimlari» — Tahlil tab: is it SOLVED or REPEATING? (`/idle-solutions`, 2026-11-07 — REPLACED 2026-11-13)

**Gone.** This design judged each cause by OCCURRENCES against its newest
solution — `judge()`, the verdicts solved / repeating / relapse / reduced / early /
new / nodata / unanswered / once, the 28-day widening, a weekly bar strip per
cause — and its reader could not follow it (the operator, 2026-11-13: «even i
kinda messing up with this analysises»). It also stopped meaning anything once
everybody answers every stop: «the newest solution of the scope» is then always
days old, so every cause read «early». What replaced it is the next section;
nothing of `judge()` is left in `routers/idle_solutions.py`.

## «Kutish yechimlari» — everybody writes their own solution, and Tahlil in five plain questions (`/idle-solutions`, 2026-11-13)

The operator: «in this page every should write own solutions for the downtime
comments, like what they did … make the analysis part more advanced but clear to
the regular people»; the analysis itself was left to the builder.

**Writing.** Everybody who READS the page writes their OWN solution to a filed
stop they can see — admin, «Kutish mas'uli», shift-manager, top-manager,
brigadir (`READER_ROLES`). `POST` / `PUT` sit behind the page's own gate
(`_reader`), no longer `require_page("downtime")`, which a brigadir and a
top-manager do not hold.

- **`_stop_in_reach` is the write rule, and it asks the page's own reader**: the
  stop must be one `_cell_detail` lists for the unit (approved, the stopped half,
  the unit it stood in that day), inside the viewer's reach — a brigadir's own
  unit, an owner's own causes, `scoped_manager_ids` for the rest. The stop names
  its cause and its unit; the body's are checked against it (400
  `category_mismatch`), never trusted. A stop off the page is 404
  `stop_not_found`, one out of reach 403.
- A cause- or brigadir-wide row (no stop) stays the cause owner's and an admin's
  (`_may_write`); the page still has no form for one.
- **A solution is its AUTHOR's** (`author_key`, the profile): only they and an
  admin change its text or status — `PUT` answers 403 `not_author` to anybody
  else, the cause's owner included. The server says whose each row is (`mine`,
  `can_edit`, `author_role`); the page prints the author's name and role and never
  derives ownership. The row's ⋮ (`ActionMenu`) edits the text.
- **`expects_me` — the brigadir and the cause's owner**: the two roles whose own
  answer every stop on their page waits for (`EXPECTED_ROLES`). For them the form
  «Siz nima qildingiz?» stands open on each stop they have not answered, the
  counters read «Siz a/b tasiga yozdingiz» (`mine_n`), the KPI «Sizdan yechim
  kutilmoqda» takes the place of «Mas'ulsiz sabablar», and the list toggle offers
  «Men yozmaganlar». Everybody else opens the form with «+ Yechim yozish» and
  filters by «Yechimsizlar». A stop answered inside that filter stays where it is
  until the list is asked for again — saving never pulls the row out from under
  the reader. (The list these sit in was rebuilt the same day — the next section;
  the rules of this bullet are unchanged.)
- **The form leads with «Bajarildi»** — the question is what was DONE; «Bajarilmoqda»
  and «Rejada» are one tap away. `idle_category_solutions.done_at`
  (`startup.add_idle_solution_done_at`) is WHEN a row became done: set on a done
  create and when the status turns done, cleared when it is reopened; a row done
  before the column took its last edit.
- A category's `can_write` keeps its old meaning (owner / admin) for a tab from
  before the change; the payload's top-level `can_write` is the new rule.
- The solutions query reads only the rows answering the listed stops, plus the
  older stop-less ones — ids as ONE array parameter (`leader_bot._in_ids`); with
  everybody writing the table grows by the stop.
- Unchanged: who READS the page (a leader does not; a brigadir has no Tahlil
  tab), Cat H off the page, every minute being /downtime's.

**Tahlil** — `GET /api/idle-solutions/analytics` rewritten,
`components/idle/SolutionAnalytics.jsx`. Every card is a plain QUESTION, answered
first in one sentence and only then drawn:

0. «Qisqacha» — four sentences: the trend, the biggest cause, the stops nobody
   answered, the problems that came back.
1. «Kutish kamayyaptimi?» — the period's minutes against the SAME number of days
   right before it (under ±5% reads «unchanged»), and the day strip: weeks past
   92 days (`trendGrain`), never fewer than 7 days — earlier days are drawn faded.
2. «Kutish qayerdan kelyapti?» — by cause, brigadir or cell, each with its change
   against the period before; six rows, the rest behind «yana N ta».
3. «Qachon ko'p to'xtalyapti?» — the hours of the day (`stop_hours`; the busiest
   two-hour window is named, `peak_window`) and the weekdays, from 14 days on.
4. «To'xtashlarga yechim yozilyaptimi?» — every stop stands in ONE of five states
   (`outcome()`): no solution · a plan not done yet · done and watched · it worked
   · the problem came back; how soon the first answer comes; and who wrote their
   OWN answer (each brigadir, each owner).
5. «Yechimlar ish beryaptimi?» — and «Takrorlanayotgan muammolar», each with its
   last comment, its last solution and a button that opens the cause on
   «Muammolar».

- **«The same problem» is ONE cell waiting on ONE cause again** — one definition
  for the whole tab. `HOLD_DAYS` = 14: from the day a stop's first solution was
  marked done (never before the stop itself), the same (cell, cause) filed again
  within 14 days is «Muammo qaytdi»; 14 days without it is «Ish berdi»; less is
  «kuzatuvda». A repeat on the very day it was done is not held against it — the
  day says nothing about which came first. `REPEAT_DAYS` = 3: a (cell, cause) on
  three days of the period, or back after a solution, is listed. Judged as of
  today, reading stops up to `AFTER_DAYS` = 60 past the period. Choices, one
  constant each.
- **Counts, never a «worked %».** A solution is known to have FAILED within days
  and known to have WORKED only after the whole watch, so a rate over a recent
  period always leans to failure; a 14-day period can show «Ish berdi» for
  nothing yet, and the card says so and suggests a longer one.
- **Two kinds of minutes never share a card.** A cause's and a brigadir's are the
  page's waiting minutes (`_downtime`'s, as on «Muammolar»); a cell's, an hour's
  and a weekday's are the filed stops' OWN lengths (`stop_minutes`, worded
  «to'xtab turdi»).
- The period's stops are exactly the «Muammolar» tab's — every filed stop of the
  units in reach (`_scope_units`), minutes or not — so the two tabs count alike;
  `responders` is every unit that had one.
- `_cell_detail(with_hc=False)` skips the headcount read for this page — it shows
  no «Odam soni»; the events are the very same rows.
- Tests: `backend/tests/test_idle_solutions.py` (who answers which stop, a
  solution being its author's, `done_at`, the five states, the hours).
- Not built: a notice to the brigadir / owner when a stop waits for them, a
  deadline on a «Rejada» row, Tahlil for a brigadir's own unit.

## «Kutish yechimlari» — «Muammolar» is ONE flat list of stops, built for a brigadir's phone (`/idle-solutions`, 2026-11-13)

The operator, hours after the section above shipped: «can we rebuild the problem
part and make it more convineint for suprvisors to see and write also». The tab
was still the cause accordion of 3 November — a cause → inside it a block per
brigadir → three stops and «yana N ta» — under four KPI tiles and a brigadir
table. A brigadir had to open every cause to find their own stops, and the form
sat three levels down.

- **`GET /api/idle-solutions/stops`** — every filed stop in reach as one flat
  list, newest first, each with the solutions written to it (`mine`, `state`).
  People and owners are named ONCE (`units`, `owners` maps), `no_owner` lists the
  causes on the list nobody answers for, `total_minutes` is `_downtime`'s for the
  scope, `legacy` the older stop-less rows. `can_write` and `expects_me` as before.
- **A stop is listed whether or not its unit shows waiting MINUTES for the
  cause.** The accordion listed a stop only under a (cause, unit) that had
  minutes, and minutes need the cell's headcount typed — so a stop in a cell
  nobody typed «Bugungi fakt» for was a problem nobody could see or answer.
  `_scope_units` is the unit scope: `_downtime`'s own opening lines (unarchived,
  the picked shift, the viewer's plant, the picked brigadirs), kept in step BY
  HAND — change one, change the other. Tahlil reads the same stops.
- `GET /analysis` (the accordion's payload) is KEPT for a tab opened before the
  change; no current bundle calls it. Remove it with its tests once nobody can
  be holding a 4.505 bundle.
- **`components/idle/SolutionStops.jsx`**, top to bottom:
  - ONE card (`KPICard` + `SplitBar` / `SplitLegend`): for the brigadir and the
    cause's owner «Sizdan yechim kutilmoqda» — the stops without THEIR OWN
    answer, against the ones they wrote; for everybody else all the stops,
    answered against not. An admin also gets one amber line naming the causes
    with no owner and a button to `/panel/idleowners`.
  - The list: a day header («Bugun», «Kecha», then date and weekday) with its
    count, and under it each stop — its cause, cell (`CellLink`), clock, minutes,
    the brigadir where the reader sees several units, the leader's own comment,
    the solutions already written, and ONE button. The toggle leads with «Men
    yozmaganlar» for the two asked roles (their default) and with «Hammasi» for
    the rest. 20 a page (`Pagination`); the page scrolls back to the list's head.
  - Two `FilterPanel` sections of its own, «Sabab» and «Yacheyka» (client-side,
    offered from what the period holds). The card on top counts what the filters
    leave.
  - The older cause- and brigadir-wide rows in a closed «Umumiy yechimlar» card
    at the bottom — they answer no stop and have no place in the list.
- **The sheet** (`Writer`, one `Modal`): the comment and the cell's leader, the
  cause's owner, what was written (its author changes status and words there),
  «Siz nima qildingiz?», the reader's own last three texts for that cause as
  chips that ADD to the text, the status. **«Saqlash va keyingisi» walks the
  stops still waiting**, in the list's order, starting from the one opened — the
  dialog stays up and its content changes; «Keyingisi» skips, and never past a
  draft. Two footer buttons, so they fit a phone. The keyboard is not raised by
  itself on a phone (`autoFocus` on fine pointers only): it would cover the
  comment the reader came to answer.
- A row's AUTHOR marks their own «Rejada» / «Bajarilmoqda» row done in one tap
  from the list; an admin changes somebody else's row inside the sheet.
- Tahlil's «Muammolarda ochish» now opens the list on that cause AND that cell,
  every stop of it — the whole story of a repeating problem on one screen.
- A brigadir has no tabs and no shift or brigadir filter: the page IS their list.
- **The sheet is keyed `sheet-N`, never a bare number.** `useToast`'s node is
  keyed 1, 2, 3 … and sits beside it; two siblings sharing a key made React keep
  BOTH sheets on screen after the first save — the old one frozen over the new.
  Found only by saving in the running app; no lint sees it.
- Gone from this tab, on purpose: the cause ranking and the brigadir table (both
  are Tahlil's «Kutish qayerdan kelyapti?»), the «Jami kutish» / «Eng katta
  sabab» tiles.
- Tests: `backend/tests/test_idle_solutions.py` (the flat list, each role's
  reach, a stop without minutes, the stop-less rows).
- Not built: a text search over the comments. (The waiting count on the nav row
  and the Telegram reminder came the next day — the section below.)

## «Kutish yechimlari» — a plan has a date, and what waits on you is counted and reminded (`/idle-solutions`, 2026-11-14)

The operator's pick from «what is missing on this page»: reminders and
deadlines. Until now a stop could wait for its solution for ever with nobody
told, and a plan («Rejada» / «Bajarilmoqda») was a promise with no day on it.

- **A plan carries `due_date`** (`idle_category_solutions.due_date`,
  `startup.add_idle_solution_due_date`, both entrypoints) — its author's own
  promise. Past it while still not done, the row is **overdue** (`is_overdue`).
  The server answers `due_date`, `due_in` (days left; below 0 = that many days
  late) and `overdue` on every solution: «today» is the plant's day, never the
  browser's. A date lies between today and `MAX_PLAN_DAYS` (90) ahead
  (`due_in_past` / `due_too_far`); a done row promises nothing (its date is
  dropped on create, and KEPT when an existing plan is marked done — what was
  promised is history). **The date is asked for by the page, not demanded by
  the API**: a tab from before the field still saves a plan, which then simply
  has no date and is never overdue. `PUT` moves or clears it only when the
  request names `due_date`.
- **`waiting()` is THE answer to «what waits on this reader»** — asked only of
  the two roles the page asks (`EXPECTED_ROLES`: the unit's brigadir, the
  cause's owner of the owner role), `None` for everybody else. Two kinds, each
  stop named once:
  - *unanswered* — a stop of the last `REMIND_DAYS` (14, the page's own default
    look-back) the reader sees on the page and wrote NOTHING to. Somebody
    else's answer does not take it off; the reader's own plan does;
  - *overdue* — a stop carrying the reader's OWN plan whose date passed, no more
    than `REMIND_DAYS` ago. Done or moved ahead, it waits no more. Such a stop
    may lie outside the look-back and outside the period on screen —
    `_plan_stops` reads it on its own day through the bar modal's reader.
  **A stop filed before the page's first day never «waits» on anybody** —
  nobody is chased for what was filed before they were told. That day is
  `OPEN_FROM` (the section below; for one release it was `REMIND_FROM`,
  2026-11-14, before the operator said the page was not announced yet).
  Three readers of the one function, so they cannot disagree:
  the page's «Sizni kutmoqda» list (`todo` in `GET /stops`), the number on the
  menu row (`GET /api/idle-solutions/waiting` → `Sidebar.jsx` `BADGES`, asked
  every 5 minutes and dropped by the page on every save), and the reminder.
- **«Sizni kutmoqda» has NO period** — it is a to-do list, not a report. For a
  brigadir and an owner the page opens on it; the period on the bar (sticky in
  `localStorage`, so often stale) cuts only «Hammasi». A line under the toggle
  says which list is on screen, in every view (it changes with the toggle, never
  with a save). The page's own shift / brigadir / plant filters DO narrow it (an
  owner looking at one brigadir), which the menu number and the reminder do not.
  The card: the number waiting, and one bar — «Yozdingiz» · «Yozilmagan» ·
  «Reja muddati o'tgan» (`written_rows` lets the page narrow the green part by
  «Sabab» / «Yacheyka»).
- **For a manager and an admin nothing waits**; their list is the period's, as
  before, with a third view: «Muddati o'tgan» — the stops whose plan is late,
  whoever wrote it.
- **The writing sheet asks «Qachongacha bajariladi?»** the moment the status is
  not «Bajarildi»: four one-tap picks (Bugun · Ertaga · 3 kun · 1 hafta, a
  `SegmentedToggle`) and the calendar for any other day; saving waits for it.
  Inside the sheet a plan's author (and an admin) moves its date beside the
  status. An overdue plan is red everywhere it is printed — the stop's chip
  reads «Muddati o'tgan», its line «Muddati o'tgan: 11.11 · 2 kun» — and its
  author still ends it in one tap from the list.
- **A row acted on stays where it is**, even when it left the payload (an old
  stop whose overdue plan was just marked done is in neither list any more):
  `local` in `SolutionStops.jsx` keeps the stops the reader wrote on as the
  server last returned them, the sheet reads through it (`lookup`), and a row
  marked done keeps the room its button and date took (`was`, unseen), so
  nothing under the thumb moves. Every write path hands the server's returned
  row to `wrote()`.
- **The daily reminder** (`services/idle_solution_reminder.py`, key
  `idle_solution_reminder`, category «idle», bell row opening the page):
  - who: the brigadir of every unarchived unit and every owner of the owner
    role; a profile nobody holds is skipped;
  - when: by the clock, two hours into the working day — shift 1 and the owners
    from 10:00, shift 2 from 22:00 (`SLOTS`). The job fires every 20 minutes for
    two hours from each slot, so a deploy on the slot's own minute costs nothing;
  - once: `idle_solution_reminders`, one row per (profile, day), written BEFORE
    the send — the unique key is what holds when two copies of the app overlap
    or a missed job is caught up. A day with nothing waiting (or nobody to tell)
    is recorded too, so it is asked once;
  - what: the count, then up to three stops of each kind — overdue plans first,
    each with the date it was due — and one button, «Yechim yozish», onto the
    page. **Nothing waiting → nothing sent**, never a «0» message.
  A person who turned the «idle» category's Telegram off gets the bell row
  only — and loses the per-entry «Yangi kutish kiritildi» card with it, the one
  switch covers both.
- **Tahlil**: under the five states, «Reja yozilgan, hali bajarilmagan — shundan
  N tasining muddati o'tgan» when a promise is past its date (`funnel.overdue`).
- **Two templates gained a prop, one a fix**: `DateRangePicker` `min` now also
  bounds the DAY calendar (days before it are muted, a quick pick reaching
  before it is dropped) and `placeholder` words an empty trigger;
  `SegmentedToggle` showed its pill on the last active segment when the value
  matched no option — it now shows none.
- Tests: `backend/tests/test_idle_solutions.py` (a plan's date and its limits,
  overdue until done or moved, what waits on each role, the first day, the page
  carrying the same list, the reminder told once a day, each shift in its own
  hours, the four languages).
- Not built: «done on time / late» in Tahlil, the waiting list in the bell's
  «Sizdan kutilmoqda» queue, a switch for the reminder on the «Kutish mas'uli»
  page (today: the constant, or each person's own notification settings). (The
  shift-managers' digest of brigadirs who answer nothing came the same evening —
  two sections below.)

## «Kutish yechimlari» — the ADMINS' alone until its first day (`OPEN_FROM`, 2026-11-13)

The operator, an hour after the reminders shipped: «we did not announce it yet
… show just for admins … I am going to say the final date, till then only
admins have to see it». The page had been open to five roles since 3 November
and the first reminders would have gone out the next morning at 10:00.

- **`OPEN_FROM` in `routers/idle_solutions.py` is the page's first day** — `None`
  until he names it. `is_open()` is the one question; before the day:
  - `_reader_only` refuses everybody but an admin on EVERY endpoint of the page,
    reading and writing (`403 not_open_yet`) — shift- and top-managers, brigadirs
    and cause owners alike;
  - `waiting()` answers None: nothing waits on anybody, so the menu number is 0;
  - the reminder's pass returns before asking anybody and writes no ledger row.
- **On the day, with no further deploy**: the page is its five roles' again, the
  reminders start, and the day is also the first one a stop can wait FROM (it
  replaced `REMIND_FROM`). Once it has come it never moves later.
- **The frontend's twin is `config/idleSolutions.js`** (`OPEN_FROM`, a
  "YYYY-MM-DD" string): the menu row's `roles` (so the sidebar and the header
  search drop it), the route's `RequireRoles` and the sidebar's count query all
  ask it. It only keeps the app from offering a page the server would refuse —
  the server is the lock. **Naming the day = setting BOTH constants in ONE
  commit.** A tab open across midnight into the day gains the row on its next
  load.
- A cause owner still lands on `/downtime` and keeps `/idle-cell`; nothing else
  of theirs changed. A tab still on the bundle before this one shows the row
  until it reloads, and the page then says it could not read its data.
- Tests: `FirstDay` (the gate by itself) and `Page.test_only_admins_until_the_first_day`,
  `test_no_reminder_before_the_first_day` in `backend/tests/test_idle_solutions.py`;
  every other test runs with the day long past (`setUp` patches it).

## «Kutish yechimlari» — the shift-managers are told who is behind (`idle_solution_behind`, 2026-11-13)

The operator's «yes» to «should shift managers also be told when a brigadir
leaves stops unanswered for days?». It starts with the page's first day
(`OPEN_FROM`), like everything else here — until then nobody can be behind.

- **Behind** (`idle_solution_reminder.behind`) = a brigadir with a stop that has
  waited on them `ESCALATE_DAYS` (3) days or more: an unanswered stop that old,
  or their own plan that long past its date. Read off `waiting()` for each
  unit's brigadir — the very list that brigadir sees and is reminded of — so
  the digest counts nothing the brigadir's own page does not show. A brigadir
  whose profile nobody holds is named too, marked «botga ulanmagan»: no
  reminder reaches them, which is exactly what a shift-manager can fix.
- **ONE message a day per shift-manager**, in their own shift's slot (10:00 /
  22:00), after the brigadirs' reminders of that pass: how many brigadirs, then
  each with their stops and the oldest day (worst first, `BEHIND_TOP` 10 named,
  the rest counted), and one button onto the page with those brigadirs and the
  last `REMIND_DAYS` days already picked (the page keeps both in its address).
  **Nobody behind → nothing sent.** The ledger is the reminder's
  (`idle_solution_reminders`), keyed by the shift-manager's own profile.
- **Who is told** is `shift_scope.role_ids_for_unit` — every shift-manager, the
  platform's one definition of «answerable for a unit» — so the digest names
  every unit's brigadirs to each of them. It respects the 2026-11-11 ruling («a
  shift-manager is told only what waits on them»): this is not news of a
  decision, it is one line a day about people only they can speak to, and it is
  silent on a day nobody is behind.
- Bell row: `idle_solution_behind` (category «idle», opens the page). Cause
  owners who answer nothing are named to nobody — not asked for.
- Tests: `backend/tests/test_idle_solutions.py` (who is behind and since when, a
  late plan counting like an old stop, the digest once a day and in each
  shift's hours, nobody behind → nothing, the four languages).
- Not built: a view on the page listing exactly the stops the digest counts
  (the button opens the brigadirs' stops; «Yechimsizlar» narrows to the ones
  nobody answered), the same digest for admins or top-managers.

## The stop window on /downtime shows what was written to each stop (2026-11-14)

The operator, on the bar modal (`UnitOjidaniyaModal`): «if the brigadirs write
a solution for that problem it should appear here».

- `GET /api/downtime/cell-detail` gives every filed stop a `solutions` list —
  the «Kutish yechimlari» rows answering that stop, newest first, in that page's
  own shape (`downtime._attach_solutions` → `idle_solutions._item`: text,
  status, author and role, date, a plan's `due_date` / `overdue`).
- The modal prints them under the leader's comment in the «Izoh» column: the
  words, then who · role · day · status (a late plan red, with its date). Read
  only — writing stays on «Kutish yechimlari». A stop nobody answered shows
  nothing extra.
- **The launch rule holds here too**: before `idle_solutions.OPEN_FROM` only an
  admin gets the solutions; every other reader of /downtime gets empty lists.
- Test: `test_the_stop_window_shows_what_was_written` in
  `backend/tests/test_idle_solutions.py`.

## «Kutish yechimlari» opens to brigadirs, shift-managers and top-managers first (`EARLY_FROM`, 2026-11-15)

The operator: «make it visible for brigadirs, shift managers and top managers».

- **`EARLY_FROM` (2026-11-15) + `EARLY_ROLES`** in `routers/idle_solutions.py`,
  twin `config/idleSolutions.js`. `open_day(role)` is a role's first day (the
  earlier of `EARLY_FROM` for those three and `OPEN_FROM`), `open_to(role)` the
  one question every door asks: the page's endpoints (`_reader_only`),
  `waiting()`, the menu row and route (`idleSolutionsOpenFor`), and the stop
  window's solutions on /downtime (`downtime._attach_solutions`).
- From that day the three read and write the page; a brigadir has the
  «Sizni kutmoqda» list and the number on the menu row, counting stops filed
  from his first day; shift- and top-managers see the solutions in the stop
  window. **Still closed until `OPEN_FROM`**: the cause owners (`idle-owner`)
  and every Telegram message — the brigadirs' daily reminder and the
  shift-managers' digest (`idle_solution_reminder.run` asks `is_open`).
- Tests: `test_three_roles_have_it_from_their_own_earlier_day`; every other
  gate test switches `EARLY_FROM` off and pins `OPEN_FROM` itself.

## «Kutish yechimlari» is open to everybody, reminders on (`OPEN_FROM` = 2026-11-15)

The operator, the same morning, to «Should cause owners and the Telegram
reminders start now too?»: «Yes, start them». `OPEN_FROM` is 2026-11-15 in
both `routers/idle_solutions.py` and `config/idleSolutions.js`.

- Cause owners (`idle-owner`) have the page, their waiting list and the menu
  number; stops wait from 2026-11-15 for every role.
- The daily reminder runs from its next slot (shift 1 and owners 10:00–12:00,
  shift 2 22:00–24:00, every 20 minutes, once a day per person) — nothing goes
  to somebody nothing waits on.
- The shift-managers' digest names a brigadir only after a stop has waited
  `ESCALATE_DAYS` (3), so its first possible message is on 2026-11-18.
- `EARLY_FROM` / `EARLY_ROLES` stay, now earlier-or-equal to `OPEN_FROM` and
  changing nothing.

## «Sizni kutmoqda» counts the last 14 days, launch day or not (2026-11-15)

The operator, looking at a brigadir's page on launch day: «Sizni kutmoqda · 0»
beside «Hammasi · 46» — «first he has to see the downtime which he has to
write a solution». `waiting()` floored its window at the role's first day, so
on that day nothing could wait.

- The window is now simply the last `REMIND_DAYS` (14) days: every stop of
  them the reader sees and wrote nothing to waits — the backlog from before
  the launch included. The page's list, the menu number and the daily
  Telegram reminder count it alike.
- `waiting(since=…)` floors it further for one caller: the shift-managers'
  digest (`idle_solution_reminder.behind`) passes the first day, so a
  brigadir is reported only for stops filed from 2026-11-15 on, never for the
  backlog.
- Test: `test_the_backlog_waits_but_is_never_reported`.
- **Fixed the same day**: with stops now waiting, a brigadir's page crashed
  («Bo'lim ochilmadi») whenever the period on screen did not reach today —
  `waiting()` then read its own copy of a stop the period's list also holds,
  and that copy never got `solutions`. The payload now serves the very rows
  the solutions were attached to (`test_every_waiting_stop_carries_its_solutions`).

## Tahlil is the managers' (2026-11-16)

The operator: «analysis has to be shown only for top managers, admins and shift
managers, remove from other». `ANALYTICS_ROLES` (`admin`, `top-manager`,
`shift-manager`) in `routers/idle_solutions.py` guards `GET /analytics`; the
page's twin (`canAnalyse` in `pages/IdleSolutions.jsx`) shows the
«Muammolar / Tahlil» toggle to them alone. Brigadirs (refused since the tab
was built) and now the cause owners (`idle-owner`) have «Muammolar» only.
Test: `test_tahlil_is_the_managers`.

## On a phone (2026-11-20)

See `docs/leader-phone.md` — «Kutish» (/idle-cell) on a phone. md+ is unchanged.

## A wait is filed once it has HAPPENED — no future time (2026-11-29)

The operator found a brigadir who at 14:00 had already filed that day's
16:52–17:00 Tozalash: «that can not be possible». A future DATE was refused
since the start; a future TIME on today's date was not — the form's start wheel
offered the whole day and the end wheel 24 hours past the start.

- **The server refuses it** (`routers/idle_cell._ends_in_future`, inside
  `_validate`, so create AND edit): the range's end — the entry's date + start +
  its minutes, carried past midnight like everywhere else — must not lie after
  the plant's wall clock (Tashkent) now plus `FUTURE_GRACE_MIN` = 5, for a phone
  clock a few minutes fast. Measured against the row's own date a time can only
  look EARLIER than it was, so a night shift's stop past midnight is never
  refused by it. The refusal is `{code: "future_time"}` → `idleCell.futureTimeErr`
  (`utils/idleErrors.js`).
- **The form makes it unpickable** (`IntervalFormModal.jsx`): the start wheel
  stops at now, the end wheel at now (+ the same 5 minutes); a row already
  holding a time ahead (an edit) shows the red notice in the duration box and
  Save stays off until it is corrected.
- «Jonli» is untouched — its finish is the moment the button is pressed.
- Rows filed ahead before this day are left as they are; `created_at` earlier
  than date + end finds them.

## «Mavsumiylik» — the card's own period; a week opens on its first day (2026-12-03)

The Ojidaniya page's «Mavsumiylik» heatmap cut its «Haftalik» columns Monday →
Sunday and nothing else; the operator asked to choose where a week starts, so a
week can be compared Friday → Thursday (or from any day). In «Kunlik» and
«Haftalik» the card carries its OWN `DateRangePicker` beside the toggle (the
page's period until it is touched; a new page period clears it): a week is 7
days counted from the picked period's FIRST day (`weekOf` in
`pages/Downtime.jsx`), a last week cut short by the period's end is labelled to
that end. On the page's period the card reuses the page's rows; on a period of
its own it reads `/api/downtime` for that span (same scope params). The pick is
not kept across reloads. The first take that same morning (v4.762.0) was a
weekday picker («Hafta boshi»); the operator asked for the date picker instead
and it replaced it. «Oylik» and the Quality page's heatmap are unchanged.

## Several plants at once (2026-12-06)

The operator asked to pick more than one factory on «Ojidaniya». The page's
«Zavod» section is now a checkbox list (`useFactorySection({ multi: true })`):
nothing ticked is «All factories», one or more narrows every view of the page —
«Tahlil», «Toifalar bo'yicha», «Xarajat», the unit modal, the cost entries and
every Excel. The pick is the ONE shared plant choice (`FactoryContext`
`factoryIds`, stored as a list); a page that shows a single plant reads two or
more as «All», which is what it then shows. Every `/api/downtime*` endpoint
takes `factory` as a list (`?factory=1&factory=3`; a body's `factory` is an id
or a list — `Plants` in `routers/downtime.py`), resolved in
`factory_scope.scoped_manager_ids` (`plant_list`), where a locked viewer's own
plant still wins over anything asked.

**Every page, 2026-12-09.** The operator asked for the same pick «across all
IMS platforms». The «Zavod» section is a checkbox list on every plant-aware
page (`useFactorySection()` — the `multi` option is gone, it is the only
form), and `useFactory().factory` is null · one id · an array of ids. Every
plant-aware endpoint reads `?factory=` through `factory_scope.plants_query`
(a body: `PlantsField`) — None · an int · a sorted tuple, so single-plant
paths, payloads and cache keys are unchanged — and every comparison of a
row's plant is `in_plant` (server) / `inFactory` (browser). Template record:
the «Factory (plant) switcher» row of CLAUDE.md.

## Two units under ONE brigadir's name (2026-12-18)

Artikova Masuda runs a shift-1 and a shift-2 unit under one name from
2026-12-17 (`docs/production-catalog.md`). `routers/downtime._downtime` kept
each unit's days in maps keyed by the brigadir's NAME (the «Смена отчёт» sheet
speaks names), so the second unit dropped the first one's days and then failed
on them with a `KeyError`: from that day everything `_downtime` answers —
«Tahlil», «Toifalar bo'yicha», both their Excel files and the weekly deck —
answered 500, and the page read «no data» for every plant. Found 2026-12-18 on the operator's «Ojidaniyas
are not showing up»; production held ~30 approved waits and ~136 typed «Odam
soni» a day all December.

- **The day maps are keyed by the UNIT** (`manager_id`) from the sheet read on,
  so a twin can never drop or overwrite the other's. The sheet's own days are
  the FIRST unit's alone (`unit_twins.younger_twins`, 2026-12-22) — it ended
  before anybody ran two, and a copy each counted them twice.
- ~~The page still draws ONE bar per name~~ — **each unit is a bar and a row of
  its own since 2026-12-22**, the next section.
- `tests/test_downtime_twin_units.py` (Postgres) is the gate.
- `routers/brigadirs.py` (the загрузка's metrics) kept its map by name until
  2026-12-22 (`docs/zagruzka.md`, «One person's two units are two rows»).

## A brigadir's shift-2 unit on every ojidaniya page (2026-12-22)

The operator: «add A1280 team for Masuda Artikova to ojidaniya and everything
related to it too for second shift». Her login is her shift-1 unit №2, and the
ojidaniya pages read a supervisor's ONE unit — so cell 2812 (team A1280, unit
№32) stood on no list of hers: she could neither file, correct nor answer a wait
there, and everybody else saw both units as one bar. No data was written; it is
the `unit_twins` rule (one person, a live unit on each shift, one plant) carried
to these pages, so it holds for the next such brigadir too.

- **«Ojidaniya kiritish» `/idle-cell`** (and the changeover fact, which shares
  its scope — `_scoped_cells`): `idle_cell._own_units` is a supervisor's unit
  plus its twins — reading, filing, correcting, deleting, the close dialog's
  count. The page draws «1-smena / 2-smena» beside the day when a locked viewer
  has more than one unit and opens on their own; each unit keeps its own day
  lock. A closed day of the OTHER unit is re-opened by an admin, as before.
- **«Kutish yechimlari»**: `_own_unit` returns both units, so the list, the menu
  number and the daily reminder cover both (one reminder, in her shift-1 slot);
  her answer counts whichever unit the stop is in (`_authors`). She gets the
  shift filter (`own_shifts` in `/stops`) and each stop names its shift. The
  shift-managers' digest reads one unit at a time (`waiting(only=…)`) and no
  longer says nobody holds the shift-2 unit.
- **`/downtime`** — bars, «Brigadir × kun», «Toifalar bo'yicha», «Xarajat»,
  «Kutish xaritasi», every Excel and the weekly deck print «Artikova Masuda ·
  1-smena» and «· 2-smena» (`unit_twins.shift_labels`, as on /zagruzka). The
  merged bar's tap opened one unit's cells only. The brigadir pickers of
  /downtime and /idle-solutions tell the two apart by `label` of
  `/api/managers/all`; `name` there stays the bare name. `shortPerson` and the
  deck's `short_name` never shorten the shift away.
- **Minutes of the unit still need its people**: 2812's waits enter the unit's
  figure only on a day «Odam soni» is typed for A1280 on «Zagruzka fayli» —
  the rule of every unit.
- **The night cell is filed along its own shift** (the same evening, the
  operator: «the cell for the 2 shift for ojidaniya should be for that time — I
  cannot write the shift cell time»). The page opened a night unit on the
  calendar date with a 00:00 → now clock: in the morning last night's
  20:00–24:00 could not be picked. For a brigadir with a unit on each shift:
  - each unit opens on ITS day — `idleTime.shiftDayAt` over the unit's `hours`
    (`GET /api/idle-cell/supervisors`): at 02:00 and at 09:00 the night unit is
    still on yesterday's date, and a date whose night has not begun is not
    offered. Read off the clock in the browser, never a date from the server:
    a remembered answer handed back the day before's. The day a unit opened on
    does not move while the page stands;
  - the wheels of a cell whose hours cross midnight (`hours` on
    `/api/idle-cell/cells`, `cell_hours.resolve`) run from two hours before its
    shift for 24 hours and open on its start (`idleTime.nightBase`); nothing is
    refused for being outside the shift. 02:00 is the morning AFTER the date, so
    it cannot be picked before it has happened; the rows and «Vaqt chizig'i»
    stand in shift order. An old row filed on the calendar reading is edited on
    that reading.
  - Stored as before (`date` + two clocks), so no figure changed. **Every other
    brigadir and leader keeps the calendar day** — the switch is `byShift` on
    `CellCard`; widening it moves which date their small hours are filed under
    and «Jonli» (which records on the calendar date) must move with it.
