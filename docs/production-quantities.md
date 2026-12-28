# ПЛАН, ФАКТ, people and the SAP file

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## «Bugungi fakt» ШТАТКА is Verifix's (`/production` → «Odamlar soni»)

From **2026-10-05** (the operator: «should not be editable anymore … take from
Verifix automatically») the ШТАТКА column of the «Bugungi fakt» card is READ,
never typed: per work centre (and per group) the people the day's saved
ATTENDANCE — what «Davomat» reads from Verifix — places in that centre's cells.

- **`production._verifix_staffing` is THE figure**, attached by
  `_build_dashboard` as `work_centers[].verifix_hc` / `groups[].verifix_hc` plus
  `verifix: {read, hc, unplaced}`. The unit's own attendance rows (manager +
  date) filtered by `idle_source._counted_hc` — the загрузка's `verifix_hc`
  rule: direct roles (Кондитер…, Фасовщик, Заготовитель, blank title) who came,
  never the brigadir, `hc_weight` summed — on the cell their `verifix_code`
  names (THIS unit's cells, codes met by `norm_code`; a lettered cell is its
  group's).
- **«—» is never 0**: an unread day (no attendance row for the unit-day), a
  centre no cell stands at, an orphan letter. A note under the card says which
  source and, unread, when it appears; `unplaced` (counted in the загрузка but
  in no cell of the page's centres) is named there too.
- **It moves NO number.** The engine's W is still the configured roster or the
  day's штатка pin; the tab's Save sends that pin back exactly as stored (null
  would DELETE it), so a pin set on the «Команды» card's pencil survives. That
  pencil still edits the pin — retiring it is a separate decision.
- Not the live read: the minute-by-minute Verifix read does not reach this
  card until a day is copied, so a running day reads «—» until it is saved. **On a live
  day (`live_day.LIVE_FROM`) the source is the brigadir's close**
  (`production._live_source`): the note says the figures appear once the day is
  closed on «Verifix to'g'irlash», and after the close it names the copy (kind
  «live», its time and who closed) — never a «Davomat» read, which that tab
  refuses for a live day; the proof dialog marks every row Verifix's.
- **Every number PROVES itself** (same day — «we are not sure it comes from
  Verifix»). The card names its source under the table — `verifix.reads` /
  `saved_at` / `saved_by` (`production._staffing_sources`: the «Davomat» read
  each of the unit's cells came from — `attendance_batch_cells.upload_id` →
  `attendance_upload_files.source`, «verifix» or an Excel file — with its
  Tashkent time and who pressed it; a read not yet SAVED says so). A tap on a
  number opens `components/production/StaffingProofModal.jsx` over
  `GET /api/production/staffing-proof` (work centre [+ group], day, unit; a
  leader only for their own cells): every attendance row of those cells,
  counted ones first — they add up to the number by construction, one filter —
  each with the read that supplied it (Verifix · Excel · edited by an admin ·
  added by hand, off the batch row of the same worker), and the rest folded
  under «Hisobga kirmaganlar» with the reason (brigadir · 0 hours · job not
  counted · no name). Read-only; nothing stored.

## ПЛАН/ФАКТ are TYPED; the SAP file has columns of its own (`pp_calc.TYPED_ONLY_FROM`, 2026-11-05)

The operator (2026-11-04): «when SAP files get uploaded, Plan and Fakt columns
should not get numbers from SAP files. Instead, create another Plan and Fakt
columns which do that». Asked, they chose: every figure counts the TYPED numbers
only, and the SAP columns fill only for units on SAP auto-fill (today's reach).

- **`pp_calc.TYPED_ONLY_FROM` (2026-11-05) + `sap_counts(day)` are THE floor**
  — a constant with no override, never moved later. From that shift-day a
  line's ПЛАН/ФАКТ is its own typed value (`pp_line_daily`), else the group's
  typed value (`pp_daily.*_override`, legacy), else **0**. The SAP snapshot
  (`pp_daily.plan_qty` / `actual_qty`) answers for NO line. Days before the
  floor read exactly as they did (snapshot as step 3, gated by `takes_sap`).
- **One gate, every figure.** `compute_dashboard(typed_only=…)` (the Positions
  table, its KPI cards, Вып %, minutes, ЛЮДИ, the ABC workbook, the leader
  checks #1/#9, the shift report's completion) and `_line_minutes` (which gates
  every line on a typed-only date — `line_minutes`, `line_minutes_by_group`,
  `line_facts`: the загрузка, `/zagruzka-cell`, `/live`, Plan bajarish, Plan
  Prognoz, «Liderlar KPI», «Hisobotlar», the «Odam soni» plan lock). No reader
  re-spells the date test. **Consequence to know**: from 5 Nov a unit whose
  brigadir types nothing has no plan minutes — its загрузка, Plan bajarish and
  checks #1/#9 read blank / fail until the lines are typed.
- **An upload from the floor writes the snapshot and nothing else**
  (`production._ingest_for_manager`): it never clears a group override, never
  deletes or clears a `pp_line_daily` row; mode «both» restates the day's
  snapshot (pairs the file dropped read 0, a row left with neither a snapshot
  nor a typed value is deleted). Before the floor it still replaces the day as
  it always did. `_backfill_manager` (the catalog import) goes through it, so it
  keeps typed values from the floor too. `auto_check_timing` lists no SAP upload
  for a typed-only day (it moves no ФАКТ).
- **The «SAP» columns** — «SAP reja» / «SAP fakt» (ru «План SAP» / «Факт SAP»),
  right after ФАКТ on «Pozitsiyalar»: each row's `sap_plan_qty` /
  `sap_actual_qty`, the stored snapshot for its SAP code at its Команда (the
  фаза join's own key — lines of one SKU at one Команда show the same number),
  read-only, muted, «—» for a code-less line or a pair the file has no row for. (Exception: a phase-split pair's line naming a shifted step reads that step — every PF line at A1231, see «At team A1231 a product's PF step counts a day early».)
  Shown on every day, sortable, in the ColumnsPicker, in the workbook (inserted
  after ПЛАН). Filled by whoever the upload reaches — unchanged: the unit's
  «SAP avto-to'ldirish» switch and an upload's own target picker.
  **ADMINS, SHIFT-MANAGERS, BRIGADIRS and LEADERS only** (the operator: «only visible to
  admin for now» on 2026-11-04, shift managers added 2026-11-06, brigadirs —
  role `supervisor` — 2026-12-03, «show it just for brigadirs»; **leaders —
  2026-12-12**, «show things in the workload file for all leaders for their
  team and products»: a leader's rows are already cut to their own team's
  lines, so they see SAP reja / SAP fakt and the two SAP cards for those):
  `GET
  /api/production/dashboard` drops `sap_plan_qty` / `sap_actual_qty` from every
  row for any other role, and the page lists both in `absentCols` for anybody
  else (not drawn, not in the picker, not in the workbook). ONE list on each
  side — `production.SAP_ROLES` and the page's `SAP_ROLES` — gates the columns
  and the two SAP cards below; opening them to another role is those two lists.
  Known gap: the three write doors that answer with the dashboard
  (`/api/production/override`, `/wc-override`, `/staffing`) return it
  unstripped; the page never reads those answers (it re-fetches).
  **A SAP number that differs is RED and names the gap** (the operator, same
  day): `sapGap` in Production.jsx = SAP − the ПЛАН/ФАКТ the row shows, printed
  «120 (+20)» on the cell's one line in `--status-bad`, both numbers in the
  tooltip, bold red in the workbook. A blank on either side counts as 0 (the
  operator, 2026-11-05: an untyped ПЛАН beside a SAP plan is red «3 000
  (+3 000)», and a typed ПЛАН where SAP has none is red «— (−500)»). Never on
  a line with no SAP code, or on a unit-day the file reached with no SAP number
  at all (`sapReached` — a manual unit, or a day not uploaded yet).
- **Two KPI cards read the SAP columns** (2026-11-06, the operator): «Вып % ·
  SAP» beside «Вып %» and «Ср. загруженность · SAP» beside «Ср.
  загруженность», for ADMINS, SHIFT-MANAGERS, BRIGADIRS and LEADERS (`production.SAP_ROLES`, the
  columns' own list — the totals are stripped from the dashboard for every
  other role, and the page draws the cards for the same two). `pp_calc.compute_dashboard` adds
  `sap_plan_labor` / `sap_actual_labor` (Σ over lines with a Трудоемкость of
  its own × the row's «SAP» number ÷ 60 — the numbers on screen, so a shared
  SKU · Команда counts once per line, auto-fill switch not consulted),
  `sap_completion` (fact ÷ plan minutes, None without SAP plan minutes) and
  `sap_avg_load` (SAP plan minutes ÷ (ΣN × shift minutes), the page's own
  typed ΣN). A unit-day no row carries a SAP number for reads «—» on both
  (the page's `sapReached`). Nothing else reads them. They sit on a line of
  their own under the five tiles (the operator, same day: «could be below»),
  each under its twin — a five-track grid from 50rem of column width, where
  the row above stops wrapping; below that the pair wraps like that row.
- **On a typed-only day** (`dashboard.typed_only`): an untyped ПЛАН/ФАКТ prints
  «—» (it counts 0) with a hint naming the SAP columns; the «Manba» column and
  the per-line SAP switch (row editor, create form, bulk bar) are not drawn —
  the file fills ПЛАН/ФАКТ on no line, so they answer nothing. `absentCols` in
  Production.jsx is the one list of columns a view does not draw (with
  «Guruh»), and the picker keeps the reader's choice for them. The admin
  upload's «manual units picked — typed values will be replaced» warning shows
  only for a date before the floor (`utils/typedOnly.js`, the client twin).
- Nothing stored moved: no snapshot, typed value or catalog flag was rewritten,
  and `pp_products.auto_fill` / `PPManagerSetting.auto_fill` keep their columns
  (the per-line one now matters only for days before the floor).

## A ПЛАН belongs to ONE catalog line (`pp_line_daily`)

From **2026-09-03** a hand-typed ПЛАН or ФАКТ on `/production` belongs to the
**catalog line** it was typed on, not to every line that shares its SAP code.

`pp_products` is documented as "one row per (brigadir, SAP code, work center,
operation)" — the same SAP code at one Команда appears several times, each a
distinct operation with its own Трудоемкость. `pp_daily` was keyed one level
coarser, by (brigadir, date, SAP code, work centre), so those lines were not
merely linked: **they were the same database row**. Typing 17 on one moved every
other line in the group. **118 groups hold 313 of the platform's 2,158 lines**,
so this was ~15% of the catalog, not an edge case.

- **`pp_line_daily` is an OVERLAY, and that is the whole safety argument.**
  `pp_daily` is untouched — no new column, no widened key, no data migration and
  no re-ingest, so nothing that already worked could be re-keyed into silence. A
  line resolves its quantity in three steps, and the last two are exactly what
  the platform already answered: **its own override → the group's legacy shared
  override (`pp_daily.*_override`) → the SAP snapshot (`pp_daily.*_qty`)**. The
  fallback is TOTAL: no combination of catalog state and stored rows resolves to
  "nothing", which is the one answer a quantity must never have. A unit that
  never touches the feature reads byte-for-byte what it read before.
- **`pp_calc.line_keys` is THE identity of a line, and it is CONTENT, not a
  position.** A PPProduct id cannot be used — `import_catalog` DELETES and
  re-creates every row, so ids do not survive — and a RANK cannot either, which
  is the trap v4.31.1 fell into for the few minutes it was live. Insert one
  operation into the middle of a group in the ABC sheet, delete one, or retype a
  line's SAP code, and every rank below it shifts: a quantity typed for «Замес»
  silently becomes «Выпечка»'s number, on every historical date at once. **A
  wrong number on the wrong operation is worse than no number.** So the key is
  the line's own name and Трудоемкость (`name|labor#n`), which travel with it
  wherever the sheet moves it. The `#n` suffix separates lines identical in
  BOTH — 3 of the 118 groups — which is the smallest set position can be left
  responsible for. Editing a line's name or its Трудоемкость re-points what it
  tracks, the caveat `daily_key` already carries for renaming a code-less line;
  the value is never moved to a NEIGHBOUR, and who did the moving decides where
  it goes — see the next entry.
- **A catalog EDIT carries the typed values with the line; a catalog IMPORT
  cannot.** `production._carry_manual_quantities`, run inside `PUT
  /admin/production/catalog/{id}`. All four of SAP code · name · Команда ·
  Трудоемкость are part of what a line's quantities are keyed by, so editing
  one used to re-point the reader onto a key with nothing under it: **a number
  somebody typed read 0 on every date at once**, closed and signed-off days
  included, with nothing on screen saying so. An EDIT is the one caller that
  can move a value honestly — one row, one id, its fields before and after —
  which is precisely what an IMPORT cannot do, since matching re-created rows up
  by position is the mis-attribution `line_keys` exists to prevent. So the carry
  lives on the endpoint and `import_catalog` keeps the documented revert.
  - **Only what a PERSON typed travels.** `pp_line_daily` always (those are the
    line's own numbers and nobody else's); `pp_daily.*_override` only where the
    line was ALONE in its old group, and onto the line's own per-line row rather
    than onto the destination group. So no row anybody left alone changes value:
    a shared number with siblings still under it is never moved, and a carried
    one lands a level BELOW what the destination's siblings read.
  - **The line's NEW key is re-joined from the stored file, so it never reads 0
    waiting for a re-upload** (from the day the edit counts on only, since
    2026-09-24 — see «A catalog edit counts FROM NOW ON») — `production._rejoin_lines`, run by all three
    catalog writers (create, single edit, bulk) whenever a line gains or moves a
    SAP key. The join that produces ПЛАН/ФАКТ used to run at UPLOAD time and
    nowhere else, against the catalog as it stood then, so a line added or
    re-pointed afterwards matched nothing when the file landed and read **0 on
    every stored date** — while the raw Фаза tab plainly showed the row it should
    have matched, and `pp_calc` renders a missing snapshot row as 0, which is
    indistinguishable from a day that produced nothing. Re-uploading each date's
    file was the only way back and nothing said so. It is bounded three ways and
    is deliberately NOT `_backfill_manager` (the catalog IMPORT's tool, which
    rebuilds every date from scratch): it writes ONLY the moved keys, never
    DELETES a date, and **never clears an override** — an upload does, because a
    file restating a day outranks a number typed against the old figure, but
    nothing is restated here and `_carry_manual_quantities` may have just carried
    a typed value onto this very line, so the snapshot is filled UNDERNEATH it
    and no number on screen moves until that override is removed. A unit with
    auto-fill switched off is skipped, the rule `_backfill_manager` already
    applies. It writes into days already closed and reported — the same reach the
    upload and the import backfill already have — so `filled` rides on all three
    responses and the page SAYS how much was filled; a silent write into the past
    is the one outcome this must not have. `_unit_sap_scope` + `_scoped_faza` are
    the one spelling of the unit's half of the join, shared with the upload
    fan-out, because two would let a line be filled through one door and not the
    other.
  - **The SAP snapshot (`plan_qty` / `actual_qty`) stays where the file put
    it.** It is not the line's property but a record of what the фаза export
    said about one (code, work centre) pair on one date, and
    `_ingest_for_manager` rebuilds it from the file on the next upload of that
    date — so a moved snapshot is a number that quietly vanishes again later.
    **Consequence to know:** a line sent to another Команда keeps every figure
    anybody typed and reads the new Команда's SAP figures for the rest, which is
    what the file actually says.
  - Sources are deleted and flushed BEFORE any destination is written, because
    an edit can SHUFFLE keys as well as move one: renaming a line onto another
    line's name and Трудоемкость re-ranks the `#n` suffix separating them, so
    one line's destination is the other's source, and writing first would hit
    `uq_pp_line_daily_key`. A row already at a destination can only be an orphan
    of an earlier edit (no two live lines share a `line_key`), so the moving
    line's own number wins; a value it does not carry blanks nothing.
  - The count rides the action log as `carried_values`, so «why did this number
    move» is answerable from «Jurnal» rather than from memory.
- **Several positions are edited at once from the «Позиции» table itself** —
  checkbox column → sticky bulk bar → one modal, `PUT
  /admin/production/catalog/bulk` (admin only, `_CATALOG_BULK_MAX` 500).
  - **Exactly two fields: Команда and Трудоемкость.** They are the only ones
    that can mean the same thing on many rows. **SAP code and name are
    deliberately absent** — each identifies ONE line, so setting them on twenty
    rows only produces twenty lines the register cannot tell apart — and `op` is
    out for a subtler reason: on the single-row form a blank box CLEARS the фаза
    pin, while here blank has to mean «leave every row alone», so one control
    would carry two opposite meanings on two screens. A blank field changes
    nothing on any row, and the modal says so under each control.
  - **The SELECTION is the scope, never the filter** (the `ShiftTimes` /
    `Factories` model). A tick survives a filter change — the rows an operator
    must leave alone are exactly the ones a filter cannot express — so the bar
    states how many picks the current filter HIDES rather than letting «12
    selected» stand over 3 rows on screen. «Select all» unions the visible rows
    and unticking removes only those: a header checkbox must not throw away
    picks made under another filter. Kept in memory, and cleared when the
    brigadir changes — the catalog belongs to one unit, the endpoint refuses a
    mixed-unit batch, and a pick carried across would aim at rows nobody can
    see.
  - **The identity carry runs ONCE over the whole batch**, not per row.
    `line_keys` ranks its `#n` suffix over the whole catalog, so row two's
    identity depends on what row one just became and only a single
    before/after pass sees the finished shape — it is also what makes two lines
    SWAPPING Команда safe.
  - A row with no `id` (an unknown SKU the SAP file carries, with no PPProduct
    behind it) offers no checkbox: there is nothing to edit. The pick column is
    NOT in the `ColumnsPicker` — it is a control, not one of the day's facts, so
    it can never be hidden away from the bar that acts on it, and every
    `colSpan` on that table counts it (`colCount`).
  - Bulk DELETE was deliberately not built: the operator asked to change rows,
    and deleting catalog lines has no undo.
- **`pp_calc.line_minutes` is the second reader and exists so the rule has ONE
  spelling.** `/zagruzka-cell` sums **Σ over lines of labor·qty**, never
  (Σ labor)×one quantity — two operations may now carry two quantities, so the
  product cannot be factored out. Two spellings is how that page and the
  Positions table start reporting different minutes for one day.
- **The first per-line write EXPLODES the group's shared override onto every
  line, then clears it.** Without that step the edited line would show its new
  number while its neighbours silently fell back to the SAP figure — a reader
  would watch a number they never touched change on a row they never edited.
  Exploding first means every line keeps precisely what it was already showing,
  and only the edited one moves.
- **A caller that names no line sets EVERY line of the group** (`_set_whole_group`),
  and that is the only correct answer. A browser tab older than v4.32.0 knows
  nothing about lines, and writing `pp_daily.*_override` for it — the obvious
  reading of "keep the legacy path" — is silently wrong in BOTH directions,
  because the reader resolves per-line FIRST: on a line that already carries its
  own value the write is invisible, so the operator types a number, gets a 200
  and watches the cell spring back; and on the lines that do not, it lands on
  rows they never edited, which is the very bug this exists to remove. Writing
  every line reproduces exactly what such a tab means and expects to see — one
  figure for this position — and the shared level is cleared with it, so one
  level answers. This is what keeps the change MINOR rather than MAJOR.
- **A line the group does not have is a 400, never a silent insert.** `line_key`
  arrives over the wire; storing a row no reader can look up is the "control
  that reports success and writes nowhere" failure, which is the worst thing
  this endpoint could do. A `line_no` from a v4.31.1 tab is resolved through the
  catalog into a key rather than refused, so such a tab keeps editing the line
  it is pointing at.
- **Every first edit of a line on a day is an INSERT, so the write RETRIES once
  on `IntegrityError`.** ПЛАН and ФАКТ saved in one breath, or a re-send after a
  dropped connection, both miss the SELECT and both insert `uq_pp_line_daily_key`;
  the loser escaped as a 500 and the operator watched their number spring back
  out of the cell for no stated reason. Re-reading the winner's row is the answer
  `leader_tasks._sup_row` already gives to the same race.
- `startup.migrate_pp_line_daily_key` converted the ranks v4.31.1 stored into
  keys, in Python and losslessly, because a rank only means anything against the
  catalog it was written under. A row whose rank no longer existed was DELETED
  rather than guessed at. Changing what it does needs a NEW flag key.
- **A SAP upload resets a per-line value exactly as it resets a shared one** —
  mode `both` deletes the date's overlay rows with the snapshot, `plan`/`actual`
  null that one field for the keys the file restated. The closed-day lock
  (`idle_lock.require_open`) and the leader work-centre scope guard both write
  paths, unchanged.
- The cell says so before it is typed in: `plan_shared` / `actual_shared` +
  `group_size` ride on every row and the ПЛАН/ФАКТ cell carries
  `production.qty.shared` — «shared by N lines of this SAP code» — which goes
  the moment the line has a value of its own.

### What one day's SAP file actually says (`pp_calc.faza_quantities`)

From **2026-09-03** (v4.33.0) the фаза fold is ONE function, and both figures are
folded **per ORDER** before they reach a (SKU, work centre) bucket. Before it,
the ingest added the order-level «Поставлено» once per фаза ROW and summed
«Кол-во операции» across operations that were the same units passing through
sequential steps, so a position whose order touched one Команда twice was
inflated on both sides.

- **ФАКТ is counted ONCE per order per work centre.** «Поставлено» is an
  order-header field; multiplying it by an order's operation count is
  indefensible under any reading. Verified on 2026-08-28: order 1743544
  delivered 102 and was stored as 204, 1743551 delivered 714 and was stored as
  1428.
- **ПЛАН collapses only where the operations PROVE they are the same units.**
  All the operations of one order at one work centre carrying the SAME quantity
  count once — on 2026-08-28 that held for 31 of the 58 multi-operation groups,
  and in **all 31** that single quantity equals the order's own «Кол-во заказа»
  while their sum never does. S00001104 at A2733 is the case that started this:
  op 0020 «Замес» 120 and op 0040 «# ПФ Эклер» 120 are one batch of 120 eclairs
  mixed and then finished, stored as 240.
- **Where the quantities DIFFER the sum is kept, unchanged, and that is
  deliberate.** Those 27 groups are one batch measured in two units — «ПФ Чизкейк
  песочка» 21000 (grams of dough) beside «# ПФ Чизкейк» 840 (cheesecakes) — and
  in none of them does the sum or any single operation match the order quantity.
  No scalar can describe them; only attributing each operation to its own catalog
  line can, and no line on the platform names its operation yet. **Never make
  this function guess** — substituting a different wrong number for the existing
  one is worse than leaving a known one in place.
- **Consequence to know: past ПЛАН and ФАКТ moved.** These are STORED numbers, so
  unlike a derived figure they do not re-read themselves, and
  `startup.backfill_pp_actual_from_deliv` had written the same defect into
  history. `startup.correct_pp_double_counted_days` (flag
  `pp_faza_per_order_fold_2026_09_03_v1` — changing it needs a NEW key) replays
  every stored date through the same function: **435 ПЛАН and 580 ФАКТ figures
  across 48 days**, all downward bar one float-representation no-op, out of
  38,514 rows. It never touches a `*_override` (the operator's own numbers), and
  never creates or deletes a row, so a day's set of positions is exactly what it
  was.

### Which DAY a position counts on (`pp_calc.DUE_DAY_FROM`)

> **The due day is col K, not col J (2026-11-28, v4.693.0).** In the заголовок
> export col J is «СрокНачала/Базис» — the order's START — and col K is
> «БазисСрокКонца», its FINISH (the operator confirmed both). `pp_parser`
> read J, so an order looked due a day before its own work: Торт Барби 1848517
> (J 27.11, work 28.11) landed on 27.11, already filled, i.e. on no day; and
> Talipova's F00001225 on 28.11 read order 1848463 (1560, J 28.11) instead of
> 1847379 (1200, K 28.11). The column is now found by its HEADER («срок» +
> «конц»), `ZG_DATE` = 11 (K) when no header names it; a blank finish keeps the
> operation's own date. For a few hours that day (v4.692.0) the due-day rule was
> switched off instead (`OWN_DAY_FROM`, «put the file's rows on the file's day»)
> and 27–28.11 re-stated from the stored files
> (`startup.own_day_refill_nov27_28`); that was taken back once the cause was
> found. **Consequence to know**: every day from 17.09 to 28.11 was keyed by the
> START date; stored days do not re-read themselves, and the stored заголовок
> rows carry J, so a day is corrected only by uploading its files again.
>
> **27.11 and 28.11 re-dated without a re-upload (2026-11-28, one-shot `services/zaga_k_nov27_28.py`).** The col K dates of the operator's «zaga 2711» / «zaga 2811» files are embedded in the module; the stored zaga rows of those two days get them (row index 6) and both days are re-ingested, SAP columns only. Talipova's F00001225 on 28.11: 1,560 → 1,200. Earlier days still carry col J until their files are uploaded again.
>
> **Some products count by each OPERATION's own day (2026-11-29, `pp_parser.OP_DAY_SKUS`).** The operator: «every product works differently». A product in that set gets NO due day from the заголовок, so `pp_calc.ops_for_day` counts each of its фаза operations on its own date (col H). Today only Сан-Себастьян чизкейк **F00000548**, made over two days — 28.11: A2751 4,200 (order 1848472, step 0020) and A1464 / A1461 2,100 (order 1847389, steps 0040 / 0060), exactly the brigadir's plan. Every other product keeps the finish day (Talipova's F00001225 stays 1,200 on 28.11). A new product is one more code in the set. (ПФ-ГП Мини тарталетка S00001436 was added on 2026-12-05 as v4.778.0 and taken out the same day in v4.778.1: the operator wants 5.12 to read order 1856082's 1,260 — started 4.12, finishing 5.12 — i.e. the finish-day rule.) (v4.698.0 had dated it by the order's START, col J — 4,200 landed right but 1847389's steps went to 27.11; v4.699.0 replaced that. The stored 25–29.11 rows of F00000548 were re-done once, `services/zaga_opday_nov29.py`.)

> **A step dated a day nobody uploaded is no longer lost (2026-11-30, `upload_phase`'s gap fill).** A фаза slice keeps only the operations dated its own day, and a position counts on the day its order finishes — so on 30.11 Talipova's F00001225 had «SAP reja» «—» on A1461: order 1849635 (1,800, due 30.11) did that step «on» Sunday 29.11, no 29.11 file was uploaded, and the 30.11 file's copy of it was cut away. An upload now also stores its operations dated an EARLIER day of the window (`_SLICE_BACK`) that has NO фаза of its own, as that day's slice. A day with its own file is never touched; a real file for it, uploaded later, replaces the fill. Nothing reaches backwards: the earlier day is not re-ingested, only read by the days that pool it. The 30.11 file, uploaded before the fix, was mended once by `services/faza_gap_nov29.py`: its 233 steps dated 29.11 filed as 29.11's slice and 30.11 re-ingested (SAP columns only).

> **…and a step re-dated onto a day that HAS its file is not lost either (2026-12-04, `_merge_earlier_slices`).** On 4.12 Talipova's F00001225 read «SAP reja» «— (−1 320)» on A1461: order 1854450 (1,320, due 4.12) had that step dated 4.12 or later when the 3.12 file was exported, and SAP re-dated it to 3.12 by the time the 4.12 file came. 3.12 had its own slice, so the fill above skipped it, and the 4.12 slice cut it away. Now an upload APPENDS to an earlier day's stored slice every step it dates that day which no plant-wide slice of the window holds yet, keyed by (order, operation) — a stored step is never rewritten or added twice (a day with only legacy per-brigadir crops is still left alone). Forwards too: a step the file dates LATER than the upload day, of an order finishing ON that day, is counted by that day's ingest straight from the file (`faza_later`) and stored on no later date — the later date's own file fills it. So a position reads its order's FINISH day whatever date SAP gives each step. 4.12 is mended by uploading the same «faza 0412» / «zaga 0412» files again (checked with them: A1461 → 1,320).

> **A step can count a fixed number of days before its order's finish (2026-12-04, `pp_calc.STEP_DAY_SHIFT` / `step_day`).** The operator: «A2751 does the plan for 1225 yesterday and A1461 does it today». F00001225 is baked at A2751 the day BEFORE the order finishes and finished at A1461 on the day — order 1856090 (1,800, due 5.12) is A2751's plan on 4.12 and A1461's on 5.12; 1854450 (1,320, due 4.12) is A2751's on 3.12 and A1461's on 4.12. A fixed offset from the finish day, never SAP's step date (it moves). Keyed by (SKU, work centre): today only `("F00001225", "A2751"): -1`; other products at A2751 keep the finish day (the 4.12 file shows several cakes — Кекс Апельсиновый F00001411, Кекс Яблочный F00000303, … — also dated the day before at A2751, not asked). `ops_for_day` applies it (it now takes `order_sku`; a stored op carries its `sku`). Counts from the next upload; a stored day changes only when ingested again — 4.12 by re-uploading its files (checked: A2751 1,800, A1461 1,320).

> **At team A1231 a product's PF step counts a day early, and each line reads its own step (2026-12-07, `pp_calc.SPLIT_WCS`, Artikova Masuda's unit).** The operator, first for ПФ-ГП Мини тарталетка **S00001436** alone (v4.789.0): «the phase 0040 for today should be 1260 and for the phase 0060 the yesterday's 0040's plan»; the same morning for every product of the team: «for PF today's plan and for GP yesterday's PF's plan … only for A1231». A product A1231 makes in **two (or more) steps** — seen among the operations of the day's window (`_split_steps`; a product it makes in ONE step keeps the finish day) — counts every step but its LAST (the П/ф, e.g. 0040) the day BEFORE its order finishes, and the last (the Г/П, e.g. 0060) on the finish day. Order 859357 (1,260; 0040 dated 7.12, 0060 dated 8.12) is the **0040 line's** «SAP reja» on 7.12 and the **0060 line's** on 8.12; on 7.12 the 0060 line reads the order finishing that day (700 — yesterday's 0040). A line naming both steps («0040 / 0060») or none reads the finish-day number, like the GP line (the operator, asked); a PF line on a day with no PF order reads 0. **Which step a line is comes from its «Faza» (its pinned `op`) alone** — a PF line pinned to the GP step (Орешек п/ф F00000751 was pinned 0060 on 7.12) reads the GP number. How: `ops_for_day` tags the operations of such a product (`split` = its steps, `early`) and moves an early one a day back; `faza_quantities(rows, day)` keeps an early step out of the pair's snapshot (which stays the last step — never the two orders summed) and folds it per step into `pp_daily.sap_by_op` (`{"0040": {plan_qty, actual_qty}}`, every early step a key, additive JSONB, `startup.add_pp_daily_by_op`); `pp_calc.line_sap` hands a line whose «Faza» is a key there its own numbers, and a row stored before the split (`sap_by_op` NULL) reads as it did. The stored ops now carry their step (`_load_slices`), `_scoped_faza` passes it and the tag. **The SAP columns only** — typed ПЛАН/ФАКТ do not move, and `services/sap_qty` (a unit whose ПЛАН IS the file's) still reads the pair's snapshot, so switching this unit to it would give its PF lines the GP number. Counts from `STEP_OP_FROM` = 7.12 (an earlier day never splits); every A1231 pair of the unit was re-joined from 7.12 once from the stored files (`startup.sap_phase_split_artikova`, flag `oneshot:sap_phase_split_a1231_dec07`, `_rejoin_lines(force=True)` — the unit is filled by named uploads). Another team is one more code in `SPLIT_WCS`.

> **…and a product with ONE step at A1231 counts it on its own SAP date (2026-12-09, `pp_calc.LONE_STEP_FROM`).** Тарт Ореховый F00002564 makes only its PF — 0040 «Оформление» — at A1231 (its GP steps at A1464 / A1462), so the PF / GP split, which reads products with two steps there, never saw it and its line read the order finishing that day: 9.12 showed «SAP reja» **30** (order 1860349, its 0040 on 8.12) where the PF made on 9.12 is order 1861553's **10** (finishing 10.12). The operator: «make this correct for phase 0040». At a `SPLIT_WCS` team a product's lone step is read TWICE (`ops_for_day`'s `lone`): on the date SAP gives it as that step's own figure (`by_op`, the line pinned to the step), and on its order's finish day as the pair's figure (every other line — handed to `faza_quantities` with no step, the copy tagged `pair`). The same afternoon the operator: «for 0060 phase for today should 30 — yesterday's 0040's plan»: F00002564's 0060 «GP» line at A1231 reads 30 on 9.12 and today's 10 becomes tomorrow's GP. A product with two steps there keeps the split. 9.12 on was restated once at A1231 for every unit with a line there (`startup.a1231_lone_own_date`). **A step SAP plans 0 of is no step** (`pp_calc._steps_at`, the same day): order 1855786 (4.12) carried a 0030 «Оформление» of 0 at A1231 beside F00002564's 0040, which made it a PF / GP pair in every window holding 4.12 and left the line at 30 after the first restate (flag `…_dec09`); it was run again as `oneshot:a1231_lone_step_own_date_dec09b`, and as `…_dec09c` once the lone step split, and as `…_dec09d` after `…_dec09c` dropped S00001437's row at A1231 (its pair 0, its 0040 — order 1861637, 240 — held only in `sap_by_op`): a restate keeps a row any step figure is on (`startup._sap_row_empty`). The upload itself never dropped such a row.

> **At Suvonov Elshod's teams a step counts on its OWN date (2026-12-08, `pp_calc.OWN_DATE_WCS` / `own_date`).** The operator, on F00001139 reading 864 in «SAP reja» against a typed 432: «put plan where actually it should be, if it's 8 then 8th plan». In the 8.12 file the cake had two orders of 432, both finishing 8.12: **1858862** did its A1421 · A1451 · A1435 · A1436 steps on 7.12 and only its last (0140, A1431) on 8.12; **1860816** did every step on 8.12. Read by the finish day, every team got both orders — 864. At **A1431 · A1432 · A1433 · A1434 · A1435 · A1436** (Suvonov's alone — no other unit's catalog names them, checked that day) `ops_for_day` now ignores the finish day and files a step under the «Дата» SAP gives it, so on 8.12 A1435 and A1436 read 432 and A1431 864 (both orders' last step really is there that day). Other teams — A1421 (Erkanboyev's), A1451 — keep the finish day. «Поставлено» still rides with each kept step (`faza_quantities`). **The SAP columns only** — typed ПЛАН/ФАКТ do not move. Counts from `OWN_DATE_FROM` = 8.12; 8.12 itself was re-read once from the stored file for those teams, a pair with no step dated the 8th reading 0 (`startup.sap_own_date_suvonov`, flag `oneshot:sap_own_date_suvonov_dec08`, the changed pairs kept in its value). Another team is one more code in `OWN_DATE_WCS`.

> **…by the order's START day (the same morning).** A1431 still read 864: both orders' LAST step (0140) is dated 8.12 there — 1858862's ending yesterday's order, already delivered. The operator: «it should be 432». So at those teams a step counts on the day its **order started** — the earliest «Дата» among that order's steps in hand (the window's slices, any team; `ops_for_day`'s `started`), its own date only when nothing earlier is in hand; the upload hands its later-dated steps the file's own start days (`starts`). 1858862 started 7.12 → every step of it is the 7th's; 1860816 started 8.12 → A1431, A1435 and A1436 each read 432 on the 8th. The 8th re-read once more (`startup.sap_start_day_suvonov`, flag `oneshot:sap_start_day_suvonov_dec08`).

> **…the start counted at HIS teams only (the same morning).** Read over every team, Торт Барби F00001909 fell to 0 on 8.12: order 1860797 (162) began with 0020 at A2682 (another unit) on 7.12 while every step at Suvonov's teams is dated 8.12 — «it should be 162». So `started` (and the upload's `starts`) look only at steps at `OWN_DATE_WCS`: an order «started» the day its first step at his teams is dated. 1860797 → 8.12 (162 at A1431, A1435, A1436); 1858862 (F00001139) → 7.12, still out of the 8th. Re-read once more (`startup.sap_start_here_suvonov`, flag `oneshot:sap_start_here_suvonov_dec08`).

> **A2731's steps count on their OWN SAP date (2026-12-08, `pp_calc.STEP_DATE_WCS`).** On 8.12 S00001437's 0020 line at A2731 read «SAP reja» 480 (+480) while its supervisor said «there is no plan for today for that product», and F00002080 Муравейник П/Ф read **49,500** — orders 1858244 (22,500, its 0020 on **6.12**) and 1859393 (27,000, 0020 on 7.12), both finishing 8.12 — where the base A2731 baked on 8.12 is order 1860347's **16,200** (finishing 9.12). The operator: «look at this phase at every time it should take like this», «take plan only for today». A2731 («приготов. пф мел.изд. корж») bakes ahead of the finish by one day or two, so no fixed offset fits: every step at A2731 counts on the date SAP gives THAT step (col H), whatever day its order finishes; the product's later steps at other teams keep their own rule (F00002080's 0040 at A1232 and 0060 at A1871 stay on the finish day). Read in `ops_for_day` (`step_date`), beside the other session's `OWN_DATE_WCS` (Suvonov's teams — the order's START day, a different rule). The first answer that morning, v4.803.0 `WC_STEP_SHIFT` («0020 one day before the finish»), was replaced the same day: it missed 1858244's two-day gap and skipped any product with a second step there (F00002080's 0010 «Тесто пишириш», qty 0). Counts from `STEP_DATE_FROM` = 8.12; 8.12 on was restated once from the stored files for every unit the uploads had reached at A2731 (`startup.a2731_base_day_before`, flag `oneshot:a2731_own_date_dec08`: the A2731 snapshot zeroed, re-joined, a row left empty and untyped dropped). It moves the SAP columns, and ПЛАН/ФАКТ only for a unit that reads them from SAP (`sap_qty`). Another team is one more code. (Units: SAP's 0020 for F00002080 is in grams — read as kg from the same day, the record below.)

> **Конфитюр Малиновый F00000561 at A0081 counts on its step's own SAP date (2026-12-12, `pp_calc.STEP_DATE_PAIRS`).** Aripova Manzura's unit: order 1864831 (30 ШТ) has its 0020 at A0081 dated 12.12 and its 0040 there dated 13.12, the order finishing 13.12 — so «SAP reja» read nothing on 12.12, the day the team cooks it. The operator: «they are doing 30 for today and we have SAP plan for that». Each step now counts on its own date (0020 → 12.12, 0040 → 13.12), like F00002592 at A28910 the same day; 12.12 on was restated once (`startup.f561_a0081_own_date`, flag `oneshot:f00000561_a0081_own_date_dec12`).

> **…and the whole of A0081 counts on its ORDER's first step there, plan AND fakt (2026-12-12, `pp_calc.OWN_DATE_TEAMS`).** Within the hour the operator widened it: «do all changes for A0081 for SAP plan, and do the same for SAP actual too». Each step on its own date would have counted 1864831 twice — 30 on 12.12 (0020) and again on 13.12 (0040), its «Поставлено» with each. So A0081 joins Suvonov's rule (`OWN_DATE_WCS`): every step of an order at A0081 counts on the day its FIRST step at A0081 is dated — the plan once and the order's «Поставлено» («SAP fakt») on the same day. The start is read per team set (`own_group`: «S» for Suvonov's six, A0081 alone), so the `starts` the upload hands `ops_for_day` are keyed (order, group). On the 12.12 file it moved four products: F00000561 and F00002329 onto 12.12, F00002311 and one S00001836 order onto 11.12, where their first A0081 step is. The F00000561 entry in `STEP_DATE_PAIRS` was taken out (the team rule answers first). 12.12 on was restated once for every unit with a line at A0081 (`startup.a0081_own_date`, flag `oneshot:a0081_own_date_dec12`). «SAP fakt» is still the ORDER's «Поставлено» from the day's own заголовок — an order delivered after its day's last upload reads its delivery when that day is uploaded again. **On 2026-12-14 two later changes to A0081 were tried and REVERTED** — a Sunday first step counting on the Monday (v4.865.0) and each step on its own date (v4.866.0); the operator: «SAP plan was perfect but it changed to all incorrect now». A0081 reads by the order-start rule above; `startup.a0081_back_to_start` (flag `oneshot:a0081_back_to_order_start_dec14`) restated 12.12 on once more. **Those A0081 restates zeroed every A0081 row from 12.12 but re-joined only the pairs the catalog held ON 12.12**, so a line added later lost its stored figures — ПФ Конфи апельсинка мини S00001865 read nothing on 14.12, both its steps 4.64 kg on the «Faza» tab (production had no pp_daily row for it on 12–15 Dec). `startup.a0081_rejoin_every_line` (flag `oneshot:a0081_rejoin_every_line_dec14`) re-joins every A0081 pair any catalog of the unit held on any day from 12.12 on, deleting nothing. A restate that clears rows must re-join the pairs of EVERY day it clears, never one day's catalog. **…and F00000561 alone moves a Sunday start to the Monday (2026-12-14, `pp_calc.SUNDAY_TO_MONDAY`, from 13.12):** its order 1865782 (first A0081 step Sunday 13.12, 0040 Monday 14.12) read «—» on the 14th; the operator: «it should be 30». The team-wide Sunday rule had moved F00002329's Sunday order too and was reverted, so the exception is per (SKU, team). It reads 30 on 12.12, nothing on 13.12, 30 on 14.12. Its line was restated from 13.12 once (`startup.f561_sunday_to_monday`, flag `oneshot:f00000561_a0081_sunday_to_monday_dec14`).

> **A2751's steps count on their own SAP date too (2026-12-11, `pp_calc.STEP_DATE_TEAMS`).** Talipova Mamura's A2751 and A1461 make the same products — the operator: «A2751 will do today's plan and the team A1461 will do tomorrow this plan». A1461 read right (the finish day); A2751 read the orders finishing today, i.e. what it made yesterday (Вишневый кекс F00000297: «SAP reja» 50 beside a plan of 120). From 11.12 every step at A2751 counts on the date SAP gives it, like A2731; the product's steps at other teams keep their rule (it covers `STEP_DATE_PAIRS`' S00000182 and `STEP_DAY_SHIFT`'s F00001225 at A2751). `STEP_DATE_TEAMS` is team → first day, so another team is one entry with its own date. 11.12 on was restated once at A2751 from the stored files (`startup.a2751_own_date`, flag `oneshot:a2751_own_date_dec11`). The SAP columns only, and ПЛАН/ФАКТ only for a unit that reads them from SAP.

> **…and F00002329's two lines at A2751 read EACH ITS OWN STEP, never the total (2026-12-18, `pp_calc.OWN_STEP_PAIRS`, Talipova Mamura's unit).** Мадлен классический в упаковке is made at A2751 in two steps of two orders a day, both dated the same day: on 18.12 order 1872172's 0040 (30, finishing 19.12) and order 1870796's 0060 (40, finishing 18.12). By the team's own-date rule both count that day, and the pair read their SUM — 70 on the 0040 line «Madlen PF» and on the 0060 line «мадлен» alike (14.12: 50 + 30 = 80). The operator: «just put this plan looking to phases, not total». At a pair `OWN_STEP_PAIRS` names, `faza_quantities(rows, day)` ALSO folds the day's operations per step into `by_op` (stored as `pp_daily.sap_by_op`), every listed step a key — a step with no operation that day reads 0, never the total — and `line_sap` hands a line pinned to one step that step's figure: 18.12 reads 30 · 40. The pair's own total is unchanged (a line naming no step, or both, reads it); «SAP fakt» per step is its orders' «Поставлено». The SAP columns, and ПЛАН/ФАКТ only for a unit that reads them from SAP. From 14.12; 14.12 on was re-joined once for every unit holding the pair (`startup.f2329_a2751_own_steps`, flag `oneshot:f00002329_a2751_own_steps_dec18`). Another product is one more entry (SKU, team) → (first day, its steps).

> **…and Abdukarimov Sanjar's A28910 (2026-12-15, `STEP_DATE_TEAMS`).** Пирог творог вишня F00002591 at A28910 read «SAP reja» 1 120 on 15.12 while the day's «Faza» tab showed one row there, order 1868243's 0040 of 400: the other 720 was an order finishing 15.12 whose A28910 step SAP dated 14.12. The operator: «change it now for Abdukarimov Sanjar». F00002592 had needed the same at A28910 as a pair on 12.12 (`STEP_DATE_PAIRS`), so the second product moved the whole team: from 15.12 every A28910 step counts on its own SAP date; the product's steps at other teams (A28911, A2501, A1448) keep their rule. 15.12 on was restated once at A28910 for every unit the uploads reached there (`startup.a28910_own_date`, flag `oneshot:a28910_own_date_dec15`), re-joining every catalog pair of every day it clears.

> **…and ONE product at one team the same way (2026-12-09, `pp_calc.STEP_DATE_PAIRS`).** ПФ Чизкейк Экзотик S00000182 makes its filling — step 0020 at A2751 — the day BEFORE its order finishes: order 1861228 (240 ШТ, finishing 10.12) has 0020 at A2751 on 9.12 and 0040 / 0060 at A1443 / A1441 on 10.12, so its A2751 line read no «SAP reja» on 9.12 while the brigadir planned it. The operator: «can you appear for them this plan for that SAP code and phase for this team». `STEP_DATE_PAIRS` maps (SKU, team) → the first day its steps there count on their own SAP date (`step_date(day, wc, sku)`, read in `ops_for_day`); the product's steps at other teams keep the finish day, and every other product at A2751 its own rule (F00001225: finish − 1, `STEP_DAY_SHIFT`). 9.12 was restated once for every unit whose catalog holds the pair (`startup.s182_a2751_own_date`, flag `oneshot:s00000182_a2751_own_date_dec09`, as the A2731 one). Another product is one more entry.

> **…and Круглый Вишнёво-яблочный пирог F00002592 at A28910 (2026-12-12, `STEP_DATE_PAIRS`, Abdukarimov Sanjar's unit).** On 12.12 its 0060 line at A28910 read «SAP reja» **320 (−160)**: order 1864032 (320, finishing 12.12) did its A28910 step on 11.12, while what A28910 makes on 12.12 is order 1865129's **480** (its 0020 · 0040 · 0060 · 0080 dated 12.12, finishing later). The operator: «should be 480 not 320». The pair counts on its step's own SAP date from 12.12; the product's steps at other teams keep their rule. 12.12 on was restated once for every unit whose catalog holds the pair (`startup.f2592_a28910_own_date`, flag `oneshot:f00002592_a28910_own_date_dec12`).

> **…and two chocolates at A2701 (2026-12-26, `STEP_DATE_PAIRS`, Sultonova Umida's unit).** Батончик шоколадный с карамелью F00001612 read «SAP reja» **200** on 26.12, a day it had no plan: order 1880551's 0020 at A2701 is dated 25.12, its packing (0040, A1871) and its finish 26.12. The operator, on F00001612 and Шоколад Сафия с кокосом F00001614: «should show only that day's plan, if that was 25 then show it in 25». From 25.12 both count at A2701 on their step's own SAP date; A1871 keeps the finish day. **Only these two**: F00001611, F00001613, F00002719 and F00002975 are also made at A2701 a day ahead of their finish (the 22–25.12 files) and still read on the finish day — the operator was shown them and named two. A seam at the first day: F00001614's order 1879397 (150; step 24.12, finish 25.12) reads on neither day. 25.12 on was restated once for every unit whose catalog holds a pair (`startup.f1612_f1614_a2701_own_date`, flag `oneshot:f1612_f1614_a2701_own_date_dec25`; a frozen day is left alone, the DM lists before → after). Tests: `tests/test_a2701_own_date.py`.

> **…and an order SAP re-dates LATER counts on its last step's date (2026-12-20, `pp_calc.LAST_STEP_PAIRS`, Aripova Manzura's unit).** ПФ Пирожное Наполеон ПП S00000155 at A1444 read «SAP reja» **320** on 20.12 where SAP's plan for the day is **112**. It is made in two steps of one order there — 0020 «теста» the day before, 0040 on the finish day. Order 1872847 (112, due 20.12, its 0040 on 20.12) is the day's; order 1871653 did its 0020 (96) on 18.12 and its 0040 (112) on 19.12, due 19.12 — and in the 19.12 file SAP raised it to 112 and moved its finish to **20.12**, so 20.12 read it too, its two unequal steps summed by `faza_quantities` (96 + 112), and 19.12 lost it. At a pair named here, an order whose FINAL step at the team (the entry names it — 0040) is in hand and dated BEFORE its finish day counts on that step's date (`last_step_days`, read in `ops_for_day` after `step_day`); an order whose final step is not in hand yet keeps its finish day, and a final step dated later never moves it. From 20.12 — 19.12 and before read as they did. 20.12 on was restated once for every unit whose catalog holds the pair (`startup.s155_a1444_last_step`, flag `oneshot:s00000155_a1444_last_step_dec20`): «SAP reja» 112, and «SAP fakt» now 1872847's delivery (0 until delivered) instead of 1871653's 112. Another product is one more entry. Tests: `tests/test_last_step_pairs.py`.

> **A step SAP counts in GRAMS is read in KILOGRAMS (2026-12-08, `pp_parser.GRAM_TO_KG`).** The фаза file carries each step's unit in col F «ЕдиницИзмеренОперац» (ШТ · КГ · Г · Л · К), which nothing read: on 8.12 F00002080's 0020 line at A2731 read «SAP reja» **16 200 (+16 181)** beside a kg line planned at 19 — order 1860347's base, 16 200 **Г**. The operator: «whenever I upload the file, always convert it in the kilograms». `_extract_faza` reads col F; a step in «Г» has its quantity (col E) and confirmed output (col J) divided by 1000 at the read, so every figure downstream — the SAP columns, «ПЛАН из SAP», the загрузка of a unit reading SAP — is kg (121 of the 8.12 file's own-day steps). The stored row gained a 10th cell «Ед.» — the unit its numbers are in, «КГ ← Г» for a converted step; an earlier date's slice that gains steps is padded to it (blank = no unit known). **A slice stored before has no unit**: `production._load_slices` converts its row when a newer row of the same (SKU, work centre, step) in the window says «КГ ← Г», so stored history turns kg as uploads arrive; a step never seen in a new file stays as stored. «Поставлено» (the заголовок's «ПоставлКоличество», what «SAP fakt» reads) is in the ORDER's unit (GMEIN — Муравейник's order is in ШТ) and is not touched. A day changes on its next upload (re-upload the day's фаза to restate it); no stored day was rewritten.

> **A step can read a SHARE of its order (2026-12-09, `pp_calc.STEP_SHARE`).** Маленький эклер весовой F00000437 is made at A2733 in two steps of ONE order — 9.12: order 1861532, 600 КГ, its 0020 and its 0040 both at A2733 — so both catalog lines read «SAP reja» 600. The operator: «for 0020 phase the plan should be divided by 3 — if it's 600 then the SAP plan should show 200, and for phase 0040 … 600». A line whose «Faza» is a step `STEP_SHARE` names — (SKU, team, step) → a divisor — reads its pair's SAP plan AND SAP fakt divided by it (`line_sap`, given the line's SKU, team and the day by `compute_dashboard(day=…)`); every other line of the pair, an unpinned one included, reads them whole. Applied at the page from `STEP_SHARE_FROM` = 9.12 — nothing stored changes, a day before reads as it did — so it moves the SAP columns, «SAP reja»'s minutes, and ПЛАН/ФАКТ only for a unit that reads them from SAP (`sap_qty`). Another step is one more entry.

> **…and a share ROUNDED UP (2026-12-16, `pp_calc.STEP_SHARE_UP`, Artikova Masuda's unit).** мини эклэры цветные п/ф S00001103 · S00001104 · S00001105 — their 0020 lines at A2733 read «SAP reja» 100 (+66) beside a ПЛАН of 34. The operator: «divide the sap plan to 3, and round up — if it's 100 round up to 34 — only these three products». A line pinned to a step `STEP_SHARE_UP` names reads its pair's SAP plan and SAP fakt divided by the number and rounded UP (`as_batches`), in `line_sap` after `STEP_SHARE`, from `STEP_SHARE_UP_FROM` = 16.12, at the page — nothing stored changes; the 0040 lines of the same products read them whole. Another step is one more entry.

> **…and Шоколадный эклер весовой S00001197 halved (2026-12-16, `STEP_SHARE`, Artikova Masuda's unit).** Its 0020 line at A2733 read «SAP reja» 400 (+200) beside a ПЛАН of 200; the operator: «divide to 2 the plan … for this product». Its entry divides by 2 exactly (kg) and counts only from 16.12 — `STEP_SHARE_SINCE` gives an entry a first day later than `STEP_SHARE_FROM`, so 9–15.12 read as they did. Its 0040 line reads the whole.

> **…and Maksumov Sanjar's team B2881 divided by its own workbook (2026-12-16, `pp_calc.STEP_DIV`).** NAPALYON S00000317 read «SAP reja» 1992 (+1957) beside a ПЛАН of 35; the operator first named single products (÷ 60, ÷ 14, ÷ 33 — kept for a few minutes in `STEP_SHARE` on their 0020 lines), then sent «Sanjar Trudoyom kost kg.xlsx»: «divide the sap plan to the number which is located in the file in the I column». (SKU, team) → divisor: every line of the pair, whatever its step, reads its SAP plan and SAP fakt divided by it exactly, from `STEP_DIV_FROM` = 16.12, at the page — nothing stored changes. 43 products; the file's names were matched to codes through the team's catalog order and morning labor (`startup.MAKSUMOV_B2881_LABOR`). NYU YORK S00000379 is 28 by the file (it was 14 by word). CHUCHVARA S00000289 is 16 by word (the file's 1.5 replaced the same day). A column I of 1 or empty (EKZOTIK, TRI SHOK, the three «tyorka» / «Buryonka» rows) and the code-less BANACHIK have no entry. The same day BISKONTE F00000133, BAKINSKIY PAHLAVA S00000272 and NYU SOMSA S00000267 were found to arrive in GRAMS that SAP does not mark «Г» — «convert this to kg»: `STEP_GRAMS` reads them ÷ 1000 on top of their column I divisor. BAKINSKIY PAHLAVA S00000272 on Maksumov's other team **B2882** joined the same evening («for another team B2882 S00000272 should be in kg») — ÷ 1000 only, B2882 has no `STEP_DIV`.

> **…and a pair SAP counts in kg can read in PIECES (2026-12-09, `pp_calc.STEP_PIECES`).** Экзотик Чизкейк п/ф S00000368 at A2731 — order 1861873, its 0040 2000 Г (2 kg once grams read as kg), the order in КГ — read «SAP reja» **2** beside a typed ПЛАН of 240 pieces. The operator: «for every kilo it should give 120 pieces». (SKU, team) → pieces per kg: every line of the pair reads its SAP plan and SAP fakt multiplied (`line_sap`, beside `STEP_SHARE`), from `STEP_PIECES_FROM` = 9.12, at the page — nothing stored changes. Another product is one more entry.

> **…and a product's PIECE steps can read in KILOGRAMS (2026-12-12, `pp_parser.PIECES_AS_KG`).** ПФ Аморе мини S00001863 at A0081 — order 1865430: 0020 «крем» 4800 Г (4.8 kg) and 0040 «Монетка … пирожное» 600 ШТ, one product in two units on the «Faza» view. The operator: «make all in kilograms … next time write all this product in kilograms». A ШТ step of a product on the list takes its ORDER's own kg step per piece (4.8 ÷ 600 = 0.008 kg): plan and confirmed output are multiplied at the upload (`pieces_as_kg`, called in the ingest once the order's SKU is known, over every day of the file), so the «Faza» view, the SAP columns and «ПЛАН из SAP» read kg; the stored «Ед.» says «КГ ← ШТ». An order with no kg step is left as SAP wrote it; «Поставлено» (the order's unit) is not touched. NOT every mixed order: 64 of the 12.12 file's 1,008 orders mix Г / КГ with ШТ and most of their lines (eclairs, cakes, pies) are counted in pieces — another product is one more entry. 12.12 on was restated once (`startup.s1863_pieces_as_kg`, flag `oneshot:s00001863_pieces_as_kg_dec12`: the stored slices converted, the product's lines re-joined). **The same afternoon S00001864** ПФ Ананас конфи на Экзот мини joined it (order 1865429: 0020 4.84 kg, 0040 605 ШТ → 4.84 КГ), restated alike (`startup.s1864_pieces_as_kg`, flag `oneshot:s00001864_pieces_as_kg_dec12`; both through `_pieces_as_kg_restate`). **On 2026-12-14 S00001865** ПФ Конфи апельсинка мини joined (order 1867574: 0020 4.64 kg, 0040 580 ШТ) — its 0020 line read «SAP reja» **585**, the two steps in two units SUMMED by `faza_quantities`; with 0040 at 4.64 kg the steps carry one quantity and count once, 4.64 (`startup.s1865_pieces_as_kg`, flag `oneshot:s00001865_pieces_as_kg_dec14`).

> **…and a pair can read in whole QOZON (2026-12-12, `pp_calc.STEP_BATCH`).** The marmalades S00001974…S00001978 at A0081 (Яблочный, Клубничный, Вишневый, Апельсиновый, Лимонный мармелад) are cooked about 200 pieces to one qozon (cauldron); their lines read «SAP reja» **192 (+191)** beside a ПЛАН of 1. The operator: «when SAP plan comes convert this into qozon … it should be always whole … 192 should write 1». (SKU, team) → pieces per qozon: every line of the pair reads its SAP plan and SAP fakt as WHOLE qozon, ROUNDED UP (192 → 1, 201 → 2 — a part-filled qozon is still cooked; `as_batches`), in `line_sap` after `STEP_SHARE` / `STEP_PIECES`, from `STEP_BATCH_FROM` = 12.12, at the page — nothing stored changes. Another product is one more entry. **On 2026-12-14** Marmelad Mishka F00002310 and Baby Shark F00002311 at A0081 joined at **50 pieces a qozon** (they read «SAP reja» 108 and 132 — now 3 and 3). The same day ПФ Мармелад на оформление S00001741 at A0081 joined at **200 a qozon** (960 → 5). **…and a pair may read MULTIPLIED (2026-12-14, `pp_calc.STEP_MULT`, from `STEP_MULT_FROM` = 14.12, at the page):** Ягода начинка круассан F00001220 at A0081 read «SAP reja» 45 beside a ПЛАН of 135 — «can you always multiply this plan to 3»; its SAP plan and SAP fakt read ×3 (45 → 135). The same day Миндал круассан F00001216 (39 → 117) and Фисташка круассан F00001218 (33 → 99) at A0081 joined at ×3. Then Шок круассан фасовка (кз) F00001219 (153 → 459). **On 2026-12-19, pieces → KG at Artikova Masuda's team A1232:** SAP plans F00000982 and F00000983 there in pieces, the IMS counts them in kg — «1 piece is 140 grams» — so both read ×0.14 (21 шт → **2.94 kg**), SAP plan and SAP fakt alike, from that day only (`STEP_MULT_SINCE`, an entry's own first day — the days before read as they were); the same codes at other teams are untouched. The same day the operator asked «make just 3»: the kg of these two is ROUNDED UP to a whole number (`STEP_MULT_UP` — 2.94 → 3, 3.08 → 4), SAP fakt too.

> **…and a pair's SAP PLAN alone can be RAISED (2026-12-26, `pp_calc.STEP_PLAN_MULT`, Sultonova Umida's unit).** S00001822 at A2701 — the operator: «increase the plan for 25% for sap plan always». (SKU, team) → a factor on the plan: every line of the pair reads its «SAP reja» ×1.25 exactly, not rounded (100 → 125, 10 → 12.5), in `line_sap`, from `STEP_PLAN_MULT_FROM` = 26.12, at the page — nothing stored changes, the days before read as they were. **«SAP fakt» is NOT multiplied** (unlike `STEP_MULT`, which converts a unit), so «SAP bajarish» is measured against the raised plan; a «Manba» «SAP» line that locks takes the raised number as its ПЛАН, a typed ПЛАН / ФАКТ does not move, nor does the same code at another team. **S00002203, S00001396, S00001740, S00001660, S00001415, S00001935, S00001401, S00001403 and S00002270 at A2701 joined the same day**, ×1.25 alike (S00002203 and S00001396 also have a step at A2702, which reads SAP's own number). Another product is one more entry. Tests: `tests/test_step_plan_mult.py`.

> **…and Торт Апельсинка F00002961 at A2701 reads its 0020 in KG (2026-12-26, `OWN_STEP_PAIRS` + `pp_calc.STEP_FAKT_KG`, Sultonova Umida's unit).** Order 1881065 has two steps there in two units — 0020 «Заливка глазурь» 29 160 Г = 29.16 kg, 0040 «Оформ декор» 324 ШТ — and the 0020 line read their SUM, «SAP reja» **353.16 (+324)**, with «SAP fakt» 39 cakes. The operator: «make for this in kg not pieces, for this SAP code and phase». From 26.12 each line reads its own step (0020 → **29.16**, 0040 → 324; a line naming no step still reads the total), and the 0020 line's SAP fakt — the order's «Поставлено», in cakes — reads ×0.09 (90 g a cake: 4 860 Г / 54 ШТ), 39 → **3.51**. The 0040 line's SAP fakt stays in pieces. 26.12 on was re-joined once (`startup.f2961_a2701_own_steps`, flag `oneshot:f00002961_a2701_own_steps_dec26`). If SAP's norm per cake changes, change the 0.09. Another product is one more entry in each. Tests: `tests/test_f2961_a2701_kg.py`.

From **2026-09-17** (`DUE_DAY_FROM`, the operator's directive) **both** figures of
a position — ПЛАН and ФАКТ — count on the order's **БазисСрокКонца** (заголовок
col J), for **both shifts**, and on no other day.

- **The two defects it closes.** «Поставлено» is an ORDER-header field carrying
  no date of its own, so the only thing that could ever date it was the фаза
  operation it is joined through: `faza_quantities` folds it once per order
  INSIDE one day, but the ingest runs per DATE, so an order whose operations
  start on two days had its FULL delivered quantity written to both. And the
  ПЛАН of an order due TOMORROW was counted against TODAY's delivery — on
  17.09.2026 F00001895 at A1443 read ПЛАН 680 (order 1764353, 360, due 17.09 +
  order 1765394, 320, due 18.09) against ФАКТ 340, i.e. **50%** for a day that
  had in fact delivered 340 of the 360 it owed. It now reads 360 · 340 · **94%**,
  and the 320 belongs to the 18th.
- **`pp_calc.ops_for_day` is THE filter and `by_due_day` THE test** — never
  re-spell the comparison at a call site. ONE filter, because both figures are
  keyed the same way: a kept operation's delivery is that day's by construction,
  and a skipped one takes its ПЛАН and its «Поставлено» away together. There is
  no second gate on the quantity.
- **What this reopens, deliberately.** The 29.08.2026 ruling that a shift is
  credited on the day it STARTED the work (`pp_parser.FZ_DATE`, col H
  «СамРанДатаНчлВыполнен») no longer decides the day from the floor on. **On
  shift 2 the due date is the morning AFTER by construction**, so a night that
  opens 17.09 at 20:00 is due 18.09 and its plan lands there — on a date whose
  typed headcount and attendance belong to the next night, while the загрузка
  divides one by the other. The operator was shown this consequence and answered
  "for both plan and fakt and for both shifts". It is not an oversight and it is
  not to be quietly narrowed to one shift.
- **What keeps the 29.08 incident from repeating is REACH.** A фаза row is still
  stored under the date its own col H names — the parser is untouched — and the
  day that OWNS it reads it back out of every slice in the window
  (`_SLICE_BACK` 30 / `_SLICE_FWD` 7 in `routers/production.py`). So a position
  does not have to appear in its due day's own file to be counted there, which is
  exactly what dropped 28 operations when col I was tried. `_load_slices` reads
  that window once; `_all_slices` reads a whole loop's span once, because
  `_backfill_manager` and `_rejoin_lines` walk every stored date.
- **`_stored_slices` is the ONE reader** and the upload goes through it too
  (after flushing its own slices), so an upload and a later re-ingest of the same
  date cannot produce two different answers. A заголовок-ONLY upload deliberately
  does not reach it: it wrote nothing before, and reading the stored фаза back
  there would turn it into a mode-«both» ingest that DELETES the date's rows and
  clears every override on it.
- **Order facts merge newest-date-first above the floor.** «Поставлено» is
  cumulative as of the moment the export was taken and the day that owns an order
  is often earlier than the file that finally reports its delivery, so the most
  recent заголовок naming an order is the most current statement about it. Below
  the floor only the day's own заголовок is read, or a historical day's ФАКТ would
  move the first time anything re-ingested it.
- **An order with NO readable БазисСрокКонца keeps the old rule** and is counted
  on the day its own operation started. A file that does not say when an order
  was due must not make a real position vanish.
- **An upload writes only the date it was given, and SAYS what it displaced.**
  In mode «Reja + Fakt» an ingest deletes the date's rows and clears its
  overrides, so reaching into a neighbouring day would wipe numbers somebody
  typed there. Instead `rows_other_days` + `other_days` (what of this file
  belongs elsewhere, and which dates to upload next) and `rows_taken_in` (what
  this day took out of earlier files) ride on the response, print on the upload
  card and are counted in the action log.
- **The raw «Фаза» / «Заголовок» tabs are a view of the FILE**, so they still
  show what the export held for that date — which above the floor is no longer
  the same set of rows the date COUNTS. That is the honest reading of a raw-file
  view and is not to be "fixed" by filtering them.
- **A FLOOR, never a rewrite.** Every day before 17.09.2026 resolves exactly what
  it always resolved — `ops_for_day` falls back to the operation's own date and
  `_stored_slices` reads that date's slice alone — so nothing already closed and
  reported moves, and no one-shot replays history. The floor must never be moved
  LATER, which would hand days back to the old rule that have already been read
  under this one. `startup.correct_pp_double_counted_days` is untouched and still
  folds with the old semantics: it is flag-guarded, has already run, and an empty
  DB has no stored day for it to reach.
- **Consequence to know: already-ingested days do NOT re-read themselves.**
  ПЛАН/ФАКТ are STORED (`pp_daily`), so a day keeps the figures it was written
  with until it is ingested again — by re-uploading it, or by a catalog
  backfill / line re-join, both of which now go through the same rule.

## Who a SAP upload fills (`/panel/production`)

From **2026-08-31** the plant-wide фаза/заголовок export no longer reaches every
brigadir. `PPManagerSetting.auto_fill` is the standing switch, per SUPERVISOR,
edited on the «SAP avto-to'ldirish» register at the top of the Production admin
destination; an upload may still name its own targets for one file.

- **Why it exists:** the SAP export is ONE file for the plant and used to fan out
  to every configured brigadir. In mode «Reja + Fakt» `_ingest_for_manager`
  DELETES the date's `pp_daily` rows and clears `plan_override` /
  `actual_override`, so a unit whose ПЛАН/ФАКТ is kept by hand had its figures
  wiped by somebody else's upload, with nothing on screen saying it had
  happened.
- **`_autofill_manager_ids` is THE set an upload reaches when it names nobody** —
  configured MINUS switched off. **Configured is the load-bearing half and must
  never be dropped**: `_ingest_for_manager` scopes by the unit's own work centers
  and catalog SKUs and both filters FALL THROUGH when the unit has neither, so an
  unconfigured unit would be written the ENTIRE plant file. The explicit
  `manager_ids` path re-checks it for the same reason and answers 400.
- **Absent row = ON.** Nothing moved when this shipped; every unit goes on being
  auto-filled until an admin switches one off. `_autofill_off_ids` is the whole of
  what the register says — never invert it into an "on" list, or a unit created
  later starts life excluded.
- **It is a DEFAULT, not a lock.** `manager_ids` (repeated form field) on
  `POST /admin/production/upload` is the per-upload override and reaches a
  switched-off unit deliberately — that is how a manual unit is filled from a
  file when somebody wants it to be. The client sends NOTHING when it is
  following the register, so the backend stays the one place that resolves the
  set; the picker warns, by name, when a «Qo'lda» unit is among the ticks.
  Legacy single `manager_id` still wins over it.
- **The catalog import is the SECOND door and it carries the same rule.**
  `_backfill_manager` writes exactly what the fan-out writes — every stored date
  from the day the import counts on (all of them for a unit's first catalog,
  since 2026-09-24) replaced, every override cleared — so honouring the flag on the upload and
  ignoring it there would wipe a manual unit's figures the next time anybody
  re-imported its catalog. It returns `skipped`, `import_catalog` publishes
  `backfill_skipped`, and the card SAYS so: a silent absence of «N days
  recalculated» reads as "there was nothing to recalculate".
- **Switching a unit either way writes NOTHING to `pp_daily`.** Off leaves its
  existing rows and overrides exactly as they are; on does not backfill — a file
  naming that unit is what fills it. `PUT /admin/production/autofill` takes a
  LIST, so a row toggle and a bulk press are one writer and one transaction,
  never parallel inserts racing the unique key.
- Admin-only, like every other `/admin/production/*` endpoint (`_verify_admin`),
  and the register lists only CONFIGURED units — so it is also the list the
  upload's target picker is built from, and the two can never disagree about who
  exists.
- **The default is THREE units** (the operator's call, 2026-08-31): Suvonov
  Elshod OF, Aripova Manzura and Talipova Mamura are auto-filled, everybody else
  is manual. `startup.seed_pp_autofill_default` (flag
  `pp_autofill_default_2026_08_31_v1`) writes it once — **changing the three
  needs a NEW flag key**, or the old "already ran" mark makes it a no-op on every
  box that has booted once. It states an END state rather than declining when the
  register already holds rows; the flag is what protects every LATER admin edit.
  Matching is by NAME (the ids in `startup.MANAGERS` are a stale seed and no
  longer describe production), exact first, then a both-ways prefix accepted only
  when exactly one unit matches. **All three must resolve or NOTHING is written
  and no flag is set** — switching everyone off while failing to switch the three
  on leaves the next upload with nobody to write to; the roster is printed so the
  fix is one corrected string. It writes config only: no `pp_daily` row, override
  or catalog is touched, so it moves no number by itself.
  Every non-archived unit is switched off, not only the CONFIGURED ones, so a
  brigadir given a catalog later starts manual too — a unit CREATED afterwards is
  on, since an absent row still reads as ON.

- **«SAP fayllarini yuklash» (`production.sap.upload`, 2026-11-30)** — the
  upload card ALONE, for one person (the operator: Karimov Umar uploads the
  files). The grant opens the admin «Ishlab chiqarish» page (`tab`
  "production") and passes two doors, `_verify_upload`: `POST
  /admin/production/upload` and the register's READ `GET
  /admin/production/autofill` (the card's «Ro'yxat bo'yicha» line and its
  target picker). The page shows him the upload card only (`full` =
  `admin.tab.production` in `ProductionUpload.jsx`); switching the register,
  the catalog import and the work centres stay the whole tab's. Ticked on
  «Shaxsiy vakolatlar», group «production».

- **«SAP fayllari — <plant> · <shift>» (`production.sap.<f>.<s>`, 2026-12-09)** —
  the operator: people are assigned to a plant's 1st or 2nd shift's
  фаза/заголовок. One key per plant × shift (`capabilities.SAP_SLOTS` — plants
  listed by id, a new plant is one entry), group «production», each opening
  the «SAP fayllari» page with EVERYTHING on it cut to that shift's
  brigadirs: the upload, the register's «Avto / Qo'lda» and «ПЛАН из SAP»,
  the catalog import and the штатка. Labelled on the Permissions tab by
  `utils/capLabel.js` from the plant's name (FactoryProvider hands the names
  over, `rememberPlants`).
  - **The page is «SAP fayllari», a page of the PRODUCTION app** (the
    operator, the same day: «Move this page to the production app»): its
    `ADMIN_NAV` entry carries `app: "prod"`, so the coded default seats it
    last among the Production app's own screens, and the one-shot
    `startup.sap_page_to_production_app` moved it there in a layout saved on
    the org chart (`nav_layout.move_screen`). Its address stays
    `/panel/production` and its access the admin tab's and these grants —
    only the app it is drawn in changed. It was named «Ishlab chiqarish»,
    which inside the Production app named nothing.
  - **The file stays ONE plant-wide export** (asked and answered: every shift
    uploads the same export). A shift's upload still rewrites the date's
    global `pp_uploads` slice that every shift's later re-join reads — the
    newest export wins, as before. Only the INGEST is cut.
  - **`_sap_reach` is THE answer** (`routers/production.py`): None = every
    unit (an admin, a holder of `admin.tab.production`, and — for the upload
    and the register's read alone — the older upload-only
    `production.sap.upload`, which keeps meaning «upload, every plant and
    shift»); else the (factory_id, shift) pairs held. A unit with no plant or
    no shift sits in no pair: only a whole-tab holder reaches it.
    `_check_reach` is the 403 on every door that names a unit — a named upload
    target, autofill PUT, sap-qty, work-centres GET/PUT, catalog import.
  - **An upload naming nobody fills the auto-fill set cut to the reach AND to
    the shifts the page ticked** (`slots` form field, «f:s»; `_auto_targets`).
    A tab from before sends no `slots` and gets the whole reach. Targets are
    resolved BEFORE the file is read.
  - **`pp_upload_runs`** — one row per (upload, plant × shift it filled):
    mode, file kinds, brigadirs, rows, who, when. `GET
    /admin/production/runs?date=` serves the day's, cut to the reach; each
    shift's card shows «Reja» done by a run in mode plan/both, «Fakt» by
    actual/both.
  - **The page (rebuilt 2026-12-09)**: a «‹ day ›» stepper (any date); one
    card per plant × shift (its fixed hue — `slotHue`, never a traffic light
    or gold), ПЛАН and ФАКТ each «in at HH:MM by X» or «not uploaded», the
    brigadirs' auto / manual split; with several, the cards are TICKED to say
    which shifts the file fills. Then the drop zone with the mode, the file
    type and «N brigadir» (the per-file picker). Then «Brigadirlar» grouped by
    shift, the two switches per row and ⋮ → «Katalog importi» / «Shtatka va
    quvvat» (both dialogs now); «Yangi brigadir katalogi» in the footer for a
    unit in reach with no catalog yet (`others` on the register's read).

### …and which of its ROWS (`pp_products.auto_fill`)

From **2026-09-09** the same question is asked one level down: a single catalog
LINE can be taken off SAP auto-fill, so its ПЛАН/ФАКТ are entered by hand while
the rest of the unit's catalog goes on being filled from the file. Set on the
«Позиции» table — the row's edit modal, or the bulk bar for a selection.

- **It cannot be expressed by skipping a write, and that is the whole shape of
  the feature.** `pp_daily` is keyed by (SKU, work centre) and 313 of the
  platform's lines sit in 118 groups sharing one row, so an upload has to go on
  writing the group's record for the siblings that still read it. What the flag
  governs is whether this LINE READS that record — which is also the reading
  `_carry_manual_quantities` already states: the snapshot is what the фаза
  export said about one (code, work centre) pair on one date, not any one
  line's property.
- **`pp_calc.takes_sap` is THE predicate**, and it answers TWO facts at once:
  the flag, and **whether the line has a SAP code at all**. The фаза join
  reaches a position through its code, so a code-less line (a dough mix,
  «Донат») could never be filled by the file and never was — `daily_key` mints
  it a synthetic key the join cannot produce. Its number has always been the
  one somebody typed, so the switch is offered ONLY on a coded line: there is
  nothing for a code-less one to decide, and both the create and the update
  endpoints answer **400** rather than storing a setting nothing honours (they
  are reachable without the UI). The bulk press SKIPS such rows and reports
  `skipped_no_code` — the selection is the scope there, and one code-less row
  must not bounce a screenful of ticks — and the toast says so, because a
  silent skip reads as a clean success.
- **The gate silences the FILE, never a PERSON.** A line that answers False
  reads its own per-line value (`PPLineDaily`), and failing that the group's
  hand-typed override on the same `pp_daily` row; only the snapshot goes quiet.
  Reading it as «this row has no quantities» blanks a figure somebody entered,
  on every past date at once — the accident `_carry_manual_quantities` exists
  to prevent, arriving through a different door — and the code-less lines,
  which have answered False here since before the flag existed, are exactly the
  rows carrying such values today. With neither level the row reads 0, which is
  what the page has always shown for a position the day's upload did not
  mention.
- **Every reader goes through the one predicate**, or the Positions table and
  the загрузка start reporting different minutes for one day — the rule
  `pp_calc.line_minutes` was made a function for. `compute_dashboard` applies
  it directly; `line_minutes` takes `sap_off` (the line identities that do not
  take the file) and its `shared` values grew two flags saying whether that
  value was TYPED, which is what lets it silence a snapshot without blanking an
  override. Both are optional and default to the old behaviour, so a caller
  that has not been taught them computes exactly what it always did. The three
  callers — `/zagruzka-cell`, `/live` and `zagruzka_source` (the fleet
  загрузка) — all ship both.
- **An upload leaves a manual row alone, and that is what makes the switch
  real.** In `_ingest_for_manager` a manual line's overlay rows are neither
  deleted with the date (mode `both`) nor cleared field by field — without it,
  «this row is kept by hand» would last exactly until somebody uploaded the
  day. A hand-typed value on the GROUP row is exploded down onto the manual
  lines just before that row is replaced, the same explode `_set_line_override`
  performs, because the delete is the one moment it would be destroyed.
  **Consequence to know: a code-less line's typed value now survives an upload
  too.** It is the honest consequence of one predicate — the file says nothing
  about such a line, so it should not empty it — and it only ever preserves.
- **Nothing moved when this shipped.** The column is `NOT NULL DEFAULT TRUE`
  and the migration is pure DDL with no flag (`startup.add_pp_product_auto_fill`),
  so every existing line reads exactly as it always did until a row is switched
  off, and switching one off changes no number already on screen except the
  ones the file was supplying.
- **A catalog IMPORT carries the flag across the wipe**, keyed like the pinned
  фаза (`daily_key` + work centre) — `import_catalog` deletes and re-creates
  every `PPProduct`, so losing it would put a row an operator took OFF
  auto-fill back on it and the next upload would overwrite what they typed.
- Read surfaces: the «Манба» column on «Позиции» (a two-state chip — the file,
  or a person; WHY it is typed lives in the tooltip, because a third chip is
  one nobody can decode), and the ПЛАН/ФАКТ cells, which say it where the
  consequence actually lands. **The column is in `defaultHidden` for everyone
  but an ADMIN** (2026-09-09, the operator's call): it answers the same question
  the switch is set from, and only an admin can set one or upload the file the
  other half of the answer names. A DEFAULT, never a lock — the `ColumnsPicker`
  still offers it to every reader, since a supervisor asking «why is this number
  not the file's» must be able to see the answer — so a profile that has already
  saved a visibility choice keeps it, the `DEFAULT_HIDDEN` rule unchanged. That statement outranks «shared by N lines»: a
  row reading no group figure is not sharing one.
- Deliberately unchanged: the unit-wide `PPManagerSetting.auto_fill` above,
  which still decides whether an unattended upload reaches the unit at all; the
  closed-day lock; and the SAP snapshot itself, which is still written for every
  group the file names.

### …and a line's four CONTAINERS (`pp_products.cap_*`, 2026-10-30)

The operator, from the brigadirs' «Umar oka» form: the «Pozitsiyalar» table
carries TEN columns for the five containers a position is packed into —
rectangle сарик контенер · circular сарик контенер (added the same day) ·
серий контенер · челак · сарик яшик (keys `yellow` · `round` · `grey` ·
`bucket` · `box`) — each a «sig'im» (capacity) and a «soni» (count), the
last columns, after «Pareto» (the operator's call, same day), and
**«Kontiner krishka» is gone from the table** (below).

- **The capacity is a CATALOG field** — `pp_products.cap_yellow / cap_round /
  cap_grey / cap_bucket / cap_box` (NUMERIC, NULL = not stated,
  `startup.add_pp_product_containers`, both entrypoints), in the same unit as
  the line's ПЛАН (on a «kg» line both are really grams). A
  product's container does not change from shift to shift, so it is not a
  per-day number. Dated by `pp_catalog` (in `LINE_FIELDS`), carried across an
  ABC import on the line's key like the measure, read by no figure.
- **Written through `PUT /api/production/catalog/containers`**
  (`{ids, field, value}`, `services/pp_containers.py` names the four fields
  and refuses a capacity that is not a positive number) — the measure's twin
  door: the same audience (`UOM_ROLES` — admin, supervisor, shift-manager),
  scope, dating and «unchanged freezes nothing». Logged as
  `production.catalog_containers_set`. On the table the capacity is a
  `QtyCell`, undoable like ПЛАН.
- **The «Jamoalar» card switches** «Yuklama / Konteynerlar»
  (`production_teams_view`): in containers mode there is ONE CARD PER CONTAINER
  (2026-10-31, the operator — it was one card per team), listing each team that
  needs it with Σ of its positions' counts, in the load view's team order, and
  «Jami» (Σ of the rows) in the card's head — a whole-centre row counts every
  line at its Команда, a group row the lines carrying its letter, and a
  grouped centre's UNLETTERED lines get one more row after its letters — the
  code with «harfsiz» (2026-11-09: Abdukarimov Sanjar's capacities all sat on
  unlettered lines of A2891 / A28910, so every card read «none»; until then
  they were on no row). A team none of whose lines
  states that capacity is not listed; a container no team needs reads «Jami —»
  and «Sig'imi kiritilgan pozitsiya yo'q».
- **«Smena kunligi» carries the day's PLANT totals** — «Konteynerlar — jami»
  under the shift report board (`components/overview/ContainerTotalsCard.jsx`
  over `GET /api/shift-report/containers?day=` — `_scope` + the page's plant
  and shift, every non-archived unit whatever its загрузка switch): one tile
  per container, Σ over every line of `pp_containers.count` (the Python twin
  of `containerCount` — keep them in step), the plan read through
  `zagruzka_source.line_facts`, so only lines with a Трудоемкость count.
- **The count is computed by the page** (`containerCount` in
  Production.jsx, the form's formula): `ROUNDUP(ПЛАН ÷ capacity)`, rounded
  to six places first; «—» without a capacity or a plan. **No ×1000 for kg**
  (2026-11-09, the operator: «the containers written in kg are actually in
  grams») — the ×1000 that stood from 2026-10-30 put A2891 at 166 950
  rectangle containers for a plan of 3 339 at capacity 20; it reads 167 now.
  The «Excel» button inserts the eight as values (capacities green, as typed
  inputs).
- **Admins and shift managers only from 2026-11-15** (the operator: the
  brigadirs had been given until a deadline to type the capacities, and it is
  over). The ten columns are ABSENT for every other role — brigadirs and
  leaders of every shift — like the «SAP» pair: not drawn, not offered by the
  column picker, not in the «Excel» file (`CONTAINER_ROLES` in Production.jsx).
  The write door follows: `PUT /api/production/catalog/containers` takes
  `CONTAINER_ROLES` (admin, shift-manager), no longer `UOM_ROLES`, so a stale
  brigadir tab gets a 403. The capacities they typed stay and keep feeding the
  «Jamoalar» → «Konteynerlar» cards, «Smena kunligi» and «Konteynerlar».
- **…and a PERSONAL grant gives them back to a brigadir** (2026-11-22, the
  operator: «for now open the containers for Erkanboyev Zafarjon, Suvonov
  Elshod and Xakimov Ruslan»). `production.containers`
  (`capabilities.CAP_CONTAINER_COLS`, «Zagruzka fayli — Konteynerlar», group
  «Ishlab chiqarish» on the Permissions tab, unscoped, per profile or per
  account): the holder sees the ten columns and types capacities in the units
  the page already lets them reach — `containerRole` / `canEditCaps` in
  Production.jsx and `set_catalog_container` each add `can` / `has_cap` of it.
  It does NOT read the page whole (not in `_READS_PAGE_WHOLE`). The three got it
  on their UNIT profiles (`supervisor:<id>`) through the one-shot
  `startup.container_cols_three_brigadirs` (`later`, both entrypoints, flag
  `oneshot:container_cols_three_brigadirs_nov22`; a name matches exactly one
  non-archived unit, whole or by its first words, or is reported in the admins'
  DM). Taking it away again is an untick on the Permissions tab. The same
  day the operator added a fourth, Aripova Manzura — its own one-shot,
  `startup.container_cols_aripova` (flag `oneshot:container_cols_aripova_nov22`),
  through the same `_grant_container_cols`; another name needs another flag.
  Then a fifth, Abdukarimov Sanjar — `startup.container_cols_abdukarimov`
  (flag `oneshot:container_cols_abdukarimov_nov22`). **Closed again for all
  five the same day** (the operator: «ok close for them») —
  `startup.container_cols_close_five` (flag
  `oneshot:container_cols_close_five_nov22`) REVOKES the grant from their unit
  profiles through `_grant_container_cols(…, revoke=True)`, registered after
  the three grants. The capability stays on the Permissions tab. The Almaty
  unit's grant (`startup.container_cols_almaty`, by its plant, not by name) is
  not among the five and stays. **23 Nov: Artikova Masuda** gets it —
  `startup.container_cols_artikova` (flag
  `oneshot:container_cols_artikova_nov23`), registered after the five's close.
  **24 Nov: Murodali Ochilov** — `startup.container_cols_ochilov` (flag
  `oneshot:container_cols_ochilov_nov24`); from then the matcher also takes a
  name's first words in either order, since that unit is named given name first.
- **…and the Almaty unit holds it** (2026-11-22, the operator, the column
  picker's container columns on screen: «can you open for him container page
  for almata filial»). `startup.container_cols_almaty` (`later`, both
  entrypoints, flag `oneshot:container_cols_almaty_nov22`) grants it on the
  plant's ONE live unit profile — Akramova Munisa's, «Brigadir o'rnida» —
  found by its PLANT (`almaty_plant._the_unit`), never by the head's name; no
  plant or several units grant nothing and say so in the admins' DM. Whoever
  holds that profile sees the ten columns and types the capacities of its
  84 lines. Its own flag, so a close aimed at brigadirs by name leaves it.

### Hourly containers — «Jamoalar» → «Soatlik» (2026-11-12)

**Shown to admins, shift managers and supervisors (brigadirs)** (the operator,
2026-11-12, v4.479.0, admins and shift managers; supervisors added 2026-11-23;
hidden from everybody in v4.475.0): `HOURLY_ROLES` in
`Production.jsx`; anyone else who had saved `hourly` reads «Yuklama». The
backend serves the shift clocks to every caller — this is a display choice,
not a permission. The hourly TELEGRAM message is wanted LATER and is not built
yet.

The operator: «we want to see the containers every hour — for using from 9–10
we have to see the result at 8», per TEAM. A third view on the «Jamoalar»
card (`production_teams_view` = `hourly`), `components/production/HourlyContainers.jsx`.
**It shows ONE hour, never the day** (the operator, same day, after a first cut
drew a whole-shift matrix per team: «I don't need all day or one shift, just
show hourly and one hour before»): by default the NEXT clock hour — at 08:xx the
09–10 hour, headed «08:00 da tayyorlang — 09:00–10:00 uchun kerak» — laid out
like the «Konteynerlar» view (one card per container, the teams needing it in
that hour, «Jami» in the head). A `SegmentedToggle` of the hours that need any
container steps to another one; the page re-reads the clock every minute, so
it moves on by itself at the top of the hour.

- **The timeline is DERIVED from what the page already has, nothing typed**:
  a team makes its positions ONE AFTER ANOTHER in the table's order (`seq`, «№»)
  from its shift start. A line takes `total_labor ÷ N ÷ (productive_min ÷
  shift_min)` clock minutes — the team's N people at the unit's productive pace
  (the 85% the загрузка file uses; a pinned efficiency moves it with the page).
  Its containers are needed AS it is made: an hour gets the share of the line
  made inside it.
- **The hours add up to the daily count exactly**: an hour's count is
  `ROUNDUP(made by the hour's end ÷ cap) − ROUNDUP(made by its start ÷ cap)`,
  so Σ hours = `containerCount` for that line, never one more per hour.
- **The clock**: a team's cell `shift_start`/`shift_end` (`cells-and-org.md`
  «Cell shift times»), else its unit's shift default — served as
  `cell.shift_hours` on every team cell and `constants.shift_hours` for the unit
  (`_attach_team_clocks` in `routers/production.py`). Neither → 08:00. The
  view is the first reader of those clocks; it is DISPLAY ONLY —
  no figure, KPI or загрузка moves with it, which is what that register's
  «ask before making these hours move a number» guards.
- «Now» is today's page, or yesterday's while a night shift runs past
  midnight; any other date opens on its first hour. A plan that does not fit
  the shift keeps going past its end, so those hours are still offered.
- Lines with no Трудоемкость have no hour and are left out of this view (they
  still count on «Konteynerlar»). A team with a TYPED 0 has none either.
- **A team nobody typed «Bugungi fakt» for is timed with the people its plan
  NEEDS** (2026-11-24). The operator, on Talipova Mamura's page: the plan was
  written the day before and «Konteynerlar» showed 1,113 containers, but
  «Soatlik» showed 2 — «Bugungi fakt» was typed for 1 team of 5, so the other
  four had no hours, and AXO, who asks at 06:00 for 08:00, had nothing to ask
  from. Since `ZAGRUZKA_FROM` the headcount is the typed number only, and
  nobody types the day's headcount before the people arrive. So, for the
  TIMING only, an untyped team takes `needed_people` =
  ROUND(Σ Общ.трудаёмкость of its planned lines ÷ the unit's productive
  minutes per person), at least 1 — the form's own «Nechta odam kerak» row —
  which spreads its plan over about one shift in «Navbat» order. A typed
  number always wins (the hours firm up the moment it is typed); the
  загрузка, the load, ΣN and the Excel still read the typed number only.
  Both twins hold it — `hourly_containers.needed_people` / `team_people`
  (Smena kunligi, the container flow, its readiness check) and
  `neededPeople` in `HourlyContainers.jsx`; `unit_teams` says `people_est`.
  On «Soatlik» an estimated team's count reads «≈ 640» (its title names the
  people used) and a line under the cards says how many teams were timed so.
- Not built (ask first): a typed start hour per line, a Telegram message per
  hour, a lead time other than one hour.

### …and the plant's hours on «Smena kunligi» (2026-11-12)

Under «Konteynerlar — jami» (`ContainerTotalsCard.jsx`) a table «Soatlar
bo'yicha»: the five containers as rows, every clock hour of the day as a column
(the operator picked the whole day over «next hour only» here), «Vaqtsiz» where
a line has no hour, «Jami» last; the NEXT hour gold with «… da tayyorlang»
above, hours already over dimmed, the clock re-read every minute.

- **Readable at a glance** (the operator, same day: «the hour is not visible,
  add a sum for every hour»): a «Jami (soat)» row adds the five containers up
  per hour; every cell is tinted gold by its size within its row (the sum row
  within itself) — an intensity ramp, not a status; on today's page the
  CURRENT hour is outlined («hozir»), the NEXT one's head is solid gold
  («tayyorlang»), past hours fade, and the table scrolls itself so the current
  hour sits just right of the sticky first column. Another day says «Bugungi
  kun emas — joriy soat belgilanmaydi» instead of the prepare line.
- **ONE production day, split by shift** (the operator, same day): the hour
  columns run from shift 1's start to the same clock next morning (the two
  shift defaults, `cell_hours.defaults`, served as `shifts` on the answer) —
  or, with a shift picked on the page, that shift's window alone. A header row
  names «1-smena» / «2-smena» over their hours and a thick line divides them.
  Hours a team works outside the window fold into «Oldin» (an early cell) and
  a red «Keyin» (a plan that overruns), so every row's «Jami» still holds all
  of it.
- **Admins and shift managers only** — `HOURLY_ROLES` in the card AND in
  `routers/shift_report.py`; the endpoint answers anyone else 403.
- **Follows the page's filters** (plant, shift, units) exactly as `/containers`
  does (`_scope` + `Manager.shift`).
- `GET /api/shift-report/containers-hourly?day=` runs each configured unit's
  «Zagruzka fayli» dashboard (`production._build_dashboard`, as the board does)
  and sums `services/hourly_containers.unit_hours` — the PYTHON TWIN of
  `HourlyContainers.jsx`' `teamTimeline` (same team split, «Navbat» order,
  pace, clocks, rounding; checked equal on one input 2026-11-12). **Change
  one, change both.** Kept 60 s in the board's cache (`_cache_get/_cache_put`).
- Its «Jami» can differ a little from the tiles above: the tiles read every
  non-archived unit through `zagruzka_source.line_facts`, the hours only units
  with production set up (`_configured_manager_ids`), and a line with no
  people/Трудоемкость lands in «Vaqtsiz».

### …and a line's «Navbat» — the team's order for the day (`pp_line_daily.priority`, 2026-11-12)

The operator: supervisors put which product a team makes first, second…, the
team finishes the plan of one and moves to the next, and the containers follow
that order. A «Pozitsiyalar» column right after «№» and before the SAP code
(ru «Очерёдность», en «Order»), a whole number 1–999 per LINE per DAY.

- **Who**: supervisors AND leaders (the operator) — the ПЛАН/ФАКТ audience,
  scope and closed-day lock, a leader on their own cells / group only.
- **Counted inside ONE team** (work centre + group letter): two cells may each
  hold a 1 (the operator: two yacheykas make separate products at the same
  time).
- **1…k with no gap and no repeat** (the operator, same day: «a cell with 20
  products cannot have 21; after 4 comes 5, no skipping»). Every write rebuilds
  the team's list and renumbers it (`_write_team_order` in
  `routers/production.py`): typing N on a line puts it at place N and moves the
  lines from N on down one; clearing a line closes its gap; a number past one
  beyond the lines already ordered is refused («1–{max}», checked on the page
  first). A repeat left by the first build (v4.478.0 allowed one, red) is mended
  by the next write to that team — the table still paints one red until then.
- **«Navbatni tartiblash»** — the drag dialog (`PriorityOrderModal.jsx` over
  the `SortableList` template), the column picker's reorder for ROWS: pick the
  cell, drag its products (or ↑/↓ on a grip), «Saqlash» numbers the WHOLE list
  1…n in the order on screen — `POST /api/production/priority/team`
  (`{date, work_center, group, lines: [{sap_code, line_key}]}`, Jurnal
  `production.priority_reordered`; a line of another team or one sent twice is
  a 400). Unordered lines sit after the ordered ones in № order and get their
  numbers on save. The cell picker is locked while the list holds an unsaved
  drag.
- **Its own door, never /override**: `POST /api/production/priority`
  (`{date, sap_code, work_center, line_key, value}`, Jurnal action
  `production.priority_set`). The ПЛАН/ФАКТ door refuses `field: "priority"`,
  because every reader of `production.override_set` (`auto_check_report`,
  `auto_check_restore`, `auto_check_timing`, `filling_times_report`,
  `admin_objections_report`) takes any change on it for a typed ПЛАН or ФАКТ —
  an order typed there would have counted as a leader filling ФАКТ in.
- **«Kechagi tartib»** (`POST /api/production/priority/copy {date}`, Jurnal
  `production.priority_copied`): on a PRESS only — nothing copies itself, the
  order is put by people. Every team the caller may edit takes the order of the
  last earlier day within 14 that has one — that day's lines still on today's
  table, in that day's order, renumbered 1…k (a line gone since leaves no gap);
  a line that day did not order is cleared. Asks first (`ConfirmDialog`) when today already has
  an order.
- **Stored like «Kontiner krishka»**: `pp_line_daily.priority` (INTEGER, NULL =
  not ordered, `startup.add_pp_line_priority`, both entrypoints). A SAP upload
  KEEPS it (the file says nothing about the order of work); a catalog edit and
  a cell follow (`catalog_follow._LINE_COLS`) carry it with the line.
- **Read by**: the hourly containers timeline only (`HourlyContainers.jsx`):
  «Navbat» first, then № for unordered lines (a legacy repeat is still read as
  «made together» until it is mended).
  No load, minutes, KPI or Excel figure moves with it; the «Excel» button
  carries the column as an inserted value like any other visible one.

### …and a line's «Kontiner krishka» (`pp_line_daily.container_cap`, 2026-10-19 — REMOVED from the table 2026-10-30)

The column is gone from «Pozitsiyalar»; the stored values, the column and the
`/override` field stay (additive rule, older tabs), and nothing on screen
reads them any more.

From **2026-10-19** (the operator's request: «one column … empty by default,
and if supervisors want they can type any number on it») the «Pozitsiyalar»
table carries a **«Kontiner krishka»** column (ru «Крышка контейнера», en
«Container cap») — a number the brigadir types per LINE per DAY, blank until
somebody does. Read as a daily fact about the line (how many lids that day),
not a constant of the catalog line — a constant would be a catalog field,
dated by `pp_catalog.freeze` and edited by an admin, which is not what was
asked.

- **It rides the ПЛАН/ФАКТ door.** `POST /api/production/override` with
  `field: "container_cap"` (`OVERRIDE_COLS` maps a field to its
  `pp_line_daily` column), stored on `pp_line_daily.container_cap` — NULL =
  nothing typed, never 0 (`startup.add_pp_line_container_cap`, both
  entrypoints, through `_ensure_columns`, FATAL on failure since every overlay
  read selects it). The same `QtyCell`, the same leader cell/group scope, the
  same closed-day lock (`idle_lock.require_open`), the same Jurnal row
  (`production.override_set`, change key `container_cap`, label
  `logs.f.container_cap`), the same undo. **It always names a line**: the
  group level (`pp_daily`) has no such column, so the whole-group path has
  nowhere to write it and a body without `line_key` is a 400 — the current
  bundle always sends one, and `_set_line_override` explodes and clears the
  shared value only for a column `pp_daily` carries.
- **Nothing reads it.** No load, minutes, ЛЮДИ, загрузка, leader check or
  export figure moves with it; the ABC workbook (the fixed brigadir form)
  does not carry it. It is a column after «Manba» (so that chip keeps
  answering for ПЛАН/ФАКТ alone), sortable, in the `ColumnsPicker` like every
  other column — a profile that saved an order before it existed gets it
  seated where `COLS` puts it, shown.
- **A SAP upload leaves it alone.** `_ingest_for_manager` in mode «both»
  deletes the date's per-line rows; a row carrying a lid count instead loses
  its ПЛАН/ФАКТ overrides (exactly as before) and KEEPS the count — the file
  says nothing about lids, so there is no restatement to outlive. The
  field-by-field modes never touched it.
- **A catalog edit carries it with the line** (`_carry_manual_quantities`,
  beside the two quantities, from the day the edit counts on). A catalog
  IMPORT cannot — the same limit the quantities have.
- The «Excel» button (the «ABC форма») carries it as an inserted column after
  ПЛАН while it is visible on the table (2026-10-29).
- Deliberately NOT built: arithmetic over it, a per-line
  constant.

## «Plan Bajarish» — which products, cells and brigadirs fall short (`/plan`)

From **2026-09-30** (the operator's directive: management must see which
products are usually not fulfilled, which cells, which brigadirs, and the
trend) `/plan` is four views over ONE request —
`GET /api/plan-fulfillment/analysis` (`routers/plan.py`) →
`services/plan_fulfillment.py`: «Umumiy» (KPIs against the previous period,
the daily trend in % or hours, the weekday pattern, the worst brigadirs /
products / cells), «Mahsulotlar» (every catalog line: plan · fact · shortfall in
pieces and hours · short days · a day strip), «Yacheykalar» and «Brigadirlar»
(a brigadir × day heatmap whose squares open «Zagruzka fayli» on that day, then
the period table with Δ vs the previous period). `components/plan/` holds the
views; `PlanLegend`, `DayStrip` and `planUtil.js` are its shared vocabulary.

- **Nothing is measured here.** The minutes are `zagruzka_source.line_facts` —
  `pp_calc.line_minutes`' own loop handing each LINE to a callback
  (`pp_calc.line_facts`), so a unit-day is the Positions table's «Bajarish %»
  and the загрузка's Трудоёмкость to the float, and a unit's products add up to
  the unit. Fulfilment is always minutes-weighted (Σ fact ÷ Σ plan).
- **A cell's part is `wc_group.share`'s rule** (own letter whole, unclaimed
  lines evenly) — `cell_labor`'s split, so the cells of a work centre add up to
  it. A leader / cell pick narrows the lines by those same weights; lines at a
  work centre no cell stands at are a «Yacheykasiz» row per brigadir.
- **The floor is `ZAGRUZKA_FROM`**: before it plan and fact were one sheet
  number per brigadir with no product or cell, so a range reaching back is
  clamped and says so (`clamped`). `MAX_DAYS` (124) caps a request.
- **A unit-day counts only with BOTH halves in**, judged on the WHOLE unit
  before any narrowing: plan without fact is `nf` («fakt kiritilmagan», the
  /live and shift-report rule — never 0%), fact without plan is `np`; both are
  counted and named, neither enters a percentage. The day-close gate of
  `build_metrics_list` is deliberately NOT applied.
- **Shortfall is line-day by line-day** (Σ max(0, plan − fact)): over-making
  one product does not repay another. «Short days» are counted on the client
  against the completion bands in force (`statusBands`, admin-editable), the
  same reading that paints the squares.
- **Filters**: the period and shift are the shared FilterContext values; plant
  (`useFactorySection`) → brigadir → leader → cell → product are this page's
  own (`plan_*` keys), multi-select, each list narrowed by the level above with
  a note. The registry the lists come from (`scope_units`, `cells`) is the
  whole plant, both shifts, so a child pick is pruned the moment a parent
  changes. Products are picked by SKU (`pp_daily.sap_code`, «~name» for a
  code-less line) and a pick stays listed even where the period holds none.
- The pre-redesign `GET /api/plan-fulfillment` stays for tabs still open on an
  older bundle; nothing in the current one calls it.
- **A product row's quantities are in its line's «O'lchov birligi»**
  (2026-12-03, the operator: «now we have units for each SKU in supervisors'
  catalog — make sure Plan fulfillment considers it»). «Mahsulotlar» printed
  every Reja / Fakt / Kamomad as «dona»; a row now carries its line's `uom`
  (`pp_products.uom`, read off the dated line snapshot `line_facts` hands
  over) and each number is printed with it — «4 260 kg», «221 dona» — the
  headers reading «Reja, miqdor» / «Fakt, miqdor» / «Kamomad, miqdor». **Two
  units are never added into one quantity** (`plan_fulfillment.row_unit`):
  the unit is part of the row's identity, so a line whose stated unit changed
  inside the period, or two operations of one product counted in two units,
  are one row per unit. The unit is dated, so the days before a brigadir
  stated it carry none; those days JOIN the row's one stated unit (nobody had
  said so yet — not «counted in something else»), and only where the period
  states two units does an unstated day stay a row of its own with no unit,
  never guessed into either. A row with no unit at all prints the number
  alone, «O'lchov birligi belgilanmagan» on hover — never «dona». Minutes,
  hours, percentages, short days and every other tab are unchanged: the unit
  splits quantities, it weighs nothing. Tests: `tests/test_plan_units.py`.

## The call forecast, sent by the clock (`forecast_autocall`)

From **2026-09-08** the «Smenaga chaqirish» modal's send happens by itself:
**shift 1 at 19:00** and **shift 2 at 06:00**, plant wall clock, every day.
`services/forecast_autocall.py` is THE definition — the times, the audience,
both date rules, the switch.

- **It computes NOTHING of its own.** The job calls `_call_rows` and
  `_send_call_notice` in `routers/production.py` — the very functions the
  modal's two endpoints read, refactored out of them for this — so a count
  DMed by the clock can never differ from the one the modal would have shown
  for that date. Same DM, same `call_forecast` bell row, same
  `ForecastCallNotice`.
- **The DM carries the CARD** (2026-09-15, the operator's go-ahead after trying
  it on `/forecast`): a Rich message whose figure is `forecast_card`'s PNG —
  the same-weekday history the count was averaged over, drawn from the row's
  own `samples` — above a facts table that adds the plan in trudoyomkost
  minutes. It is attached in `_send_call_notice`, so the clock AND the modal
  send it, and `forecast_rich.card()` is THE builder for both and for
  `/forecast`, the bot's test door, so a test cannot show a message the send
  does not. It degrades one thing at a time — rich → the card as a photo under
  the classic HTML caption → the classic text — and a card that fails to render
  costs the card, never the DM. **The facts on it are the SENT numbers**: the
  modal lets a person edit the count, so «Tavsiya» / «Maksimum» read what the
  message states while the chart and «o'rtacha» stay the computed history — an
  edited send reads «Tavsiya 60» beside a «Prognoz 54» point, each under its
  own label. The trudoyomkost is the mean of the recorded plans, never
  `count × capacity`, so about a quarter of units divide back to one person off
  the recommendation — documented in `forecast_card.collect`, not a bug. The
  bell row is unchanged, and a DM queued for an unclaimed profile still goes out
  as text when it is claimed.
- **Each shift is sent its NEXT shift-day, and the two are not the same
  calendar arithmetic** (`target_date`, never re-derived at a call site). At
  19:00 a shift-1 brigadir is on today's day shift, so the next one they staff
  is **tomorrow**. At 06:00 a shift-2 brigadir is finishing the night the
  platform labels YESTERDAY (a night belongs to the date its 20:00 boundary
  opened), so the next one they staff opens at 20:00 **today** — today's date,
  ~14 hours of notice. Sending them tomorrow's would mean a brigadir never gets
  a forecast for the shift they are about to begin.
- **Each unit's notice is committed as its DM goes out, and a retiring copy
  finishes its running jobs before it lets go of the jobs lock** (2026-11-06,
  the audit). The notice row is the guard against a second send, and it was
  committed once after the loop — so a deploy during the send let the next
  copy's catch-up find nothing recorded and DM every brigadir again.
  `scheduler.shutdown_scheduler` now waits up to `JOBS_DRAIN_S` (20 s) for jobs
  already running, then drops the lock; the supervisor's SIGKILL at 60 s is the
  backstop, and process death releases the lock anyway.
- **A unit already notified for that date is SKIPPED.** `last_notice` is the
  modal's own resend guard, read here as a hard skip rather than a confirm: a
  person who sent that unit's call by hand has already answered the question,
  and a job that fires twice must not DM the plant twice. **A send made by hand
  always wins.**
- **The audience mirrors the modal's pre-selection** — a forecast AND a claimed
  supervisor profile — so the clock can never reach somebody the button would
  have left unticked.
- **Two AppSetting rows, read AT FIRE TIME**: `forecast_autocall_enabled` and
  `forecast_autocall_capacity_pct` (the «Smena unumi» the counts are computed
  at). Pausing the send has to be an admin edit and not a deploy — this
  platform has no shell. An **absent row reads as ON at
  `forecast_autocall.DEFAULT_CAPACITY`**, which is **90%** from 2026-09-09 (the
  operator's call — a worker who is present is not productive for all 480
  minutes, and 100% assumed they were). **Consequence to know: every forecast
  count ROSE by about 11%** when this landed, because the same trudoyomkost is
  divided by 432 productive minutes instead of 480. A default only reaches a box
  with NO row, and the «Avto» chip writes one the moment anybody opens it, so the
  move off 100% carries a flag-guarded one-shot as well —
  `startup.set_forecast_autocall_capacity` (flag
  `forecast_autocall_capacity_90_2026_09_09_v1`), which states an END state,
  leaves `enabled` alone, and is what protects every LATER admin edit; changing
  the figure again needs a **NEW flag key**. The control is the «Avto» chip beside «Ertangi chaqiruv»
  on the forecast card (`GET`/`PUT /api/production/trudoyomkost/autocall`):
  readable by everyone who can open the page, writable by an ADMIN only, since
  it governs a plant-wide send.
- **`sent_by = AUTO_SENDER` (0)** is the sentinel actor — `ForecastCallNotice.sent_by`
  is a NOT NULL telegram id — and the modal prints «Avtomatik» for it instead
  of resolving a name that will never be found (`auto` on the row payload).
- **A boot inside `CATCHUP_MIN` (90 min) after a send time runs that send
  late.** A push to main restarts the unit and a cron fire time that passes
  while the process is down is simply dropped (memory jobstore, 5-minute
  misfire grace), so a deploy at 19:00 would otherwise cost the day's call
  entirely. Bounded, because "late" stops being a kindness before the middle of
  the night; it cannot double-send, because the per-unit skip above holds.
- Filed in the action register under the manual send's own action
  (`comms` / `notification.workers_called`, `source="system"`) — one act, one
  place, told apart by its source. A failed pass writes an `error` row rather
  than disappearing.
- Registered from BOTH entrypoints (`main.py` lifespan + `passenger_wsgi.py`)
  like every other boot job.


## A closed day shuts the «Zagruzka fayli» page too

From **2026-09-01** the day-close a supervisor presses on «Verifix to'g'irlash»
(`/staff`) locks `/production` for that (unit, date), exactly as it already
locked `/idle-cell`. Before this the two pages disagreed about the same closing:
ojidaniya was frozen while ПЛАН/ФАКТ, the staffing pins and the reconciliation
block stayed editable — so a number the unit had signed off on could still be
rewritten afterwards, by anyone, with nothing on screen saying the day was shut.

- **`services/idle_lock.py` is THE lock and it is UNCHANGED.** The page reads
  the existing ladder (`services/day_state.day_state`) through that one module
  rather than inventing a production closing of its own — the same reasoning
  the idle-cell lock was built on. A second switch would let the two disagree,
  and there is no way to render "the day is closed but also open". The name is
  now a misnomer (it serves two pages, not one); the module is not renamed
  because every consumer would have to move at once for a cosmetic gain.
- **All four per-day writers are guarded**: `override` (ПЛАН/ФАКТ),
  `wc-override`, `staffing`, `reconciliation`. The catalog endpoints are
  deliberately NOT — a catalog is configuration for every date, not a fact about
  this one, so a closed day must not lock it.
- **Closed is closed for admins too.** `wc-override` is admin-only and is still
  refused; an admin re-opens the day first, exactly as they do for ojidaniya.
  One ladder means one way back, and `POST /api/staff/approvals/reopen` is it —
  the SAME endpoint `/idle-cell` calls, never a second re-opening.
- **The dashboard publishes the lock** (`day` on `/api/production/dashboard`,
  from `idle_lock.day_info`), so the page states it ONCE at the top instead of
  leaving the reader to notice that saving stopped working. Banner, wording and
  the re-open button mirror `/idle-cell`, because it is the same act — only the
  hint line differs, since «kutishlar faqat ko'rish uchun» is the wrong sentence
  on a page that is not about waiting. A missing `day` reads as OPEN, so the
  page can only ever fail toward the behaviour it always had.
- **The affordances go, not just the saves.** `QtyCell` gains `readOnly`: on a
  closed day it renders an ordinary cell — no grid coordinates, no `cursor: cell`,
  no hover pencil, no tab stop. Leaving a spreadsheet editor over a cell whose
  save the API refuses teaches the operator that editing here silently does
  nothing.
- **A refusal is still possible and is SAID.** The page can be open when somebody
  else closes the day, and a spreadsheet cell commits on blur — so all three
  mutations carry `onError`, and `writeErr` (a twin of IdleCell's `errText`)
  reads the code off **`detail_raw`**: `utils/api.js` flattens every non-string
  `detail` to text and keeps the original there, so reading `detail` alone finds
  a JSON blob where the code should be. On `day_closed` it refetches, so the
  banner appears and the cells go read-only under the operator's hands.

## The «Yacheyka» pick on the «Zagruzka fayli» bar (2026-11-10)

The operator asked for a cell filter beside the brigadir picker. The bar's
chain is now plant → shift → brigadir → **cell** (`production_cell`, one
`cells.id` or none); a supervisor, who has no picker, gets the cell section
alone, and a leader gets it only when they run two or more cells.

- **A picked cell reads the page as that cell's leader reads it.** The pick
  goes to the server (`cell=`), and `_cell_pick` turns it into the same
  `wc_scope` / `group_scope` pair a leader's page is built from: the engine
  runs over the cell's work centres and the output loses the other groups'
  lines. So the KPI cards, «Команды», «Позиции», «Odamlar soni» and the Excel
  (`export.xlsx` takes `cell` too — the leader's file, hidden minutes as
  constants) all narrow together, and every figure left is the brigadir's.
  The dashboard says `scope.kind = "pick"`; the «Только ваши ячейки» banner is
  for a leader's own pin only, since the chip already names the pick. As on a
  leader's page, the «Arxiv» card is unit-wide and does not show.
- **What it offers**: `unit_cells` on every dashboard — every cell standing in
  the unit THAT day with a SAP code (`cell_lookup.unit_cells`; `by_sap` keeps
  one cell per work centre, so it cannot list them), a leader's own only. Each
  option prints the code and leader, then the work centre + letter the team
  card prints («9422 · Ivanov I. · A1431»). A pick the list no longer carries
  (another brigadir or day) is ignored by the server and dropped by the page.
- **Three cells are never offered** (`PICK_HIDDEN_CODES` in
  `routers/production.py`, 2026-11-24, the operator: «in workload file for
  Aripova Manzura can you remove the teams 0812 0822 2511 … it should not
  affect anything»): service cells of her unit with no positions on the page.
  Only this list loses them — they stay in the unit, and attendance, KPI and
  every загрузка figure read them as before. A new code there is one more
  entry in that set.
- **The «Odamlar soni» save takes the pick as well.** That save deletes a group
  pin its body does not list, and a narrowed page lists only the picked cell's
  groups — so without it an admin saving cell A's people would wipe the sibling
  letter's. With it the group rules are judged against the pick, exactly a
  leader's; the efficiency pin is NOT narrowed (it stays the unit's, the
  brigadir's and admin's as before). The per-row writes (ПЛАН/ФАКТ, the card
  pin, the catalog) name their own line or team and ignore it. The undo stack
  empties when the pick changes.
- The raw «Фаза» / «Заголовок» tabs ignore it, as they ignore the brigadir
  pick: they are a view of the file.

## «№» restarts at 1 inside each Команда (2026-11-12)

The operator: «by choosing a team it should start from 1 for everyone for
every team». The «Pozitsiyalar» table's «№» is the line's catalog number
(`pp_calc` `seq`) — until now it stayed so under a Команда filter, which left
a filtered table reading 4, 9, 17…. **With a Команда filter on, «№» is the
line's place among its OWN Команда's lines in catalog order** (`teamSeq` in
`Production.jsx`): every team reads 1…n, and with two teams picked each
starts at 1. Like the catalog number it belongs to the line, not to the
screen — a search or a sort never renumbers it, and sorting on «№» still
gives catalog order. No filter → the catalog number, as before. The ABC
Excel has no «№» column (Excel's own row numbers), so the file is unchanged.

## On a phone (2026-11-20)

See `docs/leader-phone.md` — «Zagruzka fayli» on a phone (cells by code, positions as cards, «Odamlar soni» hidden for leaders) and the «—» empty day for non-admins (every width). md+ is unchanged.

## The positions table is typed like a spreadsheet (2026-11-24)

The operator: «can we write it in easier way, not first click edit it or smth
else — like a spreadsheet». Every typed cell of the «Pozitsiyalar» table
(ПЛАН, ФАКТ, «Navbat», a container's «sig'im») is `QtyCell` in
`pages/Production.jsx`, and it now opens on ONE click or tap, its whole value
selected, so what is typed replaces it. Before, a click only selected the cell
and a double-click (or a second tap) opened it, behind a hover pencil and a
«Qo'lda o'zgartirish» tooltip on every cell — both are gone; an editable cell
outlines itself under a pointer instead (`.qty-cell` in `index.css`).

- Enter commits and goes down (Shift+Enter up), Tab right, ↑ ↓ commit and move
  by row, ← → move once the caret is at the edge (or on the just-opened,
  all-selected value), Escape cancels.
- A cell reached by the keys is SELECTED (gold ring): a digit opens it on that
  digit, Enter / F2 on its value, Delete clears it — unchanged.
- **A block pasted from Excel fills the grid** (`pastedGrid` / `pasteGrid`):
  tabs step right, new lines step down, from the cell it lands on; each cell is
  saved — and undone — on its own through its own `onSave`, a cell the block
  reaches that is not editable (a closed day) is skipped. One pasted value is
  that cell's.
- **«Faza» (`op`) is typed the same way** (2026-11-24, the operator: «i want to
  change just faza»): the same `QtyCell` with `text` — saved as typed, trimmed,
  a blank clears it — through the catalog's own whole-line edit
  (`PUT /admin/production/catalog/{id}` `{op}`), so it is editable for whoever
  may edit the catalog on that day; the SAP-codes grant's door carries the code
  alone, so for its holders the cell stays read-only.
- The phone cards (`QtyField`, below md) are untouched.

## A lettered team's letters are teams of their own in «Jamoa» (2026-12-01)

The operator, with a screenshot of the «Zagruzka fayli» «Jamoa» filter: «add b
team here». The filter now lists, right after a work centre, each GROUP letter
its lines carry as an entry of its own — «A2733 · B», named by that letter's
cell leader — beside the whole team «A2733». Picking a letter shows only the
lines carrying it (an unlettered line of that work centre is not in it); the
whole team still shows every line. A letter is offered only when some line
carries it, so the list never holds a team with nothing behind it. Its key is
`${wc}|${letter}` (`gKey`, the same key the «Navbat» dialog uses, so opening it
with one letter picked starts on that letter); «№» counts 1…n inside the letter
(`letterSeq`), as it does inside a team.

## A cell keeps its team on the page with no SKU left (2026-12-02)

The operator, after an admin moved all seven lines of A14312 (cell 4323,
Akbarov Tursunali) to A1437 and the team vanished from «Odamlar soni»: «don't
stop showing the cells even after there's not any SKU left on that cell».
Until then a team stood on the «Zagruzka fayli» page only while it was in the
unit's work-centre register, carried plan minutes that day, or held a typed
«O.soni» (`pp_calc.compute_dashboard`), and most units have no register.

- **Every cell of the unit ON the day counted in the загрузка (`in_load`)
  is now a team of the page** (`production._build_dashboard`, `cell_wcs`):
  passed to the engine like a register row with штатка 0, spelled as the
  register, the catalog or a pin already spells its code (`norm_code`), cut to
  a leader's cells like everything else. A cell with `in_load` off is not added,
  and a cell the catalog already names by its VERIFIX code (Axmedova's lines,
  left as is on 2 Dec) is not added beside that code.
- **Nothing about the headcount rule changes.** On a day with a plan elsewhere
  such a row is `people_locked` — «Rejada yo'q», no box, counted nowhere (the
  2026-10-26 ruling); on a unit-day that plans nothing it takes a pin like any
  team. It adds 0 minutes, so no load, ΣN or «Bajarish %» moves. The team
  is back among the catalog form's «Команда» choices too (`wcPickOpts`).
- **`cell_only`** marks a row that is on the panel only as a cell (not
  registered, no plan minutes, no typed pin) — exactly the rows the page did
  not show before. `auto_check_report.panel` leaves them out, so its «was it
  on the tab» test still means «could it have been typed».
- Test: `tests/test_cell_teams_on_page.py`.

## «ПЛАН из SAP» — a unit whose ПЛАН IS the SAP number, ФАКТ typed (`sap_qty`, 2026-12-07)

The operator, for Suvonov Elshod's unit: «Plan and Actual column … not written
by hand … the plans … should take from SAP plan, and fact … from SAP fact».
Asked, they chose: a per-unit admin switch (on for Suvonov), from the day it is
switched on (past days keep the typed numbers they were read with), the «SAP»
columns kept as they are, and «in the product no sap code don't touch the plan
and actual … it should be easy to supervisors to write the plan for that
products». The same day, after it shipped (v4.786.0) with ФАКТ from SAP too:
«we have to open the actual written by hand» — so from v4.800.0 ФАКТ is typed
on every line again and only ПЛАН is SAP's. (Nothing was lost: a ФАКТ typed
while it was locked was refused, and every typed value stayed stored.)

- **The rule, on a switched-on unit-day.** A line WITH a SAP code: ПЛАН =
  `pp_daily.plan_qty` for its (SAP code, Команда) — exactly the «SAP reja»
  column — and 0 (printed «—») where the file has no row; a typed ПЛАН
  (`pp_line_daily.plan_override`, the group's `plan_override`) is ignored but
  kept stored. ФАКТ is TYPED, exactly as on any unit. The per-line «auto-fill»
  flag is not consulted. A CODE-LESS line (`pp_calc.is_local_key`) is typed as
  everywhere. It overrides `TYPED_ONLY_FROM` for that unit-day's ПЛАН only.
- **ONE place** — `services/sap_qty.py`: `on_day(eras, unit, day)` is the
  question; `shared_row` / `line_row` turn a unit's quantity reads into what
  `pp_calc._line_minutes` already understands (the ПЛАН snapshot flagged
  «typed», so no gate silences it; a typed per-line ПЛАН dropped, ФАКТ kept). Every builder of those
  inputs goes through it — `zagruzka_source._labor_inputs` (the загрузка, Plan
  bajarish, «Nuqsonlar», the shift report, the container flow, KPI),
  `/live` (`live_overview`), `/zagruzka-cell` — and the Positions table through
  `compute_dashboard(sap_qty=…)`, which marks such a row `sap_locked`. A new
  builder of `shared` / `per_line` must call it too, or it answers the unit-day
  the typed way.
- **Stored as ERAS** in ONE `app_settings` row, `pp_sap_qty_units`:
  `{"<unit id>": [["2026-12-07", null], …]}` (from, until inclusive). ON opens an
  era from today (Tashkent date); OFF closes it at YESTERDAY, so today reads
  typed again. A past era is never rewritten — switching off and on again moves
  no day already read. A switch drops `labor_kept`'s kept minutes (they are
  stamped by the quantity rows, not by this).
- **The switch**: «SAP avto-to'ldirish» register on `/panel/production`, column
  «Reja» (Qo'lda · SAP'dan, «{date} dan» beside it), asked through a
  `ConfirmDialog`; `PUT /admin/production/sap-qty {manager_id, on}` (the tab's
  `_verify_admin`, Jurnal `production.sap_qty_set`); `GET
  /admin/production/autofill` carries `sap_qty` / `sap_qty_from` per unit.
  It is independent of «auto-fill»: a unit the upload does not reach has no
  SAP numbers, so its SAP-coded lines read 0.
- **The page**: a `sap_locked` row's ПЛАН cell is read-only (table and
  phone card), its ФАКТ cell typed as ever, with the tooltip `production.qty.sapLocked`; spreadsheet paste
  skips them (a read-only `QtyCell` has no grid coordinates). The «SAP» columns
  stay; «SAP reja»'s red gap is 0 by construction. `POST /api/production/override`
  answers **409 `sap_qty_locked`** for ПЛАН on such a line; ФАКТ, «Kontiner
  krishka» and «Navbat» are still typed.
- **Known**: lines of one SKU at one Команда all read the same SAP number (the
  фаза join's own key), so such a pair counts the file's number once per line.
- Suvonov Elshod OF switched on from 2026-12-07 by `startup.sap_qty_suvonov_on`
  (flag `oneshot:sap_qty_suvonov_dec07`, `later`). Tests: `tests/test_sap_qty.py`.
- **…and switched OFF from 2026-12-08** — the operator: «make for him write the
  plan written». `startup.sap_qty_suvonov_off` (flag
  `oneshot:sap_qty_suvonov_off_dec08`, `later`) presses the switch off as from
  8 Dec: his era is 7 Dec alone (the 7th keeps the SAP ПЛАН it was read with),
  and from the 8th his ПЛАН and ФАКТ are typed like any unit's. No unit is on
  the switch now; it stays on the register for the next one.
- **…and on again for 9 Dec ALONE** — the operator, having uploaded the 9th's
  files: «mirror sap plans for plans». `startup.sap_qty_suvonov_dec09` (flag
  `oneshot:sap_qty_suvonov_dec09_only`, `later`) switches him on as from the
  9th and off as from the 10th, era [9 Dec, 9 Dec]: the 9th's coded ПЛАН is
  the «SAP reja» column, typed again from the 10th. Nothing had been typed for
  the 9th (checked on production first), so nothing was hidden.

## «Manba» is back — where a line's ПЛАН came from (2026-12-15)

The operator, on «Zagruzka fayli»: «add the one column … if its SAP plan or by
hand» — and «I think we had this kind of column before». We had: «Manba»
(`autofill`) answered whether the file filled ПЛАН/ФАКТ, and from
`TYPED_ONLY_FROM` (5 Nov) it was simply not drawn, since the file filled
nothing. Asked about a third state, «limit», the operator chose SAP / Qo'lda
only — nothing on the platform marks a «limit» product.

- **One answer, `planSource(r, typedOnly)`** in `pages/Production.jsx` — the
  cell, the sort and the Excel cell all read it. On a typed-only day: «SAP»
  where the row is `sap_locked` (a «ПЛАН из SAP» unit-day, `sap_qty`), «Qo'lda»
  where its ПЛАН was typed (`plan_overridden`), «—» where nobody typed one. On a
  day before 5 Nov it is the old answer, the line's auto-fill switch
  (`sap_filled`). It speaks of ПЛАН alone now: ФАКТ is typed on every line.
  (Superseded the same day: «—» is gone, an untyped line reads «Qo'lda».)
- **Shown to everybody by default** — no longer an admin-only default. A column
  choice SAVED before then hid it without anybody choosing to, so (the operator,
  same day: «show this to all supervisors and editable») a saved list without
  the `manba` stamp shows it once; every picker save now writes `manba: 1`, so
  hiding it again afterwards stands. Nothing on the server changed.

### …and EDITABLE, per line — a mark, not a source (2026-12-15, same day)

The operator: «how can I change it … make it editable». Asked, they chose:
**admins and brigadirs** switch it, **from today on**.

- **The cell** is ONE `SegmentedToggle` «SAP · Qo'lda» on EVERY row (the
  operator, same day: «make it all same SAP and qo'lda» — the old chip and
  «—» are gone; a line nobody typed reads «Qo'lda»). It moves for an admin or
  the unit's brigadir (`can_sap_line` on the payload) on an open day, today or
  later, a typed-only day, a SAP-coded line; anywhere else it shows its side and
  greys the other, the reason in the tooltip (`sapLineLock` — role, closed day,
  past day, no SAP code, unit switched whole). A press asks first
  (`ConfirmDialog` — it changes every day from today, not only the one on
  screen). A unit switched whole on `/panel/production` («ПЛАН из SAP») shows
  «SAP» on every coded line, not switchable here.
- **A LABEL only** (the operator, the same evening: «just column for now …
  after changing it should not effect plan and actual»). It shipped in v4.874.0
  making a «SAP» line read its own «SAP reja» as ПЛАН, read-only, in every
  загрузка reader; v4.875.0 took that out whole — `pp_calc` reads the mark into
  the row's `sap_line` and nothing else, the three builders and `/override`'s
  guard are back to their code before the switch (`sap_qty.apply_lines` is
  gone). ПЛАН and ФАКТ stay typed on every line, marked or not; a line marked
  while it moved numbers reads its typed ПЛАН again. Only the unit switch
  («ПЛАН из SAP», `sap_locked`) still moves a plan.
- **Stored as ERAS per line** in `app_settings` `pp_sap_qty_lines`
  (`{"<unit>": {"<wc>\t<qty_key>\t<line_key>": [[from, until], …]}}`), the
  unit switch's own era rule (`sap_qty._switch`): ON from today, OFF closes at
  yesterday, a past era never rewritten. A line is the identity its typed
  numbers are stored under (`pp_calc.line_keys`), so a renamed line or one whose
  Трудоемкость changed loses its mark («Qo'lda» again).
- **Door**: `POST /api/production/sap-line {date, sap_code, work_center,
  line_key, on}` — role `admin` / `supervisor` or `page.admin.production`
  (`sap_qty.LINE_ROLES`), `date` ≥ today, the day open; Jurnal
  `production.sap_line_set`.
- **What reads it**: the Positions table alone — `compute_dashboard(sap_lines=…)`
  puts the mark on the row (`sap_line`), `planSource` draws «SAP» for it.
  Tests: `tests/test_sap_qty.py`.

## «Manba» «SAP» LOCKS ПЛАН — Abdukarimov Sanjar's and Erkanboyev Zafarjon's units (2026-12-16)

The operator: «for Abdukarimov Sanjar, which in manba choosed SAP close the plan
but dont touch actual … the supervisor should not touch the plan except the
manual ones». Asked, they chose ПЛАН = the line's «SAP reja», from today.

- **The rule** (`services/sap_qty.py`, `LOCK_UNITS` / `LOCK_FROM` = 2026-12-16):
  on a named unit, a line marked «SAP» on «Manba» reads its ПЛАН from the file —
  its own «SAP reja» (`pp_calc.line_sap`; after the «К3» rule, which is in the
  stored snapshot), 0 where the file has no row — read-only on the page
  (`sap_locked`) and refused on write (`sap_qty_locked`). ФАКТ stays typed. A
  «Qo'lda» line, and a code-less one, are typed as before.
- **The загрузка counts it**: `sap_qty.lock_eras` (the marks cut to these units
  and to `LOCK_FROM`) runs through `sap_qty.apply_lines` in every reader —
  `zagruzka_source._labor_inputs`, `/live`, `/zagruzka-cell` — and
  `compute_dashboard(sap_lock_lines=…)` on the table: the v4.874.0 code, taken
  back by v4.875.0 everywhere and brought back for this unit only.
- Every other unit's mark is still a LABEL. The page words the switch and the
  column's hint by `sap_line_locks` on the payload (`sap_qty.locks_on`).
- **Erkanboyev Zafarjon's unit too** (v4.887.0, the same day — «do the same for
  Erkanboyev Zafar»): one more name in `LOCK_UNITS`, the same `LOCK_FROM`.
- Another unit is one more name in `LOCK_UNITS`.
- **Abdukarimov Sanjar's unit TAKEN OUT the same evening (v4.901.2).** His
  load read 94 % in the morning and 37 % in the evening: 43 of his A1871 lines
  were marked «SAP» on 15.12 (14:18–14:23) while A1871's plan is typed by hand
  (08:33–08:39 on 16.12) and SAP has almost nothing there, so from the lock
  (10:53) those lines read a ПЛАН of ~0. The operator: «just give that 94%».
  His marks are a label again — every line's ПЛАН is typed; nothing stored
  moved.
- **…and PUT BACK an hour later (v4.901.3).** The real fault was his «SAP
  reja»: every one of his 118 SAP rows for 16.12 read 0. The 16.12 files were
  uploaded again at 22:41 while the release-time shift rule (v4.901.0,
  `sap_shift`) was live, and his products for 16.12 had all been released the
  evening before, so the rule left none. The v4.901.1 restate did nothing —
  `_backfill_manager` skips a unit off auto-fill, and his is filled by named
  uploads. `startup.sap_shift_undo_abdukarimov` (flag `…_dec16_v2`) re-joined
  every pair his catalogs held from 16.12 through `_rejoin_lines(force=True)`.
  The operator: «Abdukarimov Sanjar should work only with SAP, but just dont
  touch to the manual ones» — he is in `LOCK_UNITS` again: a «SAP» line reads
  its «SAP reja», a «Qo'lda» line its typed ПЛАН.
- **The plan stayed 0 for another reason** — the 16.12 фаза re-uploaded at
  22:41 (`faza_2026-12-16_faza.xlsx`) carries an extra column at D, so
  `_extract_faza`'s fixed col E read the name: every one of its 2,735 stored
  operations has plan 0, for the WHOLE plant (2 of 19 units with any «SAP
  reja» on 16.12). Not fixed in code; a standard-layout file restores it.
- **…and his 16.12 is FROZEN as it stands (v4.901.4, `services/sap_freeze.py`).**
  The operator: «lock it, today's work is finished — even if a new SAP plan is
  added, don't touch it»; asked which state, «the current one». No upload
  (`_ingest_for_manager`, the catalog backfill too) and no re-join
  (`_rejoin_lines`) writes his 16.12 `pp_daily` rows. Another unit-day is one
  entry in `FROZEN`.
- **Maksumov Sanjar's team B2881 — added and TAKEN BACK the same day**
  (v4.891.0 the lock, v4.892–4.894 F00000133 · S00000272 · S00000267 read
  grams → kg; all reverted in v4.895.1 on the operator's word: «give back all
  change for Maksumov Sanjar for that team B2881 … in the morning these teams
  load was 112%»). His unit is not locked and no SAP figure is converted.
- **…and LOCKED AGAIN the same evening, B2881 only** (v4.897.0): once B2881's
  «SAP reja» read in the brigadir's units (`pp_calc.STEP_DIV` / `STEP_GRAMS`,
  v4.896.x), the operator: «for this team change the source to the SAP from
  manual». `LOCK_WCS = {"Maksumov Sanjar": ("B2881",)}` is back (a unit named
  there locks on those work centres only; the page's confirm says so per row),
  and `startup.maksumov_b2881_source_sap` marked every SAP-coded B2881 line
  «SAP» from 16 Dec. Code-less lines stay typed; his other teams are untouched.

- **…and «Manba» is TAKEN OFF his page (2026-12-18).** The operator: «for
  Erkanboyev Zafar's workload file take out only for him the source column, and
  he cannot write in the plan which in source is SAP; in the manual part he has
  to be able to write». The plan half was already in force (he is in
  `LOCK_UNITS`). On a unit named in `sap_qty.MANBA_HIDDEN` the «Manba» column
  is not drawn for anybody but an admin (`page_admin` on `production` —
  `manba_hidden` on the payload puts it among the page's `absentCols`, so the
  picker and the Excel lose it too), `can_sap_line` is false, and
  `POST /api/production/sap-line` answers 403 for such a viewer — so he cannot
  turn a «SAP» line «Qo'lda» to type its ПЛАН. His «SAP» lines stay read-only,
  his «Qo'lda» and code-less lines typed; admins still see and set the marks.
  Another unit is one more name there (it must also be in `LOCK_UNITS`).
- **…and Aripova Manzura's unit, from 2026-12-19 (v4.937.0).** The operator:
  «close the page for writing plan, in source which written SAP it should read
  sap plan, the manual part they have to write it by themselves, and moreover
  take out the source column for them». Erkanboyev's two halves at once: her
  name in `LOCK_UNITS` and in `MANBA_HIDDEN`. Her lock starts on THAT day, not
  `LOCK_FROM` — `LOCK_UNIT_FROM` gives a unit its own first day
  (`sap_qty.lock_from`, read by `lock_eras` and `locks_on`), so her 16–18 Dec
  keep the typed ПЛАН they were read with. Only her lines already marked «SAP»
  lock; her «Qo'lda» and code-less lines stay typed, and only an admin can
  change a mark now.
- **…and Raximova Kamola's unit, from 2026-12-21 (v4.955.0).** The operator:
  «can you make same for RAXIMOVA KAMOLA». The same two halves, her own first
  day in `LOCK_UNIT_FROM`. Named in both spellings (`_RAXIMOVA`): «Рахимова»
  folds to «rakhimova», «Raximova» to «raximova».
- **…and Niyozov Izzatilla's unit, from 2026-12-21 (v4.966.0).** The operator:
  «do the same for Niyozov Izzatulla» — all three at once: the lock
  (`LOCK_UNITS`, `LOCK_UNIT_FROM` 21 Dec), «Manba» hidden (`MANBA_HIDDEN`) and
  the «SAP reja» mirror (`sap_mirror.UNITS`), so his two load cards agree.
  Named as the code spells him and as the operator did (`_NIYOZOV`).
- **…and Artikova Masuda's units, both shifts (№2 and №32), from 2026-12-21
  (v4.972.0).** The operator: «do it For Arikova Masuda» — the same three:
  lock from 21 Dec, «Manba» hidden, «SAP reja» mirrored (`_ARTIKOVA`; a name
  match covers both her units, since the shift-2 one carries her name too).

## «SAP reja» from «Manba» — a trial on four units: Talipova Mamura, Erkanboyev Zafarjon, Abdukarimov Sanjar, Aripova Manzura (2026-12-15)

The operator: «don't touch the SAP plans for which we know from Manba, and the
products which [are] written manual copy the plan to [SAP] plan — only for
Talipova Mamura, I want to test it … show it only to admins». Asked, they chose
this outcome (line A marked «SAP»: ПЛАН 100, SAP reja 120 → stays 120; line B
«Qo'lda»: ПЛАН 50, SAP reja 0 → shows 50).

- **The rule** (`pp_calc.compute_dashboard(sap_mirror_manual=True)`): a line
  marked «SAP» on «Manba» (or under the unit's «ПЛАН из SAP») keeps the file's
  «SAP reja»; every other line — «Qo'lda», a code-less one included — shows its
  typed ПЛАН there, the file's «SAP reja» where nobody typed one (2026-12-17 — it was «—»). Row flag `sap_mirrored`; the
  page draws such a number with a gold pencil and a tooltip
  (`production.sapCol.mirrored`). ПЛАН and ФАКТ never move.
- **Who and where** (`services/sap_mirror.applies`): the unit whose name folds
  to «Talipova Mamura» (`UNITS`, matched like the Suvonov one-shots). Shipped
  for admins alone (v4.876.0); the same evening the operator, having looked:
  «ok I like it, now others can also see that» — from v4.876.1 every viewer of
  the unit reads it (whoever is served the «SAP» columns at all —
  `production.SAP_ROLES`: the brigadir, her leaders, the shift managers).
- **…and Erkanboyev Zafarjon's unit** (v4.877.0, the operator: «next is
  Erkanboyev Zafar») — the second name in `UNITS`; the same rule, every viewer.
- **…and Abdukarimov Sanjar's unit** (v4.878.0, «next is Abdukarimov Sanjar»)
  — the third name in `UNITS`.
- **…and Aripova Manzura's unit** (v4.879.0, «next is Aripova Manzura») — the
  fourth name in `UNITS`.
- **…and Raximova Kamola's unit** (v4.956.0, 2026-12-21). Once her «SAP»
  lines locked (v4.955.0) the operator asked why «O'rtacha yuklanish» read 97 %
  and «O'rtacha yuklanish · SAP» 86 % — her «Qo'lda» lines still showed the
  file's number in «SAP reja». She is in `UNITS` now (both spellings), like
  Aripova Manzura, so the two cards differ only by «Qo'lda» lines nobody typed
  a ПЛАН for (they keep the file's «SAP reja», ПЛАН 0).
- **A line nobody typed a ПЛАН for keeps the file's «SAP reja»** (2026-12-17 —
  it read «—»): Aripova Manzura's «Яблочный джем» F00000563 at A0081, «Qo'lda»
  and untyped, showed «—» while the фаза file has order 1869305 for 30 on
  17.12 («why … SAP plan not visible for today»). Only a TYPED ПЛАН replaces
  the file's number now; such a row is not `sap_mirrored` (no gold pencil).
- **A VIEW, nothing stored**: it rewrites the rows of that one read, so the
  column, its red gap (0 on a mirrored line) and the two «· SAP» cards agree
  on every screen, and the Excel the page builds carries the same. No
  загрузка figure, report or API reads it. Widen = a name in `UNITS`; end =
  empty it. Tests: `tests/test_sap_qty.py` (`MirrorTrial`).

## «К3» orders left out of «SAP reja» — Talipova Mamura's and Abdukarimov Sanjar's units (2026-12-15)

The operator, on «Яблочный кекс new» F00000303 at team A1461, 15 Dec: the фаза
file carries two orders there — «# Яблочный кекс new» 40 and «# Яблочный кекс
new К3» 21 — and «SAP reja» read 61. The «К3» order is not this unit's product
to count, so it must read 40: «remove or just minus this К3 products from this
products, only for Talipova Mamura».

- **The rule** (`services/sap_k3.py`): on a unit named in `UNITS` (Talipova
  Mamura's), from `FROM` = 2026-12-15, an operation whose Наименование carries
  «К3» as a word — Cyrillic or Latin К, then the digit 3 or the letter З
  (`is_k3`; «К30», «АК3» are not) — is left out of the fold
  (`production._scoped_faza`, `drop_k3`, asked by `_ingest_for_manager` and
  `_rejoin_lines`). Its plan AND its order's «Поставлено» go, so «SAP reja»
  and «SAP fakt» lose the same order.
- **Only beside a plain order** (v4.881.0, the same evening): a «К3» operation
  is dropped only where the same (SKU, work centre) also has one without «К3»
  — «take another without К3». A product whose orders at a team are ALL «К3»
  keeps them: «Меренгивой рулет мини» F00001293 at A1463 had only «# Рулет
  Меренговый Кз» 120, and v4.880.0's drop-every-«К3» left its «SAP reja» empty
  («why is the plan not coming»). The restatement ran again
  (flag `oneshot:sap_k3_talipova_dec15_v2`).
- The stored фаза rows now hand their Наименование to the fold
  (`_load_slices` keeps `name`), which is what lets a re-join read it.
- **Days from 15 Dec were restated once** at the deploy
  (`startup.sap_k3_talipova_dec15`, flag `oneshot:sap_k3_talipova_dec15`,
  through `_backfill_manager` — the SAP columns only; no typed ПЛАН/ФАКТ is
  cleared or moved). A day before keeps what it was stored with.
- ПЛАН and ФАКТ are typed and never read the file — neither moves. The raw
  «Faza» tab still lists every row: it is the file, not the fold.
- **Abdukarimov Sanjar's unit too** (v4.882.0, the same evening — «do the same
  only for Abdukarimov Sanjar»): `UNITS` names both, the same rule and the same
  `FROM`; the flag became `oneshot:sap_k3_talipova_dec15_v3`, so his days from
  15 Dec were restated (hers again, which changes nothing).
- Another unit is one more name in `UNITS`.

## An order counts for the shift SAP released it for — Abdukarimov Sanjar's unit (2026-12-16, `services/sap_shift.py`)

The operator: brigadirs of the two shifts make the same products under the
same SAP code (S… sub-codes most of all), so one shift's order landed in the
other shift's «SAP reja» too. Which shift an order is for is the clock time SAP
RELEASED it — the заголовок's «Время создания». On the 16.12 file the
S-codes due that day came at 17:xx and 21:xx on the 15th and 03:00–05:59 on
the 16th. Asked, the operator chose:

- **released 00:00 … 14:59 → shift 1, 15:00 … 23:59 → shift 2**
  (`CUT_HOUR` = 15; the clock alone, not the date), both shifts separated,
  S- and F-codes alike, **only Abdukarimov Sanjar's unit for now** (`UNITS`),
  from `FROM` = 16.12.
- The parser reads «Время создания» by its header (`pp_parser._ZG_MADE_HEADS`)
  as «HH:MM» and keeps it as the 10th field of every stored заголовок row
  («Создан» on the raw view); `_load_slices` / `_stored_slices` hand it to the
  фаза operations as `made` (`sap_shift.stamp`), and `_scoped_faza(shift=…)`
  leaves out every operation whose order is for the OTHER shift than the unit's
  own `managers.shift` — its plan and its order's «Поставлено», so «SAP reja»
  and «SAP fakt» lose the same order. Called by the upload and the re-join.
- An order with no known time (a заголовок stored before 16.12's release, a
  file without the column) is KEPT; a unit with no shift set is untouched.
  So **16.12 reads as before until its фаза AND заголовок are uploaded again**
  (a заголовок-only upload restates nothing).
- ПЛАН is typed, except on a «Manba» «SAP» line of a locked unit (Abdukarimov's
  is) — there ПЛАН is the «SAP reja» and follows.
- Another unit is one more name in `UNITS`. Tests: `tests/test_sap_shift.py`.

> **TAKEN BACK the same evening (v4.901.1).** After a re-upload his «SAP
> reja» read 37 where the morning showed 94; the operator: «undo that
> thing … make it 94». `sap_shift.UNITS` is empty — no unit is cut by release
> time; the parser still keeps «Время создания» on stored заголовок rows. His
> days from 16.12 were restated once from the stored files
> (`startup.sap_shift_undo_abdukarimov`, flag
> `oneshot:sap_shift_undo_abdukarimov_dec16`, through `_backfill_manager` — the
> SAP columns only).

### …and his 17.12: four products' «SAP reja» set by hand, the day FROZEN (2026-12-18)

The operator: the 17.12 file counted the second shift's orders into his plan —
«F00000479 sap plan was 400, 42 was for the 2 shift», F00000457 400 (17 for
shift 2), F00000482 180 (not 187), F00000519 900 (93 for shift 2).
`startup.sap_set_abdukarimov_dec17` (flag `oneshot:sap_set_abdukarimov_dec17`,
DM'd before → after) set `pp_daily.plan_qty` of those four codes at every work
centre of his 17.12 (A1283 · A28910 · A28911; A2891 · A2899 for F00000519 —
the фаза grain repeats one number per team) to 400 / 400 / 180 / 900, and
`sap_freeze.FROZEN` names his 17.12 beside the 16th, so no upload or re-join
writes that day again — «SAP fakt» included. Typed ПЛАН/ФАКТ untouched; his
«Manba» «SAP» lines read ПЛАН from these rows, so they follow.

**…and his 18.12, the same mistake** (2026-12-19): F00000519 1005 → 900 (105
was shift 2's), F00000479 503 → 480 (its 0020 and 0040 steps), F00000457
473 → 460 — `startup.sap_set_abdukarimov_dec18` (flag
`oneshot:sap_set_abdukarimov_dec18`), every team of the code (A1283 · A28910 ·
A28911; A2891 · A2899), and `sap_freeze.FROZEN` names 18.12 too.

**…and his 19.12** (2026-12-20): F00000519 854 → 800 (54 was shift 2's) —
`startup.sap_set_abdukarimov_dec19` (flag `oneshot:sap_set_abdukarimov_dec19`),
every team of the code, and `sap_freeze.FROZEN` names 19.12 too.

**…and his 20.12** (2026-12-21): F00000457 → 280, F00000482 → 180,
F00000469 → 60 — `startup.sap_set_abdukarimov_dec20` (flag
`oneshot:sap_set_abdukarimov_dec20`), every team of each code, and
`sap_freeze.FROZEN` names 20.12 too.

**…and his 21.12** (2026-12-22): F00000473 → 60 (written «F000000473»),
F00000482 → 180, F00000457 → 340, F00000480 → 160, F00000479 → 340 —
`startup.sap_set_abdukarimov_dec21` (flag `oneshot:sap_set_abdukarimov_dec21`),
every team of each code, and `sap_freeze.FROZEN` names 21.12 too.

## …by its RELEASE BATCH, at the teams a pair shares — Niyozov Izzatilla s1 · Olishev Islom s2 (2026-12-21, `services/sap_shift.py`)

The operator: Niyozov Izzatilla's «Zagruzka fayli» and Olishev Islom's (his
shift-2 pair) read each other's SAP plan — they share teams (B2942, B2943 …)
and the фаза file names no shift, so both units were handed every order there.
Asked to split by release time, the 21.12 files were read first (the report
door, two SELECTs): the 15:00 clock cut above is BACKWARDS — at B2942/B2943
most SKUs come as TWO orders, a large one released 21:57 the EVENING BEFORE
(Булочка с орехом 2720, Ватрушка 1440) and a smaller one released 08:31 ON
THE DUE DAY (1532, 794); the 08:31 batch reaches Olishev's and the shared teams
only, never Raximova Kamola's shift-1-only unit, whose orders are ~78 % evening
releases. The operator: «build it».

- **The rule** (`order_shifts`): an order released ON its due day from 06:00
  (`MORNING_HOUR`) → shift 2 — the morning batch and the later ones (13:28,
  the 17:23 top-ups, 18:37 on 17–20.12: an order released that afternoon for
  the same day only the evening shift can make); every other order — the
  evening before, the night of the due day, any earlier day → shift 1.
- **The date is read off the order numbers.** The stored заголовок keeps only
  «Время создания» (HH:MM, index 9). SAP numbers orders in sequence, so the
  day's orders sorted by number start a new calendar day wherever the clock
  falls back by more than an hour (`WRAP_MIN`: 21:57 → 02:10). The LAST run is
  the due day's own releases when it STARTS before 12:00 (`DAY_START_BEFORE` —
  it opens with the night or morning release, 00:41 … 09:52 on 16–21.12);
  starting later it is the day before's, and every order is shift 1. A day with
  no fall-back at all, an order with no time or a non-numeric number: kept by
  both.
- **Only at the teams BOTH units hold that day** (`Scope.shared` — each unit's
  work centres ∪ catalog, `_unit_sap_scope`); a team one unit alone holds keeps
  every order. `PAIRS` names (shift-1 unit, shift-2 unit); another pair is one
  more entry. From `FROM` = 16.12 (the first day the time was stored).
- Applied in `_scoped_faza(shift=Scope)` — the upload and the re-join; its plan
  and its order's «Поставлено» go together, so «SAP reja» and «SAP fakt» lose
  the same order. Typed ПЛАН/ФАКТ never move; a «Manba» «SAP» line of a locked
  unit reads «SAP reja» and follows.
- **21.12 as measured:** at the shared teams shift 1 keeps 38 650, shift 2
  12 387 (each unit read 51 037 there before).
- Their days from 16.12 were re-joined once at the deploy
  (`startup.sap_shift_niyozov_olishev`, flag
  `oneshot:sap_shift_niyozov_olishev_dec21`, through `_rejoin_lines(force=True)`
  — the SAP columns only), DM'd before → after per unit.
- **v2 the same day (v4.962.1):** checked on production after v1, the paired
  products split exactly (Булочка с орехом 2720 / 1532), but a product whose
  every order went to shift 1 (Булочка с сосиской 2050, the Расстегай lines)
  still read its old figure on Olishev's unit too — the re-join writes only
  what the fold hands a unit. `_rejoin_lines(zero_missing=True)` writes such
  a pair 0 at the shared teams; restated again (flag `…_dec21_v2`). An upload
  in mode «both» already restates a day whole, so new days need nothing.
- **v3 the same day (v4.964.1):** after v2, 17–20.12 gave Olishev 0 at the
  shared teams — those days' files (re-uploaded later) hold the due day's
  afternoon releases too, and v1's guard «a last run holding a release from
  15:00 is the day before's» swallowed the whole due day. The guard is now the
  run's START (before 12:00). At B2942, by order: shift 1 ≈ 19.6–21.8 k every
  day (the evening batch), shift 2 6.7–19.4 k (16 and 21.12 were uploaded in
  the morning, before the afternoon batches). Restated again (flag `…_v3`).
- **v4 (v4.965.1, the same afternoon):** after v3, 20.12 split but 17–19.12 still gave
  shift 2 nothing. The runs were read over the WHOLE plant's orders of the day,
  whose odd releases broke them; they are now read over the orders at the
  shared teams alone (`_scoped_faza`), which split every day 16–21.12 when
  checked against the stored files. Restated again (flag `…_v4`).
- Tests: `tests/test_sap_shift.py` (21.12's real releases as the fixture).

## An order counted at another team — Raximova Kamola's F00000239 / F00001292 at B8613 (2026-12-21, `services/sap_order_wc.py`)

The operator: Raximova Kamola's «Блинчик мясо» F00000239 and «Блинчик с
творог» F00001292 stand at her team B8613, but SAP files their orders under
Kamolova Nargiza's team B1864 — on 21.12 orders 1875492 and 1875493 (step 0020,
4000 each); «take those to the sap plan for that team for B8613». So
`sap_order_wc.ORDER_WC` names order → work centre, and `production._scoped_faza`
rewrites the operation's team before any unit's cut: the order counts ONCE, at
B8613 (Raximova «SAP reja» 4000 · 4000) and no longer at B1864 (Kamolova 8000 →
4000, 7500 → 3500). Typed ПЛАН / ФАКТ and the raw «Faza» tab do not move.
21.12 was re-joined once at the deploy for both units
(`startup.sap_order_wc_raximova`, flag `oneshot:sap_order_wc_raximova_dec21`,
DM'd before → after). Another day's orders are one more entry each — the file
gives no rule that tells her orders from Kamolova's, so it is named per order.

**…and a PRODUCT counted at another team (2026-12-28, `sap_order_wc.SKU_WC`).**
(SKU, the file's team) → (the team it counts at, from which day): every order of
the five macarons F00001238 … F00001242 at A1281 counts at Murodali Ochilov's
A1233 from 27.12 — he took them from Artikova Masuda, and SAP still files them
under A1281 (docs/data-fixes.md). An order named in `ORDER_WC` wins.

### …and her 22.12: five products' «SAP reja» set by hand, the day FROZEN (2026-12-23)

The operator, on Raximova Kamola's 22.12: S00000169 «should be 2700 not 6800»,
S00000176 → 1500, S00000172 → 2510, S00001193 → 1500, S00000174 → 1200.
`startup.sap_set_raximova_dec22` (flag `oneshot:sap_set_raximova_dec22`, DM'd
before → after) set `pp_daily.plan_qty` at every team of each code, and
`sap_freeze.FROZEN` names her 22.12, so no upload or re-join writes that day
again — «SAP fakt» included. Typed ПЛАН / ФАКТ untouched.

**…and three more of that day** (2026-12-23): S00000175 → 500, F00000972 →
366, F00002935 → 80 — `startup.sap_set_raximova_dec22_more` (flag
`oneshot:sap_set_raximova_dec22_more`), every team of each code. A code with
no row that day is named in the DM, never created.

## Raximova Kamola's plan for a day CLOSES at 10:00 (2026-12-23, `sap_shift.CLOSES`)

The operator, on her «SAP reja» filling with shift 2's orders: «for today's
plan after 10:00 do not add, even after renewing the sap plan». Her orders for
a day come from the day before (the main batch, ~50 orders, 21:00 … 23:30) to
~04:20 that night; from 16 to 22.12 the ones released later on the due day
(17:20–18:00, 20:35–21:03, and 13:28–13:52 on 22.12) were shift 2's.

- An order SAP RELEASED on its due day from 10:00 — or later still — is left
  out at ALL her teams, its «Поставлено» with it («SAP fakt»), whichever upload
  brings it. It is the release time that decides, not the hour of the upload:
  a correction to one of her earlier orders still comes in.
- **The due day is told by the main batch** (`late_orders`): the run of orders
  with the most releases from 20:00, at least `MAIN_MIN` = 10. Only what comes
  after it is the due day's, so a file taken the evening before or that night
  loses nothing, and a day with no main batch in hand is not cut.
- Kamolova Nargiza (shift 2, shares B0821 · B0826 · B0828 · B1861) is NOT cut.
- Against the eight 22.12 numbers set by hand the rule gives seven exactly;
  S00000172 reads 2790, set 2510. 22.12 stays frozen as set.
- Her days from 16.12 were re-joined once (`startup.sap_close10_raximova`, flag
  `oneshot:sap_close10_raximova_dec23`). Another unit is one more `CLOSES` entry
  — read its release times first.

## «Reja o'zgarishi» — changing a SAP line's plan, and its report (2026-12-23, `services/plan_requests.py`; brigadirs ask since the evening of 2026-12-23)

The operator: «if the product plan is 1000 but he can make only 100 because of
lack of materials … low his plan or increase the SAP plan … make it visible for
admins only». Built that morning as «Reja so'rovi», a request an admin approved,
whose approval moved BOTH ПЛАН and «SAP reja». The same day they ruled again
twice (for a few hours a change applied with no approval), and this is what
stands:

- **The old plan counts until an admin approves the new one**; rejected, nothing
  moves. **Any admin may answer, and only Nozimjon is notified** («all admins but
  notifications should come only to me not to other admins»). An ask carries a
  comment that says why — required, and all there is: a reason picked from a list
  was dropped the same day («the comments are enough»).
- **«SAP reja» keeps SAP's own number**; only ПЛАН moves. The difference is
  shown: **«Farq %» = (ПЛАН − SAP reja) ÷ SAP reja**, «—» where SAP has no plan.
- **Every brigadir's changes are collected into a report**, read by the filters.
- **Open to brigadirs since the evening of 2026-12-23** («open it to
  supervisors»; it was the admins' alone that day). A brigadir asks on their OWN
  unit — both of them, for one who runs a unit on each shift — whatever they are
  granted to read (`plan_requests.ask_units`, THE answer to who may ask), and may
  drop the request they asked while it waits. **Approving, and taking an APPROVED
  change back, stay the admins'**: both move the plan. Leaders, shift- and
  top-managers do not ask, and «Reja o'zgarishlari» stays the admins'. The
  brigadir reads the answer on the line itself; no message is sent to them.

**Where.** «Zagruzka fayli» · «Pozitsiyalar», for admins, and for a brigadir on a day some
line of theirs reads its ПЛАН from SAP (`plan_ask` on the dashboard): «Farq %» after «SAP
reja» and «Reja o'zgarishi» after «Manba» — «O'zgartirish» on a line whose ПЛАН
is the file's (`sap_locked`: the unit on «ПЛАН из SAP», or the line marked «SAP»
on a `LOCK_UNITS` unit), «—» on every other line, whose ПЛАН is typed anyway
(`plan_is_typed`). The dialog takes the new number and the comment, and shows the
line's history of that day. One change of a line waits at a time (`already_asked`):
it is approved, rejected or cancelled there or on the page below; the newest
approved one can be taken back. The load,
«Umumiy trud.» and «Вып %» follow ПЛАН; «Вып % · SAP» and «Ср. загруженность ·
SAP» count from SAP's own number.

**«Reja o'zgarishlari»** `/plan-requests`, a screen of the «Plan» app (page key
`plan-requests`, no role opens it), one filter set — period (the plan's day),
plant, shift, brigadir. Rebuilt the same evening («make it more understandable»):
the first report was one row of totals in minutes per brigadir, and three
products SAP had no plan for read «0 · 2 029 · +2 029 · — · —» — the change
itself became the page; the next day the picture was put above it. Three views:

- **«Tahlil»** — the page's first view, redrawn on 2026-12-24 («redesign whole
  page … give the analytics too with whole diagrams»; until then it was
  «Brigadirlar bo'yicha», a list under a headline, and most of the screen stood
  empty). **Concept: SAP's plan is the zero line** — every figure is a distance
  from it, work taken away in red and below / left of the line, work added in
  green and above / right of it. Top to bottom
  (`components/production/PlanAnalysis.jsx`, `GET /analysis` →
  `plan_requests.analysis`):
  - four tiles — «Ish hajmi farqi» (the net hours, split into taken away and
    added, SAP's hours → the new ones), the products whose plan changed (lowered
    · raised · newly added, ONE bar), the period's requests by how they ended
    (approved · rejected · waiting · dropped = cancelled + withdrawn), and
    «Javob kutmoqda» — the tab's own number, how long the oldest has waited
    (`oldest_wait_min`) and the median wait for an answer (`answer_min`); the
    number opens the waiting list. The waiting figures follow the PLANTS in
    view only, like the tab's badge — never the period, shift or brigadir;
  - «Kunlar bo'yicha» — one stacked bar a plan day around the zero line, whose
    axis tick reads «SAP»; «Ish soati» / «Mahsulot soni» switches hours for a
    count (a line with no Трудоемкость has no hours). Never fewer than 7 days,
    weeks past 92 days, months past two years (`bucketTrend`); on «Barcha vaqt»
    the axis starts at the first changed day and ends today, or at the last
    changed day when that is ahead;
  - «Brigadirlar bo'yicha» and «Mahsulotlar bo'yicha» — rankings whose bar is
    drawn around a centre tick (`RankRow` `diverge`, added for this): taken away
    to the left, added to the right, both against the list's longest side. A
    brigadir's row narrows the whole page to them; a product's opens its
    requests in «Barcha so'rovlar». A product is a SAP code (a name where there
    is none) across every brigadir, the `TOP` = 8 that moved the most work; with
    ONE brigadir in view their ranking is not drawn and the products take the row;
  - «O'zgarishlar» — the list that was the whole view before (`plan_requests.report`,
    below), now without its headline and per-brigadir hours: the tiles and the
    ranking say them.
  Every count there is `report`'s: `analysis` and `report` share `_in_force`.
  The list: a line per brigadir that folds open into their
  products: SAP's plan, the new one, the difference, the comment (`items`, at
  most `ITEMS` = 20; the rest through «Yana N ta»). Every line stands open while
  the list is 25 products or fewer (`OPEN_UP_TO`). **«Yangi qo'shilgan» = SAP had
  no plan for it** (`added`, a part of `up`), so there is no per cent. «Ish hajmi»
  is Трудоемкость × quantity ÷ 60 against SAP's plan, said in hours — a kilogram
  and a piece are never added. APPROVED changes only; the biggest change of work
  first. A line of a day counts ONCE, by its latest change; one taken back, or
  changed to SAP's own number, is not counted. Only the CHANGED products are
  weighed, never the brigadir's whole plan. SAP's number is the one at the change
  (`sap_plan`): a file uploaded later moves «Zagruzka fayli» and not the report.
- **«Barcha so'rovlar»** (`plan_requests.register`): every request, what waits
  first, then newest, with status and search (the comment too), paged on the
  server. Who asked and answered, and when, is on the card a row opens.
- **«Javob kutmoqda · N»**: the same list cut to `asked`, each with «Javob berish».

**How it is stored.** The number in force is `pp_line_daily.plan_approved` (the
name is from the approvals), never `pp_daily`: a SAP file uploaded later cannot
undo it. It is read only while the line is SAP-locked — by
`pp_calc.compute_dashboard` for the page, by `sap_qty.line_row` / `apply_lines`
for every загрузка reader — so the load follows it for EVERYBODY, not only for
admins. The record is a row of `pp_plan_requests`: `asked` = waiting, `approved` = in force,
`withdrawn` = taken back (clears the number; only the line's latest can be),
`labor_time` = the Трудоемкость at the change, `reason` = «other» (another
value is from the morning of the list, and is still shown). A closed day takes no change.

**The notice** (`plan_requests.notify_asked`, key `plan_change_asked`, category
«So'rovlar va hujjatlar»): one bell row and one Telegram message to the admin
profile of `startup.REPORT_CHAT_NOZIMJON`, whoever asked — himself included —
with the product, brigadir, SAP's plan, the plan now, the new one with its «Farq
%» and the comment, and a button to `/plan-requests?open=<id>` (`GET /{id}`).
Nobody is told of the answer. A notice that fails is logged, never the ask's
failure. Every admin still sees the count of waiting ones beside the menu row
and on the «Javob kutmoqda» tab; a waiting one is never hidden by the period.

**From the hours without an approval**: rows `approved` with no `decided_at`.

A line renamed, re-coded or moved with its cell takes its changes along
(`plan_requests.follow`).

**Not built**: nothing is written back to SAP, and the person who asked is not
told the answer. **To open it to brigadirs**: widen `GET ""`, `POST ""` (`ADMIN`) and
`cancel` (`UNDO`) in `routers/plan_requests.py`, and the two columns' `prodAdmin`
condition in `pages/Production.jsx`.

Tests: `tests/test_plan_requests.py`.

## «Pozitsiyalar»: nine columns and the product window — admins from 2026-12-23, everybody from 26 December 2026, 15:00 (`components/production/PositionModal.jsx`)

The operator, with a screenshot of the «Pozitsiyani tahrirlash» dialog: «there
are a lot of information here … we have to decrease the number of columns and
apply them there». The design was drawn first and approved («everything fine»),
and then: «can you make this change only for admins». The admins had it alone
until the operator said on 2026-12-26 **«can you make it visible for all around
15:00-16:00»**: every role has it from `NINE_FROM` (26.12.2026 15:00 Tashkent,
`pages/Production.jsx`; `nineLayout` is the one flag). `hooks/useOpenFrom.js`
opens it on a page already on screen too, by the device's clock — never while a
field has the cursor or a dialog stands. The wide table, the action strip and the
old edit dialog behind the flag are what stood before it, unused since.

**It is a layout, not a power.** In the window each viewer writes what they wrote
in the table: ПЛАН and ФАКТ everybody (the day open, the plan not SAP's); the
UNIT a brigadir too, through its own door (`catalog/uom`); the SAP CODE alone the
SAP-codes grant (`…/sap-code`); the capacities the container audience; the rest
of the catalog, archive and delete the admins. What a role is not shown in the
table is not in the window either: the containers, the unit (leaders, shift- and
top-managers), SAP's figures, and «Rejani o'zgartirish» with its clock
(`planAsk`). On a leader's phone the positions stay cards with their own Reja and
Fakt; the product's NAME on the card opens the window.

**The table** (`ADMIN_COLS`): № · Navbat · SAP kod · Nomi · Jamoa · SAP reja ·
Reja · Fakt · Bajarish %. Navbat, Reja and Fakt are typed in it as before. On
Reja a lock = the plan is SAP's («Manba»), an amber clock = a plan change waits
for an answer. Every other column is hidden, not gone — the columns button
brings it back. Everybody starts on the nine ONCE even over a choice saved
earlier: a saved list without the `nine` stamp is read as none; every save since
writes it.

**A click on a row opens the window** (the name is a button, for the keyboard) —
no action strip. Its arrangement is the operator's pick of three drawn on
2026-12-24 («i like 3 option can you deploy it only for admins»): **the product
on the left, its day on the right.**
- Left, a narrow column — «Katalog ma'lumotlari»: name (two rows, one line of
  text), SAP code, team, group, phase, unit, labour, and from which day a change
  counts. On a day the catalog cannot be changed they are shut, and the line
  says from which day it can.
- Right, on top — **Reja · Fakt · Qoldi** (plan − fact, following the typing;
  «Rejadan ortiq» once the fact is past the plan), the «SAP · Qo'lda» switch on
  Reja's own line, SAP's number with the difference (SAP − ours, the table's sign)
  under each figure, and
  «Rejani o'zgartirish» under a locked plan (the same request dialog, on top).
  Then completion, people, both trudoyomkost, minutes per person, Pareto. **A
  fact nobody typed reads «Fakt kiritilmagan», never a red 0%** (the table's
  «Bajarish %» is unchanged).
- Right, below — «Idishlar»: a tile per container (capacity typed, the count
  needed worked out while typing — `containerCount`, the table's rule); the ones
  the product uses are lit, the rest dimmed, the order never moves.
- Below md the day comes first and the catalog last; the footer keeps two buttons.
- ‹ 1 / N › walks the rows on screen; archive and delete are under ⋮. **«Saqlash
  va keyingisi»** saves, opens the next row and puts the cursor in its Fakt. The
  footer names what a save would write («Fakt: 48 → 31 va yana 1 ta»), with
  «Qaytarish» to put it back.
Unsaved typing blocks the ‹ › step, and closing asks first.

**What a save does** (`savePosition`): each changed field goes through the door
it always had, the day's figures BEFORE the catalog fields, because a new name,
code, Трудоемкость or team changes the line's identity and the catalog door
carries typed quantities onto it. When a save does both, the day's writes stay
off the undo stack (their inverse would name a line that is gone). A refusal
stops the rest and keeps what was typed.

**The Excel is not cut**: the file carries the hidden columns too
(`fileCols`; «Faza» only when shown, as before). Found on the way:
`ABC_EXTRA_MAX` was 30 and the table has 32 columns, so the last one («Sariq
yashik soni») had been dropped from an admin's file — now 60, held by
`tests/test_positions_export_cols.py`.

Known cost, said to the operator: filling capacities or phases for many products
is slower in a window than down a column — show those columns for that job.

## «Today first» — the admins' layout of «Zagruzka fayli», 2026-12-28 (`dayFirst`)

The page was reported as «too complex to use», its table as holding «too much
data». The operator had the answer drawn first (a design canvas, shown to
Nozimjon on 24 December), then on 28 December: «Apply the new UI only for
admins for now.» So this is a LAYOUT behind one flag, `dayFirst` in
`pages/Production.jsx` — `auth?.role === "admin"`, nothing else. Like the nine
columns it decides what is drawn and never what anybody may write; every other
role's page and product window are exactly what they were. Opening it to more
roles is that one line (the nine columns went the same way: admins first, then
a date — `NINE_FROM`).

What an admin sees instead:

- **Four tiles for the seven** (`components/production/DayTiles.jsx`, built on
  `StatTile` + `Meter`). «Bajarish» with the minutes done / planned under it,
  «O'rtacha yuklanish», «Ishdagi odamlar» against the staffing list
  (`totals.total_shtatka`, with the places not filled), and «Fakt
  kiritilmagan» — the planned lines nobody typed a fact for, of the planned
  ones. SAP's own completion and load are a line under the tile they are read
  against (only where the file gave one) — the two SAP twins have no row of
  their own. A day with no planned minutes reads «—» for completion, not the
  engine's 0 ÷ 0 painted red. The «*» for an untyped headcount and its
  sentence under the row are unchanged. Below 2xl a tile's unit is the
  figure's second line, in all four, so the bars stay on one line.
- **The fourth tile is a way in.** A press cuts the table to those lines over
  the WHOLE unit — the search and the Команда pick are dropped, since they
  could hide lines the tile counted — and brings the table up (`showFactDebt`);
  pressed again, the day's lines come back.
- **«Jamoalar» · «Yuklama» is a strip of small tiles** (`teamTile`): code,
  load, bar, people / staffing. A tile is a FILTER — pressed, it is the Команда
  filter's own pick (`wcSel`), so the filter's chip and the tile say one thing.
  A filter never navigates, so the code is a plain chip there (the cell's page
  stays linked in «Konteynerlar» and «Soatlik»); an orphan letter is a still
  tile; the pencil still opens the staffing dialog. Typed people stay gold, an
  untyped figure muted with «*».
- **The positions table lists the day, not the catalog** — a switch «Shu kun ·
  Faktsiz · Hammasi» (`posScope`, kept per device as `production_pos_scope`,
  «Shu kun» first). A line is the DAY's when it is planned or anything stands
  on it: a plan or a fact as the row shows them (`shownQty`, a typed 0 is an
  answer) or a number of SAP's (`inToday`); it owes a fact while it is planned
  and none is typed (`owesFact`). Each count on the switch is what a press
  lists (after the search and the Команда filter), in a fixed width. What the
  switch leaves out is said UNDER the list («Katalogning yana N ta qatori
  «Hammasi» ostida»), and a list the switch emptied says so with the button
  out.
- **A line stays in the list it was read in.** A fact typed under «Faktsiz»
  would pull its own row out from under the cursor and «Saqlash va keyingisi»
  would lose its place, so what a list has shown is remembered (`kept`, state
  adjusted while rendering) until the list, the day or the unit changes; the
  count on the switch still falls at once. Keyed by the DATA's day, not the
  picked one — the rows on screen are the previous day's while the next loads.
- **One ⋮ for the toolbar's actions at every width** — «Qo'shish», «Navbatni
  tartiblash», «Kechagi tartib», «Reja o'zgarishlari», Excel (`posMenu`, the
  menu a phone already had). The green Excel button is gone for admins: green
  is a status colour. **The Excel is still the table on screen** — under «Shu
  kun» it holds the day's lines; «Hammasi» gives the whole form.
- **«Bajarish %» of a line with no fact typed is «—»**, not a red 0% — what the
  product window and a leader's card already said.
- **The product window, read calmer** (`PositionModal` `fresh`, `closed`): the
  catalog is a SUMMARY (team, phase, unit, labor time, the capacities in use)
  until «Tahrirlash» opens the fields, and a container's capacity is typed
  there, with the catalog it belongs to; the day's column says how many
  containers the plan needs in one sentence. The «SAP · Qo'lda» switch stands
  UNDER the plan. A figure that cannot be typed is plain text, never an empty
  dashed box. The four figures carry their full names («Jamoadagi odamlar»,
  «Rejadagi mehnat», «Bajarilgan mehnat», «Kun mehnatidagi ulushi»). A closed
  day wears a «Kun yopilgan» chip, and a line with no plan, no fact and no
  number of SAP's on it says so in one sentence, with «Saqlanadigan narsa
  yo'q» beside the buttons. With a next line, «Saqlash va keyingisi» is the
  main button and «Saqlash» stays beside it. What a save writes, and in what
  order, is `savePosition`'s — untouched.

Not built: the position CARDS on a phone for anybody but a leader. The canvas
drew them for a brigadir; admins keep the table on a phone (row selection, bulk
edit, the columns), as `docs/leader-phone.md` records.

Checked in a browser on the local stack (laptop 1280 / 1440 / 1600, a phone,
both themes, uz · ru · en): the fourth tile's cut, a fact typed under
«Faktsiz» keeping its row while the count falls and the cursor landing in the
next line's ФАКТ, a team tile filtering and lifting, the ⋮, the window's
summary / fields and a closed day's sentence.
