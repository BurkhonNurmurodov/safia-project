## The Hub task sync — phase 1, the connection (`/panel/hub`, 2026-12-08)

Safia's «Пищевая безопасность и Халяль» Hub (the Quality Control department's
food-safety and Halal workspace, built by @Камрон's team) and the IMS are to
hold the SAME tasks: either app creates, edits, closes, archives or deletes
one and the other follows. The two teams agreed the contract on 2026-12-08 —
version 4; version 5 (the same day) only names the Hub's host,
`safiya-directors-hub.safiadkk06.chatgpt.site`. Kept word for word in
`docs/plan-hub-sync-contract.md`. The IMS is
its «Partner app».

**The operator's rulings, which every later phase keeps:**

- **Two equal masters with event sync.** Never «the Hub owns, the IMS shows».
- **Every push waits for the other side's saved receipt** — a change is
  delivered only on a `200` sent AFTER it is saved, and a task's next event
  goes only after it.
- **Files are stored in the Hub; the IMS may keep its own copy** (fetched in
  the background, never while answering an event; deleted on `file.removed`).
- **People are matched by NAME** (the Verifix id was refused by the Hub), each
  app sending the other's spelling from its `GET /directory`.
- **The tasks page is ADMIN-ONLY at first; admins grant it to others** (the
  operator, 2026-12-08: «you'll build the page for admins and the admins will
  grant the permissions»). The page is a later phase.

**Phase 1 (built here) is the connection only** — no Hub task is stored yet.

- **`services/hub_sync.py` is THE connection**: `config`, `save`, `rotate`,
  `key_matches`, `note_call`, `directory`, `match_key`, `run_test`.
  `routers/hub_sync.py` holds both doors.
- **Key A — the Hub calls US with it — is the Hub's `PARTNER_SYNC_KEY_OUT`
  (2026-12-10).** The Hub team issued both keys, and the operator chose to take
  theirs: key A is PASTED on the card beside key B, in the «Hub tomoni» form,
  one save (`save(key_in=…)`, checked by `typed_key` — 24–300 printable
  characters, no spaces), SEALED in `app_settings` (`hub_key_in`), shown on the
  card, never logged (its length is). The card's own key generation and its
  rotation buttons (a next key beside the current, «Yangisiga o'tish») were
  removed the same day; a successor left in `hub_key_in_next` still opens until
  the next save drops it. **No overlap on a change**: a new key A replaces the
  old at once, and the Hub's calls with the other key get `401` until it
  switches — its retries carry them.
- **Key B — the Hub issued it for OUR calls.** Pasted on the card, cleaned
  like the Tasker token (`tasker.clean_token` / `token_problem`), sealed
  (`hub_key_out`), shown. The action register records that it changed and its
  length — never the value.
- **The Hub's address** (`hub_base`, `norm_base`): https only, a public host
  (never localhost, `.local`, or a private / loopback IP literal), no
  user / query / fragment, and the contract's fixed path
  `/hub/api/partner-sync/v1` — the host alone may be pasted. Redirects are not
  followed: the address decides where key B goes. A change clears the test.
- **The test** calls the Hub's `GET /directory` with key B (20 s) and keeps
  the answer (`hub_last_test`): the people and departments counted, or the
  named failure (`no_base`, `no_key`, `unreadable`, `unauthorized`,
  `not_found`, `rate_limited`, `redirect`, `status`, `shape`, `network`,
  `timeout`).
- **What the Hub calls: `/api/ext/hub-sync/v1`** (`OUR_PATH`). Under
  `/api/ext/`, so no Telegram session is involved. `Authorization: Bearer
  <key A>`, compared in constant time against the current AND the next key;
  **it fails closed** — nothing stored, a seal that no longer opens, or nothing
  presented never matches. Every refusal is the contract's
  `{"error": {"code", "message"}}`, never FastAPI's `{"detail"}`. No throttle:
  key A is at least 24 characters the Hub generated, and the contract's `429` would need `Retry-After`.
  An accepted call is remembered for the card (`hub_last_in`, at most one
  write a minute per path); a refused one writes nothing.
  - `GET /directory` — **REAL**: every admin, top-manager, shift-manager,
    live unit's brigadir and leader not ended, once each (a person on several
    profiles is listed under the most senior), spelled as the IMS stores them —
    the canonical LATIN name — with their plant as `department` (its Russian
    name) and a Russian role title; `departments` = the live plants. Guests
    are not listed. **`match_key` (exact, case and repeated spaces ignored) is
    the ONE fold** an incoming name will be matched with — change the list and
    the matching together.
  - `GET /tasks`, `GET /tasks/{id}`, `POST /events` — **real since phase 2**
    (below); until then `[]`, `404` and `503 not_ready`.
- **The card «Hub»** (`/panel/hub`, `pages/admin/HubSettings.jsx`, words in
  `hubText.js`): «Bizning tomon» — our address (this origin +
  `OUR_PATH`) with a copy button, and the Hub's last call (a dot: green once
  it has called); «Hub tomoni» — its address, then key A and key B side by
  side, labelled by the Hub's own names (`PARTNER_SYNC_KEY_OUT · Hub → IMS`,
  `PARTNER_SYNC_KEY_IN · IMS → Hub`), one save; «Ulanish testi». An admin or the
  tab's grant (`admin.tab.hub`, in `capabilities.ADMIN_TABS`).

## The Hub task sync — phase 2, receiving (2026-12-08)

**What the Hub sends is SAVED and answered by the contract** — the receiving
half of the sync engine. The sending half (the outbox sender) comes with the
admin-only tasks page: until a person can change a task here, the IMS has
nothing of its own to send; its outbox table comes with it.

- **The tables** (`models.py`, created by `create_all`): `hub_tasks` (one row
  per task; our id `str(id)` is the contract's `ids.partner`, `hub_id` the
  Hub's), `hub_comments`, `hub_files` (FileMeta only — the bytes are the
  Hub's; a removed file keeps its row with `removed_at`, so it is never added
  back), `hub_decisions` (HACCP), `hub_history` (every applied change with its
  origin: `hub` or `pull`), `hub_markers` (tasks deleted HERE — none yet),
  `hub_seen_events` (each `eventId`, ≥ 30 days). Every id (comment, file,
  decision, `eventId`) is kept AS RECEIVED — checked to be a UUID, never
  re-spelt, because both sides match ids by their spelling.
- **A task is kept in the contract's own form**: `fields` = every field by its
  `fieldUpdatedAt` key (`haccp.result` dotted, plus `decision`, `haccp.round`,
  `recurrenceOf`), `fat` = its `fieldUpdatedAt` — the WIRE strings as received,
  compared as datetimes, sent back unchanged. `haccp` goes OUT nested; IN, a
  nested `haccp: {…}` and dotted keys both read (the contract shows nested in
  the Task object and dotted keys in `changes` — not yet confirmed which the
  Hub sends).
- **`services/hub_rules.py` is THE rule book, with no database**
  (`tests/test_hub_rules.py`): field checks, «latest change wins» per key
  (later wins, an EQUAL time goes to the Hub's value — we are the Partner),
  the decision carried by `done` / `revision` / `rejected` and cleared on
  leaving `done` / `rejected`, the «Результат: …» comment (id = `eventId`)
  and a HACCP decision added even when their status loses, `haccp.round` only
  grows, comments / files / decisions merged by UUID, `merge_full` for a whole
  task (strict for `task.created`, skip-and-report for the pull).
- **`services/hub_engine.py` saves**: `receive` — the envelope and data
  checked first (`400 invalid_event`), then the `eventId` (a repeat is
  `200 duplicate:true` with its `localId`, a `task.deleted` retry included),
  the task found by our id, else the Hub's, ROW-LOCKED, `410 task_deleted`
  when deleted here (a marker) or in the Hub, `404 task_unknown` otherwise
  (a `task.created` makes it), applied, history + seen row, ONE commit, then
  `200`. A parallel save of the same event or task → one retry. `task.deleted`
  archives (`deleted_in = "hub"`, `archived`) and every later event is `410`.
  Nothing it applies enters the outbox (no echo).
- **The door** (`routers/hub_sync.py`): `POST /events` is `async` ONLY to read
  the body under the 1 MB cap (`413 too_large`); the key check and the save
  run in the thread pool. Bad JSON → `400`; an unexpected failure → `500` in
  the contract's shape (the Hub retries). `GET /tasks` pages tasks by id, then
  markers (a Hub-deleted task is listed `{ids, deleted:true, deletedAt}`), an
  opaque cursor; `GET /tasks/{id}?side=` the full task.
- **Our nightly pull** (`hub_engine.pull`, 03:00 Tashkent, `register_jobs`,
  mirrored in `passenger_wsgi.py`; «Hozir tekshirish» on the card,
  `POST /api/admin/hub/pull`, on a thread): pages the Hub's `GET /tasks` with
  key B (≤ 10 requests a second), and by the contract's table archives what the
  Hub deleted, creates what it lacks (the FIRST run is the initial load) and
  re-reads a task only when its summary differs — fetched with no DB
  connection held. A listing failure, `401`, `429`, a timeout stop the run; a
  task that fails alone is counted and named. The report is kept
  (`hub_last_pull`) for the card; admins hear ONCE per failure streak and on
  every run that created, repaired or archived something. `eventId`s older
  than 31 days are pruned there.

## The Hub task sync — phase 3, the tasks page and SENDING (2026-12-08)

The operator's «Yes, build it» (after «Build the admin-only tasks page with the
sender next?»). Contract v5, «Delivery», «Failed events», «Files».

- **«Hub vazifalari» `/hub-tasks`** (page key `hub-tasks`, group «quality»,
  ADMIN-ONLY — `permissions.PAGE_KEYS` + the matrix entry `[]`,
  `capabilities.ADMIN_PAGES`; admins grant it): the list and
  `/hub-tasks/:id` — the fields, «Holatni o'zgartirish» (a move to
  done / revision / rejected carries a decision with the note; a move to
  review carries «Natija», sent as the «Результат:» comment), archive, files
  (upload with a stage; open), the discussion (`CommentsThread`, a «Результат:»
  comment is kind `result`) and the history. Whoever opens the page creates,
  edits, moves statuses, comments, uploads and archives; **deleting a task and
  removing a file are `page.admin.hub-tasks`'s** (the contract: only an
  administrator removes a file). Pages: `pages/HubTasks.jsx`,
  `pages/HubTaskDetail.jsx`, `pages/hubTasksShared.jsx` (the chips and the ONE
  task form), `pages/hubTasksText.js`; API `routers/hub_tasks.py`.
- **The list is DUE FIRST** (2026-12-10, the operator's «Yes, build it» after a
  `/ui-ux-designer` audit: the sync column sat off-screen, and 53 rows of
  «New · ДКК · Normal» answered nothing). A strip over it — the OPEN tasks by
  due date (overdue · within 7 days · within 30 · later · no date;
  `dueBucket` in `hubTasksText.js`, today on the Tashkent clock; done and
  rejected sit on none) and every task by status (from md; on a phone the
  status split took the first screen and stays a filter) — each part a filter, each
  counted under every OTHER filter, so a part says what picking it leaves.
  The table («Izohlar» came later, below): number (led by a sync mark only when sending / not sent /
  deleted in the Hub — nothing when synced; a column of its own stood empty) · task (a flag for high / critical) · status ·
  owner · co-owners («Hamijrochilar», 2026-12-14 — the operator: «show them
  too, as a column of their own»; joined with commas, cut with «…», each name
  on hover; the search finds them too) · due — said in days for an open task's past and next week, a date
  otherwise, its year only past half a year off; tinted red / amber — in the
  page's own words and month names (`dueWords`, `MONTHS`), never `Intl`: a
  browser without Uzbek data printed «+5 d» and «M12 18» (checked 2026-12-10). Sorted by
  due (no date last), every column sortable — a third click on a header takes
  the sort off and the list returns to the register's own order, newest first
  (2026-12-18, `nextSort`); department is a filter, not a
  column. By due, a closed task follows every open one. Fixed layout, scrolls with the page,
  never sideways: cards below lg, the owner and co-owner columns from xl (beside the pinned
  sidebar a 1024px screen leaves a ~720px card); 200 a page.
- **«Izohlar» — which tasks have comments, and which have NEW ones**
  (2026-12-22, the operator: «we must see in this view whether there is a
  comment and whether a new one came»): a column after the task (`CommentsButton`
  — the size, and a solid gold «+2» for the unseen; the same mark on a phone card
  that has comments), pressed → the thread in `CommentsModal`, without leaving
  the list. The first click on its header brings the new ones up. **New =
  somebody else's comment this PROFILE has not opened** — in that dialog or on
  the task's page: `GET …/{id}/comments` records how many were shown
  (`hub_comment_reads`, a COUNT), an admin looking
  in as somebody (`imp`) records nothing. It counts by when a comment was saved
  HERE (`hub_comments.added_at`), never by its own `at`, which a late delivery
  leaves in the past; the comments saved before 22 Dec have none and are never
  new. The list re-reads itself every minute.
- **Editing and deleting one's own comment** (2026-12-22, the operator: «I have
  to be able to edit or delete my messages»): the pencil and the bin on a
  message the PROFILE wrote (`PUT` / `DELETE …/{id}/comments/{cid}`), on the
  task's page and in the list's dialog — nobody else's, an admin included, none
  on a task the Hub deleted, and never on a «Результат: …», which is the
  submitted result. **The change stays in the IMS**: contract v5's comments are
  «only added», with no event for either, so nothing is sent — a comment still
  waiting in the outbox goes with the new text or not at all, one the Hub holds
  stays there as first sent, and the form says so (`in_hub`, `changeNote` of
  `CommentsThread`). A deleted comment keeps its row, emptied (`deleted_at`):
  its id stays in `commentIds` and among the known ids, or the nightly pull
  would bring it back; it is in no list, count or full Task. Whoever had seen
  it has their `hub_comment_reads` count lowered by one, so the next new comment
  is still called new. For the Hub to follow, the contract needs two new events
  — the Hub team's word first (`tests/test_hub_comment_edits.py`).
- **What a task must carry, and which tasks go at all** (2026-12-10, the Hub's
  partner rules for «Новая задача»; the operator chose «refuse to create it»):
  a NEW task needs a title, department, owner and reviewer, and a due date when
  it repeats (`hub_local._required` — never in `hub_rules`, which is also the
  RECEIVER's rule book and must stay lenient to what the Hub sends); an edit is
  held only to the fields it touches, so an older task lacking a reviewer still
  saves. **A new task is made only when «Маматов Максуджон» is its owner or a
  co-owner** (`hub_local.HUB_PERSON`, the form's twin in `hubTasksShared.jsx`;
  his first two names, case-blind) — the reviewer alone does not count; the
  form names the reason on «Hamijrochilar». **The page shows
  EVERY task the Hub sent** (the operator, 2026-12-25, «Show every task»; from
  10 to 25 Dec it listed only his) — HACCP protocols and tasks he is not on
  included, and each can be worked on like any other; his name limits only what
  is CREATED here. Already as the Hub asks: `task.partner` = our
  `str(id)` (never re-spelled — it would orphan every synced task), the Hub's
  id learned from `localId`, a retry resends the same `eventId`, files go
  after the task. The Hub's «Страна» is `country` since
  change 5.1 (the section below).
- **People are picked from the Hub's own `/directory`**
  (`hub_sync.hub_directory`, kept 10 minutes, the last good copy kept when the
  Hub fails) and stored in the HUB's spelling — that is how the Hub matches a
  name. A name the list lacks can be typed.
- **Local changes** (`services/hub_local.py`): each one is applied by the SAME
  rule book as a received event (`hub_rules.apply_event`), stamped
  `max(now, latest held + 1 ms)` so it beats what it changes, and writes its
  history row AND its outbox row (`hub_outbox`) in the change's own
  transaction — a change is never saved without its message. A new task is
  `IMS-<id>`, kind `task`; the event author is the viewer's name + role title
  (`actor`); a comment's author key is kept for «is mine» and never sent.
- **The sender** (`services/hub_sender.py`, a 30-second job + a kick after
  every change): per task the OLDEST pending message goes first and nothing
  after it moves until it lands (a failed `task.created` blocks its task).
  `200` with the contract's body = delivered (the Hub's id learned from it);
  a contract `400`/`413` = failed at once; `404 task_unknown` = the task is
  resent (`task.created` with the comments and our files) and the waiting
  message retried; `410 task_deleted` = the task's pending messages dropped and
  the task marked «Hubda o'chirilgan» (no more sends); `401` = retried and ONE
  alert per streak; `429` honours `Retry-After`; anything else (a timeout, an
  HTML 404 while the Hub's door is not up) is retried 30 s → 1 → 2 → 5 → 15 →
  30 min → hourly, and FAILS after 72 h. A failure alerts the admins and waits
  on the «Hub» card's **«Qayta yuborish»** (`POST
  /api/admin/hub/outbox/{id}/retry`), which shows what is queued, failed and
  sent and the last success.
- **Files**: an upload is checked by its BYTES (png, jpeg, webp, pdf, mp4,
  docx, xlsx, pptx, utf-8 txt; ≤ 20 MB), kept in `backend/data/hub/<uuid>` (our
  copy), and sent to the Hub's `POST /files` as multipart; the file joins the
  task only on the Hub's `200` (until then it is listed «Hubga yuborilmoqda»).
  Opening a file serves our copy when we hold one, else asks the Hub for a
  15-minute link (`hub_sync.file_link`); **key B and the Hub's permanent file
  address never reach the browser**.
- **PPTX — beyond contract v5 (the operator, 2026-12-18: «I can not upload
  ppt»)**: a `.pptx` whose zip holds `ppt/` is accepted
  (`application/vnd.openxmlformats-officedocument.presentationml.presentation`
  — `_sniff`, `hub_rules.MIMES`, the page's `ACCEPT`), so the Hub's FileMeta
  for it also passes `clean_file` on the way back. The contract's list does not
  name it: **if the Hub refuses it (`400 invalid_event`), the upload FAILS at
  once and waits on «Qayta yuborish», our copy kept** — the Hub must add PPTX
  to its own list for the file to reach it. The old binary `.ppt` is still
  refused (`tests/test_hub_file_types.py`).
- **Deleting** a task sends `task.deleted` (the Hub archives it), drops its
  unsent uploads, erases our copies and the task, and leaves a marker so a
  late event is `410`.
- **Not built, on purpose** (no buttons for them): restoring a task the Hub
  deleted (needs the Hub's `/files/{id}/copy`), and AUTHORING the HACCP fields
  and the reviewers' HACCP decisions — a HACCP task shows them read-only.
- **A HACCP protocol may be CLOSED here** (the operator, 2026-12-08, contract v5
  «either app may close it»): its status moves like any task's — done, revision,
  rejected included — even before every reviewer has decided; the Hub closes
  it too. Only the fields and the reviewers' decisions stay read-only.

## The Hub task sync — change 5.1, the country and the Hub's number (2026-12-28)

The Hub team's change, word for word in `docs/plan-hub-sync-5.1.md`. Additive.

- **`country`** (`UZ` · `KZ`, read without regard to case, anything else `400`)
  is one more editable field of the rule book (`hub_rules.EDITABLE`): events,
  the pull, our Task and TaskSummary, latest change wins, the Hub on a tie.
- **A task whose country the Hub has not sent has NONE** — the page prints «—»
  and our Task leaves the key out. It is never defaulted to Uzbekistan: until
  the Hub team switches sending on, a Kazakhstan task arrives without it. The
  first 03:00 pull after that switch fills every task by itself.
- **The IMS offers and sends `country` only to a Hub already on 5.1**
  (`hub_sender.takes_country`): an older one could answer `400`, and a refused
  `task.created` blocks its task. It is learned by itself, once — from the
  first `POST /events` answer that carries `number` — so the field «Davlat»
  joins the task form after the first change sent following the Hub's deploy.
- **`hub_tasks.hub_number`** — the Hub's own `КР-…` of a task made HERE, from
  every event answer and from the pull (`hub_engine.learn_number`); `number`
  stays `IMS-<id>`. Shown beside it on the task's page, on hover in the list,
  and found by the list's search. A task made in the Hub already has its number.
- On the list only a Kazakhstan task is marked («KZ» before the title, like the
  priority flag); the task's page names either country.
- **Step 3 of the rollout is a person's**: tell the Hub team the IMS is ready,
  and they switch on sending `country`.
