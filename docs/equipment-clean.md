# Equipment cleanliness from a photo

## «Uskuna tozaligi» — the AI that says whether equipment is clean (2026-12-05)

The operator, 2026-12-05, with six photos of one dough sheeter: «we have the
leaders monitoring where AI checks images. We need to make daily tasks for new
special user we create. But first we need to make the AI review perfect and
ready to analyze. The task is these special users will upload the images of
their equipments. They select if the equipment broken or not. And then uploads
the image. The AI should analyze if the equipment is clean or not if not
broken. 1st 3 unclean, the last 3 clean.»

**What exists after that turn is the JUDGE and nothing built on it**: photos
in, one verdict out (`services/equipment_clean.py`), its own row on «AI
kalitlari» (`equipment`), and a bench on that tab to try it on real photos.
**Not built**: the special users, their daily tasks, the «broken / not broken»
step, and anywhere a verdict is stored — that is the next step, and its notes
close this section.

### How a photo is judged

- **The model LOOKS, the platform DECIDES** — the proof reviewer's rule for
  clocks (`leader_ai`), applied to dirt. The model answers, in this order:
  what the photo shows (`about`, `equipment`), whether it can be judged
  (`checkable`), every residue it can SEE (`findings`: part · residue · size),
  the grade of the equipment itself (`level`) and of the spot it stands on
  (`place`), every inventory number on it (`inv`), and one or two sentences in
  the four languages. `verdict()` turns that into the answer on rules kept in
  the module — **pure**: the same stored answer always gives the same verdict,
  so a rule can change without one photo being read again.
- **The evidence is written before the grade.** The schema's keys are named so
  that alphabetical order IS the asking order (about → checkable → equipment →
  findings → inv → level → place → reason_*): one provider writes properties as
  listed, another sorts them, and a grade written first is a guess the evidence
  is then bent to fit.
- **Three levels, and only one fails**: `clean` · `traces` (nothing more than
  a few specks — it HAS been cleaned) · `dirty` (at least one clearly visible
  patch). A judge that refuses a cleaned machine over two dots is switched off
  within a week. Sizes: `specks` (countable on your fingers) · `patch` ·
  `heavy`. Parts: `working` (what touches the product) · `body` · `place`.
  Residues: flour · dough · crumbs · product · grease · burnt · dust · other.
- **The spot it stands on is graded apart and costs nothing** —
  `PLACE_COUNTS = False`. The question asked is the EQUIPMENT's state; flour on
  the table under a clean machine is shown («Turgan joyi: mayda izlar») and
  passes. Turning the constant on fails such a photo (`dirty_place`) and needs
  no new reading.
- **A fault counts only when it is SEEN.** The prompt names what residue is
  NOT, because each of these reads as «flour» to a careless eye: scratches and
  worn metal, glare and reflections on polished steel, water left by washing
  (a wet machine is a clean one), stickers and painted numbers, rust and
  chipped paint (condition, not cleanliness), lubricant where the machine
  needs it, a cloth or a scraper left beside it, and parts that are white or
  cream BY DESIGN — nylon rollers, belts, cutting boards. «Unsure» is never
  residue.
- **The model is told the item's NAME and never its inventory number** — the
  name says which machine in the frame is meant; a number it expects is a
  number it will «read». The prompt shows no example number at all (an early
  draft's example was the photographed machine's own). A register's name is as
  often a brand as a kind («Matas PM30»), so only a name that is PLAINLY
  another kind of thing makes a photo «not the equipment».
- **Statuses**: `clean` (passes; `level` clean or traces) · `dirty` (clean it
  and photograph it again) · `unclear` (the photo cannot answer — flags
  `unreadable`: too dark, blurred, too far; or `off_topic`: no equipment in
  it, or plainly not the item named). A dark frame graded «clean» is
  `unclear`, never clean; dirt seen in a poor photo still counts.
- **Photos**: up to `MAX_IMAGES` = 4 of ONE item, judged together as its
  sides; up to `MAX_REFERENCES` = 2 reference photos ahead of them (the same
  kind of equipment, labelled CLEAN or DIRTY, never judged). Every image goes
  out right after its own label (`image_labels`). A phone photo lying on its
  side is stood up first (`_upright` — the resize on the way to the model
  drops the EXIF note).
- **`note`** — the plant's own rule for an item, where one is written; it
  outranks the general rules. Nothing fills it yet.

### The inventory number is a fact for the reader, never a gate

`inv` is every number read off the subject's own housing, digits only;
`inv_state` sets them against the register's code for the item: `None` (the
register holds none) · `none` (nothing readable) · `match` (a number read IS
the item's) · `partial` (no whole number was read, but what was read is a part
of the item's — a roller hides a plate's last digit as often as not; every
register number opens «1300…», so the fewer digits were read the less it says)
· `other` (numbers were read and none is the item's).

**Nothing fails on it and nothing may be LOOKED UP by it**, for two things the
six photos showed:

- **One machine carries two numbers.** The sheeter has an engraved plate
  «ИНВ-13000853» on its front and a painted stencil «ИНВ-13000761» down its
  side. A photo of the side with the other number reads `other` about the
  right machine. Neither number is in the register's seed
  (`data/equipment_seed.json`) — which one the register holds is the
  operator's to say.
- **A sideways stencil is misread.** On the shipped prompt the plate was read
  right every time it was in view (whole twice, its visible seven digits
  once); the stencil was read right where it fills the frame (photo 6) and
  came back once as «13000781» where it runs up the edge (photo 1) — one digit
  off, and the number of a different machine in the same plant («Раскатка
  большой»). The number of a machine BEHIND the subject (photo 6 has
  «13000785» on the cabinet behind) is left out, as asked.

### Where it runs

- **Feature `equipment`** on «AI kalitlari» (`ai_features.FEATURES`, Gemini or
  Claude; the eighth row). Every call goes through
  `ai_features.generate_json`, so its key, model, month's usage and alerts are
  that tab's like any other feature's.
- **Switched on by a one-shot** — `startup.equipment_on_review_key` (flag
  `oneshot:equipment_on_review_key_dec05`, a `later` step, both entrypoints).
  A feature the list gains after the first seed starts OFF; this one does the
  proof reviewer's kind of work, so it took the `review` row's KEY and MODEL,
  once. A row somebody already set and a reviewer that is itself off are left
  alone; an admin's later «off» sticks. Admins get one DM saying what
  happened — the model it now runs on, or that nothing changed — with a button
  to the tab. Nothing calls the judge but the bench, so the key spends nothing
  until a person drops a photo.

### The bench — «Uskuna tozaligi — sinov» on «AI kalitlari»

The last card of `/panel/aikeys` (`pages/admin/EquipmentTry.jsx`, its
four-language text in `equipmentTryText.js`). Drop photos; each is judged at
once and gets a row: the verdict («Toza» · «Toza · mayda izlar bor» · «Iflos» ·
«Aniqlab bo'lmadi» · «Rasmda boshqa narsa»), the AI's sentence in the reader's
language, the residue list as chips (amber a patch, red heavy), then small
print — what the photo shows, the spot it stands on, the number read and how
it compares, the model that judged THIS row and how long it took.

- **It runs on the `equipment` row above it** — so a model change is tried
  here before anything depends on it: change the row, save, press «Qayta
  tekshirish» on a result, and the row names the new model.
- **Optional**: «Uskuna nomi» (told to the model), «Inventar raqami» (compared
  afterwards, never told), «Har biri alohida / Bitta uskuna» (a drop of up to
  4 photos judged as one item's sides), and a reference photo taken from a
  result's ⋮ («Namuna qilish — toza holati / iflos holati») that every later
  check is judged beside.
- **`POST /api/admin/ai/equipment/try`** (multipart: `photos` ×1–4, `name`,
  `inv`, `reference`, `reference_state`; behind the tab's own guard). Each
  file comes in the way every web upload does (`leader_checklist
  .normalize_image`: proved an image, upright, JPEG, ≤ 20 MB). Refusals carry a
  code the page words: `off` (409 — no key on the row), `too_many`,
  `bad_photo` (`empty` · `too_big` · `not_image`, with the file's name), `ai`
  (502, with the provider's `kind` and message — a failed row offers «Qayta
  tekshirish»).
- **Nothing is stored** — no photo, no verdict; the list lives in the tab and
  is gone with it. The action register skips the route (`action_log._SKIP`):
  nothing changes, nothing to undo. The call IS counted in the feature's
  usage. Two checks are in flight at once, the rest wait their turn.

### What was measured, and what was not

The six photos are one Bogazici dough sheeter on a steel table: 1–3 with flour
and dough on its plate, rollers and the table; 4–6 clean (5 with a few crumbs
on the table under it).

- **Method — blind.** A model was handed the prompt as a file and one photo
  under a meaningless name, shrunk exactly as the transport shrinks it, and
  returned only the JSON; it was never told an expected answer. Run through
  two Claude models, a larger and a smaller one (Sonnet and Haiku).
- **51 verdicts, 51 right**, over successive wordings of the question. The
  last six are the six photos on the text that ships: 1, 2, 3 → `dirty` (flour on the
  working parts and body in each); 4, 5, 6 → `clean` (5 with `place: traces`).
- **Probes beyond the six**, on earlier wordings: a close-up of the white
  nylon rollers of a clean machine (clean — colour alone is not residue);
  crops of the foot and of the painted side (clean); copies dimmed to 30 % and
  shrunk to 300×400 (each answered its true state or «cannot be judged», never
  the opposite); a photo turned on its side; a near-black copy and a blurred
  one (`unreadable`); a page of text (`off_topic`); the clean machine named
  «Planetar mikser» (`off_topic`) and named by a brand it does not know
  (clean); a clean and a dirty reference photo ahead of the photo judged;
  three photos judged as one item.
- **NOT measured — and this is the gap that matters**: the cloud session that
  built this held no AI key, so nothing ran through production's own
  transport or production's own model. Whether the `review` row runs Gemini or
  Claude, and on which model, was not readable from there; Gemini has never
  seen this prompt or its schema. **The first run on production is the bench:
  drop the six photos and read the six rows.** Also unmeasured: any other kind
  of equipment (ovens, fridges, mixers, tables — one machine is one machine),
  a machine photographed while in use, night lighting.

### Open rulings (the operator's)

1. **Flour on the table under a clean machine** — passes today, shown as a
   note (`PLACE_COUNTS`). Photo 5 is the case.
2. **A machine in use** reads `dirty` — it has product on it. The task's hour
   decides whether that is right (after cleaning, at shift end).
3. **The number** — which of the two on this sheeter the register holds, and
   whether a mismatch should ever do more than be shown. As measured, it must
   not reject.
4. **Which model** the feature should run on in production, once the bench
   has been tried.

### For whoever builds the daily tasks on it

- One call: `equipment_clean.judge(images, name=…, inv_code=…, note=…,
  references=…)` → `Verdict` (`as_dict()` for storage). It raises the AI
  callers' errors — `GeminiQuotaError` means stop and try later, the proof
  reviewer's queue is the pattern — and `ValueError` with no photo.
- Keep the model's answer or the whole verdict, not just pass/fail: the
  verdict is re-derivable under a changed rule, and the findings are what a
  person disputes.
- ~~«Broken» skips the judge altogether — a broken machine's photo is evidence
  of the fault, not of cleaning.~~ Overruled 2026-12-08: a broken machine is
  judged like a working one («Three rounds a day», below).
- `dirty` → clean and photograph again; `unclear` → take another photo; show
  the reader the reason in their language (`reasons[lang]`).
- A stored clean photo of each item (or each KIND of item) is the natural
  `references` — it teaches the model what belongs to that machine.

## «Uskunalar tozaligi» — the daily page (2026-12-05)

The operator: «Whoever's profile is connected, the page will be open for
them. They will be asked to upload exactly 3 images per equipment they are
responsible for daily. We'll discuss about the time later … For Shift and top
managers, for admins and for responsible people.» Built as ONE page,
`/equipment-clean` (page key `equipment-clean`, launcher app «Avtomatizatsiya»,
group `quality`), on the judge above.

**Insight**: the responsible person must finish today's photos of each machine
fast; the managers must see which machines are not sent or not clean while
there is still time. **Concept**: for the responsible person, today's machines
as a list that empties itself; for managers and admins, exceptions first.

### Who is «responsible», and who opens the page

- **The tie is the Verifix id.** «Mas'ul shaxs» on /equipment is picked from
  Verifix (`equipment.responsible_id`); a platform profile carries the same id
  (`role_profiles.vfx_employee_id`, `managers.vfx_employee_id` — set by the
  Verifix sync or by hand). A machine whose id matches a profile is THAT
  profile's machine. No second picker: setting «Mas'ul shaxs» is the whole
  assignment. On 2026-12-05 all 319 rows had it blank.
- **A responsible person holds the page by being one** —
  `capabilities.capability_pages` adds `equipment-clean` for a profile in
  `equipment_clean_day.responsible_keys` (a 30 s cache, dropped by every
  /equipment write). They see only their own machines and only today.
- **The board** — every machine in reach, any past day — is for top- and
  shift-managers by role (`DEFAULT_PAGE_ACCESS`), admins, and anyone granted
  the page. Reach follows `factory_scope` (a plant-bound top-manager sees that
  plant's machines; machines whose cell is no platform cell then fall out).
  Someone who holds both sees two tabs, «Mening uskunalarim» · «Kunlik
  nazorat», and opens on their own machines while they still owe photos.
- The org chart says so: `org_chart.resolve_access(own_pages=…)` marks the page
  `own` on a responsible profile, and `page_baseline` counts it — a personal
  «no» on «Shaxsiy vakolatlar» is stored against it.
- A person with no profile tied to their Verifix id cannot send. The board
  says «profili yo'q» beside them, in the table and in «Hali yubormaganlar».
- **Naming somebody ties their own profiles (2026-12-07).** Abbos Mustafakulov,
  an admin, named himself «Mas'ul shaxs» to try the sending and the page said
  «profili yo'q»: being an admin hid nothing, his ADMIN profile had simply
  never been tied to Verifix. The tie run ties a non-leader only on the full
  name or surname + first name, and the profile read «Abbos Mustafakulov»
  against Verifix's «MUSTAFAKULOV ABBOS VALIJONOVICH». Now every /equipment
  save that names a person, and one boot step for the names already there
  (`equipment_clean_day.tie_named_at_boot`, `later`, idempotent), runs
  `verifix_sync.tie_named`: each standing profile of a role OTHER than leader
  whose name the strict match puts on exactly that working person — full,
  surname + first name, or the two SWAPPED (the naming is the second fact that
  lets the swap count here and not in the tie run) — is tied, at most one per
  role (two of one role → neither), never in a role that already carries the
  person, never a row tied or untied by hand, an ended profile or a dismissed
  person. The meta says `"named": true`; the «Jurnal» row is
  `org.verifix_tie_named`. A person's uploaded photo stays (`photo_kept`);
  otherwise the next pass gives the profile its Verifix face, as any tie does.
  A name the match cannot settle still reads «profili yo'q» — tie it by hand on
  «Verifix (test)» → «Bog'lanmagan».

### A sending

`POST /api/equipment-clean/{id}/send` — exactly `PHOTOS` = 3, «Ishlayapti» /
«Buzilgan» (+ an optional note), and `taken[]`, each photo's camera clock as
the page read it. Refused, by code and by photo (`Refused.code` / `.slot`, the
page clears that frame): not the sender's machine; the last sending still
being read (`pending`); already clean today (`done`); a count other than 3;
the same photo twice; a photo sent for this machine before (sha256, any day);
**a photo older than 12 h** (EXIF `DateTimeOriginal` of the bytes, else the
clock the page sent — the page shrinks to 2560 px JPEG before upload and the
shrink drops EXIF); an unreadable or > 20 MB file. The old-photo rule is a
deterrent, not a proof. Since 2026-12-08 the page offers no file at all — every
photo is shot in its own camera («Camera only», below), stamped with the
phone's clock.

- **Broken** is kept on the sending (`broken` + the note) and, since
  2026-12-08, the photos are judged all the same. Before that day a broken
  sending was stored with the STATE `broken`, never judged, and ended the day —
  those rows are read so still.
- **Dirty / unclear** puts the machine back on the person's list with the AI's
  reason in their language, its findings and the photos it judged; they clean
  and send three NEW photos for the same round. **Clean** ends the round
  (`done` = every round of the day is clean — «Three rounds a day», below).

### The worker

`equipment_clean_day.process(check_id)` on a 2-thread pool, kicked by the
request and by a sweep every 5 minutes (`register_jobs`, in BOTH the lifespan
and `passenger_wsgi.py`), leased by `claimed_at` so two never read one sending:

1. each photo still held in the database is relayed to the archive channel
   (`leader_tasks.channel_chat_id`, caption «Uskuna tozaligi · INV · name ·
   date · 2-raund[ · buzilgan] · who · n/3»); its `file_id` / thumb `file_id` are kept and the bytes
   dropped once the sending stops waiting. No channel or Telegram down → the
   bytes stay and the sweep tries again;
2. every sending's photos — a broken machine's too, since 2026-12-08 — go to
   `equipment_clean.judge(...)`; the verdict
   is stored whole (`verdict` JSONB). `GeminiQuotaError` → `error` «quota: …»,
   not counted; any other failure counts (`tries`), and the sixth makes the
   sending `unclear` with the flag `ai_failed` («the AI could not check it —
   send again»); **the feature switched off** → `error` «ai_off», the page
   says «the AI has not answered yet», and the sweep reads it once it is on.

Photos are served by `GET /api/equipment-clean/photo/{id}` (`s=thumb` for the
tiles) to whoever may read the machine — the browser keeps them
(`browser_cache.PATHS`; a photo id never changes).

### The page

- **The responsible person** (`pages/equipmentClean/MyMachines.jsx`): «Bugun
  tayyor N / M» with a meter, then «Suratga olish kerak», one card per machine:
  where it stands (INV · cell · bo'lim), «Ishlayapti / Buzilgan», three frames,
  and ONE button that always does the next thing — «Yana 3 ta rasm» opens the
  in-page camera (`CameraSheet`) for the next empty frame, then «Yuborish».
  A machine sent back shows the AI's verdict on its card. The list opens with
  the sent-back machines first and then **never reorders under a thumb**: a
  card keeps its place while the AI reads it (a compact «AI tekshirmoqda…»
  with the three thumbs) and only a finished machine leaves for «Tayyor»
  below. The AI's answer arrives as a toast — clean goes by itself, dirty /
  unclear persists with «Ko'rish», which scrolls to the card.
- **The board** (`Board.jsx`): `DayStepper` + `FilterPanel` (plant → brigadir
  → responsible person → status); «Bugun toza N / M» with ONE split bar whose
  legend is the status filter (`SplitLegend onPick`); «Hali yubormaganlar» —
  the people with machines not sent, the count opening exactly those rows;
  the list ordered dirty → unclear → not sent → checking → broken → clean
  (`equipment_clean_day._ORDER`), 50 to a page, a row opening the machine's
  day (`ItemDialog.jsx` — every sending, newest first, photos, reason,
  findings). Machines with nobody responsible are counted under the list,
  with «Biriktirish» → /equipment for those who may open it; with none at all
  the page is one empty state saying how to start.
- The day is the Tashkent calendar day (`equipment_clean_day.today()`), the
  one place a shift-shaped day would change it.

### The camera inside the Android app (2026-12-07)

The operator: «It should be possible to take pictures on app also». In the
Safia IMS Android app a frame opened the FILE PICKER, never the camera: the
page's `<input type=file capture="environment">` reaches the app's
`onShowFileChooser`, whose picker (`FileHandoff.pickerIntent`,
ACTION_GET_CONTENT) ignores `capture`. So inside the app (`inAndroidApp()`)
a frame now opens **`CameraSheet`** (`components/ui/CameraSheet.jsx`) — a
live camera drawn by the page itself (`getUserMedia`, which the app already
grants this origin): one shutter, «Фото 1 / 3» in its head, each shot goes
into the next empty frame (shrunk by `shrinkPhoto`, stamped with the phone's
own clock in the EXIF form `parse_taken` reads) and the camera closes by
itself after the last. (Until 2026-12-08 the rest — Telegram, a browser —
kept the phone's own camera input; see «Camera only» below.)

- **The lens is ProofCamera's**: the main back lens, never the ultra-wide
  or the fused virtual one, the lens that worked remembered — the rules
  moved word for word into `utils/cameraLens.js` and both cameras read them
  (one remembered lens per phone, `proof.camera.lens4.environment`).
- **A camera that cannot open says why** (permission refused · no camera ·
  failed — the shutter hides, «Повторить» tries again). Until 2026-12-08 it
  also offered «Выбрать файл»; that is gone with every file input (below).
- The camera stops when the app goes to the background and opens again on
  return; a camera the phone takes away mid-use (a call) is reopened twice.
- **Telegram Desktop on a computer lists no camera at all** — there the page
  says so; it is a phone's job. Since 2026-12-08 that message names no file
  («no camera — open this page on your phone and take the photo there»,
  `ui.camera.noneTake`): a sheet with no `onFile` never tells anyone to pick
  one (the operator: «No uploading. Just taking»).
- No app release was needed: the page draws the camera, so the deploy
  carried it. The native picker still ignores `capture` for every other
  upload in the app (a fix there is an app release — `docs/android.md`).

### Camera only — on every device (2026-12-08)

The operator: «Currently it's only choosing image from device. It should be
taking pictures on camera itself. Just like on the leaders monitoring.» On a
computer and in Telegram's iOS view the frame's `<input capture>` opened the
file chooser / the gallery. Now a frame opens `CameraSheet` EVERYWHERE —
Telegram (the mini app grants `getUserMedia`, as the leaders' `/proof/camera`
relies on), a browser, the Android app — and the page has NO file input: no
«Выбрать файл», no gallery, no drop. The server's rules are unchanged (the
12-hour check reads the shot's clock). The page's EXIF reader (`cameraClock`)
went with the file input: a canvas shot carries no EXIF of its own.
**The setup sets on «Sozlash» are the one exception from 2026-12-17** — they
take photos the specialist already has (see «Existing photos for a set»).

### Three rounds a day — and a broken machine is judged too (2026-12-08)

The operator: «Even if the machine is broken the AI should check for
cleanness. And also the responsible people should send 3 times a day, each
time 3 photos. Total 9 in a day. We'll assign the times later. The time
windows for each round.»

- **Rounds** — `equipment_clean_day.ROUNDS` = 3 from `ROUNDS_FROM` =
  2026-12-08 (a day before it had ONE round and reads so: `rounds_on(day)`).
  A sending carries its round (`equipment_checks.round_no`, additive, every
  older row 1 — `startup.add_equipment_check_round_column`, in both
  entrypoints). The rounds go IN ORDER: a round is done once the AI finds it
  clean (`ROUND_DONE`; the old `broken` state counts too), and only then does
  the next one open; a dirty / unclear round is sent again as itself.
  `round_state(checks, n)` is THE place a round opens — each round's answer
  (its latest sending's status, «todo» while none) and the round owed now
  (None once all are clean). **The rounds' hours are not set yet** («We'll
  assign the times later»): nothing but the round before holds a round shut,
  so all three can be sent back to back today. The windows, when the operator
  names them, go into `round_state`.
- **A machine's state on a day** is the round owed now (`todo` while round 2
  waits after a clean round 1, `pending`, `dirty`, `unclear`), `clean` only
  once every round is; each item carries `round` (owed now, or None) and
  `rounds` (each round's answer) beside its latest sending (`check.round`).
  `send` refuses `done` once every round is clean.
- **Broken is judged**: `send` stores every sending `pending` — the wrench and
  its note stay on the sending, the cleanliness verdict is the AI's. A board
  row whose last sending said broken wears a wrench beside its state; the
  status filter offers «Buzilgan» only where a day before 2026-12-08 holds one.
- **The page**: a card says «Raund 2 / 3» with a dot per round (`RoundDots` in
  `parts.jsx` — each the round's answer colour, a hollow ring while not sent)
  and keeps its place through the rounds; a machine leaves for «Tayyor» once
  all three are clean. «Bugun tayyor» counts the machines done, its meter the
  ROUNDS done («5 / 12 raund bajarildi»). The AI's toast is read off the
  sending, not the machine (a clean round leaves the machine «not sent» for
  the next) and names the round. The board has a «Raundlar» column (the dots);
  the dialog groups the sendings under each round's heading.

### Per shift, by the clock, scored — and broken no longer asked (2026-12-09)

The operator: «On this page, we don't check if the equipment is broken or
not. AI analyzes the image, and tells if the equipment is clean or not, that's
it … also we need the analysis like leaders monitoring page … Also the admins
should be able to set up times for each rounds of the picture taking.» The
rulings, asked one by one the same day:

| Question | Ruling |
|---|---|
| A window passes unsent | **late but accepted** — closed BEFORE its window, taken after it, marked late |
| Whose windows | **per machine, per shift** — «Always 3 per shift. Each shift gets its own responsible person per equipment» |
| Who sets them | **both** — the «Raund vaqtlari» tab (many machines at once) and the /equipment form |
| No windows set | the round is **open all day and never late** |
| Round order | **kept** — round N+1 is not taken before round N is clean, even inside its own window |
| What passes | **clean on the FIRST try AND sent on time**; an «unclear» first try fails — but a blurred / dark one is a retake, not a try (2026-12-25, the last section) |
| Telegram | **two reminders**: when a round opens, and 30 minutes before its end if still unsent |
| The analysis | rate + trend, people ranking (podium + table), the day grid, what the AI found |
| Who reads it | managers and admins — and **every responsible person their own score and place** |
| The existing «Mas'ul shaxs» | **becomes the 1-smena person** |
| A night round's day | **the day the shift started** |
| A machine with one shift's person | asks **only that shift**; the empty shift counts as «no responsible person» |

- **Broken is gone.** The page asks nothing but the photos; `send` stores
  `broken=False`, no note, whatever an old tab sends. Old sendings keep their
  flag in the table; nothing draws it. The `broken` STATE stays a day before
  2026-12-08 only.
- **A slot is (machine, shift)**, its key «id:shift». `equipment.responsible`
  / `responsible_id` are 1-smena, `responsible2` / `responsible2_id` 2-smena;
  `times1` / `times2` each shift's three windows as ONE string («08:00-10:00,
  12:00-14:00, 16:00-18:00», "" = none). A sending carries its `shift` and
  the `due_at` its round had (`equipment_checks`, additive, old rows 1 / null —
  `startup.add_equipment_shift_columns`, both entrypoints). A tab that sends no
  shift gets the one the sender holds (the running one if both — `sender_shift`).
- **The shift-day** is the platform's (`live_overview.shift_frame`): the most
  recent start of the shift names the day (`shift_day`, starts from
  `cell_hours.defaults` = «Smena vaqtlari»), so a night round after midnight is
  the evening's day, and a late round can be sent until the shift's next start.
  The board's «today» is the later of the two shifts' days (`board_today`).
- **A window** is read in the shift's own frame — minutes after its start
  (`check_times`): it may pass midnight, never the shift's start; the three come
  in order and never overlap. A slot's state (`slot_state`): `wait` before the
  owed round's window, `late` once it has passed unsent, else the round's
  answer. `send` refuses `not_open` (409, with the hour it opens).
- **The roll `equipment_rounds`** — one row per (day, machine, shift, round)
  owed, written by a pass every minute (`equipment_clean_rounds.tick`): it
  follows the register (person, cell, window) until a sending answers the row
  or its due time passes, then it is frozen, so a person or window changed
  later never rewrites history. Its `result`: `pass` · `dirty` · `unclear` ·
  `late` · `missed`, or none — a round whose only sendings the AI could not
  read (`ai_failed`) is never held against the person. Scoring starts on
  `SCORE_FROM` = 2026-12-08. A slot with nobody drops its unfrozen rows.
- **Reminders** (`remind`): to the slot's person, one DM per person per round
  window — `equipment_round_open` («2-raund boshlandi: 4 ta uskuna») and
  `equipment_round_due` 30 minutes before its end, listing the machines still
  unsent; a row is claimed before it is sent (`noticed` columns), nothing more
  than 15 minutes late is sent. Through `notify_profile`, so the notification
  centre has it too (`link_for` → /equipment-clean).
- **The page**: a card is a machine on one shift — its window under the place
  (orange «Muddat 10:00 da tugagan» once late), the button saying «08:00 da
  ochiladi» while the window is shut. The board has a «Smena» filter and
  column, `late` / `wait` states (late counts as «not sent» on the card beside),
  and the unassigned line per shift. **«Tahlil»** (merged into «Nazorat» the
  same day — below; `GET /analysis`, a
  responsible person alone sees «Natijalarim»): the score as a split of how the
  rounds ended, first-try clean % and on-time %, the trend, the podium and the
  ranking (places never skip — 1, 1, 2), each person's days as a grid in the
  completion band, then what the AI found (residues, the machines and cells
  sent back most). **«Raund vaqtlari»** (`GET /machines`, `PUT /times`,
  `page.admin.equipment-clean` — the page key joined `ADMIN_PAGES`): tick
  machines, set one shift's windows on all of them, or tap one machine's shift;
  every change is a «Jurnal» row. The /equipment form has the 2-smena person and
  both shifts' windows (`RoundTimes.jsx`, shared).

### «Nazorat» — the day and the period on ONE page (2026-12-09)

The operator: «merge these pages» — «Kunlik nazorat» and «Tahlil» are one
view, **«Nazorat»** (`Board.jsx`, built from `Analysis.jsx`'s `Pulse`,
`Ranking`, `Findings`). Concept: the period is a row of days and today is its
live last day.

- **Toolbar**: the period (`DateRangePicker`, from `SCORE_FROM`, the last 30
  days by default — `usePeriod`, which FOLLOWS today until the reader picks a
  range, so a page left open over midnight moves with the board) and ONE
  `FilterPanel` — plant → shift →
  brigadir → person. The same picks narrow the day's list on the client and go
  to `/analysis` as its params, so the day and the period never disagree. A
  brigadir pick clears the person; a person stays picked until cleared (their
  name is offered from the day's board and the period's people). The status is
  no longer a toolbar filter: the day card's legend is it.
- **The pulse** (one card, one shape while reading, failed, empty or scored, so
  the day under it never moves): the period's «Toza va o'z vaqtida» %, its
  rounds, first-try clean % and on-time % (a share with no rounds to count is
  «—» with no bar, never an empty bar — no machine has windows yet), and every
  day a column split by how its rounds ended (passed at the bottom; weeks past
  three months, months past two years; today counts its rounds as they settle —
  `useAnalysis` reads again every minute). A day column at least 14px wide
  (`PICK_PX`) is a button that opens that day below and is ringed while
  picked (a box-shadow — `outline` stays the keyboard's); a column is never
  wider than 28px (`COL_MAX`), so a short period stands at the right edge with
  today last; days padded before the period are dimmed; narrower (a 30-day period on a phone) it is drawn only and the
  ‹ day › stepper picks. A padded day before `SCORE_FROM` is never a button.
- **The day**: the ‹ day › stepper on a rule, then the day exactly as the board
  was — «Bugun toza» split (its legend the status filter), «Hali
  yubormaganlar», the machines, the pager.
- **Under the day**: the podium and the ranking — each row ends in the
  period's last 14 days as squares in the completion band (the separate day
  grid is gone; not on a phone) — then what the AI found.
- **Checked in a browser (2026-12-10)** on a scratch copy with invented people
  and rounds, at 1440, 1024 and 384 wide, both themes. What that check changed:
  a short period's row is led by the days before it, dimmed, until it fills the
  card (`fit` in `Strip`) — two columns alone at the right edge read as a
  broken chart; the two rules use `--border-md` (`--border` vanished on the
  dark page); a period rule (the `bare` `DateRangePicker`) heads the people
  and findings, so they are never read as the day's; the toolbar's period is
  `compactLabel="xl"` and its chips wrap (`chipsWrap="always"`) — at 1024 the
  plant chip was squeezed to 12px; the two small shares stack below sm; the
  findings' rows are `RankRow stack` — machine names were cut to ~110px.
- **Tabs**: «Mening uskunalarim» · «Nazorat» · «Raund vaqtlari» (admins). A
  responsible person with no board reads «Natijalarim» — the same pulse with
  their place, and the findings.

**Rebuilt on 2026-12-16 — read the next section for what «Nazorat» is now.**

### «Nazorat» rebuilt as the control chain (2026-12-16)

The operator, with three screenshots of the page: «Current pages can't fully
serve its purpose and also the necessary analytics are not displayed. You can
completely restructure/redesign the page.» What the screenshots showed: 0 %
everywhere; «Bugun toza 0/1 · Sozlanmagan 1» beside «Hali yubormaganlar 0 —
Hamma yubordi» (a contradiction — the one machine owed nothing); the real news,
317 / 320 machines with no person and 3 not set up, buried in a footer
sentence; a podium of zeros tied «1, 1»; and «what was found on rounds sent
back dirty» listing MISSED rounds as if the AI had found dirt on them.

**Insight**: the page printed a score while most machines were not yet in the
programme. A manager opening it has two questions, in this order: *how much of
the plant is under photo control*, and *where does control break* — which
shift, which round, which brigadir, which cell, which machine. **Concept: the
control chain** — the page reads top to bottom as the chain a machine goes
through: set up → owed → sent on time → clean.

Zones, in order (`Board.jsx`):

1. **«Nazoratda»** (`Coverage.jsx`, fed by `board.coverage`): per shift, how
   many machines are under control («46 / 319 · 1-smena»), and beside it
   «Nazoratga olish uchun» — ONLY the requirements still incomplete, in the
   order the work is done: both photo sets → each shift's person → each shift's
   round times, each a progress `Meter` («d / n») and the ONE action that
   closes it («Sozlash» opens the tab for an `equipment.setup` holder,
   «Biriktirish» goes to /equipment for whoever may edit the register, «Vaqt
   belgilash» opens «Raund vaqtlari»). The card leaves the page once nothing is
   left, and is not drawn while a person is picked. Summed on the client under
   the page's plant and brigadir picks. Below xl the per-shift figures sit
   above the list (at 1024 the side-by-side layout left the meters 0px wide).
2. **The pulse** (unchanged in shape) gains, beside its days, **«Raund
   bo'yicha»** (always) and **«Smena bo'yicha»** (when no shift is picked and
   both are in scope): each a `SplitBar` of how its rounds ended plus its
   banded %. «Is the third round the weak one?» is now a glance.
3. **The day as its rounds** (`DayRounds.jsx` — a departure board): each shift
   a row, each round a column with its window, clean / owed, a bar of how its
   slots stand NOW and one status line («Ochiq · 08:20 gacha», «13:00 da
   ochiladi», «7 ta yuborilmagan», «2 ta qaytarildi», «Hammasi toza»). A round
   is a button: it narrows the machine list to that shift and round, and the
   list's status column then shows THAT round's state, its header naming the
   pick («1-smena · 2-raund»), a chip with ✕ clearing it. Read off each slot's
   new `live` list — `equipment_clean_day.round_live`: a sent round keeps its
   answer, an unsent one is «wait» before its window opens, «late» after it
   ends (no window: the shift-day's own bounds), else «todo». A round not open
   yet is the EMPTY part of the bar, never a grey fill. Beside it «Hali
   yubormaganlar» (pressable: filters the list to late + todo, six names).
   **A slot the day owes nothing (`off`) is counted nowhere** — that was the
   contradiction in the screenshots.
4. **«Kim va qayerda»** (`Breakdown` in `Analysis.jsx`, fed by the analysis's
   new `breakdown`): ONE table with a `SegmentedToggle` — people · units ·
   cells · machines — each row its rounds, «O'tmagan» (not for people), the
   «Toza va vaqtida» meter and **«Nima bo'ldi», a split bar of how its rounds
   ended, so a missed round never reads as a dirty one**. People sort by place
   and keep the last-14-days squares; the rest sort by how many rounds failed.
   **The podium is drawn only for people, more than one, and when the first has
   a score above 0** — a podium of zeros said nothing.
5. **«AI nimani topdi»** (`AiFound`, fed by the analysis's new `fixed`): the
   rounds the AI sent back and how many of them ended clean after a re-send
   («Qaytarilgan raundlar 390 · 262 tasi qayta yuborilib, toza chiqdi · 67 %»), beside the
   residues it saw on dirty photos. It counts only real «dirty» / «unclear»
   sendings — never a missed round.

«Natijalarim» (a responsible person with no board) is the pulse, their machines
in the same table (`dims={["machines"]}`) and the AI card.

**A band bug fixed on the way**: `vypTone` (COMPL_BANDS, ok 95 / warn 70) takes
a FRACTION; this page passed whole percents, so every score of 1 % or more
painted green. `Analysis.jsx` now bands through `toneOf(v) = vypTone(v / 100)`.

**The payload** (additive — the old keys stay, so an open tab keeps working):

- `GET /api/equipment-clean` (the day) → `board.coverage`: one row per unit
  `{unit, factory, brigadir, machines, setup, person{1,2}, times{1,2},
  ready{1,2}}` (`equipment_clean_day.coverage`); each item gains `live`.
- `GET /api/equipment-clean/analysis` → `by_round`, `by_shift`,
  `breakdown {units, cells, machines}` (each row with the usual tally) and
  `fixed {back, cleaned}`; `machines`, `cells` and `findings` are kept.

Checked in a browser on a scratch copy (46 machines set up, 74 / 38 with a
person per shift, invented people and eight days of rounds) at 1440, 1024 and
390 wide, both themes, and in grayscale. What that check changed: the coverage
card stacks below xl; a round's status line wraps to two lines instead of
being cut («7 ta yuborilmagan» lost its noun at 1024); on a phone each shift's
name heads its row of three rounds instead of taking a column; the Russian
lines lead with the count («25 не отправлено») because «Не отправлено: 25»
clamped the number away; every incomplete requirement carries its action (the
second shift's person line had none).

### In the bot's chat — the inline flow (2026-12-12)

The operator: «we need to make inline feature also just like leaders
monitoring». The leaders do their checklist from the bot's own buttons
(`/tasks` → task → 📷); the responsible people now reach their machines the
same way. Concept: **the chat is a door to the camera, never a second place to
send from** (`services/equipment_clean_chat.py`).

- **The list** — `/uskunalar` (in every command menu), and «Ro'yxat» under any
  notice: «📷 Uskunalar tozaligi · Tayyor: 2 / 5» over one button per slot
  still owing a round, in the page's opening order (sent back or late → not
  sent → being read → not open yet). A slot that can be shot NOW (📷 not sent,
  ⏰ late, 🔴 dirty, 🟡 unclear) is a `web_app` button into its camera; one being
  read (⏳) or not open yet (🕗 «16:00 da») is a DISABLED button
  (`tg_buttons.disabled` — shown, tappable by nobody); a finished machine is
  only counted. A label is mark · name · INV · round («2/3»), the name giving
  way when it is long. More than 8 owed are paged (‹ 1 / 3 ›); «↻ Yangilash»
  redraws in place. No colour on any button: colour means a decision
  (`docs/notifications-and-telegram.md`).
- **It is the page's own answer**: `equipment_clean_day.mine_items` — one
  function the page's «Mening uskunalarim» and the chat both read, so the chat
  never names a machine the page does not.
- **Whose machines**: every profile the ACCOUNT is approved on, and its admin
  profile (`account_vids`) — the chat has no active profile, which is exactly
  what `capabilities.account_profile_keys` is for. **The page still answers for
  the profile the session is in**: a person whose tied profile is not the one
  they are switched into sees the machine in chat and must switch profile to
  send. (Naming somebody ties every non-leader profile of theirs —
  «Naming somebody ties their own profiles» above — so this is rare.)
- **A button opens the page ON that slot**: `/equipment-clean?m=<machine>&s=<shift>`
  (`slot_url`; `EquipmentClean.jsx` reads it once). The card is scrolled to,
  and its camera opens by itself where nothing is to be read first — a round
  not sent yet or late. A sent-back slot opens on its card, the AI's reason
  first; the «📷 Qayta suratga olish» under a verdict adds `c=1` and opens the
  camera at once (its reader has the reason in the chat). After the third shot
  the page sends as always and stays on the list — the next machine is there,
  so a round of five machines is one trip out of the chat.
- **The reminders are the list too**: `equipment_round_open` /
  `equipment_round_due` keep their text and carry a camera button per machine
  they name (the first 8) and «Ro'yxat» (`reminder_kb`, through
  `notify_profile(markup_fn=)`). Before, they carried no button at all.
- **The AI's answer comes to the chat** — until now it was a toast on the page
  alone, so somebody who shot and closed never heard «dirty».
  `equipment_clean_day.process` calls `_tell` once, on the pass that judges the
  sending (a sweep's later pass over the row never reaches the line; `ai_off`
  and a quota error tell nothing — nothing was judged):
  - **dirty / unclear** → `equipment_dirty` / `equipment_unclear` to the
    SENDER's profile (`author_key`; the bell gets it too): «Iflos: Pech ·
    INV-014», the round, what to do, and the AI's reason in the READER's
    language (`reasons` → `reason` in `staff._notif_values`; Russian where the
    AI gave none, no row where it gave nothing), over «📷 Qayta suratga olish»
    and «Ro'yxat». A sending the AI could not read at all (`ai_failed`) is
    `equipment_ai_failed` — «AI tekshira olmadi … rasmlarni qayta yuboring»,
    the page's own words, never «shoot closer».
  - **clean** → silent per machine; ONE `equipment_round_clean` («2-raund
    tayyor: 5 ta uskuna toza») when the round's last machine of that person's
    shift-day is clean (`round_clean`). A message per clean machine would be up
    to nine a machine a day.
- **Nothing is sent in the chat, so there is no chat state** — no capture
  table, no migration, no startup step. A screen is drawn from the day as it
  stands; results arrive as NEW messages at the bottom of the chat and old
  ones are not edited — a button left in an old message opens the slot's live
  state, and the page's own refusals (`pending`, `done`, `not_open`) answer a
  stale tap. A photo sent INTO the chat gets the bot's ordinary reply: the
  8 Dec ruling stands («No uploading. Just taking»).
- **Left out on purpose** (the leaders' flow has them, this one does not):
  Ha / Yo'q, a reason text, «KUNNI YOPISH», a reset, the late-proof screens —
  a sending is one post of exactly three photos and the rounds settle by the
  clock (`equipment_rounds`).
- Callbacks: `eq:list:<page>` (the list's own ↻ and ‹ ›, edited in place) and
  `eq:new` («Ro'yxat» under a notice — a new message, the notice stays as it
  was sent); the test world's process adds `:t` to both
  (`test_world_bot.mark`). Handlers `_eq_cmd` / `_eq_callback` in
  `telegram_bot.py`, beside `/tasks`. Tests: `tests/test_equipment_clean_chat.py`.

### Default round times — and the rounds' own shift clock (2026-12-16)

The operator: «Smena 1: 1. Soat 8:10-8:20gacha 2. Soat 13:00-13:10gacha
3. Soat 16:50-17:00gacha. Smena 2: 1. Soat 17:10dan 17:20gacha 2. Soat 21:00
dan 21:10gacha 3. Soat 00:50dan 01:00gacha. These are default times to check
the cleaness of the equipments.»

| Shift | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| 1-smena | 08:10–08:20 | 13:00–13:10 | 16:50–17:00 |
| 2-smena | 17:10–17:20 | 21:00–21:10 | 00:50–01:00 (the next morning, same shift-day) |

- **A default, not a fill.** `equipment_clean_day.DEFAULT_TIMES` is ONE pair
  of strings; a machine whose `times1` / `times2` is blank FOLLOWS them
  (`times_of(e, shift, day)` — the machine's own windows, else the defaults),
  so a machine added tomorrow has them too, and nothing was written into the
  register. A machine's own windows still win, set as before on «Raund
  vaqtlari» or the /equipment form; clearing them («Standart vaqtga
  qaytarish», it was «Vaqtni olib tashlash») puts the machine back on the
  defaults. The 9 Dec ruling «no windows set → open all day, never late»
  holds only for shift-days before `DEFAULT_FROM`.
- **From the shift-day 17 Dec (`DEFAULT_FROM`), both shifts.** They were named
  at 11:00 on the 16th: 1-smena's 08:10 round of that day had already passed,
  and applying the defaults to a day under way would have turned rounds sent
  that morning (and the night before) late or missed after the fact — the
  roll re-reads an unanswered row's window until it is frozen. A day before
  `DEFAULT_FROM` keeps its rules.
- **The rounds keep their OWN shift clock — `SHIFT_START` = 08:00 / 17:00.**
  Until now `shift_starts` read the cells' «Smena vaqtlari» (`cell_hours.
  defaults`, 08:00 / 20:00 on production). 2-smena's first default round is
  at 17:10 — three hours before the cells' night shift starts — and a window
  may never cross its shift's start (`check_times`), so in the cells' frame
  the defaults are refused (17:10 read as 21 h after 20:00, then out of
  order). The equipment shifts hand over at 17:00: 1-smena's day is
  08:00 → 08:00, 2-smena's 17:00 → 17:00, so 00:50–01:00 is the evening's
  day, as a night round always was. `shift_starts(db)` still answers every
  caller (it reads nothing now); `sender_shift` — a tab from before naming no
  shift, a person holding both — picks the shift whose day began last on this
  clock (it read the cells' `shift_frame`). What moved with it: 2-smena's
  day turns at 17:00, not 20:00 (its «today» on the page, a late round's last
  chance, a slot with no windows «waiting» until its start); windows typed
  between 17:00 and 20:00 for 2-smena are now its earliest, not its latest.
  1-smena's frame is unchanged.
- **Where it shows.** «Raund vaqtlari» prints a machine's own windows in full
  ink and the defaults muted, «Standart · 08:10–08:20 · …» (`defaults` on
  `GET /machines`); the six-field editor states the shift's defaults under
  its fields on both surfaces (`RoundTimesFields inherit`, always drawn, so
  the dialog never changes height; `round_defaults` on `GET
  /api/admin/equipment` feeds the /equipment form). The cards, reminders and
  roll read the windows in force as before.
- **The external `/equipment` endpoint** still serves the register's own
  columns — `times1` / `times2` null now means «follows the default windows»,
  and its manual says so in all four languages.
- **Not editable in the app**: the defaults are code. Changing them is one
  edit of `DEFAULT_TIMES` (keep them valid for `SHIFT_START` — the test
  `test_the_default_windows_fit_the_rounds_clock` checks).
- Tests: `test_equipment_clean_day.Windows` (the defaults fit the clock, a
  blank machine follows them from their day, own windows win). The `Day`
  database tests pin the defaults off (`mock.patch.dict(DEFAULT_TIMES, …)`):
  they set every window themselves and read a blank one as «open all day».

### Not built — the operator's next rulings

1. ~~The time~~ — ruled 2026-12-09 (above).
2. ~~Reminders~~ — ruled 2026-12-09 (above).
3. ~~Camera only?~~ — ruled 2026-12-08: yes, on every device (above).
4. **Cost**: every sending is one AI call with three photos — three a machine
   a shift from 2026-12-09 (a sent-back round, one more each time).

## «Sozlash» — every machine registered with 3 clean + 3 unclean photos; a slot owes only once set up (2026-12-16)

The operator: «To set up every equipment, first Automation Specialists must
upload 3 images of the equipment for AI to understand how the equipment looks
like. If the responsible people uploads different kind of equipments it should
reject and ask to take pictures again. After the equipment is fully set and
responsible people are assigned, the person starts to owe images to upload on
time.» The «Automation Specialist» is a special role on Profiles → «Maxsus
rollar» («These people. It's a special role.»).

**Revised the same evening (v4.895.0)**: «Let Automation Specialists edit
round times too. Also plans changed. To set up equipments they upload 3 clean
and 3 unclean images per equipment.» — see «Two sets, and round times for the
specialists» below; the table that follows is the first ruling, its rows
amended where the evening changed them.

### The rulings (asked and answered that day)

| Question | Ruling |
|---|---|
| Who sets a machine up | Capability **`equipment.setup`** (`CAP_EQUIPMENT_SETUP`, «Uskunalar tozaligi — Sozlash», opens page `equipment-clean`), ticked once on the «Automation Specialist» special role by `startup.equipment_setup_role` (flag `oneshot:equipment_setup_role_dec16`; it waits, flag unset, while no role of that name exists). Admins always (`equipment_setup.can_setup`). |
| How the photos are taken | **Two sets of 3** (the evening's ruling) — the machine **clean**, and the machine **not clean** — each in the in-page camera (`CameraSheet`, the daily sending's own `ShotForm`), no file input — **amended 2026-12-17: photos the specialist already has are taken too** (see «Existing photos for a set» below). The clean set: ONE machine, readable and clean (`equipment_clean.judge_setup`, `setup_ok`) — `mixed` (two machines, or not the machine of its other set), `off_topic`, `unreadable`, `dirty` refuse it. The unclean set: below. Refused → the specialist shoots that set again. |
| Once per what | **Once per machine** — never per shift («Set up is required per equipment once not per shift»). A new set replaces the old one OF ITS KIND only once ACCEPTED; until then the old one stays in force. |
| When a slot (machine, shift) owes | **Both setup sets + that shift's person + that shift's three round windows** (`equipment_clean_day.missing` → `NEEDS` = photos · dirty · person · times; the operator, that evening: «shift 1 starts owing after responsible person and round times are set for shift 1 and shift 2 starts to owe only after round times and responsible person is assigned for shift 2»). The windows are the machine's own OR the default windows (`times_of`, the section above — deployed the same day, an hour earlier), so from 17 Dec a shift always has them and in practice a slot waits on its photos and its person; «times» is missing only where a typed value is not three windows. |
| The machines already on the floor | **«Pause until set up»**: from `SETUP_FROM` = 2026-12-16 a machine without BOTH sets owes nothing — a machine registered that afternoon with its clean set alone is paused again until its unclean set is accepted («They start owing only after the equipments is fully set up for them»; the every-minute `sync_all` clears its `ready*_at`) — off its person's list, no reminder, no roll row, no score. Days before it read as they always did. |
| From when it owes | **«Immediately»** — from the round whose window had not ENDED at the moment the slot became complete (`first_round`); rounds already past that day are «Talab qilinmagan» (`skip`), nobody's miss. Set up after the day's last window: from tomorrow. |
| How strict a «wrong machine» is | **«Different kind or look»**: another kind of equipment, or a clearly different model (shape, colours, main parts). Two identical machines of one model pass; «unsure» never refuses. |
| A wrong machine on a daily round | Refused — «Noaniq» with flag **`other_machine`**, the round shot again, and it counts as a failed first try (exactly like «unclear»). Its own DM `equipment_other` («Boshqa uskuna: … — aynan shu uskunani suratga oling»). |

### Two sets, and round times for the specialists (the same evening)

| Question | Ruling |
|---|---|
| How the two sets are sent | **«Two separate sets»** — each sent on its own, in EITHER order, and checked on its own (`POST …/{id}/setup` with `kind` = `clean` · `dirty`; an older tab that sends no `kind` sends the clean set). The machine is set up once both are accepted. |
| What the AI checks on the unclean set | Asked; the operator answered with the plan itself («3 clean and 3 unclean versions are for set-up. Since then only responsible people uploads 3 images of the equipment and based on set up images AI detects if the machine is clean or not») and did not pick an option, so the recommended default stands: **the same machine as its other set, and residue SEEN — traces are enough** (`setup_ok(v, "dirty")`: flags only `dirty` / `dirty_place`, level `traces` or `dirty`). An unclean set that looks clean is refused with the flag **`not_dirty`** («Rasmlarda iflos joy ko'rinmayapti — uskunani tozalashdan oldin, qoldiqlar ko'rinib turganda oling»); `mixed`, `off_topic`, `unreadable` refuse it as they do the clean one. |
| The daily photos | Unchanged in shape — the responsible person sends 3 photos a round; the AI now sees BOTH sets beside them («MACHINE i/3» clean, then «MACHINE DIRTY i/3», then the photos to judge) and is told that a mark found in both sets belongs to the machine, never residue (`equipment_clean.prompt`, `_learn`). Clean · traces pass, dirty fails, another machine is `other_machine` — as before. |
| The machines set up with the clean set only | Paused until the unclean set is accepted (the row above). |
| Round times | **«Tab + /equipment form»** — a specialist gets the «Raund vaqtlari» tab of «Uskunalar tozaligi» (`can_times` in the day's payload = the page's admins or `equipment_setup.can_setup`; `GET /machines` and `PUT /times` answer them over `equipment_setup.reach`, `routers/equipment_clean._times_reach`) AND /equipment — capability `equipment.setup` now opens page `equipment` too, but a caller who opens it ONLY through that grant (`routers/equipment._times_only`: `require_page`'s own question with that one capability left out) edits a machine's `times1` / `times2` and nothing else: the list says `edit: "times"`, the row ⋮ reads «Raund vaqtlari» and opens the form with the time fields alone, a save keeps every other stored field whatever the body says, and adding / deleting / the people picker answer 403 «Round times only» (`_whole`). |
| «Round times set» | The shift's OWN windows **or the default windows** (`DEFAULT_TIMES`, from shift-day 17 Dec) — so from 17 Dec a shift has its times unless someone typed something that is not three windows. Unchanged from the afternoon; named again because the evening's ruling repeats «round times are set». |

### How it works

- **Tables** (`models.py`): `equipment_setups` (one row per attempt: `status`
  pending · ok · rejected, the AI's `verdict`, `tries`, `error`, a worker
  `claimed_at`, who sent it) and `equipment_setup_photos` (three per attempt,
  relayed to the archive channel like a daily sending's, the bytes dropped once
  judged; **`kind`** `clean` · `dirty` — which set it is, from the evening). On
  `equipment`: **`setup_id`** (the accepted CLEAN set in force),
  **`setup_dirty_id`** (the accepted UNCLEAN set in force) and
  **`ready1_at` / `ready2_at`** — the moment each shift's slot STARTED owing
  (None = owes nothing). Additive columns: `startup.add_equipment_setup_columns`
  (`run`, both boot paths).
- **Readiness is stored, not recomputed** — «Immediately» needs the moment.
  `sync_ready(e, now, reset)` sets a slot's time when it becomes complete,
  keeps it while it stays so, clears it when anything is taken away, and
  RESTARTS it (`reset`) when that shift's person changes — so a new person never
  inherits a round that closed before they were named. Called by: the setup's
  acceptance (`equipment_setup.accept`), `PUT /api/equipment-clean/times`, the
  /equipment save (with `reset` for a changed «Mas'ul shaxs»), and every minute
  by `equipment_clean_rounds.tick` → `sync_all` as a net (it never restarts).
- **What reads it**: `first_round` (None = the day owes nothing), `round_state`
  (`skip` before the first round owed), `slot_state` (`off` when owing none),
  `settle_day` (the roll keeps only owed rounds — an unfrozen row of a round no
  longer owed is deleted, a frozen one stays), `mine_items` (only owing slots),
  **`waiting_items`** (the person's other slots with what they lack, or
  `tomorrow`) — said on «Mening uskunalarim» under the list («Sozlanishi
  kutilmoqda») and in the bot's `/uskunalar` («N ta uskunangiz hali
  sozlanmagan…»), and `send` refuses `not_ready` (409). A past day re-read
  after a person change takes its owed rounds from the roll (`_roll_rounds`).
- **The daily judge compares with the machine** (`equipment_clean.judge`,
  «match» mode): the machine's own setup photos go first, labelled «MACHINE
  i/3 — THE machine these photos must show … Not judged», then its unclean set
  «MACHINE DIRTY i/3 — the same machine NOT clean … Not judged», in place of
  the generic references, and the answer gains `alike` (same · different ·
  unsure, asked right after `about` — `MATCH_SCHEMA`). The worker fetches them
  once per machine (`equipment_setup.photo_bytes_of`, a small LRU, 48 photos)
  and stores the `setup_id` and `setup_dirty_id` it judged against on the
  verdict.
- **A set is judged beside its twin** (`equipment_setup.process` →
  `judge_setup(kind=…, machine=…, dirty=…)`): the set being registered goes
  out after the machine's OTHER set when it has one, so `alike` asks «is it
  the machine of those photos?» — a different one is `mixed`. A photo already
  in one of the machine's sets is refused as `same_photo` on sending. A machine with no setup photos
  (a day before `SETUP_FROM`, the bench) is judged exactly as before — the
  «check» text is byte-identical.
- **The page**: tab **«Sozlash»** (`pages/equipmentClean/Setup.jsx`) for
  `can_setup` — every machine in reach (all, or a plant-bound viewer's plant:
  `equipment_setup.reach`, NOT the day's reach, so a leader given the role sets
  up the plant's machines), ordered by its worse set: refused → not taken
  (named ones first) → being read → accepted; a column per set («Toza holati»,
  «Iflos holati»: olinmagan · tekshirilmoqda · rad etildi · qabul qilindi);
  «Sozlangan» = both accepted; per shift its person, its windows (own or
  default) and either «owes since …», «vaqt yo'q» or «waits for setup photos».
  A row opens the machine: a toggle between its two sets (opening on the one
  still to do), each with its photos in force, the refused attempt with the
  AI's reason and what to do, its own rule, the camera — both sets stay
  mounted, so frames taken in one survive a look at the other. A DM opens it on
  that machine (`?tab=setup&m=<id>`); the /equipment row ⋮ «Namuna rasmlari»
  does too. «Nazorat» lists only owing slots and says under the list how many
  machines lack setup photos / round times, with «Sozlash» and «Raund
  vaqtlari»; with nothing owing at all it says «Uskunalar sozlanishini
  kutmoqda». The detail dialog shows the machine's two sets under its
  sendings; a refused round names «another machine».
- **Endpoints**: `GET /api/equipment-clean/setup`, `POST
  /api/equipment-clean/{id}/setup` (photos + `taken` + `kind`, the daily
  sending's refusals: `photos`, `same_photo`, `old_photo`, `too_big`,
  `invalid_image`, `pending` — per set — and `kind`), `GET /api/equipment-clean/setup-photo/{id}` (kept by the browser,
  `browser_cache.PATHS`). On «Jurnal»: `equipment_clean.setup_sent`, and the
  system's `setup_ok` / `setup_rejected`, each naming its `set`.
- **DMs to the specialist who sent it**: `equipment_setup_clean_ok` /
  `equipment_setup_dirty_ok` (one set accepted, the other still owed),
  `equipment_setup_ok` (both sets in force — the machine is set up),
  `equipment_setup_rejected` / `equipment_setup_dirty_rejected` (with the AI's
  reason), `equipment_setup_failed` (the AI could not read it after
  `MAX_TRIES`), each opening the machine.
- Tests: `tests/test_equipment_clean.py` (`alike`, `other_machine`, `mixed`,
  `setup_ok` per set, `not_dirty`, the MACHINE / MACHINE DIRTY labels, the
  setup question of each set, a daily photo beside both sets),
  `tests/test_equipment_clean_day.py` (`Readiness`: `missing`, `sync_ready`,
  `first_round`, `skip`, `off`, the clean set alone owing nothing; `Day`: a
  machine owing nothing until set up, then from the round open; a clean set
  refused then accepted, an unclean set that looks clean refused then
  accepted; a daily round judged beside both sets; a specialist editing the
  round times and nothing else on /equipment),
  `tests/test_equipment_clean_chat.py`.

### Not built

- No DM to the responsible person saying «you now owe photos for X» — the
  machine simply appears on their list and the round reminders start.
- No way to REMOVE a machine's setup set (only to replace it).
- The unclean set's findings are not shown to the specialist (the residue IS
  the point there); only a refusal's reason is.
- On 16 Dec itself (before `DEFAULT_FROM`) a machine set up with no windows
  of its own owes round 1, open all day — the rule of every day before the
  defaults.
- A specialist's round-time edit on /equipment is not limited to their
  plant (the register has no reach); the «Raund vaqtlari» tab is.

### Existing photos for a set — uploaded from the device (2026-12-17)

The operator, on the setup dialog: «To setup the equipment, its should be
also possible to upload existing images.» So a SETUP set is no longer
camera-only; a daily round still is (the 2026-12-08 ruling stands for it).

- **The form** — `ShotForm`'s `upload` prop, passed by `Setup.jsx` alone.
  Beside the camera button sits **«Qurilmadan yuklash»** (`ImageUp`, a
  hidden `<input type="file" accept="image/*" multiple>`); the two share a
  row from `sm`, stack below it, and both give way to «Yuborish» once the
  three frames are full. Files may also be **dropped on the frames** (a
  dashed brand outline while dragging). The camera's own «Fayldan tanlash»
  (`CameraSheet` `onFile`) opens the same picker when the camera cannot open
  — a computer without one.
- **Where a file lands**: each fills the next empty frame, in order — the
  frame the camera was opened on first (a filled one, opened to be taken
  again, is replaced). A file that is not an image is left out with
  «Faqat rasm fayllari olinadi»; more files than empty frames, the first
  ones are taken and the toast says «Faqat 3 ta rasm olinadi — ortiqchalari
  olinmadi». A picked file is shrunk like a camera shot (`shrinkPhoto`) and
  sent with an empty `taken`; the server reads the clock off the file's EXIF
  where it survived.
- **No `old_photo` on a set** (`equipment_setup.send`): an existing photo is
  older than a round's 12 hours by nature, and a set shows what the machine
  LOOKS like, which an old photo shows as well. The clock is still stored on
  the photo (`taken_at`). Every other refusal stands — `same_photo` (also
  against the machine's other set), `too_big`, `invalid_image`, `pending` —
  and the AI judges an uploaded set exactly as a shot one.
- `data-no-draft` on the input: a picked photo is a frame's like a camera
  shot, which never made the dialog ask «close without saving?» either.
- Test: `tests/test_equipment_clean_day.py`
  `test_a_setup_set_may_be_photos_the_specialist_already_has` (a set dated a
  month back is accepted with its clocks kept; the same photos on a daily
  round are still `old_photo`).

### A set is never judged against the register's NAME (2026-12-17)

A clean set of «Rastoyka Revent» came back «Rad etildi»: «The photos show a
conveyor forming machine instead of the Revent proofer» — `off_topic`, because
the setup text named the machine and told the model that a plainly different
kind of thing than the name is not the equipment. The operator: «Turn off
this. It is a right device.»

- **A setup is never told the name** (`equipment_clean.prompt`: `mode`
  «setup» drops it, so no caller can send it): the specialist standing at the
  machine says which machine it is. The set is still asked to be ONE machine
  (the machine of its other set, when there is one — `mixed`), readable,
  clean / showing residue; a set of photos that shows no equipment at all is
  still `off_topic`.
- **The daily rounds dropped it too, the same day** (the operator: «Turn off
  daily too»): a round of a machine that is set up is judged against its own
  MACHINE / MACHINE DIRTY photos, never its register name — `mode` «match»
  with photos of its own drops the name, and its subject is «the machine of
  the MACHINE photos — where several stand in the frame, that one» (the job
  the name did). A round showing another machine than those photos is still
  `other_machine` («unclear», shot again); one showing no equipment at all
  is still `off_topic`. **Only «check» keeps the name** — a judge with no
  photos of the machine, i.e. the bench «Uskuna tozaligi — sinov» (machines
  not set up are paused, so no daily round is judged that way).
- The refused set stands as refused; the specialist sends it again (or
  uploads the same photos — a rejected attempt is no set in force, so they
  are not `same_photo`).
- Test: `tests/test_equipment_clean.py`
  `test_a_setup_asks_if_the_photos_are_one_machine`.

### The examples — both sets seen before a round is shot (2026-12-17)

The operator: «the responsible person should see both versions clean/unclean
before taking the picture. They need to see the examples.» A daily round was
judged against the machine's two sets, but the person shooting it never saw
them — only the board's machine dialog showed them.

- **On the card** («Mening uskunalarim», every machine still owing a round,
  not while the AI reads one): under «Namuna» / «Эталон», the clean set and
  the unclean set side by side — «Toza holati» in green, «Iflos holati» in
  red, three tiles each, like «do / don't» — above the frames and the shoot
  button. Shown before the window opens too (`wait`), which is when the
  machine is cleaned. Sent back (`dirty` / `unclear`), the AI's words come
  first and the examples under them.
- **In the camera** — the same two rows over the live view (`CameraSheet`
  `guide`, capped at `max-w-md` so a wide screen keeps its view): the bot's
  machine buttons and reminders open the camera straight away (2026-12-12),
  so the card is not seen first on that path. The flow itself is unchanged.
- A tile opens the photo full size; ‹ › walk all six, clean first, each named
  under it («Toza holati · 2 / 3» — `Lightbox` `caption`); opened from the
  camera it stands above it (`Lightbox` `zIndex` 220) and Escape closes the
  photo, not the camera.
- Nothing new on the server: the daily item already carries both sets' photo
  ids (`setup`, `setup_dirty` — `equipment_clean_day._items`), and the person
  may read them (`equipment_setup.may_read` — whoever may read the machine's
  day). `pages/equipmentClean/parts.jsx` `Examples`.

### The sets in the machine's window on «Uskunalar» (2026-12-28)

The operator, on the window a row of /equipment opens: «History and Accepted
Photos should be also visible and editable in there». So a machine's two sets
are also a TAB of that window («Qabul qilingan rasmlar»,
`pages/EquipmentPhotos.jsx`): the same answer (`GET /api/equipment-clean/setup`
under `setupState.KEY`, so both readers share one cache), the same body and
form (`SetPanel`, now in `equipmentClean/SetupSet.jsx`; the states in
`setupState.js`), side by side instead of toggled. Nothing changed on the
server or in who may: the tab is drawn for `equipment.setup` and the admins,
and a set is replaced by sending a new one, never removed. «Sozlash» itself and
the DMs' `?tab=setup&m=<id>` are as they were. Record: `docs/equipment.md`,
«The machine's window».

## A photo that does not show the equipment is never accepted (2026-12-25)

The operator, with a round whose third frame was a grey blur: «there was some
blurry images which were accepted. If the equipment is not visible do not
accept it.»

**Why they passed.** The model was asked ONE `checkable` for the whole
sending and told to judge the photos together («a part that no photo shows is
simply not judged»), so two sharp photos carried a third that showed nothing:
the round read «clean» on what the two showed.

**The rule now** (`services/equipment_clean.py`):

- The model looks at each photo ON ITS OWN and lists, by number, every one the
  equipment cannot be seen in (`discard`, a schema key between `checkable` and
  `equipment`) — so blurred, dark or covered that the equipment and its parts
  cannot be made out, or with no equipment in the frame at all (a stray shot
  of a wall or the floor among the three). A photo is NOT listed for being a
  little soft, for showing the whole machine from a distance (the page's own
  shooting rule asks for exactly that) or for showing one side or one part:
  the bar is the operator's «not visible», not «not perfect». A sending where
  nothing is close or lit enough to grade is still the set-level `checkable`.
- The platform decides: **one listed photo makes the sending `unreadable`**
  (`verdict`, `clean_discard`) — status «unclear», take the photos again; the
  page's and the bot's «unclear» words already say so, and the model's reason
  names the photo first.
- Dirt seen in the other photos still reads «dirty» (flags `unreadable` +
  `dirty`), so neither setup set registers a blur as the machine's reference
  (`setup_ok`), the unclean one included.
- An answer stored before the question was asked lists none and is judged as
  it was. **Nothing is re-read**: a round already accepted stays accepted — the
  stored verdict keeps neither the model's raw answer nor `checkable`.

**A blurred sending is a request to retake, not a failed try** (the same
day, the operator: «If image is blurry don't just reject it, ask them to
retake»). `equipment_clean_rounds.retake` — status «unclear» with flag
`unreadable` — is skipped by `first_try` like a sending the AI could not read
at all (`ai_failed`): the round's first try is the RETAKE.

- By status, not the flag alone: dirt seen beside a blurred frame is «dirty»
  and fails; another machine (`other_machine`) or no equipment (`off_topic`)
  is still a failed first try.
- The retake is timed by when IT was sent — a blur does not hold the window
  (it would buy time to clean), so a retake after the window is `late`.
- Never retaken, the round is `missed` at its window's (or day's) end —
  `result_of`'s `tried` is now «a sending carried `ai_failed`», no longer «any
  sending»; a blur is never a way out of a round.
- The page and the bot already asked for the retake («Noaniq», the AI's
  reason naming the photo); their hint no longer says «closer» — a blur is as
  often too close — but «so that the equipment is clearly seen, in good light».
- Rounds of a day not yet settled re-score on the next pass; settled days keep
  their «unclear».

How the production model draws the line was NOT measured from here — the bench
(«Uskuna tozaligi — sinov», «Bitta uskuna», two sharp photos and a blurred
one) is where it is tried.
