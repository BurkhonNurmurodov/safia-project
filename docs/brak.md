# «Brak hisoboti» — the quality department's defect sheet on the platform

## «Brak hisoboti» — the write-off register and its analysis (`/brak`, 2026-12-04)

The operator sent the quality department's workbook — «Отчет по браку (Розница
/ Производство)», form Ф-ДКК-ООК-05 — and asked for «a page to show the
analytics and the register of these rows», then «Yes, build it». It is NOT
«Nuqsonlar» (`/defects`, `docs/defects.md`): that page is the leaders' control
sheet, typed on the platform, counted per SKU line. This one is the sheet the
quality inspectors fill through the Telegram form `@safia_forma_brakBot` — one
row per written-off product, with its money, the decision taken and the person
it is put on.

Page key `brak`, route `/brak`, the «Sifat» nav group beside «Nuqsonlar».
**Admin-only until the operator opens it** on the Access tab (the rows name the
people a defect is put on); `page.admin.brak` may start a read of the sheet.
Names: uz «Brak hisoboti», uz-Cyrl «Брак ҳисоботи», ru «Отчёт по браку», en
«Defect report».

### Where the rows come from

- **The sheet stays the place rows are written and corrected; the platform
  keeps a COPY** — `brak_records`, replaced WHOLE by every complete read, in
  one transaction (`services/brak_sync.py`). So a record's id does not outlive
  a read: the page asks for a record again and takes a 404 `record_gone` as
  «the sheet was read since — look it up in the list».
- **It is «O'z vaqtida yetkazish»'s mechanism, on purpose** (`ontime_sync`) —
  one way of reading a sheet on this platform: THE `SheetSource` named «brak»
  on the admin «Ma'lumotlar» tab, shared as Viewer with the platform's Google
  service account; columns found by their HEADER text; values read
  unformatted, in chunks of 15 000 rows, on a thread of its own; every two
  hours 07:40 → 23:40 Tashkent (the on-time read has :20), ~5 minutes after a
  boot whose last good read is older than two hours, on «Ma'lumotlar» →
  Refresh and on the page's own button; a Postgres advisory lock tells a read
  still going from one a deploy cut off (`brak_reads` is the log). A read that
  finds no rows writes nothing.
- **The tab is «Responses»**, else the workbook's first tab (a copy somebody
  renamed). A sheet without «Дата», «Продукт» and «Количество брака» is
  refused (`no_columns`).
- Until a sheet is named and shared, the page says the sheet is not connected.

### What a row becomes (`services/brak_parse.py`, pure — `tests/test_brak.py`)

- **The day is the day it was FILED** (column «Дата», the form's stamp), with
  its clock. The sheet's own `Date` / «год» / «месяц» columns are formulas
  somebody has to drag down — on 2026-12-04 they stopped at 10 Nov — so they
  are not read.
- **Money is the sheet's «Реальная стоимость», and a row the sheet has not
  priced stays unpriced** (`cost` NULL): it counts as a record and as no money,
  and the page states how many there are («N baholanmagan») instead of letting
  a total look complete. «Общая сумма» is NOT a substitute — it multiplies by
  the form's price, and it reads 4.8 bn for the ~2 700 unpriced rows alone.
  Never estimate a price.
- **A cell is its Verifix code** (`latin_code` folds a Cyrillic «А2742»); the
  sheet's «Название ячейки» is not stored — a cell is never printed by its
  workshop name (`docs/cells-and-org.md`). The page links a code to its cell
  page when the register knows it.
- **Folded onto one spelling, because the page groups by them**: the unit
  («ШТ», «шт », Latin «cет» → «шт», «сет»), the cause picklist («Категория
  брака» — «тех карта», «ПОВРЕДИЛ», «остатка» …; a value outside the picklist is
  kept as typed and falls into «the rest»), the decision («Принятое решение» —
  about forty spellings of six answers → `utilize · canteen · staff_give ·
  staff_sell · approved · sale · restore · other · none`; the ORDER of the
  checks in `norm_decision` is the rule) and who paid (the sheet's `who paid`
  column; blank = «not stated», never derived from the blamed name).
  `decision_raw` keeps what was typed. The sheet's `category 2` regrouping is
  not read: it is `#N/A` for a fifth of the money.
- **Not read**: the product hierarchy lookups (`#N/A` on a third of the rows),
  «Ответственный руководитель», «Статус принятой меры» and «комментарии»
  (empty on every row), the manager and territory manager of a shop.

### An unusual quantity is MARKED, never corrected

Quantities are typed with a decimal comma, and a few rows lost it: «6219 кг»
of eclairs on 19 Oct 2026 where a record of that product is usually two
kilograms — 585 mln so'm on one row. Read on 2026-12-04: 585 records (1.1 %)
carried 7.5 of the 18.4 bn priced so'm; in October 2026, 104 records carried
70 % of the month. Whether each is a typo or a real batch is the sheet owner's
to say, so:

- `mark_unusual` sets `usual_qty` — the MEDIAN quantity over every record of
  the same product in the same unit, stated only from 5 records on — and
  `unusual` when a quantity is `UNUSUAL_FACTOR` (100) times it or more;
- **every total still counts those rows**; the page states their money beside
  the total (the fourth tile, the hatched part of each day's bar, «without
  unusual quantities — X» under the headline) so the reader sees how much of a
  period rests on rows somebody should look at;
- a fix is made in the SHEET; the next read brings it.

### The page (`pages/Brak.jsx`, `components/brak/*`, `pages/brakText.js`)

The idea, kept from the design: **money first, the largest records first** —
the count sits in hundreds of small records (a dropped piece), the money in a
handful, so a total alone says nothing about where to look. Every figure hands
off to the register filtered to its rows.

- The two views over one toolbar row: the period, the filters (direction,
  brigadir → cell, cause, decision, who paid), the read-state line, «how is it
  counted?», Excel and (for `page.admin.brak`) «read the sheet now».
- **With no dates asked, the page opens on the month of the newest record the
  sheet has PRICED** (`routers/brak._window`), up to the newest record of that
  month — the sheet's price column lags the form by weeks, and the current
  month would open on «0 so'm, N not priced».
- «Tahlil» (`GET /api/brak/summary`, `services/brak.build`): four tiles — the
  cost with thirteen months behind it and the change on the period before
  (`prev_period`: the calendar month before a whole month, else the same
  number of days), what was done with the product, who paid, and the records
  to check; then the eight largest records with each product's usual quantity,
  the causes (by money or by count), the days, the cells and products, and
  brigadir × cause (the tint is the cause's share of that brigadir's own
  total).
- «Ro'yxat» (`GET /api/brak/records`): the register, **paged, searched and
  sorted on the server** (50 a page; it is tens of thousands of rows), its
  columns behind the picker; a row opens the record. `POST
  /api/brak/export.xlsx` writes every row the filters leave, in the picker's
  columns and the reader's words (the page sends both), handed over like every
  export (`xlsx_delivery.deliver_xlsx`: the file to a browser, a bot message
  inside Telegram). The whole sheet (~56 000 rows) takes about ten seconds.
- The record dialog opens from the row the list already holds; a sheet read
  landing closes it (the ids are new).
- Tests: `tests/test_brak.py` (the cells), `test_brak_service.py` (the
  figures, the sheet reader on a fake worksheet, a whole read on SQLite),
  `test_brak_api.py` (the endpoints as the page calls them).
- Nothing here writes to the sheet, and the page has no edit.
- **«Hisobotlar» reads the headline** (2026-12-08, `docs/reports-and-ontime.md`
  «the cost of defects»): `brak.totals` is the page's `_span` over `_daily`
  with no filter but the period, narrowed for a narrowed report to the cells of
  its units (`brak.cells_of`). The report's link opens the page with `from` ·
  `to` · `cell` (`brakLink`), read once on «Tahlil» and dropped from the
  address bar.
