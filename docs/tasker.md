# Tasker («Задачник (фабрика)»)

## The Tasker connection (`/panel/tasker`, 2026-11-12)

Tasker — the Service Desk panel's «Задачник (фабрика)» — scores every factory
department's inspection checklists each day, and from November 2026 hands
those scores out through a read-only integration API (one token per
integration, `X-Integration-Token` header, base
`…/tasker/api/v1/integration/factory`; endpoints `GET /departments`,
`GET /daily`, `GET /checklists/daily`, ≤ 93 days, 60 requests a minute). The
goal is to retire leaders' task 4 (obxod) screenshots. **Phase 1, built here,
is the connection and a test only — nothing on the platform is scored from
Tasker yet.**

- **`services/tasker.py` is THE client** — `config`, `save`, `client`, `call`,
  `run_test`, `last_test`, shaped like `services/verifix.py` and reusing its
  `app_settings` helpers. `routers/tasker.py` is the door: `GET` / `PUT
  /api/admin/tasker`, `POST /api/admin/tasker/test`. Admin-only, not grantable
  (no `capKey`) — the token reads every factory department's inspections.
- **The token is SEALED at rest in `app_settings`** (`tasker_token`,
  `web_auth.seal_password`) and **SHOWN in plain text on the card** — the
  operator's ruling, 2026-11-12 («who hides the token?»): a masked field hid
  what was actually pasted, and the token cannot be checked against the one
  Tasker issued. Never logged; the action register records that it changed and
  its length. An emptied field + Save removes it.
- **A pasted token is CLEANED, not judged** (`clean_token`): NFKC, zero-width
  characters and soft hyphens dropped, typographic dashes (‐ ‑ – — − －) back
  to `-`, EVERY whitespace removed (a token holds none — the second paste on
  12 Nov carried a viewer's wrap as a space and a non-breaking hyphen), and
  surrounding quotes / backticks / «» dropped. What is left and still can't go
  in a header is refused NAMING the character and its position
  (`token_problem`). Whether it is the RIGHT token is Tasker's answer to «Tekshirish».
  The first version demanded `tsk_` + 20–200 URL-safe characters and refused a
  real token pasted with extra characters around it, hidden by the mask. The doc's localhost token is a TEST
  value for Tasker's local setup; production gets its own token once Tasker
  deploys there. Neither ever goes into git.
- **The address is an allow-list** (`norm_base`): Tasker's production origin
  over https, or `localhost` / `127.0.0.1` WITH a port for its local test
  setup. The path is fixed; redirects are not followed — the address decides
  where the token goes.
- **The test** reads YESTERDAY (Tashkent): the departments, each department's
  score and inspection count, and the checklists (count, task-type names, the
  names of checklists containing «обход» — phase 2 needs the real name). Error
  statuses become the doc's named codes (401 / 403 / 422 / 429 with
  `Retry-After` / 503). 70 s budget, inside Cloudflare's 100 s.
- **The checklist catalogue** (2026-12-01, `GET /api/admin/tasker/checklists`
  `?date_from&date_to`, default the 7 days to yesterday, ≤ 93; `tasker.checklist_catalog`):
  every checklist TYPE (`type_name`) with its checklists' names
  (`checklist_name`), each with how many departments carry it and its
  inspections in the period — read live, nothing stored. Built so the report
  door can answer «which checklists exist»; a checklist not inspected in the
  period is absent, so widen the period for a fuller list. 45 s call bound,
  inside the door's 50 s.
- **A department's cell is a SUGGESTION**, by the audit KPI's rule
  (`tech_audit.division_key` against `turnover.cell_map`: the leading code,
  else the four digits the name ends with). The test still computes it (each
  department's `cell` in the stored test), but from 27 Nov the card shows the
  STORED cells instead (below), and the departments step counts the tested
  departments that have stored cells. Expect wrong or missing guesses:
  Tasker's names mix verifix codes («8121 холодный цех»), SAP work centres
  with a Cyrillic or Latin letter («А2704», «A2743» — the trailing digits can
  hit an unrelated cell), duplicate codes («А2733», «2.21» twice), two codes
  in one name and none at all («Сдоба Отдел», «Учтепа», the logistics roles).
- **What a value means** (Tasker's doc): one inspection = earned points ÷ max
  points × 100, «Н/Д» questions dropped from the max, an UNANSWERED question
  counted as 0; a checklist's day = the mean of its inspections; a
  department's day = the mean over task types of each type's checklist mean;
  2 decimals half up. **A day without an inspection is ABSENT, not 0.** A day's
  `value` arrives as a string («38.0»), `average` as a number, names with
  trailing spaces.

## Each department's cells — STORED (`tasker_cells`, 2026-11-27)

The operator, 27 Nov («Yes, store it»): every Tasker department carries the
cells it inspects — **a department holds several cells (both shifts), a cell
sits in ONE department**. Nothing is scored from it yet; it is the map phase 2
would read a department's score through.

- **Where**: `app_settings` key `tasker_cells`, JSON `{branch_id: {"name",
  "cells": [cells.id…]}}` — `tasker.cells_map` / `set_cells` / `cells_view`.
  Apart from `tasker_last_test` on purpose: saving the token clears the test,
  never this, and the card lists a stored department even when no test is
  standing (its name comes from the map).
- **The rule is `tasker.cells_problem`**: an ADDED cell must be live; a cell
  stored before it was archived stays until somebody removes it; a cell in
  another department is refused (409, naming that department). The picker
  shows such a cell dimmed with the department in its tooltip. A save locks the
  setting's row, so two admins at once cannot drop each other's department.
- **The door**: `PUT /api/admin/tasker/cells` `{branch_id, name, cells}` — one
  department replaced whole, an empty list takes it off the map; the action
  register writes `config.tasker_cells_set` with the codes before → after. On
  the card (`/panel/tasker`, «Bo'limlar va yacheykalar») each row's ⋮ opens the
  picker — every live cell as `cellLabel(code, leader)`.
- **The seed** (`startup.tasker_cells_seed`, once, both entrypoints; data in
  `services/tasker_cells_seed.py`): the 123 cells that owed a checklist with
  task 4 on 25–26 Nov (102 leaders, read off the brigadirs' digests,
  `leader_unit_reports`), each under one of 46 departments. The operator's two
  workbooks decided («Ячейки.xlsx» — 46 departments, 97 cells; «Bolimsiz
  yacheykalar to'ldirilgani.xlsx» — 48 more cells, three «Obxod qilinmaydi»),
  with two cells moved as that file's own «Tekshirish» sheet said (4221 → «Цех
  приготовления кремов 1.22», 7521 → «Кекс отдел А2751») and 1613 placed by its
  plant (Keles has one department). A map already saved is left alone. The
  admins get a DM naming any code it could not find.
- **Not in the seed**: the ~31 other cells the workbooks place (no leader
  owing that day — 2611/2612 «Спец Заказ», the Keles cells without a leader…),
  the open questions (Сдоба vs Слойка on B2942/B2943, the four «Ichki
  logistika» departments, «Цех приготовления теста 2.21», «Фабрика "Кухня"»)
  — added on the card.
- **What the clues were**: Verifix names no department (a cell's parent is its
  brigadir's «Цех - N», the grandparent the shift); the leader, the SAP work
  centre, the brigadir and the platform's «Bo'lim» decided the doubtful ones.
- Shortcut: the map is not dated — a change counts for every day it is read
  for. Phase 2 needs it dated (the catalog's «from now on» rule) before any
  score is read through it.

## Phase 2 — task 4 decided by the platform (BUILT 2026-12-02, from 3 Dec)

**Task 4 is the `tasker_kru` check** (`leader_auto._check_tasker_kru`,
`CHECK_FROM` 2026-12-03 — shift 1's day of 3 Dec, shift 2's night of 3→4 Dec),
no screenshot, judged at **each one's own closing hour** (the operator,
2026-12-02: «Take everyone's own time»): the brigade's own task-4 hour, read off
`_unit_due` when its shift is switched and written DATED from 3 Dec — 20:00 on
every day brigade, 05:00 for O'razov Asqar's — except that a night hour past
08:00 (the other night brigades close at 09:00) becomes 08:00 (`NIGHT_CAP`): the
night checklist closes at 09:00 and an auto task with no verdict by then scores
0, so the hour before it is the check's retry margin. A leader whose own task
window ends EARLIER than the brigade's hour is checked at that end
(`leader_auto.OWN_HOUR` — 2 Dec: Davlatov Shoxruxjon 05:00, Yaxshilikov
Diyorbek 04:00); the task screen shows the same hour (`check_hour`). On a
scratch night the other four checks wrote identical ledger rows with and
without this. The leader's
cells name their departments (the stored map); for the leader's shift every
card the department HAS — **from 17 Dec exactly the cards Tasker's own card
list gives it** («The cards a department HAS» below; 8–17 Dec a (round, section)
card Tasker recorded over the 90 days before, in a section inspected over the
30 days before — «Cards a department does not have»; until 8 Dec rounds 1–3 ×
every section seen, `kru_sections`) — needs **at least ONE inspection** — none fails, two are fine (the operator: «I
don't know if it is even possible to upload more than 1»), the score is never
judged, one department passing is enough. A night is its day's cards starting
12:00–23:59 plus the next day's starting 00:00–11:59: Tasker dates an
inspection by its Tashkent calendar day (2 Dec read at 20:08 already held five
00:30-round cards of the night before). Tasker is read once per period for the
whole pass (`tasker.cached_daily` — a day 10 min, the history 6 h, a failure
2 min); a day with NO КРУ card of the shift anywhere is Tasker not answering —
`no_data`, retried — never a fleet-wide fail. A leader with no cell on the map
fails `no_department`. The verdict's lines name the missing cards per department (`leader_auto.result_lines` · `utils/autoResult.js`). **Completion does not matter** (the operator, 2026-12-02: «What matters is
if they're inspecting or not») — an inspection that exists is the answer;
neither the score nor the app's «n/n» is judged. **A Tasker outage past
`GIVE_UP` fails every leader `not_checked`** (the house rule for every
automatic check) — accepted by the operator. **Cells in two departments**:
one passing is enough; the operator asked to be TOLD who they are — on 2 Dec
five leaders (Abduraupova Nargiza 7313 / 7315, Yo'ldoshev Abbos 9411 / 9414,
Kenjayeva Dinora 8222 / 8610, Yusupova Visola 8225 / 8321, Jumaniyazov
Sanjarbek 8821 / 9123). **A department with NO КРУ card is judged like
any other** — its leaders fail (all four sections owed, nothing inspected): on
1–2 Dec seven mapped departments had none (Келес - Холодный цех, Марьям цех
А1464, Пончик Отдел A2743, Слойка Отдел, 8225 заготовка самса, 8321 юпка
отдел, 8624 предзаготовка блинчик). OPEN, the operator 2026-12-02: «We'll
discuss about how to treat historical cheating later» — past days whose task 4
passed on a screenshot while Tasker shows no inspection; nothing before 3 Dec
is re-judged until then.

**The switch** (`services/leader_auto_t4.py`, TEMPORARY, `startup.register_leader_auto_t4`):
each shift in its own gap — shift 1 at 00:30 on 3 Dec, shift 2 at 16:30 — since
filing refuses an automatic task (`is_auto`) and tonight's night still files
the 2 Dec screenshot. Per per-task unit with a cell on the map: the hour DATED
from 3 Dec (`set_deadline(from_day=…)`, no past closing hour moves), the
leader's instruction, `auto_check`, then `proof_kind` "auto". A leader of such
a unit with no mapped cell keeps the task as they file it today — its proof
kind, instruction and closing hour, on their own row (the night's unit hour is
08:00, before the 09:00 day sweep; a kept night leader still closes at 09:00); a unit with no mapped cell (Almaty) is not switched. Dry run on 1 Dec
(leaders of the 30 Nov copy, the seed map): shift 1 — 16 pass, 42 fail, 9
unmapped; shift 2 — 0 pass, 41 fail, 5 unmapped (no night department did all
three rounds). On a scratch copy the switch moved 12 day and 8 night units.

**Only the two КРУ types count** (the operator, 2026-12-02): task 4 reads
«КРУ чек лист (1-смена)» and «КРУ чек лист (2-смена)» and nothing else —
«ВНУТРЕНЯЯ ЛОГИСТИКА» and «Аудит Алмата КЗ» stay out. November's catalogue
(`GET /api/admin/tasker/checklists`, 4 types, 76 checklists) showed each
КРУ type as three rounds × six sections, the round and its window written
in the checklist's NAME: «1.1 Холодильник 09:30 - 10:30» … «3.6 Мойка
14:30 - 15:30» on the day shift (30 checklists), 18:30 · 21:30 · 00:30 at
night (24, a few departments with a 03:30 round). **One day's КРУ cards**
(`GET /api/admin/tasker/kru-cards?day=`, default yesterday;
`tasker.kru_cards`): a row per department × КРУ checklist scored that day —
the department's stored cells OF THAT SHIFT, shift 1 / 2, the checklist, its
score and the day's inspection count. The app's «n/n» question bar is NOT in
the API.

**What a card says, and whose it is** (the operator, 2026-12-02):
- **A shift's cards belong to that shift's cells.** A department holds cells
  of both shifts; a shift-1 result is its shift-1 cells', a shift-2 result its
  shift-2 cells' — by the shift of the cell's unit (`_cells_by_shift`,
  `leader_shift.unit_shift`).
- **Холодильник and Инвентарь are not checked** — not every department has
  them. **Every other КРУ card** (Сырье, Цехни текшируви, Логистика, Мойка, in
  each of the three rounds) **must have exactly ONE inspection a day.**
- Open: a department missing the same section in EVERY round (1 Dec: «Зувала
  Цех B2882» no Сырье, «Макаронс 2734» no Логистика or Мойка) — not scheduled
  there, or missed? Tasker sends nothing either way. And a night shift is read
  across two calendar days: rounds 1–2 (18:30, 21:30) on its day, round 3
  (00:30) on the next.

**It is blocked on the data.** Task 4's rule (7 Oct, `docs/checklist-ai-review.md`)
judges COMPLETION — every card's bar full and its count n/n, three obxods at
9:00 / 11:00 / 15:00, within the shift, both shifts — and says the score is
never judged. The API answers none of that. To be asked of Tasker:

1. Per inspection: its finish time (or its shift), so the hours and the shift
   can be checked.
2. Per inspection: answered / total questions, or a «complete» flag — the
   score mixes completion with quality (an unfinished 86 % and a finished
   86 % look the same).
3. The scheduled count per checklist and day, so a skipped obxod shows instead
   of vanishing.
4. Which timezone `day` is in, and which timestamp decides it (a night shift
   crosses midnight).
5. Why «ФАБРИКА КЗ» (checklist type «Аудит Алмата КЗ») is in the Uzbekistan
   list; and whether a token made for «all departments» picks up departments
   added later.

Without (1)–(3) the only way to automate task 4 is an operator ruling that
changes its question to the department's score — and every leader of a
department would then share one verdict.

## Cards a department does not have (`tasker.kru_required`, 2026-12-08)

The operator, 8 Dec, on Xolmirzayev Xondamir's 6 and 7 Dec (task 4 failed
«kru_missing» while «Tasker natijalari» showed Хлеб отдель А2761's night at
100 %): «Check if task 4 is being checked correctly». It was not. The rule
owed **rounds 1–3 × every section the department was seen in**, and some
departments do not HAVE every card: А2761's night has no 3.6 Мойка, Цех
Фасовка 2.21's day has no numbered round 1 (its third round is an unnumbered
16:30 card, done daily), Кекс отдел А2751's night has round 2 only. Those
leaders failed every day for a card nobody could inspect.

**The rule now owes a card the department has** (`kru_required(recent, older,
branch, shift)`): a (round, section) card Tasker recorded for that shift over
the 90 days before the day, in a section inspected over the last 30.
Nothing in the last 30 days = all twelve owed, as before (the operator's
ruling: a department with no КРУ card is judged like any other). A card
skipped for a month but recorded in the 60 days before stays owed. Re-judged on
production's stored ledger, 3–7 Dec: **16 fails become passes, nothing becomes
stricter.** The shortcut's limit (in the code): Tasker's API lists only cards
that were INSPECTED, so a card the department has but never inspected in 90
days is not owed, and the other way round a card the department dropped (or
one inspected once by mistake) stays owed for up to 90 days while its section
is inspected — unless a person lists it as removed («Cards Tasker's admin
removed» below, 2026-12-12); when Tasker sends each department's card list,
owe that list instead.

**What the screens hid.** The verdict's own lines never showed which cards
were missing: `leader_auto.results_for` passes on only `_RESULT_KEYS`, and
`kru` was not among them, so «Natijalar» printed nothing; and the codes
`kru_missing` / `no_department` had no words — on the four frontend autoWhy
maps (`Leaders.jsx`, `DayReportView.jsx`, `VerdictBlock.jsx`, `translations.js`),
the bot's `_AUTO_WHY` and the objections report's `CODE_TEXT` — so the floor
read «Tizim soat 08:00 da tekshirdi — kru_missing». Both fixed.

**So it cannot happen again** — three tests in the commit gate:
`tests/test_tasker.py` `test_task4_owes_only_the_cards_it_has` (the three
departments above, a skipped card still owed, nothing seen = twelve);
`tests/test_auto_reason_words.py` — every code a `leader_auto` verdict can
carry has its words in `_WHY`, the bot (4 languages), the objections report,
each frontend autoWhy map (4 languages) and the translations, and every fact
`autoResult.js` prints is in `_RESULT_KEYS`; `tests/test_task4_ghost_giveback.py`
(Postgres) — the give-back below.

**The points given back** (`startup.task4_ghost_cards_dec08`, flag
`oneshot:task4_ghost_cards_dec08`, the operator's pick «A + B», 11 of the 16
leader-days): Tursunboyev · Цех Фасовка 2.21 · 3–7 Dec; Abdusamatov · Кекс
отдел А2751 · 4, 6, 7 Dec; Xolmirzayev · Хлеб отдель А2761 · 5–7 Dec. Each
failed «kru_missing» ledger row of those leader-days (every cell of the day) is
granted through the admin overlay (`leader_auto._grant`, «Tizim · 4-vazifa
qoidasi tuzatildi (08.12)»); a day a person already ruled on, or with an open
objection, is left alone. Jurnal `checklist.auto_points_restored`, one admin
DM. No corrected report or DM to the leaders. **Left as judged** — the other
five the new rule also passes, which the operator did not pick (the proof the
card does not exist there was not as clear): Karimjonova 3–4 Dec, Normanov 3 Dec,
Sarimsoqova and Tapilova 3 Dec. Departments with no КРУ card at all (8624,
8225, Пончик, Слойка, Келес, Сдоба before 5 Dec) still fail, per the ruling.

## Cards Tasker's admin removed (`tasker_removed_cards`, 2026-12-12)

The operator, 12 Dec: Tasker's admin «has removed some cards from some
departments», and task 4 kept deducting points asking for them. The 8 Dec rule
owes a card Tasker recorded in the last 90 days, and Tasker's API lists only
INSPECTED cards — a removed card and a skipped card look the same, so a
removed one stayed owed for up to 90 days (the shortcut named in 8 Dec's
section). The operator chose a LIST over a shorter memory (14 days was the
other option): a shorter memory would let a department stop owing a card by
skipping it.

- **Stored per department**: `app_settings` `tasker_removed_cards` = {branch_id:
  {name, cards: [{shift, round, section, from}]}} (`tasker.set_removed`,
  validated by `clean_removed`: shift 1–2, round 1–3, one of the four judged
  sections, an ISO day). Kept apart from the cells map and the test.
- **The rule**: `kru_required(…, removed)` drops every card in
  `removed_on(stored, branch, shift, day)` — those whose `from` ≤ the checked
  day — from BOTH answers: the history's cards and the «nothing in 30 days =
  all twelve» fallback. A department whose every card is listed owes nothing.
  Past verdicts are not re-judged by the list; a day before `from` keeps the
  card owed.
- **Edited on `/panel/tasker`**: a department row's ⋮ → «Olib tashlangan
  kartochkalar» (count in brackets) — the list with ✕ per card, and an add row
  (smena · raund · kartochka · qaysi kundan); `PUT /api/admin/tasker/removed`
  replaces the department's list whole, the action register records old → new.
- **Which cards** (12 Dec, read off the stored verdicts 3–11 Dec through the
  report door — cards missing every checked day while the department inspected
  its others): Цех Фасовка 2.21 day 2. / 3. Мойка since 8 Dec · Бисконти Отдел
  day 3. Сырье since 8 Dec · Бисквит Смазка отдел day 3. Сырье never, 2.
  Сырье once (8 Dec) · Цех приготовления кремов 1.22 night round 1 since 6 Dec
  (1. Логистика never) · Заготовка Пирожных 1.24 night rounds 1 and 3 never
  (2 days checked). Not candidates: Мастика гул А2693 day 2. / 3. Сырье — done
  on some days. To be confirmed with Tasker's admin before any is listed.
- Test: `tests/test_tasker.py` `test_task4_skips_removed_cards`.
- **Does Tasker send a department's card list?** (the operator asked, 12 Dec)
  Not in what the platform reads: `/checklists/daily` lists only inspected
  checklists, `/daily` none. `/departments` was only ever read for id and
  name, so from v4.849.1 the connection test keeps its RAW answer
  (`tasker_departments_raw`, `{at, body}`, never shown on the card) and its
  field names (the departments step's `keys`); the checklists step adds
  `uninspected` (checklists listed with no inspection that day) and `keys`.
  **Answer, test of 12 Dec 15:05 (day 11 Dec): NO.** `/departments` = 57
  objects of `branch_id` + `branch_name` and nothing else; `/checklists/daily`
  = 881 checklists, every one with an inspection (`uninspected` 0), fields
  `average, checklist_id, checklist_name, daily, total_revisions, type_id,
  type_name`. A department's card list exists only in Tasker's app — the
  removed-cards list stays the way to tell task 4, until Tasker adds it.
- **The owed cards must come from Tasker by themselves** (the operator, 12 Dec:
  «I don't want to tell you every time she changes the cards. This should be
  automatic»). Nobody keeps the removed-cards list and nobody is asked for
  the Tasker admin's list — the five candidates above stay unconfirmed and
  ungranted. The operator asked Safia's IT for an endpoint listing every
  checklist ASSIGNED to a department, inspected or not (`branch_id`,
  `checklist_id`, `checklist_name`, `type_name`, and the day each card was
  added and removed — a removed card kept in the answer with its date, so a
  past day is judged by the cards it had). When it exists: `kru_required` owes
  exactly the department's cards that day (the 90-day memory and the list go),
  and the failed days since each card's removal are re-judged and given back
  like 8 Dec's. Until then task 4 keeps owing a removed card for up to 90
  days. Built only once the endpoint answers — its real shape decides the code.

## The cards a department HAS — Tasker's own list (`/checklists/cards`, 2026-12-17)

The operator, 17 Dec: «We have asked the IT team to add cards per department
also. Check them out. The leaders don't owe the obxods which their department
doesn't have.» Tasker's integration doc of 15 Dec adds `GET /checklists/cards`
(`branch_ids` optional, no dates): every department's obxod cards, inspected
or not, each with `is_active` (the card's own switch), `type_is_active`,
`is_removed` and `removed_at` (ISO, UTC) — a removed card stays listed with its
date. There is no date a card was ADDED, and a card taken off a department only
by changing its branch is not kept (Tasker's stated limit): it simply leaves
the list. The endpoint asked for on 12 Dec, above.

- **What it answered** (17 Dec 09:49, `GET /api/admin/tasker/cards` through the
  report door): 57 departments; «КРУ чек лист (1-смена)» 801 cards, none
  removed; «(2-смена)» 1,615, of them 748 removed — night cards re-made on
  15 Oct (735) and 27 Aug (13). `is_active` stays true on a removed card. Most
  department-shifts carry 18 cards (3 rounds × 6 sections) = 12 owed. Fewer:
  Бисквит Смазка отдел day — no Сырье (9); Бисконти Отдел day — no 3. Сырье
  (11); Цех Фасовка 2.21 day — rounds 2–3, no Мойка (6). Several nights number
  their FIRST round at 03:30 («1.x … 3:30 - 4:30» — Кекс отдел А2751, Цех
  приготовления кремов 1.22, Заготовка Пирожных 1.24, Бисквит Смазка), read on
  the night's next day like the 00:30 round. No КРУ card at all: Келес -
  Холодный цех, Учтепа, Учтепа Офис C Блок, ФАБРИКА КЗ, the four «Ichki
  logistika» departments; Фабрика "Кухня" one unnumbered card a shift. Безе
  отдел 2.25, Мелкоштучка отдел 1.03 and Наполеон отдел 2.22 have night cards
  only.
- **The rule** (`tasker.kru_required(cards, branch, shift, day)`): exactly the
  numbered КРУ cards (`kru_card` — Холодильник, Инвентарь and the unnumbered
  extras never) Tasker lists for the department under the shift's type,
  switched on (card and type) and not removed by that day — `card_owed`: owed
  on the days BEFORE `removed_at`'s Tashkent day (`removed_day`; removed with no
  readable date = owed on no day). **A department-shift with no such card owes
  nothing — its leaders pass**: the operator's sentence, which replaces the
  2 Dec ruling «a department with no КРУ card is judged like any other». The
  list is read once per 10 minutes for the whole pass (`tasker.cached_cards`);
  a list with no КРУ card of the shift anywhere is Tasker not answering
  (`no_data`, retried), never every leader passing at once. A verdict's `kru`
  facts carry `owed` per department.
- **Gone**: the 90-day memory (three history reads per check) and the
  hand-kept removed-cards list (`tasker_removed_cards` — its setting row is
  left in the database, read by nothing; `PUT /api/admin/tasker/removed` and
  its dialog). On `/panel/tasker` a department row's ⋮ → «Kartochkalar
  (Tasker)» SHOWS the department's list per shift, read live (`GET
  /api/admin/tasker/cards?branch_id=`, `tasker.card_overview`): each card
  «4-vazifa» (owed today), «so'ralmaydi», «o'chirilgan» or «olib tashlangan
  dd.mm.yyyy». Nothing there is editable — Tasker's admin changes the cards in
  Tasker, and task 4 follows within 10 minutes.
- **Re-judged on the stored ledger, 3–16 Dec** (1,415 leader-day rows, against
  Tasker's inspections read for 3–17 Dec): 37 failed days pass under the list,
  22 passed days fail. Of the 37, **31 failed only for cards their department
  does not have** and were sent to the give-back (`startup.task4_card_list_dec17`,
  flag `oneshot:task4_card_list_dec17` — 8 Dec's mechanism, now
  `_task4_give_back`): Hamidov O'tkirjon · Бисквит Смазка отдел · 3–8, 10, 11,
  14–16 Dec (11); Tursunboyev Abduqodir · Цех Фасовка 2.21 · 8–16 Dec (9);
  Amirova Elnora · Бисконти Отдел · 8–16 Dec (9); Omonova Zilola · Келес -
  Холодный цех · 4–5 Dec (2). **What it did (17 Dec, 05:07 UTC, read back
  through the report door):** 2 given back by the one-shot — Omonova's two;
  **22 already stood «done» by Shahzoda Maxmurova**, ruled on the leaders'
  objections between 7 and 17 Dec (Amirova 9, Hamidov 3–7 Dec 5, Tursunboyev
  8–15 Dec 8) — a person's ruling is never written over; **7 left to their
  open objections** — Hamidov 8, 10, 11, 14–16 Dec and Tursunboyev 16 Dec,
  no ruling yet (the one-shot leaves a day with an objection in review to its
  judge). Not sent: Tursunboyev's 3–7 Dec (given on 8 Dec), and Yaxshilikov
  Diyorbek's 16 Dec night (his 03:30 round was inspected after his 04:00
  check — the cards exist). The five 8 Dec «also passes» (Karimjonova,
  Normanov, Sarimsoqova, Tapilova) still fail under the list.
- **Stricter from now on.** Past verdicts are never re-judged stricter, but
  these 22 passed days would have failed: Saidova Xosiyatxon · Нарезка Бисквит
  отдел day — the department HAS a Сырье card in every round and none is ever
  inspected (the 90-day rule dropped a section nobody inspected for 30 days) —
  12 days; Слойка Отдел night (Abdirafikov, Eshonkulova, Haydarov, Xoldarova)
  on 10 Dec and Слойка Отдел А2721 night (Donabayev, Murodov) on 14–16 Dec —
  round 3 (00:30) not inspected. Either those inspections start, or Tasker's
  admin removes the cards.
- Tests: `tests/test_tasker.py` `test_task4_owes_exactly_the_cards_the_department_has`,
  `test_task4_removed_and_switched_off_cards`, `test_the_card_list_is_asked_per_department`;
  `tests/test_task4_ghost_giveback.py` `test_the_card_list_giveback_runs_its_own_list_once`.

## Task 4 taken back where Tasker shows no obxod — 1 Sep → 2 Dec (`t4_history`, 2026-12-03)

**DONE 2026-12-03 12:2x — the operator pressed the button: task 4 removed on
1,511 leader-days** (`already_zero` on the preview went 992 → 2,503, nothing
on the list left). 85 left alone: 80 day-shift days an unmapped Tasker
department inspected, 5 a person had ruled on. The module, its preview
endpoint, the one-shot and the button were then DELETED; the list stays in
`AppSetting` `t4_history_list_2026_12_03` (uids + `applied`). What follows is
how it was built.

The operator, 2026-12-03: «Starting from the 1st September, remove the scores
from Task 4 for the days without inspection. They had been lying to us. Make
sure you do it fair.» `services/t4_history.py` (deleted after the tap) found every task-4
day the register COUNTS as done (overlays applied, excluded days and cutoffs
skipped) and judges it against Tasker's КРУ history (`tasker.kru_history`,
read in 31-day pieces; `GET /api/admin/tasker/kru-history` serves it raw).

- **The rule: NOT ONE КРУ inspection** of the leader's shift that day in any
  department their cells sat in (cells on the day: the day's own `cell_id`,
  else `cell_links` leader links on that date; the shift: the unit's). A night
  reads its evening's Tasker day from 12:00 and the next day before 12:00 —
  **Tasker dates by calendar day, proven 2026-12-03**: at 10:55 that day it
  already held 27 night cards of the 00:30 round, which only the night of 2→3
  Dec can have filled. A partly inspected day keeps its score; the 3 Dec «every
  card» rule is NOT applied backwards.
- **Tasker never went quiet**: every day and night of the period had at least
  one department inspecting (day shift ≥ 27 of 31 on its worst day; the night
  shift fell to 1–2 of 14 in late October and rose to 10–18 from 3 Nov). So a
  day with no inspection is a missed obxod, never Tasker's fault.
- **Four groups, ALL removed — the operator's ruling.** (1) no inspection that
  day in a department that inspected before and after; (2) the same on a night
  when under 30 % of the night departments inspected (mostly October); (3)
  after the department's last КРУ inspection on that shift — the platform shows
  no move to the other shift, the leaders kept filing; (4) a department with no
  КРУ inspection on that shift in the whole period (8624 предзаготовка блинчик,
  8225 заготовка самса by day, Слойка Отдел А2721 by night). Every one of them
  sent a Tasker screenshot the AI accepted, so the list they showed was not
  their own shift's: «they were supposed to inspect».
- **Left alone**: a task a PERSON ruled on (an admin's «done», an AI verdict a
  person approved, an open objection — 4 days), and a day-shift day on which a
  Tasker department missing from the cells map inspected («Цех приготовления
  теста 2.21», 14 days of Oct–Nov, 52 days) — somebody may have inspected
  there.
- **The write is the operator's button.** A boot one-shot
  (`startup.report_t4_history`, flag `t4_history_list_2026_12_03_v1`) builds the
  list on production, STORES it (`t4_history_list_2026_12_03`) and DMs a
  summary, the Excel («Remove» / «Kept») and one button; the tap (`t4h:` in
  telegram_bot.py) writes exactly the stored list as `LeaderTaskOverride`
  `done=false`, `set_by` «<who> · Tasker: obxod yo'q», skipping a day someone
  ruled on since. It is an admin ruling: the score drops on every surface that
  reads the register (Monitoring, «Mening o'rnim», «Brigadirlar reytingi»), and
  the leader may OBJECT to it (`rejected_by` "admin"). **No message goes to the
  leaders** — the operator announces it. The rulings alone wake nothing: a
  brigadir's digest is re-sent only when a checklist closes again or `note()`
  runs (an objection ruled, an AI verdict changed), proven on a copy (0 sends
  with 1,814 rulings in place); such an update for a day in the last 14 then
  lists the task-4 change beside its own. To undo: delete the overrides whose
  `set_by` ends with «Tasker: obxod yo'q».
- Kept: `tasker.kru_history` and `GET /api/admin/tasker/kru-history` (the raw
  КРУ history over any period, ≤ 100 days per call).

## «Tasker natijalari» — a department's month (`/tasker-results`, 2026-12-02)

The operator, 2026-12-02 (`/ui-ux-designer`): a page in the Leaders app showing
ONE Tasker department's score day by day over a month, filtered by plant,
shift, brigadirs (several) and department (one at a time), this month by default and any
earlier month on the «‹ month ›» stepper; a line through the day dots and one
line at the month's average. Page key `tasker-results`; reach = the plant the
viewer may see.

- **Open to every production role from 2026-12-08, each on their own scope**
  (the operator: «Leaders only their department and shift. Supervisors only
  their departments and their shift. Shift, top managers everyone»):
  `startup.tasker_results_open` put top-manager · shift-manager · supervisor ·
  leader in the stored access matrix once (flag
  `oneshot:tasker_results_open_dec8`). The cut is `routers/tasker_results._own`:
  a brigadir reads the departments their unit's cells stand in, a leader those
  of the cells they run (`cells.leader_id`), each department with EVERY cell of
  it on the viewer's shift (so KRU counts the same for everyone in it) and
  `/month` forced to that shift whatever `shift` says; a leader's shift is the
  one they work today (`leader_shift.shift_on` — task 4's reading). Managers and
  admins are not cut. `tasker-results` is in `SCOPED_PAGES`, so a personal grant
  at «own» keeps the cut and at «all» lifts it.
- **A filter with nothing else to choose is written down, not offered**
  (2026-12-08, the operator: «If someone can't choose anything else, just don't
  show a selector. Just write down which ones are selected»): one shift, one
  brigadir and one department in the viewer's reach each become an inert
  `static` chip, and a leader's or brigadir's brigadir is always one — named
  from the cells `/departments` marks `own` (theirs). A view with every filter
  fixed has no «Filtrlar» trigger and no ✕; below md static chips are not drawn
  (the panel's rule) — the card names the department and shift.

- **`services/tasker_results.py` + `routers/tasker_results.py`**:
  `GET /api/tasker-results/departments` (the stored map's departments with each
  cell's brigadir, shift and plant — no Tasker call) and
  `GET /api/tasker-results/month?branch&month&shift` (the department must be in
  the viewer's plant, else 404).
- **The score is Tasker's arithmetic over the two КРУ types only** (task 4's):
  a shift-day = the mean of its КРУ cards' day values (Холодильник and Инвентарь
  included — they are part of Tasker's score), a department-day = the mean over
  the shifts read of each shift-day (Tasker's «mean over task types»). A night
  is its day's cards starting 12–23 plus the next day's starting 0–11, so the
  month is read to the day after its last (capped at today). The other types
  («ВНУТРЕНЯЯ ЛОГИСТИКА», «Аудит Алмата КЗ») are not read. My reading — the
  operator ruled only that a shift's cards are its cells'.
- **Which shift**: the shift(s) of the department's cells the filters leave — a
  shift pick, or a brigadir's own shift; both → their mean.
- **A day with no inspection has no dot** and the line joins the dots either
  side (a numeric day axis — ApexCharts cannot join across a null), and a
  faint red stripe stands where it is missing (a past day only); the card
  says how many days of the month so far had one («Tekshiruv bo'lgan kunlar»
  n / the days before today, plus today once it has a score; the rest named). The average is the mean of the dots.
- **A month is KEPT, every department at once** (2026-12-02, the operator:
  «switching months are taking soo long»): one Tasker read of
  `/checklists/daily` holds every department's month, so its shift-day scores
  are stored whole in `app_settings` `tasker_month:YYYY-MM` (~65 KB) and every
  department or month switch is served from there (well under a millisecond
  of work). A month read more than 2 days past its last night is final and
  never read again; the month in progress is re-read once 10 minutes old —
  served from the store meanwhile, re-read behind the answer — and a request
  waits for Tasker only when nothing is kept or the kept copy is over 2 hours
  old (a Tasker failure then serves the kept copy). Opening a month reads the
  month before it in the background, so «‹» finds it kept. One read per month
  at a time (`read`'s lock). It survives deploys; the old in-memory cache
  (`cached_daily`) did not.
- **A switch answers at once** (the operator, 2026-12-02: «When you change the
  months until data loads nothing is changing … the user thinks the selector
  didn't work»): the old month is never kept on screen while the new one
  loads. The chart takes the NEW month's days on its axis at once, the two
  figures turn to placeholders of their final size, a soft blue band
  (`.tr-scan`, index.css; off under reduced motion) sweeps the days while
  Tasker is read, and the line rises in when they land. A month opened before
  shows its kept copy at once and refreshes behind it (the app's offline
  cache).
- No band: nobody has ruled what a good score is, so nothing is painted as a
  verdict.
- **KRU's own audits ride beside the self-score** (2026-12-02, the operator:
  «that chart was meant to compare their own scores with KRU's actual scores.
  KRU doesn't audit everyday. 1-5 times in a month … the same line chart for
  KRU but different color … one average line for it also … compare the
  difference of these 2 average lines»). The chart is two lines — Tasker blue
  (the area, as before), KRU orange — each with a dashed average in its own hue
  and its value printed on that line (Tasker's at the right edge, KRU's at the
  left, so two close averages never collide); the orange that was Tasker's
  average is KRU's now. Above it four figures: «Tasker o'rtachasi» · «KRU
  o'rtachasi» (with how many audits) · «Farq» (Tasker − KRU in percentage
  points, signed, with which is higher — no colour, no verdict) · the days
  inspected, as before. **«Farq» is computed on the page from the two averages
  AS SHOWN** (one decimal each), so the three numbers add up by eye. The
  tooltip names both scores of the hovered day («—» where one has none).
  - **The source is the panel's «По дням» for the KRU type** (`type` 10): every
    audit, 100 % ones too — «Минусы» lists only inspections that lost points,
    so it cannot give an average. `panel_audits.DAY_KINDS` is `{tech, kru}`
    from this day, so the clock, «Yangilash» on «Auditlar» and the card's check
    read and keep it in `panel_audit_days` kind `kru`, like the technical one.
    **Its shape was checked on 2026-12-03** through the report door (`GET
    /api/admin/tasker/panel/peek?report=days&type=10`, November 2026): the
    technical report's table exactly — «#» · «Цех» · one «dd.mm» column per
    day · «Кол-во» · «Среднее» · «Обратная связь», 408 workshop rows, every
    row full length, «Кол-во» equal to its rated days on every row, values
    like «93.68%». 1,245 audits that month (52 at 100 %), all 215 audited
    workshops carrying their panel id; 147 of them name a 3–5-digit code (896
    audits) and so can land on a cell — the other 68 (349 audits) are rooms:
    dispatch, inventory, fridges, freezers, the Keles stores, and «2 - Фасовка
    марьям (кру)», which names no code. `sd_panel.parse_days` still refuses a
    different table (`shape`) rather than misread it, and the page then says
    «KRU o'qilmadi».
  - **An audit counts for the department** when the cell it is placed on — the
    audit KPI's rule, `tech_audit.division_keys` (the first code of ours in the
    workshop's name) against the month's cell map — is one of the department's
    cells (in the viewer's reach) on a shift asked. A day = the mean over the
    shifts asked of each shift's audits that day — Tasker's own arithmetic
    (`tasker_results.kru_scores`). A room on no cell counts for no department.
  - **AXO's areas are not a department's KRU score** (2026-12-16). Maksumov
    Sanjar (Uchtepa, 1-smena) said the 15 Dec dot of «Бисконти Отдел» (54.1 %)
    was not his. It was the panel's workshop #401 «1 - Ахо бисконти 8911
    (кру)», AXO's area at his cell: its name carries 8911, so the placement rule
    put it on 8911, the department's only cell. His team on the panel is #227
    «1 - 8911 бисконти, 7411 - Цех Пирог и печенье (кру) Максумов Санжар,
    Абдукаримов Санжарбек». Two of his five December dots were AXO's (7 Dec
    81.08, 15 Dec 54.05): 83.4 % over 5 audits, 94.0 % over 3 without them.
    Plant-wide, December (read through the report door): 112 of the 623 KRU
    rows came from 53 «Ахо …» workshops (panel ids 347–418, from 1 Dec), and 98
    of them landed on 32 mapped departments. The operator: «leave «Ахо» audits
    out of KRU scoring in by_cell». **`tasker_results.AXO_WORKSHOP`**: the WORD
    «Ахо» in the panel's name, in any case (it matched exactly those 53 and no
    other December workshop). `by_cell` places such a row on no cell, so it
    counts nowhere on this page, in «Hisobotlar»' KRU average (`averages`) or
    in «Brigadirlar reytingi»' KRU (`unit_dots`). The «Auditlar» register
    still places it by its code: `tech_audit.division_keys` is unchanged,
    because the operator chose that over leaving it out of the register too.
    Reading «Ахо» as the АХО department is mine; the panel names no person on
    those rows.
  - **KRU rates the DEPARTMENT, not the cell** (2026-12-05, the operator:
    «everyone is confirming KRU rates the departments not cells … group the
    cells with same date of inspection and the same scores»): the panel writes
    one audit onto a row per cell, so a department's rows of ONE date and ONE
    score (to the hundredth) are one audit — counted once in «KRU o'rtachasi
    · N audit», weighed once in the day's mean, and once in «Brigadirlar
    reytingi»' audit count (keyed by department too, so two departments' audits
    never merge; `kru_days`). Production, November 2026: 1,245 rows, 1,057
    distinct date + score pairs plant-wide, 96 pairs on 2–8 rows. KRU's scores
    are coarse (75 · 83.78 · 100 recur), so two separate audits of one
    department on one day with the same score also count once — the rule as
    asked.
  - **A month whose KRU «По дням» was never read** (every month before this
    deploy, until the clock or «Yangilash» reaches it) is read from the panel on
    a thread when the page asks (`_kru_behind`, both KRU reports of that one
    month, `auto` — a refused login is not retried); the answer says
    `kru.status` `reading` and the page asks again every 10 s until it lands. A
    failed read is tried again only after 15 minutes. `no_login` / `error` are
    said under the KRU figure. A KRU failure never takes Tasker's line down.

- **The rounds, owed against inspected, under the chart** (2026-12-17, the
  operator: «Show missed rounds»). Мясной Отдел's 16 Dec read 100 % on the
  chart and «17 / 17» inspected days while its whole first round (09:30) had no
  inspection, so every leader of it lost task 4 — read through the report door
  (`GET /api/admin/tasker/kru-history`, 10–17 Dec): rounds 2–3 complete, round 1
  done every other day. The score averages the inspections that WERE made, and
  a day counts as inspected with one, so neither could show it.
  - **Kept with the month**: `shift_cards` stores, per department × shift ×
    day, which of task 4's twelve numbered cards (rounds 1–3 × Сырье · Цехни
    текшируви · Логистика · Мойка, `kru_card`) carry an inspection — one bit
    each, read exactly as task 4 reads a day (a night = its day's cards from
    12:00 plus the next day's before 12:00; a night card with no start hour is
    not read). The kept month carries `format` 2; one kept before it is read
    again the first time the page (or the month warm-up) opens it.
  - **Owed = task 4's rule today**: `tasker.kru_required` over Tasker's card
    list (`cached_cards`, 10 min) for each day — a removed card owed on the
    days before its removal. The list has no date a card was ADDED, so a card
    added mid-month is owed on the month's earlier days too, and days before
    17 Dec were judged by the leaders' task 4 under the older 90-day rule — the
    strip can differ from those verdicts there.
  - **`/month` answers `rounds`** (`tasker_results.obxod` → `rounds_of`):
    `{status, days: {iso: {shift: {owed, missing, open}}}, times: {shift:
    {round: "HH:MM"}}, full, judged}`. A shift owing nothing that day is left
    out; `open` = the shift-day is not over (a day shift until its day has
    passed, a night until 09:00 of the next day, `_closed_day`) and is never
    counted missed; `full` / `judged` count days whose every shift is over.
    `times` is each round's start read off the card names (the most common).
    `status` `old` (the month is kept without cards — a re-read failed) or
    `error` (the card list did not answer) — never the score's line down.
  - **On the page**: «Obxod raundlari» under the chart — one row per round
    named by its hour (09:30 · 11:30 · 14:30; a shift caption per shift when
    both are read), one square per day standing under that day of the chart
    (`RoundsStrip`, placed at the plot Apex reports, `events.mounted/updated`):
    green = every card of the round, yellow = some, red = none, dashed = the
    shift still running; «To'liq: n / m kun» red while any day fell short. Under
    it «O'tkazib yuborilgan raundlar» lists every short day newest first in
    words («16.12 · 09:30 raund o'tkazilmagan», «07.12 · 14:30 Сырье, Мойка»,
    «Hech qanday tekshiruv yo'q»), five, then «Yana n kun»; «Barcha raundlar
    o'tkazilgan» when none. The chart's tooltip adds «Obxod done / owed». The
    days figure («Tekshiruv bo'lgan kunlar») is unchanged.
  - Test: `tests/test_tasker_results.py` `MissedRoundsTest` (Мясной Отдел's
    16 Dec at 100 % with round 1 named missing; a night judged at 09:00; a
    department owing nothing not judged).
- **«Hisobotlar» reads both averages over a whole scope** (2026-12-03,
  `tasker_results.averages` — every department's dots pooled; docs/reports-and-ontime.md
  «Tasker, KRU and technical audit averages»), and its rows open this page
  through a link reader: `?month=YYYY-MM` sets the month, `shift` / `brig` the
  saved filters (`taskerResultsLink`, `useUrlScope`).

## The panel's «Минусы» report (`/panel/sdpanel`, 2026-11-17)

The operator asked for a page where they type the login and password of
panel.safiabakery.uz, and for the platform to read EXACTLY
`https://panel.safiabakery.uz/task-factory-reports/cancelled?start=2026-10-01&end=2026-10-31&type=16`.
That panel (Yii2, «Exord Soft») has no API for the report, so
`services/sd_panel.py` signs in the way its form does — GET `/login` for the
`_csrf-backend` token, POST `LoginForm[username]` / `LoginForm[password]`, one
session cookie — and reads that one page. The doors sit on the Tasker router
(`GET` / `PUT /api/admin/tasker/panel`, `POST /api/admin/tasker/panel/fetch`);
the screen is `pages/admin/SdPanelSettings.jsx` (+ `sdPanelText.js`, four
languages). Admin-only, not grantable.

- **The address is a constant** (`REPORT_URL`), the host fixed, redirects never
  followed: a bounce to `/login` is the answer («no_access»), not a place to go.
  The period is fixed to October 2026 because the operator named that address;
  another period is a new ruling.
- **The password is SEALED** (`sdpanel_password`, `web_auth.seal_password`) and
  shown in plain text on the card (the 2026-11-12 token ruling), kept EXACTLY as
  typed (no `clean_token`: a password may hold spaces and dashes). The action
  register records that it changed and its length.
- **One attempt per press**, no retry — a wrong password is never repeated into
  a locked account. Failures are named on the card: `no_login`, `unreadable`,
  `no_csrf`, `refused` (with the panel's own words), `no_access`, `status`,
  `shape`, `network`, `timeout`. Three calls of ≤ 25 s each stay inside
  Cloudflare's 100 s; the DB connection is handed back during the wait.
- **The page is checked before it is read**: the table's ten headers must be
  exactly `HEADERS`, every row ten cells — else `shape`, never a misread
  column. The last read is kept in `sdpanel_last` (rows included, ~250 KB for
  October); a failed read keeps the previous rows (`rows_at`).
- **What a row is**: ONE checklist question that LOST points in one inspection —
  an inspection scored 100 % has no row, so this is not an audit count. Columns:
  workshop (its panel id from the `/task-factory/list?id=` link), inspector,
  day, the inspection's overall %, this question's %, the task (its
  `/task-scheduler/view?id=` — one per checklist section, not per inspection),
  the question (`tr[data-id]`), the comment, «TOP (N)» or blank. No pagination:
  October was one page, 505 rows from 208 inspections over 121 workshops.
  `type` 16 = «Технический аудит», 10 = «КРУ Производство».
  The same report for any period and both types feeds «Auditlar» (`/audits`,
  `docs/audits.md`) through `read_reports` — one login, several paths.
- **Observed on the first read (not acted on):** the panel's workshop id equals
  `public.audit.factory_id` (99 of 110 date + rating matches), but
  `public.audit.division_name` disagrees with the panel's own name for EVERY
  such id (104 of 104, one fixed name per id since 2025). «Texnologlar
  auditi» (docs/kpi.md) picks the cell from `division_name`, so it credits
  audits to the wrong cells. Choosing the cell by `factory_id` through the
  panel's names (its `terminal[]` picker lists all 402) waits on the operator.

### The card becomes «Audit paneli» (2026-11-21)

The operator, on the card above: «admin page doesn't mean it shouldn't be
well-designed». Once «Auditlar» (`/audits`, `docs/audits.md`) read the same
report for any period and both audit kinds, the card's job narrowed to ONE
question — is the platform signed in to the panel and reading it — so it was
rebuilt around that and renamed «Audit paneli» (all four languages):

- **Status first**: one line on the card's own inset — connected and when it
  last read, not set up (and that «Auditlar» stays empty), the password
  refused (the clock is paused, `panel_audits` «refused»), a password that no
  longer opens, or the last failure with its reason.
- **One row, one button**: login · password (still plain text, the Tasker
  ruling) · «Saqlash va tekshirish» when something is edited, «Tekshirish»
  otherwise. It saves, then CHECKS — `POST /api/admin/tasker/panel/check`
  reads the current month of both kinds through `panel_audits.check`, the same
  read «Auditlar» keeps. One quiet line under it says the password is sealed
  and the panel is only read.
- **«Paneldan o'qilayotgan auditlar»**: a row per kind (Texnik audit · KRU) —
  when it was last read or why it was not, how many months are kept, this
  month's minuses, and the row opens that kind on «Auditlar»
  (`panel_audits.summary`, served as `audits` on `GET /api/admin/tasker/panel`).
- **The October table is gone from the card** — every row of it, for every
  period, is on «Auditlar». `POST /panel/fetch` and the stored `sdpanel_last`
  stay for a tab still holding the old card.

