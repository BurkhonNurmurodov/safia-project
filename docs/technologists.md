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
