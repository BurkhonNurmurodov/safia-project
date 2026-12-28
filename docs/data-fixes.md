# One-shot data fixes and their records

Moved word for word from the repo-root `CLAUDE.md` on 2026-11-06; the index of every topic file is CLAUDE.md «Where everything else is written (`docs/`)».

## The two shared phones the «no pages» sign-out wiped (`startup.restore_wiped_accounts`, 2026-11-20)

The mini app's «Sahifa biriktirilmagan» screen deleted 10 accounts through an
unconfirmed «Chiqish» (docs/registration.md). By the evening 8 had been
re-approved by hand onto the very profile they held. The operator: «approve only
the ones which were connected and signed out by sudden», then «Apply all four»
for the two shared cell phones left. A one-shot (flag
`oneshot:restore_wiped_accounts_nov20`, `later`, claimed before anything is
sent): approves pending #512 (account 8979389385 «8210 Мясной» → Jumamurodova
Durdona, leader:331) and #515 (8618970324 «Ofor pirojni 1.26» → Ashurov
Shohzod, leader:265) through `decide_registration`, and reconnects
leader:332 Eshquvatova Marjona to 8979389385 and supervisor:11 Talipova Mamura to
8618970324 through `admin.add_user_role` — each held on that phone before the
wipe and not re-registered. Every row is checked to be exactly what production
showed at 22:22 (id, account, profile, still pending); anything else is
skipped and named in the admins' DM. No other pending request is touched.

## Unit «Turdimurodov Nodirjon» joins Aripova Manzura's (`unit_merge_nov02`, 2026-11-02)

The operator: «Remove the Nodirjon Turdimurodov from brigadirs, add his unit to
Aripova Manzura where it belongs. Keep him as a Leader of her.» Asked one by
one: MERGE (0811 joins her unit 1, unit 21 is archived), from TODAY (2 Nov —
she closes that day with 0811's people), A0081 stays typed by hand, the 47
positions with no Команда go with it, his open brigadir-level concern goes to
her, both are told, the report goes to Burkhon. TEMPORARY
`services/unit_merge_nov02.py` (`startup.merge_nodirjon_unit_nov02`, deferred,
both entrypoints, flag `unit_merge_nodirjon_0811_2026_11_02_v1`, record in app
setting `unit_merge_nodirjon_0811_2026_11_02`), ONE transaction with the flag:

- unit 21's catalog, dated from 2 Nov (`pp_catalog.freeze`): every coded line
  «Qo'lda» (per-line `auto_fill` off — Aripova's unit takes the SAP file), the
  lines with no Команда given A0081, typed values carried
  (`production._carry_manual_quantities`);
- 0811's brigadir: a DATED link event 21 → 1 effective 2 Nov 08:00, applied at
  once — 2 Nov on reads her unit, every earlier day his; the catalog follow
  (kicked) moves its positions, today's typed values and people pin;
- unit 21's open concerns → unit 1 (deadline kept); its live documents,
  deletions, clock fixes and placements from 2 Nov → unit 1 (one draft role
  change), an exchange INTO unit 21 → into unit 1;
- his `supervisor:21` registrations removed (`profiles._remove_role_row` — an
  account's active role falls back to his leader one); a `supervisor:21`
  browser login, if any, DISABLED and kept;
- unit 21 held untied from Verifix (`tie_by_hand` — his person 2137 stays on
  leader profile #211 alone) and ARCHIVED (history kept, hidden; un-archive on
  the Profiles tab).

Preconditions block the whole run (nothing written, DMed): the 2 Nov shift-1
window (08:00–20:00 Tashkent) — a boot after it never moves a finished day —,
both units as named, 0811 in unit 21 run by #211, no other cell or leader in
unit 21, the catalog follow on, no refusal from `catalog_refusal`. Every row it
changes or removes is snapshotted into the record. After the commit: the
Jurnal (`production.catalog_bulk_edited`, `org.cell_links_applied`,
`identity.profile_deleted`), a closed 2 Nov live copy of either unit
re-copied, the follows kicked, Aripova and Nodirjon told
(`cell_unit_merged`, `cell_unit_merged_leader`), the report to
`REPORT_CHAT_BURKHON` ~2½ min later (`fx.dm_flag(result)`) with the follow's
outcome. Delete the module, both startup functions and both calls once the flag
reads «done» (or «blocked») and the report has gone. Known and left: his open
Telegram app keeps the brigadir session until relaunched (his DM asks him to);
`supervisor:21` keeps a personal `page.view.production` grant, inert while
nobody holds it.

## Elnora's profile takes her deputy's history (`leader_merge_nov04`, 2026-11-04)

The operator: Maksumov Sanjar's leader Amirova Elnora (#254) was away
(attendance 19 Jun → 25 Oct); a leader profile was made for her deputy Malikov
Xasan (#430), who ran 8911 from 15 Oct; «merge the actual leader's current
profile with his zam's history». Both profiles sat on ONE shared Telegram
account (@Biskonti_8911, rows 107 / 447), so #254's own Jul–Oct days were
already Xasan's work. Asked: Verifix corrected (Elnora seated in 8911, Egasi
from 3 Nov); 15 Oct counts Xasan's 100% day; #430 retired, the account stays
on Elnora. TEMPORARY `services/leader_merge_nov04.py`
(`startup.merge_leader_elnora_xasan` → `_leader_merge_job`, both entrypoints):
a DRY run (v4.418.5, flag `leader_merge_elnora_xasan_2026_11_04_dry_v1`)
DMed the plan to Burkhon; the apply (v4.418.6, flag `…_apply_v1`, record in
app setting `leader_merge_elnora_xasan_2026_11_04_apply`, every moved id kept
for an undo by hand) runs between 21:00 and 06:00 Tashkent, ONE transaction
with its flag, refused (`blocked`) unless Verifix seats Elnora in 8911 and the
data is as the dry run read it:

- #430's 21 days → #254; on 15 Oct #254's 10% day (5453) is parked on #430.
  Automatic checks on #430's dates SWAP date by date (#254's «no checklist»
  rows go to #430), so each side keeps one row per date · cell · task; a
  swapped row waits on a 1900 date inside the transaction (the unique keys).
- Photos, camera late shots, late proofs, AI verdicts, objections, the
  day-report ledger and override labels follow their DAY.
- Concerns held or filed by #430 and his tasks → #254 (role ref 447 → 107);
  an in-flight bot capture too.
- 8911's «Boshqaruvchi» = #254 from 15 Oct: one APPENDED dated event (src
  manual) — /cells/:id shows both 15 Oct events.
- #430: role row 447 removed from the shared account (active role → 107),
  browser login disabled, cutoff from 14 Oct. The profile is KEPT.
- Left with #430 (authorship): comments, chat messages, read marks, ojidaniya
  entries, bell rows, activity, the Jurnal, «who filed» on objections.
- NOT changed: #254's own 14 Oct day (10%) still counts; past digests are not
  re-sent; nobody but Burkhon is told. Jurnal: `identity.profiles_merged`.

Delete the module, both startup functions and both calls once the apply flag
reads «done» (or «blocked») and its report has gone.

## 7331's two leaders → Majidov Ozodjon (`leader_merge_nov10`, 2026-11-09)

The operator: «stop these 2 leaders and keep their history; make Majidov Ozod,
a worker on this unit, manager of the cell and keep their history as his
own». Read first through the report door (production and the stored Verifix
org, 9 Nov): Akbarov Tursunali's unit (#18, shift 2); Yuldashov Nodirbek
(#298, Verifix 2920 «Лидер», dismissed 16 Oct, cut by the sync from 17 Oct)
and Haydarov Zaynobiddin (#436, Verifix 30678 «Кондитер», picked as 7331's
«Boshqaruvchi» on 17 Oct); MAJIDOV OZODJON XAMID O'G'LI (Verifix 2918,
«Кондитер» in 7331, no profile; his Telegram account had held #298 from 7 Sep
and was unassigned on 9 Nov). Asked: Majidov runs 7331 from the night of
9 Nov (the operator picks him on the cell form, which creates his profile);
17 Oct, which both held, counts Haydarov's 95% day (Yuldashov's 15% day,
already cut, goes with #298); «Lider o'rnida», as Verifix's job says; the two
old profiles are DELETED.

TEMPORARY `services/leader_merge_nov10.py` (`startup.merge_leader_majidov_7331`
→ `_leader_merge_7331_job`, both entrypoints, flag
`leader_merge_majidov_7331_2026_11_10_v1`, record in app setting
`leader_merge_majidov_7331_2026_11_10` with every moved id and a snapshot of
every deleted row) runs ONCE, one transaction with its flag, refused
(`blocked`) unless the data is as read. v4.455.1 held it for 10 Nov 11:00–19:00
(so Haydarov could not file while his history moved); the same evening the
operator had made the pick and unbound both profiles' Telegram accounts and asked
it done at once — v4.455.2 runs it from 9 Nov, 09:00–24:00:

- The pick, through `cell_register.pick_manager`, when the cell form's was not
  made — the profile tied to Verifix 2918 is the survivor either way.
- Every day of #298 and #436 → Majidov, but #298's 17 Oct (5659); a date
  Majidov filed himself keeps his own day. Every automatic check follows its
  day (a check stays only with the SAME leader's staying day); photos, late
  proofs and shots, AI verdicts, objections (and «who filed» one as the
  leader), the day-report ledger and overrides' label follow their day.
- Concerns held or filed and tasks → Majidov (role ref = his approved row,
  else none); #298's excluded day (26 Aug) re-keyed to him; #298's cutoff
  deleted.
- Majidov owes from 11 Jul (#298's creation — a set `owes_from` decides
  alone, so the history counts as it did) and carries #298's spelling as an
  alias (the three sheet-era rows «YULDASHOV NODIRBEK», 2–4 Aug).
- 7331's dated «Boshqaruvchi» reads him on every past day: a mark on 12 Oct
  with `prev` = him (the first event's `prev` answers every earlier day), and
  events on 13 Oct and 17 Oct after the ones naming #298 / #436.
- Then #298 and #436 are deleted the Profiles tab's way (role rows — the
  accounts that held nothing else go with them — browser sessions and login,
  config), after a check that nothing filed is left on them but the staying
  days. Authorship stays under the old names: comments, chat messages, read
  marks, bell rows, activity, the Jurnal. Jurnal: `identity.profiles_merged`
  and one `identity.profile_deleted` per profile. The report goes to Burkhon.

Tested on two copies of the 9 Nov local snapshot (with and without the pick,
with a same-date clash); the first run caught Haydarov's 17 Oct checks
staying behind and a login row deleted under its own session bump.

**APPLIED on 9 Nov at 19:30** (v4.455.2): Majidov is profile #458 (owes from
11 Jul, alias «Yuldashov Nodirbek Kadamboy O'g'li»), holding 88 days, 185
automatic checks, 530 photos, 843 AI verdicts, 13 objections (4 open), 97
concerns held (10 open) and 77 filed, 2 tasks, 1 late proof and the 26 Aug
exclusion; 7331's link events 209–211. Destroyed, as ruled: #298's 17 Oct day
5659 and its 3 photos. #298 and #436 are deleted. The record (every moved id,
both profiles' snapshots) stays in app setting
`leader_merge_majidov_7331_2026_11_10`. The module and its startup wiring were
deleted in the next release.

## Cell 9123's 5 October counts for Raximova Kamola (`cell_day_fix_oct05`)

The operator (2026-10-06): cell 9123 was moved to its new unit (Yogmirov Feruz)
on 5 Oct but was meant to move from the 6th. The cells register is not dated, so
the move stands from 6 Oct; only the one STORED day after it is put back.
TEMPORARY `services/cell_day_fix_oct05.py`, `startup.fix_cell_9123_oct05` (flag
`cell_9123_oct05_to_raximova_2026_10_06_v2`, both entrypoints): 5 Oct's
`attendance` rows of 9123 move to Raximova Kamola's unit (`manager_id` only) and
that day's «Davomat» routing names her unit as a this-day-only move, so a later
Save keeps them; nothing is re-projected. v1 refused the whole cell over any one
worker and went silent, so 9123 stayed on Yogmirov. v2 holds back PER WORKER only
one named by a pending request / draft document on that unit's day, or split
across another cell, moves everyone else, and re-checks every 10 minutes (job
`cell-9123-oct05-fix`, until 13 Oct) until nothing is left; with no row saved
yet it pre-routes the batch cell and waits. Every distinct outcome is DMed to
the operator's chat once. Refuses outright only when the cell or the unit does
not resolve once. Logged as `attendance.cell_day_moved`. NOT moved: ojidaniya
(read by the cell's CURRENT unit, for every past day), concerns, the leader's
checklist. Delete the module, the startup function and both calls once the flag
reads «done».
v1 and v2 never landed for a reason no test caught: the report-only lookup of
the cell's leader compared `leader_task_days.date` (a STRING) with a date and
raised, rolling the move back each pass (fixed in v4.254.3; report-only reads
now run in savepoints). Its status was printed into every deploy's job log by
a TEMPORARY step of `.gitea/workflows/deploy.yaml` (`backend/diag_cell_9123.py`);
the step and the script were removed on 2026-10-23 once the flag read
`done:12`. The one-shot itself still waits to be deleted.

## Four units change brigadir (`plan-brigadir-change-oct24`, 2026-10-24)

The operator (2026-10-24): unit 9 «Mirmaxmudova Munira» goes to Raximova
Kamola, unit 6 «Suvonov Elshod» to Erkanboyev Zafarjon, unit 5 «Suvonov Elshod
OF» to Suvonov Elshod, unit 10 «Raximova Kamola» to Niyozov Izzatilla — the
ten rulings (rename in place, from 24 Oct, the two men keep their leader
profiles until Verifix lists them as brigadir, units 6 and 10 held untied with
the sync's cell-move suggestions blocked, unit 5 named exactly «Suvonov
Elshod», the holder changes, leaders and the new brigadirs told, shipped as a
one-shot) are recorded whole in `docs/plan-brigadir-change-oct24.md`.

- **Step one is a READ** (this build, TEMPORARY): `startup.report_brigadir_change_state`
  → `services/brigadir_change_report_oct24.py` DMs the operator, once, the
  four units' rows, hand ties and Verifix persons, their cells, leaders and
  Telegram holders (every other role of those accounts), browser logins and
  translation overrides on the names, the two men's leader profiles and cells
  4112 / 9412, who Verifix puts over each unit's cells, the open sync items
  about them and the five people as the stored org lists them — as text and
  as a .txt file. The production SSH read-only path was not reachable from the
  session that planned the change, so the change one-shot is written against
  this report, never against a local copy. Flag `brigadir_change_state_2026_10_24_v1`;
  delete the function, the module and both entrypoint calls with the change.
- **Step two is the change one-shot** (v4.328.0, TEMPORARY):
  `startup.apply_brigadir_change_oct24` → `services/brigadir_change_oct24.py`,
  written against that report. Preconditions first (the four names as they
  are, the Verifix persons behind units 10 / 5 / 6 / 9 checked BY NAME, the
  two men still leaders of their units, every new brigadir already holding
  their unit) — any failure blocks the whole run and DMs the problems. Then
  ONE transaction with the flag: the four renames with their role rows (the
  translation re-key of `_rename_profile` deliberately NOT used — a brigadir
  REPLACEMENT must not hand one person's Cyrillic spelling to another; the
  spellings nobody carries go into `name_aliases`, their `name.*` rows are
  deleted, «Raximova Kamola» and «Suvonov Elshod» are kept off units 10 and 6
  as aliases per ruling 6); three supervisor rows removed (Munira's only
  role — the account goes with it); three account display names corrected;
  unit 9 hand-tied to Kamola's Verifix id, units 10 and 6 held UNTIED with
  the kind «Brigadir o'rnida»; browser logins follow the people (Munira's and
  Suvonov's unit-6 login deleted, Kamola's re-keyed to unit 9 with its token
  version bumped; units 6 and 10 have none until an admin creates them);
  photos follow the people (unit 10's face → unit 9, each man's leader face →
  his unit); Munira's coming `new_unit` sync item pre-dismissed. After the
  commit: a Jurnal row per unit (`org.brigadir_changed`), Kamola's photo
  from Verifix (`fetch_photo_now`), the notifications `brigadir_changed` (the
  unit's leaders, `unit` = the OLD name) and `brigadir_appointed` (the
  brigadir's own account, bell row on the unit profile) — once, their own
  flag — and the admins' DM (its own flag PER RESULT — a «failed» DM never
  silences the «applied» one a retry produces; a send failure is retried).
  One copy applies it (a transaction-scoped advisory lock, the flag re-read
  under it). Telegram app sessions already open keep their old role claims
  for up to 24 h or until relaunch (pre-existing: the JWT carries
  `role_id` and nothing revokes it); browser sessions end at once. Flags
  `brigadir_change_2026_10_24_v1`, `…_notify`, `…_dm`.
- **A unit held UNTIED by hand keeps its cells against Verifix's brigadir**
  (`verifix_sync.Ctx.untied_units`, `unit_held_untied`): the pass raises no
  `brigadir_differs` for a cell whose unit a person untied, and an item
  already queued is refused (`unit_untied`). **And a Verifix brigadir who
  stands over a held-untied unit's cells names no unit for a cell with NONE**
  (`held_over`): a cell the pass creates under Kamola's or Suvonov's workshop
  would otherwise be suggested into the unit their id is tied to NOW (9 / 5),
  not the one whose workshop it stands in; a person decides. Any unit a
  person unties by hand gets this, by design. Tying the unit lifts it — when
  Verifix lists Erkanboyev / Niyozov as brigadir: FIRST retire or untie the
  man's leader profile (a Verifix person is tied to a profile OR a unit —
  `tie_by_hand` refuses a unit tie while a profile holds the id), THEN tie
  unit 6 / 10 to him on «Verifix sinxron» (ruling 4).
- **`name_map`**: both Suvonov pins («SUVONOV ELSHOD VALIJON O'G'LI»,
  «XAYRULLO O'G'LI ХABIBULLO») and the «Abdugamitov Muhammad» relabel name
  unit 5, «Suvonov Elshod», now — every row naming Suvonov is unit 5's.
- **Left to the admin, named in the DM**: Erkanboyev's account also holds
  unit 5 since 12 Sep; two pending claims on unit 10; browser logins for
  units 6 and 10.

## A unit that changed brigadir keeps its sheet history (`SHEET_NAME_ERAS`, 2026-11-12)

The operator (2026-11-12), on the /zagruzka «Full calculation» table for
26–31 Aug: the units whose brigadir changed lost their history, «coz they
don't download for the unit, they download for the supervisor». The sheet
tables (`production_data`, `headcount_data`, `downtime_data`,
`leader_checklists`) store the PERSON's spelling, and every reader resolves it
to the unit that carries that name TODAY. After the 24 Oct change
(«Four units change brigadir» above) «Рахимова Камола» resolved to unit 9 and
«Сувонов Элшод» to unit 5, so unit 9 showed Kamola's unit-10 days (Munira's
were overwritten) and unit 5 Suvonov's unit-6 days, while units 6 and 10 read
empty. That broke ruling 2 (past scores follow the unit).

- `name_map.SHEET_NAME_ERAS` — (the sheet's EXACT spelling, the new
  brigadir's first day, unit id): a row under that spelling dated before the
  day is that unit's. The four Oct 24 units are in it.
- `name_map.rekey_sheet_eras` re-files such rows under the unit's name as it
  is NOW. The three wipe-and-reload syncs (source, shift report, leaders) run
  it before they commit, and `startup.rekey_sheet_eras_boot` (`later`, both
  entrypoints, permanent, idempotent) runs it on every boot. Readers are
  unchanged.
- **A future brigadir change that hands a person's name to another unit adds
  its rows to `SHEET_NAME_ERAS`**; the next deploy re-files what is stored.
- Exact spellings, never the folded name: a re-filed row carries a unit's
  Latin name, which folds to the same skeleton as the Cyrillic spelling
  («Raximova Kamola» / «Рахимова Камола»), and a folded match would move
  Munira's re-filed rows on to unit 10 on the next pass.
- **The Quality register too** (the operator, the same day: «apply the same
  date rule to quality and concerns»). A record goes to its cell's unit on its
  date first, which already followed the unit; only the «Отв. бригадир»
  fallback matched by name. `name_map.era_unit(name, day)` matches the
  register's passport form against the same `SHEET_NAME_ERAS` persons (an exact
  folded name wins; on a tie the plain name beats one with a unit tag, so
  «SUVONOV ELSHOD VALIJON O'G'LI» is unit 6, not the OF unit) and
  `quality_attribution.Resolver` uses it before today's match. This narrows
  ruling 6 to records from 24 Oct on; «XAYRULLO O'G'LI ХABIBULLO» stays
  unit 5's. On the 9 Nov copy 4 of 7,837 records moved: Munira's 3 blank-code
  records from nobody to unit 9, and 1 Suvonov record from unit 5 to unit 6.
- **Concerns needed nothing.** Every concern stores its unit id
  (`brigadir_manager_id`) when it is filed, and every reader counts by that id.
  On the copy, unit 10 keeps Kamola's 317 earlier concerns and unit 6 keeps
  Suvonov's 383. `brigadir_name` is the person who answered at the time, and
  it stays that way.
- Not covered: ARC also matches by name, and nobody asked for it.
  `cell_perenaladka` is stored per cell, so nothing moved there.

## A role switch carries the profile's keyed rows (`_rekey_profile`, 2026-11-10)

Adi Ro'ziyev (profile #360) was hand-tied to Verifix 2501 on 5 Nov as a
Top-menejer, and his Verifix photo came with the tie. An admin later switched
him to shift-manager and the photo vanished. The switch keeps the
`role_profiles` row, so the tie (`vfx_employee_id`, `verifix_ties` kind
`profile`) stayed. But everything stored BY KEY (`_PROFILE_KEY_REFS`: photo,
browser login, capabilities, page permissions, ui prefs) stayed under
`top-manager:360` while the profile became `shift-manager:360`. The sync then
never fetched the photo again, because `vfx_meta.photo_set` said it was
already stored.

- `admin_switch_role` now moves those rows to the new key (`_rekey_profile`)
  on every switch, supervisor ends included. A row already under the new key
  is an orphan, since no live profile held that key, so it is dropped first.
- `startup.heal_switched_profile_keys` (`later`, both entrypoints) moves rows
  that earlier switches stranded to the profile's current key, unless that
  key already holds one. It is idempotent. TEMPORARY: delete it and both calls
  once it has run on prod.

## `public.audit` stood three times over (`clean_audit_reloads`, 2026-11-11)

`public.audit` is written by something outside this codebase (owner
`safia_prod_rw`), and that writer APPENDS the whole history on every load
instead of replacing it. On 11 Nov the table was three insert transactions —
8,346 rows (audits to 3 Nov), 8,373 (to 4 Nov), 8,452 (to 8 Nov) = 25,171,
8,450 of them distinct. October's audit counts read ×3 and November's
averages were skewed (its days stood ×3, ×2 and ×1).

Checked on production before anything was deleted: every one of the 16,719
rows of the two older loads has an identical twin in the newest load — all
seven columns, and as many times as it stands in its own load (two old audits
are a real identical pair inside each load, and both of each pair stay).

- `tech_audit.drop_older_loads` keeps the newest load and deletes the older
  ones, in ONE statement that repeats that check and deletes nothing when an
  older row is missing from the newest load.
- `startup.clean_audit_reloads` runs it once (`app_settings`
  `audit_reloads_cleaned_nov11` = the rows deleted); a refused run leaves the
  flag unset and says why in the log.
- **The copies come back at the writer's next load** — the fix that lasts is
  upstream (replace, not append). The operator approved this one deletion, not
  a standing one; cleaning again is deleting that flag's row, or a new ruling.

## Two roster fixes from the lost-workers audit (`startup.fix_lost_workers_nov20`, 2026-11-20)

The operator: «Audit every single lost workers and the reason for it and if we
need to add them to their day or not», then «Yes, fix both». The audit read
both «Yo'qolgan xodimlar» lists (26 + 14 rows, the same on production that
evening) and found two cases with a clear answer. Runs once (flag
`oneshot:lost_workers_fix_nov20`), every row named by its id; a row that no
longer reads as production showed it refuses the whole run and the flag stores
`{"refused": why}`. One transaction with the flag. The flag's value is the
record: the three removed rows in full (the undo), the documents, the new id.

- **5 Sep, Axmedova Munisa (unit 20) — three workers were counted twice.**
  Mamayeva Raxima, Maxmudova Ugiloy and Sayfullayeva Shoxsanam were sent home
  early («Uyga qaytarilgan», documents 3705–3707, a timed → task move below
  the 2-hour minimum): off the roster by rule, their hours kept as nameless
  rows 138826 / 138827 / 138831. The documents never recorded that (`applied`
  empty — document 3702 of the same minute did), so the general check called
  the three «lost» and the repair button put them back on 8 Sep (rows 140289–
  140291) beside the nameless ones. The fix deletes the three named rows and
  writes on each document the record 3702 carries (`side: below_min`,
  `task_blanked`, `leftover_id`) — without it the page lists them as lost
  again and one press of repair re-creates the doubles; with it a cancel of
  the document restores the row in place.
- **13 Sep, Raximova Kamola (unit 9) — Babayeva Umida was never written.** Her
  one-person cell 8218 first came in a file uploaded on 14 Sep 09:24 and the
  day was closed at 11:28 before the cell was saved. Her file row (batch row
  60822: 14:43–18:43, 4.0 h) is copied in the way a Save writes one. Not
  through Save itself, which rebuilds the unit's whole day from the file.
- **Document 4027 the same evening** (`startup.mark_sent_home_doc_nov20`, flag
  `oneshot:lost_workers_doc4027_nov20`, the operator: «Yes, clear it»):
  Sayfullayeva, 11 Sep, sent home after 46 minutes (0.76 h) — the same
  unrecorded blanking, with nothing doubled yet. The document gets the same
  record, naming her nameless row 147516 BY ID (147512 beside it in the cell,
  0 h, is document 4023's); no roster row is touched. The page then lists
  nobody as «lost».
- **Left as they are**: her 12 Sep (absent — nothing to count) and the cell's
  `pending` mark in the 12 and 13 Sep files. The 12 workers of 30 Jun
  (document 875) have no stored hours and wait on a Verifix read. Both days
  were closed and stay closed; nobody was notified; September's figures for
  the two units move by 3 people / 5.26 h down and 1 person / 4 h up.

## Two dismissed leaders lose their Telegram link (`unbind_ended_leaders_nov13`, 2026-11-13)

From v4.502.0 a Verifix dismissal takes a leader's accounts and browser login
off the profile («A leader who left is ENDED by Verifix» in
`docs/cells-and-org.md`). The five leaders the sync dismissed before that kept
theirs; three still held a Telegram registration. The operator («Yes, remove
both»): Usmonjonov G'iyosjon (leader:269, dismissed 23 Aug, last filed 20 Aug)
and Nabiyeva Gulnora (leader:319, dismissed 20 Oct, last filed 8 Oct).

- TEMPORARY `startup.unbind_ended_leaders_nov13` (`later`, both entrypoints,
  flag `oneshot:unbind_ended_leaders_nov13`): every registration of the two
  profiles removed as a delete removes it (`_remove_role_row` — an account
  with no other role goes with it), only while the profile is still ended; a
  Jurnal row `identity.profile_unassigned` per profile, the admins DMed. The
  browser login is NOT touched (not asked; the report door cannot see it).
  Delete the function, its flag constant and both calls once the flag is set.
- **Left as it is: Akramov Dilshodbek** (leader:292) — Verifix dismissed him
  on 1 Oct, yet his profile filed until 9 Nov and holds two registrations. Most
  likely rehired under a NEW Verifix record, which the tie (to the old one)
  cannot follow; the operator is asking HR.

## The guest Fozilova Dilafruz sees two pages (`startup.grant_dilafruz_pages`, 2026-11-13)

The operator: the new guest Fozilova Dilafruz, head of AXO, is to see
«Smena kunligi» and «Zagruzka fayli» — a guest, view only, «if we change
something I'll say it later». A one-shot (flag
`oneshot:guest_dilafruz_pages_nov13`, `later`) puts `page.view.shift-daily`
and `page.view.production` on her GUEST PROFILE (`apply_profile_perms`, so the
Permissions tab shows them and the capability audit records them), both at
«all»: a guest hangs on no unit, so «own» would show her an empty «Zagruzka
fayli». No action grant, no SAP-codes grant, no role change. She is found by
folded name among `role_profiles` guests; anything but exactly ONE match
grants nothing. The admins get a DM either way, naming the profile and her
guest request's status.

## …then Dilafruz sees «Konteynerlar» only (`startup.dilafruz_containers_only`, 2026-11-13)

The same afternoon the operator moved her to the new containers page
(`docs/shift-report.md` «Konteynerlar»): «make it visible for her too, and
remove these pages — make it just one containers». A second one-shot (flag
`oneshot:guest_dilafruz_containers_nov13`, `later`, after the first) on her
guest profile, through `apply_profile_perms`: grants `page.view.containers`;
revokes the two grants above; and DENIES `page.view.downtime` — «Ojidaniya»
reached her outside those grants (the guest role's row on the role × page matrix or an older
grant), so it is closed for her profile alone and every other guest keeps
what the role opens. The deny shows on the Permissions tab like any entry;
taking it off there gives the page back. Same «exactly one match» rule and
admin DM as the first.

## …and «Konteyner berish» for her (`startup.dilafruz_container_flow`, 2026-11-14)

The operator: «show this page for Fozilova Dilavruz, she is the member of AXO
and she has to create the requests». A third one-shot (flag
`oneshot:guest_dilafruz_container_flow_nov14`, `later`) on the same guest
profile, same «exactly one match» rule and admin DM: grants
`page.view.container-flow` (docs/containers-flow.md — AXO's steps: issuing,
manual requests, settling a dispute). Nothing she held is revoked.

## Nuriddin aka → «Konteyner berish» as Logistics (`startup.nuriddin_container_logistics`, 2026-11-14)

The operator: Dilafruz «should not choose the brigadirs, she has to choose
Nuriddin aka, he is the guy from logistics, and Nuriddin aka has to choose the
brigadirs». A one-shot (flag
`oneshot:idle_owner_nuriddin_container_logistics_nov14`, `later`) on the ONE
«Kutish mas'uli» (`idle-owner`) profile whose name holds «Nuriddin»: grants
`page.view.container-logistics` (docs/containers-flow.md), which also makes
him an addressee of AXO's requests. Not exactly one match → nothing changes
and the admins get a DM saying so. Nothing he held is revoked.

## Cat E → Nuriddin aka (`startup.nuriddin_cat_e`, 2026-11-18)

The operator: for idle time, «make visible Cat E» to Nuriddin. A «Kutish
mas'uli» reads `/downtime` and `/idle-cell` through the categories he OWNS
(docs/ojidaniya.md, «WHO answers for a waiting category»), so the one-shot
(flag `oneshot:idle_owner_nuriddin_cat_e_nov18`, `later`) makes his ONE
`idle-owner` profile the owner of Cat E, added to whatever he already owns.
One owner per category, so a previous owner of Cat E is replaced; the admin
DM names them and lists every category he now sees. Not exactly one matching
profile → nothing changes and the admins are told. Once: a later
re-assignment on «Kutish mas'ullari» sticks.

## Yusuf aka reads idle time like Nuriddin aka (`startup.yusuf_sees_nuriddin`, 2026-11-18)

The operator: «idle time for yusuf aka make it same with Nuriddin aka». A
category has ONE owner, so Yusuf is not made a second owner of Cat E: a
one-shot (flag `oneshot:idle_owner_yusuf_sees_nuriddin_nov18`, `later`) links
his ONE `idle-owner` profile to Nuriddin's through `idle_scope.sees_as`
(docs/ojidaniya.md, «A profile may READ another owner's categories»). He reads
whatever Nuriddin owns, live, plus his own; the name printed beside the
category stays Nuriddin's. Not exactly one profile each → nothing changes and
the admins are told.

## Telegram on for the container requests (`startup.container_flow_notify_on`, 2026-11-15)

The operator: «turn on the telegram messages for nuriddin aka». A one-shot
(flag `oneshot:container_flow_notify_on_nov15`, `later`) sets
`container_flow.notify_logistics` = 1 — the «Sozlamalar» → «Telegram
xabarlari» switch of «Konteyner berish» (docs/containers-flow.md). From then a
new or cancelled request DMs its logistics person. The admins get a DM naming
each addressee and how many Telegram accounts hold their profile (none = the
bell row only). Once: an admin who switches it off later is not overridden.

## The «Konteynerlar» TV board for shift- and top-managers (`startup.containers_tv_managers`, 2026-11-15)

The operator: «add tv mode for shift managers and top managers». The board
(`/containers`, its «TV rejimi» — docs/shift-report.md) was admin-only. The
STORED role × page matrix names every page, so moving the default
(`DEFAULT_PAGE_ACCESS["containers"]` is now `["top-manager", "shift-manager"]`)
would not reach production by itself: a one-shot (flag
`oneshot:containers_tv_managers_nov15`, `later`) adds the two roles to the
stored `containers` list, as ticking them on the org chart's «Ilovalar» would, and DMs the
admins what it added. Once: unticking them later sticks.

## «Qabul» for the brigadirs, and their card (`startup.container_receive_brigadirs`, 2026-11-15)

The operator asked how brigadirs accept containers and which pages to open
for them, and answered «Yes, both» to: open «Qabul» to brigadirs, and tell
them in Telegram when containers are split to them. A one-shot (flag
`oneshot:container_receive_brigadirs_nov15`, `later`) adds `supervisor` to
the STORED access of `container-receive` (the default moves with it) and sets
`container_flow.notify_brigadirs` = 1, then DMs the admins. Once: an untick
or an «off» later sticks. docs/containers-flow.md.

## No idle time for Davron Kuldimirodov (`startup.davron_no_idle_time`, 2026-11-18)

The operator, right after the container step below: «remove from him idle time».
The step finds the same profile the same way (`_davron_profile`) and does two
things:
- It puts a personal DENY on his profile for the two ojidaniya pages: /downtime
  (which carries «Kutish yechimlari») and /idle-cell. The pages are closed
  whatever his role opens, and stay closed for whoever holds the profile.
- It releases every ojidaniya category he answered for. Those categories are
  left with NO owner, so no «Kutish yechimlari» reminder reaches him.

His container access is untouched. An admin profile is never denied, and the
admins' DM says so if his profile turns out to be one. If no profile is found,
nothing changes and the step tries again on the next start. It runs once (flag
`oneshot:davron_no_idle_time_nov18`). It reopens like any personal entry: lift
the deny on his «Shaxsiy vakolatlar».

## The Almaty plant, its unit and its catalogue (`startup.add_almaty_plant`, 2026-11-20)

The operator: «We have add our factory which is in Kazakstan. Here I have the
catalogue for the supervisor in there, please add this catalogue» — with the
supervisor's own form, «Almata zagruzka» (SKU · Трудоемкость · Команда; 83
positions: team A 53, B 12, C 18).

Production held two plants that day, Uchtepa and Keles, and no unit for
Kazakhstan. That was learnt from a one-shot report, read by Abbos and since
removed: the report door answered `bad_key` to the cloud environment's key,
also after the key was saved again. Keles's one unit (Axmedova Munisa) holds 82
other lines and was left alone. Asked one question at a time, the operator
ruled:

- «Claude creates them» — the plant, the unit and the catalogue in one deploy.
- The plant is **«Almaty»** (code Almaty · ru Алматы · uz Olmaota).
- Nobody is named as its supervisor yet, so **the unit is named after the
  plant**, on shift 1. It is renamed on its profile page once somebody is.

`services/almaty_plant.apply` is the whole change and adds only what is absent:

- **The plant**, found by its code, else added after the last tab.
- **The unit**: a new one with the next id, shift 1, «Zagruzka hisoblanadi»
  OFF like every unit created after 2026-10-04. It has no cells and no Verifix
  people, so an ON unit would read blank on every загрузка table. «Zagruzka
  fayli» is not gated by that switch and opens for it. If a person made the
  plant by hand first and it holds ONE live unit, that unit is used.
- **The catalogue**, only into a unit that holds none (`pp_catalog.is_empty`).
  A first catalogue has no older one to keep, the import's own rule.

What the catalogue is:

- **No SAP codes.** The form's «SKU» column holds names, so every line is keyed
  by its name (`pp_calc.daily_key`) and no SAP upload reaches it
  (`pp_calc.takes_sap`). ПЛАН and ФАКТ are typed, as on every unit since 5 Nov.
- **Команда is the team as the form writes it: A, B, C** — not a SAP work
  centre and not a cell code. Their штатка is the form's team block, 2 · 2 · 1,
  which adds up to its «kelishi kerak edi» 5. The slots the form lists with no
  people and no position (A1–A4, B1–B4, C1) are not registered.
- The form's ПЛАН column is one day's quantities, not catalogue, and is not
  read. Names are the form's with stray spaces dropped; the spelling is left
  alone.

A state it cannot write into without a guess changes nothing: several live
units on a hand-made plant, or a live unit named «Almaty» on another plant.
The admins' DM says why and where to load the catalogue by hand. It runs once
(flag `oneshot:almaty_plant_catalog_nov20`); only a crash leaves it to try
again on the next start. Tests: `tests/test_almaty_plant.py`.

**Still to do by hand**, when the plant is staffed: tie the unit and its cells
to Verifix, give each cell its team (`cells.sap_code` is what
`cell_lookup.by_sap` joins a Команда on, per unit), and switch «Zagruzka
hisoblanadi» on. (The unit was named the same day — the next section.)

## …then the Almaty unit is Akramova Munisa's, «Brigadir o'rnida» (`startup.name_almaty_unit`, 2026-11-20)

The operator, once the unit stood under the plant's name: «We dont have
supervisor in Almaty, but we have lider who is in place of supervisor, her name
is AKRAMOVA MUNISA AKMAL QIZI».

That is the platform's «Brigadir o'rnida»: a person who runs a unit under a
leader's job (`supervisor_kind` "acting", `services/supervisor_kind.py`). So
`almaty_plant.name_head` changes two things on the plant's one live unit and
nothing else — its shift, plant, catalogue and «Zagruzka hisoblanadi» stay:

- **The name** becomes «Akramova Munisa Akmal Qizi» — the operator's spelling
  put through `verifix_org.profile_name`, the way the register spells every
  Verifix person, so the live sync's tie run can pair the unit with her. It
  goes through the profile page's own rename (`profiles._rename_profile`), so
  an account already bound to the unit reads the new name too.
- **«Lavozim»** becomes «Brigadir o'rnida», written as a person's answer
  (`set_manual`): no Verifix check overwrites it.

Only the placeholder name is replaced. A unit that somebody already named
after another person, a namesake unit elsewhere, or no unit on the plant
change nothing, and the admins' DM says to set the name and «Lavozim» on the
profile page by hand. It runs once (flag `oneshot:almaty_unit_akramova_nov20`),
after `add_almaty_plant` in both entrypoints. Tests: `tests/test_almaty_plant.py`.

She is not bound to the unit by this: she registers in the bot and picks the
unit's profile like every brigadir, and an admin approves.

## …and the unit's second form replaces its catalogue (`startup.replace_almaty_catalog`, 2026-11-21)

The operator, with the same form sent again («Almata_Abbos.xlsx»): «Put this
Almata Catalog instead of current one».

What the second form says, against the first:

- **84 positions** (was 83). «Сосиска Булочка Замарозка» is written
  «СосискаСлойка Булочка Замарозка»; «СосискаСлойка Булочка Гп» (4.2) is new;
  «Балиш Гп» is 3.7 (was 3.4) and «Сосиска Булочка Гп» 3.1 (was 4.2). The
  other 79 lines are the same name and Трудоемкость.
- **Команда is a NUMBER now: 8898 · 6866 · 9888** — every line that was A is
  8898 (54 lines), every B 6866 (12), every C 9888 (18), one to one. The
  form's team block was not retyped — it still lists A · B · C with 2 · 2 · 1
  — and its legend names them: «A-Замарозка гп», «B Сендвич Круассан»,
  «С Передзагатовка». So the штатка is 8898 — 2, 6866 — 2, 9888 — 1.
- Still no SAP codes; ПЛАН is again one day's quantities and is not read.

Production's state could not be read first: the report door answered `bad_key`
to the cloud environment's key again (64 characters, SHA-256 starting
`c7b29959` — a key, but not the one whose digest production holds). So
`almaty_plant.replace_catalog` is written to hold whatever stands on the unit,
and it is an EDIT of the catalogue, made the way the page's own edits are,
never a wipe:

- **Dated** (`pp_catalog.freeze`, «A catalog edit counts FROM NOW ON»): the
  days before the shift in progress keep the first catalogue, A · B · C, and
  every number on them. Shift 1, so a deploy before 20:00 counts from that day
  and one after it from the next. Only a unit holding no catalogue at all
  takes the form for every day.
- **A line that keeps its NAME is edited in place** — Команда, Трудоемкость,
  its place in the list. Its row stays, and with it whatever a person set on
  it since: «O'lchov birligi», the container capacities, a SAP code. The name
  is all the form says about a code-less line, so it is the one match that is
  not a guess. «Сосиска Булочка Замарозка» → «СосискаСлойка …» sits on the
  same row of the form with the same Трудоемкость and is still NOT followed:
  a match by position is the thing `pp_calc.line_keys` rules out. It is one
  line removed and one added.
- **A line the form does not name goes**: a live one is deleted, an archived
  one stays in the archive under its team's new Команда. A line the form names
  that sits in the archive comes back live, as an import brings it back.
- **The teams are renamed, not re-made**: the row that was A becomes 8898 (B →
  6866, C → 9888), keeps a capacity somebody tuned and takes the form's
  штатка. A work centre no line names any more is removed.
- **What a person typed from the start day on follows its line**
  (`production._carry_manual_quantities`, the page's own carry): a line's
  Команда is part of the key its ПЛАН / ФАКТ / «Kontiner krishka» / «Navbat»
  are stored under, and every line's changes here. The day's «Odam soni» and
  штатка pins follow their team's new Команда too. A letter on a line is
  dropped, as on any line moved to another work centre.

It changes nothing, and tells the admins to load the form through the import
by hand, when the plant has no unit or several, or when positions ever moved
with a cell into or out of the unit (`pp_catalog_moves` — the import treats
those line by line, and the plant has no cell another unit held). It runs once
(flag `oneshot:almaty_catalog_form_nov21`), after `add_almaty_plant` and
`name_almaty_unit` in both entrypoints; only a crash leaves it to try again.
The admins' DM names the day it counts from, what was added, removed and
retimed, how many typed values moved, and which of the three teams no cell
answers for yet. Tests: `tests/test_almaty_plant.py`.

**Still to do by hand**: each Almaty cell's «SAP kodi» on «Yacheykalar» must
be its team — 8898, 6866 or 9888 — for the Команда to be joined to the cell
(`cell_lookup.by_sap`); then «Zagruzka hisoblanadi» on.

## …and its four cells, on that unit (`startup.add_almaty_cells`, 2026-11-21)

The operator: «we're adding Almaty Plant … for 2 or 3 days we don't calculate
workload for them. Nor the leader owes a check-list for now. But we need to add
the cells» — with a screenshot of Verifix's tree: **«Алмата Фабрика»** (division
1761, under «Производство») holds 8898 Комплектация, 6866 Сборка
сэндвичей-круассанов, 9888 Предзаготовка and 6668 Холодильная и морозильная
камера. Then: «attach all cells to the unit».

Production's stored org (read through the report door, Burkhon's tap) showed
exactly those four divisions under it and **none a cell of ours**: the live
sync creates a cell only for an open Verifix cell «people work in»
(`verifix_sync.plan_pass`), and nobody is hired there yet. So
`almaty_plant.add_cells` makes them, once (flag
`oneshot:almaty_cells_nov21`, after the steps above in both entrypoints):

- each on the plant's one live unit (so they sit in the plant — a cell's plant
  is its unit's), tied to its Verifix division by id (`vfx_division_id`,
  `vfx_meta`), named by Verifix's name without the code, so the sync follows
  them from its first pass;
- **«Zagruzka hisoblanadi» OFF** on each (`in_load` false): no загрузка is
  calculated, and a leader whose cells are all off and who filed nothing owes
  nothing (`leader_load`, `docs/checklist-not-counting.md`) — the sync's new
  leader profiles start UNCLAIMED too (`leader_owes`). **The switch to
  switch on when the plant goes live is the cells' «Zagruzka hisoblanadi»
  (and the unit's)**, not a cutoff to lift;
- **«SAP kodi» = the cell's own code for 8898 · 6866 · 9888** — they ARE the
  catalogue's teams (the legend of the second form), so each Команда now joins
  its cell (`cell_lookup.by_sap`); 6668, the cold room, is no team and has none.

A code that is already a cell is left as it is and named in the admins' DM;
no single unit on the plant changes nothing. Tests: `tests/test_almaty_plant.py`.

This closes the second form's «Still to do by hand» for the SAP codes; the
Verifix people, the leaders and «Zagruzka hisoblanadi» stay for when the plant
is staffed.

The unit's «Zagruzka fayli» container columns (sig'im · soni) were opened for
it on 2026-11-22 (`startup.container_cols_almaty`) — the record is in
`docs/production-quantities.md`, beside the brigadirs' personal grants.

## Mamatov Jumanazar → the same access as Maksudov Alisher (`startup.jumanazar_like_alisher`, 2026-12-01)

The operator: «can you give access same access for Mamatov Jumanazar like
Maksudov Alisher». Read from production first (the report door): both are
GUEST profiles — Alisher `guest:470` (no longer the brigadir unit of 20 Nov),
Jumanazar `guest:478`, one approved Telegram account each, no grants on either
login. So the role opens the same for both, and what differs is the personal
entries on the POSITION. One step, once (flag
`oneshot:jumanazar_like_alisher_dec01`, `later`, after Asqar's):

- **A mirror, like «Shaxsiy vakolatlar»'s copy.** Alisher's entries AS THEY
  STAND on his live profile (`_alisher_profile`, `perms_for_profile`) — grants
  with their scopes, blocks as blocks — and any entry Jumanazar holds that
  Alisher does not is cleared (he held none). On 1 Dec that is: the Logistics
  page `container-logistics` («Konteyner taqsimlash») and the «Konteynerlar»
  board granted at «Hammasi», `/downtime` and `/idle-cell` DENIED.
- **Consequence**: the Logistics page makes him one of the logistics people —
  every AXO request reaches him in Telegram, with «Qabul qilish», like the
  others.
- A profile closed out of `/downtime` answers for no ojidaniya category
  (Davron's and Asqar's rule): any he had is released, and the admins' DM
  names them.
- On the position, never the login — it holds in a browser and the Android
  app too.

How the profile is found: the ONE live unit or role profile whose name has
both a «Mamatov…» word and a «Jumanazar…» word; with two, the one that is not
a leader (Verifix's twin). If that settles on nobody, or Alisher is not found
or holds nothing (an empty source is never mirrored — it would strip the
target), nothing changes: the admins get the names that matched and the step
runs again on the next start.

## Karimov Asqar → containers like Maksudov Alisher, and no idle time (`startup.asqar_containers_no_idle`, 2026-11-22)

The operator: «Karimov Asqar can you make his profile same with Maksudov
Alisher for container app, and remove IDLE time from his page». One step,
once (flag `oneshot:asqar_containers_no_idle_nov22`, `later`, after
Alisher's step):

- **Containers.** It copies Alisher's own `page.view.container*` grants AS
  THEY STAND, read off his live profile (`_alisher_profile`). Today those
  are the Logistics page (so «Konteyner taqsimlash»), the «Konteynerlar»
  board the 21 Nov step gave every logistics person, and the watch key. If
  Alisher cannot be found, or holds no Logistics page, it copies Nuriddin
  aka's (`_nuriddin_container_grants`). The Logistics page makes Asqar an
  addressee AXO can pick and one of «Hammasi». He gets the request messages
  in Telegram, since logistics messages are on.
- **No idle time.** This is Davron's step: `/downtime` (with «Kutish
  yechimlari») and `/idle-cell` are DENIED to his profile, whatever its role
  opens. Any ojidaniya category he answers for is released (no owner), so no
  «Kutish yechimlari» reminder reaches him either. The admins' DM names the
  categories released.

How the profile is found:
- It searches live units (`managers`, not archived) and live role profiles
  (no `ended_on`).
- It takes the one whose name has BOTH a «Karimov…» word and an «Asqar…»
  word (Askar, Асқар, Аскар — q folded to k). «Abdukarimov» folds to its own
  word and never matches.
- With two such, it takes the one that is not a leader (Verifix's twin).

If nothing settles on one profile, nothing changes. The admins get the list
of names that matched, and the step runs again on the next start.

## Maksudov Alisher → «Konteyner berish» as Logistics, like Davron (`startup.alisher_container_logistics`, 2026-11-20)

The operator: «Maksudov Alisher can you add the container page for him». He
is a brigadir («Снабжение 2-смена»), so he already had «Qabul». Asked which
page, the operator picked «Logistics, like Davron» over «Konteynerlar» and both.

The step is Davron's, with the same grants: Nuriddin aka's personal
`page.view.container-*` grants, the Logistics page always among them
(`_nuriddin_container_grants`, which Davron's step now shares). So he becomes
an addressee AXO can pick and one of the people a request «to everyone»
reaches. He gets their Telegram messages, since logistics messages are on.
His brigadir role and «Qabul» are unchanged.

How the profile is found:
- A brigadir's profile is his UNIT: `supervisor:<managers.id>`, named on
  `managers`, not a role profile. A first version looked only at role
  profiles; its test printed the logistics name as «supervisor:6», which is
  how the gap showed. So the step searches live units (not archived) AND live
  role profiles (no `ended_on`).
- It takes the one whose name has BOTH a «Maksud…» word (Maqsudov and
  Максудов fold to it) and an «Alisher…» word. A bare «Alisher» is never
  enough, because there are many.
- With two such, take the one that is not a leader (Verifix's twin).

If nothing settles on one profile, nothing changes. The admins get the list
of names that matched, and the step runs again on the next start. On success
the admins' DM gives the profile, its Telegram accounts and the logistics
people AXO can now choose from. It runs once (flag
`oneshot:alisher_container_logistics_nov20`).

## Davron Kuldimirodov → «Konteyner berish» like Nuriddin aka (`startup.davron_container_logistics`, 2026-11-18)

The operator: «I added Davron Kuldimirodov, make the container app the same as
Nuriddin's». Nuriddin's container access is a set of PERSONAL grants, so the
step copies every `page.view.container-*` grant on the Nuriddin profile that
holds the Logistics page onto Davron's profile. The Logistics page is always
included, so Davron becomes an addressee AXO can pick and is one of the people
a request «to everyone» reaches. Davron's other grants are left as they are.

How the profile is found:
- Among live profiles (no `ended_on`) whose name has a «Davron…» word, take the
  one also spelled Kuldimurodov / Qo'ldimurodov / Kuldimirodov.
- With two such profiles, take the one that is not a leader. Leaders come from
  Verifix and are never added by hand.
- With no surname match, take the only non-leader «Davron».

If nothing settles on one profile, nothing changes. The admins get the list of
names that matched, and the step runs again on the next start, so it lands once
the profile exists. On success the admins' DM gives the profile, how many
Telegram accounts hold it (zero means he hears no request yet), and the
logistics people AXO can now choose from. It runs once (flag
`oneshot:davron_container_logistics_nov18`).

## Yusuf aka → «Konteyner berish» as Logistics too (`startup.yusuf_container_logistics`, 2026-11-16)

The operator: «add the container app like for Nuriddin — Yusuf aka is the same
person as Nuriddin, and Fozilova Dilafruz can choose two people». The same
one-shot as Nuriddin aka's (flag
`oneshot:idle_owner_yusuf_container_logistics_nov16`, `later`) on the ONE
«Kutish mas'uli» profile whose name holds «Yusuf» (`_idle_owner_profiles`):
grants `page.view.container-logistics`, which opens «Konteyner berish» to him
and makes him the second addressee on AXO's «Yangi so'rov». Not exactly one
match → nothing changes and the admins get a DM saying so. Nothing he held is
revoked.

## Extra container requests closed to the brigadirs again (`startup.container_extra_brigadirs_off`, 2026-11-18)

The afternoon after opening it, the operator: «can you remove for supervisors
the ask-for-more option for now, we will add this thing later». A one-shot
(flag `oneshot:container_extra_brigadirs_off_nov18`, `later`, wired right after
the opening one so a fresh database ends closed) takes `supervisor` out of the
STORED access of `container-extra` (the default goes back to `[]`) and DMs the
admins. Once: a reopen on the org chart's «Ilovalar» later sticks. The feature itself is
untouched. docs/containers-flow.md.

## Extra container requests open to the brigadirs (`startup.container_extra_brigadirs`, 2026-11-18)

The brigadirs' request for extra containers through AXO shipped admin-only on
the morning of 18 Nov (v4.584.0). Asked whether to open it now or after an
announcement, the operator answered «Open it now». A one-shot (flag
`oneshot:container_extra_brigadirs_nov18`, `later`) adds `supervisor` to the
STORED access of `container-extra` (the default moves with it) and DMs the
admins. Once: an untick later sticks. Nothing else was switched — AXO's
message about an ask (`notify_extra`) and the brigadir's answer
(`notify_brigadirs`) were already ON. docs/containers-flow.md.

## Container alerts on for the shift managers (`startup.container_flow_managers_alerts_on`, 2026-11-17)

The alerts «Konteyner berish» sends to the shift managers — a request not
split by its deadline, a brigadir still unconfirmed 30 minutes after the
reminder — shipped switched off on 16 Nov (v4.576.0), waiting for the
operator's word. On 17 Nov the operator answered «Yes, switch on». A one-shot
(flag `oneshot:container_flow_notify_managers_on_nov17`, `later`) sets
`container_flow.notify_managers` = 1 and DMs the admins how many shift-manager
profiles now hear them. Once: an admin's «off» on «Sozlamalar» → «Telegram
xabarlari» later sticks. The other three switches are untouched.
docs/containers-flow.md.

## The 13 Nov window edits count from 13 Nov (`startup.date_window_edits_nov13`, 2026-11-13)

On 13 Nov 15:36–16:09 Shahzoda Maxmurova set all 13 task windows of three
shift-2 leaders of Ergashev Muxriddin's unit — Davlatov Shoxruxjon (270),
Abdusamatov Firdavs (271), Murodjonov Jamoliddin (315) — the 39 `ltask.window_set`
rows of the register. They were written minutes before a window write could be
dated (docs/checklist.md «A change of a task's hours counts FROM A DAY»), so
every earlier night of theirs was re-judged against the new windows. None of
the three had a window of their own before (no window edit of theirs since the
register began, 23 Aug), so the fix records each as a `LeaderTaskRuleChange`
from 2026-11-13 with `before` = none, and re-derives the verdicts: the nights
before 13 Nov are judged by the unit's hours again. A pair whose live window no
longer matches the logged one, or that already carries a dated change, is
skipped and named. The flag row `oneshot:date_window_edits_nov13` holds
`{dated, skipped, moved}`; the admins are DMed. The function is a one-shot and
can go once the flag is set; its rows are history and stay.

## The 12 cells the Verifix sync hid count for October (`backdate_dispatch_cells_october`, 2026-11-13)

1711, 1811, 4712–4714 and 4721–4727 stood in Verifix all October, but our
cell sync took each one's CLOSED coded twin and never created the cell
(fixed in v4.497.0, docs/verifix.md «A unit Verifix re-made is the OPEN
record»). Created on 13 Nov, they stood on October's map with no «Egasi»
and were missing from October's frozen turnover list, so October scored them
for nobody while HR's October file credited their leaders. The operator: «Of
course, go ahead».

- **Checked first**: our frozen 31 Oct staff list (`turnover_month_people`)
  seats the same «Лидер» in each unit as Verifix does today — 1811
  Egamshukurov, 4713 Masharipova, 4714 Nazarov, 4721 Xushvaxtiyeva, 4725
  Xaydarov, 4727 Qaxorov; 4712 has two (Baxtiyorov, Saidov) and stays without
  an owner; 1711, 4722, 4723, 4724, 4726 have none.
- **What it does, once** (TEMPORARY `startup.backdate_dispatch_cells_october`,
  flag `oneshot:dispatch_cells_october_nov13`, `later` in the lifespan, both
  entrypoints): for each of those six cells whose current «Egasi» is still the
  31 Oct person, an `owner_id` link event effective 1 Oct (src `verifix`, so
  the sync keeps deciding it from now on; `vfx.backfill`). Then the 12 cells
  are added to October's frozen turnover `cell_map` (only codes it lacked),
  and every kept answer is dropped. Nothing after 1 Oct is changed; the flag
  stores which owners were dated, which were skipped and which cells joined.
- A cell counts as existing on every past day unless it was archived, so
  nothing had to be dated for the cells themselves.
- **Consequences**: October's «Liderlar KPI» credits those six leaders; their
  turnover, foreign objects, compliance and audit count for them; Quality
  records of October naming these cells now attribute to them as their
  «Egasi» of the day. Delete the step, its flag constant and both calls once
  the flag is set.

## Ibragimjonov Farrux stops counting from 16 Nov (`startup.farrux_cutoff_nov16`, 2026-11-21)

Farrux (profile 260, Niyozov Izzatilla's unit, 9123's «Egasi») was moved by
Verifix to «Отдел технологов», Департамент по продукту и технологиям, as
Технолог. The transfer journal starts on **16 Nov** but HR posted it on
**20 Nov** (a schedule change from 19 Nov came with it). So the sync only saw
the move on 20 Nov, and its «no cell» cutoff reads 20 Nov
(`docs/checklist-not-counting.md`, «An «Egasi» released counts too»). The
operator: «His scores shouldn't be calculated starting from 16th».

- **What it does, once** (TEMPORARY `startup.farrux_cutoff_nov16`, flag
  `oneshot:farrux_cutoff_nov16`, `later` in the lifespan, both entrypoints):
  checks that profile 260 is still a leader named Ibragimjonov Farrux, then
  does what «Liderni hisobdan chiqarish» does. It sets his cutoff from
  16.11.2026 with the reason «Verifix: 16.11.2026 dan Texnologlar bo'limiga
  o'tkazilgan (Технолог)», drops any AI reviews queued from that day, tells him
  and his brigadir, writes a `leader.cutoff_set` Jurnal row and DMs the admins.
  If the name doesn't match, nothing changes, the admins are told, and it tries
  again on the next start.
- **It is a PERSON's cutoff** (`set_by` = «system (one-shot 2026-11-21)»), so
  the sync never moves or lifts it. If he ever runs a cell again, a person
  lifts it on «Hisobga olinmaydi».
- **Consequences**: 16–19 Nov leave both sides of his average and his unit's
  results, including the day he filed (19 Nov). Days before 16 Nov are
  unchanged. Delete the step, its flag constants and both calls once the flag
  is set.

## Cell 4412's 08:10–15:50 wait was not a stop (`startup.idle_4412_not_stopped`, 2026-11-22)

The operator, with the stop window open: «by mistake this is written in the
cell stopped, can you change it to cell not stopped». The record is cell 4412's
«Xolodilnikdan mahsulot kutish» (Cat A), 08:10 → 15:50 (7 h 40), reason
«MALINA 3», filed «To'xtaganda».

- **What it does, once** (TEMPORARY `startup.idle_4412_not_stopped`, flag
  `oneshot:idle_4412_not_stopped_nov22`, `later` in the lifespan, both
  entrypoints): the screen named no date and the build machine could not read
  production, so the step looks for the row by what the screen did name — cell
  4412, Cat A, 08:10 → 15:50, approved, filed as stopped, on a day of
  1–22 Nov — and sets `stopped = False` only when that is exactly ONE row. It
  writes an `idle.interval_edited` Jurnal row (source system) and DMs the
  admins the day it found.
- **Anything else changes nothing and is reported**: two or more such rows
  (the DM lists each with its day and number), none at all, or one that is
  already «To'xtamaganda» (corrected by hand meanwhile). The flag is set
  either way — a second look needs a new flag.
- **The day's close is not asked** (`idle_lock`): the page refuses an edit on a
  closed day, this is the operator's own correction.
- **Consequences**: the 7 h 40 leave the cell's stopped minutes for that day,
  so that day's ojidaniya, its загрузка and everything read from them
  (/downtime, «Kutish yechimlari», the cost tab) drop by it on their next
  read or recalculation. The solution written to the
  stop stays on the record, but «Kutish yechimlari» lists only the stopped
  half, so the stop leaves its «Muammolar» list. Delete the step, its
  constants, `tests/test_idle_4412_fix.py` and both calls once the flag is set.


## The typed cell-concern names matched to Verifix people (`startup.match_concern_workers_nov23`, 2026-11-23)

Every worker-filed concern typed before the name picker
(`docs/tasks-and-concerns.md`, «A cell concern's NAME is picked from Verifix»)
is matched ONCE (AppSetting `oneshot:concern_workers_matched_nov23`, its value
the counts) by `concern_workers.match_history`: the people `attendance` holds
in the concern's cell on its `entry_date`, then the day either side (a night
shift; `entry_date` is the server's UTC day), then its unit that day. A match
sets `worker_id` (the directory's one employee id for that folded name — none
for a namesake), writes the Verifix name over `worker_name` and
`concern_owner`, and keeps the typing in `worker_typed`. Uplifted rows
included. On the 9 Nov copy: 5,983 rows → 5,371 matched (2,171 spellings → 1,039
people), 612 left as typed (two who fit — «Madina» in a cell of two Madinas —
or nobody, e.g. «Sarsenova Yulduz» for SARSENOVA JULDIZAY). Undo per row:
`worker_name = concern_owner = worker_typed, worker_id = NULL, worker_typed =
NULL`.


## Four brigadirs' 23 Nov plan and headcount carried into 24 Nov (`startup.carry_plan_nov24`, 2026-11-24)

The operator, after the 06:00 container figures came out thin: «put the plan
and the workers for today getting information from yesterday to know the
number of containers for Sultonova Umida, Xakimov Ruslan, Aripova Manzura and
Talipova Mamura». AXO asks at 06:00 for 08:00 (docs/containers-flow.md «A plan
written the day before gives the 06:00 figures»), and the hour's figure needs
the day's ПЛАН and each team's «Bugungi fakt».

ONCE (flag `oneshot:plan_carry_nov23_to_nov24`), through
`services/plan_carry.carry_day(db, unit, 23 Nov, 24 Nov)`, on every active unit
whose name holds the surname and the given name (`_plan_carry_units`, folded
to Latin — «Хакимов» is «xakimov»; «Abdutalipova» is not Talipova):

- **ПЛАН** only into a unit-day with NO typed plan for the 24th (no
  `pp_line_daily.plan_override` > 0, no legacy `pp_daily.plan_override` > 0):
  every line the 23rd planned gets the same ПЛАН, and its «Navbat» where the
  24th's row has none. A unit that typed even one line for the 24th (Talipova
  had) keeps its plan exactly — a partial carry would add products nobody
  planned.
- **«Bugungi fakt»** per work centre: only where the 24th has no people pin for
  that centre (whole or any group), and only on a centre the 24th plans
  (`zagruzka_source.planned_wcs`, the «Odam soni» form's rule) — then the
  23rd's pins of that centre as they were. The ШТАТКА pin, ФАКТ, «Kontiner
  krishka» and the efficiency are never copied.
- Under the quantities lock (`pp_catalog.NS_QTY`, shared — the `/override`
  door's). Booting after 24 Nov (Tashkent) it copies nothing and says so.

The admins get one report: per unit, how many lines were copied (or «24-noyabr
rejasi bor — tegilmadi»), each copied headcount, the centres left as the
brigadir typed them and those skipped for having no plan; a brigadir with no
matching unit is named so it is done by hand on «Zagruzka fayli». **What it
does to the day**: the copied figures are the day's typed values — the
загрузка, «Bajarish %» and the KPIs read them until the brigadir retypes; a
retyped value simply replaces the copy. Undo: clear the 24th's ПЛАН /
«Bugungi fakt» for those units on «Zagruzka fayli» (the rows the copy made are
plain typed values). Not a standing rule: every other day and unit is untouched.

## The 29 unconnected guest profiles deleted (`startup.drop_unconnected_guests`, 2026-11-24)

The operator: «delete all not connected guests except PwC». «Bog'lanmagan» on
the Profiles tab's «Mehmonlar» = a guest profile with no pending or approved
request. Production held 29 that day (read through the report door): 26 job
seekers whose requests were refused BEFORE 9 Nov, when a refusal started
deleting the guest (`docs/registration.md` «A rejected guest is deleted»), and
3 an admin made on 17 Nov that nobody claimed (Ayupov Asomiddin, Kadirov
Baxodir, Olimjonova Odinaxon). The operator confirmed all 29. PwC has an approved
holder, so it was never among them; neither was Jahongir Umurzokov's pending one.

- **The ids are pinned** (`_UNCONNECTED_GUESTS`, id + name), never re-derived:
  a guest who files a request or is renamed before the boot is left alone and
  named in the report. A `later` step, flag `oneshot:drop_unconnected_guests_nov24`.
- **Exactly the panel's profile delete**: each one's rejected requests go
  through `profiles._remove_role_row` (the Telegram account goes too when that
  was its only role), then `_purge_profile_key`, then the profile. Nobody is
  messaged; the admins get one report (deleted · left).
- **Nothing undoes it.** The 26 can file a new guest request; the bot mints a
  fresh profile.

## The first shift's 24 Nov plan carried into 25 Nov (`startup.plan_copy_nov24`, 2026-11-24)

The operator, the evening of 24 Nov: «copy the plan from today 24.11.2026 and
put this plan to the 25.11.2026 too, these two days are similar and their plan
too. make it happen for all supervisors workload file», then «do this only for
1st shift».

ONCE (flag `oneshot:plan_copy_nov24_to_nov25_shift1`), on every active unit
whose `managers.shift` is 1 — every plant — through
`services/plan_carry.carry_day(db, unit, 24 Nov, 25 Nov, people=False)`:

- **ПЛАН only**, by the 23 → 24 Nov carry's rule (above): into a unit-day with
  NO typed plan for the 25th — a unit that typed even one line for the 25th
  keeps its plan exactly, a partial copy would add products nobody planned —
  each line with its «Navbat» where the 25th's row has none.
- **Not copied**: «Bugungi fakt» (`people=False`, the parameter this step
  added — the 23 → 24 carry is unchanged), ФАКТ, «Kontiner krishka». Second-
  shift units are not touched. A unit whose 25th is closed is skipped; booting
  after 25 Nov (Tashkent) copies nothing and says so.
- Each unit copied writes one «Reja qo'lda tuzatildi» row in «Jurnal» (system).
  The admins get one report: copied (with the number of positions), kept
  (already planned for the 25th), no plan on the 24th, closed.

**What it does to the day**: the copied figures are the 25th's typed ПЛАН — the
загрузка, «Bajarish %», the hourly containers and the KPIs read them until the
supervisor retypes; a retyped value simply replaces the copy. Undo: clear the
25th's ПЛАН on «Zagruzka fayli». Plans typed for the 24th AFTER the deploy are
not followed. Not a standing rule: every other day and unit is untouched.

**…and the headcount too** (`startup.people_copy_nov24`, flag
`oneshot:people_copy_nov24_to_nov25_shift1`). The operator, right after: «also
copy the odam soni for 1st shift too». The plan step had already run, so a
second one-shot: `carry_day(..., plan=False)` — the headcount half alone (the
`plan` parameter this step added). Per work centre, only where the 25th has NO
people pin for it (whole or any group) and only on a centre the 25th PLANS (the
«Odam soni» form's own rule); then the 24th's pins as they were. ШТАТКА is never
copied. Same units (active, shift 1), a closed 25th skipped, nothing after
25 Nov. One «Ish markazi qo'lda tuzatildi» row in «Jurnal» per unit copied; the
admins' report «1-smena odam soni · 24 → 25 noyabr» names per unit the centres
copied, those the supervisor had typed, and those with no plan on the 25th.
Undo: clear the 25th's «Bugungi fakt» on «Zagruzka fayli».

**…and again a day on, 25 → 26 Nov, ПЛАН only** (`startup.plan_copy_nov25`,
flag `oneshot:plan_copy_nov25_to_nov26_shift1`, 2026-11-25). The operator, the
same words one day later: «copy the plan from today 25.11.2026 and put this
plan to the 26.11.2026 too … for all supervisors for the shift 1». The plan
copy is now ONE helper, `startup._shift1_plan_copy(flag, src, dst)` — the
24 → 25 step calls it with its own flag (already spent, so it does nothing),
and a further day is one more three-line one-shot with a new flag. Same rule:
active shift-1 units, only a unit-day with no typed plan for `dst`, «Navbat»
where empty, no headcount, a closed `dst` skipped, nothing once `dst` has
passed. Report «1-smena reja · 25.11 → 26.11».
The operator, asked whether the headcount should follow: «Yes, copy it» —
`startup.people_copy_nov25` (flag `oneshot:people_copy_nov25_to_nov26_shift1`),
through the headcount helper `startup._shift1_people_copy(flag, src, dst)`
(`carry_day(..., plan=False)`, the 24 → 25 step now calls it too). Same rule as
24 → 25: per work centre, only where the 26th has no people pin and plans the
centre; ШТАТКА never. Report «1-smena odam soni · 25.11 → 26.11».

**…and 26 → 27 Nov, both at once** (`startup.shift1_copy_nov26`, flags
`oneshot:plan_copy_nov26_to_nov27_shift1` and
`oneshot:people_copy_nov26_to_nov27_shift1`, 2026-11-26 evening). The operator:
«can you do it for tomorrow too, and the plan and the people». One step calls
the two helpers in order — the plan FIRST, so the 27th already plans the
centres the headcount needs (a centre the 27th does not plan gets no people,
the «Odam soni» form's rule). Two admin reports, «1-smena reja · 26.11 →
27.11» and «1-smena odam soni · 26.11 → 27.11».

**…taken back for five supervisors** (`startup.undo_copy_nov27_five`, flag
`oneshot:undo_copy_nov27_five`, 2026-11-26 23:00, minutes after the copy). The
operator listed Artikova Masuda, Suvonov Elshod, Talipova Mamura, Aripova
Manzura, Niyozov Izzatulla: «remove the plan and odam soni from them». Every
active unit whose name holds the surname and the given name (folded to Latin,
`fold_name`; «Abdutalipova» is not Talipova). On the 27th only, and ONLY what
the copy wrote: a row is the copy's when its `updated_at` falls in the copy
step's own transaction (within 10 minutes before that step's flag stamp) AND it
still holds the 26th's value — a ПЛАН (and the «Navbat» it brought), a people
pin. A line or count the supervisor typed before the copy, or changed after it,
stays. A row left empty is deleted. The admins' report names, per unit, the
lines and counts removed, what was kept as typed, and any name no unit matched.

**…and 30 Nov → 1 Dec** (`startup.shift1_copy_nov30`, flags
`oneshot:plan_copy_nov30_to_dec01_shift1` and
`oneshot:people_copy_nov30_to_dec01_shift1`, 2026-11-30 23:00). The operator:
«can you make plans for tomorrow getting from today and people too. dont touch
the plan who already filled it». Plan first, then people, as on 26 Nov — and
ONE thing tighter: a supervisor who had already typed ANY plan for 1 Dec is
left alone ENTIRELY, the headcount copy skips their unit too (read before the
plan copy runs, `plan_carry.has_plan`; the people helper's new `skip`). On
26 → 27 such a unit could still take the 26th's people on a team it planned and
left uncounted.

**…and 3 Dec → 4 Dec** (`startup.shift1_copy_dec03`, flags
`oneshot:plan_copy_dec03_to_dec04_shift1` and
`oneshot:people_copy_dec03_to_dec04_shift1`, 2026-12-03 19:00), the same words
again («dont touch the plan who already filled it … just for shift one»). The
30 Nov step's body is now ONE helper, `startup._shift1_copy_day(plan_flag,
people_flag, src, dst)` — filled supervisors read first, then the plan, then
the people with them skipped — so a further day is one three-line one-shot.

**…and 4 Dec → 5 Dec** (`startup.shift1_copy_dec04`, flags
`oneshot:plan_copy_dec04_to_dec05_shift1` and
`oneshot:people_copy_dec04_to_dec05_shift1`, 2026-12-05 00:37 — run just
after midnight, so the 5th is already «today»), the same words and rule.

**Suvonov Elshod alone, 7 Dec → 8 Dec** (`startup.suvonov_plan_dec07_to_dec08`,
flag `oneshot:suvonov_plan_dec07_to_dec08`, 2026-12-08 08:20). The operator
wrote «for 07.12 getting from 08.12»; asked, they chose 7 → 8. His unit reads
ПЛАН from SAP since 7 Dec («ПЛАН из SAP», `services/sap_qty`), so a typed ПЛАН
on a SAP-coded line would be ignored — ONLY his code-less lines
(`pp_calc.is_local_key`) are copied, with «Navbat» where the 8th has none; a
code-less ПЛАН already typed for the 8th leaves the unit untouched; no people.

It copied nothing — he had no code-less ПЛАН on the 7th — and the 8th showed no
plan at all, because no SAP file for the 8th had come. Offered «use 07.12's SAP
plan until the file comes» or «wait», the operator: «Use 07.12 SAP plan» →
`startup.suvonov_sap_plan_dec07_to_dec08` (flag
`oneshot:suvonov_sap_plan_dec07_to_dec08`): the 7th's SAP snapshot ПЛАН
(`pp_daily.plan_qty`) written onto the 8th for his unit only, as a STAND-IN —
only when the 8th held no SAP plan yet, ПЛАН only (`actual_qty` 0, ФАКТ is typed
there), no typed value touched. A «both» upload for the 8th restates the day
and replaces it; a plan-only one overwrites the pairs it carries. The pairs
written are in the flag's value (`written`), for an exact take-back.

## The one draft left on a closed day, rejected by its closer (`startup.reject_drafts_on_closed_days`, 2026-11-26)

v4.671.0 made a day's close reject that unit-day's drafts (docs/staff-live.md
«A close REJECTS the day's draft documents») — at the close only, so the
drafts days ALREADY closed were holding back stayed. The operator: «Yes, reject
them». Production held exactly one (read through the report door, live and
file-flow documents both): **#2350**, Niyozov Izzatilla's transfer of Jo'rayev
Diyorbek Samadovich (Кондитер, 9412) to Yogmirov Feruz, filed 25.11 at 22:20
for 25.11, a day he closed at 09:40 on 26.11 — it kept that day ⏳ on /zagruzka.

- ONCE (flag `oneshot:reject_drafts_on_closed_days_nov26`), the id PINNED
  (`_DRAFTS_ON_CLOSED`), never re-derived: rejected exactly as a close rejects
  (`staff_live._reject`), decided by the day's closer as `DayApproval` names
  them — so by Izzatilla — with a «rejected» history row, a Jurnal row
  (`lab.live_document_rejected`, `closed_by`) and the admins' cards retired.
- A document no longer a draft, or whose day was reopened by then, is left
  alone and named in the admins' report («Yopilgan kundagi qoralama
  hujjatlar»). Nobody else is messaged.
- **What it does to the day**: 25.11 is confirmed, so it shows on /zagruzka at
  the figures the heatmap already had (94.5 % / 98.6 %, 47 people). No undo:
  a rejected document can never be posted again (`staff_live._approve`).

## The Almaty plant's top-manager pinned to the Almaty plant (`startup.almaty_top_manager_plant`, 2026-11-26)

The operator created the account of the Almaty plant's top-manager, **Almaz
Khusainov** (website login `almaz.k`), gave it several screens and asked: «All
screens should show only the data of Almaty plant for this account». The rule
itself — a top-manager whose profile names a plant is locked to it — is
docs/cells-and-org.md «A top-manager pinned to ONE plant»; this step sets that
one profile's plant.

- ONCE (flag `oneshot:almaty_top_manager_plant_nov26`): the top-manager profile
  whose name (any of its four spellings, folded: Khusainov / Xusainov /
  Хусаинов, Almaz / Алмаз) matches is given `role_profiles.factory_id` = the
  plant with code `Almaty`. Found by NAME because no cloud session could read
  production's profile id (the report door refused the environment's key that
  day) — so exactly ONE match is required: none, several, or no Almaty plant
  writes nothing and the admins are told why («⚠️ Olmaota top-menejeri · faqat
  Olmaota zavodi»), and the plant is then picked by hand on the profile page.
- A plant an admin already picked is left alone. Undo: the profile page →
  «Zavod» → «Barcha zavodlar»; the step never runs again, so a reboot does not
  re-pin him.

## 26.11's second-shift days reopened until 21:00, their «System» rejections back to drafts (`startup.reopen_s2_nov26`, 2026-11-27)

The operator, Friday 2026-11-27, after the 19:00 automatic close of 26.11
rejected the documents second-shift brigadirs had filed minutes before it
(Kamolova Nargiza, Murodali Ochilov, Ibragimova Sayyora, …): «if today any of
the 2nd shift's documents are rejected, change their status to pending and
resend the notification as brand new. also open their days until 9pm.»

- **What it does, once:** every S2 unit-day of 26.11 the «System» closed is
  reopened like «Qayta ochish» (the close and its copy go, a Jurnal row, the
  `live_day_reopened` notice) — but its once-only `auto_close` marker is
  DELETED, so the 21:00 Friday clock (`close_window.AUTO_AT_FRI_S2`) closes it
  again. Every document on those days with status `rejected` decided by
  «System» is a `draft` again (decision fields cleared, a «created» history row
  by System) and goes out as at filing: the fresh one-tap card and
  `live_exchange_created` / `live_role_change_new`.
- **Left alone:** a day a person closed, a document a person rejected, S1.
- **Where it runs:** from `staff_live.auto_close_due`, i.e. the copy holding
  the jobs lock — a `later` step could run while the old worker (19:00 clock)
  still passes and re-closes the days. A no-op from 21:00 on 27.11, flag
  `oneshot:reopen_s2_nov26_until_21`; the admins get a DM with the list.

## Almaty's 6.12 day reopened until 19:00 (`startup.reopen_almaty_dec06`, 2026-12-07)

The operator, Monday 2026-12-07 at 13:30, giving Almaty its own close clock
(D+1 19:00 — docs/staff-live.md «The platform closes a day itself»): «Like
today is 7th Dec. Today on 7PM (19:00) last shift (day) should be closed.» The
old clock (shift 1, D+1 10:00) had already had its turn at 6.12 that morning.

- **What it does, once:** an Almaty unit-day of 6.12 the «System» closed is
  reopened like «Qayta ochish» (the close and its copy go, a Jurnal row, the
  `live_day_reopened` notice) with its once-only `auto_close` marker DELETED,
  so 19:00 closes it again. The admins get a DM — the days reopened, or that
  there was none.
- **Left alone:** a day a person closed, a day nobody came to (never closed),
  and the documents the 10:00 close settled — approved by «System» stay
  approved.
- **Where it runs:** from `staff_live.auto_close_due` (the copy holding the jobs
  lock — an old worker on the 10:00 clock could re-close behind a `later`
  step). A no-op from 19:00 on 7.12, flag `oneshot:reopen_almaty_dec06_until_19`.

## The operator's own account loses its 12 Aug personal grants (`startup.operator_account_grants_nov30`, 2026-11-30)

The operator set Islom Alixo'jayev's guest profile (guest:477) to «Uskunalar»
alone, 54 pages denied, then switched into it from his own Telegram account
(which holds guest:477 and «Play Reviewer») and still saw «Lider nazorati»,
«Yacheykalar», «Sifat va shikoyatlar» and «Xavotirlar». Not a resolver bug: his
ACCOUNT carried five grants from 12 Aug — `page.view.leaders` (own),
`page.view.cells`, `page.view.quality`, `page.view.concerns` (all) and
`admin.cells.manage` — and an account grant follows the login into every
profile it switches to, re-opening a page that profile denies (the escape
hatch in `capabilities.caller_denied_pages`). Islom's own browser login reads
profile grants only, so it never saw them. Asked to clear them or change the
rule, the operator: «Just clear them».

- **What it does:** removes those five rows from `user_capabilities` for
  `REPORT_CHAT_BURKHON` through `capabilities.apply_caps` (revokes), so the
  Permissions audit names each one as revoked by Burxon Nurmurodov.
- **Left alone:** the rule itself, every other account, every profile entry.
- Once, flag `oneshot:operator_account_grants_nov30`; the admins get a DM with
  what was removed.

## Artikova Masuda's A2733 eclair lines set to group B (1 Dec)

The operator, 2026-12-01, with a screenshot of her «Pozitsiyalar»: «make this
products for A2733 B team for her workload file». The five lines at Команда
A2733 — S00001104, S00001103, S00001105 (мини эклэры цветные п/ф), S00001197
(Шоколадный эклэр весовой) and F00000437 (Маленький эклэр весовой), **their Опер.
0020 lines only** (149 / 182 s, ids 602–606 — each SKU also stands at A2733 as an
Опер. 0040 line of 341 / 288 s, which keeps no letter) — carry the letter **B**,
the letter of her cell 7315 (7313 is A), written once by `startup.artikova_a2733_group_b` (flag
`oneshot:artikova_a2733_group_b_dec01`) exactly as the catalog's bulk editor
would: the unit's catalog frozen first (`pp_catalog.freeze`), so the letter
counts from the shift in progress and no earlier day re-splits. A group is not
part of a line's quantity key, so no typed quantity moved. The admins' DM lists
the A2733 cells and their letters; where none carries B it says so, because the
lines' minutes are then shared evenly over every A2733 cell (`wc_group.share`).
The first deploy (v4.729.5) named `cells.archived`, a column that does not
exist, so it failed and changed nothing; v4.729.6 reads `archived_at` and
narrows the lines to Опер. 0020.

## A guest who sees only «Yacheykalar» (`startup.guest_erkinov_cells`, 2026-12-01)

The operator: «Create a guest profile for ERKINOV ANVARJON ALISHER O'G'LI and
give his access for only the list of cells, the whole cells page. And block
anything else.» Once, under `oneshot:guest_erkinov_cells_dec01`: the guest
profile «Erkinov Anvarjon Alisher o'g'li» (a guest of that name already there
is reused) with a login made with it, `page.view.cells` at «all» on the
profile — the whole register, read-only (a guest is never narrowed,
`profiles._cells_viewer_unit`; every write is `admin.cells.manage`) — and a
DENY on every other page the guest ROLE opened at that moment (`education` by
default). A page ticked for guests on the org chart LATER opens for him too.
He claims it by name at the bot's /login, or signs in with the login on its
profile page.

## …and four more like him, tied to Verifix, logins to the operator (`startup.guests_cells_dec01`, 2026-12-01)

The operator, the same day: «Open the same pages block the same pages for»
KOLMIKOVA YEKATERINA PETROVNA, LISENKO SELENALAYLO DMITRIYQIZI, ABDUKADIROVA
NOZIMA YADGAROVNA and SHMELEV DMITRIY RUSLANOVICH — «they don't exist yet»,
«synch them with verifix, then send me the credentials on the Bot. I'll share
with them.» Once, under `oneshot:guests_cells_verifix_dec01`:

- each guest is made exactly as Erkinov's was — `_cells_only_guest` is now
  the one helper both one-shots call (a guest of that name reused, a login,
  `page.view.cells` at «all», a deny on every other page the guest role opens);
- each of the five (Erkinov included) is tied to its Verifix person only
  where the NAME alone settles it — the tie run's rule for a non-leader: the
  full name, or surname + first name, one working person — through
  `verifix_sync.tie_by_hand`, as if named on the profile page. Anything else
  (two candidates, a namesake, not found) is left untied and said so; tie it
  on the profile page;
- ONE bot DM, to Burkhon alone (`REPORT_CHAT_BURKHON`), lists the five
  logins with their passwords and each Verifix answer. A login whose password
  cannot be read back gets a fresh one first, so the DM is never wrong. The
  passwords are never printed or logged.

## Ibaydullayev Kamronbek → a guest with Erkinov's permissions, login card to the operator (`startup.guest_ibaydullayev_like_erkinov`, 2026-12-18)

The operator: «Create a guest profile for him [IBAYDULLAYEV KAMRONBEK ABRORBEK
O'G'LI], copy 'Erkinov Anvarjon Alisher ughli's permissions one-by-one. And at
the end share me credentials … Make both login and password copyable, and hide
the password with spoiler. Include the website link. I'll share the
credentials with him.» Once, under `oneshot:guest_ibaydullayev_like_erkinov_dec18`
(`later`, after the Erkinov steps):

- **The guest** «Ibaydullayev Kamronbek Abrorbek o'g'li» is made as the
  Profiles tab makes one, or the ONE live guest whose name has an
  «Ibaydullayev…» and a «Kamron…» word is reused; two such guests change
  nothing and the admins are told.
- **The copy is «Nusxalash»** (`/admin/capabilities/copy`): an exact MIRROR of
  Erkinov's POSITION read fresh at the step — every grant at its scope, every
  block, anything the target holds beyond them cleared — plus his special
  roles (with their end day), his «API» endpoints and his profile's plant /
  shift. Erkinov is the ONE live profile with an «Erkinov…» and an «Anvar…»
  word (a guest preferred among several); not found, or holding no entries,
  changes nothing (an empty mirror strips the target) and the admins get the
  names that matched — the step runs again on the next start. Grants on
  Erkinov's Telegram ACCOUNT are his login's own and a password session never
  wields them (docs/web-clients.md): the report names them, nothing copies them.
- **The login card goes to Burkhon alone** (`REPORT_CHAT_BURKHON`), made to be
  forwarded: the site, the login as tap-to-copy `<code>`, the password under a
  `<tg-spoiler>` — Telegram refuses code inside a spoiler, so the password is
  copied by its own `copy_text` button, as the login is — and a button opening
  the site (`_send_login_card`). The password is generated by the step and
  kept nowhere readable (7 Dec): the flag is set only AFTER the card went out,
  so a refused send leaves it unset and the next start makes a fresh password
  and sends again. A reused guest's old sign-ins end (`token_version`).
- The admins' report (`_dm_report`) lists what was copied, the pages blocked,
  the special roles and API, and Erkinov's account-level grants if any.

## The «Uskunalar» items linked to their cells (`startup.link_equipment_cells`, 2026-12-02)

The equipment register (319 rows, untouched since its seed on 17 Nov) named
its brigadir and leader as free text in the sheet's spelling. Read from
production through the report door and matched to the platform's profiles,
every one of the sheet's 30 leader names and 17 brigadir spellings is a person
on the platform; the operator confirmed each doubtful one in turn
(«Abduraxiqov Aktam» = Abdirafikov Adxamjon, «Nodir» = Turdimurodov Nodirjon,
«Hasan» = Abdullayev Hasan, «Gulnora opa» = Alimova Gulnora, «Oysha» =
Omonxonova Oisha, «Akbarov Ali» = Akbarov Tursunali) and ruled:

- two leaders and two brigadirs on a row = shift 1, then shift 2 (Sdoba B 3 →
  9412 · 9423); two pairs on one shift (Vipekaniye №2) and two leaders under one
  brigadir share the items;
- the sheet predates a Maksumov ↔ Hakimov cell swap — the cell's own unit is the
  truth («Korj A 2,20» is Normanov's 7213, now Hakimov's);
- «Zagotovka Pirog A 2» was Usmonjonov's (left 13 Oct) → cell 4421, no leader;
  «Napaleon A 2,22» → 7212; the HAB A2 tray cleaner → 0910;
- a leader with several cells: ONE cell per item, by machine type, within the
  leader's own Verifix cells; twins of one name → the first.

The step links **218** rows (`_EQUIPMENT_CELLS`; 2 of them already carried
7314) and rewrites every row's typed brigadir / leader into the platform's names
(`_EQUIPMENT_BRIGADIRS`, `_EQUIPMENT_LEADERS` — «Maksudov Alisher», on no unit,
keeps his). The same day a second step (`startup.link_equipment_cells_rest`)
linked the 8 rows the first had held back as «the rule cannot place» — the
operator: «I remember answering these questions»; the rule had placed them:
the two Unifiller depositors → 7213 (with the batter mixers), the four waffle
irons → 2312 (production, not Jurayeva's packing 2811), the Robot Coupe and the
soufflé doser → 4113 (both cells fit, so the first leader named, as with twin
cells). **226 of 226 rows naming a leader are linked.** Of the 93 rows naming
no leader, the operator was asked group by group («if I skip keep them
unlinked») and placed 11 (`startup.link_equipment_cells_no_leader`): Krem dekor
→ 7013, Detskiy dekor → 7014, Spec zakaz Mastika Gul → 6913, Raskatka testo
B 0 → 8311. One more carries 6711 from the sheet itself, so it was linked
already. The other 81 were skipped and stay unlinked: Vipekaniye B 2 (14),
Vipekaniye № А (12), Predzagotovka B 0 (12), P.F B 0 (9), Myasnoy otdel (8),
Sloyka B 2 (8), the two flour rooms (9), washing (3), Goryachiy B 1 (2), Hab
(1) and three rows with no department. Once (`equipment_cells_linked_2026_12_02`); a row
whose cell was set to something else meanwhile is left alone and named in the
DM report.

## 4323 joins «Оформление Тортов 1.23» on the Tasker map (`startup.tasker_cells_add_4323`, 2026-12-02)

The operator: «Add 4323 to Оформление Тортов 1.23». Butabekov Aleksey's night
cell (Akbarov Tursunali's unit) owes task 4 but was left out of the 27 Nov seed
— it had no leader then («lideri yo'q» in «Bolimsiz yacheykalar
to'ldirilgani.xlsx», which proposed this department). Added through
`tasker.set_cells` (a cell held by another department is refused, never moved),
so shift 2's task-4 switch at 16:30 on 3 Dec finds him mapped. Once
(`oneshot:tasker_cells_add_4323_dec02`, whose value says what happened); the
action register writes `config.tasker_cells_set`.

## …and the workbooks' other cells (`startup.tasker_cells_add_rest`, 2026-12-02)

The operator: «Add the other … cells too» — every cell the two workbooks place
in a department that the 27 Nov seed left out (no leader owing task 4 then),
the three «Obxod qilinmaydi» ones (8920, 4911, 6711) excepted: 4314 →
Оформление Тортов 1.23 · 8218, 9413, 9429 → Сдоба Отдел · 2611, 2612 → Спец
Заказ A1261 · 0612, 1611, 1612, 1621, 1622, 8219 → Келес - Холодный цех · 4111,
4114 → Заготовка торт 1.21 · 4421, 4423 → Заготовка Пирожных 1.24 · 4124 → Цех
приготовления кремов 1.22 · 7221 → Медовый Корж А2723 · 4611 → Марьям цех А1464
(4111 and 9429 were the file's weak guesses, «o'xshashi topilmadi»). Each
department through `tasker.set_cells`; a department not yet on the map («Спец
Заказ A1261») is found by name in Tasker's own list. Once
(`oneshot:tasker_cells_add_rest_dec02`, whose value says what each department
got).

**3 Dec — the rest of her A2733 lines → group A.** The operator, on cell 7315's
page: «can you move products to the A team which is not marked with the B».
Every A2733 line of her unit with no letter — 13 that day (ids 586–598: the
Опер. 0040 eclairs, «ПП Мини профитроли», «ПП Эклер», Рафаэлло / Тирамису and
the three Шу эклеры) — takes **A**, the letter of her cell 7313
(`startup.artikova_a2733_group_a`, flag `oneshot:artikova_a2733_group_a_dec03`,
the same frozen-first writer). Unlettered, their minutes had been split evenly
over 7313 and 7315, so on 3 Dec «A2733 · A» read 43 % and «A2733 · B» 118 %;
each team now counts only its own lines (≈ 86 % / 84 % on that day's plan).

## Task 4 points given back for cards a department does not have (`startup.task4_ghost_cards_dec08`, 2026-12-08)

11 leader-days failed «kru_missing» for a Tasker КРУ card their department
does not have — Tursunboyev (Цех Фасовка 2.21, 3–7 Dec), Abdusamatov (Кекс
отдел А2751, 4, 6, 7 Dec), Xolmirzayev (Хлеб отдель А2761, 5–7 Dec) — granted
through the admin overlay, a day a person ruled on or under an open objection
left alone. Once (`oneshot:task4_ghost_cards_dec08`, whose value lists what was
granted); Jurnal `checklist.auto_points_restored`; one admin DM, none to the
leaders. The rule change and the five days left as judged:
`docs/tasker.md`, «Cards a department does not have».

## Maksumov Sanjar's team B2881 — the morning's labor put back (2026-12-16)

Between 11:23 and 13:21 the B2881 lines' «Trudoyomkost» were rewritten by hand
(46 lines, 99 edits, `action_logs` 1360438 … 1362160) and, with the «Manba» lock
of v4.891.0, the team's load left the 112 % it read that morning. The operator:
«give back all change for Maksumov Sanjar for that team B2881 even labor … can
you give back the labors too». The code half was reverted in v4.895.1
(`docs/production-quantities.md`); this is the data half:
`startup.maksumov_b2881_labor_back` (flag
`oneshot:maksumov_b2881_labor_back_dec16`) sets each line back to the value it
had before its first edit of the day — `MAKSUMOV_B2881_LABOR`, product id →
(code, value the edits left, the morning's value) — and skips and names a line
whose labor is no longer what the last logged edit left. It counts from 16 Dec
(the edits had already drawn that day's catalog boundary); earlier days are
untouched. The «O'lchov birligi» kg set on S00000317 the same morning stays.

**…and the ПЛАН typed by hand followed them back** (v4.895.3, the operator:
«give them back the plan which that write manual»). A line's typed quantities
are keyed by its name AND labor (`pp_calc.line_keys` — «napalyon|338#0»); every
labor edit of the day had carried them onto the new key, and the labor
one-shot set labor back WITHOUT carrying, so the restored lines read no typed
ПЛАН. `startup.maksumov_b2881_plan_back` (flag
`oneshot:maksumov_b2881_plan_back_dec16`, run after the labor one and only once
its flag holds a `done` list) carries them with the catalog edit's own
`_carry_manual_quantities`, from 16 Dec. **A one-shot that edits labor, name,
code or work centre must carry like the edit handler does.** The «Manba» marks
set that day sit on the edited keys, so the restored lines read «Qo'lda».
The v4.895.3 deploy did not run on the push (production stayed on v4.895.2);
v4.895.4 was pushed only to start the deploy again.

The carry brought back two numbers Maksumov Sanjar had typed at MIDDAY on the
cut labor — BISKONTE (F00000133) 20 → 179 at 195.61 and TRI SHOK (S00000133)
2 → 10. On the morning labor (1917 / 613) they read ~9× the work, so B2881 did
not return to the morning's 112 %. The operator asked for the plan the brigadir
typed for 112 %: `startup.maksumov_b2881_midday_plan` sets them back to the
morning's 20 and 2 (16 Dec, B2881 only, and only where the value is still 179 /
10 — anything typed since is left and reported).

## 33 new positions on Abdukarimov Sanjar's A1871 (2026-12-16)

The operator sent «lyuks boks.xlsx» — 33 lines for cell A1871 (faza, SAP code,
name, Трудоемкость: the ten «lyuks» boxes and 23 «PP» lines) — and asked them
opened in Abdukarimov Sanjar's catalog. One-shot `startup.abdukarimov_a1871_lines`
(flag `oneshot:abdukarimov_a1871_lines_dec16`) runs each line through THE
create core `_create_catalog_line`: counted from the shift in progress, the
faza pinned as `op` («0020»…), re-joined to the фаза rows already stored. A line
already live at the same code on A1871 is skipped; the result is DM'd.

## Soy Tatyana — a guest who reads the Quality app only (`startup.guest_soy_quality`, 2026-12-17)

The operator: «Create a profile for SOY TATYANA VILGELMOVNA, connect her to her
verifix profile and open quality app for her with view only permission. Hide
anything outside of it. Create a guest profile but first turn off all
permissions which guests get by default.» — then «Hide concerns from her
also». Read off production first through the report door: no profile of that
name; ONE working Verifix person, id 4067, «Директор департамента по контролю
качества»; the guest role opened «Ojidaniya» (`downtime`) alone; the launcher's
Quality app is /quality /concerns /audits /defects /brak, plus /kru-audits and
/hub-tasks, which the stored layout does not place, so they sit in their coded
home.

Once, under `oneshot:guest_soy_tatyana_quality_dec17` (a live guest of that
name is reused, two of them change nothing and say so):

- the guest profile «Soy Tatyana Vilgelmovna» with a login made with it;
- on the POSITION, `page.view` at «all» on the five Quality screens whose
  reader changes nothing: «Sifat» (export and a re-read of the sheet only),
  «Auditlar» (fines need `audits.fines`), «KRU auditlari» (a re-read only),
  «Nuqsonlar» (a guest at «all» reads and never edits — `routers/defects._viewer`),
  «Brak hisoboti» (its re-read is the page admin's);
- «turn off the guest defaults» was read as Hasan's «block all permissions»
  (above): a DENY on HER profile for every page the guest ROLE opens at that
  moment — not a change to the role, which 29 other guests hold. A page ticked
  for guests on the org chart LATER opens for her too;
- left closed: «Murojaatlar» (concerns, the operator's word) and «Hub
  vazifalari» — whoever opens that page creates and edits Hub tasks, so it has
  no view-only form to give;
- tied to Verifix 4067 by hand (`verifix_sync.tie_by_hand`) only while that
  record still reads as her and is working, in its own transaction; anything
  else is left for the profile page and said so in the admins' DM.

She claims it by name at the bot's /login, or an admin gives her the browser
login with «Yangi parol yaratish» on her profile page.

## Artikova Masuda's night cell 2812 to her shift-2 unit (18 Dec, `startup.artikova_night_cell_to_shift2`)

The operator, 2026-12-18, asking why her shift-1 row on /zagruzka stayed red
after the 17 Dec split («we already divide it in two shifts … but it's still
red»), then «yes move it too please i mean davomat». **The A cell is coloured
by D = P − A** (red at 6+ points), and her A sat 7–24 points under P: the split
moved the night team's WORK (A1280) to the shift-2 unit №32, but a worker's
hours go to the unit of their Verifix CELL, and all her cells stayed on №2.
Read off production (report door, 18 Dec): every day 14–16 Dec about 24 night
workers («20-00 до 08-00», ~170 h) were on №2 — all of cell 2812 (15–17
people), 7 in 2811, 1 in 7313.

- **The one-shot** (flag `oneshot:artikova_2812_to_shift2_dec18`, once, both
  entrypoints): cell 2812's SAP code A1281 → **A1280** (A1281 is shared with the
  day cell 2811, and a shared team follows no single cell — `catalog_refusal`;
  A1280 is the night team's own copy, archived on №2, live on №32), then its
  brigadir → **№32**, a dated manual event from №32's NEXT opening (the night of
  18 Dec), not the form's «later of the two openings» (№2's next morning) —
  2812 has nobody on the day shift. ~~№32 is untied from Verifix, so the sync
  never suggests the cell back~~ — **wrong**: №32 simply had no tie, which is
  not a hold; the sync raised «2812 → №2» at 06:03 UTC the same morning. The
  hold is the next section's. It refuses (and DMs why) if the two units, the
  cell's unit or its code are not as read.
- **Not moved** (both changed by the next section the same afternoon): 17 Dec (already a filed day) and the night workers who sit in
  DAY cells (2811's 7, 7313's 1) — moved into 2812 on Verifix, they follow by
  themselves. **2811's night-schedule people follow 2812 from 18 Dec by a rule**
  (`services/night_cell.py`, `docs/workers-and-attendance.md`); 7313's one does not. The SAP code is a plain column, so cell-level past days read 2812
  at A1280 (unit totals do not move).
- **Still open**: both units carry one name, and /zagruzka keys its rows by
  name (`routers/heatmap.py`), so their cells overwrite each other in one row.

## Artikova Masuda's shift split from 17 Dec (18 Dec, `startup.artikova_split_from_dec17`)

The operator's answers the same afternoon, one question at a time, after the
morning's move (above): **the split counts from the shift-day 17 Dec** — the
first A1280 plan/fact on №32 («look from when the plan and facts are written to
A1280 — starting from this day it will be separated»); 14–16 Dec stay combined
on №2. Her Verifix is NOT split by shift — the split exists only on the
platform — so everything that reads Verifix has to be told.

- **The one-shot** (flag `oneshot:artikova_split_from_dec17`, once, both
  entrypoints; refuses and DMs why if the two units or 2812 are not as read):
  - 2812's brigadir → **№32 from the night of 17 Dec** (a manual event,
    `effective_at` 17 Dec 17:00, landed through `cell_links.apply_due` so the
    letter is settled like any move). A morning event still waiting for 18 Dec
    is REPLACED by it; one that has landed stays, and 17 Dec reads №32 by the
    new event — tested both ways on a scratch database.
  - **2812 has no leader at night** — Jurayeva Xulkaroy (2811's day leader) is
    taken off it from 17 Dec; «we'll assign the leader later».
  - №2's «Odam soni» **A1281 · B** on 17 and 18 Dec (7 and 5) are deleted —
    2812's people, counted on №32 already. With 2812 gone, 2811 stands alone
    at A1281, so a lone cell took both letters' pins (`wc_group.is_lone`).
  - **Verifix**: №32 held untied by hand (`verifix_sync.tie_by_hand(…, None)`,
    or the hold row itself when no Verifix read is stored), so the sync never
    suggests 2812 back to №2; the queued `brigadir_differs` «2812 → №2» and the
    open rename of №2 to «Artikova Ma'suda Abduvaxabovna» are dismissed — both
    units keep one name, «Artikova Masuda», which `unit_twins` pairs them by.
- **Night workers in day cells**: the brigadir asks HR to move them into 2812
  in Verifix; until then every worker of her day cells on a 2nd-shift schedule
  counts in 2812 from 17 Dec (`services/night_cell.py`, widened —
  `docs/workers-and-attendance.md`).
- **SAP**: nothing changes. A1280 stays typed by hand on №32 — «this cell should
  stay manual. It will be removed after the holidays». The stored SAP «Фаза»
  files carry no A1280 (A1281 holds both shifts' orders).
- **Then built** (v4.925.0, the same day): her login's «Smena 1 / Smena 2»
  switch on /staff, so she reads, files and closes №32's days herself
  (`docs/staff-live.md`, «A brigadir with a unit on each shift»); and lists
  keyed by NAME tell her two units apart — «Artikova Masuda · 1-smena» /
  «· 2-smena» on /zagruzka's heatmap and its unit rows (`unit_twins.
  shift_labels`). A Telegram notice addressed to №32's brigadir now reaches her
  login (`identity.notice_holders`, the operator's «route notices to her»).

## Cell 8610 «Заг.Чак чак» to Niyozov Izzatilla's unit (21 Dec, `startup.niyozov_8610_from_raximova`)

The operator, 2026-12-21: «open new team in the dashboard for Niyazov
Izzatulla … for attendance get people from Raximova Kamola from verifix 8610»,
then, asked: the cell MOVES (not copied), from 22 Dec. Read off production
(report door, 21 Dec): Niyozov already heads unit №10 «Niyozov Izzatilla»
(shift 1, cells 9411–9414, tied to Verifix 3228, «acting»); 8610 sat in
Raximova Kamola's №9 at work centre B0829, letter B, beside 8222 (letter A, 12
lines), ~11–14 people a day.

- **The one-shot** (flag `oneshot:niyozov_8610_from_raximova_dec21`, once, both
  entrypoints): `cell_register.set_unit(8610 → №10)`, the /cells form's own
  writer — a dated manual event from the units' next opening (22 Dec 08:00).
  Every day before stays №9's. From 22 Dec the live day and its close place
  8610's Verifix people in №10, and 8610's own position (B0829 · B, «ПФ Корж
  для Киш») follows it (`catalog_follow`); 8222's letter-A lines stay on №9,
  «Туграма чак-чак» among them. Its «Boshqaruvchi» is unchanged. It refuses
  (and DMs why) if 8610, №9 or №10 are not as read.
- **Verifix**: unless HR moves 8610's division under Niyozov in Verifix, the
  sync may queue `brigadir_differs` «8610 → №9» — dismiss it on «Verifix
  sinxron»; it is never applied by itself.

## The worker of +998933881591 → a guest who opens «Tibbiy ko'rik» only, login card to the operator (`startup.guest_med_check_by_phone`, 2026-12-21)

The operator: «Find worker from verifix with this phone number, and create a
guest profile for him. Connect his verifix. Give him access to the Med check
app, and close anything else. Send me his credential, and I'll share. The
credentials: website link, login copiable, password copyable and hidden with
spoiler. Number: +998933881591». Production did not answer from the cloud
session, so the person is found ON production, by the step itself. Once,
under `oneshot:guest_med_check_phone_933881591_dec21` (`later`, after the
Ibaydullayev step):

- **Found by phone in Verifix's own directory** (`verifix_explore._employees`,
  read fresh; the stored org read keeps no phones): each «,» / «;» / «/» part
  of the phone field, digits only, matched on its last nine
  (`startup._phone_hits`). Exactly ONE working person must carry the number;
  none, several, or only a dismissed one change nothing — the admins get the
  names, and the flag is set so later starts do not repeat it.
- **The guest**: the live guest already tied to that Verifix person, else a
  live guest of the same name tied to nobody else, else a new one named as the
  register spells Verifix (`verifix_org.profile_name`). Tied by hand
  (`verifix_sync.tie_by_hand`) in a savepoint — a refusal keeps the profile and
  is named in the report.
- **«Tibbiy ko'rik» at «all»** (`page.view.med-check`, all four screens): a
  guest has no unit, so only «all» gives him a reach — every production worker
  (`people._scope` → `page_scope_is_all`). He READS: «Klinikaga bordi», plan
  edits and the settings stay with the page admins and the workers' own
  leaders and brigadirs (`routers/med_check._marker`).
- **«close anything else»**: a DENY on his profile for every other page his
  position opens without one — the guest role's pages and, should the tie
  make him a machine's responsible person, «Uskunalar tozaligi»
  (`own_pages`); every other entry cleared; a reused profile's special roles
  and «API» access dropped. Checked after the write with
  `org_chart.resolve_access`; anything still open turns the report into a
  warning. A page ticked for guests on the org chart LATER is closed for him
  only by a new deny.
- **The login card goes to Burkhon alone** (`_send_login_card`, as for
  Ibaydullayev): the site, the login as tap-to-copy code, the password under
  a spoiler with its own «copy» button, and a button opening the site. The
  password is generated by the step and kept nowhere readable; the flag is
  written with the profile and removed again if the card cannot be sent, so
  the next start makes a fresh password and sends it.
- **He marks and plans too** (`startup.guest_med_check_marks`, flag
  `oneshot:guest_med_check_phone_933881591_marks_dec21`). Asked whether the
  guest only views, the operator answered «Let him mark and plan»: his
  profile gets `page.admin.med-check`, the page's one admin power — the
  «Klinikaga bordi» mark, «Bugun klinikaga» and the clinic plan («Avto reja»
  included) on ANY worker in reach, which with his «all» sight is the whole
  plant (`routers/med_check._marker`; every button on the four screens
  follows the row's `mark`). The clinic plan went the same afternoon with
  «Klinika rejasi» (v4.967.0, `docs/med-check.md`) — the mark and «Bugun
  klinikaga» are what he has. Still no other page. The step runs after the one
  above and reads its flag: none yet → it waits (no flag of its own); a
  `no_change` → it ends quietly; a profile gone → the admins are told to give
  «Tibbiy ko'rik — admin» by hand. The login is unchanged — a profile's grants
  resolve per request, so a refresh is enough.

## Niyozov Izzatilla's B2943 takes B2942's 22.12 plan, «Qo'lda» (`startup.niyozov_b2943_from_b2942`, 2026-12-22)

The operator: «Niyozov Izzatulla's workload file for B2942 — SAP plan and
manual which I wrote right now — make this plan the same for B2943, whose SAP
codes are the same, and change the source to manual». Once, on deploy:

- Each B2942 line's ПЛАН for 22.12 is read as the page shows it
  (`_build_dashboard` — a «SAP» line its «SAP reja», a «Qo'lda» line its typed
  number) and TYPED (`pp_line_daily.plan_override`) on the B2943 line of the
  same SAP code: same name first, then the same place among that code's lines,
  else B2942's only line of the code.
- Every SAP-coded B2943 line is switched to «Qo'lda» from 22.12
  (`sap_qty.set_line` off — the era closes at 21.12), so the typed number is
  what the page and the загрузка read; on his unit a «SAP» line would read the
  file instead (`LOCK_UNITS`).
- B2942, ФАКТ and code-less lines are not touched; a B2943 code B2942 lacks is
  switched but keeps its plan, and the DM report names it. Later edits on
  B2942 do not follow — it is a copy of 22.12 as it stood at the deploy.

## Artikova Masuda's S00000129 at A2731 — 20.12 ПЛАН and ФАКТ 1008 (`startup.artikova_s129_dec20`, 2026-12-22)

The operator, on «Блек форест тарталетка Корж» (Faza 0020; the page read ПЛАН
1 728, ФАКТ 1 440): both should be 1008, for 20.12 (first said as 21.12, then
corrected). Once, on deploy (flag `oneshot:artikova_s00000129_a2731_dec20`):
that one line's typed ПЛАН and ФАКТ (`pp_line_daily`). Her ПЛАН locks to the
file only from 21.12, so 20.12 is typed. «SAP reja» / «SAP fakt» keep the
file's numbers; no other line or day moves.

## Raximova Kamola's 22.12 transfer №3574 to Artikova Masuda's shift 1 (`startup.artikova_doc3574_to_shift1`, 2026-12-23)

The operator, on /staff's «Запросы» of her Smena 2: «change this thing into 1
shift, not 2 shift» — only the transfer created 23.12 at 10:50 (7 workers, the
whole day). It was sent to unit №32 (shift 2) instead of №2 (shift 1): the
transfer form's receiver list prints her two units under one name. Once, on
deploy (flag `oneshot:artikova_doc3574_to_shift1_dec23`): the document's
receiver becomes №2, its approval stands, «История изменений» and the Jurnal
say so. The page could not do it — only a draft is edited, and the sender's
22.12 was closed. The seven arrive with no cell: she places them on Smena 1's
«Yacheykalar». **№3565 followed the same afternoon** (4 workers from 11:00,
created 09:51 — the operator: «do the second one too»): the same step under its
own flag, `startup.artikova_doc3565_to_shift1`. One of the four, Muradov
Azimjon, gave Raximova Kamola the bigger part of the day, so he stays named on
her unit and only his hours after 11:00 count on shift 1. A document
not as read, or either of her days closed by then, changes nothing (the admins'
DM says why).

## 22.12 force-closed for Artikova Masuda (shift 1) and Raximova Kamola (`startup.close_dec22_two_units`, 2026-12-23)

Both 22.12 days, closed by the platform at 10:00, were reopened on 23 Dec to be
corrected (transfers №3574, №3565 and others). From about 15:00 Verifix refused
the platform's reads for the whole plant («Нет прав на действие «Экспорт»» /
«Список»), so the close answered `verifix_unreachable`, and a reopened day is
never taken by the automatic close again. The operator: «force close their day».
Once per unit, on deploy (flags `oneshot:close_dec22_two_units:2` / `:9`): the
platform's own close, `staff_live._auto_close_one` — the stored read (№2 of
14:52, №9 of 11:20 on 23 Dec) with the approved documents over it, closer
«System», the ordinary Jurnal row and notices. A correction made in VERIFIX
after those reads is not in the closed day. The close rule itself is unchanged.

## Usmonov Sirojiddin sees «Ta'lim» as the shift managers do (`startup.sirojiddin_education`, 2026-12-23)

The operator: «open education app for Sirojiddin Usmonov like to the shift
managers». The position (`guest:11`, «Ассистент директора производства»)
already held `page.view.education`; the page was EMPTY, because a lesson and a
material are seen only by the profiles picked for them. The step adds the profile to
every live lesson and every picked material that at least one shift manager is
on (read on 23 Dec: 9 lessons, 6 materials, so their guides too). Reading only,
no `page.admin.education`; nobody is messaged. A lesson published later reaches
it only if it is picked there, as with everybody.

## Camera proofs stamped at the day's first second, re-judged by arrival (`startup.camera_clock_rejudge_dec24`, 2026-12-24)

Until v4.1016.1 the camera page could start on a session remembered from an
earlier shift; the server refused the day-old time it claimed and wrote the
checklist day's first second instead — 17:00:00, 00:00:00, Almaty's 12:00:00
(`docs/checklist-camera.md`, «The clock»). One read of production found 36
such photos. 28 of their proofs stood refused `date_mismatch`; on 13 an
objection had been approved, and on 15 nobody had ruled. The operator:
«Re-judge the 15» — by each photo's real arrival time, the date refusal cleared
only where that time is inside the task's window.

`services/proof_clock_fix.rejudge`, run once over the 36 photo ids:

- **Which rows it moves it decides itself**, row by row: a photo still stamped
  at its day's floor (`floor_stamped` — the stored time is the floor, it
  arrived ≥ 120 s later, and the phone's clock at the shutter was further ahead
  still), whose OWN checklist's verdict is refused `date_mismatch`, and which
  no person ruled on. The read matched a photo to its verdict by leader, day
  and task, and a leader with several cells files several checklists a day —
  the step matches by the photo's own checklist, so its count is the true one.
- **The photo's judged time becomes its arrival** (`captured_at` =
  `received_at`, `deferred` off) — what `leader_proof.settle_clock` writes for
  such a claim since the fix. `stamp`, the text burnt into the picture, is
  left: nothing can change the picture, and the two disagreeing on these rows
  is the truth about them. The proof viewer therefore still shows the old
  burnt line on these photos.
- **The platform's own date rule answers again**: the verdict's `clocks` are
  rebuilt from the roll and `leader_ai.sync_date_flags(review_ids=…,
  commit=False)` re-derives the date flags under the rule the day was filed
  under (eras, moved shifts, temporary hours). Inside the window →
  `date_mismatch` goes, and with no other flag the verdict is `ok` and the task
  counts. Outside it → the refusal stands, now for a true reason. Another flag
  (`not_proven`) is the AI's and stays.
- **`resolution` is never written** — no person looked, and an approval there
  would count as the AI being wrong in the calibration figures, when it was the
  clock.
- **Left alone, and counted in the report**: a verdict with a resolution, a
  task under an admin's «done / not done», an objection a person already
  settled (a brigadir's refusal included) — and every proof that PASSED: a
  floor inside the window cost nothing, and moving its time could only take a
  passed task away.
- **Open objections**: on a verdict the re-derive cleared, the objection is
  closed as approved by «Tizim · kamera soati tuzatildi (24.12)» with the
  reason in its chat; where the verdict still stands (another flag, or a real
  time outside the window) it stays open and gets one chat line saying what
  the real time was.

One transaction with its flag `oneshot:camera_clock_rejudge_dec24`, whose value
keeps every row's old and new time, flags before and after and the objections
it touched — the way back. After it: every kept answer is dropped
(`kept_answer.forget_all`), one Jurnal row per re-judged proof
(`checklist.proof_clock_rejudged`), one admin report naming each. **Nobody else
is messaged** — no leader, no brigadir. A verdict is read live wherever a
checklist is scored, so these leaders' October–December figures move the moment
it runs.

**What it did** (it ran with the deploy of v4.1019.1, 24 Dec 2026 17:58 on the
plant's clock; read back from its flag row through the report door): of the
36 photos, **15 re-judged — exactly the 15 of the read** — and every one of
their real arrival times was inside its task's window, so no date refusal
stands. 12 verdicts are `ok` and the task counts; 3 lost `date_mismatch` and
keep the AI's `not_proven`. Of the four open objections, three were closed as
approved and the fourth, on a `not_proven` proof, stays open with the note.
Left as they were: 14 photos of the 13 proofs a person had ruled on, the 5
that passed, the 2 the AI never answered.

**The leaders were told the next day** (`startup.camera_clock_notify_dec25`,
2026-12-25 — the operator, shown the result: «Notify the leaders»). One notice
per task that COUNTS again, `leader_proof_clock_restored` (category
`checklist`, so it obeys each leader's own «Telegram xabarlari» switch): the
bell row, opening that task on «Bugun», and a Telegram message in the holder's
language — the task, its day, when the photo really arrived, and that the fault
was the platform's. It reads the re-judge's own flag row, so it tells exactly
the people something changed for: the 12 restored tasks, 10 leaders (two of
them twice). **Not announced**: the 3 proofs still refused `not_proven`, and a
verdict no longer `ok` by the time it runs. Its flag is written BEFORE the
first send — a message sent twice is worse than one the admin report names as
not sent — and brigadirs are not told.

`tests/test_proof_clock_rejudge.py` — inside / outside the window, another
flag, each kind of row it leaves, both objection outcomes, a second run that
finds nothing. `tests/test_proof_clock_notify.py` — one notice per restored
task and only those, once, a failed send named.

## Five macarons, Artikova Masuda's A1281 → Murodali Ochilov's A1233 (`startup.macarons_a1281_to_a1233`, 2026-12-28)

The operator: «move some products for Ochilov Murodali from Artikova Masuda
from A1281 to A1233», with a picture of the five: F00001238 Ванильный ·
F00001239 фистяшковый · F00001240 шоколадный · F00001241 экзот · F00001242
ягодный. Once, on deploy (flag `oneshot:macarons_a1281_to_a1233_dec28`):

- Each line is copied to A1233 on his unit (№14) field for field — code, name,
  Faza 0020, 10.9 s, unit, container capacities — last in his list, and
  ARCHIVED on her shift-1 unit (№2). Both catalogs are cut at one day
  (`pp_catalog.align`), 28.12, so 27.12 and before stay on her page.
- Anything typed for them from that day on goes along, and so does the «Manba»
  mark «SAP» — a label on his unit, where ПЛАН is typed.
- **SAP goes on filing their orders under A1281**, so from 27.12
  `sap_order_wc.SKU_WC` counts them at A1233 («An order counted at another
  team», docs/production-quantities.md); the days already uploaded are re-joined.
- Left alone: her shift-2 unit's copies at A1280 (№32), and his own A1235 lines
  of the same five codes (7 s, «… шт»).
- **To bring a line back to A1281**, restore it from the archive AND take its
  entry out of `SKU_WC`, or it reads «SAP reja» 0 there.
- It refuses, changing nothing, unless all five stand live at A1281 and none at
  A1233. Tests: `tests/test_macarons_a1233.py`.

**…and their 27.12** (the same day: «can you do the 27.12 too» —
`startup.macarons_a1233_dec27`, flag `oneshot:macarons_a1281_to_a1233_day_dec27`).
That day was already kept, so both units' versions are cut to a 27.12 of its own
(`pp_catalog.split_at`) and rewritten: the five off her A1281, on his A1233;
26.12 and before unchanged. Her ПЛАН for them WAS «SAP reja» (a locked unit);
his is typed, so the same numbers (243 · 315 · 391 · 192 · 300) are written as
his ПЛАН, or the day would lose them. ФАКТ was not typed on either side. The
загрузка of both units' 27.12 follows. Three «Nuqsonlar» zeros her leader
entered at cell 2811 for that day stay stored there.
