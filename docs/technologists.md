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
| `/technologists/rooms` | «Sovutish kameralari» | the cooling rooms' register: door number, place, the range a room must hold, the cell that works it, its last reading, its photos (2026-12-16, below) |

## The rules (carried over from the source app)

- **Control times every four hours** — 00:00, 04:00, 08:00, 12:00, 16:00, 20:00
  by Tashkent's clock (`tech.clock`, `live_overview.now_local`). ONE reading per
  department · block · floor · camera · date · control time
  (`uq_tech_measurements_slot`); a second is refused `duplicate`.
- **Departments, blocks, floors are fixed lists**, stored as codes and printed
  in the reader's language: `dkk · biscuit · hot · cold · cake · warehouse`
  (ДКК, Бисквитный, Горячий, Холодный, Тортовый цех, Склад — the source app's
  list) and, from 16 Dec, `filling` («Начинка и хамирхона», the operator's new
  department for the first cooling room), from 18 Dec `meat` («Гўшт
  маҳсулотлари» / «Мясные продукты», the freezer 0.12's) and `pizza` («П/ф
  пицца и самса», the freezer 0.10's), blocks `A` · `B` (printed «Б» in ru / uz_cyrl, as the source app wrote
  it), floors `0 · 1 · 2`. A camera is PICKED from the cooling rooms' register
  (from 22 Dec, below) or, when it is not on it, typed (free text, ≤ 80).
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
  reading with no standard is not judged («Standart yo'q»). **At a cooling
  room's place the standard is a RANGE** (16 Dec, below): off only OUTSIDE
  `low … high`, the edges inside (`technologists.bounds` / `differs`).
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

**The 19 Dec renewal** (`tech_cells.RENEW_DEC19`, `tech_cells.renew`,
`startup.renew_technologist_cells_dec19`, `later`, once —
`oneshot:technologist_cells_renew_dec19`, after the seed). Мунавар's list
«Yacheyki bez texnologi» (forwarded by Abbos, 19 Dec): 88 rows — every active
cell the page then showed with NOBODY, columns cell · brigadir · technologist.
The operator: «If ours and this message disagree, this message's variant
wins.» Read against production the same day, ours had nobody on all 88, so
nothing of ours was overturned:

- **32 cells tied**, each to the ONE technologist the list names (`renew`
  makes it the cell's whole answer): Rasulova Barno 0612 1622 A0061 ·
  Fayzullayeva Malika 2811 2812 7121 7131 7312 7315 · Basida opa 3921 · Raimov
  Dilmurod 4324 4421 · Kamolov Abror 4811 7212 8411 8421 · Salixova Oytula 4911
  · Dexqonov Kamoliddin 6611 6621 6711 7213 7611 8322 · Abayeva Sevara 6712
  7111 · Ibragimjonov Farrux 6722 6732 7221 7427 8121 9424 · Mukimova Marxabo
  8211. That covers all 22 Uchtepa production cells the page counted
  «Texnologsiz» on 19 Dec. Names matched to the people stored: «Farrux
  Ibragimov» → Ibragimjonov Farrux, «Дильмурад» → Raimov Dilmurod, «Басида» →
  Basida opa, «Marxabo» → Mukimova Marxabo.
- **43 «нет» / «-» cells** are kept with nobody (`RENEW_DEC19_NONE`; a tie made
  there before the deploy would be removed — the list wins).
- **13 blank rows say nothing** and are not touched: 1614, 4712–4714,
  4721–4727, 6668, 6866 (the last two are Almaty's).
- The list wrote 0110–0114 and 0911–0933 without their leading zero; put back.
- It writes «- no cell» after **0612, 1622, 3921, 0910, 1721** (in English, in
  the list itself). The operator reads it as «a cell without a technologist»,
  like every other row, not as «this cell does not exist»: all five are active
  cells (0612, 1622, 3921 in the загрузка), they are treated as the list's
  other rows — 0612, 1622, 3921 tied as named, 0910 and 1721 («нет») left with
  nobody — and nothing is archived. **The operator, 19 Dec: «Do not archive
  the cells»** — the mark is no reason to archive any of the five.
- Salixova Oytula is typed «2» and 4911 is a first-shift cell, so 4911 shows
  «Boshqa smenada» (as her other cells did); Malika on 2811, 7312, 7315 too.

Tests: `tests/test_tech_cells.py` (the sheet whole, the seed once, both reads,
what is refused, a plant-bound writer, a face only where Verifix holds one, the
19 Dec list whole and `renew` winning over ours).

## «Sovutish kameralari» — the cooling rooms' register (`/technologists/rooms`, 2026-12-16)

The operator sent the «Yangi o'lchov» screen, a photo of a cold room's door —
the yellow sign «0.11 Холодильная камера», «8011» on the door, a sticker
«+2 +4» — and: «add a new screen in there, which is gonna be the table list of
cooling rooms … B blok padval Xalodelnik nachinka va xamirxona». The ninth
screen of the app, same page key (`technologists`, admin-only for now), menu
row «Sovutish kameralari» (icon `Refrigerator`, after «Kamera standartlari»).

**The operator's rulings, 16 Dec** (asked before building):

- **The list stood ALONE until 22 Dec** («Yangi o'lchov»'s camera field was
  free text only) — REVERSED: «marazilka tanlanadigan bo'lishi kk». The form
  now picks its room from this list, see «Picking the room» below. A reading belongs to a room only when its department ·
  block · floor · camera are the room's EXACTLY (the camera name as typed).
- **A room's range judges its readings.** A room carries `low` … `high` (the
  sticker's «+2 +4»); a reading at its place is fine inside it, the edges
  counted inside, and opens a problem outside it. The range WINS over a single
  standard kept for the same place. It is copied onto the reading at save
  (`tech_measurements.standard_low` / `standard_high`, beside `standard`) like
  the single standard — changing or deleting a room never re-judges the past;
  a correction that keeps the place keeps the reading's own range, one that
  moves it takes the new place's. The kind of a problem reads the range:
  `warmer` = above `high`, `colder` = below `low`.
- **A new department** `filling` — «Начинка и хамирхона» (uz «Nachinka va
  xamirxona», en «Fillings & dough room»).
- **«0.11» is the room's number, «8011» the cell that works it** — printed as
  a `CellLink` to `/cells/:id` when the code names an ACTIVE cell, as plain
  text otherwise.

**Picking the room (2026-12-22)** — on «Yangi o'lchov» and in the journal's
correction dialog (`techShared.PlaceFields` given `rooms`, which are
`GET /standards`' `ranges` — now with `number` and `cell_code`):

- The camera field comes FIRST and lists every room of the register under
  «Blok · qavat» captions, each as «1.14 · Морозильная камера №12» with its
  department under it; the search takes the number, the name, the department
  and the cell code. ONE pick fills department, block and floor, and the room's
  range shows at once. Options are keyed by the whole place — rooms share names.
- A department with a single room picks that room; one with several brings
  its own rooms to the top. Moving a picked room's department, block or floor
  by hand clears the camera unless a room of that name stands there.
- A camera that is NOT on the register is still typed («+ «…»»). The offer to
  write a new one is hidden while the search matches a room's number,
  department or cell, so «1.14» never becomes a camera called «1.14».
- The room form and the standard dialog keep the plain fields (no `rooms`).

**The data** — `tech_rooms` (department, block, floor, camera, `number`,
`cell_code`, `low`, `high`, `version`, who changed it last; one room per place,
`uq_tech_rooms_place`); a room's photos are `tech_files` rows with `room_id`
(`ON DELETE CASCADE`). Columns added by `startup.add_tech_room_columns` (`run`).
Code: `services/tech_rooms.py` (checks, reads, the seed), `routers/tech_rooms.py`
(`/api/technologists/rooms`: `GET` the list, `POST` / `PUT /{id}` multipart
with photos, `DELETE /{id}`), the page `pages/technologists/TechRooms.jsx`,
its words `techRoomsText.js` (merged into `TXT` by `techText.js`).

**The seed** (`startup.seed_tech_rooms` → `tech_rooms.seed_pending`, `later`).
The operator sends the rooms ONE BY ONE (18 Dec: «Lets add one by one»), each a
door photo and a line, so **every room in `tech_rooms.SEED` carries its own
two flags** — `flag` (the room made) and `photo_flag` (its door photo relayed
to the archive channel, set only once Telegram stored it; a server with no
Telegram retries at each boot). A room appended to `SEED` is made at the next
boot although the rooms before it were seeded long ago; a room the page has
edited or removed is never put back. Never reuse or rename a flag. After it
the PAGE owns the data. The rooms so far (the basement is floor `0`, the
sign's «0.»):

| No. | Sent | Place | Cell | Range | Photo · flags |
|---|---|---|---|---|---|
| 0.11 | 16 Dec, «B blok padval Xalodelnik nachinka va xamirxona» | `filling` · B · 0 · «Холодильная камера» | 8011 | +2 … +4 | `tech_room_0_11.webp` · `oneshot:tech_rooms_seed_dec16`, `oneshot:tech_rooms_photo_dec16` |
| 0.12 | 18 Dec, «B blok padval marazilka go'sht maxsulotlari» | `meat` · B · 0 · «Морозильная камера» | 7911 | −18 … −16 (the sticker «-16 -18») | `tech_room_0_12.webp` · `oneshot:tech_room_0_12_dec18`, `oneshot:tech_room_0_12_photo_dec18` |
| 0.10 | 18 Dec, «B blok padval 0.10 marazilka п/ф pitsa va somsa» | `pizza` · B · 0 · «Морозильная камера» | 7811 | −18 … −16 (the sticker «-16 -18») | `tech_room_0_10.webp` · `oneshot:tech_room_0_10_dec18`, `oneshot:tech_room_0_10_photo_dec18` |
| 2.25 | 19 Dec, «A blok 2 etaj 2.25 Xaladelnik xamirxona» | `dough` · A · 2 · «Холодильная камера» | 9011 | +2 … +4 (no sticker — a fridge's) | `tech_room_2_25.webp` · `oneshot:tech_room_2_25_dec19`, `oneshot:tech_room_2_25_photo_dec19` |
| 1.14 | 19 Dec, «A blok 1 etaj marazilka 1.14 padnos tort» | `tray_cake` · A · 1 · «Морозильная камера №12» | 3411 (the door «3411-01-80») | −18 … −16 | `tech_room_1_14.webp` · `oneshot:tech_room_1_14_dec19`, `oneshot:tech_room_1_14_photo_dec19` |
| 1.15 | 19 Dec, «A blok 1 etaj 1.15 marazilka padnos tort» | `tray_cake` · A · 1 · «Морозильная камера №13» | 3411 (the door «3411-81-125») | −18 … −16 | `tech_room_1_15.webp` · `oneshot:tech_room_1_15_dec19`, `oneshot:tech_room_1_15_photo_dec19` |
| 1.16 | 19 Dec, «A blok 1 etaj 1.16 Marazilka smaska tort» | `coated_cake` · A · 1 · «Морозильная камера №14» | — | −18 … −16 | `tech_room_1_16.webp` · `oneshot:tech_room_1_16_dec19`, `oneshot:tech_room_1_16_photo_dec19` |
| 1.17 | 19 Dec, «A blok 1 etaj 1.17 marazilka slivka qaymoq» | `cream` · A · 1 · «Морозильная камера №15» | — | −18 … −16 | `tech_room_1_17.webp` · `oneshot:tech_room_1_17_dec19`, `oneshot:tech_room_1_17_photo_dec19` |
| — | 19 Dec, «A blok 1 etaj shoker» | `shocker` · A · 1 · «Шоковая камера» | — | −30 … −25 (the sticker «-25 -30») | `tech_room_a1_shocker.webp` · `oneshot:tech_room_a1_shocker_dec19`, `oneshot:tech_room_a1_shocker_photo_dec19` |
| 1.20 | 19 Dec, «A blok 1 etaj 1.20 Marazilka krugli tort» | `round_cake` · A · 1 · «Морозильная камера №17» | 4011 | −18 … −16 | `tech_room_1_20.webp` · `oneshot:tech_room_1_20_dec19`, `oneshot:tech_room_1_20_photo_dec19` |
| 1.04 | 19 Dec, «A blok 1 etaj 1.04 Marazilka maryam pirojni va tort» | `pastry` · A · 1 · «Морозильная камера №6» | — | −18 … −16 | `tech_room_1_04.webp` · `oneshot:tech_room_1_04_dec19`, `oneshot:tech_room_1_04_photo_dec19` |
| — | 19 Dec, «A blok padval marazilka ekler va meva» | `eclair` · A · 0 · «Морозильная камера» | — | −18 … −16 | `tech_room_a0_eclair.webp` · `oneshot:tech_room_a0_eclair_dec19`, `oneshot:tech_room_a0_eclair_photo_dec19` |
| 0.02 | 19 Dec, «A blok padval 0.02 marazilka spes tort» | `special_cake` · A · 0 · «Морозильная камера» | — | −18 … −16 | `tech_room_0_02.webp` · `oneshot:tech_room_0_02_dec19`, `oneshot:tech_room_0_02_photo_dec19` |
| 0.03 | 19 Dec, «A blok padval 0.03 Xaladelnik dekor» | `decor` · A · 0 · «Холодильная камера» | — | +2 … +4 (no sticker) | `tech_room_0_03.webp` · `oneshot:tech_room_0_03_dec19`, `oneshot:tech_room_0_03_photo_dec19` |
| 0.09 | 19 Dec, «A blok padval 0.09 Xaladelnik nachinka va djem» | `jam` · A · 0 · «Холодильная камера №1» | — | +2 … +4 (no sticker) | `tech_room_0_09.webp` · `oneshot:tech_room_0_09_dec19`, `oneshot:tech_room_0_09_photo_dec19` |
| 0.15 | 19 Dec, «A blok padval 0.15 Xaladelnik tuxum» | `eggs` · A · 0 · «Холодильная камера №5» | 0611 | +2 … +4 (no sticker) | `tech_room_0_15.webp` · `oneshot:tech_room_0_15_dec19`, `oneshot:tech_room_0_15_photo_dec19` |
| 2.10 | 19 Dec, «A blok 2 etaj 2.10 Marazilka pirok» | `pie` · A · 2 · «Морозильная камера №19» | 6011 | −18 … −16 | `tech_room_2_10.webp` · `oneshot:tech_room_2_10_dec19`, `oneshot:tech_room_2_10_photo_dec19` |
| 2.24 | 19 Dec, «A blok 2 etaj 2.24 Marazilka shedreo va Buryonka» | `shchedroe` · A · 2 · «Морозильная камера» | — | −18 … −16 (no sticker — a freezer's) | `tech_room_2_24.webp` · `oneshot:tech_room_2_24_dec19`, `oneshot:tech_room_2_24_photo_dec19` |
| 2.11 | 19 Dec, «A blok 2 etaj 2.11 Xaladelnik korj xamirlari» | `layer_dough` · A · 2 · «Морозильная камера №20» | 5811 | +2 … +4 (the sticker «+2 +4») | `tech_room_2_11.webp` · `oneshot:tech_room_2_11_dec19`, `oneshot:tech_room_2_11_photo_dec19` |
| 2.12 | 19 Dec, «A blok 2 etaj 2.12 Xaladelnik N21» | `layer_dough` · A · 2 · «Морозильная камера №21» | — | +2 … +4 (the sticker «+2 +4») | `tech_room_2_12.webp` · `oneshot:tech_room_2_12_dec19`, `oneshot:tech_room_2_12_photo_dec19` |
| 2.13 | 19 Dec, «A blok 2 etaj 2.13 Marazilka mastika melkatushni» | `fondant` · A · 2 · «Морозильная камера №22» | 5511 | −18 … −16 | `tech_room_2_13.webp` · `oneshot:tech_room_2_13_dec19`, `oneshot:tech_room_2_13_photo_dec19` |

**A block's 18 rooms, 19 Dec** — Farrux's door posts, forwarded to the operator
by Abbos in one batch (the 0.10 / 0.11 / 0.12 posts came again with them). The
operator's rulings, asked before seeding:

- **The department is the caption's product** («Look at the captions») — one
  new department per product, as on B block: `dough` «Хамирхона», `tray_cake`
  «Торты на подносе» (1.14 and 1.15, both «padnos tort»), `coated_cake`,
  `cream`, `shocker` «Шокер», `round_cake`, `pastry` «Пирожные и торты Марьям»
  (the caption's «maryam» kept), `eclair`, `special_cake`, `decor`, `jam`,
  `eggs`, `pie`, `shchedroe` «Щедрое и Бурёнка», `layer_dough` «Тесто для
  коржей» and `fondant` — sixteen, in all four languages. **2.12**'s caption
  («Xaladelnik N21») names no product, so it shares 2.11's `layer_dough`.
  The journal's department picker carries them all (25).
- **The camera is the sign's type + №** («Морозильная камера №12»), never the
  sign's product in brackets; a sign with no № keeps the bare type, the
  department telling two apart. The shock freezer, which has no sign, is
  «Шоковая камера»; the eclair freezer, which has none either, «Морозильная
  камера». The 1.15 / 1.16 captions read swapped against their signs; the
  camera follows the sign, the department the caption.
- **A door with no sticker takes its type's range** — the fridges 2.25, 0.03,
  0.09, 0.15 +2 … +4, the freezer 2.24 −18 … −16. 2.11 and 2.12 keep their
  sticker's +2 … +4 though their signs say «Морозильная».
- **«3411-01-80» / «3411-81-125» are cell 3411** on both 1.14 and 1.15 (one
  code's slots split across two doors). A door with no code has no cell — the
  page fills it.

The shock freezer and the eclair freezer carry no number, so the boot log names
a room by `tech_rooms.label` (number, else block · floor and camera), and the
seed test keys rooms by their place. The boot relays the photos 3 s apart
(`seed_pending(gap=3.0)`), under Telegram's 20 messages a minute to one channel.

**Adding the next room** = one `SEED` entry (place, number, cell code, range,
photo, two NEW flags) + its photo in `app/data/` + its department, if new, in
`technologists.DEPARTMENTS`, `techUtil.DEPTS` and `techText` (`d_<code>` in
four languages) + a row here. The seed test is written over `SEED` (distinct
flags and places, a known department, `low < high`, a valid photo) and needs
no change.

A freezer's range is judged like any other: −19 is as OFF (`colder`) as −15
(`warmer`) — the operator's range rule of 16 Dec, the source app's «colder
counts as much as warmer».

**Who writes**: any holder of the page reads the register; a MANAGER
(`page.admin.technologists`) adds, edits and deletes a room and its photos
(`manager_only` for anybody else; a room's photo is taken off by a manager
only). Refusals carry a `code`: `bad_temp` (`field` low / high), `bad_range`
(low above high), `duplicate_room` (the place has a room), `stale` (the
version read is not the live one). Every write is in the action register
(`technologists.room.created / changed / deleted`).

**The page**: a `TableCard` — filters department / block / floor, search
(number, camera, cell); columns «№» · camera · department · block · floor ·
range · cell · last reading (date, control time, «sensor / actual», its state
— the newest reading the VIEWER may see: a non-manager sees their own) · photo
· ⋮ (open / edit / delete). A row opens the room's card (the door photo large,
the facts, the last reading, the other photos, who changed it). The form:
place (the camera picked from the known ones or typed), number, cell code,
«from» / «to» with the sign toggle, photos. «Yangi o'lchov», «Jurnal»,
«Oylik hisobot» and «Tuzatuvchi choralar» print a ranged standard as
«+2.0 … +4.0»; the entry form warns before saving a figure outside it.
`/standards` answers the rooms' `ranges` beside `places` (the ranges are NOT
added to the camera suggestions — the list stands alone).

Tests: `tests/test_technologists.py` — `test_a_rooms_range_is_off_only_outside_it`,
`test_cooling_rooms_register_and_their_range` (who writes, the refusals, the
edges, `warmer`, the last reading per viewer, `stale`, the past keeps its
range, the report, deletion), `test_the_rooms_are_seeded_one_by_one_with_their_photos`
(over every `SEED` room: a room appended later is made where the earlier ones
were seeded; a refused photo is retried; a removed room is not put back).

## «Texnolog chaqirish» — a leader calls a technologist (`/tech-call`, 2026-12-22)

A cell LEADER asks for a technologist to come to their cell. The call goes to
the Technologists module («Safia DNA», its owner's CALLS_API.md /
CALLS_API_OPENAPI.md, 22 Dec 2026), which picks the technologist itself (the
cell's technologist on the requester's shift), tells them in its app and bot,
and reports every change back. **We never pick or name a technologist before
their system assigns one** (the operator: «Only who they assign») — our own
«Texnologlar biriktiruvi» is not used to route a call, and the module's
`/calls/cells/{code}` technologist list is neither shown nor stored. Their bot
never writes to the requester, so telling the leader is ours.

- **Who calls** (the operator): leaders of the **Uchtepa** plant, for their own
  live cells (`tech_calls.callable_cells`; the plant matched by name, the
  container-flow way). Almaty is out — the module takes Uzbek phones only. Page
  key `tech-call`, leaders by default; its admins (`page.admin.tech-call`) see
  every caller's calls and may call for any Uchtepa cell with a leader (the
  owner's acceptance checklist is run from our form). A test profile never
  sends (`ValueError("test_world")`).
- **The form** (redone 2026-12-25): the cell (a toggle up to 4, else a list;
  not drawn when there is one; disabled «not in the module»), the direction
  (from `GET /calls/form`, one TILE each with its own hue — seven long names
  never fit a `SegmentedToggle`), the problem, the product (the cell's own,
  `GET /calls/cells/{code}`, never cached) beside the photos, urgency, and ONE
  ready-filled line «shift · phone» that opens. The shift starts as the
  module's `current_shift`, so the form's answer is never kept past a clock mark
  (every 5 min); then the unit's. The phone is the last call's, else the
  Telegram account's; Uzbek only. Send with something missing goes to that
  field. The confirm names what is being sent — the module has no cancel or edit.
- **A draft is kept on the device for 2 hours** (`tech-call.draft.<profile>`):
  a phone may reload the page on its way back from the camera. The shift and
  the photos are not in it.
- **While a call stands on top the form is one button «Yangi chaqiruv»**, and
  after sending the page goes to the new card (its technologist, or — nobody
  yet — how many were told, `offered`; 0 = the head technologist picks), with
  how long the caller has waited. `?open=<id>` (the bot's button, the bell's
  row — subject `tech_call`) opens that call: its card, or its window when past.
  The page always asks the server on opening (`staleTime: 0`).
- **Cell codes**: the module's list drops our leading zero (811 vs 0811).
  `match_code` sends its spelling — exact, else the ONE cell equal without
  leading zeros; none → the cell cannot call (its 404 would only fail later).
- **Sending** (`services/tech_calls.py`): a `tech_calls` row is written
  FIRST; `external_id` = «IMS-<id>» and every retry repeats it, so the module
  never makes two calls. 201/200 → sent; 401/403/404/422 → failed, never resent
  unchanged; a timeout, network error or 5xx → the request that made the
  call tried ONCE (the leader never waits on retries), then the minute job
  `tech-calls` tries again after 10 s, 60 s and every 5 min (nine tries, about
  half an hour), then failed with a DM; «Qayta yuborish» on the card sends
  again with the same id. A row is written with its next try a minute ahead,
  so a call caught mid-send by a deploy swap is still sent. A refused call
  says why (`refused` = no_key · forbidden · not_found · invalid, the field
  named): a wrong field or cell → «Tuzatib yuborish», the form filled again and
  sent as a NEW call (the refused one steps down to the history); a key problem
  → «Qayta yuborish», the same call once an admin fixed the key.
- **Leaders call only through PRODUCTION** (`open_to`): on the owner's test
  server — where no cell has a technologist — only the page's admins call,
  to run the owner's checklist; leaders see «not connected» until the card is
  switched to production.
- **Status**: the module's callback `POST /api/ext/tech-calls/v1/callback`
  (`X-Callback-Secret`, compared in constant time, 403 otherwise; saved, then
  200 at once, the DMs after) — the newest `at` wins, an older or repeated
  event changes nothing. The minute job also polls `GET /calls/api/{id}` for
  open calls: every minute without a callback secret, every 10 minutes beside
  callbacks, for 14 days. Each change after the first answer DMs the leader and
  rings the bell (`tech_call_assigned` / `_reassigned` / `_started` / `_done`
  / `_reopened`, `_failed`; category «other»), with the note written WITH that
  change only; a note alone is `tech_call_reply`. **A change without a note
  never erases the last one** — it stays under its writer's name and time
  (`note_by`), also after the call went to somebody else.
- **Photos**: within an hour of the send, up to the module's `max_photos`,
  through our server to `POST /calls/{token}/photos` (re-encoded to JPEG ≤ 1600
  px by Pillow; an iPhone's HEIC, which Pillow cannot open, goes as it is); shown back through `GET /api/tech-call/{id}/photos/{pid}`.
- **The connection card** «Texnologlar API» `/panel/techcalls` (admin tab
  `techcalls`): the server — test (`dna-api.jtrent77.fyi`) or production
  (`dna.safiacorporate.uz/api/v1/tech`), FIXED addresses — and per server its
  `tk_…` key and callback secret, sealed and shown (the Tasker ruling); the
  callback address and the functions to ask the owner to open (`calls:create ·
  calls:urgent · calls:photos · calls:read · calls:callback`) ready to copy;
  the check reads the public form, sends an EMPTY body with the key (422 =
  the key works, nothing is created), asks which functions the key lacks
  (`_closed`: an urgent call to a cell that does not exist, the status of a call
  never sent — an amber line names them; photos and callbacks cannot be asked) and
  lists our cells the module lacks. An urgent call refused for `calls:urgent` says
  so and goes back into the form as a normal one (25 Dec 2026, the first live try).
  On 22 Dec 2026 the test server knew 352 cells, none with a technologist, and
  lacked 0612, 0820, 1911, 4811, 6611, 6621, 6711, 6831, 8411, 8421 of ours;
  production did not yet answer `POST /calls/api` (405).
- Files: `services/tech_calls.py`, `routers/tech_call.py`, `models.TechCall`,
  `pages/TechCall.jsx` + `techCallText.js`, `pages/admin/TechCallsSettings.jsx`
  + `techCallsText.js`, `tests/test_tech_calls.py`.
