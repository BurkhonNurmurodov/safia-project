# Audits (KRU and technical)

## «Auditlar» — the KRU and technical audits from panel.safiabakery.uz (`/audits`, 2026-11-21)

**KRU left this page on 2026-12-16** for «KRU auditlari» `/kru-audits` (its section
below); «Auditlar» now shows the technical audit only and `?k=kru` redirects.
What follows is the page as built, both kinds.

The operator: «make one page for audits, take them from the panel I shared … show
both audits KRU / tech on separate tabs, and inside these tabs open new tabs:
register / analysis. On analysis show different types of charts, the right type
for the key figures». The panel is panel.safiabakery.uz; its login card already
existed — «Panel: audit minuslari», renamed «Audit paneli» the same day
(`/panel/sdpanel`, `docs/tasker.md`) — and the page reads with that one stored
login; the card shows each kind's last read and checks the connection. (A separate login card for another host
was built and dropped the same day: it duplicated that card.)

- **The source is the panel's «Минусы» report** (`/task-factory-reports/cancelled`),
  the only audit page the platform knows how to read: `type` 10 = «КРУ
  Производство» (tab «KRU»), 16 = «Технический аудит» (tab «Texnik audit»).
  `sd_panel.read_reports` logs in ONCE and reads several report paths
  (`report_path(start, end, type)`); `read_report` — the card's fixed October
  address — is that call with one path, so the card is unchanged.
- **A row is ONE question that lost points in one inspection; an inspection
  scored 100 % has no row.** Every figure on the page is therefore over the
  inspections that lost points, and the page says so once, on its muted line
  under the bar. An «inspection» is a (workshop, inspector, day, overall %) group
  of rows.
- **Rows are KEPT** in `panel_audit_rows` (`models.PanelAuditRow`): a month of
  one kind is read and REPLACED whole. Reads: «Yangilash» on the page (both kinds,
  the period's months, the newest six at most, one login); a job every two hours
  07:20–21:20 Tashkent for the current month (and the previous one in a month's
  first five days); one catch-up three minutes after boot when the current month
  was never read (`panel_audits.register_jobs`, both entrypoints). What each
  month last read, and its last error, is `app_settings.panel_audits_state`.
- **«По дням» is read too, for the technical kind** (2026-11-21): the
  workshop × day grid of every audit, 100 % ones included, kept in
  `panel_audit_days` — the source of the leaders' audit KPI (docs/kpi.md
  «Texnologlar auditi»). **And for KRU from 2026-12-02** (`DAY_KINDS` =
  `{tech, kru}`): KRU's own day scores beside a department's Tasker self-score
  on «Tasker natijalari» (docs/tasker.md). The page itself still shows «Минусы» only. What each
  month's «По дням» last read is `days` / `days_at` / `days_error` in the same
  state.
- **A refused login is never repeated by the clock**: the refusal is kept with a
  fingerprint of the sealed password, and the job stays off until the password
  on the card changes — a wrong password cannot lock the account. A press on
  «Yangilash» still tries (once).
- **Page key `audits`** (`permissions.PAGE_KEYS`, admin-only by default, opened
  per role or person on the Permissions tab), in the «Sifat» group after
  «Xavotirlar». Doors: `GET /api/audits/meta` (login state, which months were
  read, the filter lists), `GET /rows` (paged 50, sort, search), `GET /analysis`,
  `POST /refresh`.
- **The page** (`pages/Audits.jsx` + `auditsText.js`, `components/audits/`): ONE
  bar — the kind (Texnik audit · KRU) and the view (Ro'yxat · Tahlil) as two
  `SegmentedToggle asTabs`, both in the URL (`?k=`, `?v=`), the period
  (this month by default), `FilterPanel` (sex · inspektor · bo'lim · savol · TOP),
  «Yangilash». Switching the kind keeps the period and drops the record filters.
  States: no login (admins get the way to the card), a refused login, a period
  never read (one button reads it), months not read yet named on the muted line.
- **Ro'yxat**: one row per minus — date · workshop · inspector · overall % (band
  dot) · the question's score · section · question · comment · TOP; one line per
  row, newest first, every column but the comment sortable, the search in the
  table's toolbar; a row opens the record whole.
- **Tahlil — the chart for each question it answers**:
  - tiles: the average rating against the 90 % target (`Meter`) and the same
    span before it · inspections that lost points (and in how many workshops) ·
    minuses (per inspection, TOP count) · inspections by rating band as ONE
    `SplitBar` (above 90 / 80–90 / 70–80 / 70 and below — the technologists'
    audit bands);
  - **columns** of the average per day (per week past 92 days, per month past two
    years — inspections-weighted), each in its band's colour against the 90 %
    line: inspection days are sparse, so a bar per day reads where a line would
    break;
  - **donut** of minuses by checklist section — a whole in at most seven parts
    (six and «other», or all seven when the fold would hold one);
  - **ranked bars** of the weakest workshops (average, lowest first) and the most
    repeated questions (minuses, and in how many workshops). **A click on a bar,
    or on a donut slice, opens «Ro'yxat» filtered to it** — from a pattern to its
    rows.
- **Photos** (2026-11-24, the operator: «take the images too … through our
  server»). They are not in «Минусы»: a row's «Задача» link is one SECTION page
  of the inspection (`/task-scheduler/view?id=` = the row's `task_id`, needs
  the login), and each question row there (`tr#item-<id>` = the row's
  `question_id`) carries its photos in the «Файл» column («-» = none) as the
  panel's own files `/uploads/tasks/YYYY/MM/DD/<n>.jpg` — JPEG, 800×800,
  360–690 KB, no smaller copy. Nothing else on the page holds photos («ОС»,
  «Комментарий», «Предупреждение» were empty on 80 sampled pages). Sampled
  1–24 Nov: tech ~1.3 photos per minus, KRU ~0.75 — about 7 000 a month.
  - **Each section page is read ONCE** (`panel_audits.read_photos`, one login,
    newest first, `PHOTO_BATCH` 600 a run, kept and committed every
    `PHOTO_CHUNK` 100 pages — a slow page or a worker swap loses one chunk) and again only while young (its day
    is today or yesterday, every `PHOTO_AGAIN` 90 min) — after every scheduled
    read, eight minutes after a boot (the first fill), and on a thread after a
    press on «Yangilash». A section the panel answers 404 for counts as read
    with no photos; any other failure is tried again next run. A refused login
    stops it like the report read (the same fingerprint).
  - **Only the paths are kept** — `panel_audit_photos` (task_id, question_id,
    n, path) and `panel_audit_sections` (what was read, when). Never on
    `panel_audit_rows`, which a read replaces whole. Photos of approved
    questions are kept too; the page shows a minus's own.
  - **The bytes come through our server**: `GET /api/audits/photo/<path>`
    (page key `audits`) fetches the panel's file — only a path some section
    page linked (`photo_known`), only the `sd_panel.PHOTO_PATH` shape — `?s=`
    up to 480 is a 480 px tile (`profile_photo.smaller`), without it the
    panel's file. **The panel serves `/uploads` WITHOUT a login** (checked
    2026-11-24), so the fetch carries none; if the panel ever guards them, the
    fetch has to sign in. Nothing is copied: a photo the panel deletes is gone
    here too. The URL is the panel's file name, which never changes content,
    so the answer is the second one the browser keeps (`app/browser_cache.py`).
  - **The page**: «Ro'yxat» gets a «Foto» column (camera + count, blank when
    none — rows stay one line); the record opens on the photos (tiles,
    `components/audits/AuditPhotos.jsx`, through `ProxyPhoto`), a tap opens
    `Lightbox`, which now steps through a set with ‹ ›, ← → and a swipe
    (`onPrev` / `onNext`); the «Foto» filter (hammasi · fotosi bor ·
    fotosiz — «fotosiz» counts only sections already read) narrows «Tahlil» too.
- **A panel workshop IS one of our cells** (2026-11-28, the operator: «the tsekhs
  are cells. Cell codes are given. Instead of names put a filter by: Shift,
  Supervisor, Cell code + Leader»). A row is placed on its cell(s) when read —
  nothing stored — by the audit KPI's own rule (`tech_audit.division_keys`: the
  FIRST code the name carries that is a cell of ours — «9422 - Фасовка
  самса,9122 - …» is 9422's, 2026-12-02 — `PANEL_WORKSHOP_CELL` for a workshop
  still named by an old code), against ONE cell map for the period (as on its last day,
  `panel_audits._cmap`). «Ro'yxat»'s column and the record's subtitle print the
  cell as `cellLabel(code, leader)` (a `CellLink`), «Tahlil»'s weakest bars too
  (a bar opens the register on its cell); the panel's own name
  («1 - 2811 - Фасовка» → «2811 - Фасовка», `shopLabel`) only for a workshop
  that names no cell of ours.
  - **The filters «Smena» → «Brigadir» → «Yacheyka»** replace the workshop
    list (`shift`, `manager`, `cell` on `/rows` and `/analysis`; the options are
    `meta.facets.cells` — the period's cells with their shift, brigadir and
    leader — and `meta.facets.brigadirs`, every brigadir the period's minuses
    reach). Each narrows the next and says so; a pick the narrowed list no
    longer offers is dropped.
  - **A room on no cell answers to the brigadir its name carries** (2026-11-28,
    the operator: «Yes, by brigadir»): «Келес морозильник мясной (кру) Ахмедова
    Муниса» is Axmedova Munisa's and on her shift (`panel_audits._room_brig`).
    The name is matched on its consonants after transliteration («Урозов
    Аскар» = «O'razov Asqar», «Комолова» = «Kamolova»), surname AND first name
    in either order, against every active brigadir and their earlier spellings
    (`name_aliases`); two brigadirs matching is nobody. Checked on production's
    rows from 1 Oct: 19 KRU rooms, 1,612 minuses, under five brigadirs; the
    rest — freezers, stores, hubs, «Б2Б», «Отправка» naming nobody, about 4,400
    KRU minuses, and «Уктам Бурхонов», who is no brigadir — still drop out once
    any of the three filters is set. The «Yacheyka» filter never reaches a room. The `workshop` filter stays — a «Tahlil» bar of a workshop on
    no cell opens the register through it, and only then is it on the bar.
  - Not done: the column still SORTS by the panel's stored name, the search
    reads the panel's name (a code is found, a leader's name is not — the
    «Yacheyka» filter's own search finds leaders), and «Tahlil»'s figures are
    still grouped per panel workshop.
- **«Eng ko'p minus olgan brigadirlar» on «Tahlil»** (2026-12-05, the operator:
  «add the analytics of top brigadirs with the most minuses and the top minuses
  reasons»). ONE card between the day columns and the weakest cells, who → why:
  the brigadirs ranked by minuses on the left (the top `BRIG_TOP` 10, «10 / 12
  brigadir» when more are reached), the one picked — the first by default —
  filling the right with the questions they lost points on most (`BRIG_REASONS`
  8, each with its share of their minuses, «yana n ta sabab» for the rest) under
  their minuses · inspections · cells · average. The accent marks the pick: its
  bar and its reasons gold, the other brigadirs slate. A reason opens «Ro'yxat»
  on that brigadir AND that question; «Ro'yxatda ochish» on the brigadir alone.
  Below lg the reasons sit under the list and a pick scrolls them into view.
  One brigadir in scope shows the reasons alone; none hides the card.
  - **Placement is the filters' own** (`panel_audits._by_brigadir`, in
    `/analysis` as `brigadirs` · `brigadirs_n` · `unplaced`): a minus is the
    brigadir's of the cell it falls on (`_keys`, the map as on the period's last
    day) or of the room naming them (`_room_brig`); on two brigadirs' cells it
    counts for both; on nobody's place (stores, hubs) it is `unplaced`, said
    once under the list. A shift / brigadir / cell filter keeps only what it names.
  - The questions card is titled «Eng ko'p minus sabablari» from the same day —
    the operator's word for what it ranks (it was «Eng ko'p takrorlanadigan
    savollar»).
- **Brigadirs are NAMED «Munisa A.»** — the given name + the surname's initial
  (`personName.givenInitial`, a brigadir being «Surname Name») — in the
  «Brigadir» filter, its chip and the new card, listed by that name; the whole
  name stays for the filter's search and on hover. The filter had printed the
  brigadir's ID: `OptsFilter` drew a row from `render` or the raw option and
  never from `labelOf`. **The template now falls back to `labelOf`** — which
  also named «Nuqsonlar»' brigadir and cell lists, `/ovens`' oven list and the fines'
  filters, all of which had shown raw keys the same way.
- Verified with unit tests (`tests/test_panel_audits.py`) and on mock rows in
  headless Chrome (both themes, a phone, the click-through). **The real report
  for KRU (type 10) has not been read by the code's author** — its rows are
  parsed by the same headers check, so a different table is refused (`shape`)
  rather than misread.

## «Jarimalar» — technologists' fines off a cell's month (`/audits?v=fines`, 2026-11-30)

The operator: HR's sheets differed from the panel because the technologist
auditors took points off a cell that did not fix what they had found. That
door is now on the platform. Ten rulings, asked one by one on 2026-11-30:

1. **A fine is whole percentage points off the cell's month** — 92.5 % − 5 − 3
   = 84.5 %, then the same bands (`tech_audit.aggregate`, THE arithmetic; the
   KPI board, the explain dialog, the workbook and this view all read it).
   Never written «ball» — on «Liderlar KPI» a ball is the 0–3 score.
2. **The technologist picks a MONTH**, no day (`audit_fines.month`, the 1st).
3. **No floor** — fines past the average go negative (−10 %), score 0.
4. **No audit that month + a fine = 0 % − the fine** (−5 %, score 0). No audit
   and no fine stays «—».
5. **The author changes or deletes their own fine through the 2nd of the next
   month**; from the 3rd only an admin of the page (`tech_audit.fine_open`,
   `FINE_EDIT_DAY`). A writer may give a fine to the current month, and to the
   one before on the 1st and 2nd; never to a month ahead. The server decides
   (`can_edit` per row); the ⋮ items stay listed, greyed, with the rule in
   their `title`.
6. **A technologist lands on «Texnik audit» → «Jarimalar» and sees no KRU.**
   Until the technologists' role exists, «technologist» = holds `audits.fines`
   without `page.admin.audits` (`routers/audits._rights`); the server refuses
   them the KRU kind on every door, and `/meta` answers a KRU ask as technical
   so the page moves rather than fails.
7. **The «+ Jarima» form shows the cell's month** — its audits (bars in the
   band colours), their average, the fines already given — and the figure
   with this fine, its bar cut back in red and the score change, live as the
   amount moves (`FineFormModal.jsx`). No «are you sure».
8. **Typed fines only** — no link from a «Ro'yxat» minus, no photo.
9. **One flat table**: month · cell · what they did · −x % · who entered it ·
   ⋮, newest first; above it two cards — the fines split by who gave them (each
   technologist in their avatar's hue) and how many cells they cost a score
   (by the move, 3→2 · 2→1 …, «o'zgarmadi»). Filters: cell, who entered it.
10. **No objections to a fine** for now.

- **Rights**: `audits.fines` (Permissions tab, group «Lider nazorati»; label
  «Auditlar — Jarimalar») gives fines; `page.admin.audits` (new in
  `ADMIN_PAGES`) changes anybody's at any time. Admins have both.
- **A fine is placed by `cells.id`** against the month's `cell_map`, so a code
  changed since still finds it; `code` keeps the code it was given under. The
  form offers that month's ranked cells only — a fine on a cell off the KPI
  would count for nobody.
- **Doors** (`routers/audits.py`): `GET /api/audits/fines` (the period's months,
  each fine with its cell's average, total fine, final and scores, `rights`),
  `GET /fines/cells?month=` (the form's month), `POST /fines`, `PUT` / `DELETE
  /fines/{id}` — every write in «Jurnal».
- **The KPI board sees a fine at once**: its keep is keyed by
  `tech_audit.fines_stamp` (count, Σ id, newest write of the month).
- **A month the panel was never read for** shows no audit figure anywhere; a
  fine there is listed here, and the KPI is not live for that month until it is
  read («Qayta hisoblash»).
- Words: uz Jarimalar · uz_cyrl Жарималар · ru Штрафы · en Penalties (not
  «fines» — points, not money). The typed reason is never translated.

## «KRU auditlari» — every KRU minus on a page of its own (`/kru-audits`, 2026-12-16)

The operator: «Build one specific page for KRU audits. Show every single
minus.» And the model of the data, stated with it: **KRU walks into a cell,
finds every minus there and gives the cell ONE score for that day** — so the
three minuses of one audit all read 97, and that 97 is the AUDIT's score, never
a minus's. «On the register include all the minuses with full details; on the
analytics, different types of chart, the right type for the data; the filters
above the tab switcher.» His example of a cell's month: audits of 97, 92 and 70
→ (97 + 92 + 70) ÷ 3 = 86.3. Four questions were asked and answered the same
day: a new page, KRU taken off «Auditlar» · 100 % audits COUNT · AXO shown, as
a unit of its own · above a cell, the average of the cells' averages.

- **An audit is (place, day, score).** A place is a cell (`tech_audit.division_keys`,
  as everywhere) or a panel area on no cell. KRU's «По дням» grid
  (`panel_audit_days`, kind `kru`, read since 2026-12-02) holds every audit, 100 %
  ones included; «Минусы» (`panel_audit_rows`) holds the minuses, each joined to
  its audit by place, day and score within `SAME` = 0.11 — the «Brigadirlar KPI»
  rule. A month whose «По дням» was never read counts only the audits that lost
  points, and the muted line under the tabs names it (`days_missing`).
- **A place's average** = the sum of its audits' scores ÷ their number.
  **A brigadir, a shift, the plant** = the plain average of their places'
  averages, each place weighing the same; a place nobody audited is not in it,
  never a 0. Averages are kept unrounded until printed; bands include their
  lower bound (≥ 90 green · ≥ 80 yellow · ≥ 70 orange · red), 80 being
  «Brigadirlar KPI»' KRU line.
- **AXO is a unit of its own**: an area whose panel name says «Ахо»
  (`tasker_results.AXO_WORKSHOP`) is AXO's even when it carries a cell's code,
  and is in no cell's score. Every other area on no cell is the brigadir's
  whose name it carries (`panel_audits._room_brig` — a «room») or «Boshqa
  joylar». (From 2026-12-17 a unit is VERIFIX's brigadir and AXO takes
  Verifix's AXO cells too — see «KRU auditlari' units are Verifix's» below.) The headline average is over the PRODUCTION places in scope (cells
  and rooms); AXO and the other places stand in it only when the filters leave
  nothing else. Every minus is on the page, AXO's included.
- **A filter on WHAT was found** (section, question, TOP, photo, inspector, day)
  keeps the minuses it names and the audits holding at least one of them — so a
  100 % audit drops out under it.
- **Backend**: `services/kru_audits.py` (THE rules, its docstring the model),
  `routers/kru_audits.py` — `/api/kru-audits/meta · rows · analysis · photo/… ·
  refresh` (refresh reads only the `kru` kind). Tests: `tests/test_kru_audits.py`
  (the 97/92/70 example, 100 % audits, AXO apart, filters, the register).
- **Page key `kru-audits`** («Sifat», after «Auditlar», icon `ScanSearch`). The
  KRU tab left «Auditlar» (`KINDS = ["tech"]`; `/audits?k=kru` redirects here,
  `?v=analysis` kept), and the one-shot `startup.kru_audits_grants`
  (`oneshot:kru_audits_grants_dec16`) gave the new key to whoever opened the old
  one — the matrix roles, personal grants, special roles — except a
  technologist (`audits.fines` without `page.admin.audits`), who never saw KRU.
  «Audit paneli»'s KRU row links here.
- **The page** (`pages/KruAudits.jsx` + `kruText.js`, `components/kru/`): the
  period, `FilterPanel` («Kim va qayerda»: smena → bo'linma → joy, each narrowing
  the next; «Nima topildi»: bo'lim · savol · kun · TOP · foto · inspektor) and
  «Yangilash» (icon-only on a phone) on the FIRST row; «Ro'yxat · Tahlil»
  (`?v=`) under them, beside the freshness line and «Qanday hisoblanadi?» — the
  rules above in four languages.
- **Ro'yxat**: one row per minus — sana · joy · bo'linma · smena · AUDIT bali ·
  savol bali · bo'lim · savol · izoh · foto · TOP · inspektor; 50 a page, sorted
  on the server; a phone card below md (question, where, the audit's score). A
  row opens the record with its photos and «Shu auditda n ta minus →
  Hammasini ko'rish».
- **Tahlil**, each chart for one question: four tiles (the average on a meter
  against 80 with the previous period of the same length · audits, places and
  the clean ones · minuses per audit and TOP · places at or above 80 as one
  split bar) → **the audit map** (`KruAuditMap`: a row per place, weakest first,
  production above AXO and the other places; a column per day — per week past
  62 days, per month past two years; each audit a dot in its band, a ring when a
  day held several; a dot with minuses opens them; the place pinned left and its
  average right on a phone) → **units** (`KruUnits`: a strip per brigadir, its
  places' averages as dots and its own as a bar, the KPI line dashed; AXO and
  the other places under a divider, never cut by «show all»; a name narrows the
  page) beside **the reasons** (a Pareto of questions with the running share) →
  **the average over time** (a LINE of band-coloured points on an axis starting
  below its lowest point — a column from zero drew 85 and 95 alike; a day with
  no audit has no point, never a zero, and **the line is BRIDGED across it**
  (the operator, 2026-12-17: a Sunday between two scored days broke the trend
  in two) — a dotted second series between the two scored neighbours, its
  markers see-through (Apex draws a 1px one where a series resumes, and its
  stroke hollowed the real dot), hovering an empty day shows the nearest scored
  one; empty days before the first or after the last audit stay empty) beside
  **the sections** (a treemap; tile labels cut, not
  shrunk, and inked white or near-black by contrast, `kruUtil.inkOn`).

## «KRU auditlari» open to every brigadir — their own unit, read-only (2026-12-19)

The operator: «open KRU Auditlar page in quality app for all supervisors, they
have just see not edit, just see the scores of their own».

- **The role tick**: `supervisor` added to the page matrix's `kru-audits` once
  (`startup.kru_audits_supervisors`, `oneshot:kru_audits_supervisors_dec19`).
- **Their own unit only**: `routers/kru_audits._own` holds a brigadir to
  `m:<their unit id>` (the payload's `role_id`) on `meta`, `rows` and
  `analysis` — whatever `unit` the request names — and `kru.facets(…, unit)`
  lists only that unit's places and counts only its minuses for the section
  and inspector filters. The unit is still VERIFIX's ownership (below): a
  cell Verifix puts under another brigadir is not theirs here.
- **Read-only**: `POST /refresh` answers 403 to them; the page hides
  «Yangilash» (also on the never-read screen) and the «Bo'linma» filter when
  `meta.own_unit` is set.
- **The register only** (the operator, the same day: «analytics part no need
  for them»): `GET /analysis` answers 403 to them, and the page hides the
  «Ro'yxat · Tahlil» switch and shows «Ro'yxat» whatever `?v=` says.
- A brigadir holding the page at "all" (a personal or position grant, the
  16 Dec copy) or a page admin is not held — `page_scope_is_all` /
  `page_admin`, as before.

## «KRU auditlari»' units are Verifix's (`kru_audits.Org`, 2026-12-17)

The operator, on «Tahlil»'s «Bo'linmalar» (Aripova Manzura's three cells):
«On this page work with verifix data, not our platform's. Look, the cells are
owned by whom? Unit them by verifix ownership. Exclude AXO under one AXO
unit.»

- **A cell's unit is the brigadir VERIFIX stands over it**, never the cells
  register's `manager_id`: the WORKING brigadir (a brigadir's job,
  `verifix_org.brigadir_holders`) nearest above the cell's Verifix
  subdivision — itself and up to `BRIGADIR_DEPTH` ancestors, the walk of
  «Brigadirlar KPI» and the reports' scope. Read off the STORED org
  (`verifix_org.stored`, re-read by the sync job every 10 minutes), worked out
  once per read (`_org_reads`), so the page never waits on Verifix.
  - The unit here tied to that person (`managers.vfx_employee_id`; untied, the
    ONE untied unit `same_person` as them) → `m:<id>`, named and shifted as
    that unit; one person heading two units is read in the cell's own.
  - A brigadir no unit here holds → `v:<Verifix id>`, named as Verifix spells
    them (`profile_name`); the unit's shift is the one its places share here.
  - Two production brigadirs on the nearest level → the one heading the
    cell's unit here if Verifix lists them there, else «Brigadirsiz»; so is a
    cell Verifix does not carry or with no brigadir over it.
- **AXO is ONE unit**: the panel's «Ахо» areas (as before) AND every cell
  with a subdivision named «АХО» ANYWHERE above it (`_axo_above`, to the top
  of the tree), or whose nearest brigadirs are all AXO's — their org unit
  under «АХО», or an AXO job («Бригадир АХО 9 час» — `AXO_VFX`). Verifix's
  AXO, read from production on 2026-12-17: «Отдел АХО» < «Мойка 1/2/3
  смена» < the 0020–0035 washing cells, whose brigadirs Yuldasheva Dilnoza
  and Urazboyeva Ayimgul hold the PLAIN job «Бригадир» below the department
  (so the first build, which looked for «АХО» only up to the nearest
  brigadir, kept them as units of their own — fixed the same morning), and
  «АХО (Келес)» (Axadxo'jayeva Kamila, 0036, 0037). All three are AXO, so
  their units never show. Its places are kind `axo`: out of the production
  headline, under «AXO va boshqa joylar» on the map, with no shift. A room
  (an area naming a brigadir) is matched against the units here AND the
  Verifix brigadirs no unit holds; an AXO brigadir's room is AXO's.
- **What Verifix said on 2026-12-17 that the register does not** (the same
  read): 2321, 7321, 7323 (Murodali Ochilov here — a «Лидер» on Verifix; «Цех
  -14» holds no brigadir), 8210, 8311, 8610, 8611 (Raximova Kamola here;
  «Цех -11 MIRMAXMUDOVA MUNIRA TEMIRBEKOVNA» holds no WORKING brigadir) and
  8219 (Axmedova Munisa here; «Цех - AXMEDOVA MUNISA MUZAFFAR QIZI» neither)
  are «Brigadirsiz»; 0822, 2531, 7231 («Цех -20», the 3rd shift) are nobody's
  on both; 6621 is Turdiqulov Mirza's (O'razov Asqar's here).
- **A cell is named by its «Egasi»** — the leader Verifix seats in it
  (`cell.owner`, `turnover.cell_map`) — not its «Boshqaruvchi»; a cell with
  no seat prints its code alone. `cell.leader` is still sent for a bundle
  from before.
- **No usable Verifix read** (`verifix_org.guard`) → the cells register
  decides, as before, and the payloads say so: `units_by` «verifix» |
  «platform» and `org_at` on `facets` and `analysis`. The freshness line adds
  «bo'linmalar Verifixdan: …», or warns «Verifix o'qilmagan …».
- `verifix_org.brigadirs_over`' entries carry `job` now (`brigadir_holders`
  is the shared half). Unit keys `v:` pass the router's filter. Tests:
  `tests/test_kru_audits.py` `KruVerifixUnitsTest`.

