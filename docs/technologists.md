# «Texnologlar» — the cold rooms' temperature journal (2026-12-04)

The operator: «Open a new app called Technologists, have this screens. This new
app should be visible only to admin for now», with the full export of the ДКК
«Журнал температур» web app (a separate Next.js / Cloudflare app). That app is
now part of the platform: a launcher app «Texnologlar» (`APPS` id
`technologists`, icon `Microscope`, hue teal) with seven screens, all under ONE
page key `technologists`.

- **Admin-only for now**: `PAGE_KEYS` + `DEFAULT_PAGE_ACCESS["technologists"] = []`
  (`permissions.py`, mirrored in `config/pages.js`), in `ADMIN_PAGES`
  (`capabilities.py`). Like every page it is grantable — the operator opens it to
  a person or a role on the Permissions tab / the org chart when they decide to.
  Every `/api/technologists` route is `require_page("technologists")`, every
  route in `App.jsx` is `RequirePage page="technologists"`.
- **Code**: `services/technologists.py` (the rules and the arithmetic, no HTTP),
  `routers/technologists.py` (who may do what), models `Tech*` in `models.py`
  (tables `tech_*`, created by `create_all`), pages in `pages/technologists/`
  (`techText.js` the words in four languages, `techUtil.js` the helpers and the
  reading form's state, `techShared.jsx` the shared components),
  `tests/test_technologists.py`.

## The screens

| Route | Menu | What it is |
|---|---|---|
| `/technologists` | «Yangi o'lchov» | the entry form: place (bo'lim · blok · qavat · kamera), control time, the sensor's and the thermometer's figures, photos / videos; beside it the month and today at a glance |
| `/technologists/journal` | «Jurnal» | one month of readings, newest first, 50 a page; place filters, search (camera or person); per row: correct, history, files, its problem, delete (manager) |
| `/technologists/report` | «Oylik hisobot» | one camera's month: every day × the six control times, «sensor / actual» and who; filled ÷ expected (expected counts only control times already reached) |
| `/technologists/archive` | «Arxiv» | every month the journal holds: readings, cameras, off-standard, not closed, with files; a month opens its journal or report |
| `/technologists/problems` | «Tuzatuvchi choralar» | the readings off their standard as cards; corrective actions with photos; the manager closes or reopens; `?id=` shows one |
| `/technologists/analytics` | «Tahlil va statistika» | a manager's month: readings, problems, problem share, closed share vs the month before; warmer / colder / mixed; status split; six months; cameras ranked |
| `/technologists/standards` | «Kamera standartlari» | each camera's standard; the cameras the journal holds without one |

## The rules (carried over from the source app)

- **Control times every four hours** — 00:00, 04:00, 08:00, 12:00, 16:00, 20:00
  by Tashkent's clock (`tech.clock`, `live_overview.now_local`). ONE reading per
  department · block · floor · camera · date · control time
  (`uq_tech_measurements_slot`); a second is refused `duplicate`.
- **Departments, blocks, floors are fixed lists**, stored as codes and printed
  in the reader's language: `dkk · biscuit · hot · cold · cake · warehouse`
  (ДКК, Бисквитный, Горячий, Холодный, Тортовый цех, Склад — the source app's
  list), blocks `A` · `B` (printed «Б» in ru / uz_cyrl, as the source app wrote
  it), floors `0 · 1 · 2`. A camera is free text (≤ 80), picked from the
  cameras known at that place or typed new.
- **A temperature** is −100…100 with at most one decimal; a comma is a point.
  On a phone the sign is its own toggle (iOS's decimal keypad has no minus) and
  starts on «−» for a camera whose standard is below zero.
- **Two kinds of holder**, as in the source app's employee / «руководитель»:
  a MANAGER is `page.admin.technologists` (`page_admin` — every admin today);
  anybody else holding the page sees and writes ONLY their own readings, ONLY
  at the control time it is now (`not_now`; a past interval is the manager's —
  `past_interval`), may give a camera its FIRST standard, and writes actions on
  their own problems. Nobody enters a future date (`future`).
- **The standard is COPIED onto the reading when it is saved**: changing or
  removing a standard never re-judges the past. A correction that keeps the
  place keeps the reading's own standard; one that moves it takes the new
  place's current standard.
- **A reading is OFF when either figure differs from its standard at all** —
  colder counts as much as warmer (the source app's rule); the analysis then
  tells them apart (`warmer` / `colder` / `mixed`, one figure each way). A
  reading with no standard is not judged («Standart yo'q»).
- **Every saved version that is off opens its own problem**
  (`uq_tech_problems_version`), carrying a snapshot of the reading as it was.
  A correction keeps the old version as a revision (`tech_measurement_revisions`,
  «O'zgarishlar tarixi»).
- **A problem's flow**: `open` → an action is written (5–1500 characters, with
  photos) → `submitted` → the manager closes it with a comment (`closed`) or
  reopens it with one (back to `open`). Every step is an event; every write
  carries the version it read (`stale` when somebody got there first).
- **Deletions** (a manager's) go to the action register «Jurnal»
  (`technologists.reading.deleted`, `technologists.standard.set / changed /
  deleted`).

## «Tahlil» — how it counts (`services/technologists.analyse`)

ONE incident per reading, however many times it was corrected: its first
problem's snapshot fixes its month and place, its status is the least finished
of its problems (`open` beats `submitted` beats `closed`). Judged = readings with
a standard; problem share = problems ÷ judged; closed share = closed ÷
problems; a REPEAT camera had problems on 2 or more days of the month. The
month is compared with the one before (a month still running against a whole
one — the source app did the same). Six months for the trend; cameras ranked by
problems, then open ones, 50 a page.

## Files

Photos and videos ride the chat attachments' machinery: `appeal_body` reads the
multipart, `relay_uploads` checks each file (≤ 10, ≤ 20 MB) and stores it in the
archive channel; `tech_files` keeps only the Telegram file id. A file opens
through `/api/technologists/files/{id}` (images inline → thumbnails and the
Lightbox, anything else downloads in a browser and is sent to the reader's chat
inside the mini app — `/files/{id}/send`). A reading's photo can be taken off
within its edit rights; an action's files are evidence and stay.

## What was NOT carried over

- **The source app's own login, employee accounts, «Доступ» page and «Мой
  отдел и ФИО»** — the platform's profiles, page access and `page_admin`
  replace them; the person on a reading is the platform profile's name.
- **Its Telegram channel and bot** («Фотоотчёты в Telegram») — files go to the
  platform's archive channel. No Telegram ALERT is sent when a problem opens
  (the app is admin-only for now); add one when it opens to technologists.
- **«Фото и видеоотчёт»** (files without temperatures) — not built.
- **Its data**: nothing was imported (the export's five standards were test
  entries). The journal starts empty.

## «Texnologlar biriktiruvi» — who answers for which cell (`/technologists/cells`, 2026-12-04)

The operator sent the sheet «Список технологов» — a column per technologist
(name, shift, phone) and under it the cells they cover — and asked for the
assigned technologists on the cell page and ONE page for the list, «analytic /
register». The sheet answers «what does Zarifa cover?»; the plant asks it the
other way round — «who is 7416's technologist?», «which production cells have
nobody?». So the page is **the sheet turned inside out: coverage first, then
one register read through two lenses.** The eighth screen of the app, same
page key (`technologists`, admin-only for now), menu row «Texnologlar
biriktiruvi».

**The data** — two tables, `technologists` (name, `employee_id` = the Verifix
id or none, `phone` as its digits, `shifts` «1,2,3» or empty) and
`technologist_cells` (a tie; a cell may have several technologists, a
technologist many cells). `services/tech_cells.py` reads them both ways
(`board` for the page, `of_cell` for a cell's own page), `routers/tech_cells.py`
is `/api/technologists/staff`.

**The seed** (`tech_cells.seed`, `startup.seed_technologist_cells`, `later`,
once — `oneshot:technologist_cells_seed_dec04`): the sheet as read on 4 Dec —
15 technologists and 141 codes. After it the PAGE owns the data; `SEED` is
history. What the seed did and did not do:

- Names are the Verifix directory's with that person's id — 14 of 15 found.
  Three were matched by FIRST NAME alone («Мархабо» → Mukimova Marxabo 3301,
  «Дильмурад» → Raimov Dilmurod 2341, «Ибрагимов Фаррух» → Ibragimjonov Farrux
  3172): each the only technologist of that name. «Басида опа» was not found
  and has no phone on the sheet — she is stored under the sheet's words.
- Excel had dropped the leading zero (811 → `0811`, 812, 822, 611) — put back.
- **A code that names no ACTIVE cell ties nothing**, and nothing is guessed:
  0611, 2311, 2322, 3711, 3811, 4615, 5012 are not in the register; 7016 and
  7621 are archived. Two rows carry a product name and no code («Афганка
  коржи», «Выпекания биск») and were left out.
- The sheet is copied AS WRITTEN where it looks wrong: cell 8219 under two
  people (Rasulova Barno, Mukimova Marxabo), 8920 under two, Salixova Oytula
  on «2 smena» with eight first-shift cells. The page shows each; the operator
  or a manager corrects them there.

**The rules**

- **Coverage counts cells that are active AND «Zagruzkada»** (`cells.in_load`)
  — the production cells. A cell out of the загрузка with no technologist is
  no gap; it is still listed on the «Yacheykalar» lens and can be tied.
- **«Boshqa smenada»**: a cell whose brigadir's shift is not among the shifts
  typed for its technologist. A technologist with NO shift typed is checked
  against nothing (the sheet left Marxabo's blank) — never a guess.
- **Plant**: the page takes the shared plant switcher; a viewer pinned to one
  plant gets that plant's cells only (`factory_scope.viewer_unit_ids`), and
  their edit never touches a tie to a cell outside it (`set_cells(scope)`).
- **Who writes**: a holder of the page reads; a manager —
  `page.admin.technologists` — adds, edits, removes a technologist and ties
  cells (from the technologist's form, or «Texnologni tanlash» on a cell's
  row). Deleting a technologist removes their ties. Every write is in the
  action register. Refusals carry a `code` (`no_name`, `duplicate_name`,
  `duplicate_person`, `unknown_person`, `unknown_technologist`, `forbidden`).
- **Verifix is optional**: «Verifix'dagi xodim» is a server-side search of the
  directory (`/staff/people`); picked, the name becomes a link to «Xodim
  kartasi». A technologist not in Verifix is a typed name.
- An ARCHIVED cell's ties stay stored and are not read; a restored cell gets
  them back.

**The page** (`pages/technologists/TechCells.jsx`, parts in
`techCellsParts.jsx`, words in `techCellsText.js` — merged into `TXT` by
`techText.js`):

- Three cards over the scope: **«Texnologi bor»** — the share of production
  cells with a technologist, its meter, and the same split by plant (all
  plants shown) or by shift (one plant); **«Texnologsiz»** — how many have
  nobody, the brigadirs with the most, and ONE press opens exactly those cells;
  **«Bir texnologga»** — cells per technologist, the most and the least loaded.
- `?v=` picks the lens: **«Texnologlar»** (name · shift · phone · cells with a
  bar against the busiest · «Boshqa smenada») — a row opens the technologist's
  card (`?t=<id>`, their cells grouped by brigadir, an off-shift one dashed);
  **«Yacheykalar»** (`?v=cells`: code · brigadir · shift · «Zagruzka» ·
  technologist · phone) — sorted production cells first, filters «Texnolog»,
  «Qamrov» (has / none / two or more) and «Zagruzka».
- A phone number is stored as digits and printed by `utils/phone.js`
  (`phoneText` «+998 90 919 96 82», `phoneHref` a `tel:` link).
- **A technologist is a FACE and a short name in every list** (the operator,
  4 Dec, on seeing the page: «show the profile photos … and shorten their name,
  Name + the first letter of their surname»): `TechFace` + `techShort` in
  `techCellsParts.jsx` — both tables, the phone lists, the «Texnolog» filter
  and the third card. «Raimov Dilmurod» reads **«Dilmurod R.»**
  (`utils/personName.givenInitial`, after `tl()`; «Sh», «Ch», «O'», «G'» stay
  one letter). ONLY a technologist tied to Verifix is shortened — that name is
  known to be «Surname Name»; a typed one («Basida opa») is printed as typed.
  The WHOLE name stays where a person is identified: the card's title, the
  form, the cell-pick dialog, every hover, and the search (which matches the
  whole name, so «Raimov» still finds him). The «Texnolog» column sorts by
  what it prints.
- **The face is the Verifix photo** — the one «Xodim kartasi» shows. The
  register answers `photo: true` where Verifix holds one, and
  `GET /staff/{tid}/photo` serves it to anybody who may open the page — keyed
  by the TECHNOLOGIST, never by an employee id (the assessment's
  `candidate_photo` rule), so the door opens nobody else's face. No photo, or
  nobody in Verifix: initials on the name's hue (`ProfileAvatar`). **The cell
  page's tile wears the same face from 5 Dec** (the operator: «Wherever you
  show the avatar for the profile, show the profile picture»): `cell_details`
  answers `photo` per technologist (`profiles._tech_faces`) and the tile asks
  THIS page's door for the bytes — so the face is drawn for a viewer who may
  open «Texnologlar biriktiruvi» (`useCanOpen("technologists")`) and stays
  initials for everybody else. The cell page is open to every signed-in user;
  the door is not widened for it.

**The cell page** (`/cells/:id`): `cell_details` answers `technologists`
(`of_cell`), and each is a `PersonTile` beside the brigadir's and the
«Boshqaruvchi»'s — role «Texnolog», their shift, their phone as a `tel:` link,
the name opening «Xodim kartasi» where a Verifix id is stored (`PersonTile`
`employeeId` / `plain`). A production cell with nobody shows ONE dashed tile
«Texnolog — Biriktirilmagan»; a cell out of the загрузка shows none. The tile
is on the cell page for everybody who opens the cell — the register page
itself stays behind `technologists`.

Tests: `tests/test_tech_cells.py` (the sheet whole, the seed once, both reads,
what is refused, a plant-bound writer, a face only where Verifix holds one).
