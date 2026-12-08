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
- **Key A — the Hub calls US with it.** Made by the server (43 URL-safe
  characters) the first time the card is opened (`ensure_key_in`, which loses
  a race on the primary key gracefully), SEALED in `app_settings`
  (`hub_key_in`), SHOWN on the card to be handed over. **A rotation keeps two
  keys alive**, as the contract asks: «Kalitni almashtirish» makes a successor
  (`hub_key_in_next`) that opens the door beside the current one; «Yangisiga
  o'tish» (confirmed) makes it THE key and the old one stops; «Bekor qilish»
  drops it.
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
  key A is 32 random bytes, and the contract's `429` would need `Retry-After`.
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
  `OUR_PATH`) and key A with copy buttons, the rotation, the Hub's last call;
  «Hub tomoni» — its address and key B; «Ulanish testi». An admin or the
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

**Next** (one change, with the page): the tasks page (admin-only, granted by
admins), the local changes writing the outbox in their own transaction, the
sender (per-task order, the retry ladder to 72 h, `404` → resend the task,
`410`, failures with the admin's retry button), our uploads to the Hub's
`POST /files`, and opening a file through a short link.
