# «Uskunalar» — the equipment register (2026-11-17)

`/equipment`, a page of the «Avtomatizatsiya» app (`navLinks.js`: `page: "equipment"`,
`app: "automation"`). **Grantable since 2026-11-17** (the operator wanted to give
one person the page): page key `equipment`, no role holds it by default, so
admins plus whoever is granted it on the org chart's «Ilovalar»; `RequirePage` on the route,
`require_page("equipment")` on every `/api/admin/equipment` route.
**From 2026-12-16 the «Automation Specialists» open it too** — capability
`equipment.setup` lists page `equipment` — but one who opens it ONLY through
that grant edits a machine's round times and nothing else (`_times_only`:
the list says `edit: "times"`, the form shows the two time fields, adding,
deleting and the people picker answer 403); see `docs/equipment-clean.md`
«Two sets, and round times for the specialists».

- **What it is**: the operator's workbook «Uskunalar ro'yxati SAFIA.xlsx» as a
  table the admin keeps by hand — add, edit, delete (`models.Equipment`,
  `routers/equipment.py`, `pages/Equipment.jsx`). Every write goes to the action
  register (`equipment.created / updated / deleted`).
- **Seeded once** from `backend/app/data/equipment_seed.json` (319 rows) by
  `startup.seed_equipment`, flag `equipment_seeded` — after that the page owns
  the data and a restart never overwrites it. Cells are plain text as the sheet
  had them (a serial may be «2025/05»; «Mas'ul yacheyka» is the Verifix code).
- **«Holati» is the sheet's grade letter a · b · c.** Its meaning was not
  stated, so it is shown neutral (never a traffic light) and the form offers
  those three; widen `STATUSES` in the router and `GRADES` on the page together.
- **«№» and «Mas'ul shaxs» (2026-11-19)**: «№» opens the table — the row's
  place in the list as it is sorted and filtered now (1…N, running on across
  pages), not stored and not sortable. «Mas'ul shaxs» («Responsible person»)
  is a NEW stored free-text column (`equipment.responsible`, added by
  `startup.add_equipment_responsible_column`), blank on the 319 seeded rows,
  beside the three «Mas'ul …» columns; it is searched, sorted and edited like
  them.

## Columns and «Mas'ul shaxs» from Verifix (2026-11-20)

- **The table's columns are the reader's own**: `ColumnsPicker` on the toolbar's
  right edge, after «Uskuna qo'shish» — show / hide / drag to reorder, saved per
  profile at `/api/ui-prefs/equipment_cols` (reconciled against `COL_KEYS` in
  `pages/Equipment.jsx`, so a new column simply appears at the end). «Uskuna
  nomi (Doc)» is the LOCKED identity column — 4 of the 319 seeded rows lack it
  against 103 without the Real name. The ⋮ is always last and not in the
  picker; a sort on a column just hidden falls back to the list's own order.
  A new column needs a key in `COL_KEYS` / `COL_LABEL` and a case in `cell`.
- **«Mas'ul shaxs» is PICKED, never typed**: a server-side-search
  `StyledSelect` over the plant's CURRENT workers (Verifix directory, status W
  — the /assessment candidate picker's pattern), `GET /api/admin/equipment/people?q=`
  (≥ 2 letters, Latin or Cyrillic, `people.search_current`; it answers name,
  job and place only). The row stores `equipment.responsible_id` (the Verifix
  employee_id, added by `startup.add_equipment_responsible_column`) beside
  `responsible`, and **the name is the directory's, copied by the server** —
  whatever name the client sends with an id is ignored; an unknown id is a 422.
  The table prints the name as a `PersonLink` to the person's «Xodim kartasi».
- **A name typed by hand before the picker keeps its text with no id**: the form
  shows it as «Qo'lda yozilgan» until somebody is picked over it; «—» clears
  the field. A tab from before the picker (no `responsible_id` in its body)
  keeps the stored person while its text is unchanged.
- **Reach**: the search lists current workers plant-wide to anyone holding the
  page (admins + personal grants) — the operator asked for the Verifix picker
  here; it shows no more than the dropdown prints, and the card a name opens
  still applies its own reach (`docs/laboratory.md`).

## Read from outside (`GET /api/ext/v1/equipment`, 2026-11-27)

The register is on the external read API — every row, blank columns as
`null`, for a personal token whose owner may also open this page (else 403).
The record is in `docs/ext-api.md`, «The equipment register on the API». A
column added, renamed or removed here is on the API — and in its manual — at
once (2026-11-30): the API's columns are this page's form,
`routers/equipment.FIELDS`.

## An item is linked to its cell (2026-12-02)

The operator: «Connect the INV to the cell. Display our version of the names of
the leaders and supervisors» — after going through the sheet's leaders one
question at a time (the matching, the shift rule and every answer are in
`docs/data-fixes.md`, «The «Uskunalar» items linked to their cells»). The goal
is the register linked to cells and kept in step with Verifix.

- **«Mas'ul yacheyka» IS the link.** A row whose `cell_code` names a platform
  cell is linked to it; `services/equipment_cells.py` is THE reading. It may
  name TWO cells where the item answers to both shifts — «9412, 9423», shift 1
  then shift 2, the sheet's own order («a row with two leaders and two
  brigadirs: one answers for shift 1, the other for shift 2»). A code the
  platform does not know links nothing.
- **It is PICKED, never typed** (2026-12-14, the operator: «yacheykani
  yozadigan emas tanlanadigan qilish kk»): the form's field is a multi
  `StyledSelect` of every ACTIVE cell's code (`cells` beside `rows` on
  `GET /api/admin/equipment`), the ticks joined «9412, 9423» in the order
  ticked — 1-smena first. A stored code no active cell carries stays listed
  and ticked, so editing an old row never drops it silently.
- **A linked row's brigadir and leader are its cell's TODAY**, by the
  platform's names — the cell's unit and its leader, which the Verifix sync
  keeps current — served beside the row as `cells` ([{code, id}]),
  `cell_brigadir` and `cell_leader` (`equipment.DERIVED`; never stored). A cell
  swap between units (Maksumov ↔ Hakimov, the reason the sheet was out of date)
  or a new leader moves every item of the cell by itself; a cell with no leader
  prints «—» (4421 since Usmonjonov left). The page prints them instead of the
  typed text, sorts and searches by them, and shows the codes as `CellLink`s;
  the edit form shows them read-only («{code} yacheykasidan») while
  «Mas'ul yacheyka» is unchanged. The typed `brigadir` / `leader` stay stored
  and are what an unlinked row prints.
- **The external API carries the same two names** (`cell_brigadir`,
  `cell_leader`, after the stored columns — `docs/ext-api.md`).
- **One cell per item** (the operator), chosen by the leader's OWN cells on
  Verifix — a leader holding several gets the item on the one its machine type
  fits; twin cells of one name get the first, and where the machine fits two
  leaders' cells equally, the first leader named. An answered rule is applied,
  never re-asked — the operator, after 8 such rows were held back: «I remember
  answering these questions».
- **Erkanboyev Zafarjon and Niyozov Izzatilla are officially leaders** — their
  units' brigadirs are Suvonov Elshod and Raximova Kamola — while the platform
  keeps each as «Brigadir o'rnida» of a unit of his own. So a linked Sdoba item
  (9412) prints «Niyozov Izzatilla» as its brigadir: the platform's version,
  until that unit is placed under Raximova.

## Brigadir and leader SHORT, with their faces (2026-12-03)

The operator: «Shorten the both leaders' and brigadirs' names (the first letter
of their surname + dot + their name) and show their profile photo. First load
with the default avatar (color + letter) then try to load their profile photo
with ajax».

- **The two columns print a person as «A. Masuda»** — `shortPerson`
  (`utils/personName.js`, the ARC owner columns' rule), applied after `tl()`;
  the full names are the cell's hover. Sorting and searching still read the
  full names, so «Masuda» or «Artikova» finds the row.
- **Each person wears a 20 px `ProfileAvatar`** — the text line's own height,
  so a row with faces is exactly as tall as a row with «—». An item linked to
  two cells shows both people on the same line; the last name is cut with «…».
- **Initials first, the photo after, never in the list's way.** A linked row's
  people come with their profile keys (`cell_brigadirs` / `cell_leaders` —
  [{name, key}], `supervisor:<unit id>` and `leader:<profile id>`, from
  `services/equipment_cells.py`); the page asks `/api/profiles/photo-versions`
  (`roles=leader,supervisor`, the /leaders board's own cache key) BESIDE the
  list, and each avatar on the page in view then fetches its own photo
  (cached by the browser for good — `docs/web-clients.md`). A person with no
  photo stays on initials and is never asked for bytes.
- **An unlinked row's typed names get initials only** — typed text names no
  profile, and a guess by name could put a namesake's face on it.
- The lists are the PAGE's: the external API still carries only the two names
  (`equipment.DERIVED`).
- **A name opens the person's «Xodim kartasi»** (the operator, the same day:
  «Make the names open their Xodim kartasi too») — a `PersonLink`. A linked
  person goes straight to `/people/<id>` by their Verifix employee id (each
  list entry's `vid` — the unit's / the leader profile's `vfx_employee_id`); a
  person with no id, and every typed name, goes by name to `/people?find=…`
  with the row's first cell code, which opens the card when the name is ONE
  person and lists the namesakes when it is not. The avatar stays beside the
  link; a viewer who may not open `people` sees plain text.

## «Otdel» is the cell's BO'LIM on the platform (2026-12-03)

The operator: «Also on the department column show the department of the cell
on our platform». The sheet's «Отдел» («Keks A 2.08», «Novvoyxona A 2») is a
room with its block and floor — on the platform that is the cell's BO'LIM
(`cells.bolim_id`, `docs/cells-and-org.md` «Bo'lims»).

- **A linked row prints its cell's bo'lim** — `cell_bolims` ([{id, names,
  code, block, floor}], `services/equipment_cells.py`), each printed the /cells
  way (`utils/bolim.js` `bolimLine`: «Pirog tayyorlash sexi · 2.07 · A blok ·
  2-qavat», in the reader's language), cut with «…» and whole on hover; two
  cells in two rooms print both, «; » between them, one room once.
- **No bo'lim → the typed text.** A row that is not linked, or whose cell has
  no bo'lim (the cells the seed left unplaced — 7611 among them), keeps
  printing its typed «Otdel»: unlike a brigadir, a bo'lim not set is a gap in
  the register, not a fact about the item, and «—» would blank rows that do
  say where they stand. Placing the cell on /cells changes the row by itself.
- **The filter, the search and the sort read what the column prints.** The
  «Otdel» filter offers one option per department shown (a bo'lim keyed by
  its id, so a language switch keeps the pick; a typed one by its text).
- **The edit form** shows the bo'lim read-only («{code} yacheykasidan») while
  «Mas'ul yacheyka» is unchanged and its cell has one; otherwise the typed
  field, with the typed departments as suggestions. The typed `department`
  stays stored either way.
- **The external API carries it as `cell_department`** (`equipment.DERIVED`,
  after `cell_leader`) — one string, Uzbek: name, room number, «A blok ·
  2-qavat» (`equipment_cells.bolim_text`); `null` where no linked cell has a
  bo'lim. Its manual line is in all four languages (`f_eq_cell_dept`).

## Four cards over the register (2026-12-05)

The operator asked for «main 4 info cards» on the page; these four were
proposed and approved. They sit above the table (`Cards` in
`pages/Equipment.jsx`), two by two on a phone, and are computed in the browser
from the rows `/api/admin/equipment` already serves — no endpoint changed.

- **What they count**: the WHOLE register, never the filtered rows (the /cells
  cards' rule) — so pressing one never changes its own number.
  1. **«Jami uskunalar»** — the row count, «Otdellar: N» (distinct departments
     as the «Otdel» column prints them, the linked cell's bo'lim first) and the
     three biggest of them (`FigureList`). While a filter narrows the table,
     pressing it clears every filter.
  2. **«Holati»** — the graded count, and A · B · C · «Baholanmagan» as ONE
     `SplitBar` + `SplitLegend`. **The letters wear one neutral indigo ramp
     (`GRADE_COLOR`, A darkest) and «no letter» the slate fold — never a
     traffic light**: what the letters mean is still not stated (on the seed,
     29 A · 66 B · 209 C reads more like an ABC criticality ranking than a
     condition grade — the operator's call). Each legend item is a button
     (`SplitLegend` `onPick`, the template's new prop): it shows only that
     letter; pressed again, it clears it. «Baholanmagan» is now also an option
     of the «Holati» filter (`NO_GRADE`).
  3. **«Mas'ul biriktirilmagan»** — rows with no brigadir, no leader (both as
     the columns print them: a LINKED row's are its cell's), no «Mas'ul
     yacheyka» text and no «Mas'ul shaxs» (`GAPS.noOwner`); a meter of its
     share and, under it, how many rows have a «Mas'ul shaxs» picked from
     Verifix (`responsible_id`).
  4. **«INV-kodi yoki seriyasi yo'q»** — rows missing either (`GAPS.noId`),
     with «INV yo'q · seriya yo'q» under its meter.
- **A gap card is ONE button** (KPICard `pressable`) opening exactly its rows:
  the search and every filter are cleared, then the NEW «Kamchilik» filter is
  set — its options are the four `GAPS` predicates (no one responsible · no
  INV or serial · no INV · no serial), so the pick stands as a chip and is
  cleared like any other. A card and its filter are ONE predicate, so the
  number on the card is the number of rows it opens. With nothing missing a
  gap card reads «Hammasida bor» in green and opens nothing.
- Loading draws skeletons of the final size and every bar, legend and line is
  always present, so the table never moves under the cards.
- **A new card or gap**: a predicate in `GAPS` (+ its label in `GAP_LABEL`
  and `equipmentText.js`, four languages) gives the filter option and the
  count at once.

## Two shifts' people and their round windows (2026-12-09)

For «Uskunalar tozaligi» (`docs/equipment-clean.md`, «Per shift, by the clock,
scored»): «Mas'ul shaxs» is now the **1-smena** person and `responsible2` /
`responsible2_id` the **2-smena** one, picked from Verifix the same way
(`ResponsibleField` with `keys`); `times1` / `times2` hold each shift's three
round windows, validated by `equipment_clean_day.check_times` on save (422
`times_<why>` with the shift) — blank = the machine follows the default
windows (`DEFAULT_TIMES`, from 2026-12-17; the form states them under the
fields — `docs/equipment-clean.md`, «Default round times»). The form edits both; the table has a
«Mas'ul shaxs · 2-smena» column. A body that leaves the four fields out (a tab
from before) keeps what is stored. The external `/equipment` endpoint and its
manual carry the four fields (they follow the form).


## «Excel» — the table as it stands (2026-12-19)

The operator, on a screenshot of the register: «This should be excel
exportable». An «Excel» button on the toolbar, left of «Uskuna qo'shish», for everybody who
opens the page — read-only, so a specialist who edits round times only exports
too. The word «Excel» shows from 2xl (1536 px) up and the icon alone below,
«Excel» on hover (the «Brak hisoboti» button): with the word, a 1280 px laptop
folded the three filters into «Filtrlar», which it had shown unfolded.

- **The file IS the table on the screen**: the columns the picker shows, in its
  order (a hidden column is not in the file); every row the search and the
  filters leave, in the sort's order — ALL of them, not the page on screen; «№»
  runs 1…N down the file as it does across the pages.
- **Each cell is what the column prints** (`exportCell` in `pages/Equipment.jsx`):
  a linked row's brigadir and leader its cell's today, the department the
  cell's bo'lim line in the reader's language, the cell codes, «Mas'ul shaxs»
  transliterated where picked — with ONE difference: a brigadir or leader is
  written WHOLE («Artikova Masuda», two people «, »-joined) where the screen
  shortens them to «A. Masuda» for room. An empty cell is a grey «—», as on the
  screen (a blank spreadsheet cell reads as «not applicable»). INV codes and
  serials stay TEXT — identifiers, and a 16-digit serial would lose digits as a
  number.
- **The page sends the cells; the server lays them out** —
  `POST /api/admin/equipment/export.xlsx` (`require_page("equipment")`), through
  `services/table_mirror.py` (gold banner, the scope lines, gold header, zebra
  rows, autofilter, frozen header, landscape fit-to-width). The browser builds
  the cells because two columns are printed by it alone: a name through the
  reader's name overrides, and the bo'lim line in their language — a server
  formatting the same rows would print a different name wherever an override
  exists.
- **The file's head**: the page's title, then the active filters and the
  search («Otdel: … · Holati: … · Qidiruv: «…»», or «Filtrsiz — butun
  ro'yxat»), then the row count and the Tashkent time it was made. Named
  `uskunalar_<date>.xlsx`; a download in a browser, a bot message inside
  Telegram (`xlsx_delivery`); in «Jurnal» as `export.equipment`.
- **A new column** needs nothing more here: a key in `COL_KEYS` reaches the
  file through `exportCell`'s default (the row's own field) — give it a case
  there when the screen prints it differently.

## «Mas'ul shaxs» from «Uskunalar ro'yxati — yangi» (2026-12-19)

Abbos sent mr_karimoff's Google sheet «Uskunalar_royxati_Safia_-_yangi_»
(id `1znNauXBNopvM6HupDn075OEkd28gD7eW-EiNW_3kxMc`) with «put the people in
the Mas'ul shaxs column onto the machines», deadline the same day. Its column
F names the responsible person per machine, by room (A-blok, B-blok; the Keles
and Tanxo tabs name nobody), sometimes marked «1-…» / «2-smena …».

- **Matched by hand in a session, written as data**: each sheet row was placed
  on ONE register row (serial, then the name within the sheet's room, then the
  serial anywhere) and each name on ONE current worker of the Verifix
  directory (read from production through the report door). Only the certain
  pairs are in the pass — `startup.EQUIPMENT_PEOPLE_BLOCKS`, one line per slot
  «equipment id · shift · Verifix id  note», read by
  `services/equipment_people_fill.parse`. The first pass
  (`equipment_people_2026_12_19`) carries 194 slots (169 1-smena, 25 2-smena);
  five names were placed by hand against the directory: «Sapraov Norboy» →
  SAPAROV NORBOY (2982), «ТУРГУНБОЕВА МУЙЯССАРХОН» → TURG'UNBOYEVA
  MUYASSARXON (3074), «Avazov Pavshan» → AVAZOV RAVSHANBEK (2143),
  «Xudoynazarov» → XUDOYNOZAROV ABDUROXMON (3636, the dishwasher),
  «Polatov Mirjalol» → PULATOV MIRJALOL (31298).
- **The sheet wins** (the operator): a slot that already had somebody else
  gets the sheet's person (one did — #1 Food Mixer HX B=30-S, from
  MUSTAFAQULOV ABBOS to JONNAYEV ASLIDDIN), and the report lists every
  replacement.
- **The write is the page's own** (`equipment_people_fill.apply`): the
  directory's name copied beside the id, the shift's «Uskunalar tozaligi»
  slot started afresh (`sync_ready(reset=…)`), the people tied to their
  profiles (`tie_people`) so they open the page, one «equipment.updated» row
  per machine in Jurnal — undoable there. A person no longer working
  (status ≠ W) or a machine since deleted is skipped and reported; an empty
  directory writes nothing and leaves the flag unset. The admins get one DM
  with the counts.
- **Not in the pass, waiting on Abbos**: a cell naming several people with no
  shift (21), a «3-smena» (8 — the register has two shifts), the «Unxona»
  rows whose «Qo'shimcha» column names other people (6), «Али» alone (4),
  «Хакимов Озод. Али — 2 сменада» (1), «аппарат номаьлум» (1), the Sloyka
  raskatka SNR0016463 listed twice (1) and «Ravshanov.O» on the Feletti (two
  dishwashers, Obidjon and Odil).
- **The sheet's machines the register lacked — added the same day** (the
  operator: «Add the 11 machines»; `startup.add_equipment_from_sheet`, flag
  `equipment_added_2026_12_19`). Checked against production's register first,
  the eleven were EIGHT new machines — FORMEX, VMI, AVAMO (Makarons, 7314),
  Robot coupe MP 350 ultra (Goryachiy A 1, 2521), Food Mixer B30-C 202355229
  and Mikser HX B10-S A4211 (Krem zogatovka, 4221), TELME Termocrema T 150
  (Ekler, 7311, 2-smena), N.H.A testodelitel NH-604-2P (Sdoba B 3) — added with
  the sheet's name (as «Uskuna nomi (Doc)»), serial and «Hozirgi holati», the
  room's department, cell, brigadir and leader copied from its other rows
  (`equipment_people_fill.add`: a machine with the same department, Doc name
  and serial is never added twice), each its «equipment.created» in Jurnal and
  the sheet's person on it. Two were already rows: **Rheon is #311**, which had
  no room — its blank status, department, cell, brigadir and leader filled from
  the sheet (`fill_blank`: only blanks, only while the row is still «Rheon»);
  **Speszazmastika's «Mikser HX B10-S» is #183 «Mikser southdor»** — the old
  workbook listed that room's same three machines (#320 «Mikser» at the same
  cell was added later by hand and is left alone). **«Mikser Model - B7 LE
  beliy 4614» is NOT added**: its 1-smena line reads «аппарат номаьлум» and
  «4614» is a cell code, so it is likely #145, the second B7 LE of cell 4614
  that the sheet leaves without a person — asked of Abbos. The Jurnal rows are
  written after the commit (`equipment_people_fill.record`), so a rolled-back
  run leaves none behind.
- **A further pass is a NEW key** in `EQUIPMENT_PEOPLE_BLOCKS` (its own flag);
  never edit a pass that has run.

## «Tarix» — the register's own history (2026-12-21)

The user: «The Uskunalar page should have its own history view». Until then
the only place to see what changed in the register was the admin «Jurnal»
(`/panel/logs`), which only admins open.

- **A view of the page, «Ro'yxat · Tarix»** (`SegmentedToggle asTabs`, kept in
  the URL as `?v=history`; `&m=<id>` narrows it to one machine). It is
  `pages/EquipmentHistory.jsx`: a `TableCard`, newest first, 50 a page, paged
  on the server. Columns: time · who (`ProfileAvatar` + name + role) · machine
  (today's name and INV, «o'chirilgan» once it is gone) · action (qo'shildi /
  tahrirlandi / o'chirildi) · what changed — `field: old → new` under the
  register table's OWN column labels in the reader's language, one line, cut
  with «…», whole on hover; a tap opens every change in a `Modal`. A phone
  gets cards. Filters: the period (`DateRangePicker`, «Barcha vaqt» by
  default), the search box (the machine's kept name, today's name / INV /
  serial, who did it, any value in the changes — a person's name, an old INV)
  and the action in `FilterPanel`.
- **Each row's ⋮ has «Tarix»**: it opens the view narrowed to that machine,
  shown as a chip of the «Uskuna» filter that clears it. The modal's «Faqat
  shu uskuna» does the same from any row. A deleted machine is narrowed by its
  id, so its history still shows, under the name the rows kept.
- **Read from the action register, nothing new is stored**:
  `GET /api/admin/equipment/history` (routers/equipment.py, `history_query`),
  `require_page("equipment")` — whoever opens the page reads it, the
  Automation Specialists (round times only) included. Plain `def`; filters,
  count and paging in SQL; the INV / serial search is a subquery, never a
  literal `IN`. It reads ONLY the rows with the three action keys
  `equipment.created` · `equipment.updated` · `equipment.deleted`, target kind
  `equipment`, outcome `done` — never the middleware's thin automatic row for
  the same request. Every writer of a machine uses those keys: this page's
  add / edit / delete (an Automation Specialist's times-only edit is an
  ordinary `equipment.updated`), «Uskunalar tozaligi»'s «Raund vaqtlari» bulk
  set (`PUT /api/equipment-clean/times` — one row per machine changed, beside
  its own `equipment_clean.times_set`), and the one-shot fills of 19 Dec
  (`equipment_people_fill`, source `system`). A picked person's Verifix id is
  said by the directory's name (`names` in the answer); an id beside its name
  change is said once, by the name. The Jurnal's admin-only rule is unchanged.
- **What it cannot show, stated rather than faked**:
  - «Mas'ul brigadir» and «Mas'ul lider» of a LINKED row are read off the
    cell (`DERIVED`, never stored), so a cell's new leader changes them with
    no equipment record at all — the history shows only what was typed into
    the row's own fields.
  - The one-time seed of 319 rows (`startup.seed_equipment`) wrote no Jurnal
    rows: those machines' history begins with their first edit.
  - A row written while the action register's queue was full or failing is
    lost there (the register never breaks the action) and so is missing here.
  - The «Sozlash» setup photos (`equipment_clean.setup_sent`) and the daily
    rounds are not changes to the register and are not listed.

## Found from the header search (2026-12-23)

The header's «Qidiruv» finds a machine by name, INV code, serial, cell or
bo'lim and opens it here as `/equipment?m=<id>` — «Ro'yxat» narrowed to that one
row, shown as a chip of the «Uskuna» filter that clears it (the same `m` «Tarix»
reads). Opening one lets go of the search and filters left from before, so the
machine is never hidden by them; clearing the filters clears it too. An id the
register no longer holds shows «#id» and «nothing found». The record of the
search itself: `docs/navigation-and-shell.md` «Qidiruv».

## The machine's window — a row click (2026-12-28)

The operator, on the product window of «Zagruzka fayli» beside this table: «When
I click the row of Equipments table, it should open the popup of details like it
is currently with Zagruzka file katalog table».

- **A click anywhere on a row opens the machine's window**
  (`pages/EquipmentDetails.jsx`, drawn by `pages/Equipment.jsx`) — the product
  window's anatomy (`PositionModal`: `max-w-4xl`, a narrow tinted column on the
  left, ‹ n / N › and a ⋮ in the header, a bottom sheet on a phone), with a
  machine's content. It is a component of its own; `PositionModal` is not shared.
  - **Header**: the name (Real, else Doc), «INV …», the condition letter and —
    from md up — the department.
  - **Left, «Uskuna ma'lumotlari»**: both names, serial, INV code, condition,
    department.
  - **Right**: «Mas'ul yacheyka» (the codes, each a `CellLink` on a linked
    row), «Mas'ul brigadir» and «Mas'ul lider» — every person on a line of
    their own, avatar and WHOLE name (the table shortens them for room), each a
    `PersonLink`; a linked row says under them that the two are the cell's
    today. Then «Uskunalar tozaligi»: one tile per shift, one under the other —
    its «Mas'ul shaxs» on the left (a picked person's shouted directory name
    read in title case, `nameCase`; a name typed before the picker marked
    «Qo'lda yozilgan»; nobody → «Biriktirilmagan») and its three round windows
    in order on the right, the machine's own or the default ones under a
    «Standart» mark. (The first hours of the window had the two tiles side by
    side; they stack since «Edit in place», so a shift's six clock fields have
    room where its reading list stood. Below md a tile has no frame — a rule
    parts the shifts — for the same reason.)
- **Every field is shown whatever the columns picker hides**, each as its
  column prints it (`deptLabel`, `peopleOf` — the linked cell's first).
- **It is also THE form — «Edit in place»** (the operator's answer, the same
  day, to «should the window's fields be editable in place like the product
  window»). The dialog the page had for adding and changing a machine is GONE;
  the window is the one place a machine is added or changed.
  - **Reading first.** A row click opens it reading: footer «Yopish» ·
    «Tahrirlash» («Raund vaqtlari» for an Automation Specialist). That button
    turns every value into its field WHERE IT STANDS — the names (three rows
    each, one line of text), serial, INV code, the condition picker, the
    department; «Mas'ul yacheyka» as the picker of active cells; each shift's
    «Mas'ul shaxs» as the Verifix picker (`ResponsibleField`, moved here from
    the page) and its six clock fields (`RoundTimesFields`). What cannot be
    typed stays as it reads: a linked cell's brigadir, leader and bo'lim, while
    «Mas'ul yacheyka» stands as stored — change the cell and the typed fields
    come back, as in the old dialog. An Automation Specialist's form opens the
    round times ALONE (the server keeps every other field anyway).
  - **Footer of the form**: «Bekor qilish» · «Saqlash va keyingisi» (md and up,
    where there is a next machine) · «Saqlash». Both saves are shut until
    something really changed — a value typed and put back is no change — and
    while both names are empty (the rule stands under «Real» as a hint from the
    start and turns red, so naming the machine moves nothing).
  - **«Saqlash»** goes back to reading with the new values; **«Saqlash va
    keyingisi»** opens the machine that WAS next in the list when the button
    was pressed (the save itself may move this one in the sort) and stays a
    form, so a run of machines is edited without leaving it.
  - **Opened AS a form** — a row's ⋮ «Tahrirlash» / «Raund vaqtlari», and
    «Uskuna qo'shish» (a NEW machine is the window with no row behind it: no
    stepper, no ⋮) — it CLOSES on a save or a cancel, as the old dialog did
    (`editing` on the page: `"direct"` against `"window"`).
  - **A draft is never lost silently.** Only what was changed is held
    (`draft`, tied to its machine), over the live row. ✕, Escape, the backdrop
    and Telegram's Back ask «Saqlamasdan yopilsinmi?» (the dialogs' own
    question); ‹ › and the window's other tabs say «Avval o'zgarishni
    saqlang» and wait; «Bekor qilish» is asked for by name and drops it.
  - **A refused save keeps everything typed**: a shift's round times are said
    under THAT shift's fields (half-filled ones before anything is sent, the
    server's `times_*` after) AND in the footer («2-smena: …», `T.timesErr`) —
    shift 2 is below the fold on a laptop and both are on a phone, and a Save
    that changes nothing on screen reads as broken; anything else is a toast.
    `onSave` never rejects, so the buttons cannot stay spinning.
  - **No old value flashes after a save**: the row the server answers with
    REPLACES the list's row in the `["equipment"]` cache before the draft is
    let go (whole, never merged — `_out` carries every cell-link key, and a
    merge would keep the old cell's people under a new code); the refetch
    follows.
  - Its ⋮ keeps ONE action, «O'chirish» (not drawn for a times-only viewer; a
    deletion closes the window with its row, form or not). «Tarix» and the
    setup photos, which stood there for the first hours, are TABS — below.
  - The stored fields' list is `pages/equipmentFields.js` (`EMPTY`,
    `FIELD_KEYS`, `GRADES`, `CODE_SPLIT`) — the page and the window share it;
    widen it together with `routers/equipment.EquipmentIn`.
- **Three tabs — «Ma'lumotlar» · «Tarix» · «Qabul qilingan rasmlar»** (the
  operator, the same day, on the window's ⋮: «History and Accepted Photos
  should be also visible and editable in there. Make it tabs, details, history,
  accepted photos»). A `SegmentedToggle asTabs` in a strip under the title that
  never scrolls (`Modal`'s `subHeader`, added for it). A NEW machine has no
  tabs.
  - **«Ma'lumotlar»** is everything above — reading, and the form.
  - **«Tarix»** (`pages/EquipmentMachineHistory.jsx`): what was changed on THIS
    machine, newest first — the page's own history endpoint narrowed by `eid`,
    nothing new on the server. One machine has few entries, so each shows every
    change in full (`field: old → new`, the page's «Tarix» view cuts them to a
    line); 50 a page (`Pagination`), another machine starting at its first.
    **It is a record — read, never edited**: the operator's «editable» is the
    photos. It is read again every time the tab opens (the action register is
    written through a queue; a change saved a moment ago may land a beat
    late), and ‹ › never show the last machine's rows as the next one's. How a
    row is read (`readChanges`, the kind chips, the actor) is ONE file,
    `pages/equipmentHistoryRead.js`, shared with the page's view. What the
    history cannot show is unchanged — the section «Tarix» above.
  - **«Qabul qilingan rasmlar»** (`pages/EquipmentPhotos.jsx`, its own chunk):
    the machine's two setup sets as «Uskunalar tozaligi» · «Sozlash» keeps
    them — the same answer under the same query key (`GET
    /api/equipment-clean/setup`, `setupState.KEY`) and the same body
    (`equipmentClean/SetupSet.jsx` `SetPanel`, moved out of `Setup.jsx` so both
    draw one). The window is wide, so the two sets stand SIDE BY SIDE, each
    headed by where it stands (olinmagan · tekshirilmoqda · rad etildi · qabul
    qilindi), instead of behind a second toggle. **A set is replaced there**:
    «Rasmlarni almashtirish» opens the three-frame form in place (camera, or
    photos from the device), the AI reads it, the answer is read again every
    4 s while it does, and the new set takes the old one's place once
    accepted — every rule is «Sozlash»'s (`docs/equipment-clean.md`). A set
    still cannot be REMOVED, only replaced.
    - **Whose it is**: whoever sets machines up (`equipment.setup`, admins) —
      the people the ⋮ item was drawn for; for everybody else the tab is not
      drawn and the setup answer is never asked for. A machine outside a
      plant-bound specialist's reach is not in their answer and says so.
    - **Frames are one machine's**: the panel is keyed by the machine, so a
      frame taken on one never follows ‹ › to another; and it stays mounted
      behind the other tabs once opened, so a look at «Tarix» loses none
      (as «Sozlash» keeps both sets mounted). Hidden, it reads nothing.
  - **One height on every tab and in both modes** (`md:h-[640px]`, a phone's
    sheet at its full height; a short screen shrinks the body, which scrolls):
    a switch, «Tahrirlash» or a three-line history moves neither the strip nor
    the footer under the pointer. Every tab opens at its top.
  - **Footer**: «Tarix» and the photos have «Yopish» alone — one is read, the
    other is sent by its own form. **A draft holds the tabs** as it holds ‹ ›
    (the form's buttons live on «Ma'lumotlar»); a form with nothing changed
    lets them through and is still a form on the way back. ‹ › keep the tab.
  - **The row's ⋮ in the table is unchanged**: «Tarix» still opens the page's
    history view narrowed to the machine, «Namuna rasmlari» still opens
    «Sozlash» on it.
- **‹ › walk the rows the table LISTS** — the search's and the filters' rows in
  the sort's order, across the pages, not the 50 on screen; the table's page
  follows, and closing leaves the table on the page the machine stands on NOW
  (a save may have moved it in the sort). They work in the form too, once
  nothing is unsaved. A machine the filters no longer list (it was just edited)
  keeps its window and loses the stepper.
- **What does NOT open it**: a person's name, a cell code and the ⋮ keep their
  own action; a drag that selected text — an INV code or a serial being
  copied — is not a press.
- **By keyboard**: ONE name per row is a button (`aria-haspopup="dialog"`) —
  the Doc name (the locked column), or the Real name where the row has no Doc
  name and that column is shown. Closing returns focus to it.
- **Not changed**: the header search still opens a machine as `?m=<id>` (the
  table narrowed to that row), and the window is not in the URL.
- Nothing changed on the server: the window is drawn from the rows
  `GET /api/admin/equipment` already serves and saves through the same
  `POST` / `PUT`. Its words are `d*` keys in `pages/equipmentText.js` (four
  languages); «Saqlash va keyingisi» and «Avval o'zgarishni saqlang» are the
  product window's own (`production.pos.saveNext` / `saveFirst`).
- Checked in headless Chrome on sample rows (135 checks, 60 of them the tabs' —
  each tab at 1440, 1024 and 375 px with the strip and footer unmoved, a set
  replaced from device photos and accepted, the camera opened over the window
  and closed by Escape and its ✕ with the window standing, frames kept across
  a look at «Tarix» and gone on ‹ ›, a draft holding the tabs, a viewer
  without the setup grant, a times-only viewer, a new machine. NOT checked for
  the tabs: production data, a real camera (headless Chrome has none — the
  camera's «cannot open» state is what was seen), and «Sozlash» itself after
  its panel moved files — that move is the same lines, compared by diff, never
  opened in a browser. The first 75: read → form → save
  with a slow refetch, refusals, save-and-next under a sort, a cell changed
  and cleared, the ⋮ and «add» doors, the times-only viewer, 1024 px, a 375 px
  phone) — not on the production register.
