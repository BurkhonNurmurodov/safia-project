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
  otherwise). **Empty always means 0**: a cleared value is a deleted
  `defect_counts` row. Typed like «Zagruzka fayli» (`components/ui/QtyCell.jsx`,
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
