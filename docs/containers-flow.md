# Container issuing — AXO → Logistics → Leader

The design and its reasons are `docs/plan-axo-containers.md` (agreed with the
operator 2026-11-14). This file records what is BUILT.

## The «Konteynerlar» app and «Konteyner berish» (`/containers/flow`, 2026-11-14)

The operator, on the launcher: «open one button here and build everything
here, and make it visible only there and for admins; moreover bring the
containers row from production and move it into the new button».

- **A new launcher app `containers`** (`APPS` in `config/navLinks.js`, icon
  `Package`, hue `yellow` — a new `[data-app-hue]` pair in `index.css`; after
  «Oshxona»). It holds two rows:
  - **«Konteynerlar»** (`/containers`, the TV board, `docs/shift-report.md`) —
    MOVED out of the Production app by `app: "containers"`. Its page key is
    unchanged; **shift- and top-managers hold it from 2026-11-15** (the
    operator: «add tv mode for shift managers and top managers» —
    `startup.containers_tv_managers`), so the two pages of the section sit
    side by side for them. **Its day stepper reaches TOMORROW (2026-11-30,
    the operator: «plans are putting one day before»)** — › stops at the day
    after the live one (`max={nextISO(live)}`), so tomorrow's typed ПЛАН is
    read as containers the day before; the endpoints never refused a future
    day.
- **Without the launcher (a shift-manager, a brigadir) both rows sit in the
  sidebar's own «Konteynerlar» section**, right after Production — `group:
  "containers"`, a NAV_GROUPS entry of its own (2026-11-15, the operator, on a
  shift-manager's sidebar: «it should be outside the production»). Until then
  they fell into the Production group; a top-manager or admin with no app open
  (the whole register) saw the same.
  - **«Konteyner berish»** (`/containers/flow`, `pages/ContainerFlow.jsx`) —
    page key **`container-flow`** (admin-only by default, `[]`; from
    2026-11-14 — it was `adminOnly` with no key on its first day).
  - **«Konteyner taqsimlash»** (`/containers/split`, 2026-11-21) — the
    LOGISTICS side as a row of its own, page key `container-logistics`. Its
    record is «Logistics has a row of its own» below.
- **Logistics has a row of its own — «Konteyner taqsimlash»**
  (`/containers/split`, 2026-11-21). The operator, with a screenshot of the
  sidebar's two rows: «add another row for logistics to splitting the
  containers and make it visible the given name for all devices like laptops,
  pc and mobile phones. I saw last version are not visible for logistics to
  split the containers for supervisors. The thing which related to the
  logistics bring to the new row». (The same words without the screenshot were
  first read as a row inside the cell list — v4.625.1, below; the ROW meant
  was the menu's.)
  - **One component, two sides**: `pages/ContainerFlow.jsx` takes
    `side="logistics"` on the new route. There the viewer is logistics and
    nothing else (`roles` — no AXO strip, no «Qabul», no settings); the tabs
    are «So'rovlar» · «Tahlil» · «Hisobot» (`LOGI_TABS`, remembered in
    `cflow_split_tab`).
  - **The split lives on that row ONLY.** On «Konteyner berish»
    `roles.logistics` is always false, so nobody — an admin included — has
    «Taqsimlash» / «Yetkazildi» there; an admin splits on the new row too. No
    endpoint changed: `LOGI` guards what it guarded.
  - **Who sees which row**: the new row asks `container-logistics`
    (Nuriddin aka, Yusuf aka; admins), and «Konteyner berish» no longer lists
    that key (`navLinks.js`), so a logistics person's menu has ONE containers
    row. Its route still lets the key in, because the page sends a viewer
    holding ONLY `container-logistics` across (`toSplit`, a `<Navigate
    replace>` keeping the query) — a bookmark, an in-app notice, a Telegram
    card from before. Somebody holding another key as well keeps both rows.
  - **The workshop names, in sight on every screen.** On this row the requests
    are CARDS at every width (`RequestsTab` `logiSide`: one column on a phone,
    two from md, three from 2xl; laid out as the board below) — never the
    one-line table, which kept a
    split's cells in a hover tooltip no phone can open and no laptop shows
    until pointed at. Each card lists every brigadir's part cell by cell, the
    cell's workshop name on its own wrapping row under the code (`CellList`
    `workshops`). `GET /requests` carries `workshops` {code: {lang: name}} for
    the cells of the day's parts (`cell_workshops`, one lookup, none when
    nothing is split by cell; a bundle from before ignores it). AXO's page is
    unchanged — table from md, cards on a phone, codes only (the earlier pick).
  - **The requests are a BOARD, not a list** (`SplitBoard`, v4.630.0, the same
    day). The operator, on the row's first form: «make the container split
    page request more advanced and more convenient — this condition is not
    good and takes a lot of time to figure out». It was every request of the
    day in HOUR order under «Kun holati»'s seven figures, so on a phone the
    first request still to split sat 2,200px down, behind the finished ones.
    Now three sections, in the order the logistics person asks:
    **«Taqsimlash kerak»** — the waiting requests, the nearest deadline first
    (an overdue one leads, a red edge, its «N daq kechikdi» in a red pill; the
    last half hour in a yellow one), each with a filled «Taqsimlash» /
    «Yetkazildi» button; **«Brigadir qabulini kutmoqda»** — the split requests
    a brigadir has not confirmed, each brigadir a block (`PartBlock`: name,
    counts, «Yetib keldi» / «Qabul kutilmoqda» / «Kam keldi» + «Keldi: N»,
    then the cells with their workshop names); **«Yakunlangan»** — every
    brigadir confirmed, a dispatch area delivered, or cancelled: FOLDED, its
    count on the head, the latest hour first. The three heads are always
    drawn, with their counts and a fixed line when empty, so a split moves one
    row from the first section to the second and nothing else. «Kun holati»
    is not drawn on this row (AXO's page keeps it); a split card carries no
    clock and no «from → to» line — a bare «20:32» named nothing.
  - **Every request on the board is a MINIMISED ROW that opens** (`BoardRow`,
    v4.631.0, the same evening). The operator, on the first board of full
    cards: «I like it — can you minimize it, after opening it should give the
    whole information; logistics work only on phones and PCs, find the
    suitable design for that». Each section is ONE bordered list. **Shut**, a
    row is what is needed to choose — on a PC one line: the hour · every count
    (`CountTags wrap`: a second line before any is cut, measured at 1024px) ·
    the time left in its pill or the receipt chip · «Taqsimlash» · ⋮; on a
    phone two short ones: the hour with the button, then the state and «Jami N
    ta». **Open**, it is everything: the counts (a phone only — a PC's row
    already lists them), who asked whom, «… gacha» or «Taqsimlandi: who ·
    when», the note, each brigadir's `PartBlock` with the cells and workshop
    names (side by side from md), dispatch, a cancel note. All rows start
    shut; the opened ones are remembered by request id (`openIds` in
    `SplitBoard`), so a refresh or a row moving to the next section leaves
    them as they were. Sample day of eight requests on a phone: 755px, one
    screen (it was 1,700px of cards). **The whole head toggles**: one empty
    button (`.board-row-toggle`, index.css — its hover wash and focus ring
    are the head's) lies under the head, the head's content is drawn over it
    with `pointer-events-none`, and «Taqsimlash» and ⋮ take their own presses
    — a button cannot hold other buttons, and a chevron-only target is too
    small for a thumb. Nothing animates its height (`docs/motion.md`); the
    chevron turns. The full cards of v4.630.0 are gone from this row;
    `RequestCard` is AXO's phone card again, exactly as before the row existed.
  - **Each brigadir's `PartBlock` is a card in that brigadir's own hue**
    (2026-11-22, the operator: «add visible color for names of brigadirs or
    just for box — it should be visible for logistics at least»): a 12% tint,
    a border mixed 45% toward the hue, a 3px left edge, and the name in the
    hue through `.chat-ink` (legible on both themes). The hue is `nameHue` of
    the brigadir's raw name — the one their avatar's initials and their name
    in a chat are painted in — so a brigadir wears the SAME colour on every
    request and every day, never one handed out by position in a split. It is
    an identity, not a status: the receipt chip beside it stays the one
    verdict.
  - **Every split cell names its BO'LIM** (2026-11-23, the operator: «we have
    to give logistics that kind of information — about the team, they have to
    know where it is located»): under the workshop name, a pinned line «Pirog
    tayyorlash sexi · 2.07 · A blok · 2-qavat» — on the board's `PartBlock`
    and in the split dialog («Taqsimlash»), from `places` on the requests
    answer and on the split hint (`services/bolims.cell_places`). A cell with
    no bo'lim prints no line. The brigadir's Telegram card is unchanged (a
    brigadir knows where their team is). The record of bo'lims is in
    `docs/cells-and-org.md`, «Bo'lims».
  - **…and at the BRIGADIR** (the same day, the operator chose «brigadir level
    in split»): under a brigadir's name — on the board's card, and in the
    dialog as soon as the brigadir is picked, before any count — one pinned
    line per bo'lim their cells work in, the cells in brackets: «Pirog
    tayyorlash sexi · 2.07 · A blok · 2-qavat (7411, 7416)» (`BolimSummary`
    in `flowUtil.jsx`). The per-cell line stays.
  - **«Bo'limlar» `/containers/bolims` — each team's room, set by HAND**
    (the same day, the operator: «open another row after container split …
    most of teams location written is incorrect, i want to change it by hand,
    so make it possible and easy»; «just for me»): a menu row of its own after
    «Konteyner taqsimlash», page key `container-bolims`, ADMIN-ONLY until the
    operator grants it (`pages/ContainerBolims.jsx`). Every live cell of the
    brigadirs the flow serves (`flow_units`), grouped by brigadir.
    «Hammasi / Bo'limsiz · N» narrows to the teams with no room;
    «Xonalar ro'yxati» renames or moves rooms (no delete here). **Typed
    like a spreadsheet** (the operator, the same day: «edit it by hand in
    the easiest way possible» — chosen over ticking many teams at once):
    each team has three fields, Room · Block · Floor. The room field lists
    the rooms that match what is typed (the page's own list under the field,
    ↑ ↓ Enter or a click — the browser's `datalist` was tried and dropped:
    it looks different in every browser and in Telegram); a picked room
    fills its block and floor and saves at once. A row saves when focus
    leaves it or on Enter, and Enter moves to the next team; Escape puts the
    row back. What was typed goes to `PUT …/bolims/cell/{cid}/place`: the
    page sends the room's id when name · block · floor match one it lists,
    else the typed three, which the server FINDS (any language, any case,
    the same block and floor) or MAKES — one new room, named in `name_ru`
    when typed in Cyrillic, else `name_uz`; the same name on another floor
    is another room. A blank room takes the team out of every room. The
    page always reads fresh on open (`refetchOnMount: "always"`) — the
    kept query cache once opened it on a copy from before a save. The operator's answers: PICK a room from one list (one spelling
    per room — renaming a room fixes every team in it), never free text; the
    flow's teams only. The rooms are the same `bolims` /cells reads; its
    door is `/api/container-flow/bolims` (`BOL` = `require_page
    ("container-bolims")`), each change in «Jurnal».
  - **The split dialog reads in the order it is filled** (`AssignModal`, the
    same release; nothing in what it sends changed). **How much is handed out
    is PINNED to the top** — one chip per type, «To'rtburchak 187 / 232 · qoldi
    45», green with a tick when it is all out, red «N ortiqcha» past the
    request; it was the dialog's LAST line, under 1,700px of rows on a phone.
    (Sticky at `top: -16px`: a sticky box stops at its scroller's padding, and
    Modal's body is `py-4`.) A brigadir's block is WHO (the picker, the bin
    beside it, «Bugun shu soatgacha berilgan: …» under it) → HOW MANY (each
    count with its own «Limit: N» on its label's line — the one sentence
    listing every limit over all the fields is gone; `cflow.lim.row` /
    `.before` are no longer read) → TO WHICH CELL (the cell list, now under the
    counts it follows from).
  - **The name fits the sidebar in all four languages** (191px of label
    room): «Konteyner taqsimlash» · «Контейнер тақсимлаш» · «Логистика
    контейнеров» · «Container split». The Russian is NOT «Распределение
    контейнеров»: that is 201px and the sidebar cut it to «Распределение
    контейне…» — measured, do not lengthen it. The same key names the
    `container-logistics` screen on the org chart's «Ilovalar» (`config/pages.js`).
  - **Telegram**: a card to a logistics person (a new / changed / moved /
    cancelled request, «N ta so'rov») opens `/containers/split`
    (`LOGISTICS_PAGE`, `_logi_markup`); AXO's and the managers' alerts and the
    brigadirs' cards keep `/containers/flow`. The in-app notice's subject
    stays `NOTIFY_PAGE` on purpose — a tab opened before this day knows no
    other address, and the redirect above finishes the trip.
  - **The sidebar**: a row with another row nested under its path
    (`/containers` over `/containers/flow` and `/containers/split`) is now
    `end`-matched (`Sidebar.jsx` `renderLink`), so on a containers sub-page
    «Konteynerlar» no longer wears the active gold beside the row that has the
    pill. A row with no nested row is untouched (`/cells/12` still lights
    «Yacheykalar»).
  - With a stored launcher layout the row shows up by itself in the app the
    code puts it in (`docs/navigation-and-shell.md`, «a screen the layout does
    not place»); the operator moves it on the org chart like any screen.
- **Who sees which page** (2026-11-21, v4.632.0). The operator: «show the
  containers page to the responsible persons: for the shift managers — just
  they can see, not change or edit, and they don't need notification; for AXO
  — containers and container issuing; for logistics — containers and container
  split». One one-shot, `startup.containers_who_sees_what` (flag
  `oneshot:containers_who_sees_what_nov21`; `later` in the lifespan, after the
  17 Nov one-shot that switched the managers' alerts on):
  - **AXO** (`axo_people` — every profile with a PERSONAL grant of
    `container-flow`; Fozilova Dilafruz): «Konteynerlar» + «Konteyner berish».
  - **Logistics** (`logistics_people` — a personal grant of
    `container-logistics`; Nuriddin aka, Yusuf aka): «Konteynerlar» +
    «Konteyner taqsimlash». They held only their own page until then.
  - Both get a personal `page.view.containers`; nothing else they hold is
    touched, and the one-shot reads who they are at the moment it runs — a
    person granted AXO's or the logistics page LATER gets the board by hand
    («Shaxsiy vakolatlar»).
  - **Shift managers see ONLY «Konteynerlar» and hear nothing**: the role is
    re-ticked on the board should the stored matrix have lost it, and the
    «Sozlamalar» switch `notify_managers` goes **OFF** — neither «not split by
    its deadline» nor «still unconfirmed» reaches them. AXO's own alerts
    (`notify_axo`) stay on. That first one-shot left them «Konteyner berish»
    as watchers; the operator, the same evening: «shift managers should see
    only the containers page» — so `startup.container_watch_shift_managers_off`
    (v4.633.0, its own flag) takes the role off `container-watch` in the
    stored matrix, and the key's default is `["top-manager"]` in
    `permissions.py` and `config/pages.js`. **Top-managers still watch**
    «Konteyner berish» (nobody asked otherwise). Neither sees «Konteyner
    taqsimlash».
  - Once: a grant taken back, or the switch turned on again, sticks. The run
    DMs the admins who got what.
- **«Reja va haqiqat — jami» opens «Tahlil»** (`PlanVsGot` in
  `components/containers/FlowAnalytics.jsx`, v4.633.0, 2026-11-21). The
  operator: «add for the analytics part: for the plan all supervisors have to
  get this amount and they actually got this amount — I need just numbers,
  like overall». The FIRST card of the tab, above the request figures, for the
  tab's period and every brigadir: four numbers — **Reja bo'yicha** (the plan:
  `day_need`, «Konteynerlar»'s own per-brigadir figure), **Taqsimlangan**
  (split to them, with its share of the plan), **Aslida olindi** (confirmed on
  «Qabul», its share, coloured by the vyp band) and **Farq** (received − plan,
  signed, red below the plan) — then the same per container type as a
  four-column table with a «Jami» row (short type names, so it fits a phone at
  336px; the full name on hover). No new read: it is `need_vs_got` — the rows of
  «Kerak va olingan — kunlar bo'yicha» further down — summed in the browser,
  so the two cannot disagree. One line under the numbers names what is split
  and not yet confirmed («… kamchilik emas») and, when the period reaches
  today, that the day is still running while the plan is the whole day's; the
  line keeps its height. Hidden when the need could not be read or the period
  has neither a plan nor a split. Both pages' «Tahlil» show it («Konteyner
  berish» and «Konteyner taqsimlash»).
- **Not touched** (the operator, asked the same day): the «Konteynerlar» /
  «Soatlik» views on «Zagruzka fayli»'s «Jamoalar» card and «Konteynerlar —
  jami» on «Smena kunligi».
- **Who presses what** — the page keys below, admin-only until granted (all
  but the watch key); any
  opens the page (`page: [...]` on the nav link and the route —
  `canAccessPage` takes a LIST, any of them):
  - **`container-flow` is AXO** (the operator, 2026-11-14: «show this page for
    Fozilova Dilafruz, she is the member of AXO and she has to create the
    requests»): «So'rovlar» → «Yangi so'rov», cancelling one, the «AXO» tab
    (issuing an hour), settling a dispute from «Hammasi».
  - **`container-logistics` is Logistics** (the same day: AXO «should not
    choose the brigadirs, she has to choose Nuriddin aka, he is the guy from
    logistics, and Nuriddin aka has to choose the brigadirs»): the requests
    addressed to them on «So'rovlar» → «Brigadirlarga taqsimlash», and the
    «Logistika» tab (a batch's delivery / send-back).
  - Both read «So'rovlar», «Hammasi» and «Hisobot». A logistics person who is
    not AXO sees only the requests addressed to them.
  - **Admins only** (`verify_admin`): a leader's answer, «Majburan yopish»,
    writing the settings — the «Liderlar» and «Sozlamalar» tabs.
  - The server says who the viewer is (`GET /settings` → `admin`, `axo`,
    `logistics`, `_roles`); the tabs follow it. Guards: `PAGE` (AXO), `LOGI`
    (Logistics), `ANY` (either) in `routers/container_flow.py`.
  - Holders: **Fozilova Dilafruz** (guest, AXO —
    `startup.dilafruz_container_flow`), **Nuriddin aka** and, from 2026-11-16,
    **Yusuf aka** (both «Kutish mas'uli» profiles, Logistics —
    `startup.nuriddin_container_logistics`, `startup.yusuf_container_logistics`);
    docs/data-fixes.md. With two, AXO picks the addressee on «Yangi so'rov»;
    the form starts on whoever that device sent to last (`cflow_last_logistics`),
    and each logistics person sees only the requests addressed to them.
  - **Umarbek Karimov (shift manager) holds every page of the app** (2026-11-25,
    the operator: «open container app for Umarbek Karimov shift manager all
    page»; told that the split page makes him a logistics person — every
    AXO request, its Telegram card, the 30-minute re-send — and AXO's page an
    AXO, chose «All 4, full powers»): personal grants of `containers`,
    `container-flow`, `container-logistics` and `container-bolims` on his
    profile (`startup.umarbek_containers_all`, once, flag
    `oneshot:umarbek_containers_all_nov25`). `container-receive` and
    `container-extra` are a brigadir's keys and were left alone.
  - **`container-receive` is a brigadir's «Qabul»** (2026-11-14): confirming
    what reached their line from a split request — their OWN unit only (a
    supervisor's `role_id` is the unit), admins any. **Open to the brigadir
    role from 2026-11-15** (the operator asked how brigadirs accept and which
    pages to open, and answered «Yes, both» — `startup.container_receive_brigadirs`,
    default `["supervisor"]`); nothing else is opened to them (a
    holder of only this key sees the «Qabul» tab and nothing of the AXO /
    logistics side — `WHO` reads `/settings`, `RECV` the receipts).
  - **`container-watch` is the shift- and top-managers WATCHING** (2026-11-15,
    the operator: «make it visible for shift managers and top managers too»,
    asked and answered: the whole page, watch only). The one key that is NOT
    admin-only by default: `["top-manager", "shift-manager"]`. It joins every
    READ — `ANY` (board, requests, history, teams, readiness, report and its
    Excel, `hour-need`), `WHO` (`/settings`) and `RECW` (the receipts) — and
    no write: a test walks every POST / PUT and fails if one takes the key.
    A watcher sees «So'rovlar» (all requests, «Kun rejasi» with inert tiles),
    «Qabul» (every unit, no button), «Hammasi» (no «Hal qilish») and
    «Hisobot»; no «Yangi so'rov», no split, no settings.
- **The one message** (2026-11-14): a new or cancelled request DMs its
  logistics person (`notify_request`, keys `container_request_new` /
  `_cancelled`, a button opening the page; category «other», subject `page`
  `/containers/flow`) — **only while «Sozlamalar» → «Telegram xabarlari» →
  «Logistika xodimiga» is
  on** (`container_flow.notify_logistics`, OFF by default; a settings save from
  an older tab without `notify` leaves it as it is). **Switched ON on
  2026-11-15** at the operator's word («turn on the telegram messages for
  nuriddin aka») by `startup.container_flow_notify_on` (docs/data-fixes.md).
- **The brigadir's card** (2026-11-15): when the logistics person splits a
  request, each brigadir of it gets ONE card (`notify_split`, key
  `container_split`, subject page `/containers/flow`): the hour, their unit's
  counts, who sent it — and two buttons. **«✅ Hammasi keldi» (green) confirms
  in the bot** (callback `crv:<request>:<unit>`, `_crv_callback` →
  `receive_from_bot`: the tapper must be an approved holder of
  `supervisor:<unit>` — callback data is typeable and a card can be
  forwarded; once; the card's buttons become a disabled «✅ Qabul qilindi ·
  HH:MM»; logged as `containers.request_received` with `via=bot`).
  **«✏️ Boshqa son»** opens `/containers/flow?tab=receive&rcv=<request>` —
  «Qabul» with that card's count dialog open. Sent only while «Sozlamalar» →
  «Brigadirlarga» is on (`container_flow.notify_brigadirs`, switched ON once by
  the same one-shot) and only to a brigadir who may open «Qabul»
  (`receive_open`: a personal grant / deny on the profile, else the role's
  page access) — a card whose buttons lead to «no access» is worse than none.
- **The reminder** (2026-11-15, the operator: «add a reminder for brigadirs who
  don't confirm»; `remind_unconfirmed`, on the flow's clock — every minute
  since 2026-12-06, `TICK_MIN`; it was 5): ONE per
  unit of a split request while its part is unconfirmed — `REMIND_AFTER_MIN`
  (**10**, 2026-12-06, the operator: «send them twice between 10 minutes and
  that's all … do not send this request them again» — the split card at 10:00,
  the reminder at 10:10, nothing more automatic) after the SPLIT (`remind_at`;
  2026-11-30, «remind them the split and that's all», it was 30 minutes then —
  until then it came 30 minutes into the hour the containers are for, or after
  the split if later). An admin's or logistics person's «Eslatish» tap is a
  person's own act and is left as it is. The escalation to shift
  managers counts from it, as before. Only inside `REMIND_WINDOW_MIN` (120) of that
  moment, so a clock that was down never sends a burst about hours long gone.
  The part is claimed (`container_request_parts.reminded_at`) and committed
  BEFORE the card goes out, so two workers never send it twice. Same card and
  buttons, headed «⏰ Konteynerlar hali tasdiqlanmagan» (key
  `container_split_remind`); same switch and access rule. «Qabul» shows
  «Eslatma yuborildi · HH:MM» on the card.
- **Only on the brigadir's working shift** (2026-11-30, the operator: «send the
  brigadir the requests for containers only on their working shift»): the
  split card, its reminder and the cancel card reach a brigadir only while
  their unit's shift is on by the platform clocks (`cell_hours.defaults` —
  shift 1 08–20, shift 2 20–08), opened `ON_SHIFT_EARLY_MIN` (120) before it
  starts, because the first hours' containers are split before the shift
  (`on_shift`). Off shift the message is simply not sent — the request still
  waits on «Qabul». **The reminder is stricter — inside the shift itself,
  no early window** (`on_shift(…, early=0)`; the operator, the same day:
  «don't remind for brigadir at the night or not in their shift»): a
  reminder due before the shift starts waits for it and goes then only if
  still inside `REMIND_WINDOW_MIN` of its due time, else never. A night
  shift's brigadir IS reminded at night — that is their shift. A unit with
  no shift is never gated.
- **Cancelling after the split** (2026-11-15, the operator: «open an option to
  cancel the request after all»): AXO / an admin may withdraw a request while
  it waits OR after its split, **until a brigadir confirms containers
  arriving** (`received` refuses it — what reached a line is a fact a cancel
  would erase from the report; the ⋮ item stays listed, disabled, its reason
  in the title). Withdrawing a split request tells the logistics person and
  each of its brigadirs (`notify_split_cancelled`, key
  `container_split_cancelled`, no buttons); a «Hammasi keldi» tapped on the
  old card answers that the request was cancelled and greys its buttons. Sent on a thread after the
  commit, so a save never waits on Telegram. Nothing else here messages
  anybody.

### «Partiyalar» REMOVED, and AXO edits a waiting request (2026-11-18)

After a review of the app the operator answered «make it» to two points:

- **The automatic batches are gone.** «Partiyalar» — a batch drafted for each
  ENROLLED unit and hour, issued by AXO, delivered by Logistics, split between
  teams and accepted by leaders — was the first design; the request flow
  (AXO → a logistics person → brigadirs) replaced it on 2026-11-14, no unit
  used it, and only admins could see it. Removed: the tab and its four steps
  (`pages/ContainerFlow.jsx`), the drafting on the clock (`tick` now runs the
  reminder, the overdue alert and the escalation), the doors `/board`,
  `/issue`, `/batches/…`, `/teams`, the enrolled units and the top-up
  threshold on «Sozlamalar» (`settings` / `save_settings` carry only the
  switches; an older tab still sending `units` / `topup_min` is ignored, never
  refused), and the batches' half of «Hisobot» and its Excel (requests only
  now). Kept: the tables and their data (`container_batches`, `…_batch_lines`,
  `container_shares`, `container_events` — migrations stay additive), the
  readiness check on «Sozlamalar» (a line with no hour adds nothing to its
  brigadir's limit — reworded so), and «AXO zaxirasi» still counting a batch
  issued in the past. The sections below that describe the batches are the
  record of what was removed. A tab remembered on «Partiyalar» opens on the
  first tab.
- **AXO edits a request while it waits** (`edit_request`, `PUT /requests/{id}`,
  `PAGE`; ⋮ → «Tahrirlash» opens «Yangi so'rov» on that request): the hour,
  the counts, whom it goes to (a person or everybody), the note. Once split it
  is the brigadirs' — cancelling stays the tool (`state`). A changed request
  is «Yangi» again (`seen_at` cleared); a new hour moves its deadline (`_due`
  from now) and re-arms the overdue alert. A brigadir's approved extra keeps
  its hour (`extra_hour`) and never goes past what the brigadir asked
  (`over_ask`; `approved` follows). Telegram (behind `notify`): the same
  people «o'zgartirildi» (`container_request_edited`), a new addressee the
  ordinary «new» message, the one it left «boshqa logistga o'tkazildi»
  (`container_request_moved`). The action register keeps every changed field
  old → new (`containers.request_edited`).

### How it worked — the removed batches (`services/container_flow.py` before 2026-11-18)

- **Only ENROLLED units get batches** — `container_flow.units` in
  `app_settings`, set on the page's «Sozlamalar» tab; **none by default**, so
  shipping the engine changed nothing until a unit is switched on.
- **The need** is `hourly_containers.unit_teams(dash)` — `unit_hours` kept per
  TEAM (a work centre, one group of it, or its unlettered lines; **keep the two
  in step**, a test adds the teams back up to the unit) off the unit's own
  `production._build_dashboard`. So a batch asks for exactly what «Soatlik»
  shows.
- **Drafting** (`draft_due`, every 5 min by `register_jobs` — both entrypoints
  — and at most once a minute on a board read): for each enrolled unit and
  each hour H whose window is open (H − 120 min until the hour ends), a
  `regular` batch with the need **frozen** on it: `container_batch_lines`
  (need per container type) and `container_shares` (`due` per team × type,
  with the team's cell code and leader as text). `hour` counts from the day's
  midnight and runs past 23 for a night shift. One drafter at a time
  (`pg_advisory_xact_lock`).
- **Top-up**: on a later pass, where an hour's live need has outgrown what its
  regular + top-up batches froze by `container_flow.topup_min` (default 2) or
  more of one container type, a `topup` batch for the difference. A shrinking
  plan takes nothing back.
- **The deadline** (`_due`): delivery by H − 60 for a batch drafted on time;
  a batch that could only be drafted later (a plan typed late, people not yet
  counted, a top-up) is due 60 minutes after its draft —
  judged from when it existed. *This answers the plan's open question 1 with a
  default; the operator has not ruled on it.*
- **The steps** — each a `FlowError(code)` when the state or the numbers do not
  allow it (the router answers 409, the page words `cflow.err.<code>`):
  `issue` (AXO; `POST /issue` takes a whole hour's batches, all or nothing) →
  `deliver` (Logistics, at the unit — **on-time is read from this**, `late` =
  delivered after `due_at`; a count may be corrected) or `send_back` (to AXO,
  with words; the deadline does not move) → the split → `answer` per team
  (`all` / `actual` / `refuse`) → closed once every team answered, `disputed`
  while a team took fewer, until `settle` (a note). `force_close` (a note,
  `forced`) is the only way a batch closes without its steps.
- **A lower number needs a reason at every step** — `short · damaged ·
  wrong_type · other`, «other» with words.
- **The split** (`split`): each team its frozen due when enough arrived (a
  surplus stays with the batch); otherwise cut in proportion by LARGEST
  REMAINDER, so the parts add up to what was delivered.
- **A REQUEST — AXO → a logistics person → brigadirs** (2026-11-14; tables
  `container_requests` + `container_request_parts`, `create_request` /
  `assign_request` / `cancel_request` / `requests_of`). AXO never picks a
  brigadir: a request is the counts per container type, the production hour
  and ONE logistics person. **Who can be picked** (`logistics_people`) is every
  profile with a PERSONAL grant of `page.view.container-logistics` — opening
  the page to a whole role does not make its members addressees. Due an hour
  before its hour (or an hour after it was made, if made later — `_due`).
  The addressee (or an admin) splits it across brigadirs — a row per brigadir,
  a count per requested type, any non-archived brigadir; no type over what was
  asked (`over`), fewer needs a reason; the request is then `assigned` and
  CLOSED — nobody confirms the arrival yet (the operator's pick). `late` = split
  after the deadline. AXO / an admin may cancel one with a note — while it waits, or after its split until a brigadir confirms (below).
  **To which CELL how many** (2026-11-20). The operator first asked for the
  brigadir's OTDEL («every supervisor has his own otdel … logistics has to know
  in which otdel how many he has to send»), built that morning off Verifix's
  subdivisions as v4.594–4.597, then: «remove the otdel and replace the teams'
  yacheyka — for this supervisor he has to send this amount of containers».
  So the breakdown is per CELL, and nothing names an otdel any more. A
  brigadir's hourly need already comes per team (`hourly_containers
  .unit_teams`); `units_hours` keeps it per cell too (`_cell_hours` — a team
  under its cell's verifix CODE, a team with no cell under its work centre
  «A2894 · A»; teams of one cell add up). `cell_weights` gives each cell the
  weight of what it still needs from the day's start through the request's
  hour — the window of the limit — less what earlier splits sent it (its need
  alone when that leaves nothing); `cell_split` shares a brigadir's count by
  it, largest remainder (`share_out`), so the cells add up to the count; a type
  no cell needs goes to the brigadir's ONLY cell, or stays unbroken when they
  have several. The split stores it on each part (`container_request_parts
  .cells` {code: n}; NULL before 2026-11-20 or with no plan — the first
  version's `otdels` column stays in the table, unread). Shown: the dialog —
  under every brigadir row, live as the counts change (`cellSplit`, the
  browser's twin — keep the two in step); the request's phone card and the
  row's tooltip; the brigadir's card («Yacheykalar bo'yicha», also on the
  reminder); «Qabul». `split-hint` carries `cells` (the weights).
  **Each cell with its WORKSHOP name** (2026-11-21). The operator first asked
  for the cell's leader («put names of leaders for each teams yacheyka … just
  the leader of the yacheyka», shipped as v4.621.0, the «Boshqaruvchi»), then
  the same day: «we have to write the name of the workshop for each
  containers … remove the names, put just workshop names». So each cell reads
  «7416 · Tsentr. Moyka 1 smena» — the code stays, because workshop names
  repeat across cells. `cell_workshops` (live cells, by code: every language
  column of «Sex nomi», `cells.name_workshop_*`) fills `workshops`
  {code: {lang: name}} on each `split-hint` cell entry; the dialog prints it
  through `cellName` + `tx`, the split card and its reminder through
  `workshop_name` (the reader's column, else Russian, transliterated as text,
  never as a name). A work-centre key and a cell with no name print the code
  alone. **In the list the name has a row of its own, under the code and the
  counts, and WRAPS** (the same day, the operator: «add another row … make the
  given name visible for all devices … the last version is not visible for
  logistics» — the ROW the operator meant was a MENU row for logistics, built
  later that day as «Konteyner taqsimlash», above; this reading shipped first
  and stays): on one line with the counts it was cut to «0811 · T…» on a
  phone whenever the counts were long (`CellList`). A tab opened before
  v4.624.0 shows no name until it reloads — that bundle reads `leaders`. Only the split dialog and the brigadir's card (the operator's pick for
  the leader, kept), and from v4.628.0 the request cards of the logistics row;
  «Qabul» and AXO's request cards keep the code only. **This
  is the second place a workshop name is printed** (CLAUDE.md «Cell label»,
  `utils/cellName.js`) — the operator's own call, like the /cells register's.
  **The counts start from the hour's figure** (2026-11-14, the operator: «when
  we choose the hours the number of containers should appear by default, then
  if it is incorrect they will correct it by hand»): picking an hour on «Yangi
  so'rov» fills every count with the «Konteynerlar» page's number for that
  hour — the whole plant, every configured non-archived unit's
  `hourly_containers.unit_hours` summed (`plant_hours`, `GET /hour-need`,
  kept a minute; the page's own filters are not applied). A hand edit sticks
  until another hour is picked; a field that differs says «Hisob bo'yicha: N»,
  and an hour with no figure says so and leaves the counts to the hand.
  **A request its addressee has not opened yet looks NEW** (2026-11-14, the
  operator: Nuriddin aka could not tell an incoming request from the rest):
  `container_requests.seen_at` (`startup.add_container_request_seen`, a
  boot `run` step) is set the first time the ADDRESSEE opens «Brigadirlarga
  taqsimlash» (`POST /seen/{id}`, `mark_seen` — AXO or an admin opening it
  clears nothing; in `_SKIP`, not «Jurnal»: attention, not an act). Until
  then his row is tinted gold with a gold edge, bold, a «Yangi» chip and a
  filled «Taqsimlash» button, and the «So'rovlar» tab carries the count
  (`isFresh` in `FlowRequests.jsx`). Only a waiting request is new; nobody
  else sees the mark.
- **A request to EVERY logistics person — the first to split it takes it**
  (2026-11-18, the operator: «AXO should send one request and this request
  should go to both, and one of them should approve it, and that's all»; it
  came out of a review: a request addressed to Nuriddin aka waited until it
  was overdue if he was not on shift). `ALL_KEY` = `"*"` in
  `logistics_key` (no migration — the column is free text): «Barcha
  logistlarga» is the FIRST option on «Yangi so'rov», «Tayyor so'rovlar» and
  AXO's approval of a brigadir's extra, and the default on every device
  (`useLogisticsPick` / `LogisticsField` in `flowUtil.jsx`, stored under a new
  key `cflow_last_logistics_v2`, so an older remembered person does not
  override it; a named person can still be picked). While it waits it is on
  every logistics person's list (`requests_of` takes `[me, "*"]`), «Yangi» for
  each of them (`isFresh(r, me, logi)`; `/requests` says `logistics` — the
  viewer is one of them) until the first of them opens it, and each gets the
  Telegram message (`addressees`; `_tg_body` says «birinchi taqsimlagan
  oladi»). **Whoever splits it first takes it** (`assign_request`, the row is
  locked): its `logistics_key` / `logistics_name` become theirs, so from then
  on it is an ordinary request of that person everywhere — the list, the
  brigadir's card, the alerts, «Hisobot». The other one, a moment late, gets
  `taken` («Bu so'rovni boshqa logist allaqachon taqsimladi»), the dialog
  closes and the list refreshes; until 2026-11-23 it then left their list (now it stays, under its state — below). A waiting
  request to everybody that is past its deadline names «Barcha logistlarga»
  in AXO's / the managers' alert (`to_text`).
- **…and ALWAYS to everybody — no person is picked any more** (2026-11-23,
  the operator, pointing at the picker's list of five names: «send request to
  all logist person and show the status for all, just remove the rest of
  them»). Two halves:
  - **Nobody picks.** `LogisticsField` is no longer a select: on «Yangi
    so'rov», «Tayyor so'rovlar» and the approval of a brigadir's extra it
    STATES «Barcha logistlarga · N» (N = the logistics people) with the
    «birinchi taqsimlagan oladi» hint, or «no logistics person has access»
    when there is none — then the send stays disabled. `useLogisticsPick()`
    takes no argument and remembers nothing (`cflow_last_logistics_v2` is
    no longer read). **The server holds the rule**: the four routes that make
    or move a request (`POST /requests`, `PUT /requests/{id}`,
    `POST /requests/bulk`, `POST /extras/{id}/approve`) pass `TO_ALL`
    (`flow.ALL_KEY`) whatever `logistics_key` a body names — an older tab
    still sends one, and the field is now optional. The service keeps the
    named form for the requests made before; an EDIT of such a request sends
    it to everybody (the others get it as «new»).
  - **Everybody sees the state.** `GET /requests` gives a logistics person
    EVERY request of the day, like AXO, admins and watchers — a colleague's
    taken one stays on their list under its state and the colleague's name,
    instead of vanishing the moment somebody split it. Only the person who
    took it acts on it (`assign_request`'s `taken`, the page's `mayAssign` /
    `addressee` are unchanged); «Yangi» stays for a waiting request.
- **Three fixes after a review of the app** (2026-11-17; the operator asked
  what was wrong and what to add, and answered «Yes, build those 3»):
  - **The limit carries over** (`unit_limits`). It was counted hour by hour,
    so an hour that got nothing was LOST — its need could never be sent
    again and «received» could only fall behind «needed». Now a brigadir's
    limit at hour H is everything their «Konteynerlar» figures need from the
    day's start THROUGH H, less everything split to them for hours up to H.
    The day's total is still never passed: a request for H may take only what
    leaves every hour from H on within its own cumulative need (a later
    hour's split that used the carry-over is counted against an earlier
    hour's request). The dialog words it «Qolgan limit (kun boshidan)».
  - **«Tayyor so'rovlar»** (`prepared`, `GET /requests/prepared`;
    `create_requests`, `POST /requests/bulk`, AXO's door). AXO made every
    hour's request by hand. The button on «So'rovlar» (always drawn, with its
    count) opens the day's hours still ahead with what each needs less what
    was already asked for it; she ticks the ones to send — all by default —
    picks the logistics person once and sends them in one go, all or nothing.
    The addressee gets ONE message for the lot (`notify_requests`, key
    `container_requests_new`), never one per hour. An hour whose counts need
    changing is unticked there and made with «Yangi so'rov».
  - **What an hour still needs counts what logistics GAVE** (2026-12-01, the
    operator: a request asked 100 · 100 · 100 · 100, logistics split
    100 · 100 · 100 · 55, so the hour's next request must start at
    0 · 0 · 0 · 45 — «what logistics gave»). `taken(r, parts)` is THE rule:
    a SPLIT request takes what was given (its brigadirs' parts + the
    «Jo'natishga» lump / an area's delivery), a waiting one what it asks (so
    nothing is asked twice), a cancelled one nothing. «Tayyor so'rovlar»
    (`prepared`) and «Yangi so'rov»'s fill (`takenBy` in `FlowRequests.jsx`,
    its twin) both take it off; the field hint reads «Kerak N · ajratilgan
    M». The split dialog already limited each brigadir to need − given
    (`unit_limits`), so the 45 lands on whoever is still owed.
  - **The four trials below are EVERYBODY's who holds the page (the evening of
    2026-12-01, the operator: «now show to this changes to everyone who has
    this pages»)** — a few hours after each shipped for admins alone. «Avto
    taqsimlash» and the split dialog by container type are every logistics
    person's (`quick` and the dialog no longer ask `roles.admin`;
    `POST /requests/{id}/quick-split` is `LOGI`'s, passing `page_admin(...)`
    for `is_admin`, so the addressee and «Qabul qilish» rules are a hand
    split's: a colleague's accepted request answers `accepted`, a stranger
    `not_yours`); «Tasdiqlamagan brigadirlar» with «Eslatish» shows to
    whoever may split (`ctx.nudge` for `roles.logistics`; `POST
    /requests/nudge` is `LOGI`'s — the half-hour rule is per brigadir,
    whoever presses); the inside of an opened hour is `PartsList` for every
    reader of the split board. **Retired with it, not kept behind a switch:**
    the brigadir-by-brigadir `AssignModal` and the `PartBlock` cards — both
    are in git before v4.728.0. AXO's and the managers' requests list
    (`/containers/flow`) is unchanged: the board, the button and the dialogs
    live on «Konteyner taqsimlash» alone.
  - **«Brigadir qabulini kutmoqda»: WHO waits, and «Eslatish» (2026-12-01,
    the admins' alone for its first hours** — on sixteen hours standing at
    «Qabul 1/11»: «work on this thing too»; he left the choice of what to
    build open). On the split board (`SplitBoard`, `ctx.nudge` set for
    `roles.admin` then, `roles.logistics` now): a card «Tasdiqlamagan brigadirlar: N» over the rows — one
    chip per brigadir still silent, in their own hue, with how many hours wait
    on them (the hours in the chip's title), most first, read off the
    requests' own parts; and **«Eslatish»** in the section's head →
    `POST /requests/nudge?day=` (`ADMIN`'s door then, `LOGI`'s now) → `flow.nudge_unconfirmed`:
    ONE message per brigadir listing ALL their waiting hours (`_wait_body`,
    key `container_waiting`, a button to «Qabul») — never a card per hour.
    Only to a brigadir who may open «Qabul», only INSIDE their shift
    (`on_shift(…, early=0)`), at most once per `NUDGE_EVERY_MIN` (30) per
    unit — the last one kept in ONE settings row (`container_flow.nudged`, no
    column), and behind the brigadirs' switch. The answer says how many were
    told and how many skipped (off shift · reminded recently · no «Qabul»),
    and the page toasts it. The automatic one-time reminder is untouched.
    Not built, offered: a brigadir confirming every waiting hour at once, and
    closing an old unconfirmed split by itself.
  - **A brigadir's limit STOPS when their shift ends (2026-12-01, for
    everybody).** The operator, on a 21:00 request shared among sixteen
    shift-1 brigadirs: «why the 1-shift supervisors got the containers?» The
    limit carries over (17 Nov), so what a shift-1 unit was not given by
    20:00 stayed `left` all night; every evening request was split to people
    who had gone home, who — off shift — get no card and never confirm, which
    is much of what stood in «Brigadir qabulini kutmoqda». Now
    `unit_limits` zeroes `left` for an hour at or past the unit's shift end
    (`shift_end_hours`: shift 1 → 20, shift 2 → 32, by `cell_hours.defaults`
    in production-day hours — the clock `on_shift` judges messages by, so the
    two agree) and marks the unit `off_shift`. The hint leaves it out, both
    split dialogs show it no room, and `assign_request` refuses it («limit»).
    Inside the shift the carry-over is unchanged; a unit with no shift is
    never cut; an approved EXTRA still goes past every limit.
    **…and when the unit's PLAN ends** (the operator, an hour later: «after
    the plans ends the containers should stop coming for them»): past the
    LAST hour the unit's own «Konteynerlar» figures need anything
    (`units_hours`), `left` is 0 too and the unit carries `plan_ended` — a
    brigadir whose plan is done at 14:00 gets nothing at 15:00, though the
    shift runs to 20:00 (and a unit with no shift is cut by this rule as
    well). A request FOR the last hour, even a late one, still takes all that
    hour and the hours before it were owed — so the way to give a finished
    unit what it missed is a request for its last hour, not a later one. NOT changed:
    what AXO is offered to ASK for an hour (`hour_need_all`) still counts a
    day unit's line the timeline pushes past 20:00 — such a count now stays
    unsplit with the reason «limit».
  - **The INSIDE of an opened hour is one short list (2026-12-01, the admins'
    alone for its first hours** — «I meant the inside part … work inside
    hours»; the card above and «Eslatish» were not what he had asked for, and
    stay for the test on his word). `FlowParts.jsx` `PartsList`, picked in
    `BoardRow` by `ctx.admin` at first; everybody else kept the `PartBlock` cards —
    every brigadir's every cell with workshop and room, three screens for
    seven brigadirs. Here: three chips for the hour (waiting · arrived ·
    short), then a row per brigadir — name in their hue, a COLUMN per
    container type on a PC (a type reads straight down; words on a phone),
    where it goes (the rooms, one line), and the state with its time. Still
    WAITING first, then short, then arrived (dimmed). A tap on a row unfolds
    what the card always showed: the cells (`CellList`), who confirmed and
    when, what came and why fewer, the reminder's time. Looked at locally at
    1280px and 375px with invented figures.
  - **The split dialog BY CONTAINER TYPE (2026-12-01, the admins' alone for
    its first hours** — «change this split part too, make it easier for
    logistics to understand and add just for me»; `FlowSplitByType.jsx`,
    picked in `RequestsTab` by `roles.admin` at first, logistics kept `AssignModal`).
    Logistics load one TYPE at a time, and the old dialog draws every type on
    every brigadir's card, most of them greyed out at «Limit: 0». Here: a tab
    per container type and «Jo'natishga», each reading «Yashik 56/62» or ✓
    (given of asked — never a lone number, the «qoldi 6» lesson); under it
    ONLY the brigadirs who can take that type, one row each (name, limit,
    count; a tap on the name unfolds its cells with workshop and bo'lim);
    **«Jami beriladi»** — the type's ONE number: changed, it is shared across
    those brigadirs by their limits (`shareByCaps`, the server's `split`:
    whole when it covers them, in proportion when not); «Hisobga qaytarish»
    drops every edit. A shortfall that is only the limits' sends the reason
    «limit» by itself; a number lowered by hand asks why (`ReasonFields`). It
    posts the same `/assign`, so the record and every rule are unchanged.
    Looked at locally on 1 Dec at 1280px and 375px with invented figures.
  - **«Reja bo'yicha taqsimlash» — the split in one go (2026-12-01, the
    admins' alone for its first hours;** he asked for the split to be «faster
    … easy to use», then «do it just for me for the test»). The numbers are
    the platform's own, so the usual split is a look and one tap: a green
    button — **renamed «Avto taqsimlash» / dialog «Avtomatik taqsimlash» the
    same day, the operator: «what is the reja bo'yicha does? I don't get it»**
    — BEFORE the request's usual one (`RowAction`'s
    `quick`, set only for `roles.admin` at first; never on a dispatch area's request)
    opens `QuickSplitModal` — the plan read fresh from `split-hint`, one line
    per brigadir, the dispatch lump, the `SplitTotals` chips — and «Taqsimlash»
    posts `POST /requests/{id}/quick-split` (`ADMIN`'s door then). The server
    splits by ITS plan at that moment (`flow.quick_split` → `plan_of`: every
    brigadir up to what is left of their limit, every dispatch container and
    lid to dispatch, an approved extra whole to its brigadir), taking the
    «Qabul qilish» step for the actor where it applies, through
    `assign_request` — so it IS a hand split: the brigadirs get their card and
    confirm, logistics and AXO see it split, every limit holds. What no limit
    takes stays unsplit with the reason written by itself — `LIMIT_REASON`
    «limit» («Brigadirlar limiti to'lgan»), accepted by a split only
    (`SPLIT_REASONS`), never a picker option. «O'zgartirish» opens the full
    dialog. **Opening it to logistics = the endpoint's dependency to `LOGI`
    (passing `page_admin(...)` for `is_admin`) and `quick` for
    `roles.logistics`.** Planned after it, not built: the same button on the
    Telegram card, the editor by container type, several hours at once.
  - **The split dialog's pinned chips read «berildi N / so'ralgan M · K ta
    berilmadi»** (2026-12-01): they were «N / M qoldi K», which the operator
    read as «only K may still go» while N WAS the dialog's own rows — K is
    what the request asked and no brigadir's limit takes (a short split).
  - **Alerts** (`alert_*`; one message each, the page's button). To the
    request's AXO AUTHOR (`created_key`), switch `notify_axo` — ON unless
    switched off, since they answer her own requests: logistics split fewer
    than asked (`container_short_split`, how many and why), a brigadir
    confirmed fewer than sent (`container_short_receipt`), a request still
    unsplit at its deadline (`container_request_overdue`). To EVERY
    shift-manager profile (`shift_scope`'s fan-out), switch `notify_managers`
    — shipped OFF on 16 Nov, **OFF again since 2026-11-21** (the operator:
    the shift managers «don't need notification» — «Who sees which page»
    above), ON from 2026-11-17 until then (the operator, asked
    whether to switch it on: «Yes, switch on»;
    `startup.container_flow_managers_alerts_on`, once under a flag, so an
    admin's «off» later sticks): the same overdue request, and a brigadir
    still unconfirmed `ESCALATE_AFTER_MIN` (30) after the reminder
    (`container_unconfirmed`). Switching it on sends nothing about the past
    beyond the alert window: a request already claimed for its AXO author is
    never re-sent, and only a brigadir reminded 30–150 minutes before the
    switch can still be named. The two clock-driven
    ones run on the flow's tick, are claimed before sending
    (`container_requests.overdue_alerted_at`,
    `container_request_parts.escalated_at`) and fire only inside
    `ALERT_WINDOW_MIN` (120) of their moment.
- **An admin deletes a request outright** (2026-11-15, the operator: «put
  access for admins to delete the requests, I tested it and cannot delete
  it»): ⋮ → «O'chirish» on any request, in ANY state — a confirmed split
  included, which no cancel may touch — behind a danger `ConfirmDialog`.
  `DELETE /requests/{id}` (`verify_admin`, `delete_request`): the request and
  its parts are gone, and leave «Hisobot» and «Tahlil»; nobody is told; the
  action register keeps what it was (`containers.request_deleted`, its hour,
  state and counts). A Telegram card of it then answers «So'rov topilmadi».
  Cancelling stays AXO's everyday tool; deleting is for tests, duplicates and
  mistakes.
- **The page's parts stay in step** (2026-11-15, the operator: «I deleted it
  from requests but the receipts part — the brigadir still has the
  request»). The app keeps every answer a minute AND across reloads
  (App.jsx: `staleTime` 60 s + a persister), and a write refreshed only its
  own list, so «Qabul» kept showing a deleted request from that copy — on the
  deleter's screen and on the brigadir's phone. Now every write on the page
  re-reads EVERY `cflow-…` query (`flowUtil.refreshFlow`), and «So'rovlar» and
  «Qabul» re-read whenever they are opened or the app comes back to the front
  (`LIVE_LIST`: `staleTime 0`, `refetchOnMount` / `refetchOnWindowFocus`
  «always»); the kept copy shows only for the moment the new one takes. A
  card confirmed on a request deleted meanwhile says so («So'rov o'chirilgan»)
  and leaves the list.
- **«Qabul qilish» — a logistics person ACCEPTS a request, then splits it**
  (2026-11-23, the operator: «after the request which send by AXO, can we
  [add] the accept button for logistics, then split for supervisors». Asked
  what the button means: «he just accept the request but the action should be
  shown to all logistics, then after that split, and split also should be
  shown to all logistics». Asked whether it must come before the split:
  yes. Asked who sees it first: «show it only to admins first, after testing
  to others». Asked what else: «send this notification every 30 minutes as a
  reminder until they accept».)
  - **What an accept is.** `accept_request` (`POST /requests/{id}/accept`,
    `LOGI`): a waiting request becomes its acceptor's —
    `container_requests.accepted_at` / `accepted_by`
    (`startup.add_container_request_accept`, a boot `run` step, with
    `accept_reminded_at`), and `logistics_key` / `logistics_name` become
    theirs, exactly what the first split used to do. So from the accept on it
    is that person's request everywhere (the alerts, «Hisobot», the
    brigadir's card). Anybody a request is addressed to may accept it —
    any logistics person on a request to everybody, the FIRST wins (the row
    is locked) — or an admin; a second accept by the same person changes
    nothing, a colleague's is refused `accepted`, a split one's `state`.
    Accepting also opens it (`seen_at`). The reminders stop, and the other
    logistics people are told (below); AXO reads it on the page. It returns
    (request, whether THIS call accepted it), so a repeated accept tells
    nobody twice.
  - **The split and the delivery sit behind it** (`_accept_gate` in
    `assign_request` and `deliver_request`): an unaccepted request answers
    `accept_first` to whoever the step applies to; an accepted one was its
    acceptor's alone until 2026-12-06 — **now the whole team's** (below).
  - **The step is the ADMINS' alone until its switch is on.**
    `accept_applies(db, is_admin)` is the one question: an admin always
    accepts first; everybody else only once `container_flow.accept_step` is on
    — «Sozlamalar» → «Qabul qilish bosqichi» → «Logistlar uchun», OFF as
    shipped. While it is off a logistics person splits a request as before
    (no button, no reminder, the old card); a request an ADMIN accepted is
    that admin's, so test on a request made for the test. **Switch it on only
    on the operator's word** — it obliges Nuriddin aka and Yusuf aka.
  - **ON for every logistics person since 2026-11-24** — the operator's word,
    on «Konteyner taqsimlash»: «can you make it visible for logistics, they
    have to accept when AXO gives them the containers». Switched by the
    one-shot `startup.container_accept_step_on` (flag
    `oneshot:container_accept_step_on_nov24`), which reports to the admins the
    logistics people and the three message switches; an admin's later «off»
    on «Sozlamalar» sticks — the step never turns it back on.
  - **An accepted request is the logistics TEAM's — any of them splits it**
    (2026-12-06, the operator: «merge all accounts to one … if Nuriddin
    accepts the request from axo, yusuf and alisher cannot [split] it … whoever
    accepts it show it to everybody in logistics … comfortable for them to
    split»; the team named then: Nuriddin aka, Yusuf aka, Alisher — all three
    personal grantees, all three get the cards). Every logistics person already
    SAW every request (2026-11-23); what changed is who may ACT: `_accept_gate`
    lets any logistics person (`_is_logistics` — a `logistics_people` key) or an
    admin split / deliver an accepted request, never a stranger (`not_yours`).
    The page offers «Taqsimlash» / «Yetkazish» on a colleague's accepted
    request too (`actable` in `FlowRequests.jsx`: `accepted_at && logi`). The
    accept still names who took it (`accepted_by`, `AcceptMark`) and stops the
    reminders; a second ACCEPT by a colleague is still refused `accepted` (it is
    accepted already — there is nothing to take). Whoever SPLITS it becomes
    its `logistics_key` / `logistics_name` (the one who carried the
    containers), `accepted_by` keeps the acceptor. The colleagues' Telegram
    notice now ends «Taqsimlashni istalgan logist qilishi mumkin».
  - **An edit keeps the acceptor.** `PUT /requests/{id}` sends every edited
    request to everybody; `edit_request` ignores that for an accepted one —
    it stays with whoever accepted it, they are told «o'zgartirildi» and it
    reads «Yangi» for them again, and nobody accepts it a second time.
  - **Everybody sees it.** `requests_of` gives `accepted_at` / `accepted_by`
    on every row, and `GET /requests` adds `accept` — must THIS viewer accept
    first. On the page (`FlowRequests.jsx`): `AcceptMark` — «Siz qabul
    qildingiz · 14:05» / «Qabul qildi: Nuriddin aka · 14:05», green, in place
    of the «Ko'rildi» mark it supersedes — on AXO's table and phone cards, on
    the logistics board's shut row and in its opened detail (there it stays
    after the split too). `RowAction` is the ONE button of a waiting request:
    «Qabul qilish» (green — it decides, like the bot's), then «Taqsimlash» /
    «Yetkazish» in the very same spot, so an accept moves nothing on the
    list. With the 10-second read below, a colleague sees an accept within
    seconds.
  - **In Telegram.** Where the reader must accept first, the request's card
    leads with «✅ Qabul qilish» (`_accept_markup`, callback `cac:<request
    id>`) above «So'rovni ochish», and its hint says «birinchi qabul qilgan
    oladi» instead of «birinchi taqsimlagan oladi». `_cac_callback`
    (`telegram_bot.py`) → `accept_from_bot`: the tapper must hold a logistics
    profile (callback data is typeable, a card can be forwarded); the answer
    replaces the button with what happened — «✅ Qabul qilindi · 14:05»,
    «Qabul qildi: {name} · {at}» for a colleague a moment late, or that it is
    already split / cancelled / gone. While the step is closed only a card to
    an `admin:` profile carries the button (`_accept_for`). The card for
    several requests at once («Tayyor so'rovlar», `notify_requests`) has no
    button — each is accepted on the page, or from its reminder.
  - **The reminder** (`remind_unaccepted`, on the flow's tick): a waiting
    request nobody accepted goes out again — the same card, headed «⏰
    Konteyner so'rovi hali qabul qilinmagan», bell row
    `container_request_remind` — to each of its logistics people every
    `ACCEPT_REMIND_MIN` (30) from when it was made, until one accepts, it is
    split or cancelled, or it is `ALERT_WINDOW_MIN` past its deadline (the
    operator said «until they accept»; a request for an hour long gone nags
    nobody — the bound is mine). Three switches must be on: the step
    (`accept_step` — an admin's test of it reminds nobody), the logistics
    messages (`notify`) and its own, «Qabul qilinmagan so'rov eslatmasi»
    (`notify_unaccepted`, ON as shipped). Claimed (`accept_reminded_at`,
    committed) before sending. Switching the step on reminds, at the next
    tick, about every request already waiting half an hour.
  - **The colleagues are told** (`notify_accepted`; the operator, asked the
    same day whether the other logistics people should also get a Telegram
    message when one accepts: «Yes, add Telegram»): every OTHER logistics
    person gets «✅ Konteyner so'rovi qabul qilindi» — the hour, the counts,
    «Qabul qildi: {name} · {at}», «Endi uni shu logist taqsimlaydi», the
    page's button; bell row `container_request_accepted`. Never the acceptor,
    nor another profile of the same account (`skip_accounts` starts with the
    acceptor's holders). Once per accept — the page's route and the bot's tap
    both send it only for a NEW accept (the bot answers a repeated tap of the
    acceptor `mine`: the same words on the card, no journal row, no message).
    Three switches, like the reminder: the step (`accept_step` — an admin's
    test tells nobody), the logistics messages (`notify`) and its own,
    «Qabul qilinganda hamkasblarga» (`notify_accepted`, ON as shipped). A
    colleague's own older card keeps its «Qabul qilish» button until they
    tap it — then it says who took the request (the bot cannot edit a
    message it kept no id of).
  - «Jurnal»: `containers.request_accepted` (the page's route, and the bot's
    tap with `via: bot`).
  - A tab from before this release shows no «Qabul qilish»; once the step is
    open its split is refused `accept_first` until it reloads.
  - Offered and NOT chosen, so not built: a Telegram message to AXO on an
    accept, a «give back» for a request somebody accepted and cannot do, and
    the accept time in «Hisobot».
- **The logistics row re-reads the requests every 10 seconds** (2026-11-23,
  the operator asked why a request AXO had sent took a while to show on the
  logistics page). The server stored it at once and the bot's card went
  out at once (`notify_later`, its own thread); only the open page lagged,
  because it re-read the list once a minute, so a new request appeared
  0–60 s late unless the reader tapped the card or brought the app back to
  the front. «Konteyner taqsimlash» now re-reads every 10 s; every other
  row keeps the minute. `flowUtil.requestsEvery(logiSide)` is the one
  answer, and both readers of the list on a page (the «So'rovlar» badge and
  the tab) take it, because two intervals on one query let the faster one set
  the pace anyway. The read is four small queries (`requests_of`) and stops
  while the app is in the background, so the cost is a few logistics people
  with the page open. There is no push channel on the platform; a live push
  would be one to build, not a setting.
- **A brigadir's LIMIT** (2026-11-15, the operator: «we have to put a limit
  for brigadirs, they don't have to get extra containers — after the
  calculation they have a limit, and the extra they don't have to take»):
  `unit_limits(day, hour)` — the unit's own figure for that production hour on
  «Konteynerlar» (`units_hours`), per container type, less what OTHER split
  requests of the same hour already gave it (a cancelled one gives its
  containers back). `assign_request` refuses a split that puts any brigadir
  past what is left (`limit`, summed over rows of one unit), and **a unit with
  no figure for the hour has no limit: 0** — containers the calculation does
  not ask for are exactly the extra. The split hint gives each unit up to its
  left limit (`split`, never scaling up); what no limit can take stays
  unsplit and the split is short, with a reason. The dialog shows «Limit: …»
  (and «oldin berilgan» when an earlier split of the hour gave some) under
  each brigadir, caps every count at it, and lists a brigadir with nothing
  left disabled, last. `GET /requests/{id}/split-hint` answers `limits` beside
  `rows`.
- **What else the requests tab answers** (2026-11-14, the operator asked for
  all eight ideas at once):
  - **The split starts filled** — `GET /requests/{id}/split-hint`
    (`split_hint`): for each requested type, the units whose hour asks for it
    on «Konteynerlar» (`units_hours`, the per-unit cache `plant_hours` now
    sums), each up to its LIMIT (above; until 2026-11-15 it scaled UP past the
    figures with `share_out` so the rows always added up to the request). Each row says its unit's own figure; any edit keeps the rows
    and «Hisobga qaytarish» brings the figures back.
  - **AXO sees whether the addressee opened it** — «Ko'rildi 14:05», or
    «Ko'rilmagan», yellow after `UNSEEN_WARN_MIN` (15).
  - **The deadline is the TIME LEFT** («35 daq qoldi», yellow inside the last
    `SOON_MIN` = 30, red «12 daq kechikdi» once past) while a request waits;
    the clock once it is split.
  - **«Kun rejasi»** (AXO): a strip of the day's hours — each hour that needs
    containers on «Konteynerlar» or has a request, «asked / needed»: green =
    split, yellow = asked and waiting (red past its deadline), an hour that
    needs containers with NO request dashed yellow inside the next two hours
    and dashed red once its deadline passed; the hour now ringed in gold; a
    tap opens «Yangi so'rov» on that hour. The header counts the hours
    without a request (always a chip, so a request made from it never moves
    the strip).
  - **A phone gets cards** (below md) — hour, chips, time left, counts as
    pills, who, the split per brigadir with its receipt, one full-width
    «Brigadirlarga taqsimlash».
  - **The receipt** — a brigadir confirms on «Qabul»: «Hammasi keldi» (one
    tap) or «Boshqa son» (per type, never above what was sent — `over`; fewer
    needs a reason), once per unit (`receive`, columns
    `container_request_parts.received*`). The request's status follows
    (`receipt`: «Yetib keldi», «Qabul 1/2», «Kam keldi»), each brigadir in the
    split line gets ✓ or ⚠.
  - **«Hisobot» opens with the requests** (`requests_report`, in the same
    `GET /report`): how many (split · waiting · cancelled), split on time %
    (judged = split + overdue; the platform's on-time band), average minutes to
    split and to open, what arrived of what the brigadirs confirmed, a table by
    day (asked → split → received, missing, late, overdue, short) with the
    short-split reasons under it; the Excel gains a «Requests» sheet.
  This REPLACED the first day's «Qo'lda so'rov», which had AXO pick the
  brigadir and the team (`manual`, removed; kind `manual` stays readable in the
  report).
- **History**: `container_events`, one row per step (who, when, counts,
  reason) — the batch's «Tarix». The «Jurnal» row of each request is the
  action log's (`containers.*` in `ROUTES`, category `shopfloor`;
  `config.container_flow_saved`, `export.container_flow`).
- **Tables** (all from `create_all`, additive): `container_batches`,
  `container_batch_lines`, `container_shares`, `container_events`.

### The page — the batch tabs as they were (removed 2026-11-18)

Tabs (`SegmentedToggle asTabs`, remembered in `cflow_tab`), then the day:

- **AXO** — the batches waiting to be issued, one card per hour, a row per
  unit, a `CountStepper` per container type pre-filled with the need (the grey
  number); only the types that hour asks for are columns. «Soatni berish»
  issues the card; any count under its need asks «Nega kam?» first.
- **Logistika** — issued batches per hour: «Tasdiqlash» per row, «Hammasini
  tasdiqlash» for the hour (a trip), ⋮ → correct the count / send back.
- **Liderlar** — a row per team of each delivered batch: what it was sent
  (red «/ due» when cut), «Qabul qilish», ⋮ → the actual count / refuse; a
  disputed team offers «Hal qilish».
- **Hammasi** — every batch of the day with its state; ⋮ → «Tarix», «Majburan
  yopish».
- **Hisobot** — a period: delivery on-time %, AXO's issue on-time % beside it,
  the batches by kind, and per day × unit × type need → issued → delivered →
  accepted with the three gaps in their own columns (need − issued is AXO's —
  a batch never issued counts whole once its deadline passed; issued −
  delivered is Logistics'; sent − accepted a dispute) and the surplus. Excel
  (`POST /report.xlsx`, the page's own headers).
- **Sozlamalar** — the enrolled units, the top-up threshold, and the
  READINESS table: per unit with a plan that day, the planned lines, those
  with a capacity, the containers the hours hold and those they cannot place
  (a capacity but no labour standard or people) — «To'liq / Qisman /
  Ko'rinmaydi».

Count columns are headed by short names (`cflow.ct.*`, the full name on
hover): five long names pushed the status and the actions off a laptop.

### «Tahlil», and the page rebuilt around the request flow (2026-11-15)

The operator: «add more analytics with graphs … rebuild it with good design,
all the containers app».

- **Tabs** (`TABS` in `pages/ContainerFlow.jsx`): «So'rovlar» · «Qabul» ·
  **«Tahlil»** · «Hisobot» · **«Partiyalar»** · «Sozlamalar». The four tabs of
  the AUTOMATIC batches (AXO · Logistika · Liderlar · Hammasi) are folded into
  ONE, «Partiyalar», its steps a small toggle inside (`BATCH_TABS`,
  `cflow_batch_tab`); it shows to an admin always and to anybody else only
  once a unit is enrolled — with none there is nothing in it to read. The day
  stepper leaves the two period tabs; «Yangi so'rov» sits on «So'rovlar».
- **«Kun holati»** on «So'rovlar» (`DayStatus`): the day's requests by where
  they stand as ONE bar (arrived · split, waiting for receipt · waiting for
  logistics · overdue · cancelled) and the containers asked → split →
  received. Always the same height — every state named, 0 where none — so a
  request made or split never moves the list.
- **«Tahlil»** (`components/containers/FlowAnalytics.jsx`, `GET /analytics`,
  `flow.analytics` — `ANY`, so the managers watching read it too): a period
  (last 7 days by default) as pictures. Its `summary` IS `requests_report`'s
  plus `confirm_pct`, `received_pct`, `avg_confirm_min`, `reminded`, so its
  cards and «Hisobot» agree by construction.
  - Cards, each with its own bar (`Meter` / `SplitBar`): requests by state; split
    on time % against the 95% tick; splits confirmed by brigadirs %; containers
    arrived %.
  - «Tezlik»: sent → logistics opened → split → brigadir received, the average
    time to each, and the reminders sent.
  - Charts (ApexCharts, default tooltips): asked → split → received per day
    (weeks from Monday past `WEEK_AFTER` = 45 days; labels thinned to the
    card's measured width); split on time % per day, each bar in its band's
    colour, the 95% line; containers per production hour (the peak hours);
    per container type.
  - **«Kerak va olingan — kunlar bo'yicha»** (2026-11-17, the operator: «a
    table — for a day, how many they have to get and how many they actually
    got»; `need_vs_got`, in `GET /analytics` as `need_vs_got`): one row per
    brigadir per day — **Kerak**, the day's need on «Konteynerlar» (`day_need`:
    the page's own per-brigadir count, `pp_containers.count` over every catalog
    line's plan through `zagruzka_source.line_facts`, the whole period in one
    read, every non-archived unit — the day's total, not only what the hours
    can place); **Taqsimlangan**, what logistics split to them (cancelled
    requests out); **Qabul qilingan**, what they confirmed on «Qabul»; the
    difference, the share received (the completion band, `vypTone`), and
    **Tasdiqlanmagan** — split, not yet confirmed — in its own column, so a row
    still waiting never reads as a shortfall. A brigadir who needed and got
    nothing keeps a row. Per type in the row's hover; 30 rows a page.
    **Filters and a clearer read** (the same day, the operator: «we need a
    filter here, and it should be easy to see»): it opens on the LATEST day
    of the period, so each brigadir is one row; the `FilterPanel` picks a day
    (or «Barcha kunlar»), a shift, a brigadir and a state — «To'liq oldi»
    (received ≥ need), «Tasdiq kutilmoqda» (something split is unconfirmed),
    «Berilmagan» (nothing split), «Kam oldi» (the rest below the need) — each
    state a chip on its row and counted in the filter's list. A strip above
    the rows sums what the filter keeps (need, split, received, difference,
    the share received with its bar, unconfirmed) and is always drawn, so a
    filter change never moves the rows; every column sorts (need, largest
    first, by default). A failed read of the need answers
    `null` and the table says so — the rest of «Tahlil» stands. The operator
    did not pick the «must get» source: this reads the plan's figure, the one
    the split's limit is cut from.
  - «Brigadirlar bo'yicha»: given (an inline bar, relative to the largest),
    received, missing, splits confirmed %, time to confirm, reminders.
  - «Nega kam?»: the reasons logistics split short and brigadirs received
    short, each one bar.
  - Colours are fixed in `flowUtil`: `STAGE_COLORS` (asked blue · split purple
    · received green) and `TYPE_COLORS` (a container type's own colour).
- **The on-time colour was wrong** on «Hisobot» since v4.519.0:
  `statusBands.ontimeTone` judges a FRACTION and was handed a whole percent, so
  every figure read green. `flowUtil.onTimeTone(pct)` divides first; both tabs
  use it.
- **«Konteynerlar» board** (`/containers`): «Soatlar bo'yicha grafik»
  (`components/containers/HourChart.jsx`) — one bar per production hour stacked
  by container type, the hour now marked, the peak hour named; the hourly
  table's own numbers. It sits right under the day's totals, above «Hozirgi
  soat» (the operator, 2026-11-15: «put it higher, after the overall for the
  day»). The board's order from then: totals → graph → «Hozirgi / Keyingi
  soat» → the «Soatlar bo'yicha» table → «Keyingi soat — brigadirlar
  bo'yicha» → the brigadir table (the table moved above the next hour by
  brigadir the same day: «put 5 instead of 4»). Not in TV mode (that board is scaled as a whole and its
  table already shows the hours around now).

### A brigadir's EXTRA request — through AXO (2026-11-18)

The operator: «can we add the request page for supervisors if they need extra
containers and this request goes through AXO». A brigadir's limit
(`unit_limits`) keeps logistics from giving more than the plan's figure, so a
line that ran short had no way in but the phone — and the report looked clean
while it was wrong. Agreed with the operator the same day («Yes, build it»):
through logistics like every request; past the limit only by AXO's approval
and only by the approved amount; admin-only until he announces it.

- **Page key `container-extra`** (`permissions`) — shipped admin-only, opened
  to the brigadirs the same morning (the operator: «Open it now»;
  `startup.container_extra_brigadirs`), and **CLOSED to them again that
  afternoon** (the operator: «remove for supervisors the ask-for-more option
  for now, we will add this thing later»; `startup.container_extra_brigadirs_off`,
  once under its own flag, so a reopen on the org chart's «Ilovalar» later sticks; the
  default is back to `[]`). Nothing was taken out: brigadirs simply no longer
  see «Qo'shimcha so'rash» or their list, and get no answer in Telegram; asks
  already made stay on AXO's «So'rovlar». Reopening = ticking «supervisor»
  for «Konteyner berish — qo'shimcha so'rov» on the org chart's «Ilovalar». It joins
  `WHO` (the page's roles) and shows «Qabul» to its holder. Table `container_extras` (`ContainerExtra`,
  from `create_all`): `asked` → `approved` (with `approved` counts and the
  `request_id` it became) / `rejected` (AXO's note) / `cancelled` (the
  brigadir withdrew it while it waited).
- **The brigadir asks** on «Qabul» (`components/containers/FlowExtras.jsx`
  `AskExtraModal`; `POST /extras`, `EXT`; `ask_extra`): counts per type, the
  hour (the one now or later — a day over cannot be asked for), a reason
  (`EXTRA_REASONS`: «Reja oshdi» · «Konteyner yaroqsiz» · «Kam keldi» ·
  «Boshqa» with words). A brigadir asks for their own unit; an admin names
  one. One waiting ask per unit and hour (`extra_dup`). The strip with the
  button sits in «Qabul»'s head card, always drawn; «Qo'shimcha so'rovlarim»
  — each ask with its stage — sits UNDER the receipts, so an ask never moves
  a card the brigadir confirms. Withdrawn with «Qaytarib olish» while waiting
  (`POST /extras/{id}/cancel`, their own only).
- **AXO decides** on «So'rovlar» (`ExtrasPanel`, below the requests table —
  an ask arriving never moves the rows above; drawn once the day has an ask;
  AXO's tab badge counts the waiting ones beside the unopened requests).
  «Tasdiqlash» (`POST /extras/{id}/approve`, `PAGE`; `approve_extra`): all or
  fewer of each type, never more (`over_ask`), to a logistics person of her
  choice (remembered like «Yangi so'rov»), the stock on her shelf beside each
  count when «AXO zaxirasi» has one, a note to the brigadir. It becomes an
  ordinary request (`create_request`) tagged «Qo'shimcha» on the list.
  «Rad etish» (`/reject`): the reason is required — the brigadir reads it.
  The managers watching see the panel without buttons.
- **The split** (`assign_request`, `GET /requests/{id}/split-hint` →
  `extra_for`): to THAT unit only (`extra_unit` otherwise) — the dialog opens
  on it with the approved counts and no «add a row» — and PAST its limit by
  exactly what AXO approved. An approved extra never uses the plan's room up
  (`unit_limits` leaves its parts out) and is not the hour's own request
  (`prepared` leaves it out). The brigadir confirms it on «Qabul» like any
  other; «AXO zaxirasi» counts it as given when it is split.
- **Stages** (`extras_of`, `_extra_stage`): asked · logistics (approved, not
  split yet) · split · received · rejected · cancelled · withdrawn (approved,
  then its request was cancelled or deleted — `request_id` goes NULL).
- **Messages**: a brigadir's ask → every AXO profile (personal grant of
  `page.view.container-flow`, `axo_people`; key `container_extra_new`) behind
  the new «Sozlamalar» switch `notify_extra` — ON unless switched off — and
  **never for an admin's own ask**, so testing it while closed tells nobody.
  AXO's answer → the brigadir (`container_extra_approved` / `_rejected`)
  behind `notify_brigadirs`, and only to a brigadir who may open
  `container-extra` (`extra_open`). The approved request reaches its
  logistics person as any new request does (`notify_later`).
- **«Tahlil»** (`ExtrasAnalytics`, `analytics()["extras"]` =
  `extras_report`): asks, approved, refused, waiting, containers asked and
  approved; the reasons as one bar; per brigadir — asks, containers, refused,
  the main reason. A brigadir who keeps asking is the sign the plan's figures
  for their lines are wrong. It sits just above «AXO zaxirasi», which stays
  last.
- Action register: `containers.extra_asked` / `extra_cancelled` /
  `extra_approved` / `extra_rejected`.

### «AXO zaxirasi» — how many containers AXO has (2026-11-17)

The operator: «we have to add for AXO how many containers they have in
analytics part in the end, and it will be very crucial information for them
too, and show this thing for them». Nothing on the platform knew AXO's stock —
the plan (§3.11) left the balance out because returns are not tracked — so
AXO STATES it, and the platform keeps it from there.

- **Where**: the LAST section of «Tahlil» (`components/containers/FlowStock.jsx`),
  its own read (`GET /stock`, the tab's period), so it stands on a period with
  no requests too. Read by everybody the page is open to (`ANY`); written by
  AXO's key and admins (`POST /stock`, `PAGE`) — a watcher sees no button and
  the door answers 403.
- **Two records** (`ContainerStockMove`, table `container_stock_moves`, from
  `create_all`; `record_stock`): **«Sanab kiritish»** (`count`) — how many of
  EVERY type AXO has now; the dialog opens on the book figure, so only what
  differs is retyped — and **«Qaytdi / qo'shildi»** (`in`) — what came back
  from washing or was bought, at least one type. Each keeps who, when and a
  note. Nothing is edited or deleted: a wrong record is put right by the next
  count. The action register: `containers.stock_recorded`.
- **What leaves is READ, never stored** (`_stock_out`): every container a
  logistics person SPLIT to a brigadir (a request, at `assigned_at`) and every
  one AXO ISSUED in a batch (`issued_at`). So a split request that is cancelled
  or deleted, and a batch Logistics sent back, give their containers back by
  themselves, and the figure cannot drift from the requests. A request asked
  but not split yet has NOT left — it is «promised» (below).
- **The figure** (`stock`): the latest count, less what left after it, plus
  what AXO added after it. Before the first count there is no figure — the
  section says so and offers the count; it never guesses from zero. It is a
  BOOK value: returns are only what AXO records, so it sinks below zero when
  they go unrecorded — the tile then reads yellow with «Qayta sanang», never a
  clamped 0.
- **The tiles** — «Jami» and one per container type (`TYPE_COLORS`), all one
  height: the number on the shelf now; **«Bugun yana ketadi»** — what the
  hours not over still take (`stock_ahead`): requests asked and not split yet,
  plus the need of the hours nobody asked for yet (`prepared`, yesterday's
  production day included for a night shift's hours past midnight); a bar of
  that share against what remains; and the verdict — «Yetadi», «N ta
  yetmaydi» (red, the tile outlined), «Talab yo'q». «Jami»'s shortage is the
  SUM of the types' shortages — types do not replace each other. If the plan
  cannot be read the need ahead is `null`: the hover says so and the verdict
  counts the promised requests alone.
- **«Zaxira harakati»** — the period day by day (calendar days, Tashkent;
  newest first, 30 a page): «Kun boshida» → «Berildi» → «Qaytdi» →
  «Tuzatish» → «Kun oxirida», for all types or one (`SegmentedToggle`).
  «Tuzatish» is a count that differed from the book that day («—» on a day
  nobody counted), so opening − given + returned + correction = closing on
  every row. Days before the first count are not listed. Its second view,
  «Yozuvlar», is the records AXO made in the period.
- Not built: the stock on «So'rovlar» / «Yangi so'rov» (a warning when a
  request asks for more than the shelf holds), a Telegram alert when a type
  will not cover the day, returns recorded by anybody but AXO.

### «Jo'natish» — containers and lids for the dispatch areas (2026-11-19)

The operator: «everything here is inside the factory; the new thing is
sending — the sending containers are not like the inside containers, but we
have to add them together». He attached the workbook «Отправка_контейнер_крышка
_соат_боича_день_ва_ночт_смена.xlsx». In it, each dispatch area (where finished
goods are packed to be sent out) needs N containers and N lids a shift, packed
in three 3-hour rounds (the «Per hour» column is the workbook's; since
2026-11-20 each round is asked for whole at its start — see «A round is
asked for at its start» below):

| Shift | Area | Per shift | Rounds | Per hour |
|---|---|---|---|---|
| night | Сдоба Слойка Мясной | 8000 | 20:00, 00:00, 03:30 | 889 |
| night | Марьям | 1500 | 20:00, 00:00, 03:30 | 167 |
| night | Пирог печенья | 1500 | 20:00, 00:00, 03:30 | 167 |
| day | Бургер | 3000 | 06:00, 09:00, 12:30 | 334 |
| day | Сдоба Фасовка | 1500 | 06:00, 09:00, 12:30 | 167 |
| day | Пирог печенья | 500 | 06:00, 09:00, 12:30 | 56 |

He settled four questions:
- **The types are new.** They are not one of the five crates. «Add this, but
  add a little icon so we know it is for sending.»
- **They go through logistics.** AXO asks, a logistics person takes the
  containers there.
- **The schedule is editable on the page.**
- **One total plus a split.** Asked and given count inside and dispatch
  together, with the split shown under the total; no destination is recorded
  and no return is tracked.

- **Two types of their own** — `send` («Jo'natish konteyneri») and `lid`
  («Jo'natish krishkasi»), `container_flow.SEND_KEYS`. They sit beside the
  crates (`KEYS`); `ALL_KEYS` is both.
  - Wherever a type is named on the page it carries a small truck
    (`flowUtil.TypeName`; the hue is `TYPE_COLORS` purple / pink).
  - In a sentence (`countsText`, Telegram) the dispatch types use the full
    name, so a bare «Konteyner» never reads as a crate.
  - A brigadir's limit, «Kerak va olingan», «Qabul» and the extras know
    nothing of them: those are the crates' business.
- **«Jo'natish jadvali»** — `ContainerSendArea` (`container_send_areas`, from
  `create_all`).
  - Each area stores a name, a shift (1 day · 2 night), a shift's `send` and
    `lid`, and its `rounds` [["20:00", "23:00"], …].
  - It sits FIRST on «Sozlamalar», which now opens to AXO too; the Telegram
    switches and the readiness check stay the admins'.
  - AXO and the admins add, change and remove areas (`/send-areas`, `PAGE`;
    read by `ANY`). Removing archives the area; its requests keep the name
    (`area_name`).
  - Seeded once from the workbook (`startup.seed_container_send_areas`, flag
    `oneshot:container_send_areas_seed_nov19`, only into an empty table).
- **An area's hours** (`area_hours`, `round_hours`) — **each round WHOLE at
  the hour it starts** (2026-11-20; see «A round is asked for at its start»
  below):
  - The shift's figure is shared over the rounds by largest remainder
    (`share_out`), so the rounds add up to the shift exactly: 8000 → 2667 ·
    2667 · 2666. Each round's share sits in the one production hour its
    start falls in; the hours after it get nothing.
  - The production day opens at 08:00 (`DAY_START_HOUR`, the page's
    `DAY_START_MIN`): a start earlier on the clock is past midnight and counts
    from 24. Night 20:00 · 00:00 · 03:30 → hours 20 · 24 · 27; day 06:00 ·
    09:00 · 12:30 → hours 30 · 9 · 12.
  - The ends of a round only document it.
- **A request FOR an area** — `container_requests.area_id` / `area_name` /
  `given` (`add_container_send_columns`); NULL on every brigadir request.
  - «Yangi so'rov» has a «Brigadirlarga · Jo'natishga» switch. «Jo'natishga»
    picks an area, and the counts fill from the schedule for that area and
    hour.
  - An area request carries only the two dispatch types (and a crate request
    only crates); an edit keeps the kind and may change the area.
  - «Tayyor so'rovlar» lists the areas' hours too (`prepared_send`, served as
    `send` beside `hours`, so an older tab keeps reading what it did): one
    item per area and hour, named by the area beside a truck. The bulk send
    takes an `area_id` per item.
  - Telegram names the area («🚚 Jo'natish: …») and asks logistics to take it
    there.
- **Delivered, not split.** Logistics presses «Yetkazish» and states what
  reached the area (`deliver_request`, `POST /requests/{id}/deliver`, `LOGI`):
  - Never more than asked; fewer needs a reason.
  - On a request «to everybody», the first person to deliver takes it.
  - Nobody confirms it (the packaging leaves with the product).
  - `split` refuses an area request (`area_split`); `deliver` refuses a crate
    request (`not_area`).
  - A short delivery tells AXO like a short split.
  - On the row: the area and what was delivered sit in the «Brigadirlar»
    column, with «Yetkazildi» or «Kam yetkazildi».
- **Added together.**
  - **Stock** (`stock`): the two types have tiles of their own, a truck on
    each, and count into «Jami». A delivery leaves the shelf at its time
    (`_stock_out` kind `send`), and its own column «Jo'natishga» sits beside
    «Brigadirlarga».
  - **Counts:** a count NAMES every crate. The dispatch types may be left
    out, and a type left out keeps its book figure, so a tab from before
    still counts.
  - **«Bugun yana ketadi»** includes the areas' hours ahead.
  - **«Hisobot» / «Tahlil»:** `asked` / `given` are both sides together, and
    `in_*` / `send_*` are the split (`requests_report`). The day table shows
    «Jami berilgan → Brigadirlarga · Jo'natishga». The «Brigadirlarga va
    jo'natishga — birga» card shows each total with its split bar.
  - **«Jo'natish» table** (`sending_report`): per area, needed by the
    schedule, asked, delivered, and %. «Needed» is the shift figure for every
    day of the period from `SEND_FROM` = 2026-11-19 up to today. Days before
    the schedule existed need nothing, so they never read as 0% delivered.
  - **Excel:** the requests sheet gains the split columns, and a «Jo'natish»
    sheet is added.
  - **The hour strip** counts the areas' need into each hour.
- Not built: a destination (shop / branch) on a delivery, and returns of
  dispatch containers — the operator: «no need».

### A round is asked for at its start (2026-11-20)

The operator sent a photo of «Yangi so'rov» for 10:00–11:00 carrying 556
dispatch containers and 556 lids, and asked why: «the dispatch containers
should show exact time when they need at sending time». The platform had
followed the workbook's «1 соатда керак» column and spread each round over the
3 hours from its start, so 10:00 was the 09:00 round's second hour. Offered
«whole round at its start», «an hour earlier» and «at its end», he picked
**the whole round at its start**.

- `round_hours` gives each round ONE hour: the hour its start falls in.
  `area_hours` puts the round's whole share there. The `SEND_ROUND_HOURS`
  constant, and the `round_hours` field of `GET /send-areas` that carried it,
  are gone (no tab read the field).
- Every place reading the schedule follows: the request form's fill
  (`/hour-need`), the strip, «Tayyor so'rovlar» (`hour_need_all`). A day now
  reads, in containers + as many lids:
  - day: 1 667 at 09:00, 1 666 at 12:00 (the 12:30 round), and 1 667 at 06:00
    of the next morning (hour 30);
  - night: 3 667 at 20:00, 3 667 at 00:00, 3 666 at 03:00 (the 03:30 round).
- **The 06:00 day round moved to the END of the production day.** It was hour
  6, before the day opens at 08:00, so its two tiles were red and overdue
  every morning before anybody could ask for them. As hour 30 it shows on the
  strip that is running at the time.
- On «Sozlamalar», «Jo'natish jadvali»'s «Soatiga» column is «Bosqichiga»
  (`cflow.sa.col.perRound`) and the form's preview line names one round.
- Requests already made keep their hour and figures; nothing was migrated.
- «Jo'natish»'s need over a period (`sending_report`) counts shifts × days
  and is unchanged.

### One request for the hour — crates and dispatch together (2026-11-19, later)

The same evening the operator changed the request side: «we have to do it all
in the same request, not different — the dispatch must be included like the
inside containers; AXO creates the request for all, for the supervisors and
dispatch». He settled four questions:
- **The dispatch part goes out as ONE amount** («one lump to dispatch»). The
  split names no area.
- **No limit and no confirmation** for it.
- **Mixing types:** «it depends — AXO should get the containers ready for those
  hours, and that's all». So the dispatch amount may take any type the request
  carries.
- **The separate area requests made earlier** are kept, and no new ones are
  made.

- **One request.** A brigadirs' request now carries every type (`ALL_KEYS`):
  the hour's crates by «Konteynerlar» AND every dispatch area's containers and
  lids of that hour by the schedule.
  - «Yangi so'rov» has no «Brigadirlarga / Jo'natishga» switch any more. The
    form fills all seven types for the hour (`hour-need`'s `hours` plus every
    area's `send`), the dispatch two under a truck line.
  - «Tayyor so'rovlar» is one item per hour (`hour_need_all` → `prepared`;
    `prepared_send` is gone, and `/requests/prepared` still answers `send: []`
    for a tab from the morning).
  - Telegram tells logistics to split the crates and give the dispatch
    containers and lids to dispatch (`hint_send`).
- **The split** (`assign_request(..., dispatch=)`, `POST …/assign` `dispatch`):
  - The brigadirs' rows are the crates, as before: their limits, their «Qabul».
  - Under them sits «Jo'natishga», ONE amount for any type of the request: no
    limit, nobody confirms it. It starts as every dispatch container and lid
    asked (`split-hint` → `dispatch`), and is stored on the request as
    `given`.
  - What is asked in all may not be exceeded; fewer needs a reason, as before.
    A split may go to dispatch alone.
  - An approved brigadir extra takes no dispatch amount.
  - The row shows it after the brigadirs' parts («🚚 Jo'natishga: …»), and the
    truck columns count it as given.
- **What it changes downstream:**
  - **Stock:** `given` of ANY split request leaves the shelf as «Jo'natishga»
    (`_stock_out` kind `send`).
  - **«Hisobot» / «Tahlil»:** `send_given` is that amount (plus an area
    request's delivery), and `in_given` is the brigadirs' parts. `in_asked` /
    `send_asked` split what was asked by TYPE (crates vs dispatch types).
  - **The «Jo'natish» table** (`sending_report`) keeps each area's NEED.
    Asked / given / % exist only in all (the table's footer, the Excel
    sheet's total row), since the split names no area.
- The area requests of the first design (`area_id`, «Yetkazish» →
  `deliver_request`) still read, deliver and count. Only the form no longer
  makes them.

### Seven fixes from the review (2026-11-20)

The operator asked for a review of what the page still misses, then «fix the
other seven bugs» (the eighth, the day dispatch round at 06:00, was fixed by
«A round is asked for at its start»).

1. **«Yangi so'rov»'s default hour is the production day's next hour**
   (`flowUtil.defaultHour` = `hourNow(day) + 1`, kept within 08:00 → 07:00
   (+1)). After midnight it took the calendar hour, 01:00 of a day already
   over, so nothing filled and the split was refused («limit»).
2. **Count fields never shrink below one stepper.** `flowUtil.COUNT_GRID`
   (columns line up across groups) and `COUNT_PAIR` (two counts share the
   row) give each cell at least 172px (38 + 8 + 80 + 8 + 38). Every
   container dialog uses them: the request form, the split, delivery,
   «Qabul», the stock count, the extras, a dispatch area. On a phone the
   split dialog had shown «1221» as «12».
3. **A request with no crates (dispatch only) splits without a brigadir.**
   No brigadir row, and no «no limit left — AXO may cancel» line. It says
   `cflow.split.sendOnly`: everything goes to dispatch.
4. **«Kam taqsimlandi» counts what went to dispatch.** `alert_short_split`
   reads `r.given` on every request. It used to read it only on an area's own
   request, so a combined request said «25 given» when 2,400 went to dispatch.
5. **Escalation no longer needs a reminder that was sent.**
   `escalate_unconfirmed` counts from `reminded_at`, or else from the moment
   the reminder was DUE (`remind_at`). A brigadir with reminders off, or with
   no «Qabul» page, used to be never escalated.
6. **«Hisobot» and «Tahlil» open on the production day** (`flowUtil.prodToday`,
   the page's own `liveDay`, now shared). Between 00:00 and 08:00 they used to
   open on an empty calendar day. The extra-approval dialog's stock read uses
   it too.
7. **«Bugun yana ketadi» is the production day running now**
   (`production_day`, `DAY_START_HOUR` = 8, `stock_ahead`). It counts only
   that day's waiting requests and the hours ahead. It used to read
   «yesterday and today» by the calendar, so after midnight it took in the
   whole next production day plus requests made ahead for tomorrow: 23,333
   dispatch containers at 00:09.

### The flow is Uchtepa's (and Almaty's from 22 Nov) — another plant's brigadirs are left out (2026-11-20)

The operator: «remove Axmedova Munisa from the container page — she is in
another factory, and we are in another factory». Her «Цех» sits in Keles,
which has its own AXO; these containers move inside Uchtepa.

- **`container_flow.flow_units` is THE list of brigadirs the flow serves**:
  not archived, and not placed in another plant. Every place that used to
  read «every non-archived unit» goes through it — logistics' split picker
  and the extras' unit list (`GET /units`), the configured units, the
  readiness check, the hours behind «Yangi so'rov»'s default and the
  brigadirs' limits (`units_hours`), and the day's need (`day_need`).
- **The split refuses such a unit** (`assign_request` → `unit`), so a tab
  still listing her cannot send her containers; an archived unit is refused
  the same way.
- **The plant is resolved by NAME** — `FLOW_FACTORY = "Uchtepa"` against
  `code` and the four name columns, the weekly deck's rule (ids differ
  between a checkout and production).
- **A unit with no plant set stays**, as everywhere in `factory_scope` — an
  unplaced row is never silently dropped. If a brigadir from another plant
  still shows, their unit has no plant: set it on «Tashkiliy tuzilma» /
  the units register. No plant named «Uchtepa» at all → nothing is narrowed.
- Past requests and their parts keep their names; only what is offered and
  counted from now on changes.
- **…and Almaty's too (2026-11-22).** The operator, asked which page the
  Almaty brigadirs should get: «open the page like for all supervisors like in
  Uchtepa». So `FLOW_FACTORIES = ("Uchtepa", "Almaty")` (`flow_factory_ids`,
  by name as before): the Almaty plant's units are served exactly as
  Uchtepa's — logistics is offered them in the split, their plan counts in the
  limits, the need and «Tahlil», and their brigadir confirms on «Qabul» (the
  role already holds `container-receive`) and gets the split card. Today that
  is one unit, Akramova Munisa's («Brigadir o'rnida», `docs/data-fixes.md`).
  Keles — and any plant not named here — stays out. The AXO and the logistics
  people are the same ones; nothing about who asks or splits changed.

### The plant on the flow's pages — «Zavod» (2026-11-23)

The operator, once Almaty's unit was on the flow: «put the factories too»;
asked how, «Plant filter + label». The flow serves two plants
(`settings.factories` = `flow_factory_ids`) with ONE AXO and the same logistics
people, so **a request stays the plants' shared one**, and **a picked plant
narrows the BRIGADIR side only**:

- **Where**: the plant switcher (`useFactorySection({ only })`, THE template,
  offering only the flow's plants — a plant picked elsewhere that the flow
  does not serve, Keles, reads as «Hammasi» here) sits after the period on
  «Tahlil» and «Hisobot», and after the day on «Qabul» for those who read
  every brigadir's (admins, the managers watching, AXO) — never for a
  brigadir, whose «Qabul» is their own unit. Not on «So'rovlar»: a request is
  shared. The pick is the platform's ONE plant choice (`FactoryContext`).
- **What it narrows** (`factory` on `/analytics`, `/report`, `/report.xlsx`,
  through `_plant_units` → `requests_report` / `analytics` / `need_vs_got` /
  `day_need` / `extras_report` `units`): the parts split to that plant's units
  (`_plant_parts`) — given to brigadirs, confirmed, received, missing, the
  brigadirs' table, «Kerak va olingan» and its brigadir list, the asks for
  extra. **What stays whole**: the requests (how many, waiting, overdue), what
  AXO asked, logistics' speed and on-time, the dispatch amount and «Jo'natish»,
  AXO's stock. Under a picked plant the bar says so
  (`cflow.an.scopePlant`). A locked viewer's own plant wins
  (`factory_scope.resolve_factory`); a unit with no plant is in no plant's cut
  (`factory_manager_ids`).
- **«Qabul»** filters on the page: `/receipts` and `/extras` tag each row with
  its unit's `factory_id` (`_tag_plant`), so the «So'rovlar» badge (the same
  extras read) still counts every plant.
- **The split dialog names each brigadir's plant** («… · S1 · Olmaota») once
  `/units` (now with `factory_id`) spans more than one, and lists them plant by
  plant after those with room. A request is still split across both.

### AXO's comment opens on ONE click (2026-11-23)

The operator, pointing at
the note icon on «Konteyner so'rovlari»: «make it visible after one click and
I want to see what kind of comment AXO wrote». The icon was a hover `title`,
which a phone never shows and a laptop shows only after a pause. It is now
the `Tooltip` template (`icon={MessageSquareText}`): a click opens a small
card — «Izoh · <who wrote it>» and the comment — and it stays open until the
next click, a click elsewhere, Escape or a scroll. The template itself
learned this: a click PINS it (it used to toggle, so a mouse already hovering
closed it on the click), and it takes `icon` / `color` / `label`. The phone
cards were already printing the comment in full under each request.

### A plan written the day before gives the 06:00 figures (2026-11-24)

The operator: the brigadirs write their plan the day before, and AXO starts at
06:00 to ask for the 08:00 containers — two hours ahead, which is already the
on-time rule (`DRAFT_MIN` 120; delivery due an hour before, `LEAD_MIN`). But
the hour's figure came from each team's typed «Bugungi fakt» headcount, typed
when the people arrive, so at 06:00 «Kun rejasi», «Tayyor so'rovlar» and the
counts in «Yangi so'rov» were empty for every untyped team (Talipova Mamura:
1 team of 5 typed, «Soatlik» 2 against 1,113 on «Konteynerlar»). Now an untyped
team is timed with the people its plan needs (`hourly_containers.team_people`,
docs/production-quantities.md «Hourly containers»), so every hour the plan
fills has its figure from the moment the plan is written; it firms up when the
headcount is typed. Still open (asked, not answered): the page's day turns at
08:00, so at 06:00 AXO presses › once to reach the new day.

### The hour's three clocks — AXO at H−2, logistics at H−1, the brigadir at H (2026-11-26)

The operator, on the «Konteynerlar» board (which showed «Hozirgi soat» and
«Keyingi soat — hozir tayyorlang», one hour ahead): «we have to prepare two
hours before, and show to AXO like this … for 8–9 AXO should see the
containers at 6am, and the logistics at 7, and the final around 8am brigadir
should receive it». For the hour H:

| | was | now |
|---|---|---|
| AXO sees the hour and asks | — | **H−2** (06:00 for 08:00) — `ASK_FROM_MIN` 120 |
| a request is on time if made by | H−2 (+10 min grace) | **H−1** (+10) — `DRAFT_MIN` 60 |
| logistics delivers it by (`due_at`) | H−1 | **H** — `LEAD_MIN` 0 |
| a late request is due | an hour after it was made | the same — `DELIVER_MIN` 60 |
| the brigadir's «Qabul» reminder | as H begins | **H + 30 min** (or 30 min after a later split) |

- **Server** (`services/container_flow.py`): `_due`, «Tayyor so'rovlar»'s
  `late` (now: past AXO's own deadline, H−1), `remind_at`. Everything keyed off
  `due_at` follows by itself — the overdue alert to AXO (unsplit at H), the
  unaccepted reminder's window, `late` on a split and «Hisobot»'s «O'z
  vaqtida». Requests made before keep the deadline they were made with.
- **Each side's page turns to the new production day when its first hour
  reaches it** (`flowUtil.liveDay(now, lead)`): AXO's «So'rovlar» at 06:00
  (`ASK_LEAD_MIN`), «Konteyner taqsimlash» at 07:00 (`SPLIT_LEAD_MIN`),
  «Qabul», «Hisobot», «Tahlil» at 08:00 — at 06:00 AXO opens straight on the
  new day's 08:00, and «Yangi so'rov» opens on the hour two ahead
  (`defaultHour`).
- **«Kun rejasi»** (AXO's day strip): an hour with no request turns yellow
  «So'rov yo'q — so'rash vaqti» at H−2 and red «muddat o'tdi» past H−1 (was
  yellow from H−3).
- **The «Konteynerlar» board** went through three shapes that evening: three
  cards (brigadirs H · logistics H+1 · AXO H+2), then — «remove the logistics
  from here, just put 2 hours before» — two (H and a gold AXO H+2), then the
  hour shift below, which is how it stands. Elsewhere (the totals card,
  «Soatlik» on «Zagruzka fayli», «Smena kunligi») the brigadirs' one-hour
  «tayyorlang» is unchanged.
- **…and every figure on the board TWO hours before its use — the hour it is
  prepared in** (2026-11-26, the same evening; `BRING` = 2 in
  `pages/Containers.jsx`, `HourlyTable bring`). The operator first sent a
  video of the board on the floor's screen: «put the numbers one hour before —
  the amount of containers at 22–23 should appear at 21–22» (shipped as a
  one-hour shift, v4.676.0, with a gold «AXO» column after «HOZIR»), then: «open
  one hour here for logistics … they have to prepare it two hours before» and,
  settling it, «hozir should be 20–21 for 22–23 … put for all hours». So on
  «Konteynerlar» a column, a bar and a card name the hour the containers are
  PREPARED; the figure is the use two hours later:
  - the table: numbers, shift windows and the shift line move two hours left;
    «HOZIR» is the gold column (the hour to act on — AXO asks for its use
    hour now), under «20:00 da tayyorlang — 22:00–23:00 uchun kerak» and a
    permanent line explaining the columns; no separate «AXO» or «Logistika»
    mark;
  - the chart reads the same hours (its subtitle says so);
  - two cards: «Hozir tayyorlang» (gold — this hour, for the use two ahead)
    and «Keyingi soat» (the next one), each with «… uchun» under its hour;
  - «Hozir tayyorlang — brigadirlar bo'yicha» (was «Keyingi soat»): the
    prepare-now figure per brigadir, the next hour beside it.
  The board turns to the new production day at 06:00, when the day's first
  hour (08:00) is prepared. AXO's «Konteyner berish», the requests and every
  deadline stay in USE hours — and agree with the board: AXO's page opens two
  hours ahead from 06:00 (`ASK_LEAD_MIN`), and a request «22:00–23:00» is the
  board's «HOZIR 20–21».

### AXO's «time to ask» — a Telegram reminder two hours before the hour (2026-11-26)

The operator: «add the telegram reminder to AXO two hours before, and give the
logistics too after the requests». `container_flow.remind_axo_ask`, on the
clock's pass (`tick`, every 5 minutes):

- **When**: at H−2 (`ASK_FROM_MIN`) — `ask_slot(at)` is the clock hour two
  ahead on the production day it belongs to (05:00 → the night's hour 31,
  06:00 → the new day's 08:00) — and only inside `ASK_WINDOW_MIN` (30) of that
  moment, so a clock that was down never reminds about an hour whose asking
  time is gone.
- **What**: exactly what «Tayyor so'rovlar» still lists for H (`prepared` —
  the brigadirs' figure and the dispatch areas', less every request already
  made for it, extras aside). An hour asked for in full is not mentioned; a
  part asked is reminded with what is left. The card: «⏰ Konteyner so'rash
  vaqti — 08:00–09:00», the counts, «Logistikaga 07:00 gacha yuboring» (H−1,
  `DRAFT_MIN` — the on-time line), and a «📦 So'rov yuborish» button to
  `/containers/flow?ask=<day>.<hour>`: the page (`useOpenParam("ask")`, one
  param so the link is read and cleared in one step) opens «So'rovlar» of that
  day with «Yangi so'rov» on that hour — for AXO; anyone else just loses the
  param. Bell key `container_ask_due` (category «other»).
- **Who**: `axo_people` — every profile holding AXO's page
  (`page.view.container-flow`) personally: Fozilova Dilafruz.
- **Once per hour**: the last hour reminded is ONE `app_settings` row,
  `container_flow.axo_ask_last` = «YYYY-MM-DD|HH», taken by a compare-and-swap
  (`_claim_ask`: only a LATER slot replaces it) and committed before the card
  goes out — two workers never send it twice.
- **Switch**: «Sozlamalar» → «AXOga so'rash vaqti» (`notify_axo_ask`), ON
  unless switched off — the operator asked for it.
- **«…and give the logistics too after the requests»** was already so, and
  nothing was added: AXO's request reaches EVERY logistics person in Telegram
  the moment it is sent (`notify_request(…, "new")`, switch `notify`, ON since
  15 Nov), and while nobody has accepted it the card comes again every 30
  minutes (`remind_unaccepted`, «Qabul qilish» ON since 24 Nov).

### The container day opens at 06:00 (2026-12-01)

The operator, on the morning the split trials opened: «the thing is can you
show 6 am and 7 am too for today». Asked which page and what he meant (the
06:00 and 07:00 requests then sat on YESTERDAY's page as its hours 30 and 31 —
the flow's day was the production day, 08:00 → 08:00), he ticked every page
and chose **«the day starts at 06:00»** over «show this morning's requests on
today too» and «new hours to ask for».

- **The flow's day is 06:00 → 06:00** (`container_flow.DAY_START_HOUR` = 6;
  the page's `DAY_START_MIN`, `DAY_FIRST_HOUR` … `DAY_LAST_HOUR` = 6 … 29,
  `DAY_HOURS` for an hour picker). A request's and an extra's `day` + `hour`
  are kept with the hour within 6…29 — **`canon(day, hour)`**, applied by
  `create_request`, `create_requests`, `edit_request` (an edit past 06:00
  moves the request's DAY) and `ask_extra`. The moment itself
  (`hour_start(day, hour)`) never changes: (30 Nov, 31) and (1 Dec, 7) are the
  same 07:00. Every list and report keyed by `day` — «So'rovlar», the split
  board, «Qabul», the extras, «Tahlil», «Hisobot», the stock's «today», the
  waiting list and «Eslatish» — follows without a change of its own.
- **Each side's page turns two hours earlier**: AXO at 04:00 (it asks for
  06:00 then), logistics at 05:00, the brigadirs and every report at 06:00
  (`liveDay(now, lead)` — the leads are unchanged). AXO's «time to ask»
  (`ask_slot`) names the new day's hour 6 at 04:00.
- **The dispatch areas' 06:00 round OPENS the day** — `round_hours` gives 6,
  where it gave 30, the END of the day before (2026-11-20's fix for a round
  that sat before an 08:00 day, overdue from the start, is no longer needed).
- **What a day NEEDS per hour is cut from two production days**
  (`day_hours` → `plant_hours` → `hour_need_all`, `prepared`, the strip): the
  production day before's hours 30 and 31 as 6 and 7, then this production
  day's own 8…29. `units_hours` itself stays per PRODUCTION day (hours 8…31) —
  it is the «Zagruzka fayli» timeline, which a container cut does not move.
- **A limit is still counted along the PRODUCTION day** (`unit_limits`,
  `cell_weights`): the request's (day, hour) is turned into the production
  one (`plan_slot` — 06:00 and 07:00 are hours 30 and 31 of the day before),
  the plan read is that production day's, and the splits counted are that
  production day's (`_in_plan_day`). So 06:00 and 07:00 remain the night
  shift's LAST two hours: they carry what the night was not given, a
  shift-1 unit is `off_shift` there, and nothing from them leaks into the
  next evening. A cut at 06:00 would have broken the night's carry-over in
  two — the one thing the operator's choice did not ask for.
- **The requests already made were re-keyed, once**
  (`startup.container_day_opens_at_06`, flag
  `oneshot:container_day_opens_at_06_dec01`, a `later` step): in
  `container_requests` and `container_extras` an hour ≥ 30 became the next
  day's hour − 24, a stray hour < 6 the day before's hour + 24; the admins get
  the counts. Until it ran, an old row was still listed on its old day and
  still counted by the limit (`_in_plan_day` takes `(pday, hour ≥ 8)`), so the
  order of the deploy did not matter. **Past reports moved with it**: each
  day of «Hisobot» / «Tahlil» now holds 06:00 → 06:00, so a past morning's
  06:00 and 07:00 requests are counted on that morning's date, no longer the
  date before.
- **A tab from before the deploy** names 06:00 and 07:00 as hours 30 and 31
  of the day it shows; `canon` stores them on the next day. Its own list then
  shows this morning's two hours first and not tomorrow's — until it reloads.
- **Unchanged on purpose.** The «Konteynerlar» board (`/containers`): its
  columns are PREPARATION hours (`BRING` = 2 before the use), which already
  ran 06:00 → 06:00 and turned at 06:00 — it reads production's own hourly
  endpoint and keeps `DAY_START_MIN` = 08:00 of its own. «Tahlil»'s day NEED
  (`day_need`) is the production day's total — it has no hours to cut — so a
  day's «need vs given» compares an 08:00 → 08:00 need with a 06:00 → 06:00
  given; the two differ only by the night's last two hours on each side.
  `readiness` reads the production day's plan.
- Tests: `test_the_container_day_opens_at_06` (canon, the cut, the night's
  limit across 06:00, an edit that moves the day),
  `test_the_06_oneshot_rekeys_the_morning_hours_once`, and the older tests'
  hour 30 → 6. Looked at locally on 1 Dec: today's strip opens 06:00 · 07:00 ·
  09:00 …, a request stored as (30 Nov, 31) is listed on 1 Dec at 07:00 after
  the one-shot, and a request posted the old way (1 Dec, 30) lands on 2 Dec at
  06:00. The local plan was empty, so the strip's crate figures at 06:00 /
  07:00 were not seen — the unit tests hold that part.

### Not built (the plan's remaining parts — ask first)

- A leader's own card.
- Every other notification (leaders, a second reminder, an automatic top-up
  after a short receipt).
- The printed QR label and the scan (Logistics confirms with a tap for now).
- AXO delivery on-time % on the KPI pages. (AXO's stock is built — «AXO
  zaxirasi», above.)
- Returns from the brigadirs (containers coming back to AXO are only what AXO
  records on «AXO zaxirasi»).

## A team on a clock of its own — A1283 from 10:00 (2026-12-04)

The operator: Abdukarimov Sanjar's team A1283 (Napoleon fasovka) starts work at
10:00, «so the containers … should be provided for him at 10 am»; the end —
«look at when he finishes his plan». Its cell(s) got their own clock
10:00–22:00 on «Smena vaqtlari» (`startup.cell_hours_a1283_ten`, once, flag
`oneshot:cell_hours_a1283_abdukarimov_10_dec04`; the admins' DM names the
cells), so «Soatlik» and the flow time the team's lines from 10:00.

- **Nothing else changed** (the operator, the next morning, on two cuts that
  moved the unit's cut-off with the cell's clock: «he has a plan, just a
  plan — no need adding this»): the team's containers are its plan's,
  timed from 10:00 (`hourly_containers.team_timeline`), and stop when the
  plan ends (`plan_ended`) as for every unit. The cell's 22:00 is only the
  register's required other half and moves no container.
- The clock is an ordinary «Smena vaqtlari» value from then on — change it
  there, no deploy.

## A night unit on a clock of its own — Akbarov Tursunali from 20:00 (2026-12-06)

The operator: shift 2 opens at 17:00, but Akbarov Tursunali's night unit
starts at 20:00 and finishes around 07:00 — «it's not about starting and
ending the job … his containers should be ready at 20:00 because his job
starts at that time». Every cell of his unit got its own clock 20:00–07:00 on
«Smena vaqtlari» (`startup.cell_hours_akbarov_night`, once, flag
`oneshot:cell_hours_akbarov_20_07_dec06`; the admins' DM names the cells and
their clocks before), so «Soatlik», the «Konteynerlar» board (prepared from
18:00) and the flow time his lines from 20:00.

- **Nothing else changed**, as with A1283: the unit's messages and its
  limit's shift cut-off still follow the shift-2 default; his containers stop
  when his plan ends (`plan_ended`). (A cut moving them with the cell clocks
  was written and withdrawn the same turn, on the A1283 ruling.)
- The clock is an ordinary «Smena vaqtlari» value from then on — change it
  there, no deploy.
