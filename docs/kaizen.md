# Kaizen projects from safia-kaizen.uz

The index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## «Kaizen loyihalari» reads the Kaizen app (`/kaizen`, 2026-12-23)

The operator: «Their projects' analysis should be available on our IMS», then
«design new page for it and replace it with existing ones». The page used to
chart tasks of eight Notion databases (`services/notion_kaizen.py`, `GET
/api/kaizen`); both are gone. «Notion vazifalari» (`/notion-tasks`) is another
page and is untouched. The tables `kaizen_tasks` and `kaizen_sync_meta` stay in
the database, read by nothing.

**The other side.** The Kaizen app is a Laravel project of its own
(safia-kaizen.uz). Its `GET /api/ims/v1/projects` answers every project with
the analysis its own dashboard shows; header `X-Api-Key`, the key being
`IMS_API_KEY` in that server's `.env` (503 `off` without one, 401 on a wrong
one, 60 calls a minute). It carries: `projects` — id, `type` (`kaizen` ·
`seasonal-production` · `retail`), title and names in uz / uz_cyr / ru,
`status`, `phase` 1–6 (Retail 1–4), dates, `health`, `reasons`, `progress`, `phases` (asked ·
accepted · in review · draft · sent back, per phase), `owes` (the required
artifacts not accepted up to its phase), people, tasks, `url` — and
`iterations` of the production cycle.

**Ours.** `services/kaizen_app.py` reads it hourly at :40, at boot and on
«Yangilash», into ONE row (`kaizen_app_copy`): a good answer replaces it whole,
a failed one keeps the last good answer and records the error, and the page
then says since when it is not updated. The host is fixed in code
(`KAIZEN_APP_BASE` moves it to localhost only). The key is sealed and set on
`/panel/kaizen` (admin tab `kaizen`).

**Rules**

- **Every verdict is the Kaizen app's.** Health, reasons and owed artifacts are
  printed as sent, never recomputed: the two apps must not disagree about one
  project. So «Muddati o'tgan» also holds a project in rollout or later whose
  earlier phase is unfinished — the app's own rule (`PhaseGate::health`).
  One addition in the endpoint: a project late by its clock's end date always
  carries the reason `late`, in days, where the app's dashboard list names it
  only when there is no other reason.
- A cycle's project has no written deadline; the endpoint sends the end date of
  its phase clock, the one the app judges it by.
- **«Yakunlangan» is not «done well».** A cycle's project completes when its
  time runs out, so the view splits: everything accepted / closed with
  artifacts missing.
- **Retail Improvement walks a road of its own** (the Kaizen app's change of
  23 December): four phases — Preparation · Test · Implementation · Final — no
  artifacts, and people written down by name, not picked. So it is drawn on a
  second road and never on the six-phase one, a phase of it is full once left,
  it can only be «in work» or overdue, and a finished one reads «no artifacts
  required», not «everything accepted».
- Not sent, because the Kaizen app does not keep it: when a project changed
  phase or was completed as a history, and money saved.

**The page** (`pages/Kaizen.jsx`, `components/kaizen/`, words in
`pages/kaizenPageText.js`) is recorded in the next section: since 2026-12-26
it follows the Kaizen app's own two pages. What stood before it:

- «The road» (every active project a square on its phase, coloured by health)
  was shown on mock data and rejected — «I didn't like the design… make your
  own» — and is gone (`Road.jsx`).
- «Help first» (2026-12-24 → 12-26): two views `?v=list` · `?v=analysis` —
  four tiles, «Yordam kerak» as large cards (`HelpBoard.jsx`), one list, and
  «Tahlil» (`Analysis.jsx`) on a tab of its own. Both files are gone; an old
  `?v=list` / `?v=analysis` link opens the panel.
- **Only the Production Improvement Cycle (2026-12-25), and this stands.** The
  operator, the day the page shipped: «We're supposed to take only production
  projects». ONE rule — `kaizen_app.production()`, `KIND` =
  `seasonal-production`, with the iterations those projects sit in — cuts the
  answer before it is kept (`read`) and once more on the way out (`snapshot`,
  for a copy kept before the ruling), so Kaizen and Retail Improvement projects
  are neither stored nor shown. Asked again on 26 Dec whether the panel should
  count every kind, as the Kaizen app's own panel does, the operator answered
  «Faqat ishlab chiqarish».
  With one kind left, a kind says nothing: its mark, column and filter are
  gone, and **the PHASE is the hue** — six phases, cool to warm
  (`PHASE_COLOR` in `kaizenUtil.js`: cyan · blue · indigo · purple · fuchsia ·
  pink, none a verdict's colour), worn by the phase strip, the split of the
  active projects and the dialog alike. The page's code for Retail
  Improvement's own four phases is left standing, unused.

## The page follows the Kaizen app's two pages (2026-12-26)

The operator (in Uzbek): the page draws from that program, which has two page
structures — «Boshqaruv paneli» and «Ishlab chiqarishni yaxshilash sikli» —
«va bizda ham shunday bo'lishi kerak». Asked what becomes of «Loyihalar» and
«Tahlil»: both are replaced, and «Tahlil»'s two cards that compare — the
iterations, and who ran how many — move onto the panel.

**Two views**, a `SegmentedToggle asTabs`: `?v=panel` (the default, the
parameter left out) · `?v=cycle`. Inside the cycle `?it=` says how deep:
nothing = the iterations, `<iteration id>` = that iteration's projects, `all` =
every project in one list.

- **«Boshqaruv paneli»** (`Dashboard.jsx`) — the Kaizen app's panel in its
  order, counted over the cycle's projects.
  - The lead tile: the projects in work, of how many in all, their mean
    progress (the endpoint's `progress`, see below) and their split by phase;
    «Muddati o'tgan: n» under it when any is.
  - Four tiles beside it: «Diqqat talab qiladi» (overdue or sent back — the two
    verdicts `needsHelp` reads), «7 kun ichida tugaydi», «Yakunlangan
    loyihalar» with its share of all (`shareOf` — 507 of 508 is 99 %, never
    100), «To'xtatib turilgan» with the cancelled / no longer relevant beside
    it. They are figures, not filters: the doors are in the cards below.
  - «Diqqat talab qiladi»: the six worst first (`byTrouble`), each a row opening
    the project window; «Hammasini ko'rsatish (n)» opens every project narrowed
    to those two verdicts.
  - «Faol loyihalar holati»: the Kaizen app's verdict over the projects in
    work, one bar with each share. «Vazifalar»: the tasks inside those projects
    — done · doing · not started, and how many are late.
  - «Iteratsiyalar bo'yicha loyihalar»: a row per iteration (its months under
    its number, the running one dotted), its projects as one bar split
    completed · in work · stopped, and the leaders who ran them. A row opens
    that iteration in the cycle.
  - «Yaqinlashayotgan»: the active projects whose clock ends within 14 days,
    nearest first, seven shown and the rest unfolding in place.
  - «Kim nechta loyiha olib bordi»: brigadir · leader · shift against the
    iterations — unchanged from «Tahlil» (a cell the projects they ran, tinted
    by how many; a dot for one in work, yellow, or in need of help, red — named
    under the grid; twenty rows, then «show all»). A row opens every project
    narrowed to that person or shift.
  - From xl up the cards stand in two stacks (who needs somebody and the cycle
    on the left, the readings of the projects in work on the right), so a long
    list on one side opens no gap on the other; below it one column in reading
    order. The grid keeps the name on a line of its own below lg — beside the
    sidebar a 768 px tablet leaves the card 464 px.
- **«Ishlab chiqarishni yaxshilash sikli»** (`Cycle.jsx`) — the Kaizen app's
  own steps: years (newest first) → iterations → the projects.
  - `IterationIndex`: an iteration is a card — «Iteratsiya 01», its months
    («Aprel – Iyun», the platform's month names), how many projects, their
    status split, its dates and whether it ended, runs or is ahead
    (`iterationState`: the app's `state`, else its dates against today). The
    number restarts every year, so a table names an iteration «2026 · 1».
    «Barcha loyihalar» opens every project at once.
  - `IterationHead` over a list: the iteration's name and dates, the projects
    with their status split, and beside it the projects in work (mean progress,
    phase split) — or, in an iteration with none in work, its completed ones
    split by outcome (`OUTCOMES`: everything accepted · closed with artifacts
    missing). «0 in work, 0 %» over an ended iteration said nothing.
  - **The list** (`ProjectList.jsx`), the app's table in its column order:
    № · project · [iteration, only in «all»] · brigadir · leader · shift ·
    phase · deadline · state. All · in work · completed · stopped on a switch
    whose counts follow the same filters as the rows; searched; sorted by header
    (`nextSort`); 20 a page, scrolling with the page; a card per project below
    xl. In work first by trouble, then the closed ones newest first.
  - The filters (`FilterPanel`) appear on a list only — shift · brigadir ·
    leader · tracker, then the app's verdict (several) · phase · missing
    artifact. The panel's doors set them, so what a door narrowed to is a chip
    the reader can take off.
  - The back is the app bar's (`BackButton`, to the iterations on a cold open).
- **One project** (`ProjectModal.jsx`, unchanged): the leader and every reason,
  the dates, each phase with its accepted / asked count and the artifacts it
  still owes, the tasks as one split, the team, and the link into the Kaizen
  app.

**What the Kaizen app's pages show and ours do not**

- Its panel counts all three kinds of project; ours the cycle's alone (the
  ruling above).
- «So'nggi faollik», «Sizning ishingiz», the trackers' meetings and sessions,
  tasks that belong to no project, «Ro'yxatga oldi» — the endpoint sends none
  of them.
- The list's «Smena menejeri» column: at 1440 beside the sidebar it left the
  project's name ~200 px. The shift is in the list, the manager in the project
  window.
- Nothing is written from here: creating a project, opening an iteration for 24
  hours and deleting stay the Kaizen app's.

**Rules**

- **Colour.** A project's PHASE is its hue. A status colour appears only where
  somebody must act: overdue red, needs attention yellow, ready green. «In
  work» and «not started» are plain ink — 34 of 55 projects painted yellow made
  a yellow page.
- **`progress` is read defensively.** The endpoint's record does not say its
  scale and no live answer could be read while this was built (26 Dec): a value
  strictly between 0 and 1 is taken as a fraction, anything else as a percent
  clamped to 0–100 (`progressOf`), and where no project carries the figure the
  «O'rtacha bajarilish» line is not drawn at all (`avgProgress` → null) — a
  «0 %» would be a reading. Check it against the Kaizen app's own panel on the
  first live look.
- **History is size and people, never outcome** — unchanged since 25 Dec: of
  508 projects 507 were completed, every one in phase 6, none with an artifact
  accepted or even uploaded (of the 10,668 asked: draft 0 · on review 0 · sent
  back 0 · accepted 0; each completed project «owes» 19 of its 21), none with a
  closing date, a task or a tracker. So on that data an ended iteration's
  outcome split is one bar of one colour, «Vazifalar» says there are none, and
  the panel's weight is on the one project in work.
- **Two leaders in one field** (Retail writes names by hand, «A, B»): each is
  counted and filtered as a person of their own (`kaizenUtil.peopleOf`, every
  spelling split alike); a row draws the first one's face beside both names.
- A door from the panel PUSHES history (the app bar's back returns to the
  panel); a tab press replaces it. A view opened by a press starts at its top;
  the back returns to where its view was left — the row that was pressed
  (`spots`, restored on a `POP`). `<main>`, the page's one scroller, is what is
  scrolled, nothing else.
- The narrowest table is 976 px (1280 beside the pinned sidebar): an
  iteration's list fits it whole (`minWidth` 960); «Barcha loyihalar», one
  column wider, scrolls sideways there.
- Judged on sample data shaped like the 25 Dec read (five ended iterations, 508
  projects, one in work) and on a busy one (a running iteration, 38 in work),
  at 1440 · 1280 · 768 · 375, both themes, uz · ru · en — never on the live
  projects.

## The people of a project are tied to Verifix and to their profile (2026-12-28)

The operator: «On Kaizen projects, connect people to their profile and
verifix.» Until then a person of a project was a name with initials, and the
name opened «Xodim kartasi»'s name search.

- **What the Kaizen app sends is a NAME** — `{uz, uz_cyr, ru}` on `responsible`,
  `co_leader`, `orderer`, `supervisor`, `shift_manager` and each of `trackers`;
  no employee id, no photo. So the tie is made here, in
  `services/kaizen_people.py`:
  **name ──fold──▶ ONE Verifix employee ──`vfx_employee_id`──▶ their profile.**
- **A name ties only when it is exactly ONE employee.** The name is folded with
  `kelish.worker_key` (script, apostrophes, «o'g'li / qizi», KH · X · H — the
  platform's one identity for a written name) and looked up in the whole Verifix
  directory (`people.directory`, every status: a 2024 project names people who
  have left since). A name written without a patronymic (two words) ties by
  surname + first name, again only when ONE employee carries them. Two
  employees under one name tie to NOBODY — the working one is never preferred,
  that would be a guess (`match` → `exact` · `short` · `namesakes` · `unknown`).
- **The profile is found through Verifix, never by name**: the standing
  profiles holding that Verifix id (`equipment_clean_day.profiles_by_vid` —
  role profiles that have not ended, units not archived). Somebody holding
  several (a leader who also runs a unit) is drawn with the one that has a
  photo, then the one whose role matches the field they are most named in
  (`pick_profile`).
- **A tie by hand wins** — `kaizen_person_ties` (`KaizenPersonTie`, keyed by the
  folded name), for a spelling Verifix does not keep and for namesakes. Set and
  undone on the card (below); the register row is `org.kaizen_person_tied`.
- **On the page** (`/kaizen`): `GET /api/kaizen/projects` carries `people` —
  `{name as sent: {id, photo, profile, ver}}`, the TIED people alone
  (`for_page`, kept 5 minutes per copy). `KaizenPeople` (context) + `useTie`
  hand it to the two marks every screen draws a person with: **`Face`** — the
  tied profile's photo, else the Verifix face, else the initials as before;
  **`Who`** — the name opens `/people/<Verifix id>` straight, an untied name
  still opens the name search. A viewer who may not open `people` reads inert
  text (`PersonLink`'s own rule). Two leaders written in one field: the face is
  the first one's, the joined line still opens the name search.
- **The Verifix face has a door of its own**, `GET /api/kaizen/photo/{id}`
  (page key `kaizen`): it serves only ids the page ties (`face_ids`), so it is
  not a way to anybody else's photo — the «Tibbiy ko'rik» precedent.
- **The card** `/panel/kaizen` gained «Odamlar: Verifix va profil»
  (`pages/admin/KaizenPeople.jsx`, `GET /api/admin/kaizen-app/people`): how
  many named people are tied to Verifix and a profile · to Verifix only · to
  nothing, and EVERY one who is not fully tied, listed — no match, namesakes,
  tied by hand, tied with no profile (somebody who leads a project and holds no
  role on the platform, or has left). An untied row has a picker searching
  Verifix by name (`…/people/search`, two letters, people who left included);
  a hand tie has «Uzish». `PUT …/people/tie` `{name, employee_id | null}`
  refuses a name no project carries (`not_named`) and an id Verifix does not
  have (`no_employee`). A tie never moves its row: the list is ordered by what
  needs a hand first, then by name, and a hand-tied row stays in the first part.
- **Counting is unchanged**: people are still counted, filtered and ranked by
  the name the Kaizen app sends (`peopleOf`). The tie adds a face and a door,
  it merges no two spellings and is not written back to the Kaizen app.
- **Measured on production, 28 Dec** (one report-door read): the 508 projects
  name 118 people. 116 tie by the whole name, 1 by surname + first name, 1 is
  in no Verifix record and waits on the card. Of the 117 tied, 113 hold a
  standing profile; the other 4 are three workers who lead a project without a
  role on the platform and one brigadir who has left. The candidates of that
  check were cut by the first letters of surname and first name, so a namesake
  the cut missed would show as one more «namesakes» row on the card, not as a
  wrong face.
- A tie made on the card reaches the page at once in the process that took it
  and within 5 minutes in any other (`forget`, `TTL_S`).
- Judged on a local copy shaped like that read (90 projects, 99 people, a
  planted namesake), light and dark, uz · ru · en, 1440 and 390 — Verifix faces
  could not be drawn there (no Verifix), profile photos were.
