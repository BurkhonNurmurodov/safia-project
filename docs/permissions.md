# Permissions — what can be granted

## Everything is grantable (2026-11-19)

The operator: «it's not possible to give permission to all pages and all
functionalities on the permissions page. Make sure every single
functionality and page can be granted on that page and listed.» Asked
whether the Permissions tab itself and «Backup» (a full database restore)
should be grantable too — the two grants that hand their holder the whole
platform — the answer was **literally everything**.

Until then the catalog (`backend/app/capabilities.py`) held 14 hand-listed
actions and one `page.view.<page>` per page key. Eighteen admin-panel pages,
eight admin-only app pages and every admin-only button inside an otherwise
grantable page answered `role == "admin"` and nothing else.

**The catalog now has three generated families beside the hand-listed
actions** — generated, so a new page is grantable the day it ships, and
labelled from the page's own nav label (`frontend/src/utils/capLabel.js` is
THE name of a capability, wherever one is printed), so they need no
`caps.*` strings:

| family | what it opens | listed under |
|---|---|---|
| `page.view.<page>` | one page (YES / NO since 2026-11-30 — see below; own / all where the page narrows) | «Sahifalar» |
| `page.admin.<page>` (`ADMIN_PAGES`) | everything an admin does ON that page: its admin-only buttons, switches, `can_edit` flags and the whole-plant view (`page_scope_is_all` answers true) — and the page itself | «Sahifalardagi admin huquqlari» |
| `admin.tab.<id>` (`ADMIN_TABS`) | one admin-panel page and every endpoint it calls | «Admin paneli sahifalari» |

- **The admin-only app pages became page keys** — `workers-composition`
  (Tarkib), `doc-audit`, `trello`, `audit`, `tg-user`, `gamification`,
  `targets`, `verifix-test` (all eight /verifix/* pages): admin-only by
  default (`DEFAULT_PAGE_ACCESS` = []), opened for one person here or for a
  role on the org chart. `tg-user` needs an id, so it is never a landing page
  (`noLanding` in `config/pages.js`).
- `ADMIN_PAGES` lists only pages with a real admin power: zagruzka (band
  editors), downtime, staff (also covers /daily — both run on the staff
  endpoints), shift-daily (the status-band editor), production, trudoyomkost
  (the call forecast's autocall), cells (⊇ `admin.cells.manage`, plus the
  «KPI hisoblanadi» switch), concerns, tasks, setup, idle-cell, arc, live,
  ontime, kelish, leaders-kpi, education, assessment, people,
  container-flow, idle-solutions. («API» left the list on 2026-11-27: it is
  run by a closed list of managers, docs/ext-api.md.) A row that would grant nothing is not
  listed. The «Yordamchi» configure button follows `admin.tab.aikeys` — it
  opens that admin page.
- `PUT /admin/settings` holds every app setting, integration secrets
  included, so a grantee reads and writes only the keys of the editor its
  grant opens (`admin._setting_keys_for`): zagruzka → the band keys, ontime /
  shift-daily → `status_bands`, `admin.exam.manage` → the exam keys.
- `admin.tab.orgchart` may write `page.view.*` entries through
  `PUT /admin/capabilities` (the «Ilovalar» personal entries) and nothing
  else; the rest of that door is `admin.tab.permissions`.
- `/leaders` keeps its older twin: `page_admin(db, p, "leaders")` asks
  `leaders.admin`. `/idle-solutions` is no page key (it opens per role,
  `open_to`); its `page.admin.idle-solutions` opens it past the roles
  (`RequireRoles cap=`, and the nav link's `cap`).
- **The guards**: `require_tab(id)`, `require_page_admin(page)` and
  `require_cap(...)` as dependencies; `page_admin(db, payload, page)` and
  `is_admin_or(db, payload, *caps)` inside a handler; `adminOn(page)` from
  `useCapabilities()` in the browser. **Never re-spell a power check as
  `role == "admin"`.** `verify_admin` is still defined but no endpoint may
  depend on it: `backend/tests/test_everything_grantable.py` walks every
  route and fails the commit gate on one that does, on an admin page no
  capability opens, and on a `page.admin.*` name the catalog lacks.
- **What did NOT become a grant — identity, not powers.** Only a real admin
  creates, renames, deletes or assigns an ADMIN identity, so no grant turns
  its holder into an admin; who receives a message, how an author is named,
  impersonation and the login stay as they were. ~~A holder of
  `admin.tab.permissions` can hand out every grant, themselves included —
  the operator's call.~~ **Replaced on 2026-11-30** — a non-admin hands out
  only what they hold, below.
- Additive like every grant: nobody's current access changed on deploy.
- **The bot's `/broadcast` follows `admin.tab.broadcast` too** (2026-11-26 —
  it had stayed on the admins table, so a guest given «Xabarnoma» got
  «Boshlash uchun /start ni bosing»): `telegram_bot._may_broadcast`, the same
  answer `verify_broadcast_admin` gives the recipient picker (also while a
  TEST profile is active — `docs/test-profiles.md`, 2026-12-22) — an admin, or
  the grant on the account or any profile it holds. The journal names such a
  draft by the grant (`via_capability`), never as an admin's.
- **…and the bot's command menu shows `/broadcast` to whoever may use it**
  (2026-11-26, v4.669.0; it was listed for nobody): admins in their own menu
  (`setup_webhook`), every other holder through
  `telegram_bot.sync_broadcast_menus` — the default menu plus the row, in the
  holder's bot language, as that chat's own menu (a chat menu REPLACES the
  default, so a new default command reaches them when the sync's signature
  changes). It is a DIFF against `app_meta` `bot_bc_menus`, so Telegram hears
  only a change; a lost grant clears the chat's menu. It runs at boot and
  after every save of the grant (`capabilities._menus_follow`, on a thread).
  Until the next of those it does not notice a person joining or leaving a
  PROFILE that holds the grant, or a changed bot language.

## A page is YES or NO on «Shaxsiy vakolatlar» (2026-11-30)

The operator, on a screenshot of the page rows: the role permission page was
removed and replaced, «there're still 3 states, yes/no/up-to-the-role» —
finish the job. The role page («Sahifalar (rol bo'yicha)», `/panel/access`)
was retired on 2026-11-16 into the org chart's «Ilovalar» role ticks, so the
third state «Rol hal qiladi» pointed at a page nobody could see from here.

- **A page row shows what the selection really OPENS** — one checkbox, the
  same as an action row. The answer is the target's own `page.view` entry if
  it has one, else its **baseline**: what it opens without one — its role's
  tick, its action capabilities (a capability implies its page) and, for a
  login, its position's entries (`org_chart.page_baseline`, built on
  `resolve_access`, sent per target by `GET /admin/capabilities` as `base`).
  A login holding several positions that answer a page differently is MIXED.
- **The entries stay the storage; a save sends the WANTED answer.**
  `PUT /admin/capabilities` takes `opens` — `{page.view.<p>: "own" | "all" |
  "off"}` — and the server resolves each target FRESH (`_plan_opens`, this
  save's own action grants folded in): an entry is written only where the
  answer differs from the baseline (a grant, a scope, or the deny that closes a
  role's page) and cleared where it does not (`org_chart.page_entry`). Targets
  needing the same entries go as one diff, all of them one commit.
  `grants / denies / revokes` still work as before (the org chart's editor
  sends them).
- **Consequence**: a row that equals the role keeps following the role — a
  later tick or untick on the org chart's «Ilovalar» moves it. A row set
  against the role is an entry and stays.
- The blue key beside a page name is the org chart's mark for a personal
  entry: this target answers differently from its baseline.
- Gone from the page: the three-state toggle, the red «Roli ochsa ham…» line,
  the per-row page hints, both footnotes about blocking and the box repeating
  the axis line. The draft forgets a row that lands back on its saved answer.
- **«the Access tab»** (retired 2026-11-16): the older records were reworded
  on 2026-11-30 — a role's pages are ticked on the org chart («Tashkiliy
  tuzilma» → «Ilovalar»), one person's on «Shaxsiy vakolatlar»; «the role ×
  page matrix» is the stored data those role ticks write.

## A non-admin grants only what they hold (2026-11-30)

The operator: «If permissions page is granted to anyone except admins, they
should be able to grant only permissions they own but nothing else. They
shouldn't be able to grant the permissions they don't own.» It replaces the
19 Nov line above that let a holder of `admin.tab.permissions` hand out
anything.

- **`capabilities.grantable_caps(db, payload)` is THE answer** —
  `{capability: widest scope}` the caller may touch, or `None` for the whole
  catalog (an admin). What a non-admin holds: their grants (`caller_caps`,
  the position's and the login's) plus every page they can OPEN — by their
  role on the Access matrix, or through an action that implies the page —
  never a page denied to them.
- **Scope too.** A scoped capability (`SCOPED_PAGES`, the unit-scoped actions)
  is granted at «Hammasi» only where the granter's own reach is «all» (their
  own grant at «all», or a power that reads the page whole —
  `_READS_PAGE_WHOLE`); a page their ROLE opens is «O'z doirasi». A
  plant-bound top-manager's «all» is read as «own», as the server applies it.
  An unscoped capability is stored at «all» anyway, so holding it is enough.
- **«Nothing else» covers every entry, not only grants**: a non-admin cannot
  revoke, deny or rescope a right they do not hold either. `PUT
  /admin/capabilities` refuses the whole save (403 «Only rights you hold can
  be granted») when one entry is outside the limit (`exceeds_grantable`);
  `POST /admin/capabilities/copy` copies only the entries inside it, leaves the
  targets' others as they are, and answers `skipped` — the source's entries it
  left out, which the tab's toast names.
- **The tab locks the rest**: `GET /admin/capabilities` carries `grantable`
  (null = everything); a row outside it is listed in `--text-3` with a lock,
  its box disabled and «Faqat o'zingizda bor vakolatni bera olasiz» in its
  `title`, and «Hammasi» is a disabled option where the editor holds «O'z
  doirasi» only.
- Admins are unchanged: `None`, unless rights were switched off for that admin
  — then those rights are outside the limit, exactly as the save refused them
  before.
- **The org chart too** (the operator, the same day: «yes, apply it to the
  org chart too»). Its ROLE ticks (`PUT /admin/page-access`, the whole matrix)
  move only on pages the caller can open themselves: a page outside the limit
  that comes back different refuses the save (403), one left out is kept as
  it stands — the same rule that keeps a page switched off for an admin.
  `GET /admin/org-chart` carries `grantable`; on «Ilovalar» a locked page's
  role ticks are disabled with a lock, a menu tab's or an app's bulk tick
  moves only its pages the editor may open, and a locked page's person list
  can be neither added to nor cleared. Its PERSONAL page entries already went
  through `PUT /admin/capabilities`.
- `tests/test_grant_only_held.py` pins it.

## Special roles — «Maxsus rollar» on the Profiles page (2026-12-02)

The operator asked where to add a role like «Director of Production» for
Maksud Mamatov, and chose the place: «new tab called special roles, which
shows all profiles who are special». A SPECIAL role is a NAMED set of
capabilities given to PROFILES on top of their own role: the profile keeps its
tab, its role and everything that targets that role (approvals, notices,
pickers — `docs/plan-custom-roles.md`'s larger redesign is still only a plan).

- **Where**: the Profiles page's last tab, «Maxsus rollar» (`pages/admin/SpecialRoles.jsx`,
  `SPECIAL` in `ProfilesManagement.jsx` — not a profile type, so the role tabs'
  counts are untouched). ONE table grouped by role: a role is a header row (its
  name, how many hold it, how many permissions — «+ Profil qo'shish» and
  «Rolni tahrirlash»), the profiles holding it sit under it (their own role, an
  end date, ⋮ «Muddatni o'zgartirish» / «Roldan olib tashlash»). The editor is
  one dialog: the name and the permission list of «Shaxsiy vakolatlar» (search,
  groups, own / all), «Rolni o'chirish» in its footer.
- **Store**: `special_roles` (name, unique in any case), `special_role_caps`
  (capability + scope; an unscoped one stored «all»), `special_role_members`
  (a PROFILE key — the position, like a profile entry — and `until`, the last
  Tashkent day it counts; blank = no end). Admin profiles are never members:
  they hold everything.
- **How it reaches the guards — ONE seam**: `capabilities.caps_for_profile`
  merges `special_roles.for_profile` into the position's own grants, the widest
  scope winning, so `caller_caps`, every page guard, `grantable_caps` and the
  fan-out lookups (`users_with_cap`, `cap_holder_targets` add
  `special_roles.holders`) see a special role as the position's grant. The org
  chart and «Shaxsiy vakolatlar» pass the same answer to
  `org_chart.resolve_access` / `page_baseline` as `role_grants` — part of the
  BASELINE, never stripped like an own entry, so a page a special role opens
  reads YES there and a save stores no entry for it. Read once per request
  (`session_memo`, read-only mappings); an ended membership stops counting the
  next day with nothing run.
- **Who**: reading (`GET /admin/special-roles`) has the Profiles list's own
  guard plus «Shaxsiy vakolatlar»; every write needs `admin.tab.permissions`
  and keeps the 30 Nov rule above — a non-admin puts in a role, and hands out or
  takes away a role, only with capabilities they hold at that scope
  (`exceeds_grantable`; locked rows in the dialog, `grantable` in the answer).
  Without the power the tab reads, with one line saying who may change it.
- **Doors**: `POST /admin/special-roles`, `PUT` / `DELETE /admin/special-roles/{id}`,
  `PUT /admin/special-roles/{id}/members` (`profile_key`, `until`),
  `DELETE /admin/special-roles/{id}/members?profile_key=` — each one a named
  row in «Jurnal» (`identity.special_*`).
- **A chip beside the name** (the operator, the same day: «add the special role
  chip next to names too») — `SpecialChips` in `SpecialRoles.jsx`, one outlined
  gold-lettered chip per role the profile holds NOW (an ended one is left out),
  two at most and «+N»: on every role tab of the Profiles page (the name cell,
  kept on one line, and the phone card) a chip is a BUTTON opening its role on
  «Maxsus rollar» (`focus` fills that tab's search); on the org chart a card
  wears a gold shield badge naming its roles on hover, and the details panel
  shows the chips under the name as plain labels (`special` on each person of
  `GET /admin/org-chart`, `special_roles.names_by_profile`).
- **The special role's NAME in place of the category** (the operator, the same
  day, over the header's «Azizkhon Yokutkhonov · Guest»: «if they have special
  roles, it should be special role name instead of their profile category»):
  the header under the name, the profile menu's current row and its other
  profiles' rows, and the profile page's role chip (own view and an admin's
  view of a profile — gold, `ShieldPlus`) print the special roles' names,
  several joined by « · »; the category stays in the hover text. Read from
  `GET /api/my-capabilities` — `special` (the ACTIVE profile's) and
  `special_of` (`{profile_key: [names]}` for a Telegram account's other
  profiles; a password session is one profile) — `settings._special_names`;
  an admin's view of another profile reads `/admin/special-roles`. Only the
  LABEL changes: the role itself, its tab, its pages and everything aimed at
  it stay the category's.
- **The profile picker and the tab's search match either alphabet**
  (2026-12-22: «when I search a profile of Nafisa why it is not appearing» —
  on the Russian UI the profile is drawn «Нафиса Шеркулова», its saved Russian
  spelling, and «Nafi» was compared with that text alone). Every searchable
  `StyledSelect` now also compares through `utils/searchFold.js`, the header
  search's rule; it only ever adds matches.
- **Not built**: special roles for one LOGIN (they go to the position, as the
  Profiles page does); deny inside a role.
- `tests/test_special_roles.py` pins it.

## Special roles made from Verifix — departments as groups (2026-12-23)

The operator: «Special roles going to have departments as groups. Their
position from Verifix is going to be their special role name.» They had been
typing both by hand, as special roles with no permission («HR Specialist»).

- **A guest's special role IS their position on Verifix** (`services/vfx_roles.py`):
  one role per (department, position) a guest holds — `special_roles.vfx_key`
  «<division id>:<job id>», `name` the position, `dept` the department. So
  «Ассистент» of two departments is two roles, each with its own permissions.
  How the two are read: `docs/verifix.md`, «A guest's position and department».
- **«Maxsus rollar» is department → role → people.** The hand-made roles are a
  group of their own under the departments («Qo'lda yaratilgan»), and the guests
  Verifix gives no position close the list, each with why.
- **Verifix says who and what it is called; an admin says what it may do.** On
  such a role only «Vakolatlar» is edited; naming it, deleting it, adding or
  removing a person is refused (409).
- **`sync` writes the difference** after every org read (10 minutes) and when
  the tab is read, so a tie shows at once. Somebody who moves to another
  position leaves the old role's permissions and takes the new one's; a leaver
  loses them. A role nobody holds goes — unless it carries permissions, which
  wait for the next person in the position. A cut read changes nothing. A move
  that changed somebody's permissions is a row in «Jurnal» (the platform's).
- **A name alone opens nothing**: a guest found by name, not tied, is listed and
  called by the position («Verifix'ga bog'lanmagan»), but the role's permissions
  do not count for them (`special_role_members.by_name`) until they are tied on
  «Verifix sinxron» — a typed name must not hand out rights. Tying is held to
  the 30 Nov rule too: a non-admin cannot tie a guest into a role carrying what
  they do not hold (`routers/verifix_sync._tie_within`).
- **What they are called**: the header, the switcher and the profile's chip print
  the Verifix position ALONE (`special_roles.called`). The chips beside a name
  add a hand-made role only where it carries permissions; the empty ones, typed
  to say the position, step back (`names_by_profile` and its browser twin
  `specialByProfile`).
- **The hand-made roles are GONE** (the same day — «you can remove the ones made
  by hand», and of the ones that carried permissions, «Delete those too»):
  `startup.special_roles_by_hand_gone`, once, deleted every one that stood then
  with its members and permissions — «CPO Assistant» and «Automation Specialist»
  (`equipment.setup`) included. The admins' report and «Jurnal» name each, who
  held it and every permission. A new one can still be made by hand. A
  top-manager typed as «CEO» is called by their own role again; whoever sets
  machines up on «Uskunalar tozaligi» needs `equipment.setup` from their Verifix
  role or a personal grant.
- Guests and — from the same evening, below — cause owners: every other
  category keeps the hand-made roles alone (`vfx_roles.ROLES`).
- `tests/test_vfx_roles.py` pins it.

## A department's own permissions, cause owners placed from Verifix, a person's row (2026-12-23)

Three asks of the operator on «Maxsus rollar», the evening the Verifix roles
shipped.

- **A person is drawn as on every other tab** («Special rolesda ham boshqa
  tablardagi kabi rasmi va click qilinganda sahifasiga olib o'tadigan bo'lish
  kerak»): their photo (`ProfileAvatar` given the member's `profile_key`), the
  whole row opens `/profile/<role>/<id>` — the key with its colon turned into a
  slash — and the last cell carries the other tabs' «Ochish» button; ⋮ stays
  beside it on a hand-made role. The people Verifix gives no position are rows
  of the same kind, with their own role in its column.
- **A DEPARTMENT carries permissions of its own** («Departmentga bersam
  ichidagi barcha profilelar usha dostupga ega bo'ladi»): «Vakolatlar» on the
  department's row opens the role editor without a name, and the row prints how
  many it gives. Stored in `special_dept_caps` (`dept_key` = the Verifix
  division id, the part of `special_roles.vfx_key` before the colon —
  `special_roles.dept_key`), so the set follows the department through a rename
  and waits while nobody stands in it.
  - **How it reaches the guards — the same ONE seam**: `special_roles.by_profile`
    adds a department's set to every profile holding a position in it, the
    widest scope winning over the position's own. So `caps_for_profile`, the
    page guards, `grantable_caps`, the fan-outs, the org chart and the «Shaxsiy
    vakolatlar» baseline see it with no change of their own.
  - **A name alone still opens nothing**: a profile placed by its name
    (`by_name`) gets neither the position's nor the department's until it is
    tied; tying is refused to a non-admin who does not hold what the position
    AND its department carry (`vfx_roles.caps_with_tie`).
  - **The door**: `PUT /admin/special-depts/{dept_key}` (`caps`, the whole set)
    — `admin.tab.permissions` and the 30 Nov rule, like a role's; 404 for a
    department no role stands in; «Jurnal» `identity.special_dept_edited` with
    old → new per capability. `GET /admin/special-roles` carries `depts`
    (`key`, `name`, `caps`) and each role's `dept_key`; the table groups by the
    KEY, so two departments of one name stay two.
  - **A role's editor shows what its department already gives** — a «Bo'limdan»
    tag on the row (with its scope where the capability has one): a person may
    hold a page the role itself does not tick.
  - **A move in Verifix** that takes somebody into or out of a department that
    gives something is a «Jurnal» row like a role's (`vfx_roles._tell` counts
    the role's and its department's), a brand-new position included.
  - Only departments of Verifix: the hand-made group and a position Verifix
    files under no department have none.
- **Cause owners are placed like guests** («Kutish mas'ullariga ham
  Mehmonlarga qilganingdek Special role berib chiq Verifix orqali»):
  `vfx_roles.ROLES` = guest · idle-owner. A cause owner's Verifix position is
  their special role under its department, by their tie or — listed, opening
  nothing — by name; the ones with no position close the list beside the
  guests, each with why. Nothing is run once: the next sync (10 minutes, or the
  tab being read) writes them. They are CALLED by the position from then on
  (header, switcher, profile chip, the chip on the «Kutish mas'ullari» tab);
  the role itself, its pages and the categories they answer for stay the cause
  owner's.

## The groups of «Maxsus rollar» fold, closed at first (2026-12-25)

The operator, over a tab that had grown to 34 people under a dozen
departments: «Departments should be collapsable and at first they should be
collapsed».

- **Every group row folds its group** — a department, «Qo'lda yaratilgan» and
  the profiles Verifix gives no position alike: the row's name is a button
  with a turning chevron (`aria-expanded`), and a press anywhere else on the
  row does the same — «Vakolatlar» excepted, which still opens the
  department's permissions without opening the group.
- **Closed at first**: the tab opens as the list of groups, each with its
  people count (and a department's permissions count). Nothing is stored — a
  fresh visit or a reload starts closed again.
- **Back returns to the list as it was left**: «Ochish» leaves for a profile
  page, so the opened groups are kept in memory per HISTORY ENTRY
  (`OPEN_BY_ENTRY`, keyed by the router's `location.key`) — never in
  localStorage, which would break «closed at first».
- **A search opens what it found**: with text in the box every group holding a
  hit stands open (the chip beside a profile's name on the other tabs searches
  its role here, so it lands on an open group). A group folded by hand during
  the search is forgotten with the next keystroke; clearing the box returns
  the groups the person had opened themselves.
- **The header does not move when a group opens**: with every group closed no
  row fills the narrow columns, so the name column takes the leftover width
  (`w-full` on its header) and the other two carry a minimum — otherwise the
  browser re-divided the columns the moment the first group opened.
- Frontend only (`pages/admin/SpecialRoles.jsx`); the answer of
  `GET /admin/special-roles` is unchanged.

## Top-managers placed from Verifix (2026-12-25)

The operator, two days after the guests and the cause owners: «Top
Managementga ham Mexmonlarga qilganingdek Special role berib chiq Verifix
orqali». `vfx_roles.ROLES` = guest · idle-owner · **top-manager** — one more
entry, nothing else new.

- A top-manager's Verifix position is their special role under its department,
  by their tie (`role_profiles.vfx_employee_id`, kept on «Verifix sinxron») or
  — listed, opening nothing — by name; a top-manager Verifix gives no position
  stands in the list that closes the tab, with why and their own role in its
  column.
- **It only ADDS.** The role is made with no capabilities, so the day it
  appears nobody's rights move; what an admin ticks on it — or on its
  DEPARTMENT — comes on top of what the top-manager role opens, by the one seam
  (`special_roles.by_profile`). A plant lock still holds: for a top-manager
  pinned to one plant (`role_profiles.factory_id`) a capability at «all» reads
  as their plant's units (`capabilities._bounded`), whoever gave it.
- **A department that already gives something gives it to them too**, from the
  first sync that places them — that is the department rule, and each such
  arrival is a «Jurnal» row (`identity.special_member_set`).
- They are CALLED by the position from then on wherever a special role names a
  profile (header, switcher, profile chip, the Profiles tabs) —
  `special_roles.called` prints the Verifix position ahead of a hand-made
  role's name; a hand-made role they hold keeps its capabilities.
- Nothing is run once: the next sync (10 minutes, or the tab being read)
  writes them. Tying one is refused to a non-admin who does not hold what the
  position and its department carry (`verifix_sync._tie_within`), as for the
  other two.
- Shift-managers, brigadirs, leaders and admins are NOT in `ROLES` — nobody
  asked, and a brigadir's or a leader's place is their unit and cells, not a
  position. `tests/test_vfx_roles.py`
  (`test_a_top_manager_is_placed_like_a_guest`) pins it.

## On a phone (2026-11-20)

See `docs/leader-phone.md` — «a leader deletes no concern at all» — an identity rule in `routers/concerns.py` `may_delete`; no grant (`page.admin.concerns` included) reopens it. md+ is unchanged.
