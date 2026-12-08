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
  - `GET /tasks` — `{"tasks": [], "nextCursor": null}`: true while the IMS
    holds no Hub task and no deletion marker.
  - `GET /tasks/{id}` — `404 task_unknown`.
  - `POST /events` — **`503 not_ready`, body unread**, until the sync engine
    exists: a `200` would claim a change was saved, and a `400` / `404` /
    `410` would each make the Hub act (fail the event, resend the task, stop
    syncing it). A 5xx makes it retry on its schedule (72 hours).
- **The card «Hub»** (`/panel/hub`, `pages/admin/HubSettings.jsx`, words in
  `hubText.js`): «Bizning tomon» — our address (this origin +
  `OUR_PATH`) and key A with copy buttons, the rotation, the Hub's last call;
  «Hub tomoni» — its address and key B; «Ulanish testi». An admin or the
  tab's grant (`admin.tab.hub`, in `capabilities.ADMIN_TABS`).

**Next phases** (each its own change): the sync engine — the tables (tasks,
comments, file details, HACCP decisions, deletion markers, seen `eventId`s,
the outbox), `POST /events` applying every rule of the contract, the sender
with its retries and per-task order, the nightly pull at 03:00 and the
admin's retry button; then the admin-only tasks page.
