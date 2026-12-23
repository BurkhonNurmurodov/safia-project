# Laboratory pages

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## «Nomzodlarni baholash» — the supervisor-candidate panel (`/assessment`, Laboratory, 2026-10-31)

The operator's request: a screen Judges use to grade a candidate for the
Supervisor role during a live, verbal assessment. Page key **`assessment`**,
Laboratory nav group (on the launcher a page of the «HR» app from
2026-11-20 — `docs/navigation-and-shell.md` «Ilovalar»), **ADMIN-ONLY until the operator opens it** (to the
judges) on the org chart's «Ilovalar» / «Shaxsiy vakolatlar». `services/assessment.py` is THE rule,
`routers/assessment.py` (`/api/assessment`) the door, `pages/Assessment.jsx`
(the list, tickets and bank tabs — «Materiallar» moved to «Ta'lim» on 2026-12-07) and `pages/AssessmentGrade.jsx` (`/assessment/:id`, the
Judge Grading Dashboard) + `components/assessment/` the page, words in
`pages/assessmentText.js` (four languages).

- **Five department seats**: OKK · HR · Production · TB · Kaizen
  (`DEPARTMENTS`, shown in `SEAT_ORDER` kaizen → production → tb → hr → okk).
  Two question types: theory · practical.
- **The draw is 20 questions** (`BLOCKS`, `draw`): Kaizen + Production 11 —
  4 theory, 7 practical — drawn from the two departments' questions TOGETHER,
  with a per-department MINIMUM (`min_each`, the operator 2026-10-31: «set a
  minimum»): each of the two gets 2 theory and at least 3 practical, the
  seventh practical goes to either at random — so the two judges grade 5 or 6
  each. TB, HR, OKK 3 each, any type. Order: block by block, theory before practical
  inside a block, random within. `random.SystemRandom`. A retake prefers the
  questions this candidate was NOT asked before (`seen`), falling back to them
  only where the bank runs out. A bank that cannot fill every part — a
  department's minimum included — refuses the sitting whole (409 `pool_short`
  naming each part, need vs have, with its `department` where it is one) — never a
  short sitting. The draw COPIES each question's text, department and type onto
  `assessment_items`, so editing or archiving the bank changes no sitting.
- **Every drawn set is a numbered TICKET — «Bilet №N»** (2026-11-20, the
  operator: «that set of random questions should be numbered. Xuddi
  biletday»). `assessments.ticket_no`, taken at EVERY draw from the Postgres
  sequence `assessment_ticket_seq` (`assessment.TICKET_SEQ`) — so a redraw is
  a new ticket with a new number, and no number is ever handed out twice (a
  deleted sitting's, a redrawn set's and a test sitting's are simply retired,
  like a torn-up ticket). One sequence for the whole plant, not per candidate.
  The number is taken only after the draw succeeds, so a `pool_short` refusal
  burns none. `startup.add_assessment_ticket_numbers` (`run`, both
  entrypoints, idempotent, FATAL on failure) adds the column and the sequence,
  keeps the sequence from trailing any number already printed, and numbers
  every sitting without one in the order the sittings were opened — all of
  them at its first boot, later only one an old worker opened mid-deploy.
  Shown as a «Bilet» column first on the list (sortable; the search box finds
  «12», «№12» or «#12»), a chip on the phone card after the date, and a chip
  beside the status on the grading page (`TicketChip` in `assessmentUtil.jsx`,
  the neutral chip — an identity, not a status); the redraw's confirm says the
  number changes and its toast names the new one; the Jurnal's create and
  redraw rows carry it (`ticket`). Pinned by `tests/test_assessment_ticket.py`
  (Postgres).
- **«Biletlar» — the tickets as a table of their own** (2026-11-20, the
  operator: «we need a table to see tickets separately»). A third tab,
  between «Baholashlar» and «Savollar banki», ADMIN-ONLY like the bank (a
  ticket is the bank's questions with their expected answers, which a judge
  never browses; `page_admin(…, "assessment")`, so it is grantable).
  `GET /api/assessment/tickets` — every sitting's set, newest ticket first, a
  sitting not yet numbered last: the number, the candidate (face included),
  the day, the status, and what it holds — questions per department
  («Tarkibi», icon + count) and per type («Turi»); no «20» column, since every
  ticket holds the draw's 20. A row opens the ticket whole (`TicketModal` in
  `components/assessment/TicketList.jsx`, `GET /api/assessment/tickets/{id}`):
  its questions in the sitting's order under their block headings, each with
  its department and type, printed as written. **The expected answers are
  hidden until «Javoblar bilan» is picked** — a ticket may be on a screen the
  candidate can see; the toggle resets to «Faqat savollar» every time a ticket
  opens. «Baholashni ochish» goes to the sitting. **A redrawn set is replaced
  by the new one, never kept** (the redraw deletes its items), so a retired
  number has no row. The search box finds a number or a name.
- **«Qaysi lavozimga» — leader or supervisor** (2026-12-22, the operator:
  «Table should have one more column to clarify whether this candidate is for
  leader position or supervisor position»). `assessments.position` (`leader` ·
  `supervisor`, `rules.POSITIONS`; `startup.add_assessment_position`, `run`,
  both entrypoints, FATAL on failure) belongs to the SITTING, not the person.
  Every sitting from before reads supervisor (the panel was the brigadir's
  alone), and so does one a tab from before the choice opens. A sortable
  column on «Baholashlar», a chip on the phone card and beside the ticket on
  the grading page (`PositionChip`, neutral — a category); picked in «Yangi
  baholash» with nothing preselected. **An admin corrects the position and the
  DAY** on the grading page's ⋮ «Tahrirlash» (`EditAssessmentModal.jsx`, `PUT
  /api/assessment/assessments/{id}` — a key left out is left alone, open or
  closed; the ticket, seats and grades stay). Both positions draw the SAME 20
  questions from the same bank; a separate leaders' draw is NOT built.
- **December's candidates, from the operator's file** (2026-12-22,
  «Лидер_номзод_Декабрь.xlsx»): a one-shot (`startup.import_december_candidates`,
  `services/assessment_candidates_dec22.py`, flag `assessment_candidates_dec22`)
  opens a sitting for each — 32 leaders (34 rows, two people written twice)
  and 3 supervisors — found in the Verifix directory by name, namesakes told
  apart by unit; anybody not found is skipped and named in the Jurnal. The
  file has no dates, so **`held_on` is NULL until an admin sets it** («—»;
  such a sitting has no age on «Ochiq baholashlar»). Pinned by
  `tests/test_assessment_position.py` (Postgres).
- **Four cards above «Baholashlar»** (2026-12-11, the operator: «what kind of
  4 info cards I could put in there» → «yes, build them»;
  `components/assessment/AssessmentCards.jsx`, `KPICard` + `Meter.jsx`). They
  count the WHOLE register, never the Ochiq / Yopilgan toggle — so the list
  now reads `status=all` once (one poll) and the toggle cuts it in the browser.
  **«Ochiq baholashlar»**: the open count (pressed → the toggle on «Ochiq») and
  the three open sittings waiting longest, aged in Tashkent days from
  `held_on`. **«Hay'at varaqlari»**: every seat of the open sittings —
  submitted (green, as the seat squares) · being graded · free — and who owes
  the most (one or two departments by name, three or four as a count, all five
  as «har bo'limdan»). **«O'rtacha natija»**: the mean of the CLOSED sittings'
  `overall.pct` (each the department-WEIGHTED result, below), each candidate
  weighing the same, counted only where the
  reader is shown the result (`results_hidden` rows are skipped and counted
  aside, so a judge with an open scorecard learns nothing); a `Meter` with no
  target and no traffic light — no pass mark exists. **The fourth is per
  role**: an admin's «Savollar banki» — active questions and whether they fill
  a draw, naming what is short or else the thinnest part (pressed → the bank
  tab), from **`GET /api/assessment/pool`** (`{active, pool}`, admins only like
  the bank; `/questions` carries every text in four languages, too much for a
  card); a judge's «Sizni kutmoqda» — their own unsubmitted scorecards in open
  sittings, the three oldest listed, pressed → the oldest. Colour stays a
  verdict's: neutral icon chips, green only for submitted seats and the bank's
  ready / red for short (the bank tab's own `PoolCard` colours). Pinned by
  `test_pool_card_counts_the_active_bank` (Postgres).
- **«Materiallar» — the files a candidate prepares from** (2026-11-21, the
  operator: «we need another table in which I can upload the materials for
  candidates to prepare»). **MOVED to «Ta'lim» on 2026-12-07** — a view of
  `/education`, its door `/api/education/materials` and its guard the
  Education page's managers (`docs/education.md` «Materiallar»). The record
  below is what was built; read its `/api/assessment/materials` as
  `/api/education/materials`, its «assessment — admin» as «education — admin»
  and `components/assessment/MaterialList.jsx` as
  `components/education/MaterialList.jsx`. A fourth tab, after «Savollar banki», ADMIN-ONLY
  like the bank and the tickets (`_require_admin`, so it is grantable through
  «assessment — admin»). `components/assessment/MaterialList.jsx`; table
  `assessment_materials` (`AssessmentMaterial`, made by `create_all`, no
  startup step). **Every file is ONE row**: the department it belongs to — one
  of the five, or none, «Umumiy» (stored NULL, sent `general`,
  `rules.material_department`) — a title, an optional note, the file's own
  name and size, who uploaded it and when. One line per row: the department
  chip, the file's type icon (`FileIcon`) + title with the note after it on
  the same line, size, date, and the ⋮ menu (`ActionMenu`); «Umumiy» is listed
  first, then the panel's order. The search finds a title, a note or a file
  name; the one filter is the department.
  - **Upload** («Material yuklash»): pick the department, drop files
    (`UploadDropzone`), press «Yuklash». One request PER FILE
    (`POST /api/assessment/materials`, multipart read by `leaders.appeal_body`),
    so each has its own progress and a refused one takes nothing else with it;
    a failed file stays listed with its reason and the dialog stays open. The
    department and the note go with every file of the batch; a TITLE only with
    a single file (400 `title_one` otherwise — the bank's `answer_one` rule),
    and a file with none is called by its own name without the extension
    (`rules.material_title`). A file over the cap (300 MB) is marked in the
    dialog before anything is sent.
  - **The file is the ARCHIVE-CHANNEL copy**, like every chat attachment
    (`leaders.relay_uploads` → `leader_appeal_chat.relay_file`): any type, the
    bytes never in this database, `file_id` never sent to the browser. A file
    of up to **20 MB** (`rules.MATERIAL_WHOLE_MB` — the most the bot API hands
    back, `upload_guard.CHAT_FILE_MAX`) is ONE archive document. `relay_uploads`'
    English refusals become codes the page words (`file_too_big` 413,
    `store_failed` 502, `bad_file` 400). **Consequence: no archive channel or
    no Telegram, no upload** (502 `store_failed`) — the cloud stack cannot
    store one.
  - **A file over 20 MB is kept in PIECES, up to 300 MB** (the same day, the
    operator: «I have a file over 20mb, what can I do»; `rules.MAX_MATERIAL_MB`,
    `rules.MATERIAL_PART_BYTES` = 19 MB, a piece the bot API still hands back).
    The BROWSER cuts the file (`File.slice`) and sends the pieces one request
    each — `POST /api/assessment/materials/parts` (`upload` = a 32-hex key the
    browser makes up, `seq` 1 … n, `name`, the bytes; a piece sent again
    replaces itself, so the dialog retries a failed one twice) — then
    `POST …/materials/complete` (`upload`, `name`, `size` + department / title /
    note). **The material's row exists only from the completion**, which is
    refused until the stored pieces are exactly the file — all present, every
    one full, the last the remainder (409 `upload_incomplete` + `missing`,
    `rules.material_parts_missing`) — so nothing is ever listed with a hole in
    it. Table `assessment_material_parts` (`AssessmentMaterialPart`,
    `create_all`; unique (upload, seq); ON DELETE CASCADE from the material);
    such a material's `file_id` is "" and its payload says `sendable: false`.
    Pieces of an upload nobody completed are swept at a later completion, a
    day old. One request per piece on purpose: nginx gives a request 180 s
    after its body, and one 300 MB request relayed to Telegram would not fit.
    `meta.limits`: `material_mb` stays the ONE-document limit (a bundle from
    v4.617.0 reads it and still sends one request), `material_max_mb` is the
    cap, `material_part_bytes` the piece.
  - **Getting the file**: `GET …/materials/{id}/file` streams it, ALWAYS as a
    download behind `nosniff` (`leader_tasks._stream_tg_file`; a file in
    pieces through `_stream_tg_parts` — the pieces in order as ONE download
    with the file's own Content-Length, the first opened before the response
    starts, a later failure cutting the stream short rather than ending it
    clean); `POST …/materials/{id}/send` puts it into the caller's own chat
    with the bot, captioned with the title and the note. Inside Telegram a tap
    on the title sends (a WebView has no downloads folder); in a browser it
    downloads (a big one shows its percent in the icon's place), and the ⋮
    menu offers both. **A file in pieces is download-only**: the bot holds no
    single document of it, so «Telegramga yuborish» is listed disabled with
    the reason, the server refuses it (409 `too_big_to_send`), and inside
    Telegram the tap says to open the platform in a browser. NOT built: a
    second, whole copy for files of 20–50 MB (the most a bot can send), which
    would let the bot deliver those too.
  - **A material may be a LINK instead of a file** (the same day, the
    operator, with a file on Google Drive: «enable me to put the link of the
    material»). The dialog «Material qo'shish» opens on a «Fayl | Havola»
    switch; a link takes its address, a title — REQUIRED, a link has no name
    of its own to fall back on (400 `title_required`) — and the department and
    note a file takes. `POST /api/assessment/materials/link`; nothing is
    fetched or stored but the address: `assessment_materials.url`
    (`startup.add_assessment_material_links`, `run`, both entrypoints,
    `_ensure_columns`, FATAL on failure), `name` = the link's host, `file_id`
    "", `size` NULL. **A web address only** (`rules.material_url`): http /
    https with a real dotted host, no user:password, no whitespace, ≤ 2000
    characters; one pasted without its scheme gets `https://`; anything else
    is 400 `bad_url` — so nothing that runs (`javascript:`, `data:`) is ever
    stored or opened. On the list a link wears its own chip (`FileIcon link` —
    cyan, «URL»), «—» for a size (its host on the phone card); **its title
    OPENS the address** (a new tab; inside Telegram through
    `WebApp.openLink`), and the ⋮ menu offers «Havolani ochish», «Havolani
    nusxalash», «Telegramga yuborish», «Tahrirlash», «O'chirish». The bot
    sends a link as a MESSAGE — title, note, the address last
    (`sendable: true`). Its address is editable (`PUT …/materials/{id}` takes
    `url` for a link and refuses it for a file, 400 `not_a_link`); asking for
    its file is 409 `is_link`. **The platform cannot see whether the link is
    open to the candidate** — the form's hint says to share it «to anyone
    with the link». A v4.618 / v4.619 tab still open draws a link row as an
    unknown file and cannot open it until it reloads.
  - **No candidate-facing view exists** (candidates are workers picked from
    the Verifix directory, most with no account), so a material reaches a
    candidate through the admin: «Telegramga yuborish» → forward from the bot
    chat, or the downloaded file. The table's footer says so. Opening the
    list to candidates or judges is NOT built — it needs the operator's ruling
    on who counts as a candidate and where they would read it.
  - **Edit** (`PUT …/materials/{id}`: title, department, note — a key left out
    is left alone) never replaces the file: a new version is a new upload.
    **Delete** (`DELETE`, danger confirm) removes the row; the archive
    channel's copy stays where every archived file stays.
  - The Jurnal files all four under «training»: `assessment.material_added` /
    `_edited` / `_deleted` / `_sent`; a completed upload in pieces and an
    added link are a `material_added` too, and the pieces themselves are in
    `_SKIP` (the completion is the act). Pinned by `tests/test_assessment_materials.py`
    (the rules and the stitched download without a database, the endpoints on
    Postgres with the relay stubbed).
- **The candidate's face on the lists** (2026-11-20, the operator: «this table
  also should show the image of the candidate»): «Baholashlar» and «Biletlar»
  draw each candidate's Verifix photo — the one «Xodim kartasi» shows — beside
  the name (28px in a table row, 40px on a phone card), initials where there is
  none (`CandidateAvatar` in `assessmentUtil.jsx`). The server says per
  candidate whether Verifix holds a photo (`candidate.photo`, from the stored
  org read — `_photo_emps`), so no row asks for one that is not there; the
  grading page's avatar follows the same flag. **The face is the PAGE's own since 2026-11-23**
  (the operator, viewing as a shift manager on the panel: «why candidates
  images are not visible when I go into program as shift manager» — then
  «second one», of: grant «Xodim kartasi», or show this page's candidates'
  photos to whoever opens this page). Until then it was asked from
  `/api/people/{eid}/photo` and kept that page's guard, so a viewer without
  `people` (every judge) saw initials. Now `GET
  /api/assessment/candidates/{cid}/photo?size=` (`candidate_photo`, guarded
  by the `assessment` page alone) serves it — **keyed by the CANDIDATE, never
  by an employee id**, so it answers for the people of this page's sittings
  and nobody else, and opens nothing else of the card (the name stays a
  `PersonLink`, inert without `people`). The bytes are the card's own
  (`routers/people.photo_response`, the serving half both doors share); a
  candidate typed before the picker, one Verifix holds no photo of and an
  unknown id are 404 `no_photo`. `candidatePhotoUrl` in `assessmentUtil.jsx`
  is the ONE place the address is built (the lists, «Biletlar», the grading
  page). Pinned by `tests/test_assessment_photo.py` (Postgres). In dev only
  (`StrictMode`), a photo already cached when a tab switch mounts its avatar
  shows broken — `ProfileAvatar` revokes its object URL in the double-mounted
  effect; a production build mounts once and is unaffected.
- **Six tables** (created by `create_all`; later columns through startup steps — the expected answer, the candidate's Verifix id, the ticket number; a seventh, `assessment_materials`, holds the preparation files — «Materiallar» above):
  `assessment_candidates` (a worker of the plant + an optional note — see the
  next bullet), `assessment_questions` (the bank; never
  deleted, `archived_at` takes one out of the draw), `assessments` (one sitting:
  open → closed), `assessment_items` (its 20), `assessment_evaluations` (=
  JudgeEvaluation: one per seat, unique per (sitting, department) AND per
  (sitting, judge_key)), `assessment_grades` (pass · fail · NULL + an optional
  note, per scorecard × item).
- **A candidate is one of the plant's CURRENT WORKERS, picked — never typed**
  (the operator, 2026-10-31: «we should not be creating anyone, we should
  select from the database of our current workers»). The «Yangi baholash»
  form searches the Verifix directory the turnover KPI keeps
  (`turnover_people`, status W, the 23:40 read): `GET /api/assessment/workers
  ?q=` (admin-only, ≥ 2 letters, Latin and Cyrillic folded alike through
  `transliterate` — «карим» finds «Karimov», «qochqorov» finds «Qo'chqorov» —
  matches starting with the first word first, 30 rows + `more`, the directory
  kept 300 s in memory, `directory` = its count and read time, printed under
  the field). `POST /api/assessment/assessments` takes `employee_id` (or an
  existing `candidate_id`); a typed name is refused 400 `pick_worker`, a
  person not working now 404 `worker_not_found`. One candidate row per
  `employee_id`, reused on a retake; its job, unit and cell code
  (`assessment_candidates.employee_id` / `job` / `unit_name` / `cell_code`,
  `startup.add_assessment_answer_columns`) are re-copied from the directory at
  every new sitting, and shown on the list, the phone card and the scorecard
  header («Кондитер · 8920»). A worker assessed before says so in the picker
  card («N marta baholangan» — and its earlier questions are avoided). Rows from before keep their
  typed name and carry no `employee_id`.
- **A judge grades ONLY their own department's questions** (the operator,
  2026-10-31, asked; `rules.own_items`). The Kaizen + Production block is split
  between those two judges by each question's own department; TB, HR and OKK
  each grade their 3. Every question therefore has ONE verdict, its
  department's judge's. The server refuses a grade on another department's
  question (409 `not_your_question`), the scorecard lists only the judge's own
  questions (keeping the sitting's numbers, so the panel can still say «the
  7th»), and each seat's progress is out of its own count (`seats[].total`).
  The block's split is held near even by `min_each` (5 / 6); the bank must hold
  at least 2 theory and 3 practical of EACH of Kaizen and Production. A seat
  whose department drew nothing (impossible for the five departments today)
  would see a note and submit the overall feedback alone.
- **A seat belongs to the PROFILE** (`identity.viewer_profile_key`, else
  `tg:<account>`). Anybody who may open the page claims a free seat; the
  seat's judge or an admin may free an unsubmitted seat (its grades go).
- **One person may hold SEVERAL seats of a sitting — up to all five**
  (2026-11-23, the operator, who had submitted Kaizen for a candidate and
  found Production closed to him: «one person should be able to grade in terms
  of all departments not just one»). Until that day one person held ONE seat
  on a real sitting, and several were test mode's alone (an admin's). Now
  `claim_seat` gives anybody who may open the page every free seat they ask
  for, as ONE MORE scorecard: the first under their own key, each further one
  under «<key>#<department>» (so `uq_assessment_eval_judge` still holds;
  `_is_mine` knows both). A seat still grades only its own department's
  questions, is graded, given its own overall feedback and submitted BY
  ITSELF, and taking one touches none already held — a submitted scorecard
  stays final. The seat on screen is the `seat` query parameter on the
  detail, the grade and feedback autosaves and the submit (`_pick_mine`: that
  seat, else the first open one). On the panel a free seat always says «Shu
  o'rinni olish», the viewer's other seats «Shu o'rinda baholash» (open) /
  «Varaqni ko'rish» (submitted — it opens on the scorecard, read-only), and
  the pick-a-seat line says a person may take several. **The MOVE is gone
  with it** (a judge used to move an unsubmitted scorecard to another free
  seat, losing the old department's grades — `from`, `dropped`, the «Bo'limni
  almashtirasizmi?» confirm): a wrong seat is left («Chiqish») and the right
  one taken. `rights.multi_seat` is always true and stays in the payload only
  for a tab opened before v4.642.0, which would otherwise offer the move; a
  `from` such a tab sends is ignored. One person submitting all five closes
  the sitting like any fifth submission. Pinned by
  `tests/test_assessment_seats.py` (Postgres; a non-admin on a real sitting).
- **The free seats stand OPEN whenever the reader has nothing in progress**
  (2026-11-23, the same day: the operator, Kaizen submitted, asked «why I
  still cant open another departments' questions» — «Shu o'rinni olish» was
  there, folded behind «Boshqarish»). `nextSeat` in `AssessmentGrade.jsx`: a
  seat can be taken (`rights.claim`) and no seat of the reader's is
  unsubmitted → the panel is unfolded by itself, so the next department is
  one press away — right after a submit too. With a scorecard in progress it
  stays folded to the row of rings, as before. The fold is the page's choice
  until the reader presses the toggle (`panelOpen` null → true / false), and
  a seat taken, switched or submitted hands the choice back to the page.
- **Grading is saved per tap**: `PUT /api/assessment/draft/{id}/grades/{item}`
  (`verdict` and/or `note`, a key left out is left alone) and
  `PUT …/draft/{id}/feedback` (debounced, flushed on blur). `/api/assessment/draft/`
  is in the action register's `_SKIP` — the submit is the recorded act.
- **Submit is FINAL** and refused until every one of the judge's OWN questions
  is graded (400 `ungraded` + `positions`) and the overall feedback is non-blank
  (400 `feedback_required`). The client greys the button and lists the
  ungraded numbers (each scrolls to its question). The fifth submission closes
  the sitting by itself (`closed_by: auto`).
- **The panel stays independent**: a viewer holding an UNSUBMITTED seat gets
  no results (`results_hidden: "own_pending"`) — on the page and in the list —
  only every seat's progress (x/own count, submitted). Somebody holding
  several seats reads none until EVERY scorecard of theirs is in, whichever
  seat is on screen (`_hidden` without `current`); a test sitting alone keeps
  the seat-on-screen rule below. Results fold SUBMITTED
  scorecards only, each grade on its own department's questions alone: pass ÷
  graded per judge, per type; **the OVERALL result is WEIGHTED by department
  (2026-12-11, the operator): Kaizen 27.5 %, Production 27.5 %, TB 15 %, HR
  15 %, OKK 15 %** — Σ weight × that department's pass ÷ graded, over the
  departments whose judge has submitted, their weights scaled back up to 100
  while the panel is partial. **Those are the DEFAULT: the page's admins
  (`page.admin.assessment`) set their own on «Bo'lim vaznlari»** (the
  operator, the same day: «I need to be able to adjust the weights») — ONE
  `app_settings` row `assessment_weights` (JSON), `GET/PUT
  /api/assessment/weights`, `rules.clean_weights` the rule (0…100 each, kept
  to two decimals, a «27,5» comma read as a point, the five adding up to 100
  — 400 `bad_weights` / `weights_sum`); absent or unreadable → the default.
  Read live on every request, so a change re-scores EVERY sitting, closed ones
  too, and nothing else is rewritten; the Jurnal records old → new per
  department. The dialog (`WeightsEditor.jsx`) opens from the card under the
  bank's «enough questions?» card and from «Vaznlar» on a sitting's
  department row (admins only), shows a live total, refuses anything but 100
  and has «Standart qiymatlar». (`rules.WEIGHTS` is the default table,
  `weighted_pct`
  the one sum — the sitting's results and the list's «Natija» both call it;
  `results.weights` carries the table to the page, which prints each
  department's weight under its percentage, opposite the judge (beside the
  name it cut «Ishlab chiqarish» to «Ishla…»), and «bo'limlar vazni bilan»
  beside the ring's count). The ring's «p / j» and the list's count stay the PLAIN pass
  count, so 14 / 20 may sit under 71 %; every question with its one verdict and
  note («Topshirmagan» while its judge has not submitted); every judge's
  overall feedback. **No pass mark exists**, so percentages wear no traffic light — colour
  on this page means a verdict (green Pass / red No pass) and nothing else;
  departments and types are icon + word chips.
- **«Savollar bo'yicha» — the sitting's every question — is searched,
  filtered and sorted** (2026-12-11, the operator: «this table also should
  have sorting, filtering and searching»), all in the browser over the
  sitting's 20 rows (`QuestionTable` in `ResultsView.jsx`): the search reads
  the question in the reader's language and as written, the note and the
  judge, and a bare number («15», «№15») is also a position; a `FilterPanel`
  of «Bo'lim» · «Turi» · «Baho» (O'tdi · O'tmadi · Topshirmagan — the last
  only while some judge has not submitted) · «Izoh» (bor / yo'q); every
  column sorts, «Baho» putting the misses first, ties always in the ticket's
  order. The head's count reads «n / 20 ta» while anything narrows it; a
  search or filter that leaves nothing says so with ONE button clearing them
  all. Nothing is kept — the table opens whole and in ticket order.
- **Admins only**: the bank (read and write — a judge never browses it; lines
  of the add form become one question each, an identical active question of
  the same department is skipped), opening a sitting, closing / reopening it,
  redrawing its questions (only while nobody has entered anything — 409
  `has_grades`) and deleting it. **An admin deletes ANY sitting — open or
  closed, test or real, graded or not** (2026-12-21, the operator: «I should
  be able to delete»; until then a real sitting a judge had entered anything
  on could not be deleted and «O'chirish» vanished from «Boshqarish»):
  `rights.delete` is `admin`. A REAL sitting with work on it (`_has_work`:
  a verdict, a note, overall feedback or a submission) is the one delete no
  undo reaches, so it asks for its TICKET NUMBER first — `rights.
  delete_needs_ticket`, a danger `ConfirmDialog` naming how many scorecards
  and grades go (`deleteMsgGraded`) with `challenge` = the ticket number —
  and the server checks the same number: `DELETE /assessments/{id}?confirm=<ticket_no>`,
  a missing or wrong one answers 409 `ticket_confirm`. An ungraded or test
  sitting deletes as before, with no confirm (an open tab's call still
  works). A delete takes the sitting's scorecards, grades and drawn questions
  with it, and the candidate too when they are left with no other sitting
  (`candidate_removed`); the Jurnal records test / graded / how many
  scorecards and grades went. There is no candidate-level delete: a candidate
  goes with their last sitting.
- **The scorecard on a phone** (2026-10-31, the operator's screenshot): a
  question card is number + type on one line and the text full width under it
  (a number column of its own took a fifth of the width), the verdicts read
  green / red before a tap (`idleFg`), and «Kutilgan javob» / «Izoh» share one
  quiet row. A bar docked to the bottom edge carries the progress and the ONE
  next step — the next ungraded question, then the overall feedback, then
  submit — so the card's own submit row and the top progress show on sm+ only.
  Once the judge sits on a seat, the panel folds to one line of seat badges
  (it folds again after a seat is taken or switched).
- The page polls the sitting every 5 s while it is open; a scorecard's local
  copy is seeded ONCE per scorecard, so a poll never rewrites text under a
  judge's fingers. Instants are sent on the plant's clock (Tashkent) and
  printed as sent.
- The Jurnal files every act under «training» (`assessment.*`), so the
  assistant classes them as the exam's and never runs one.
- **A question may carry its EXPECTED ANSWER** (`answer`, both tables,
  `startup.add_assessment_answer_columns`, run phase, both entrypoints): set in
  the bank's question form (only when ONE question is added — a multi-line add
  refuses one, 400 `answer_one`), copied onto the sitting at the draw like the
  text, and opened by a judge under the question («Kutilgan javob»). In the
  bank a row (or its «Javob» button; on a phone «Javobni ko'rish») opens the
  question read whole with its answer and an Edit button (`QuestionView`) —
  the table cuts a question to one line and has no room for the answer. Never
  shown to a candidate (no candidate view exists).
- **Questions, answers, notes and feedback are printed AS WRITTEN** — never
  through `tx`: they are authored prose, often Russian, and `tx` turns Cyrillic
  into Latin letters for an Uzbek reader («S priznakami kakix…»). Names still
  go through `tl`. (A question's own TRANSLATION, below, is not `tx` — it is
  a text somebody wrote for that language.)
- **A question and its expected answer may carry TRANSLATIONS** (2026-12-08,
  the operator: «Kaizen and Production questions are only in uzbek language,
  translate them into other 3 languages»): `text_tr` / `answer_tr` (JSONB,
  {uz | uz_cyrl | ru | en: text}, on `assessment_questions` AND
  `assessment_items` — `startup.add_assessment_translation_columns`, run
  phase, both entrypoints). **`text` / `answer` stay the ORIGINAL as written**,
  in whatever language it was written (the bank holds Latin Uzbek, Cyrillic
  Uzbek and Russian side by side), and the original's own language is simply
  not in the map; **a reader reads `tr[their language]`, else the original**
  (`useQTr` in `assessmentUtil.jsx` — the bank's table, phone card and
  «Savol» view, the grading page, «Biletlar», the results). The draw COPIES
  the translations onto the sitting with the text. The bank's form edits them
  under the question and under the answer — one `LangTextInput` each, `rows`
  (multi-line), an empty tab previewing the original, which is what its reader
  gets; a multi-line add takes none (400 `tr_one`, like `answer_one`). An edit
  WITHOUT `text_tr` / `answer_tr` leaves them alone (a tab from before sends
  neither); with them they are replaced whole, each language a Jurnal change
  of its own (`text_tr.ru`…). Search finds a question by its original and by
  every translation. Editing the original does NOT clear its translations —
  the form's hint asks the editor to check them.
- **The Kaizen and Production questions were translated once** (2026-12-08):
  the 64 ACTIVE ones, read from production that day through the report door
  (Burkhon allowed it) — Kaizen 16 theory + 10 cases, Production 8 theory + 30
  practical; most are Latin Uzbek, the SAP ones Cyrillic Uzbek, so each got
  the other three of uz · uz_cyrl · ru · en, its answer too where it has one.
  The 19 ARCHIVED ones (fragments of a multi-line add) were left. Written by
  the assistant against one glossary (yacheyka → ячейка / cell, brigadir →
  бригадир / supervisor, xavotir → обеспокоенность / concern, trudoyomkost →
  трудоёмкость / trudoyomkost, perenaladka → переналадка / changeover …).
  TEMPORARY `startup.seed_assessment_translations` (`later`, both entrypoints,
  after the seeds above; flag `assessment_tr_kaizen_production_2026_12_08_v1`
  in the same transaction) over
  `services/assessment_tr_kaizen_production_dec08.py`, keyed by question id
  AND a fingerprint of the text the translation was made from: a question
  edited since is LEFT untranslated (the translation would describe another
  text), never overwritten where it already has translations; a sitting's
  copy gets them only where it IS that text. Jurnal
  `assessment.questions_translated`. Delete the module, the function and both
  calls once the flag reads «done».
- **The Kaizen cases were RE-translated on 2026-12-11** (the operator: «Kaizen
  Amaliy savollari uzbekcha-lotinchada o'zgartirish kiritildi, qolgan
  tillarda ham ushanga asosan to'g'irlab yuborgin»). Abbos edited eight of the
  ten Latin originals on 2026-12-08, 11:26–11:42 UTC — AFTER that morning's
  translations were written, so those described the old text (editing an
  original never clears its translations). Read again through the report door
  (Abbos allowed it) and diffed line by line against the old Cyrillic: 96, 97,
  98, 100, 103, 104 got a new title, 102 two words of its situation («yangi
  maxoratga», «rejasidan»), 103's answer dropped «va KPI»; 105's one word was
  already in its Cyrillic by hand and its ru / en needed nothing, so it is
  left out. Only the changed lines were rewritten, the rest keeps the
  2026-12-08 wording; the original's typos are translated as meant («tuti»,
  «zonasiada», «muddatI») and the original is left as written. TEMPORARY
  `startup.retranslate_kaizen_cases` (`later`, both entrypoints, after
  `seed_assessment_translations`; flag `assessment_tr_kaizen_cases_2026_12_11_v1`
  in the same transaction) over `services/assessment_tr_kaizen_cases_dec11.py`.
  **It REPLACES a translation, so it is keyed three ways**: the question's id,
  the fingerprint of the edited text, and the fingerprint of the STALE
  translation (its JSON, keys sorted) — a text edited again or a translation
  corrected by hand since is left as it is; a sitting's copy is rewritten
  where its text IS the edited text, a copy of the old text keeps the old
  translation. Dry-run on production's own rows before shipping: 7 texts, 1
  answer, 99 / 101 / 105 untouched. Jurnal `assessment.questions_translated`.
  Delete the module, the function and both calls once the flag reads «done».
- **…and their Latin spelling corrected the same day** (the operator: «imlo
  xatolarini ham lotinchada tuzatib yubor»): 97 «zonasiada / xarakat /
  tashishni» → zonasida / harakat / tashishning, 98 «tuti» → turi, 102
  «maxoratga» → mahoratga, 103 the title's double and trailing space and the
  answer's «muddatI» → muddatni; the straight apostrophes the 2026-12-08 titles
  were typed with (97, 98, 104) became the ‘ / ’ the rest of the text uses.
  Russian terms used on purpose («переналадка», «List razbivki rabot»,
  «granitsa liniyasi», «podacha») stay. TEMPORARY
  `startup.fix_kaizen_case_spelling` (`later`, both entrypoints, AFTER
  `retranslate_kaizen_cases`, which is keyed by the uncorrected text; flag
  `assessment_kaizen_cases_spelling_2026_12_11_v1` in the same transaction)
  over `services/assessment_spelling_kaizen_dec11.py`, keyed by id and the
  fingerprint of the text / answer as read that morning; `updated_by` «Imlo
  tuzatish (tizim, 2026-12-11)». Drawn sittings keep their copies (every bank
  edit does); the translations are untouched — they already read the meant
  words. Jurnal `assessment.question_edited`. Delete the module, the function
  and both calls once the flag reads «done».
- **The TB bank was seeded once** from the operator's document «Вопросы по
  пищевой безопасности для аттестации производственного персонала» — 20
  theory questions with their model answers, verbatim — by TEMPORARY
  `startup.seed_tb_food_safety_questions` (`later`, both entrypoints, flag
  `assessment_tb_food_safety_seed_2026_10_31_v1` written with the rows, Jurnal
  `assessment.questions_imported`) over `services/assessment_seed_tb_oct31.py`.
  A question already in the TB bank is skipped (its missing answer filled in).
  (Module and function since deleted.)
- **On 2026-11-09 those 20 questions became OKK's, and HR and Kaizen got real
  questions** (the operator: «make the current questions of TB the questions
  of OKK»). TEMPORARY `startup.seed_hr_kaizen_questions` (`later`, both
  entrypoints, flag `assessment_hr_kaizen_seed_tb_to_okk_2026_11_09_v1` in the
  same transaction as the rows) over `services/assessment_seed_hr_kaizen_nov09.py`:
  every `tb` question → `okk` (`updated_by` names the move; sittings keep their
  copies), then «HR- тест саволлари» — 14 multiple-choice THEORY questions —
  and «Brigadirlar uchun Kaizen keyslar va test» — 20 multiple-choice THEORY
  questions + 10 production cases as PRACTICAL (situation + task; the grading
  guide is the expected answer). A multiple-choice question carries its A–D
  options in the text; its expected answer is «To'g'ri javob: X) …». Extracted
  by script from the documents, checked against both Kaizen answer keys.
  Jurnal `assessment.questions_moved` + `assessment.questions_imported`.
  **Consequence: TB holds no question until somebody adds some, so no sitting
  can be opened (`pool_short`) until TB has 3.** The same day (asked) the SAMPLE
  questions of HR, Kaizen and OKK were ARCHIVED — `startup.archive_sample_questions`,
  same module, flag `assessment_samples_archived_hr_kaizen_okk_2026_11_09_v1`,
  Jurnal `assessment.samples_archived`; Production keeps its samples (it has no
  real questions). «Namunalarni o'chirish» still removes archived samples and
  the sittings that drew them. Delete the module, both functions and their
  calls once both flags read «done».
- **On 2026-11-17 TB got real questions** (the operator: «Put these questions
  for the bank of TB», the document «ТБ бўйича саволлар»): 20 open questions —
  technical safety, hygiene, first aid, fire, the labour code — all THEORY,
  with NO expected answer (the document gives none; one can be added per
  question from the bank). Text word for word (extracted by script; numbering
  dropped, double spaces folded, the document's capitals and spelling kept).
  TEMPORARY `startup.seed_tb_safety_questions` (`later`, both entrypoints, run
  AFTER `seed_hr_kaizen_questions` so its TB → OKK move cannot take them on a
  database that has not run it yet; flag `assessment_tb_safety_seed_2026_11_17_v1`
  in the same transaction as the rows; a question TB already holds is skipped)
  over `services/assessment_seed_tb_nov17.py`, `created_by` «Import: ТБ бўйича
  саволлар (docx)», Jurnal `assessment.questions_imported`. With these TB has
  its 3, so a sitting can be opened again. Delete the module, the function and
  both calls once the flag reads «done».
- **On 2026-12-09 the TB bank was REPLACED** (the operator: «Shu man tashlagan
  docxdagi TB savollarini qo'yib ber, hozirgilarini olib tashla», the document
  «Меҳнат мухофазаси, техник хавфсизлик, ёнғин хавфсизлик ва СанПиН бўйича
  тест саволлари», Шамсиев Э.Д.). «Olib tashla» is read as ARCHIVE — the bank
  has no delete: every TB question in the draw (the 20 of 2026-11-17 and any
  added by hand since) is archived, kept and restorable one by one, and
  sittings keep their copies. Then the document's 30 multiple-choice questions
  join TB, all THEORY, in the HR / Kaizen form: the а) б) с) options are part
  of the question, the expected answer is «Тўғри жавоб: X) …» — the keyed
  option as the question prints it (all 30 keys checked against their options
  by script). Text word for word, the document's spelling kept («Нача хил»,
  «6 боқич», «20 дақиқа»). TEMPORARY `startup.replace_tb_questions` (`later`,
  both entrypoints, after `seed_assessment_translations`, so after the
  2026-11-17 seed on a fresh database; flag `assessment_tb_replaced_2026_12_09_v1`
  in the same transaction as the archive and the rows) over
  `services/assessment_seed_tb_dec09.py`, `created_by` «Import: ММ, ТХ, ЁХ ва
  СанПиН тест саволлари (docx)», Jurnal `assessment.questions_archived` +
  `assessment.questions_imported`. No translations (asked for none). Delete
  the module, the function and both calls once the flag reads «done».
- **The same day Production got its first real questions** (the operator sent
  an SAP file, sheet «Саволлар ва жавоблар»): 10 questions WITH expected
  answers — the transactions C203 (five questions: what it is for, how to open
  it, Lead Time, operation phases, raw materials), COGI, clearing a cell's
  leftover stock, MIGO, CORS — all THEORY (knowledge questions; the file marks
  no type). Text word for word, extracted by script. **Three rulings, asked
  that day:** (1) the bank is **Production**; (2) question 8's answer
  («Ячейкадаги қолдиқ нима мақсадда ўчирилади?») lost its closing bracketed
  note «(Компаниянгиз жараёнига қараб текшириб олинг.)», the rest as written,
  and the file's footnote («Эслатма: жавоблар умумий SAP билимлари асосида
  ёзилган …») is not a question and was not imported; (3) **all 12 Production
  SAMPLE questions were archived** (the operator chose that over keeping the
  practical ones — «Archive all 12»). TEMPORARY
  `startup.seed_production_sap_questions` (`later`, both entrypoints, after the
  TB step; flag `assessment_production_sap_seed_2026_11_17_v1`; the rows and
  the archiving ride ONE transaction; a question Production already holds is
  skipped, its missing answer filled in) over
  `services/assessment_seed_production_nov17.py`, `created_by` «Import: SAP
  саволлар ва жавоблар (xlsx)», Jurnal `assessment.questions_imported` +
  `assessment.samples_archived`. **Consequence: Production holds no PRACTICAL
  question, and the Kaizen + Production block needs at least 3 of them from
  EACH department (`min_each`), so no sitting can be opened (`pool_short`)
  until somebody adds 3 Production practical questions** — the page's red
  «Bankda savol yetmaydi» card says so (Production · amaliy). Delete the
  module, the function and both calls once the flag reads «done».
- **On 2026-12-17 HR got six more** (the operator, sending «HR бўйича
  аттестация» — «Кондитер лидерлари ва бригадирлар учун корпоратив маданият
  бўйича аттестация»: «HR Savollariga manashu 6ta savolni ham qo'sh»): six
  multiple-choice THEORY questions ADDED beside HR's 14 (nothing archived) —
  Safia Coins, an employee's criticism, inclusion employees, a struggling
  employee nobody helps, «Устоз-шогирд», the pay-rise attestation through
  Safia Learn. In the HR form: the А) Б) В) options are part of the question,
  the expected answer is «Тўғри жавоб: А) …» — the document marks its key
  with ✅ (dropped from the text), and every key is А. Text word for word,
  checked against the document by script. **With translations** — uz · ru ·
  en in `text_tr` / `answer_tr` (the original is uz_cyrl), the options A/B/C
  in Latin, А/Б/В in Cyrillic. TEMPORARY `startup.seed_hr_attestation_questions`
  (`later`, both entrypoints, after `replace_tb_questions`; flag
  `assessment_hr_attestation_2026_12_17_v1` in the same transaction as the
  rows; a question HR already holds — compared with spaces folded and case
  ignored — is skipped, an empty answer or translation filled in) over
  `services/assessment_seed_hr_dec17.py`, `created_by` «Import: HR бўйича
  аттестация (docx)», Jurnal `assessment.questions_imported`; its test
  `tests/test_assessment_seed_hr_dec17.py`. The same six are the HR guide's
  self-check «O'zingizni tekshiring» (`docs/education.md`). Delete the module,
  its test, the function and both calls once the flag reads «done».
- **…and HR's 14 of 2026-11-09 were translated the same day** (asked whether
  they should be, like the six: «Translate the 14»): uz (Latin) · ru · en in
  `text_tr` / `answer_tr` for every question and its answer (the original,
  Cyrillic Uzbek, is untouched; the letters stay its Latin A–D). Written by
  the assistant in the HR guide's own wording, so the bank and the guide name
  things alike («Guest» / «Гость», «Growth» / «Развитие», «Shared result» /
  «Общий результат», the mission sentence); Latin Uzbek with ʻ / ʼ and «x»
  (checked word for word against the platform's transliterator, which writes
  «kh» for х — its display convention, not written Uzbek). **Production's ids
  were not read**, so each translation is keyed by the FINGERPRINT of the text
  — and of the answer — it was made from (sha256 of the seed's text, whitespace
  folded, case ignored — `fingerprint`) and found among the HR questions by
  it: a question edited since is LEFT untranslated (the startup line and the
  Jurnal name its number under «not_found»), an existing translation is never
  overwritten, a sitting's copy gets them only where it IS that text.
  TEMPORARY `startup.translate_hr_questions` (`later`, both entrypoints, after
  `seed_hr_attestation_questions`; flag `assessment_tr_hr_2026_12_17_v1` in the
  same transaction) over `services/assessment_tr_hr_dec17.py`, Jurnal
  `assessment.questions_translated`; its test
  `tests/test_assessment_tr_hr_dec17.py` (the data's shape, and on Postgres
  the step's rules). Delete the module, its test, the function and both calls
  once the flag reads «done».
- **SAMPLE questions for trying the page out** (the operator, 2026-10-31: «for
  now, later we delete and put actual questions»): 40 written by the
  assistant, in Russian, with expected answers — Kaizen 5 theory + 7
  practical, Production 5 + 7, HR 4 + 4, OKK 4 + 4 — seeded once by TEMPORARY
  `startup.seed_sample_questions` (`later`, both entrypoints, flag
  `assessment_sample_questions_2026_10_31_v1`) over
  `services/assessment_seed_samples_oct31.py`. Every sample row is stamped
  `created_by = assessment.SAMPLE_SOURCE` («Namuna (sinov uchun)»), wears a
  «Namuna» chip, and the bank's bar «Namunalarni o'chirish» (admin, danger
  confirm naming the sittings, retype «NAMUNA») removes them all —
  `DELETE /api/assessment/samples`: every sample question, every sitting that
  drew one (with its scorecards and grades) and a candidate left with no
  sitting; real questions stay. `GET /api/assessment/samples` says what goes
  first. The flag outlives the removal, so a later boot never brings them
  back. The endpoints and `SAMPLE_SOURCE` stay; delete the seed module, its
  function and both calls once the flag reads «done».
- **TEST MODE** (the operator, 2026-10-31: «add test mode»): a sitting drawn
  from at least one sample question (`_is_test`). It was built so an ADMIN
  could hold every seat and grade them in turn; **holding several seats is
  everybody's on every sitting since 2026-11-23** (above), so what the mode
  still means is: the page's banner (one text for everybody now), the results
  rule being the seat on screen's (`_hidden(current=…)` — what that seat's
  judge would see; the list's is «any of my seats open»), and the delete
  below. The mode ends with the samples: removing them deletes every test
  sitting. **A test
  sitting may be deleted ONE at a time, graded or not** (the operator,
  2026-10-31, asked: «Test ones only»): its grades are test grades, so
  `rights.delete` was `admin and (test or not work)` and the confirm says the
  scorecards and grades go with it (`deleteMsgTest`). A real graded sitting
  stayed undeletable until 2026-12-21 — since then an admin deletes it too,
  after retyping its ticket number (above, «I should be able to delete»); a
  test sitting still needs no number.
- Not built: notifications to judges (the candidates' are «The exam warnings»), an export, a candidate-facing view (by
  the request — so the preparation materials reach a candidate through an
  admin, see «Materiallar»), a pass mark.

## «Savollar banki» · «Tarix» — the bank's own history (2026-12-23)

The operator, on a screenshot of the bank: «Savollar bankasi uchun actions
history kerak». The bank is edited by several admins and nothing on the page
said who added, reworded, archived or returned a question, or when — only the
whole-platform «Jurnal» did, among every other action. So the bank has a second
view, like «Uskunalar» · «Tarix» (`docs/equipment.md`): **nothing new is
stored — it reads the action register's own rows** (`action_logs`).

- **Where.** On the «Savollar banki» tab a second `SegmentedToggle` «Ro'yxat ·
  Tarix» sits at the right end of the tabs' row (only on that tab, so the row's
  height never changes). The view is in the URL — `/assessment?v=history`, and
  `&q=<question id>` narrows it to one question — so the app bar's back and a
  shared link both work; a link with `v=history` opens the bank tab whatever tab
  the reader last had. Picking another tab drops both params. Every bank row has
  a third button «Tarix» (after edit and archive, so those two stay where they
  were) that opens the history narrowed to that question.
- **What a row is.** Vaqt · Kim · Amal · Savol · Nima o'zgardi, newest first,
  50 a page (`Pagination`), searched on the server (who, the question's text
  today and its translations, the line the register kept, the old and new
  wording), a period (`DateRangePicker`, «Barcha vaqt» by default) and a kind
  filter. Kinds (`assessment_history.KINDS`): `added` · `edited` · `translated`
  · `moved` · `archived` · `restored` · `deleted`. Archive and restore are ONE
  register action (`assessment.question_archived`) told apart by its detail
  `archived` true / false. A row opens a dialog: who, the question as it reads
  today (a deleted one keeps the line the register kept, marked «o'chirilgan»),
  every changed field old → new (a long text as «Oldin / Keyin» blocks), and
  for a bulk add the questions it added, each a button narrowing to it.
- **The narrowed view** ends with one footer line — «Savol bankka {sana} kuni
  qo'shilgan · {kim}» — read from the QUESTION's own `created_at` /
  `created_by`, so a question added before the register kept its id still says
  when and by whom it came. It is in the `TableCard` `footer`, never above the
  rows.
- **What the register records from 23 Dec 2026** (`routers/assessment.py`):
  an add writes the new ids as the detail `ids` (a tuple — `action_log._plain`
  keeps a tuple as a JSON list) and, for a single question, `target_id`; add,
  edit and archive all write `target_name` = the question's first 200
  characters on one line (`assessment_history.snippet`), which is what a
  deleted question is still named by. «Jurnal» words the new detail through
  `logs.f.ids`.
- **What is left out** (`assessment_history.query`): a refused request, an
  edit that changed nothing (no `changes` array — a JSONB null is not a SQL
  NULL, hence `jsonb_typeof`), an add whose every line was a duplicate, and a
  startup one-shot that did nothing (`_NOTHING`). A row of the system reads
  «Tizim».
- **Who.** The bank's managers only — `require_page("assessment")` +
  `_require_admin` (`page.admin.assessment`), the same rule as the bank's
  writes. `GET /api/assessment/questions/history` (`date_from`, `date_to`, `q`,
  `kind`, `qid`, `page`, `size` ≤ 100) → `{rows, total, page, size, question}`;
  a bad kind or a period that starts after it ends is a 400, never an empty
  list. `services/assessment_history.py` is the reader,
  `components/assessment/BankHistory.jsx` the view.
- **What it cannot show.** An add from before 23 Dec 2026 names how MANY
  questions it added, not which (the dialog says so; the footer line above
  still dates each question). The one-shot imports, translations and moves name
  counts only. A change whose register row was lost (the register is written
  after the answer, best-effort) is not here. In «Jurnal» a restore still reads
  as the archive action — the history is where the two are told apart.
- Tests: `tests/test_assessment_history.py` (the row shapes; with a Postgres,
  the read — exclusions, kinds, narrowing by id and by `ids`, a deleted
  question, the period, the search, paging).

## The exam warnings (2026-12-23)

The operator: «we need to warn these workers about the exam they're gonna take.
Workers doesn't have a profile so you need warn their leader, for the leaders who
has already a profile warn themselves». `services/assessment_notice.py`, one job
every 10 minutes, 09:00–19:59 Tashkent. **`SEND_FROM` is the switch: `None` =
nothing is sent; a date = from that day. ON since 23 Dec 2026, the operator:
«Texts approved».** `/examtest` in the bot shows an admin
who would be told and every text, and sends nothing to anybody else.

- **Two messages** (his answer; 35 of the 36 open sittings had no date): «start
  preparing» while the sitting has no day, then its day, hour and place once the
  day is set — again when any of the three changes. A sitting that has its day
  from the start gets the second alone. **One reminder, 5 days before**, unless
  the date itself was told that late.
- **Sent by itself**: a new sitting, or a day set on one, is told within ten
  minutes; the sittings already open go out on the first pass.
- **Who is told** (`Router`): the candidate, when a profile of theirs is really
  in the bot; else the leader of their cell; else its brigadir; else **Abbos,
  whose message says why it came to him** — the cell has neither, or neither is
  in the bot («he shouldn't be surprised by the message»). One message per
  recipient and occasion lists all their candidates, split by the position each
  is examined for.
- Every message carries the public «Ta'lim» link (`docs/education.md` «The public
  link»), to be forwarded.
- **The day is optional now** — «Yangi baholash» opened on today before, which
  would have told the candidate a wrong day — and the hour and the place are
  fields beside it (`SittingWhen.jsx`; `assessments.held_at` / `place`).
- Claimed before it is sent (`assessment_notices`, one row per sitting, kind and
  number), so nobody is told twice. Not told: a sitting drawn from sample
  questions, a closed one, a candidate who left the plant, a day already passed,
  a sitting opened on its own day. Deleting a told sitting or clearing its day
  sends nothing. `tests/test_assessment_notice.py`.

## «Xodim kartasi» — one person of the plant (`/people`, Laboratory, 2026-10-31)

The operator's request: one page that shows everything Safia IMS knows about
ONE person — a worker, a leader or a brigadir — in the freelancer-profile
shape: a hero card, a tab strip, the rest below. Page key **`people`**,
Laboratory, **ADMIN-ONLY until the operator opens it on the org chart's «Ilovalar»**
(`DEFAULT_PAGE_ACCESS["people"] = []`). `services/people.py` folds,
`routers/people.py` (`/api/people`) scopes, `pages/People.jsx` +
`components/people/` + `pages/peopleText.js` (four languages) draw it.

- **Identity is the Verifix EMPLOYEE ID** (`turnover_people.employee_id`, the
  23:40 directory read), never a name. `/people` is the search (the directory,
  every status, working people first); `/people/:employee_id` is the card;
  `/people?find=<name>&code=<cell>` is the door every NAME-only row elsewhere
  opens through — one person opens the card, namesakes are listed (narrowed by
  the row's cell), never guessed. `GET /api/people/resolve` answers it.
- **Reach** (`_scope`, applied to the card, the photo, the search and the
  resolver): admin / top-manager / a page grant at "all" → everybody; a
  supervisor → the people whose CURRENT cell (the directory's org unit →
  `turnover.cell_map`) is in their unit; a shift-manager → shift ∩ plant
  (`shift_scope.unit_ids`); a leader → the cells they run or own; anybody else
  403. **A person outside the reach is a 404**, never a blank card. A
  dismissed person with no cell is visible to the unscoped only.
- **Nothing is measured here; every figure is read through its owner.**
  Attendance under /workers' predicates (`routers.workers._py_came` /
  `_py_on_leave`, imported), the day-close gate (`day_state.confirmed_pairs`);
  the category today vs the step the tenure expects (`category_compliance
  .person_rows`, the KPI's own per-person computation); exchanges and role
  changes from BOTH registers (`hr_documents` by name, `live_documents` by
  employee id — /workers' Movements union); the HR journals
  (`category_compliance.events_by_person`) and `turnover_leavers` for the
  career; «Ish grafigi» marks (`kelish_marks` by `kelish.worker_key`); the
  worker's own concerns (`leader_concerns.worker_name`, /leaders-kpi's bucket);
  the assessments as `/assessment` shows them to THIS viewer (its own
  `list_assessments`, `results_hidden` included — absent when the viewer may
  not open that page); the photo through `verifix_explore.photo` (the org
  read's main identification photo, page-gated `GET /api/people/{id}/photo`).
- **ATTENDANCE IS NAME-KEYED, AND THE CARD SAYS SO.** An `attendance` row has
  no Verifix id (the Excel never had one, and the live close's copy keeps the
  shape), so closed days are matched by the folded name (`kelish.worker_key`,
  the «Ish grafigi» identity; every spelling the table holds is kept in an
  incrementally-read map, `_att_names`). Where the directory holds a NAMESAKE
  (another id folding to the same key) a row is attributed only when its cell
  is this person's own placement that day — the live read's cell
  (`live_verifix_reads` `emps[eid].c`, id-keyed) from `live_day.LIVE_FROM`, the
  HR journals' placement before it — and no namesake stood there; everything
  else is WITHHELD and counted (an amber notice names how many). Before
  2026-08-01 rows carry no cell, so a namesake's days then cannot be
  attributed at all. The day still being worked is read BY ID off the stored
  live read (`live_staff.person`, every approved document laid over it — never
  a Verifix call). The spec asked for id-keyed live closed days; the copy
  carries no id, so the cell match above is the id-keyed part.
- **A PERSON ON NO BRIGADIR'S LIST IS READ FROM VERIFIX BY EMPLOYEE ID**
  (2026-12-05, `services/people_verifix.py`; the operator, shown a
  technologist's empty «Davomat»: «Read from Verifix by employee id»). An
  `attendance` row exists only for somebody a live day lists — a person whose
  Verifix org unit is a /cells cell counted in the загрузка that HAS a brigadir
  (`verifix_live._registry` + `_homes`); the close's copy writes nobody else.
  A department that is no cell («Отдел технологов»), a cell nobody runs and a
  cell off the загрузка therefore had no stored day at all — about 1,100 of
  the 3,088 working people on 4 Dec 2026 (744 in 124 non-cell departments,
  320 in 26 cells with no brigadir), and their cards were empty by
  construction, not by a failure.
  - **Who** — `people_verifix.applies(db, cell)`: the person's CURRENT cell is
    not a counted cell with a brigadir. Somebody on a brigadir's list is NEVER
    read here: their days are the unit's own, closed by its brigadir, and the
    card keeps saying what /workers says.
  - **What** — `core/timesheet$export` for ONE employee id, a calendar month
    per call (the shape `verifix_cell_hours` reads), up to 4 months side by
    side. A finished day becomes the row «Davomat» would store
    (`verifix_attendance._row`, the parity rule) and is folded by the card's
    own `people.by_day` under /workers' predicates — so the tiles' rule is
    unchanged, a day off («—») and a no-show («X») both counting as not come,
    as they do for a cell's worker. A day still being worked — today's, or a
    night shift begun yesterday — is read as the live engine reads a person
    (`verifix_live._person`, no door marks: the report's own clocks) and wears
    the live day's shape; it also feeds the hero's «today» line and the
    schedule. Yesterday is still «at work» as a shift the schedule carries
    past midnight, or — the technologists' «24 час» names no such window, they
    come at 19:00 and leave at 04:00 — as an arrival with no departure until
    06:00, the engine's own end of a window-less day (`_still_at_work`). **An
    arrival with no departure on a finished Verifix day is painted «no
    check-out», not «did not come»** (`_day_state`): no brigadir ruled it an
    absence and Verifix fills a night's check-out late; it is not counted as
    come either way, and a STORED day keeps its own verdict. **A stored day always wins** (`merge`): a closed row, a row not
    closed yet and the stored live day are never replaced — a technologist
    who stood in a cell in August keeps those days as the unit closed them.
  - **What these days are not**: no cell, no unit, no day close (`vfx: true`,
    `closed: false` — counted in the tiles and painted like a counted day,
    never dimmed «not closed yet»; a row opens nothing, there is no unit-day
    behind it), not in «Oxirgi voqealar», not in «Yacheyka tarixi», and never
    written to `attendance` — /workers, /staff and every KPI read exactly what
    they read before.
  - **Which months** — `plan`: the period shown, the «Davomat» calendar's
    month, today's (the hero), then the previous period and the seven weekly
    points; newest wanted first, at most `MAX_MONTHS` (14 — the longest period
    is 400 days). When the previous period is not read whole (a period past
    that, or a failed month) the tiles compare against STORED days only,
    never against a part (`prev_ok`).
  - **Bounds** — never an empty employee filter (Verifix reads that as
    everybody; an id that is no number asks nothing). One read of a person at
    a time; a month is kept in the process — the running month 5 min, last
    month 30 min, older 6 h — and only while it reaches today. One call waits
    10 s, a card's whole read 12 s; a failure is remembered 60 s (for
    EVERYBODY after a timeout / network / sign-in failure), a month that
    cannot be re-read is served from its last read, and the card is served
    whatever happens: `hero.verifix_days = {error}` (null for a person this
    does not apply to) puts «read from Verifix by employee id» under the
    table, and an amber line when the read failed. The DB transaction is
    released before the calls. It runs AROUND the kept fold, per request —
    the fold stays viewer- and period-independent.
  - Not built: storing these days, a brigadir-less person's day on /staff, a
    Verifix read for somebody who moved INTO a counted cell (the days before
    the move stay empty), the feed's absences for these people.
- **The hero** (every tab): photo (initials when none) · name (Verifix's
  capitals in title case, `nameCase`) · job · status (dismissed on …) · tenure
  from the CURRENT employment's hiring date · cell as CODE + letter + its
  «Boshqaruvchi» + brigadir + shift (never the workshop) · category vs
  expected (`VerdictChip`) · today's live state. Under it the page period
  (`DateRangePicker compactLabel`, default the last 30 days) and four
  `KpiDeltaCard` tiles — **Davomat %** ((came + leave) ÷ listed closed days,
  the /workers rule, today «so far» included), **Kelgan kunlar**, **Ishlagan
  soat**, **Ko'chishlar** (approved exchanges) — each against the previous
  period of the same length, with a **7-WEEK** sparkline (a person's day is
  0 or 100%, so a 7-day line of it is noise; the spec's «7-day sparklines» were
  read as weekly points, and they live on the tiles rather than repeated on
  «Umumiy»).
- **Tabs** (`SegmentedToggle asTabs`, `size="lg"` on a phone, `?tab=` IS the
  state): **Umumiy** (facts + «Oxirgi voqealar», one dated feed of the last 365
  days, 20 at a time: an absence a live day's copy names «X», a missing
  check-out, exchanges, role changes, hires / transfers / categories /
  dismissals, concerns filed, assessments sat, honours; each row opens where it
  lives — /staff on that unit-day, `/concerns?open=`, `/assessment/:id`) ·
  **Davomat** (a Monday-first month grid on `DayStepper month`, painted with
  /workers' `ATT_SEGMENTS` read for one person — came 100% darkest green, leave
  the next green, absent 0% red, no check-out amber, off and no-row neutral, a
  move arrow, the «Ish grafigi» plan as a dot, today outlined; under it the
  PAGE PERIOD's days as one table, plan beside fact on one line, `Pagination`
  past 50) · **Karyera** (the journals' timeline, a category step judged
  against the tenure's expected step; «Yacheyka tarixi» = runs of one cell over
  days CAME, ≥ 3 days, newest first) · **Mukofot va baholash** · **Havotirlar**
  (№ · date · cell · text · `StChip` status · level · resolved on; counts in
  the head) · **Rahbarlik** — only for a person the live sync tied to a leader
  profile or a brigadir unit (`vfx_employee_id`).
- **Rahbarlik never rebuilds another page's figure.** It names the profile(s)
  and unit(s), the cells run and owned, and links to `/profile/leader/:id`,
  `/brigadir/:id`, /leaders, /leaders-kpi. The «Liderlar KPI» total and place
  show only when a board of this month is ALREADY kept (another viewer opened
  that page in the last five minutes) — read through `KeptAnswers.peek()`, a new
  read-only method that never builds; otherwise the card says to open the
  page. Monitoring % and the brigadir board place are computed in the browser
  on their own pages, so they are links here, not figures (the server cannot
  read them without a second spelling).
- **The ONE new register: `employee_honours`** (employee_id, title, kind ∈
  `people.HONOUR_KINDS` — monthly_best · kaizen · safety · thanks · other —
  given_on, given_by profile key + name snapshot, note; created by
  `create_all`). An admin or the person's own brigadir adds (`Modal` +
  `FormField`, no future date) and removes (`ConfirmDialog` danger); everybody
  who may open the card reads. Neutral chips — a property, never a status.
  Jurnal: `people.honour_added` / `people.honour_removed` (category collab, so
  the assistant needs a Confirm and can never remove one — every DELETE is
  off-limits to it).
- **Privacy**: name, job, unit, cell, dates, category and attendance only.
  Gender, birth month, address, phone, passport, PINFL, family and wages are
  read NOWHERE in this code, whoever the viewer is («Tarkib» keeps coded facts
  for aggregates; this page is about one person).
- **Kept**: the per-person fold (every row, document, concern, journal line)
  in `KeptAnswers("people")` keyed by the employee id — 60 s, served up to 5
  min while one rebuild runs, never to a viewer who wrote since; the period,
  the tab, the honours, the scope, the rights and the assessment rule are
  computed per request around it. The directory fold (`people.directory`,
  every status, 300 s or a newer read) is the ONE fold the assessment picker
  searches too.
- **Entry points** (`PersonLink`, see the template table): /staff's and
  /daily's workers table and phone list (one `AttendanceTable`), the
  `StaffingProofModal` rows, /kelish's worker card («Kartani ochish»), the
  assessment list (desktop rows) and the picker's chosen worker, the
  /leaders-kpi compliance «Xodimlar» view and its explain dialog, and
  «Qidiruv» (workers, the sixth kind). Not linked: «Tarkib» — its breakdown is
  by brigadir / job / cell and lists no person.
- Not built: an export, editing anything but honours, a candidate-facing view,
  id-keyed attendance of a STORED day before the copy carries an id (a person
  on no brigadir's list is read by id — above), and a Monitoring % /
  brigadir-board figure on «Rahbarlik».

## «Trello tahlili» — a Trello board's analytics (`/trello`, Laboratory, 2026-11-01)

The operator: «can we have the analytics in Safia program as one page for
Trello analytics», for the «Safia» board (trello.com/b/9Uk8Fq15). Asked, they
picked three of the offered views — the workflow snapshot, the cards open the
longest, the flow over time — and «build generic now» (the page works for any
board). In the Laboratory, **ADMINS ONLY and not grantable** (the operator,
the same day: «make Trello tahlili screen only visible to admin»): there is no
page key, so no role tick or personal grant can open it — an
`adminOnly` nav row, `RequireAdmin` on the route (an «open as» tab is the
other person and is turned away) and `verify_admin` on every `/api/trello`
endpoint, the «Verifix (test)» model. `services/trello.py` (credential,
client, stored read, jobs), `services/trello_analytics.py` (the figures, pure),
`routers/trello.py` (two routers), `pages/TrelloAnalytics.jsx` +
`components/trello/` + `pages/trelloText.js` (four languages, page AND admin
card), `pages/admin/TrelloSettings.jsx`.

- **The connection is the admin tab «Trello»** (`/panel/trello`,
  tools group, no `capKey` — admin-only, never grantable; the assistant may not
  reach `/api/admin/trello`, `blocked:credentials`). A Trello **API key** (a
  Power-Up's, trello.com/power-ups/admin) and a **token** that key issues —
  the card builds the authorize link (`scope=read`, `expiration=never`). The
  token acts as its Trello member: only boards that member can open are read.
  Key in `app_settings` `trello_api_key` (plain), token `trello_token` SEALED
  (`web_auth.seal_password`), never returned, never logged; the Jurnal records
  that it changed and its length. Both travel in an `Authorization: OAuth …`
  header, never the URL. «Tekshirish» (`POST /api/admin/trello/test`) asks
  `members/me` and stores the verdict (`trello_last_test`).
- **Boards** are added by link or invite link (`board_ref`: `/b/<short>`,
  `/invite/b/<id>`, a bare short link or id), at most `MAX_BOARDS` (12), read
  at once, then every 15 minutes (`trello-read`, `*/15`) plus a catch-up 120 s
  after boot when a read is older than 15 min. One table, **`trello_boards`**
  (created by `create_all`): one row per board with the last GOOD read as
  `data` (lists, labels, members, every card — archived included — and each
  card's list moves from the action history, ≤ 20 pages of 1,000), replaced
  whole; a failed read keeps it and names the failure in `error`. Removing a
  board deletes only the stored copy.
- **What a card is**: open (not archived, not in a «done» list) · done (in a
  «done» list) · archived (archived itself or in an archived list). «Done»
  lists are picked per board on the admin card, else recognised by NAME
  (`DONE_RE`, four languages). `archived_done` (per board, default on): an
  archived card counts as finished, else it leaves every figure but the
  archived count. Created = the card id's timestamp (exact); finished = the
  last move into a «done» list, else (archived and counted) the last archive;
  with no history, the last activity, counted as `approx` and said.
- **The page** (`GET /api/trello/analysis?board&date_from&date_to&list&label`,
  ONE request): KPIs (open · done + archived · stale = open with no activity
  `STALE_DAYS` 14 · average / median / oldest age of an open card); cards per
  list (active / stale / done stack) beside cards per label (open cards, top 8
  + «Others» fold + «No label», the label's own Trello colour on its swatch
  only); created vs finished per day (≤ 45 days) or per Monday-week, with the
  median / average days to finish over cards finished in the period; the age
  spread of open cards as five tiles that narrow the table below; the oldest
  open cards (`MAX_OLDEST` 1,000, sortable, searchable, 50 a page, a card
  opens in Trello). The period (default 12 weeks, min 7 days, max 731) moves
  only the flow; board · list · label narrow everything. A notice names the
  «done» lists in force and whether archived cards count. ↻ reads every board
  now (`POST /api/trello/read`).
- Not built: people / deadline views (offered, not picked), webhooks (the
  15-minute read stands in), checklists, writing to Trello.

## «Audit jadvali» — the `public.audit` table, read-only (`/audit`, Laboratory, 2026-11-04)

Abbos asked for `select * from public.audit;` on production, then for a screen
over it. **No model here creates that table** — something outside this codebase
writes it — so nothing knows its columns in advance: `routers/audit_table.py`
reads the catalog on every request (columns, types, the single-column primary
key, the date column) and `pages/AuditTable.jsx` (+ `pages/auditTableText.js`,
four languages) draws whatever the table holds. **ADMINS ONLY, not grantable**:
an `adminOnly` Laboratory row, `RequireAdmin` on the route, `verify_admin` on
every endpoint (the «Trello tahlili» model).

- **Read-only by construction**: every request runs in a READ ONLY transaction,
  statements bounded at 20 s (`allow_long`). Values go through the report
  door's masking (`ops_door.mask_rows`) — a credential-named column or a
  credential-shaped value reads •••, and the search never looks inside a
  credential-named column (it would reveal a masked value letter by letter).
- `GET /api/audit-table/meta` (exists · kind · owner · size · ≈rows · may the
  app read it · columns with a kind: number · timestamptz · timestamp · date ·
  bool · json · text · the date column · the default order); `GET /rows`
  (`page`, `size` 25/50/100/200, `q`, `date_from`/`date_to` on the date column
  in Tashkent days, `sort`/`dir` — a sort key not among the columns falls back
  to the default; `total` is the exact count, None with `est_rows` when the
  count passes 20 s; values cut at 500 characters); `GET /row?key=` (one row
  whole, by its primary key — 409 `no_pk` without one); `POST /export.xlsx`
  (the filtered rows in the screen's column order, ≤ 20,000; logged as
  `export.audit_table`).
- **The page**: one card — `public.audit` with kind · owner · size, the row
  count; the period on the date column (hidden when there is none; «Barcha
  vaqt» by default), a search over the values, Excel, the `ColumnsPicker`
  (ui-prefs `audit.table.cols`); one-line rows, newest first, every column
  sortable; a row opens the record whole (JSON pretty-printed). A missing table,
  a table the app may not read, and a failed load are three different states;
  the second hands over the fix — `GRANT SELECT ON public.audit TO <role>;`
  naming the account the app connects as (`db_user` on `/meta`, the database's
  own `current_user`) with a copy button, since the app cannot grant itself.
- **Production, 2026-11-04**: the table is owned by `safia_prod_rw`, and the
  app (`safia_prod`) may not read it — the screen shows the GRANT until the
  owner or a database admin runs it.
- Verified on a throwaway Postgres (a table with a key, a view without one, a
  missing table) and in headless Chrome over those answers. What production's
  `public.audit` actually holds was not seen by the code's author.

## «Notion vazifalari» — the Notion task list and its reminders (`/notion-tasks`, 2026-11-02)

The operator: the stand-alone reminder bot (`notion-tasks/tracker-bot`, GitHub
Actions started hourly by cron-job.org, settings on a GitHub Pages site) needed
a paid server to run reliably, so it was MERGED into IMS: «Add notion tasks to
the Safia IMS» plus «one settings page, only visible for the admins». Rulings,
asked one by one: the reminders move onto the IMS server AND a read-only tasks
page; the same bot (@Safia_Tracker_agent); the team stays «Notion name →
@username»; /tasks, /id, /help come back in the group; the page admin-only
until opened on the org chart's «Ilovalar»; read-only («Open in Notion» to change); the
settings an admin-panel tab; the group messages stay Russian; one tool,
«Preview to my Telegram»; the TEST group first, the work group switched on
later. The GitHub workflow was disabled the same day (`gh workflow disable
Reminders`, BurkhonNurmurodov/safia-tracker-bot); the cron-job.org job is the
operator's to delete.

- **`services/notion_tracker.py` is THE module.** Its middle is the GitHub
  bot's own code carried over line for line (parsing, `daily_people`, the rich
  per-person message and its plain fallback, `digest_messages`, `/id`), so the
  messages are word for word what the team had; `S()` is that code's SETTINGS,
  a ContextVar set by `using(s)`. Around it: storage, the job, the webhook.
- **Storage** — `app_settings`: `notion_tracker_settings` (the tab's JSON:
  enabled, send_at, days, remind_days 0–3, sections_open, team, groups),
  `notion_tracker_bot_token` (SEALED, `web_auth.seal_password`; never returned,
  the register records its length), `notion_tracker_status` (last send, last
  error as a CODE + detail, the bot, each group, Notion's counts),
  `notion_tracker_memory` (Telegram IDs behind @usernames, groups the bot is
  in, the webhook signature). Writes go through `_mutate` (a row lock — the job,
  a webhook update and a request may all write one). What was sent is
  `notion_tracker_sent` (one row per key: the group's day, each person, each
  part), so a retry or a restart never repeats a message; kept 60 days.
- **When**: the minute job `notion-tracker` (jobs lock, one copy) sends the
  day's messages at the first tick after the send time (`daily_wait`: no
  groups · done · paused · day off · not yet); a failed run retries in 10 min,
  and a settings or token save retries at once. The plant clock is UTC+5.
- **Seeded once** (`seed`, deferred boot step, insert-only): the GitHub bot's
  settings with the groups replaced by «Test Group» (-1003966895975) and
  `enabled: false`, plus its learned Telegram IDs and groups. The work group
  («Рабочая группа», -1002661831949) is listed under «Bot qo'shilgan
  guruhlar» to add in one tap.
- **Notion** is read with the token saved on the tab («Notion tokeni»,
  `notion_tracker_notion_token`, SEALED) when there is one, else the platform's
  `NOTION_TOKEN` (`notion_kaizen._token`, the Kaizen page's). They are two
  integrations: on 2026-11-02 the platform's answered 404 on the "Production"
  list while the GitHub bot's own token read it, so the tab takes the bot's.
  `PUT …/notion-token` reads one row of the list before storing (400
  `notion_refused` / `notion_no_access`). Data source `DEFAULT_DATA_SOURCE`,
  fixed. Nothing is written to Notion.
- **The bot's updates** arrive on `POST /bot/notion-webhook` (secret token
  `sha256("notion-tracker-webhook:" + SECRET_KEY)`, checked first; set by
  `setup_webhook` when a token is saved and at boot when it changed — only on an
  HTTPS `backend_url`, so a laptop never takes the webhook), handled on the
  module's own single thread, deduped by update_id. A group Telegram upgrades
  to a supergroup is followed in the settings (`_move_group`). /tasks answers
  only in a configured group; /start elsewhere says an admin connects groups
  in IMS. Skipped by the action register (`_SKIP`) like `/bot/webhook`.
- **Doors** (`routers/notion_tasks.py`): `GET /api/notion-tasks` (page key
  `notion-tasks`; read at most once a minute, every 10 s on «refresh»; 409
  `notion_missing`, 424 for a Notion refusal); `GET/PUT /api/admin/notion-tracker`,
  `GET …/status` (the live look: getMe, each group, Notion), `PUT …/token`
  (checked with getMe first — a refused token is not stored — then sealed and
  the webhook set), `POST …/preview` (today's messages to the caller's own
  chat, nothing recorded; 409 `start_bot` when the admin never pressed Start).
  Admin endpoints refuse an «open as» tab. The assistant may not touch the tab
  (`blocked:credentials`). Jurnal: `config.notion_tracker_saved`,
  `config.notion_tracker_token_set`, `notification.notion_preview`.
- **The page** (`pages/NotionTasks.jsx`, «Sifat» nav group after Kaizen):
  four tiles (overdue · today · next 7 days · no deadline, open tasks only), then
  one table per section — overdue, today, tomorrow, next 7 days, later, no
  deadline, done (only when «Holat» says so) — one-line rows; a row opens the
  task (status, people, deadline, priority, parent, the whole «Izoh») with
  «Notion'da ochish». Filters: «Holat» (open · done · all) and «Mas'ul»
  (incl. «Mas'ulsiz»), plus search. Words: `pages/notionTasksText.js`
  (4 languages), helpers `components/notion/notionUtil.js`.
- **The tab** (`pages/admin/NotionTrackerSettings.jsx`, «Vositalar», id
  `notiontracker`, no capKey): status (on/off and what today holds, last send,
  bot, Notion, last error, Notion people missing from the team with one-tap
  add, the preview); schedule; groups (each with its reachability, the bot's
  other groups to add); team (ordered — messages go in this order); the bot
  token. Schedule + groups + team are ONE draft with one Save
  (`useAdminDirty`); the server checks it whole and names the field.
- Not built: a write to Notion, a per-person «my tasks» page, other Notion lists.

## Live shift monitor (`/live`, Laboratory)

From **2026-09-04** the Laboratory carries a wall-screen page for shift
managers — `pages/LiveOverview.jsx` (+ `components/live/`) over
`GET /api/live-overview` (`routers/live_overview.py` FETCHES,
`services/live_overview.py` COMPUTES — the deck/matrix split, so nothing in
`services/` imports a router). It answers two questions for the shift on the
clock, per brigadir and per cell: how much did we wait so far, and how fast is
the plan being filled. Page key `live`, **admin-only until the operator opens
it** (no roles by default; the intended reader is the shift-manager, who is
locked to their shift ∩ plant server-side via `shift_scope` whatever `?shift=`
says; a supervisor or leader would see their own unit only).

- **Every figure is one the platform already prints.** Waiting is the cells'
  filed intervals (the `/idle-cell` rows, approved); the UNIT figure is
  `idle_source.unit_downtime`, the headcount-weighted mean every KPI page
  reads, so the number a brigadir is ranked by here is the number `/downtime`
  shows tomorrow. ПЛАН/ФАКТ minutes are `pp_calc.line_minutes`, the Positions
  table's own resolution of the per-line quantity rule; people are counted
  under `idle_source._counted_hc` (imported, not re-spelled).
- **The shift clock is `cell_hours.defaults`** — the two «Smena vaqtlari»
  SHIFT defaults, printed in the page header. This is the first consumer of
  that register (its own section says to ask before wiring one): only the
  shift-level pair is read, never a cell's own clock, and it moves no score —
  it decides which day is on screen and how far through it we are. Until an
  admin confirms those two rows the page runs on the 08:00–20:00 /
  20:00–08:00 placeholders, which is the one open decision this page carries.
- **The day on screen is the most recent shift start** (`shift_frame`): a night
  shift at 02:00 belongs to yesterday's date, which is also the date its
  leaders file under. After the window closes the frame stays on that day at
  100% until the next start, so a screen between shifts shows the last result,
  never a blank. `?date=` (admin/top-manager only) replays a finished day for
  looking at the design when nothing runs — marked «not live» on screen.
- **«On pace» is a linear floor, judged late and never on silence.** Expected
  = plan × elapsed fraction; nothing is judged in the first 10% of the shift;
  a unit with a plan and NO ФАКТ is «fakt kiritilmagan», never «lagging» — the
  SAP «Поставлено» often lands once, after the shift, and a screen that paints
  every brigadir red every morning teaches them to stop reading it. Freshness
  (`pp_daily`/`pp_line_daily` `updated_at`) is shown per unit and flagged past
  120 min. Thresholds are the constants at the top of
  `services/live_overview.py`, ride on the payload, and are printed in the
  page legend so red never has to be guessed at.
- **Until the day's attendance is uploaded the unit's waiting is an ESTIMATE**
  (plain mean over its registered cells, marked as such); it switches to the
  weighted figure the moment the file lands. A page dark until the file arrives
  would be dark for exactly the hours a shift manager watches it.
- **Events are SEATED on the shift's clock** (`live_overview.seat`): a night
  shift's «01:00 → 01:40» reads as the small hours after opening, not the
  morning before. Totals are untouched (the union is the union); only «stopped
  right now» needs the placement.
- Polls every 30 s (`refetchIntervalInBackground`), keeps the last payload
  through an outage and says so, animates changes (count-up, FLIP reorder of
  the board, slide-in alerts, pulsing stopped cells), all off under
  `prefers-reduced-motion`. Fullscreen is requested on the page ROOT, so the
  sidebar leaves with it; the button hides where the API is absent (Telegram).
- **Grid tiles are deliberately INERT** (no `CellLink`): a dense grid on a
  touch TV must not navigate away from the monitor. The alert feed and the
  unit rows carry the links instead.

## The goal board («Maqsadlar», `/targets`, Laboratory)

Redesigned **2026-09-26** on the operator's three rulings (asked with mockups
and answered): a goal opens on **its own page** (`/targets/:id`,
`pages/TargetGoal.jsx`), the board is **one list grouped by status**, and each
goal carries a **quick «Yangilash»** dialog for all of its results. Still an
admin-only test screen: the goals are one JSON blob per profile in
`/api/ui-prefs/targets_lab`.

- **`components/targets/useGoals.js` is THE data door** — the react-query
  cache (`["targets","goals"]`) is the one copy both routes read and write, and
  the debounced save lives at MODULE level so moving between the board and a
  goal never cancels it; the last page to unmount flushes. Sample goals (for a
  profile that never saved) are served from the query, never written back
  until something changes, and carry FIXED ids (`demo-3`, `demo-3-1`) so a
  reloaded or shared `/targets/demo-3` still resolves.
- **On the BOARD, groups replace the status filter and the sort menu** (both
  removed on purpose — do not bring them back without asking): «Diqqat
  talab» (overdue · behind · at risk, worst first) → «Reja bo'yicha» →
  «Boshlanmagan» → «Erishilgan» (collapsed, remembered). `utils/targets.js`
  `GROUPS` is the one definition; the summary card above counts the goals the
  search and the area filter left, and names that count.
- **The table came back as a TAB of its own, «Reyestr»** (2026-09-29, the
  operator's request — the board is «Doska»). `SegmentedToggle asTabs` is the
  page's FIRST row (`targets_view`), above the toolbar, because the search and
  the area filter narrow both. `components/targets/GoalRegister.jsx` is the
  table, one fact per column, reading left to right what · how it goes · when
  · who and where · is anybody updating it: Maqsad (locked; FROZEN while it is
  the first column, its edge an inset shadow because a collapsed border stays
  behind when its cell sticks) · Holat · Bajarildi (the card's bar with the plan
  tick) · Sur'at (done − today's plan in the card's own words, the plan under
  it) · Natijalar* · Boshlanish* · Muddat (+ days left) · Mas'ul · Yo'nalish ·
  Yangilangan (amber after a week or never) · a «Yangilash» row button, whose
  word shows only while the card (`@container`) is ≥ 76rem. *Hidden by default
  so the default set fits a 1280px screen; the `ColumnsPicker` in the card
  header saves to ui-prefs `targets.register.cols`. Every header sorts
  (`targets_reg_sort`; default status → the furthest behind → the nearest due,
  which is also every tie-break), a value with no answer sinks whichever way a
  column runs, and a sort on a column since hidden falls back to the default.
  A row opens the goal (the title is the real link). Below `sm` it is a list
  under a sort control, each row printing the fact it is sorted by. It computes
  nothing `utils/targets` does not.
- **Colour means STATUS only.** A goal's area is an icon + a word
  (`targetsUi.AREA_ICON`), never a colour — the categorical palette opens on
  red/green/yellow, and an on-track goal used to wear a red stripe.
- **Pace is said in words under the bar** («Bugungi reja 80% · 28% orqada»),
  with the plan drawn as an upright tick on the bar and repeated in front of
  the caption; the forecast on a goal's page is one whole sentence per case
  (`targets.forecast.*`).
- A numeric result reads «now → target» («27 → 10 ta»), because «27 / 10» read
  as «27 of 10» for a result that must shrink.
- Cards and result cards lay out by THEIR OWN width (Tailwind `@container` /
  `@md:`), not the screen's: two columns on a tablet make phone-width cards.
- Number boxes are text with a decimal keypad and parse «47,5» and
  «43 200 000» (`parseNum`); inputs are 16px on a phone so iOS does not zoom.
- The quick dialog writes a check-in only for a numeric result whose value
  moved; opened for ONE result («Qiymat kiritish») it always writes one.
  Deleting a history entry asks first.
