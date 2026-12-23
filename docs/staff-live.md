# The live day on /staff

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## A live day's engine (`/api/staff-live`, `live_staff`, `verifix_live`)

What /staff reads a LIVE day through (from `live_day.LIVE_FROM` — see «/staff
reads TODAY live» below). It was built as a LAB page of its own, `/staff-live`
(2026-10-01 a read-only copy, from 2026-10-04 /staff's page over the live
source, «the only difference should be the source»), and that page was
**RETIRED on 2026-10-06** once /staff read its live days through the same
doors (the operator: «is it safe to remove it? If yes, remove it»). Gone with
it: `pages/StaffLive.jsx`, the nav row and its badge, the `staff-live` page key
(a stored matrix entry or a `page.view.staff-live` grant is now inert — nothing
reads it), `LIVE_STAFF_API`, and the look only that page had (the status strip,
the three figures, the freshness line and «Yangilash», a phone list, the
other-brigade hours list, the rules and the admin Diagnostics / raw Verifix
facts behind a row — about 320 `staffLive.*` strings). `/staff-live` redirects
to `/staff`, query string kept, so a Telegram card already sent still lands.
Everything below is the ENGINE, and it is what /staff's live days run on.

- **`routers/staff_live.py` is /api/staff's twin** — the same paths under
  `/api/staff-live`, the same shapes and the same rights per role (supervisor
  own unit, shift-manager shift ∩ plant, admin everything; `_native_can_approve`
  mirrors /staff: exchange → supervisor = the receiving supervisor, → task =
  admin / covering shift-manager, role change = admin / shift-manager; deletions
  need admin / shift-manager / the request grant; an admin's own filing is the
  approval). Its page gate is `require_page("staff")` (strict parity: /staff's
  own `_require_staff` also admits a «daily» grant — a /daily-only viewer is
  refused the live doors, a gap that predates the retirement), and a grant at
  "all" on staff or daily widens it as on /staff. **A top-manager READS the
  whole register** (every unit's documents and deletion requests,
  `_scope_docs` / `_scope_deletions`, 2026-11-04 — the file register always let
  them, by falling through to «everything»; the live one listed three roles and
  gave every other an empty tab) and decides nothing: every write door checks
  rights a top-manager does not hold. Their unit reads (`_visible`) stay closed,
  as on the file days.
- **`services/live_staff.py` is THE day** — the stored read folded into
  /staff's row shape, with every APPROVED document laid over it on every
  request. **Nothing is applied**: /staff writes a file-day document onto
  `attendance` and reverts it on cancel; the live day is re-read every minute,
  so an approve, un-post or delete writes the document and nothing else. Its
  tables — `live_documents`, `live_document_history`, `live_deletions`,
  `live_placements`, `live_day_closes` (`live_staff_events` is retired, kept
  unread) — reach the rest of the platform only through the close's copy
  (`live_projection`). Rows dated before `LIVE_FROM` are the lab page's test
  filings: they move no figure, /staff lists none of them, and only an admin's
  bell queue still offers them (see the bell bullet below).
- **Who may be exchanged or re-titled: a worker who CAME** (has a clock-in),
  still inside or already gone. A role change is for the whole day (/staff).
- **A people-exchange follows the clock** (the operator's own rule): the day
  splits at the move's time; right after a move the NAME stays with the sender
  and the receiver gets nameless additional hours; once the receiver's side is
  bigger, the name moves there and the sender keeps its hours as additional — a
  tie keeps it on the side reached first. Several moves (and a `return_time`) are
  a timeline of stints, the name to the unit with the most hours. Early arrival
  belongs to the first unit (/staff's `part1_eff`). **The day's hours are shared
  in PROPORTION to each stint's clock time** — not /staff's «last stint takes the
  rest»: at check-out «Отработано» (lunch deducted) replaces the clock, and
  letting the last stint absorb that flipped the name back at the moment of the
  check-out. The 2-hour floor (under 2 h on every side counts for nobody) is
  judged only once the worker has LEFT. A move timed in or after the minute the
  worker went out is refused at filing and void in the engine (the retrace
  bullet below).
- **The unit where the worker IS files the next move** (the operator's pick):
  `live_staff.where_at` is THE answer to «where is this worker at T». The
  exchange dialog lists the workers standing in the unit now — named rows and
  carried ones; the server checks the move's own time at filing, again at
  APPROVAL (409 `not_here`: a document approved since moved them), and refuses
  a change that would break an approved move (`broken_moves` before vs after:
  400 at filing / 409 `breaks` at approval; an un-post a later move depends on
  is 409 `depended_on`, and a bulk un-post goes newest approval first). A
  timed move's window runs from the earliest arrival here to the schedule's
  end (a time may be planned ahead of now, 2026-10-09 — below). **The dialog
  opens on a WHOLE-DAY move** (the operator, 2026-10-08,
  from the brigadirs' report that workers they had given away still counted on
  their загрузка): from 2026-10-04 to then a live day opened the time switch
  ON at NOW clamped into the window, i.e. at the CHECK-OUT once the workers had
  gone home, so a brigadir who pressed Save as on a file day filed a move at
  the exit minute — `_check_times` lets it through (17:01 is not after
  17:01:40), `person` splits the day there, the sender keeps the name and all
  but seconds of the hours, and the close copies exactly that into
  `attendance`. The 7 Oct export of Aripova Manzura's unit showed two such rows
  (`moved_out` at 17:01, 8.11 h). The switch now starts OFF on every day; a
  timed move is the switch, and the wheel opens at the earliest arrival. The
  live days from 6 Oct were REPORTED once into a deploy job's log for the
  operator's retrace — `deploy/diag_live_exchange.py` (TEMPORARY, read-only,
  every worker a pseudonym, never a name), a step of
  `.gitea/workflows/deploy.yaml`. Removed with its step on 2026-10-23: the
  retrace was done, and by then it printed ~29 MB per deploy.
  **The retrace (2026-10-08, the operator's «fix them on your own») found 17
  worker-days still counted on the sending brigadir, in two shapes, and fixed
  both.** (1) A move timed in the minute the worker clocked out (№21 and №23
  on 6 Oct, №70 on 7 Oct — a document carries minutes, the exit carries
  seconds, so «17:01» against 17:01:40 was forty seconds on the receiver):
  `person` now voids a move at or after the exit MINUTE once the worker has
  left (a move at the current minute of somebody still inside stands), and
  `_check_times` refuses it at filing (`>=` the exit minute). (2) A move timed
  BEFORE the worker's own clock-in (№31, №32, №46, №80, №75 — 14 worker-moves:
  a batch filed at 08:00 for workers arriving 08:01–08:10): the move's point
  sorted ahead of the clock-in's, its stint was empty and the sender kept the
  whole day; `person` now lands such a move AT the arrival — points are ordered
  by time, then by listing order, and at one instant only the LAST stands — so
  it reads exactly as a whole-day move, while `_check_times` still refuses only
  a time before EVERY picked worker's arrival. An engine change reaches a
  CLOSED copy only through a re-copy, so `services/live_exchange_repair_oct08.py`
  (TEMPORARY, `startup.repair_live_exchanges_oct08`, flag
  `live_exchange_repair_2026_10_08_v1`, inline at boot in both entrypoints)
  rewrote the three exit-minute documents to whole-day moves — each only while
  the stored read still proved every worker's move void — and re-copied every
  closed unit of 6 and 7 Oct through `live_projection.refresh`; its record is
  app setting `live_exchange_repair_2026_10_08`, DMed once to the operator
  (the `_dm` flag; a failed DM is re-sent at the next boot, never re-run).
  The task moves at the exit minute (№19, №35, №55 — «sent home» the minute
  the worker left) were left as filed. Delete the module, the startup
  function and both calls once the flag and its `_dm` flag read «done».
- **A return WITHOUT a transfer time, planned times, workers not yet in
  (2026-10-09, the operator's rulings asked one by one).** With «Ko'chirish
  vaqtini belgilash» OFF a document may still carry a return time: every
  worker in it is at the receiver (or on the task) from their OWN clock-in
  until the return, then back at the sender — the shape for several workers
  who came at different times (the operator's case: four of Raximova
  Kamola's arrivals, one return). Since the 8 Oct fix a transfer time before
  a worker's clock-in lands AT it, so one time at the earliest arrival moves
  everybody from their own arrival too; this shape says the same with no
  time to pick, and is the one the operator asked for. The receiver is then
  the FIRST unit, so the early-arrival minutes are its; the name goes to the
  bigger side as always (`person`: `whole_back` is the return point, added
  only once it has come and only for a worker who came before it;
  `whole_returned` makes the day a timeline — `moved`, the name by hours —
  while before the return the whole-day reading stands, a task pill
  included). A worker who clocked in AT OR AFTER the return is refused BY
  NAME (`_check_times`; file flow `_check_return_from_arrival`). A worker
  THIS unit already moves that day is refused only when the approved move
  overlaps — starts at or before the return, or is a whole-day one
  (`_own_moves`) — and the refusal NAMES it («№80 · 09:03–12:30 → Raximova
  Kamola … o'sha hujjatni tahrirlang»): the way to count such a worker from
  arrival is to un-post that document and edit it, not to file a second. A
  move of theirs after the return stands beside it (until 2026-10-09 any
  earlier move refused the shape with «bugun allaqachon ko'chirilgan —
  ko'chirish vaqtini ko'rsating», which named no document and said «today»
  on a past day). A worker who
  has NOT clocked in may be named in any exchange document (`_movers` no
  longer refuses them, the dialog offers every row standing here,
  `in_at` None on the document row) and counts from whenever they come.
  **One who comes AT OR AFTER the return was never moved by it** — the day
  opens at the sender (`_plan` drops such a whole-day move: C ≥ R, or not in
  while R has passed), and approving the document after they came is refused
  by name too (`_still_here`, 409 `late_arrival`). Until they come,
  `where_at` WALKS the day's documents for them (`_due_at`: the opening unit,
  then every move and return before T, in `person`'s order) and `is_here`
  answers that opening unit, so the receiver may name them next.
  **Transfer and return times may be AHEAD of now on every document** (the
  operator: «every time, transfer included»): a time at or after the `cut`
  stays out of the timeline (the 8 Oct rule already voided a move after the
  exit), so a planned move enters it the minute it comes; `where_at(T)`
  builds the day AS OF a future T, so a planned chain (A→B 14:00, B→C 15:00)
  is checked right; the row says «{t} da → {unit} (reja)» (`planned` on named
  and carried rows, while the worker is inside or out on a break); a worker
  who leaves before the time never moves. A time at or after a LEFT worker's
  exit minute is still refused; after a BREAK exit it is a planned move
  applied once they are back — and `where_at` reads any instant after a
  break's exit as the worker back (`Ctx.hold`), so filings, approvals and the
  un-post guard do not flip with the break. **A return is checked like a
  move**: `broken_moves` also asks where the worker stands at each document's
  return with that return left out (`return_holder`) — anywhere but where the
  document put them breaks it (an onward move past the lender's return is
  refused; the filer's own return is checked at filing and approval,
  `_return_elsewhere`). A planned move or return INTO a unit keeps its day
  open (`unit_day` `due_back`, read by `busy`). The wheel's far end is the schedule's end (or
  the exit), not now; a not-yet-arrived worker's window opens at their
  schedule's start. The card and the Jurnal print «…–12:00» for a return
  from each arrival (`_time_span`). **The Excel-era file flow has the same
  shape** (`staff._compute_split` `from_arrival`: T = the clock-in,
  `early_side` «away», `part2_eff`, the home slice `R–O`; a nameless leftover
  always carries its side's EFFECTIVE hours; `_check_return_from_arrival` at
  both doors, seating the times on a night unit's shift window as the live
  `_at` does (`_night_window`); `exchange_audit` treats such a document as a
  split and rebuilds with the same keys; that flow never
  checked a time against now, so «future» needs nothing there). Existing
  drafts are edited into and out of the shape like any field.
- **Arrivals come cell-less** and are placed on «Yacheykalar» (`LivePlacement`,
  a split with `hc_weight`); **the day close is refused while anybody is
  inside, on a break or still due** (incl. people standing here under another
  unit's name) and while a counted worker has no cell. Cross-shift moves land on
  the receiver's same-date day (/staff's rule, kept).
- **Notifications** (bell + Telegram, `live_*` templates, category approvals /
  day) reach only people who can open /staff — `live_staff.can_open`, which is
  `require_page("staff")` asked of a PROFILE: an admin, the role on the org chart's
  «Ilovalar», the page grant, or a capability carrying the page (approving documents or
  requests, editing or deleting attendance, reopening a day), with no personal
  deny.
- **A worker belongs to the brigadir (on /cells) of the cell their Verifix ORG
  UNIT's code names** — never the division (the parity check's finding) — and
  **only cells counted in the загрузка** (`cells.in_load`, from 2026-10-04, the
  operator): `_registry` takes no other cell, so a person in any other cell is on
  no unit's day and a unit with none has no live day.
- **The last read is STORED and a job keeps it fresh** (from 2026-10-04, the
  operator: «save the last download in the database, auto-refresh every
  minute»). `live_verifix_reads`: `dir` (divisions · jobs · working employees,
  re-read every `DIR_TTL` 10 min) and `day:YYYY-MM-DD` — every workload cell's
  people on one shift-day: per employee the trimmed report row and the marks,
  each stamped with the time its read STARTED (`emps[eid].at`), and an older
  read never overwrites a newer one. The job (`run_pass`, `staff-live-read`,
  every minute, both entrypoints, jobs-lock copy only) reads each shift's
  CURRENT shift-day every minute while the shift runs and `HOT_AFTER_MIN` (2 h)
  past its end, every 10 min after that until the next shift-day; the marks are
  read incrementally (`TRACKS_OVERLAP_MIN` back from the last read's end) and
  whole every `TRACKS_FULL_S` (15 min). An empty `employee_ids` filter means
  everyone, so no call is made for nobody. **A request reads the database**
  (/staff polls it every minute — a DB read, not a Verifix one) and Verifix
  itself only on `force` (/staff's «Qayta urinish» on a day that could not be
  read, and the close), for a day nobody stored yet, or when TODAY's read is
  older than the job's own pace for it plus `STALE_S` (3 min) — 4 min while
  the shift runs or ended under `HOT_AFTER_MIN` ago, 13 min after that
  (`verifix_live._hot` is THE pace rule, read by the job and the request
  alike), i.e. only when the job has STOPPED. Measured against 3 min alone, a
  finished shift-day (read every 10 min) went stale between passes and a
  viewer's minute poll waited ~12 s on Verifix (2026-10-07); a failed read keeps the
  stored one with the failure named (`read_error`), and for `ERROR_BACKOFF_S`
  (60 s) after a failed read of a day the requests serve the stored read
  instead of trying Verifix again (a Verifix outage had turned every viewer's
  poll into a Verifix call). `approvals/day` (the badge and day state) reads the
  STORED read only. **Consequence to know:** ~17 Verifix calls a minute (the
  timesheet in pages of 100 + the new marks), all day, whether or not anybody
  has the page open.
- **The clocks are the REPORT's** (2026-10-02, the operator: «/staff is
  correct, fix the live page») — `input_time` / `output_time` of «Отчёт по
  посещениям», which the parity check proved equal to the file's clock-in/out
  for 1,157 of 1,158 people (27.09). The raw marks (`track$list`) are EVERY
  terminal a person passes: on 01.10 the first mark of the day sat 8–20 min
  (up to 2 h) BEFORE the report's check-in for 70 of 71 people and the last
  mark 7–31 min AFTER its check-out for 68 of 71 — the gate before the door,
  the door before the gate. Until 2026-10-02 the page took the earliest and
  the latest mark, so every arrival printed early and every departure late
  (the operator: «wrong times are arriving through the API») while the hours,
  read off the time kinds, were right. A mark decides a clock only where the
  report has not answered yet (`in_src` / `out_src` ≠ "report" on the row).
  **Every mark carries a type** (the 01.10
  dump, 42,963 marks): «I» (door in), «O» (door out) or «C» — a CHECKPOINT,
  the gate, 11,361 of them, which sits 8–20 min before every «I» and 7–31 min
  after every «O» and says only that the person passed it (`CHECKPOINT`).
  Without a report check-in the arrival is the window's first «I» — never a
  C: sixteen people on 01.10 had nothing but gate taps and no report row (the
  file: did not come) and read «inside» / «no check-out» all day. Without a
  report check-out the last DIRECTED mark decides — an «O»/«T» is the
  departure, an «I» means inside UNLESS a gate C follows it (source "gate":
  the door «O» just before that «I» when there is one within 30 min, else the
  gate itself); a C after an «O» is the gate and moves nothing; else, once the
  shift is over, the latest mark of any type ≥ 30 min after the arrival and
  ≤ 12 h after the shift's end ("last_mark"). WHILE THE SHIFT RUNS only the
  DIRECTED marks after the report's check-out move it (the check-out is the
  LAST exit so far; a return shows in the marks first): the last of them an
  «O»/«T» = out again, at that mark; an «I» = back inside, the check-out
  dropped — but only while NO gate C follows that «I». **A gate C after an «I»
  is the way OUT** (on the way in the gate comes BEFORE the door), so that «I»
  was a door on the way home (corridor, locker room), not a return. Until
  2026-10-04 any «I» after the check-out (and before that any mark 30+ min
  after it) read as a return, and the 6712 packers Verifix showed out since
  18:04 / 18:17 read «inside» all evening. `diag.held` names why each «inside»
  row has no check-out (`back` = an entry after the report's · `no_report_out`
  = none in the report yet). ONCE THE SHIFT IS OVER the report's check-out is
  final: sixteen finished days read «no check-out» on 03.10 because the NEXT
  day's «I» (02.10 09:52) was taken as a return. A mark before the report's
  check-in is not this shift's: the previous night's exit was read as today's
  arrival. The report fills check-outs in LATE — last night's shift had none
  by noon on 2026-10-01 and the whole night read «inside · no check-out»
  until the fallbacks existed. Replayed on the 01.10 dump (03.10): 1,493 of
  1,495 file rows agree with the file to the minute; the two left are the API
  being newer than the Excel. `diag.in_sources` / `out_sources` count each
  source. (The payload still carries `diag` and, for admins, each row's `raw`
  facts; nothing on screen prints them since the lab page went.)
- **An exit before the shift's end is a BREAK, not a departure** («Tanaffusda»,
  the exit time printed after the arrival in the clock column, hours counted up
  to it): 12 people read
  «Ketgan» at 09:30 on 02.10 over a breakfast. It becomes «Ketgan», with its
  early-leave minutes, once the shift is over, and holds the day open like
  anybody inside.
- **The raw rows behind 01.10 were DMed once** (`verifix_api_dump_2026_10_01_v1`,
  03.10 09:35): every form the API user may read with every field, the day's
  report and marks for everybody, and a «Solishtirish» sheet putting the file,
  the report, the marks and the live reading side by side. The module and its
  one-shot were deleted once the file landed; the C / final-check-out rules
  above were made on it. Another such dump is a new module under a NEW key.
- Late = more than 5 min after the schedule start, early leave = more than 5
  min before its end — counted on the clocks AS PRINTED, whole minutes
  (Verifix's way: a check-in at 07:50:40 read «07:50 · 9 min early» against
  08:00 until 2026-10-04). Lateness is computed (`late`) and printed nowhere
  (the operator, 2026-10-05: «no one cares about late comers»). **No check-out
  is a status of its own (`no_out`), not «inside»**: still without an exit an
  hour after the shift's end. The arrival is KEPT — it is printed in the clock
  column («HH:MM-») and counts as came (the operator's call, 2026-10-01), although Verifix's own
  day view reads such a day «Не пришла» (it counts only in→out intervals;
  Sabirdjanova N., 30.09: one mark at 15:07). It carries no hours and holds the
  day close until the brigadir answers it (ruling 6, below). Hours = the
  «Отработано» kinds the parity check found (used when it matched ≥ 90% of
  ≥ 50 person-days), else the clock span; someone inside counts so far
  («hozirgacha» on /staff). A split row shares its hours by the clock.
- **A day closes BY HAND only**, in «Tasdiqlash» (the automatic close an hour
  after the last check-out is gone, 2026-10-04). The day's standing is `open`
  (somebody inside or on a break, or still due), `all_left` (somebody came,
  nobody is inside, nobody is due — a missing check-out does not hold it, it is
  named), `waiting` (nobody came) or `closed`; `close.closable` on the payload
  (`not live_staff.busy()`) is whether the close endpoint accepts it, and the
  client never re-derives the rule. On a day nobody has come to, anybody whose
  shift is still running counts as due (`still_due` on the row — a worker reads
  «absent» from the shift's first minute, and check-ins that reach the read late
  must not make a running day closable), so such a day closes only once its
  shift is over. **The brigadir is TOLD**: the first job pass that finds a
  unit's current shift-day `all_left` writes `live_all_left_notices` (unique per
  unit-day, committed before the message) and sends the notice to the unit's
  supervisor profile, with the missing check-outs and pending changes as lines
  of their own. **The NOTICE (not the close, not the bar) waits while anybody
  standing here has an unanswered no check-out** (`live_staff.unanswered_no_out`,
  2026-10-22): «no_out» is read MISSING_AFTER_MIN past the Verifix SCHEDULE's
  end, so overtime or a schedule ending too early read as gone — 15 people
  still at work fired «hammasi ketdi». It goes once they check out or the
  brigadir answers them in the close dialog. Only while the last exit is within `NOTICE_WINDOW_MIN` (3 h), so
  a deploy never tells a finished night; never for a day already closed; once
  per unit-day even if somebody comes back. Only a live day (from `LIVE_FROM`)
  is told, as `live_all_left_staff` — see the next section.
- **Hardening of 2026-10-05** (a fresh-eyes review, every fix approved one by
  one):
  - **A write never reads Verifix in the middle of itself.** `_ctx_for` (an
    approval's «does the move still hold», an un-post's dependants) reads
    `day_read(stored_only=True)`: no Verifix call, no commit, no rollback.
    `_read_day` / `_note_error` own the session's transaction, so a stale read
    there rolled the caller's pending changes back — an admin's own document
    filed during a Verifix outage answered 201 «approved» and did not exist.
  - **The closed-day guard checks the day BUILT** (`rd["day"]`), not the date
    sent: an empty date means today, and `_closed(None)` let it through
    (create, bulk delete, placement). Close / reopen refuse an empty date
    (400), the calendar bounds year and month (422), `approvals/day` with no
    date answers for the shift-day now, and a return time that is not a time,
    or comes without a transfer time, is refused (400) instead of filing a
    one-way move.
  - **A future date is refused** (`error: "future"`, 400 on writes): reading it
    stored an empty day that every unit's calendar then showed «open». The
    calendar counts a day only where the read stamped the unit (`units[m]` —
    its own read, or a job pass that read it; a v1 row's `all_at`, which then
    meant every unit) and only for a unit with workload cells.
  - **The minute job reads each day only for the shift whose day it is**, plus
    a shift opening within `LOOKAHEAD_H` (4 h — `_person`'s window, so early
    arrivals are not missed). It read every shift's people for every due day: a
    night that had not started every minute, a finished day shift every 10 min.
    So `all_at` is only the job's pacing stamp now: the job stamps `units[m]`
    for each unit it read (row `v` 2; upgrading a v1 row hands its `all_at` to
    every unit first), and **a unit's read time is the OLDEST `at` among its
    own people** (`_covered_at(data, unit, ids)` — each person carries the
    start of the read that last replaced them). A day-wide stamp showed a
    skipped unit as just read and swallowed its forced read. A person the last
    passes skipped gets their whole day's marks when the job reads them again.
  - **A forced read** keeps the job's 10-minute directory (it re-read the whole
    plant first), is ignored within `FORCE_MIN_S` (30 s) of the unit's last
    read, and only ONE read per (unit, day) runs at a time (`_unit_lock`). A
    request that finds one running is served the stored read at once when it
    already holds all the unit's people; otherwise it waits up to `WAIT_S`
    (60 s, holding no DB connection) and serves what that read stored — never
    a Verifix read of its own after waiting (wait + read would pass
    Cloudflare's 100 s). Still incomplete → `read_error`; nothing → `busy`.
  - **A direct delete of a worker the brigadir already asked to delete approves
    THAT request** instead of writing a second row; a replaced batch is
    rejected only within its own unit.
  - Two shared pieces /staff draws came out of it: the export dialog is in
    four languages and says where the file goes (download in a browser,
    Telegram inside it — the toast follows `exportXlsx`'s answer), and
    «Yaratish» (`CreateMenu`) is the `Button` template (38px, bold) with a real
    menu (arrows, Home/End, Escape, the disabled reason as text).
- **The doors outside the page** (2026-10-05, built so the page could replace
  /staff; they now serve /staff's live days):
  - **The bot's one-tap cards** (`approvals.py`): kinds `live_document` (code
    `lv`) and `live_batch` (`lb`) beside `hr_document` / `edit_batch` — the
    same renderers with « · Verifix» on the header line, the «Open panel» button
    onto `/staff?tab=requests` (with the day), `_broadcast` returning who it
    reached. Recipients: admins, the RECEIVING supervisor of an exchange and
    the documents / requests grantees over the unit — a non-admin only when
    `live_staff.can_open` admits one of their profiles (`_live_openers`). The
    tap runs the live router's own cores (`_approve` / `_reject` /
    `process_batch`), writes the register row under the web endpoint's key
    (`lab.live_document_approved` …) and `edit_admin_notices`; a structured 409
    from `_approve` (`not_here`, `breaks`, `doc_too_old`) is answered as an
    ALERT with the server's own sentence (`approvals.Refused`, cut at a word to
    Telegram's 200 chars) and the card keeps its buttons — never «already
    handled». A documents grantee who is neither admin nor receiver taps
    through `_grantee_caller`, so the card they were sent can be acted on (the
    /staff `hr` card still cannot — parity there is a separate change).
    **The decision reaches the documents grantees too** (the operator,
    2026-11-22, for Abdukarimov Sanjar): «tasdiqlandi» / «bekor qilindi» of an
    exchange or a role change goes, bell + DM, to every account holding
    «Ko'chirish so'rovlarini ko'rib chiqish» over either end
    (`_grantee_profiles` — `cap_recipients`, the card's rule; one profile per
    account, the first that opens /staff). The draft still reaches them as the
    card only. Who gets them is the grant, never a name in code: give or take
    it on the Permissions tab (at «Hammasi» to see every unit's requests).
    `staff_live.py`: `_notify` takes `dm_skip` (bell row kept, no DM — a card
    recipient is not DMed twice; the /staff `admin_dm=False` rule),
    `_notify_doc("created")` sends the card FIRST, and every decision path
    retires its card after `db.commit()` — `_retire` / `_forget` for documents,
    `_settle_batch_card` for a batch once NO row is pending (approved if any row
    is approved/undone, else rejected — the `list_documents` rule), including a
    replaced batch, a direct delete that answers a pending request, the
    single-request doors and the bot tap. `process_batch` is the ONE batch core
    (the HTTP doors and the `lb` tap).
  - **The bell's «Sizdan kutilmoqda» and the phone** (`notif_queue._live_docs`
    / `_live_batches`, keys `live_doc:<id>` / `live_batch:<uuid>` — the very
    subjects the live rows carry, so `_push_decisions` attaches buttons;
    `_live_open` is `permissions.page_allowed(db, payload, "staff")`, the very
    decision the doors' gate makes; a non-admin is offered only days from
    `LIVE_FROM`, while ADMINS still see the lab page's pre-floor test filings —
    no page lists those any more, and the bell's inline actions are where they
    can be settled; the stale rule on `doc.day`; actions on the live endpoints,
    approve with undo → cancel; links onto `/staff?tab=requests`). `KIND_ORDER` / `_RANK` and `notifMeta.QUEUE_KINDS`
    carry the two kinds right after their twins; `QueueItem` draws a neutral
    «Verifix» chip, `live_batch` asks like `edit_batch`. FOLD gained the nine
    live twins (`live_day_closed` … `live_record_deleted`) with four-language
    titles prefixed «Verifix ·»; `_COUNT_DISTINCT` the two day keys; the
    `open_units` chip stays `day_closed`'s own.
  - **The mark on every live-day message is «Verifix»** (2026-10-07, the
    operator: «Jonli» / «Онлайн» / «Live» named no place, so a notice did not
    say where the change was made). One Latin word in all four languages, on
    the 14 `live_*` bell / DM titles, the 9 FOLD titles, the cards'
    `live_mark`, the bell queue chip (`notif.q.live`, `notif.kind.live_*`) and
    the export's DM caption. Bell rows store the key, so rows already written
    render with it too; Telegram messages already sent keep «Jonli».
  - **The badge**: /staff's own (`/api/staff/documents/pending-count`) counts
    the live register's pending items from `LIVE_FROM` beside the file
    register's — one number on one nav row.

## /staff reads TODAY live (`live_day.LIVE_FROM`, from 2026-10-06)

The operator (2026-10-06): «can we turn current verifix edit page supports live
editing for today? … At the end of the shift, when everyone is left and
supervisor closed the day, the workload will be ready. There won't be any need
to manually press any button or download excel sheets.» Twenty questions were
asked one by one; `docs/plan-live-staff-today.md` is the record of every answer.
`/staff` reads its live days through the live page's doors and tables (see «A
live day's engine» above); that page, `/staff-live`, was kept beside it for an
afternoon and then retired (2026-10-06) — its route redirects to `/staff`.

- **`services/live_day.py` is THE floor** — `LIVE_FROM = 2026-10-06`, shift 1's
  day and shift 2's night of the 6th. It shipped as 2026-10-07 at 19:53 on the
  6th and was brought FORWARD the same evening (v4.253.1, the operator: «today's
  results are not appearing»): shift 2's night of the 6th opened at 20:00, after
  the deploy, so ruling 4 already made it live, and shift 1's day of the 6th had
  just ended — a file day holds nothing until the next morning's Davomat read,
  so switching a day being worked loses nothing. A leaf (`day_state` imports
  it), a constant with no override, never moved later. A day before it keeps the
  file flow exactly as filed; a day on or after it is a LIVE day for the whole
  plant.
- **The page picks its source PER DAY** — `pages/Staff.jsx`: `B` is the page's
  own API (`STAFF_API`, the file doors) and owns every remembered key and the
  unit list; `S = apiFor(selectedDate)` is the data source, and each tab and
  modal is wrapped in `<StaffApiProvider value={S}>` (the calendar is not — it
  merges the two calendars itself). `TODAY_STAFF_API`
  (`context/StaffApiContext.jsx`) is the live doors and cache with /staff's own
  keys — /staff's own table plus ONE status column (inside · break · left · no
  check-out · moved, ruling 3) and a day-off row on no list. The status cell is
  ONE line — a move's «→ unit · HH:MM» sits beside the status, and there is NO
  «N awaiting approval» chip on a row (the operator, 2026-10-07: the Requests
  tab's badge already counts them, and the chip made its row taller). Once a unit's own shift-day
  (`/api/staff-live/today`) is live, /staff opens on it and steps with
  `DayStepper` (max = that day); until then the page is exactly what it was.
  **With NO unit picked** — an admin or a shift-manager before they choose a
  brigadir — that endpoint cannot answer (it is 400 without a unit), so the day
  is the PLANT's own, which `/live-from` already named (`dayIso` in
  `Staff.jsx`, 2026-10-26): the page then reads the LIVE register, the
  stepper's ceiling and its «back to today» are that day, and picking a unit
  hands the day back to that unit's own. Before it the page fell back to the
  date it REMEMBERED, a file day for anybody who had not opened /staff since
  the switch, so the whole page — the Requests tab included — read the file
  register, whose newest rows predate the floor: a shift-manager with seven
  live drafts waiting was shown 05.10's approved ones under a badge counting
  seven, the drafts only as the notice line below.
  A worker nobody clocked prints Verifix's own day-cell mark in the clock column,
  exactly as the file did (`live_staff.day_mark` = `verifix_attendance._mark`:
  «X», a leave letter «О» / «Б» / «В» / «ОТ» …, «—» for a day off; a plain «X»
  waits until the worker's shift is over) — and the close copies the same mark.
  `GET /api/staff-live/live-from` serves the floor and the plant's date. The live
  router's page gate is `require_page("staff")`, and a grant at "all" on
  staff/daily widens it as on /staff. `/daily` reads a live day the
  same way (table, documents, close check) but keeps its own default date.
- **The close COPIES the day** (`services/live_projection.py`, ruling 1):
  `POST /api/staff-live/daily/close` — and `/api/staff/daily/close`, which
  hands a live day to it, so every door that closes a day reaches it — reads
  Verifix once more ONLY when it must (`verifix_live.close_fresh_s`, from
  2026-10-13): the shift-day the job is reading closes on the job's stored
  read while that is younger than the job's pace plus `STALE_S` (4 min while
  the shift runs or just ended, 13 min after) — the same line past which
  `day_read` calls a read «aged» — because the job re-copies a closed day
  whenever Verifix moves; and a close the stored read would REFUSE (somebody
  inside, due or without a check-out) reads Verifix once more (older than
  `CLOSE_FRESH_S`, 90 s) and judges the fresh read before saying no. A PAST
  shift-day, which no job reads any more, still reads past 90 s. The earlier
  90 s bar (2026-10-09) raced the job's own pass — ~30 s long and stamped
  with its START — so most closes of a running shift still read Verifix: 9.1 s
  median on the 13 Oct DM. A forced read takes the directory as it stands up
  to `DIR_FORCE_S` (`DIR_TTL` + `STALE_S`); at `DIR_TTL` it raced the job's
  directory pass too,
  then refuses while anybody is inside, on a break
  or due, while a counted worker has no cell, while somebody has no check-out
  the brigadir has not answered, or when Verifix is unreachable and the stored
  read is older than `CLOSE_READ_MAX_MIN` (15, ruling 14). Then `LiveDayClose`
  + `DayApproval` + the rows. The rows are the file's shape: «HH:MM - HH:MM
  (Явка)» for a whole day (the row's own hours in the bracket for a stint, a
  half or a brigadir's exit), «Отработано» hours at two decimals half up, the
  file's early/effective arithmetic, the absence mark of a day nobody clocked
  («X», a leave letter, «—» off), a split's `hc_weight` + `split_of`, a whole-day
  task move zeroed («X», 0), and a nameless hours-only row for what a move left
  here under another unit's name — in the worker's home cell on their own unit.
  `LiveProjection` records the digest, the `/workers` rewind rows and the
  «Ish grafigi» roster. **Consequence to know: nothing writes attendance for a
  live day until its brigadir closes it** — `build_metrics_list` already gated
  on the close, so the загрузка of an unclosed day was blank before too.
- **A copy is built from a read taken AFTER the unit-day's lock** (2026-11-06,
  the audit). `live_projection.write` used to build its rows from a `ctx` loaded
  before it waited for the lock; a second approval committed meanwhile was in the
  copy the lock holder wrote, and the older rows then went back over it — on a
  day the job no longer reads nothing repaired that. `_reread` (flush, expire,
  `live_staff.load` with the caller's own Verifix read) now runs right after
  `lock()`. `refresh` re-copies a day somebody else closed with
  `require_closed=True`, and the rare heal of a missing `DayApproval` takes the
  lock first and asks whether the close still exists — a reopen (`unproject`,
  same lock) that commits in between used to be undone for every page that
  reads the day as closed. `close_day` ends with a one-unit `_recopy`: an
  approval decided while the close was being built re-copied only the closed
  units it could see.
- **A decision on a live document or deletion request is serialised**
  (2026-11-06, the audit). Every door that decides or changes a document —
  approve, reject, un-post, delete, edit, the bulk door, the Telegram card —
  loads it `FOR UPDATE` (`_doc_or_404(lock=True)`; the deletion rows through
  `_one_request` / `process_batch` / `withdraw_batch`), so two decisions on one
  row queue and the second reads what the first wrote. Before it an approve and a
  reject both read `draft`, both committed, and the last write won — after the
  approval had re-copied the move into a closed day. The checks that read OTHER
  documents (`_still_here`, `_refuse_if_depended`) take a per-DAY advisory lock
  (`_day_lock`, held to the commit): exchanges A→B and A→C of one worker are two
  rows, approved by two people at once, and each saw the worker still in A. Order
  everywhere: document rows (id order) first, then days (day order) — two doors
  never wait on each other.
- **A «no check-out» answer belongs to the unit that gave it**: `exit` and
  `absent` refuse another unit's answer (403) as `clear` always did, unless the
  caller is an admin. A dialog opened before another brigade answered for a lent
  worker used to delete that answer, and the answer is per person, so the other
  unit's CLOSED day lost the worker's hours at its next re-copy.
- **An edited draft gets a fresh one-tap card** (`update_document`)- **An edited draft gets a fresh one-tap card** (`update_document`): the old
  card is retired («cancelled») and a new one sent, both on `tg_later` in that
  order — `edit_admin_notices` retires every notice of (kind, ref), so a card
  sent first would be retired on arrival. The old card's ✅ approved the
  document as it stood after the edit, not as the card read.
- **The copy follows Verifix until the unit's next shift-day opens**
  (ruling 13): the minute job (`verifix_live._notices`) re-copies every closed
  unit whose CURRENT shift-day it read, writing only when the digest moved; a
  decision on any document of a live day (approve, un-post, delete, a deletion
  request, the bot's card tap) re-copies the closed units of that day
  (`staff_live._recopy`). After the next shift opens the job stops reading the
  day, so its copy freezes. **A reopen deletes the copy and `DayApproval`**
  (`unproject`); `/api/staff/approvals/reopen` (/production, /idle-cell, the
  admin tab) hands a live day to the live reopen — which also lifts a
  `DayApproval` with no live close beside it (a file-flow close of a day the
  floor later reached). The other half-state heals itself: a live close with no
  `DayApproval` (a /staff-live close made before the floor reached the day) gets
  its `DayApproval` at the next re-copy (`live_projection.refresh`). The
  Jurnal's undo refuses a live day (`action_undo.LIVE_DAY`).
- **No check-out at the close** (ruling 6): `GET /api/staff-live/daily/close-check`
  is THE gate the dialog shows (`components/staff/LiveCloseCheck.jsx`,
  `useLiveCloseCheck`): the read's time, who keeps the day open, who has no
  cell, and everybody who came, has no exit and whose shift is over — each with
  an exit-time field (default: the schedule's end) and «Kelmagan».
  `POST /daily/clock-fix` stores the answer in `live_clock_fixes` (one per
  shift-day and worker, `clear` takes it back); `live_staff._fixed` lays it over
  Verifix's day on every read — the exit sets the hours to the clock span, «did
  not come» makes it an absence. `ConfirmDialog` gained `confirmDisabled` for
  this. Corrections otherwise come from Verifix only (ruling 7).
- **«Verifix'dan yangilash» re-reads a live day — past days too** (2026-10-07,
  the operator, over a worker Verifix had standing in the wrong unit's cell:
  «we need an update from Verifix button for the past days also»). The job
  stops reading a shift-day once the next one opens, so a past day kept its
  last read (the close dialog said «07:49») however Verifix changed after it.
  Two doors, both a person's press: the close dialog's button (`GET
  /daily/close-check?force=true`, then the table and calendar re-read what it
  stored) and the Workers tab's header on a live day (`GET
  /attendance?force=true`, beside «Verifix · HH:MM» — «DD.MM HH:MM» once the
  read is not the day's own date). A press is `day_read(force=True,
  fresh_dir=True)`: the unit read whole, AND the directory (who stands in which
  cell) re-read when older than `DIR_PRESS_S` (120 s) — a unit's day follows
  the CURRENT directory, on a past day too, so a worker corrected to another
  cell in Verifix leaves this unit's day (and joins their own) on the press, not
  up to `DIR_TTL` later. One directory read at a time (`_dir_lock`; a second
  caller serves the stored one). **Not on a CLOSED past day**: its copy froze
  when the next shift opened (ruling 13), so the server ignores the force there
  and the button is not drawn — reopening the day is the way to read it again.
  Each no-check-out row in the dialog names the cell Verifix stands the worker
  in and their schedule (`cell`, `schedule` on `_no_checkout`), and the list
  ends with the way out: correct the worker's department in Verifix, then press
  the button. The close itself still reads `force` without `fresh_dir`.
- **One truth per live day.** `day_state.pending_counts` / `confirmed_pairs`
  count live drafts and pending deletions from the floor, so a closed live day
  is «closed» until they are decided and then «confirmed» (ruling 11 — pending
  requests never block the close). The /staff calendar merges the file calendar
  (days before the floor) with the live one; the requests tab follows the day's
  source and names the OTHER register's still-pending requests with a way there
  (`OlderRequestsLine`, both directions: a live day names the file register's
  and opens a FILE day, a file day — one stepped back to — names the live
  register's and opens a live day); the sidebar badge counts both registers.
  /staff never lists a live draft or deletion dated before the floor, and the
  bell queue offers one to admins only (those are the retired lab page's test
  filings and move no figure; the rows are kept).
- **Notices** (ruling 18): from the floor the live notices reach whoever can
  open /staff (`live_staff.can_open`). New keys: `live_list_open` («your list is live», once at the day's
  first clock-in — never to a unit whose people have all left by the first pass
  that sees the day: it is told only «everybody left»), `live_all_left_staff` (everybody left, naming who has no
  check-out and saying when nobody typed «Bugungi fakt», ruling 20),
  `live_day_still_open` (to the brigadir and the shift manager when the next
  shift opens on an unclosed day, within `REMIND_WINDOW_MIN`), and
  `live_shift_summary` (ONE line per shift to the admins at that moment —
  their per-unit «day closed» DMs are bell-only on a live day). Once-only via
  `live_day_notices`. A day before the floor is told nothing (the minute job's
  notices start at `live_day.is_live`).
- **The admin «Davomat» tab refuses a live day** (`attendance_batch._parse_write_date`,
  ruling 16; the legacy per-supervisor upload too) — an admin corrects a live
  day by reopening it and acting on /staff. The cleanup tool deletes a live
  day's close and copy with it. The «Verifix data uploaded» DM therefore no
  longer happens for live days.
- **Readers of the file that moved**: «Ish grafigi» / T11 read a live day's
  roster off its copy (`kelish._live_rosters` — so a day counts there once
  closed); `/workers`' original-brigadir rewind reads the copy's `original`
  rows (`exchange_rewind`); each stored read entry now carries the cell it was
  read in (`emps[eid].c`). The live card links, the bell queue and the
  notification links open /staff for a live day.
- Not changed: the typed «Bugungi fakt» people and SAP minutes (ruling 20);
  ШТАТКА on /production, /live and the Overview trend read the copy, i.e.
  after the close (ruling 19); the whole-cell per-day routing of the Davomat
  tab is gone with it (ruling 17).

## A brigadir closes a day only from the shift's clock (`close_window`, 2026-10-22)

The operator's rule: a SUPERVISOR may close an **S1 day only from 12:00** and
an **S2 day only from 23:00**, on the date the shift-day is filed under. Before
it, the close is refused — on top of every live check (nobody inside / on a
break / due, every check-out answered, every worker in a cell), never instead
of one. `services/close_window.py` is THE definition.

- **Who.** Supervisors only. An admin closing for a unit is never held
  (`close_window.lock` answers None for any other role).
- **Which moment.** The first time the clock comes round at or after the
  shift's START (`cell_hours.defaults`, the frame `day_frame` names the day
  by): S1 08:00 → D 12:00, S2 20:00 → D 23:00. A clock earlier than the start
  is the next morning (D+1). A past day is long open; a unit with no shift is
  shift 1.
- **Where it is set.** «Smena vaqtlari» (`/panel/shifttimes`), card
  1b — two `AppSetting` rows `day_close_after_shift_1/2` ("HH:MM"), written by
  `PUT /api/cell-hours/close-after` (`admin.cell_hours.manage`). A missing row
  reads as the fallback 12:00 / 23:00, so nothing is seeded. Unlike the cell
  hours on the same tab, this one IS enforced.
- **Where it bites.** `staff_live.close_day` refuses with 409 «Kunni soat
  12:00 dan keyin yopish mumkin.» BEFORE any Verifix read (logged as
  `blocked=close_time`). `close_lock` ({close_from, opens_at, opens_on,
  opens_in_s}, null when open) rides on `GET /api/staff/approvals/day`,
  `GET /api/staff-live/approvals/day` and the close check, which also sets
  `closable=false` — so /daily greys both «Kunni yopish» buttons with the note
  under the big one (re-asked at `opens_in_s`, the server's count, never the
  browser clock), and the /staff calendar's dialog names the time and keeps
  its confirm unarmed. The words: `utils/closeLock.js`.
- **The «everybody left» DM** still goes the moment the last person leaves;
  before the clock it is `live_all_left_staff_early`, whose last line says
  from when the day can be closed (`close_from`).

## The platform closes a day itself (`close_window.AUTO_AT`, 2026-11-21)

The operator, 2026-11-21: «from 22 Nov the day closes automatically — S1 of 21.11
at 10:00, S2 of 21.11 at 19:00.» **Shift-day D closes on D+1: S1 at 10:00, S2 at
19:00 (Tashkent), for every shift-day from `AUTO_FROM` = 21.11 on.** This is the
one exception to «A day closes BY HAND only» above; the manual close and its
12:00 / 23:00 lock (`close_window.lock`) are unchanged.

- **On a Friday an S2 day closes at 21:00** (the operator, Friday 2026-11-27:
  «On Fridays for 2nd shift units the day should be closed at 9PM not 7PM …
  today Thursday's day will be automatically closed. That Thursday should be
  closed at 9pm on Friday»). Judged by the CLOSING date: S2 shift-day D with
  D+1 a Friday closes at D+1 21:00 (`close_window.AUTO_AT_FRI_S2`,
  `close_window.auto_at` is THE moment). S1, and S2 on every other day, keep
  10:00 / 19:00. That same evening the 19:00 close of 26.11 was taken back for
  S2 (`startup.reopen_s2_nov26`, docs/data-fixes.md).

- **The Almaty plant closes at 19:00 the next day** (the operator, Monday
  2026-12-07: «The Almaty plant's shift is from 5PM to 2AM. Save this. The
  shift belongs to the day it started. For the auto closure should be at 7PM
  next shift. Like today is 7th Dec. Today on 7PM (19:00) last shift (day)
  should be closed»). **Almaty works 17:00 → 02:00**, filed under the date it
  STARTED: its unit stays shift 1, whose live frame (08:00 → 08:00,
  `verifix_live.day_frame`) holds that whole night under its start date, so
  nothing in the day engine moved. Its shift-day D closes at **D+1 19:00**,
  two hours into the next shift, every day of the week (the Friday 21:00 rule
  is shift 2's) — `close_window.AUTO_AT_PLANT` `{"Almaty": "19:00"}`, keyed by
  `factories.code` like `leader_ai.PLANT_CLOCK`, read per pass by
  `close_window.plant_of` and winning over the shift's clock. The old 10:00
  clock had already closed 6.12 that morning; `startup.reopen_almaty_dec06`
  took that back (docs/data-fixes.md).
  - **Not moved with it**: the brigadir's own close still opens at shift 1's
    12:00 on D (`close_window.lock`); the minute job reads the night at its
    cool pace (`COOL_S`, 10 min) after 22:00, as shift 1 has ended by its
    frame; and the hours are NOT on «Smena vaqtlari» — a 17:00–02:00 cell clock
    would time Almaty's containers from 17:00 while the flow's split for a
    shift-1 brigadir stops at hour 20 (`container_flow.shift_end_hours`), so
    setting it waits on the operator.

- **One job, no new schedule.** `staff_live.auto_close_due` runs at the end of
  the minute pass (`verifix_live._pass`). It looks at the last 3 days (a stopped
  job catches up), skips units a brigadir already closed, and judges each
  unit-day ONCE (`live_day_notices` kind `auto_close`) — so a day an admin
  REOPENS stays open. **The marker is written IN the close itself and by every
  reopen** (2026-11-27 — until then a successful automatic close wrote none, so
  a reopened day was closed again by the next minute's pass: Raximova Kamola's
  26.11). `AUTO_FROM` / `AUTO_AT` are ONE pair of constants in
  `services/close_window.py`, no setting and no browser twin.
- **It closes anyway** (the operator's ruling: «close it anyway and warn»):
  somebody still inside, a missing check-out answer, a worker with no cell do
  NOT hold it. It reads the STORED day, never Verifix (a pass of ~100 forced
  7–11 s reads would starve the minute job), writes `LiveDayClose` as «System»
  and copies the day (`live_projection.close`). A unit nobody came to is not
  closed (judged and marked); a day with no stored read at all is marked too.
- **Warned:** `live_day_auto_closed` (clean, admins on the bell only) or
  `live_day_auto_closed_warn` (counts of no-exit / still-inside / no-cell and up
  to ten names) to the unit's brigadir, its shift manager(s) and every admin.
  The register row is the ordinary «day closed» with closer «System».
- **Not built:** a forced fresh Verifix read before the automatic close; a
  per-shift setting for the two clocks; a worker still shown inside keeps the
  hours the stored read gave them.

## A close APPROVES the day's draft documents as «System» (`_settle_drafts_at_close`, 2026-12-02)

The operator, 2026-12-02, after Abdukarimov Sanjar's transfer of two workers to
Chak-chak (1 Dec) came back «❌ Rad etildi — Abdukarimov Sanjar» although nobody
had pressed reject: «if nobody approves by the end of the deadline it approves
by the system, the rejection will be only by clicking.»

**The deadline is the day's close** — a person's (`close_day`: /staff, Kunlik,
an admin on a brigadir's behalf) or the platform's (`_auto_close_one`, S1 D+1
10:00, S2 D+1 19:00 / 21:00 before a Friday). A document has no clock of its
own. Every draft (`people_exchange`, `role_change`) of THAT unit-day still
waiting then is **approved by «System»** (telegram id 0), whoever closed the
day — never the closer's name, so nobody reads as having decided a document
they never opened.

- **Through `_approve`, the same checks as a tap**: the workers still stand
  where the move takes them from (`not_here`, `late_arrival`), it breaks no
  approved move (`breaks`), the day is within `STALE_APPROVE_DAYS`. Drafts are
  taken in id order and each flushed, so the next one's checks see it posted.
- **A draft those checks REFUSE is the one rejection left** — it cannot be
  posted by anybody, and a draft may not outlive the close (it keeps the day
  from being confirmed). Rejected by «System» with the refusal's sentence in
  its history (`detail.reason`, `at_close`) and the journal row.
- **Inside the close's own transaction**, so the day is confirmed the moment it
  closes. The drafts are locked (`FOR UPDATE`), then the day (`_day_lock`) —
  the order a tapped approval takes — so a tap in the same second either lands
  first or finds the document decided.
- **After the commit** (`_tell_drafts_settled`), per document what a tap does:
  a Jurnal row as «System» (`lab.live_document_approved` / `…_rejected`,
  details naming `closed_by`), the approval notice to both units and the
  documents grantees (`_notify_doc("approved")`) or the filer's rejection
  notice, the one-tap cards retired «✅ · System». Then `_recopy` of EVERY
  closed unit of the day: a posted transfer moves hours into the receiving
  unit too, which may have closed already, and the close's own copy was built
  before the approval.
- **Not covered**: pending DELETION requests (`live_deletions`) still hold a
  closed day back. Drafts the 26 Nov – 2 Dec rule rejected stay rejected; an
  admin reopens the day and the transfer is filed again.

**History.** From 2026-11-26 to 2026-12-02 the close REJECTED every draft in
the closer's name (`_reject_drafts_at_close`, Burkhon Nurmurodov's v4.671.0;
the operator then: «If it's not approved by the closure, the document should be
marked as rejected by the one who closed the day», after Niyozov Izzatilla's
25.11 sat ⏳ on /zagruzka behind draft transfer #2350 to Yogmirov Feruz).


## A unit's cells NOT counted in the загрузка are on its /staff list too (`live_staff.load(with_off)`, 2026-11-24)

The operator, after Verifix's Almaty plant listed 17 working people and /staff
7: «show the all workers of the unit even they're not on the workload. Because
the supervisor might use one of these workers to job which is counted on
workload (creating role change document for a day)». The read behind it (8
minutes old, so not a sync behind Verifix): 17 = 7 in 6866 · 8898 · 9888 + 4 in
6668 (the cold room, «Zagruzka hisoblanadi» off) + 6 on «Алмата Фабрика»
itself: the unit's brigadir Karimov Islombek and five people Verifix puts in
no cell. Those five stay off every page until HR places them in a cell.

**…and the people on the unit's own division, in no cell (the same day, the
operator: «List them anyway»).** `verifix_live._floor`: a division right
above ONE unit's cells (counted or not) and itself no cell of ours is that
unit's own division; the people Verifix puts on it are listed exactly like an
off-load cell's people (`_listed_only` joins the two), with no cell in
«Yacheyka». Never a brigadir: anyone a unit is tied to
(`managers.vfx_employee_id`) or on a brigadir's job is left out, so Uchtepa's
workshop divisions — each holding only its brigadir on 2026-11-24 — add
nobody, and a workshop over two units' cells («Цех - 4») is nobody's floor.
The directory read now keeps each division's `parent` (the stored «dir» read
gains it at its next 10-minute read). Put to counted work, such a person is
placed into a counted cell like an arrival; the external API's live answer
lists nobody under no cell.

- **Listed, counted nowhere.** `verifix_live._off_cells` is `_registry`'s other
  half (live cells with `in_load` off); the minute job and a unit's own read
  read their people too. The page's own reads — GET `/attendance`, `_build`
  (filing, editing, placements, deletion requests) and `_ctx_for` (approval
  checks) — load with `with_off=True`: those people are rows with
  `off_load: true` and their own cell's code in «Yacheyka». The
  «Загрузкада ҳисобланган» card skips them (`isZagruzkaCalcRole`), the
  placement panel marks them «not counted», and the day's `counts`, `busy`,
  `unplaced`, `unanswered_no_out` and `last_exit` leave them out — the close,
  its missing-check-out questions and «everybody left» never wait on them.
- **Put to counted work, counted like anybody.** An approved role change or
  move naming them, or a placement on their own unit, makes them the unit's
  in EVERY read (`load` puts them into `homes`): counted by title, copied into
  `attendance` by the close, on «Davomat» and /workers. Their row then has no
  cell, so the close names them until the brigadir places them into a counted
  cell (a placement never names an off-load cell: `valid` skips the codes of
  `off_load` rows).
- **Every other reader is unchanged**: the close and its copy
  (`live_projection`), «everybody left», «Davomat» on «Smena hisoboti»
  (`unit_people`), /workers' live day, the external API and «Xodim kartasi»
  load without `with_off` and read exactly the day they read before. The
  page lists such a worker only once the read holds them (`e in store`): a
  past day read before 2026-11-24 never read them, and would print them all
  «Келмаган».
- The minute job reads more people: on 2026-11-24 the plant's off-load cells
  held ~550 working people beside the ~1,600 in counted ones. «Oshxona»
  (`kitchen`), which lays the stored read over its own report, simply finds
  fresher marks for them.
- Tests: `tests/test_live_off_load.py`.

## A unit's incoming transfers can be confirmed by ANOTHER brigadir (`exchange_approver`, 2026-12-04)

The operator, 2026-12-04, about Suvonov Elshod, who confirms the workers moved
into his unit: «take out this permission and give to Abdukarimov Sanjar».

A brigadir's right to confirm a move INTO his unit was his ROLE's
(`_native_can_approve` here, `staff._native_can_approve_doc` on file days) — no
grant to untick. So a unit can now hand that right to another unit's brigadir:
ONE `app_settings` row, `exchange_approver_units`, `{"<receiving unit id>":
<approving unit id>}` (`services/exchange_approver.py`; unit ids, so a rename
moves nothing). For a handed-over unit:

- **The receiving brigadir LOSES it** — no «Tasdiqlash» on the row, no Telegram
  card, and the server refuses his tap (both native checks and the «own» reach
  of the documents grant ask `approver_unit`, never the target itself). He still
  SEES the transfer in his list and hears its decision; he can still reject one
  he filed himself, as any creator can.
- **The named brigadir GETS it** — the card (`approvals._exchange_supervisor_recipients`),
  the tap on it (`_caller_for_doc`), the draft's bell, and the transfers into
  the handed-over unit in his requests list (`handed_in` in both `_scope_*`).
- The page reads `approver_manager_id` on each document (served beside
  `target_manager_id`, read at most once a minute — `approver_of`); a tab from
  before falls back to `target_manager_id`, and the server's refusal stands.
- Admins, shift-managers' own rules, the «Ko'chirish so'rovlarini ko'rib
  chiqish» grant and the close's «System» approval are unchanged.

First and only entry: Suvonov Elshod's unit → Abdukarimov Sanjar's, written once
by `startup.exchange_approver_suvonov` (flag
`oneshot:exchange_approver_suvonov_to_abdukarimov_dec04`; each name must fold to
ONE unit, else nothing is handed over and the admins' DM says why). There is no
screen for it yet: another hand-over, or giving it back, is
`exchange_approver.set_delegate(db, unit, other_unit_or_None)`.

## A brigadir with a unit on each shift switches between them (`X-Acting-Unit`, 2026-12-18)

The operator, on Artikova Masuda (two units, one per shift, one person — her
Verifix is not split by shift; `docs/data-fixes.md`, «Artikova Masuda's shift
split from 17 Dec»): «Add the switch on /staff», so she closes and fixes her
shift-2 unit's days herself. A supervisor's login is pinned to ONE unit.

- **The switch**: «Smena 1 / Smena 2» (a `SegmentedToggle`) beside /staff's
  tabs, shown only to a supervisor whose unit has TWINS — the live units of the
  same person (folded name) on the same plant (`services/unit_twins`, the
  rule «Zagruzka fayli» already switches by). Asked from
  `GET /api/staff-live/twins` (`units` empty for everybody else); the pick is
  remembered per browser (`staff_twin_unit`).
- **How every door follows it**: the pick rides on EVERY `/api/staff-live/…`
  request as the header `X-Acting-Unit` (`utils/actingUnit.js`, added in
  `utils/api.js`), set during the page's render so no child asks before it is
  in place, and cleared when the page leaves — only /staff and «Kunlik» carry it.
  `routers/staff_live._page` turns the caller into that unit for the request
  (`role_id` = the twin, `acting_for` = her own) — only for a supervisor and
  only for her twin, anything else 403. So reads, documents, the close, the
  clock fix and the placement all answer as for a brigadir signed in to that
  unit, whether a component sends `manager_id` or not; the page's own unit
  (`ownUnit`) stands in for her login's unit everywhere (cache keys, «can
  edit», the calendar). The close dialog's ojidaniya note
  (`/api/idle-cell/day-summary`) accepts her twin too.
- **Notices** (the same day, on the operator's «route notices to her»): no
  account holds the twin unit's profile (`supervisor:<twin>`), so a notice
  addressed to it reached nobody but the admins. `identity.notice_holders` —
  the holders, or for an unheld brigadir profile the holders of its twins —
  now decides who a notice reaches in `staff.notify_profile`,
  `staff._notify_all_parties`, `staff_live._notify`, the concerns fan-out and
  the bot's leader-proof / appeal cards (who gets them and who may press their
  buttons). Sign-in, passwords and every «who IS this profile» question keep
  `profile_holders`. The bell row stays the twin profile's, so it is in her
  Telegram, not in her in-app bell.
- **«Kunlik» has the same switch since 2026-12-22** (the operator: «make the
  daily page for Artikova Masuda for two shifts»): `hooks/useTwinUnit.js` is the
  pick and the header for both pages — one remembered pick. On her other unit
  `/daily` reads the day state, closes, reopens and lists documents through
  `/api/staff-live`; the загрузка block, the ojidaniya donut and the workers
  table follow the unit by its id. A day before `LIVE_FROM` offers no close.
- **A transfer names WHICH of her units it goes to since 2026-12-23** (the
  operator: «Add the shift»): the receiver list of the transfer form and the
  «→ name» on a request (/staff, «Kunlik») print «Artikova Masuda · 1-smena» /
  «· 2-smena» (`unit_twins.shift_labels`, read when shown — the payload keeps
  the bare name). `tl` spells the name without the tag and says the shift in the
  reader's language («Артикова Масуда · 2-я смена», `splitUnitTag`), on every page
  that prints the label. Two rows of one name had sent №3574 to the wrong shift
  (`docs/data-fixes.md`). A brigadir with one unit reads as before.
- **Not covered**: the file-source doors (`/api/staff`, days before
  `LIVE_FROM`) are not switched — the twin unit has no file days.

