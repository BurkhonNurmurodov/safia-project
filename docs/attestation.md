# Attestation scores from learn.safiabakery.uz

The index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## The learn connection (`/panel/attest`, 2026-12-19)

The training platform «learn» (learn.safiabakery.uz) tests every konditer,
leader and brigadir. On 2026-12-19 its team sent the operator one integration
endpoint for the factory's attestation scores (their message, in Russian;
«Полная документация API приложена» — the document itself did NOT reach this
repo, only the message):

- `GET https://learn.safiabakery.uz/api/integration/v1/factory/attestation-scores`
- the key in the header `x-api-key: <key>`
- per konditer, leader and brigadir, **per test**: the best score reached,
  the status (passed / not passed) and the number of attempts
- refreshed **every hour** on learn's side
- filters: `position` = `konditer` · `lider` · `brigadir`; `level` =
  `1_month` · `6_months` · `1_2_years` · `leader` · `brigadir`; `section` =
  `kaizen` · `food_safety` · `labour_safety` · `corporate_culture` · `sap` ·
  `management` · `work_standard`; `from` / `to` = a period, `YYYY-MM-DD`
- their example: `…?position=konditer&level=1_2_years&section=kaizen`
- **learn has no plant field** («Учтепа / Келес»): every record carries a
  `department` (подразделение) — the plant must be read from it, or from the
  person, on our side.

**Phase 1, built here, is the connection and a test that LEARNS the answer's
shape — nothing on the platform is scored from learn yet.** The field names
were not in the message, so they are read off the first real answer instead of
being guessed; what the scores should feed is the operator's next call.

- **`services/learn_attest.py` is THE client** — `config`, `save`, `filters`,
  `call`, `fetch`, `split`, `profile`, `run_test`, `last_test`, shaped like
  `services/tasker.py` (whose `clean_token` / `token_problem` it reuses) and its
  `app_settings` helpers. `routers/learn_attest.py` is the door: `GET` / `PUT
  /api/admin/attest`, `POST /api/admin/attest/test`, and `GET
  /api/admin/attest/scores` (below). An admin or the tab's grant
  `admin.tab.attest` — the key reads every tested worker's results.
- **The key is SEALED at rest** (`app_settings` `learn_attest_key`,
  `web_auth.seal_password`) **and SHOWN on the card** — the Tasker ruling
  (2026-11-12): a masked key cannot be checked against the one issued. A paste
  is CLEANED like a Tasker token (invisible characters, typographic dashes,
  every space, surrounding quotes and «»); what still cannot go in a header is
  refused naming the character. The action register records that it changed
  and its length, never the value. An emptied field + Save removes it; a
  changed key clears the stored test.
- **The address is FIXED** (`URL`) — learn's own origin over https, no typed
  address, redirects NOT followed: the address decides where the key goes. The
  key travels in `x-api-key` only, never in a URL.
- **The test** (`run_test`, «Tekshirish» on the card) makes two calls inside
  Cloudflare's 100 s (40 s each): everything, unfiltered, then learn's own
  example filter (to see a filter narrow the list). It finds the records
  wherever they sit (`split`: a bare list, or an object's `data` / `results` /
  `items` / … / first list of objects; the object's other scalars and one
  nested level — a total, a page — are kept as `meta`), then PROFILES them
  (`profile`): every field, how many records fill it, its kinds, and its
  values — each with its count where there are ≤ 12 (a position, a status),
  min / max / mean where they are numbers, else how many distinct; a list of
  objects inside a record (a person's tests) is profiled as `field[].sub`.
  Three records are kept VERBATIM (≤ 4,000 characters each). The whole result
  is stored in `app_settings` `learn_attest_last_test` — the card shows it,
  and the report door can read it with `GET /api/admin/attest`. Verdicts:
  `ok` · `empty` (connected, no records) · `partial` (the filtered call
  failed) · an error code (`unauthorized` 401, `forbidden` 403, `not_found`,
  `bad_request` 400 / 422, `rate_limited` 429, `unavailable` 5xx, `network`,
  `timeout`, `redirect`, `bad_json`, `no_key`, `key_unreadable`).
- **`GET /api/admin/attest/scores`** reads learn LIVE with its filters
  (`position`, `level`, `section`, `from`, `to`; a value learn did not name is
  refused 400 before anything is sent) and returns `total`, `seconds`, `meta`
  and the first `limit` records (200 by default, ≤ 5,000 — the report door's
  bound). Nothing is stored. It exists so a person, or a cloud session through
  the report door, can see real records before anything is built on them.
- **The card** «Attestatsiya (learn)» (`pages/admin/AttestSettings.jsx`, words
  in `attestText.js`, the /panel/sdpanel pattern): the status line, the fixed
  address, ONE key field with ONE button («Saqlash va tekshirish» /
  «Tekshirish»); after a passing test, «API nima qaytardi» — records, the
  example filter's count, the answer time, the answer's other fields — then
  «Maydonlar» (field · filled · values, one line per field) and «Yozuvlar
  namunasi» (the three records as sent).
- **Cloud sessions cannot reach learn.safiabakery.uz** (the environment's
  network allows only gitea and production); the production server calls it.
- **Not built**: a stored copy, a schedule, matching a record to a worker,
  cell or plant, and any page or KPI that reads the scores. Where they belong
  — «Xodim kartasi», «Liderlar KPI»'s category compliance (HR's attestation
  check, docs/kpi.md), «Brigadirlar KPI»'s «Murabbiylik», a register of its
  own — is the operator's call once the first real answer is on the card.
