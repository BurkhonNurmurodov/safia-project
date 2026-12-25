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
`pages/kaizenPageText.js`) — «help first», the operator's second verdict
(2026-12-24). The first design («the road»: every active project a square on
its phase, coloured by health) was shown on mock data and rejected — «I didn't
like the design… make your own» — and is gone (`Road.jsx`).

- **Only the Production Improvement Cycle (2026-12-25).** The operator, the day
  the page shipped: «We're supposed to take only production projects». ONE
  rule — `kaizen_app.production()`, `KIND` = `seasonal-production`, with the
  iterations those projects sit in — cuts the answer before it is kept
  (`read`) and once more on the way out (`snapshot`, for a copy kept before
  the ruling), so Kaizen and Retail Improvement projects are neither stored
  nor shown.
  With one kind left, a kind says nothing: its mark, column and filter are
  gone, and **the PHASE is the hue** — six phases, cool to warm
  (`PHASE_COLOR` in `kaizenUtil.js`: cyan · blue · indigo · purple · fuchsia ·
  pink, none a verdict's colour), worn by the phase strip, the active tile's
  split, «Tahlil» and the dialog alike. An iteration is named by its YEAR and
  number («2026 · 1-iteratsiya») — the number restarts every year. The page's
  code for Retail Improvement's own four phases is left standing, unused.
- **Two views**, `?v=list` (default) · `?v=analysis`, one `FilterPanel` for
  both (iteration · shift · brigadir · leader · tracker, then state · phase ·
  artifact).
- **«Loyihalar»**: four `StatTile`s — the active projects with their split by
  phase, then overdue · needs attention · ready, each its share of the active
  ones as a bar; the last three are pressable filters and never move the page.
  Under them **«Yordam kerak»** (`HelpBoard.jsx`): the projects that are
  overdue or need attention as large cards, worst first, at most six (four
  below xl, three on a phone) — the leader's face, the title, the days late as
  the card's figure (or the reason, where it is not late), the phase strip and
  how many artifacts are missing. It follows the scope filters only, so a
  pressed tile leaves it standing. Then **the list** (`ProjectList.jsx`):
  every project of the status picked (in work · completed · stopped — the
  counts on the switch follow the same filters as the rows), trouble first,
  searched, sorted by header, 20 a page (`usePaged`), scrolling with the page; a table from xl up, below it a quiet
  three-line row (two to a line on a tablet) — deliberately NOT the board's card,
  so the first rows do not read as the board again.
- **«Tahlil»** (`Analysis.jsx`), EVERY project in scope, iteration by iteration
  (2026-12-25, the operator's «Build it»; it covered the active ones alone, and
  the first real read left it one project). **What it can compare is what the
  Kaizen app tells completed projects apart by**, and on the read of 25 Dec that
  was who ran them and when, nothing else: of 508 projects 507 were completed,
  every one in phase 6, none with an artifact accepted or even uploaded (of the
  10,668 asked over all 508: draft 0 · on review 0 · sent back 0 · accepted 0;
  each completed project «owes» 19 of its 21), none with a closing date, a task
  or a tracker. So the
  history is drawn as size and people, never as outcome — an outcome split or
  an owed ranking over completed projects is one bar of one colour.
  - **«Iteratsiyalar»**: a row per iteration, oldest first — its dates, its
    projects as one bar split completed · in work · stopped (the project status
    palette, `kaizenUtil.VIEW`), and the leaders who ran them. A row is a PICK
    (`pressed`): it narrows the page to that iteration and stays standing,
    because the card is counted over every filter BUT the iteration one
    (`pool`) — a pick must not empty its own card. On this view the filter
    panel therefore leaves the iteration section out: a chip appearing above
    the card would push the pressed row from under the finger.
  - **«Kim nechta loyiha olib bordi»**: brigadir · leader · shift (a grouping
    with nobody in it is not offered) against the iterations in scope — a cell
    the projects they ran in it, tinted by how many, empty where they ran none;
    a dot on a cell marks a project still in work (yellow) or in need of help
    (red) — never the whole cell, which read as «all 56 need help». Ranked by
    the total; twenty rows, then «show all». One iteration in scope: its lone
    cell is a bar. A row opens the list on the status holding MOST of its
    projects (`toList(patch, true)`), since a door from completed projects must
    not land on an empty «Jarayonda».
  - **The projects in work** keep the three pictures they had — which phase
    (each phase's bar in its own hue), who holds how many (leader · tracker ·
    shift, the bar split by phase, with how many need help), which artifacts
    are missing — under a «Jarayonda · N» caption, once there are TWO of them
    (one project is not a distribution: it is the yellow sliver and the red dot
    above). They stand right after the iterations while an iteration runs
    (`state` ≠ `ended`), last between iterations. A row opens the list narrowed
    to it.
- **One project** (`ProjectModal.jsx`): the leader and every reason, the dates,
  each phase with its accepted / asked count and the artifacts it still owes,
  the tasks as one split, the team, and the link into the Kaizen app.
- **Colour.** A project's KIND is its identity hue everywhere (Kaizen purple,
  production teal, Retail pink — `TYPE_COLOR`): its phase strip, its dot, its
  bar segment. A STATUS colour appears only where somebody must act: overdue
  red, needs attention yellow, ready green. «In work» and «not started» are
  plain ink — 34 of 55 projects painted yellow made a yellow page.
- **Two leaders in one field** (Retail writes names by hand, «A, B»): each is
  counted and filtered as a person of their own (`kaizenUtil.peopleOf`, every
  spelling split alike); a card draws the first one's face beside both names.
- The page was judged on 72 demo projects of a local Kaizen app, never on the
  live ones.
