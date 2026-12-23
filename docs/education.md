# «Ta'lim» — video lessons

The module's own rules (audience = profiles, reads scoped server-side, the
embed rebuilt on read, watch coverage) are written where they live: the
docstring of `backend/app/routers/education.py`, `models.EducationLesson` and
its neighbours, and `services/education_progress.py`. This file records the
features added on top.

## Lesson labels («Yorliq», 2026-11-24)

The operator: «I have to be able to choose the label for videos — SAP-related
videos get SAP, IMS-related ones IMS, and so on.»

- **One label per lesson**, free text, optional — `education_lessons.label`
  (VARCHAR 60, NULL = no label; `startup.add_education_label`, `run`). A
  lesson with no label is an ordinary state, and every lesson published
  before this has none.
- **There is no table of labels.** The set is READ off the lessons
  (`lessonLabels` in `utils/lessonLabels.js`; the chip and the picker are
  `components/education/LessonLabel.jsx`): a label exists
  while some lesson carries it and is gone with the last one. Nothing to
  create, rename or delete separately.
- **One spelling per label.** A typed label matching an existing one up to
  case is stored in the existing spelling (`routers/education._clean_label`,
  the picker does the same), so «sap» never becomes a second «SAP». The lesson
  being edited is left out of that match, so the ONLY lesson carrying a label
  can still re-case it.
- **The form** (`LessonWizard`, step «Dars») has a «Yorliq» field under the
  title: `StyledSelect` with search — «Yorliqsiz», every label in use
  (archived lessons' included), and a ««X» yorlig'ini qo'shish» row when the
  search text names no label. `createLabel` returning `null` hides that row —
  a prop behaviour `StyledSelect` gained for this.
- **An edit that sends no `label` leaves it alone** (`model_fields_set`): a
  tab opened before labels existed would otherwise wipe the label on every
  save. The current form always sends it; `""` clears it.
- **The grid** shows the label as a neutral chip above the title (a NAME, not
  a status — no traffic light, no gold), the lesson page above its heading,
  and the search matches it. The toolbar carries a `FilterPanel` with ONE
  section, «Yorliq»: «Barcha yorliqlar», the labels of the OPEN tab, and
  «Yorliqsiz» when some lesson there has none. The section is absent while no
  lesson of the tab carries a label, and a remembered pick the tab no longer
  offers is dropped (`education_label` in `usePersistentState`).
- Every viewer is served the label (`_lesson_json` `label`), like the title;
  the «Hisobot» payload carries it per lesson too.

## «Materiallar» — moved here from «Nomzodlarni baholash», read by learners (2026-12-07)

The operator: «The materials tab that we have in Assessment Grading page
should be moved to Education». The table of files and links people prepare
from (built 2026-11-21 as the fourth tab of `/assessment` — its whole record,
uploads in pieces, links, sending through the bot, is `docs/laboratory.md`
«Materiallar») is now a VIEW of «Ta'lim».

- **Where**: the fourth segment of the managers' toggle — «Faol · Arxiv ·
  Hisobot · Materiallar» (`education.view.materials`); a LEARNER's toggle is
  «Darslar · Materiallar» (`education.view.lessons`, see «Learners read it»
  below). The toggle is drawn once the lessons' answer has said who is
  reading, so a manager never sees two tabs grow into four.
- **ONE toolbar for both tabs** (the operator, the same day: «search button &
  label and search button & department should be one for both tabs»): the
  page's toolbar row — search box, filter, toggle — serves whichever tab is
  open; the materials table has no toolbar of its own. The search box is ONE
  box with ONE text (`education_q`): it stays when the tab changes and
  searches the open list — materials by title, file name, link
  and note; only its placeholder says which. The filter sits in the same
  place: «Yorliq» on the lessons (drawn once a lesson carries a label),
  «Bo'lim» on «Materiallar» (its section from `useMaterialFilters`, kept
  under `assessment_mat_dept`). The lessons' count steps aside on
  «Materiallar» (the table's head counts), and the header's primary button
  turns into «Material qo'shish» there — managers only, as «Yangi dars» is.
  `MaterialList` is CONTROLLED: `q`, `dept`, `adding` / `onAdding` come from
  the page.
- **The component** is `components/education/MaterialList.jsx` (moved whole,
  `git mv`); its words stay in `pages/assessmentText.js` beside the five
  departments a material is filed under.
- **The door and who holds it moved; the data did not.** The endpoints are
  `routers/education_materials.py` at `/api/education/materials` (the same
  nine: list, upload, `parts`, `complete`, `link`, edit, delete, `file`,
  `send`), guarded by `require_page("education")`; the six WRITES add
  `page_admin(…, "education")` — the managers of the lessons, grantable
  through «education — admin». Whoever held only «assessment — admin» no
  longer adds, edits or deletes. The rows, tables (`assessment_materials`,
  `assessment_material_parts`), stored files and their rules
  (`services/assessment.py`: departments, limits, titles, links) are
  untouched — every material uploaded before is listed as it was.
  `/api/assessment/materials` is gone (a tab still open on the old
  «Materiallar» tab fails until it reloads — the only bundle that breaks is
  the one showing what moved, so a MINOR, v4.790.0).
- **The Jurnal** files the acts as `education.material_added` / `_edited` /
  `_deleted` / `_sent` («training», worded in all four languages); a row
  written before the move keeps its `assessment.material_*` action and
  wording. One piece of a big upload is still skipped
  (`/api/education/materials/parts`). Pinned by
  `tests/test_education_materials.py` (renamed from
  `test_assessment_materials.py`).
- «Nomzodlarni baholash» keeps three tabs (`ADMIN_TABS` in
  `pages/Assessment.jsx`): a remembered «materials» lands on the sittings.
- **Learners read it** (the same day, the operator: «yes learners should
  see»). Everybody who may open «Ta'lim» is served the three READS — the
  list, the file (`GET …/{id}/file`) and «Telegramga yuborish», which puts it
  into the reader's OWN chat with the bot and nobody else's. Adding (a file,
  its pieces, a link), editing and deleting stay the managers' (403
  `admin_only`). (Since 2026-12-22 a material HAS an audience — «A material's
  audience» below.) **A material had no audience of its own**, unlike a lesson
  (a lesson is addressed to profiles — `routers/education.py`'s docstring): every
  material is every reader's, so nothing uploaded there may be meant for
  managers' eyes only. `MaterialList`'s `canManage` (the page's `can_manage`,
  the server's own rule) adds «Material qo'shish», «Tahrirlash» and
  «O'chirish»; a learner's ⋮ holds «Ochish / nusxalash» for a link,
  «Yuklab olish» in a browser and «Telegramga yuborish». The footer says who
  sees the list (managers: «everybody who opens «Ta'lim»», `matHow`) or how a
  title opens (learners, `matHowLearner`); a learner's empty table says
  materials appear once added (`matEmptyLearner`), with no button. A learner's
  remembered view is «materials» or «Darslar» — an «archived» / «report»
  left from an old grant lands on «Darslar». A learner's send is filed in
  the Jurnal like a manager's (`education.material_sent`); a download, like
  every read, is not. Pinned by
  `test_learners_read_and_only_managers_write`.

## Guides — a designed handbook as a page of «Ta'lim» (2026-12-09)

The operator, sending the safety handbook as a zip (one `index.html` + seven
pictures): «Mehnat muhofazasi va texnik xavfsizlik bosilganda shu sahifa
sifatida ishlasin, bunda IMSdagi kabi 4 til bor, faqat light mode dark modeni
taxla uzing» — read as: both themes, following the IMS's. The material of that name on «Materiallar» now opens the
handbook INSIDE the app, in the IMS's language and theme.

- **Where**: `/education/guide/:slug` (`pages/EducationGuide.jsx`, page key
  `education` — whoever reads «Ta'lim»). The guides are `GUIDES` in
  `frontend/src/guides/index.js` (slug → title in the four UI languages +
  `load`); the first is `mehnat-muhofazasi`. An unknown slug is a 404 screen
  with the way back to «Ta'lim».
- **It opens FULL SCREEN, at once** (the operator, the same day, on the first
  version drawn inside the app's sidebar and header: «link bosilganda sahifa
  to'liq ekran ochilsin birdaniga»). The page draws NO `Layout`: the frame is
  a `fixed inset-0` box over the whole window, padded by the safe areas
  (`--tg-safe-*` — Telegram's buttons, a phone's home bar) on the guide's own
  ground. Not the browser's Fullscreen API — the window, not the monitor. The
  frame scrolls itself, so the guide's sticky header, its scroll animations
  and the extinguisher player work as designed. Without `Layout` the page
  pings the activity register itself (`useActivityPing`). The 404 and the
  «could not open» screens keep `Layout`.
- **The way back**: the guide's header gets a ← button (first, before the
  logo; shown only inside the IMS — `html[data-framed]`, set before the first
  paint; labelled in the four languages), Escape (inside the frame or out —
  not while a dialog is open), and Telegram's own Back button (shown while the
  guide is open, hidden on leaving). All three post / call the same `close`:
  back to the page the guide was opened from (`navigate(-1)`), or to
  «Ta'lim» when the guide was the first page of the visit (a link from
  outside). Below 370px wide the guide's logo makes room for the ← button.
- **The frame is `srcdoc`, never a URL.** The document (`guides/<slug>/
  guide.html`) travels in a JS chunk (`?raw`) with its pictures as hashed
  `/assets` files (`guides/<slug>/index.js` rewrites `img/x.jpg` and fills the
  `IMG` map the script reads computed paths from). A separate `.html` would
  open the IMS inside the frame in the Android app, which serves no HTML page
  but `index.html` (`docs/android.md`). A srcdoc frame is same-origin and
  carries the page's CSP — inline script and Google Fonts are already allowed,
  so the CSP did not change (checked under the production header).
- **ONE language and ONE theme — the IMS's.** The guide reads the IMS's
  `localStorage` «lang» / «theme» before it paints, then the page posts
  `{source: "ims", lang, theme}` into it on load and on every change. The
  guide's own pill (Oʻz · Ўз · Ру · En = uz · uz_cyrl · ru · en) and its new
  sun / moon button post `{source: "safia-guide", lang | theme}` back, and the
  page makes it the IMS's (`setLang` — saved to the profile like the header's
  switch; `toggle`). Messages are taken only from the frame's own window.
- **Light mode is the dark design's twin** (`[data-theme=light]` in the
  guide's stylesheet): white ground, navy ink, a deeper Safia pink `#BE2B67`
  so pink words still read on white and on the cards (AA); the pink cards and
  the extinguisher figure keep their light-pink ground in both themes.
  **The light ground is the IMS's cream, not white (2026-12-18** — the
  operator, with a screenshot of the guide cards on «Materiallar»: «bu
  saytlarni oq fonini urniga umumiy IMSdagi kabi och rangli background qo'yib
  ber»): in EVERY guide `--bg` is `#FAF8F5` (the IMS's light `--bg-base`) and
  `--bg2`, the alternate sections, `#F7F3ED` — a step deeper, as the IMS's
  `--bg-inner` `#F5F1EA` would be, but the darkest cream on which the light
  amber `#A35F00` still holds 4.5:1. Everything painted `var(--bg)` inside a
  card (result boxes, pills, chips) turned cream with it. The credits' version
  line was deepened `#6B7399` → `#636A90` (4.37 → 4.76 on the cream). The
  page's frame under the guide (`EducationGuide.jsx`) paints the same cream,
  and the light thumbnails were re-shot (dark ones untouched).
- **Links inside the frame**: a srcdoc frame resolves `#s1` against the IMS
  page's address, so a plain anchor would load the IMS into the frame — the
  guide scrolls in-page links itself, and hands a web link (the UNDP
  evacuation PDF) to the page, which opens it in the browser (Telegram's own
  opener inside Telegram — `utils/openLink.openExternal`).
- **The material**: a link material whose address is a ROUTE of this platform
  opens in the app (`utils/openLink.appPath` → `navigate`), any other address
  in the browser as before; the bot still sends the full address. The one-shot
  `startup.safety_guide_link` (`later`, once — `SAFETY_GUIDE_FLAG`) pointed
  the link material(s) titled «Mehnat muhofazasi va texnik xavfsizlik» (case
  and spaces folded) at `webapp_url` + `/education/guide/mehnat-muhofazasi`,
  and DMs the admins the address it had (none matched → it says so, and
  «Tahrirlash» sets it by hand).
- **The second guide — «Yacheyka tashkil qilish bo'yicha o'quv qo'llanma»**
  (`yacheyka-tashkil-qilish`, the same day; the operator, sending its zip:
  «buni ham qilib ber "Yacheykani Tashkil Qilish Bo'yicha O'quv Qo'llanma"
  bosilganda»). The project leaders' lean-cell handbook in four stages, with
  live calculators (takt, time study, efficiency, yamazumi), tabs, a
  checklist and an algorithm whose cards link to blocks of the page (`#p1`…:
  scrolled in the frame, the card marked). Same wiring as the first —
  full screen, ← / Escape / Telegram's Back, the IMS's language and theme,
  the Miro board handed to the IMS. Its light theme adds three tokens the
  first did not need, each EQUAL to the design's own colour in the dark
  theme, so the dark page is the zip's to the pixel: `--onL` (navy ink on the
  light-pink paper — the A3 sheets, the team board, labels on the drawings'
  stations; it was written `var(--bg)`), `--pinkT` (light pink used as WORDS
  on the dark ground → deep pink `#9C1450`), `--pinkS` (light pink used as
  SHAPES and LINES on a card → mid pink `#E48AAE`). Status green / red /
  amber are deepened in light (`#0F6B41` / `#B5102D` / `#A35F00`) and the
  drawings' near-black aisle, the operators and the trolley take lighter
  slates. Checked with a contrast pass over every text node in light mode:
  what stays under 4.5:1 is the design's own in both themes (the watermark
  numbers, the kanban column names at 4.46).
- **The material one-shots** share `startup._point_material_at_guide(flag,
  titles, path, …)`: LINK materials whose title, folded by `_fold_title`
  (case, spaces and every apostrophe spelling — ʻ ʼ ‘ ’ ` ´ → '), is one of
  `titles`. The second is `startup.cell_guide_link` (`CELL_GUIDE_FLAG`,
  titles «yacheykani / yacheyka tashkil qilish bo'yicha o'quv qo'llanma»).
  `at_most` caps how many rows one may move: more matched → nothing changes
  and the admins' report lists them, so an admin picks with «Tahrirlash».
- **The third guide — «Kundalik kaizen — liderlar uchun o'quv qo'llanma»**
  (`kundalik-kaizen`, the same day; the operator, sending its zip: «buni ham
  qilib ber " O'quv Qo'llanma" bosilganda»). The team leaders' and
  brigadirs' daily-kaizen handbook in six sections (kaizen and the leader's
  day, team meetings with tick-off checklists, deputising / gemba / kaizen
  audit, concerns and the five-level cascade by shift, indicators with the
  takt and efficiency calculators, on-the-job training with the skills
  matrix). Same wiring and the same light palette and tokens as the second
  (`--onL`, `--pinkT`, `--pinkS`, `--pinkH`); its own light touches: the
  audit's 0–5 score squares mix the DEEP pink over the card with navy digits
  up to 3 and white from 4, the «2-yo'l» / «3-yo'l» tags deepened, white ink
  on every pink fill that inherited the page's ink. Its flip cards' back face
  is the design's `.back`, so the IMS's ← button here is `.imsback` /
  `#imsback`. The material is moved by `startup.kaizen_guide_link`
  (`KAIZEN_GUIDE_FLAG`): titled «O'quv qo'llanma» (as the operator named it)
  or one of the guide's own titles, and `at_most=1` — a title that plain may
  name another handbook, so two matches change nothing and are reported.
- **The safety guide's second edition (2026-12-10)** — the operator sent a
  new zip of the first guide: «It is updated one for the one which is going
  to open when Mehnat muhofazasi va texnik xavfsizlik is clicked». It
  REPLACES `mehnat-muhofazasi` under the same slug, so the material, its
  route and the one-shot are untouched. It has seven sections (workwear,
  hygiene and medical checks, briefings, equipment, fire, first aid and
  earthquakes, work rules); two of them have no picture, and two new
  pictures came with it (`s6`, `s7`; the other seven are byte-identical). It
  is adapted the way the first edition was (the framed flag, the ← button,
  the IMS's language and theme, no `safia-lang` storage), and only two of its
  new rules needed light-theme handling: the earthquake banner `.quake` (a
  pink fill that inherited the page's ink → white) and the step words
  `.stn b` (pink words on white → `--pinkT`). The adapting script reproduces
  the first edition byte for byte from the first zip, so nothing else moved.
- **The fourth guide — «Sifat va oziq-ovqat xavfsizligi» / «Качество и
  пищевая безопасность»** (`sifat-va-oziq-ovqat-xavfsizligi`, 2026-12-10; the
  operator, sending its zip: «buni ham qilib ber "Качество и пищевая
  безопасность" bosilganda»). The quality and food-safety handbook for
  production staff on GHP, GMP and HACCP in seven sections (quality and who
  answers for it, the four hazard groups and how microbes multiply, PRP and
  personal hygiene with the hand-wash player, production and equipment with the
  pest zones and the after-repair checklist, storage and the blok-zona, 5S on
  its wheel, the seven HACCP principles and the critical control points). Same
  wiring, palette and tokens as the kaizen guide (its adapting script grew out
  of that one); its own light touches: a category's hue as words and icons
  (the hazard triangle, the 5S and HACCP wheels) is taken 45 % toward the navy
  ink, a picked segment is ringed in navy instead of white, the warning tape and
  the stickers keep their bright amber, sky blue is deepened with the status
  hues, and the pill, ring numbers and zone notes take the deeper ink on their
  pink tints. The material is moved by `startup.quality_guide_link`
  (`QUALITY_GUIDE_FLAG`): titled «Качество и пищевая безопасность» or the
  guide's title in the other three languages, `at_most=1`.
- **«НАССР на русско-узбекском» opened the same guide** (2026-12-10 → 2026-12-21;
  since 2026-12-21 it opens a guide of its own — «The sixth guide» below). The
  operator sent the quality guide's zip again, byte for byte the same, with
  «buni ham qilib ber "НАССР на русско-узбекском" bosilganda»: a second
  material for the one guide, no second copy of it. `startup.haccp_guide_link`
  (`HACCP_GUIDE_FLAG`) points that material at
  `/education/guide/sifat-va-oziq-ovqat-xavfsizligi` and uses two options
  `_point_material_at_guide` gained for it:
  - `lookalikes` reads Cyrillic letters drawn like Latin ones as Latin
    (`_LOOKALIKES`), so «НАССР» typed in Cyrillic and «HACCP» in Latin are one
    title;
  - `files` takes a FILE material of that title too. It gets the guide's
    address, which every reader of a material follows before its file (the
    list opens it, the bot sends it). The file is not deleted: `file_id` and
    the archive copy stay, and the admins' report names the file
    («fayl «…»»).

  `at_most=1`, as for the kaizen and quality guides.
- **The fifth guide — «HR: jamoa va kommunikatsiya»** (`hr-jamoa-va-kommunikatsiya`,
  2026-12-14; the operator, sending its zip: «Shu saytni ham joylab ber, HRniki
  bu»). HR's handbook for staff and managers in four sections (Safia's culture —
  mission, values, corporate principles; motivation and KPI with the plan
  slider and SMART; the employee's road — onboarding, the succession switch,
  turnover's cost; communication — the loop, feedback, conflicts). It comes with
  its OWN «Mualliflar» credits (in the footer, the designer's `.crd`, and a
  byline under the hero) — kept as designed; its content authors and expert
  review are HR's own since the same day (see «Every guide's credits»). Same wiring, palette and tokens as
  the quality guide (its adapting script grew out of that one); its own light
  touches: the KPI slider's plan mark is navy, the pink labels on the cards
  (`.tdf small`, `.mp small`) and the pill take the deeper ink, the credits'
  version line `#6B7399`. What stays under 4.5:1 in light is the design's own
  in both themes (the watermark numbers `.pn`).
  **No material was named**, so `startup.hr_guide_link` (`HR_GUIDE_FLAG`)
  points a link material titled like the guide (its four languages, or
  «HR (jamoa va kommunikatsiya)» and similar spellings) at it, `at_most=1`, and
  when none exists ADDS one — «HR: jamoa va kommunikatsiya» in the HR
  department, no author (`_point_material_at_guide`'s new `create`).
  **Enriched on 2026-12-17 around HR's attestation** (the operator, with the
  document «HR бўйича аттестация»: «HR qo'llanmasini ham shu savollar bo'yicha
  yanada boyit»): each of its six questions has a block of the guide that
  teaches its answer, in all four languages — «Safia Coins — geymifikatsiya»
  (`#coins`, section 2: its three aims, what it is not), «Ustoz-shogird»
  (`#ustoz`, section 3: who a mentor is — the school's certificate — and four
  duties), «Attestatsiya va ish haqini oshirish» (`#att`, section 3: who is
  sent — officially hired, medically checked — and a timeline 1 oy · 6 oy ·
  1–4 yil through Safia Learn), and in section 4 «Xodim sizni tanqid
  qilganda» (`#tanqid`, three steps), «Inklyuziya xodimlari bilan muloqot»
  (`#inkl`) and «Xodim qiynalayotganda» (`#yordam`); every block ends with the
  wrong answers as «what we do not do». A fifth section **«O'zingizni
  tekshiring»** (`#s5`, nav «Test») asks the six in the document's words:
  the options are SHOWN shuffled (the document keys every question «А», so
  the right one would always be first); a pick locks the question, marks
  right / wrong, shows why and links «Batafsil» to its block; a score
  «To'g'ri javoblar: n / 6» and «Qaytadan». Nothing is stored. The source of
  the texts is the same as the bank's (`docs/laboratory.md`, «On 2026-12-17
  HR got six more»). The thumbnails were re-shot (the nav grew «Test»).
  **Second edition on 2026-12-18 — the designer's own** (the operator, sending
  «…Safiasayt2.zip»: «HR qo'llanma saytini yangilaver shu bo'yicha, faqat
  hozirgi mualliflar qismiga tiyinma»). The designer taught the same six
  topics in blocks of their own, with three new pictures (`coins.jpg`,
  `ustoz.jpg`, `attest.jpg`): «Safia Coins» (section 2), «Ustoz-shogird
  tizimi» and «Ish haqini oshirish attestatsiyasi» with its service-length
  line (section 3), «Qiyin vaziyatlarda rahbar» — the conflict steps of the
  first edition become one of THREE tabs beside «criticised» and «struggling»
  — and «Inklyuziya xodimlari bilan muloqot» (section 4); the hero, the
  section heads and «Ustoz (nastavnik)» on the onboarding road were reworded
  to match. So **our 12-17 blocks are gone** and the guide is the designer's
  file, adapted as the first time (built as a three-way merge: first zip →
  second zip over the shipped adaptation). **Kept as they were, on the
  operator's word: the credits** (`cr` — the designer's file carries the
  first edition's, untouched). **The self-check «O'zingizni tekshiring» is
  GONE** (`#s5`, nav «Test», `qz`): it is not in the designer's file; kept
  for one deploy (v4.927.0, its «Batafsil» re-pointed at the designer's
  blocks), then removed the same day on the operator's word («Testni olib
  tashla»). So the guide is now the designer's file with nothing of ours in
  its content: the IMS wiring, the light theme and the credits only. One
  light touch is new: the mentor block's pink strip «Shogird mustaqil
  ishlaydi» (`.ust-f`) is white on pink in both themes. Thumbnails re-shot
  (the hero's line changed, the nav lost «Test»). The six questions still
  live in the HR assessment bank (`docs/laboratory.md`) — only the guide's
  copy of them went.
- **The sixth guide — «HACCP: sifat va oziq-ovqat xavfsizligi»**
  (`haccp-sifat-va-oziq-ovqat-xavfsizligi`, 2026-12-21; the operator, sending
  «HACCP__sifat_va_oziq-ovqat_xavfsizligi.zip»: «HACCPga manashuni qo'y»). The
  designer's HACCP handbook in six sections (quality — its indicators, factors,
  who answers for it and the cost of brak; food safety — the 200+ diseases and
  the three hazards; what HACCP is — PRP and the wheel of seven principles;
  principles 1–3 — hazard analysis, the risk matrix, critical limits with the
  gauge; principles 4–7 — monitoring, the norm / deviation flow, verification,
  the two paper journals; CCPs at work — the decision tree and the baking case
  «KKT 1»). **It is the guide «НАССР на русско-узбекском» opens now**:
  `startup.haccp_own_guide_link` (`HACCP_OWN_GUIDE_FLAG`) moves that material
  from the quality guide to this one — the same title in either alphabet
  (`lookalikes`) or this guide's own in any language, a file material too
  (`files`), `at_most=1`, and when none exists ADDS one in the quality
  department `okk` (`create`). The admins' report names the address it left
  (the quality guide's). **The same day it took the guide's name** (the operator, on the
  card still titled «НАССР на русско-узбекском»: «nomini ham to'g'irlab
  yubor»): `startup.haccp_material_rename` (`HACCP_RENAME_FLAG`, after the
  step above and waiting for its flag) renames a material whose address IS
  this guide's and whose title is still the old one (either alphabet) to
  «HACCP: sifat va oziq-ovqat xavfsizligi» — the guide's own Uzbek title, as
  HR's material carries HR's; a name an admin gave it since is left alone. **«Качество и пищевая безопасность» keeps the quality
  guide** — two materials, two guides. **Credits**: the designer's file
  carries the «Mualliflar» block already (`cr` in `D`, as HR's), with Kaizen's
  rows; its two rows were set to the quality department's, as the quality
  guide's («Sifat nazorati boʻlimi mutaxassislari» · «Soy Tatyana
  Vilgelmovna», in the four languages), and the English name of the second
  idea-author follows the IMS spelling («Ruziyev Turghun Mukhtor ughli»). Same
  wiring, tokens and cream light ground as the quality and HR guides (its
  adapting script grew out of the quality guide's); its own light touches: the
  hazard cards' titles and icons and the wheel's words take their hue 45 %
  toward the navy ink, a picked wheel segment and matrix square are ringed in
  navy, the risk matrix's squares are a deeper green / red under white
  figures, the cost bar's parts white on a deeper red that still grows part by
  part (the «no brak» bar stays green), the critical limit's verdict strip a
  clear mint / rose, the corrective-action numbers and the norm / deviation
  words the deeper status inks, the decision tree's small labels navy-grey.
  Pink fills carry white words in both themes (the slogan, the 200+ card, the
  risk circle, the verdict strip, the CCP step). What stays under 4.5:1 in
  light is the design's own in both themes: the watermark numbers (`.pn`,
  `.wn`) and the paper journal's row numbers (`.pf td`). Checked in 4
  languages × both themes at 1280 / 820 / 390 / 360: no errors, every picture,
  every reveal, no sideways scroll, every control pressed once.
- **A new guide**: a folder under `frontend/src/guides/` (its `guide.html`,
  pictures and an `index.js` calling `withPictures` from `guides/srcdoc.js`),
  a row in `GUIDES`, its thumbnails (`node frontend/tools/guides/thumbs.cjs
  <slug>` — see «A guide is a card» below), and a link material pointing at
  `/education/guide/<slug>` (by hand, or a `_point_material_at_guide`
  one-shot).

## «Materiallar» — admins and top-managers only; a guide is a card (2026-12-10)

(Since 2026-12-22 an admin picks each material's readers; the page key below
is what a material nobody was picked for still follows, and a guide's route no
longer asks it — «A material's audience» below.)

Two asks the same day, with a screenshot of the table of five guide links:
«bular kak pdfday turmasligi kerak endi, saytni previewsi yoki hero qismi
thumbnailday turishi, va pastida title va boshqa ma'lumotlari videonikiday
turishi kerak» and «turn off the access for materials for everyone except
admins and top management».

- **Who reads it — the page key `education-materials`** («Ta'lim —
  materiallar» on the Access tab, `permissions.DEFAULT_PAGE_ACCESS` =
  `["top-manager"]`; admins always). A key of its own rather than a role
  check, so it is opened to another role on the Access tab or to one person
  by a grant like every page; it shares the route `/education` and is never a
  landing page (`noLanding`). **Every** endpoint of
  `routers/education_materials.py` asks it (`MATERIALS_PAGE`) — the list, the
  file and «send it to me» as before, the writes still `page_admin(…,
  "education")` on top. The materials' managers hold it through
  `page.admin.education`, which opens `education-materials` beside its own
  page (`capabilities.ADMIN_PAGE_ALSO_OPENS`). «Ta'lim» itself is unchanged
  — everybody's, the lessons addressed per profile.
- **The guides follow it**: `/education/guide/:slug` is
  `RequirePage page="education-materials"` in `App.jsx`, so a guide link sent
  to a leader opens onto no-access (browser-side only: a guide is a static
  chunk, there is no data behind it).
- **The page asks the server**: `GET /api/education/lessons` sends
  `can_materials` (`education._sees_materials` — the guard's own rule), and
  «Ta'lim» draws «Materiallar» only on it. A reader without it has the lessons
  alone and NO toggle (one tab switches nothing). A remembered «Materiallar»
  waits on its cards' skeleton until the answer comes, then stands or falls
  back to the lessons. The footer now says who sees the list (`matHow`:
  admins, top-managers and those given access).
- **A guide is a card** (`GuideCard` in `MaterialList.jsx`): a link material
  whose address is a guide's route (`guides.guideSlugOf(appPath(url))`) is
  drawn like a lesson — in the lessons' grid, ABOVE the table — and the table
  keeps the files and every other link (it is not drawn when nothing is left
  for it; its footer note then stands alone under the cards). The card:
  the guide's first screen as its picture with «Qo'llanma» on it where a lesson
  names its video host; under it the department chip, the MATERIAL's own title
  (two materials may open one guide — «Качество и пищевая безопасность» and
  «НАССР на русско-узбекском»), who added it and when, its note; the row's
  ⋮ beside the title. The whole card is the target (`edu-stretch`, a real
  `Link`), as on `LessonCard`. Search, «Bo'lim» and the sort cover both.
- **The picture is the guide itself**, photographed: its hero screen in each
  UI language and both themes, `guides/<slug>/thumbs/<lang>-<theme>.webp`
  (768×432, ~20 KB each), found by `import.meta.glob` in `guides/index.js`
  (`guideThumb(slug, lang, theme)` — the reader's pair, else Russian, else
  any). Made by **`node frontend/tools/guides/thumbs.cjs [slug …]`**
  (Playwright): the guide served from disk with the IMS's «lang» / «theme» in
  localStorage, unframed (its own logo shows, as a link preview would), shot
  at 1152×648 — wide enough that no guide's header menu wraps in Russian —
  scaled and encoded to WebP in the page. Re-run it when a guide changes.

## Every guide's credits «Mualliflar» (2026-12-14)

The operator asked for a film-titles «Mualliflar» section at the very end of
a guide's page, before the footer: «Veb-sahifa oxiriga "Mualliflar" (kino
titrlariga o'xshash) bo'limini yasab ber» — framework-free HTML + CSS to a
spec of their own (colours, fonts, sizes, a phone layout, `id="crd"`, the
mascot `img/crd.jpg`, a byline under the hero's title). It went into
`kundalik-kaizen` — its content authors are «Kaizen bo'limi mutaxassislari».

- **One block in `guide.html`**: its CSS (`.crd*`, own tokens, the `dt` / `dd`
  margin / padding / border reset, its own float keyframes, the phone
  ≤ 560px one-column layout, `prefers-reduced-motion`), the texts `CRD_T` in
  the guide's four languages (joined onto `D` as `t.crd`; names in Cyrillic
  for Ўз / Ру, the IMS's English spelling for En), and `CRD(c)` — the LAST
  section of `<main>`, so the footer follows it. Its fade-up is the page's
  own reveal (`data-go` → `.go` from `init()`'s observer).
- **Dark = the spec's exact colours** (they are the guide's dark tokens,
  `#0D1330` / white / `#F2679A` / `#B3BADB` / `#2E3A6E`; the version line
  `#7F88B5`); **light = the guide's light palette** (version line `#6B7399`,
  AA on white), so the page does not turn dark at its end.
- The section's own bottom line replaces the footer's top line
  (`#main:has(> .crd:last-child) + .foot`), so there is ONE line.
- **The byline** `BYL` — «Tayyorladi: SAFIA Ishlab chiqarish bo'limi ·
  Mualliflar ↓», a link to `#crd` — sits under the hero's lead (in-page links
  scroll inside the frame), so the guide's thumbnails were re-shot.
- **The mascot** is the operator's 1500×2000 picture made 4:5 like the
  guide's others (720×900): the backdrop's edge columns stretched 50px a side,
  nothing of the figure cropped.
- **Then on every guide** (the same day, the operator: «Qolgan saytlarga ham
  qo'yilsin, bir xil bo'ladi faqat ayrimlarida quyidagilar o'zgaradi»): the
  SAME block, byline and mascot copied into `mehnat-muhofazasi`,
  `yacheyka-tashkil-qilish` and `sifat-va-oziq-ovqat-xavfsizligi` (each
  `img/crd.jpg` is the Kaizen one; the safety guide, which has no `J`, gets
  its own one-line `J` with the block). The rows are Kaizen's except two, by
  the operator's list:

  | guide | Mazmun mualliflari | Ekspert koʻrigi |
  |---|---|---|
  | Kaizen, Yacheyka | Kaizen boʻlimi mutaxassislari | Xusanov Azimjon Davron oʻgʻli |
  | Mehnat muhofazasi | Mehnatni muhofaza qilish, texnika va yongʻin xavfsizligi boʻlimi mutaxassislari | Shamsiyev Eldar Daniyarovich |
  | HR | HR boʻlimi mutaxassislari | Narzullayeva Nargiza Rustamovna |
  | Sifat; and from 2026-12-21 HACCP («НАССР на русско-узбекском»'s own guide, set in its designer's `cr`) | Sifat nazorati boʻlimi mutaxassislari | Soy Tatyana Vilgelmovna |

  Names were sent in capitals and are written like the other rows (Surname
  Name Patronymic, Cyrillic in Ўз / Ру). **HR keeps its designer's own
  credits** (`t.cr` in `D`, drawn in the footer) — only these two rows
  changed, and its English names now follow the IMS spelling like the others.
  The three guides' thumbnails were re-shot (the byline is on the hero); HR's
  hero did not change.

## The kaizen and cell guides no longer repeat each other (2026-12-21)

The operator: «remove duplicate data». `kundalik-kaizen` and
`yacheyka-tashkil-qilish` carried five blocks almost word for word in every
language (takt 97 %, efficiency 91 %, the express survey 86 %, muda 67 %, the
graph-process 61 %). Each now lives in ONE guide and is simply GONE from the
other — no card, no link between the guides. The other guides share no
wording and were left alone (the safety ↔ quality guides cover the same
topics in different text).

- **Where each block lives**: muda (`f1`), the graph-process (`k1`, the fuller
  one, with its diagram), takt (`l1`, with its calculator) and efficiency
  (`f2`, table + formula + calculator) in **yacheyka**; the express survey in
  **kaizen** (`i6` «every week»). Removed whole, data and template line, in
  all four languages: kaizen's `f1` `d5` `e5` `g5` and yacheyka's `e4`.
- Kaizen's seconds unit for the balancing bars (it was read off
  `e5.rows[0][1]`) is `c5.s`, same value. Kaizen's section 5 header no longer
  lists «Формула эффективности» (its fourth item); every other section list
  names only blocks still there.
- **First the duplicates were CARDS** (v4.953.0, the same morning: the removed
  block's heading, the other guide's title and a button opening it at the
  block — `{guide, at, from}` / `{go}` between the guide and
  `EducationGuide.jsx`). The operator, on seeing one: «dont leave repeated data
  as card, just remove from one guide» — the cards, their texts (`xg`), their
  CSS, the guide-to-guide messages and the page's hash handling were all taken
  out again (v4.959.0). The kept blocks keep their ids (`muda`, `graph`,
  `takt`, `efficiency`, `survey`) as plain anchors.
- **The 8th muda reads the same in every language** (the operator, the same
  turn: «make the 8th muda say unused human potential in uz too»): yacheyka's
  `f1.m[7]` was «Odamlarning qiziqmasligi» (disinterest) in uz and Ўз — now
  «Odamlarning foydalanilmagan salohiyati» / «Одамларнинг фойдаланилмаган
  салоҳияти», like ru «Незадействованный потенциал людей» and en «Unused human
  potential».

## A guide's feedback — stars and remarks at its end (2026-12-21)

The operator: «at the end of each guide website, we should let readers to
leave feedback if they wanna suggest or saw some errors, and rating out of 5
star».

- **ONE block for every guide**, never copied into a `guide.html`:
  `frontend/src/guides/feedback.js` `withFeedback(html)` puts its style into
  `<head>`, its section between the guide's `<main>` and its footer
  (`<footer class="band foot" id="foot">` — a document without it is left as
  it was) and its script at the end of `<body>`; `pages/EducationGuide.jsx`
  applies it to the document it loads. Outside `<main>`, so a language change
  (which redraws main / nav / footer) never wipes a draft. It wears the
  guide's own tokens (`--bg2 --card --ink --mut --pink --line --hd --bd`),
  so it follows the theme by itself, and words itself in the guide's four
  languages from the same `{source: 'ims', lang}` messages (and a pick on the
  guide's own switch). A new guide gets it with nothing to do.
- **The form**: 1–5 stars (a radio group, ← → walk it; the word under them —
  «Yomon … Aʼlo»), «Nima haqida?» — Fikr / Taklif / Xato, «Fikr» (plain
  feedback, `comment`) first and picked by default, added the same day on the
  operator's «shunchaki feedback ham bera olishi kk»; each has its own
  placeholder — and a box of up to 2,000
  characters, «Yuborish». Either the stars or a text is enough («Yulduzni
  tanlang yoki fikr yozing» otherwise). A reader who rated before sees their
  stars and «Avval 4 ★ qoʻygansiz — oʻzgartirishingiz mumkin». The name goes
  with it and the form says so. Escape inside the box drops the focus — it
  never closes the guide over a draft. Opened outside the IMS (no parent) the
  section hides itself: there is nobody to send it to.
- **The frame never calls the API**: it posts `{source: 'safia-guide',
  feedback: {id, rating, kind, text, lang}}`; the page sends it with the
  reader's session and answers `fbDone: {id, ok}` on its usual message, which
  also carries `fb: {rating}` (the reader's stars, `GET …/feedback/me`). A
  reply carries the send's own `id`; no reply in 30 s reads as «Yuborilmadi».
- **Stored** (`routers/education_guides.py`, keyed by the guide's SLUG — two
  materials may open one guide): `guide_ratings` — ONE per profile per guide,
  changed in place (the profile is `identity.viewer_profile_key`, «tg:<id>»
  without one); `guide_notes` — every remark, `kind` comment · idea · error
  (none sent = comment; `KINDS` and the form's buttons are checked against
  each other by the tests), the
  language the guide was read in, `done_at` / `done_by`. A send with stars
  and text writes both; without stars the old rating stays.
- **A «Fikr» was saved as «Taklif» from v4.970.0 to v4.977.0** (fixed
  2026-12-22): the page passed on only «error» and turned every other kind
  into `idea`, so the new plain-feedback kind never reached the server as
  `comment`. Now the page passes a kind on if it is one of `FEEDBACK_KINDS`
  (`guides/feedback.js`, the form's own list), and the test holds the form's
  buttons, that list, the page's line and the server's `KINDS` together. Notes
  sent in those days stay `idea` — nothing tells a «Fikr» from a «Taklif»
  among them.
- **Who sees what**: everybody who may open the guide (page key
  `education-materials`; since 2026-12-22 the audience of the materials that
  open it) rates, writes and sees each guide's score on its
  card in «Materiallar» (`GuideScore` in `MaterialList.jsx` — «★ 4,6 (12 ta
  baho)», «Hali baho yoʻq» before anybody did; the line keeps its height while
  it loads). The REMARKS are the materials' managers' (`page.admin.education`
  — the same people who edit «Materiallar»): the card adds «· 3 ta yangi
  fikr», the line and the card's ⋮ «Baholar va fikrlar» open
  `components/education/GuideFeedbackModal.jsx` — the score with how the stars
  fall (`RankRow`, only once somebody rated), Kutmoqda / Koʻrib chiqilgan /
  Hammasi, each remark with its author's avatar, their own stars, Fikr /
  Taklif / Xato, the language read in, «Koʻrib chiqildi» (⋮: back to waiting, delete).
- **Endpoints**: `GET /api/education/guides/{slug}/feedback/me`, `POST
  …/{slug}/feedback` (`rating`, `kind`, `text`, `lang`), `GET
  …/feedback/summary` (`{guides: {slug: {avg, count[, notes, open]}},
  can_manage}`), and the managers' `GET …/{slug}/feedback`, `PUT
  …/feedback/notes/{id}` (`done`), `DELETE …/feedback/notes/{id}`.
  `tests/test_guide_feedback.py`.
- **No Telegram message** to anybody when a remark arrives — the card's
  «yangi fikr» is the only signal. Asking for one is a switch to add, not a
  change to this.

## Every video lesson takes the same feedback (2026-12-21)

The operator, the same day, on a screenshot of the «Ta'lim» grid of SAP
lessons: «SAP bo'yicha har bir videoda shunaqa rating va what about qismi
bo'lishi kerak». Built for EVERY lesson (all of them are SAP today; a lesson
with another label gets the same form).

- **The form** sits under the lesson's player and description on
  `/education/:id` (`components/education/LessonFeedback.jsx`) — the guide's
  form in the IMS's own templates: «Dars sizga foydali boʻldimi?», 1–5 stars
  (a radio group, ← → walk it, the word under them), «Nima haqida?» — Fikr /
  Taklif / Xato (`SegmentedToggle`, Fikr picked) with a placeholder of its
  own (an error asks for the video's minute), a note of up to 2,000
  characters, «Yuborish». Either is enough («Yulduzni tanlang yoki fikr
  yozing» otherwise); a viewer who rated before sees «Avval 4 ★ …» and their
  stars; the result is a toast. Its texts are `education.fb.*` in the four
  languages.
- **Who**: only somebody who may watch the lesson — the class it was given to
  (`assigned`) and its managers (`page.admin.education`, who publish lessons).
  The server applies `mark_seen`'s rule itself (`_lesson`, 403
  `not_your_lesson`).
- **Stored in the guides' two tables** under the key «lesson:<id>»
  (`education_guides.lesson_key`): a colon is no slug character, so a guide's
  doors never reach a lesson's rows and a lesson's never a guide's — each side's
  summary leaves the other out and a remark opens only through its own side's
  `…/feedback/notes/{id}` (404 otherwise). Endpoints, `lesson_router`, page key
  `education`: `GET /api/education/lessons/{id}/feedback/me`, `POST
  …/{id}/feedback`, `GET …/lessons/feedback/summary` (`{lessons: {id: {avg,
  count[, notes, open]}}, can_manage}`), the managers' `GET …/{id}/feedback`,
  `PUT` / `DELETE …/lessons/feedback/notes/{id}`.
- **The managers** see the lesson's score on its grid card and above the form
  («★ 4,0 (1 ta baho) · 3 ta yangi fikr» — `FeedbackScore`, the line the guide
  cards print, moved into `GuideFeedbackModal.jsx`), and both open «Baholar va
  fikrlar» — the guides' dialog given `lessonId` (`feedbackSource`). Viewers
  see no score on the card. The summary is re-read on every open
  (`staleTime: 0`): the device-kept copy (`offlineCache`) would otherwise show
  a count from under a minute ago.
- No Telegram message, as with the guides.

## The quality guide's HACCP section moved into the HACCP guide (2026-12-22)

The operator, on the two OKK guide cards side by side: «On the first guide
from OKK, there is part for HACCP, yet second guide from OKK is fully about
HACCP. So could you take HACCP from first one, and enrich the second one with
that, so that we are not gonna have repeated data on both». Done the way the
kaizen and cell guides were (above): the block is GONE from one guide — no
card, no link between the two.

- **Out of `sifat-va-oziq-ovqat-xavfsizligi`**: its 7th section «HACCP»
  (`a7`–`e7`: what HACCP is, the seven principles, hazard analysis, CCPs, the
  documents), in all four languages, with its template, its picture
  (`img/s7.jpg`), its nav link and hero dot, and the styles and icons only it
  used. Six sections now; the hero's badge reads «GHP · GMP · 5S», its line,
  the contents' lead («6 mavzu — sifat tushunchasidan ish joyidagi 5S
  tartibigacha») and the footer no longer promise HACCP, and the card's
  thumbnails were made again (`node frontend/tools/guides/thumbs.cjs
  sifat-va-oziq-ovqat-xavfsizligi`). **The contents' «house» keeps its HACCP
  roof over the GHP / GMP pillars** — it is the picture of where PRP stands,
  not HACCP's content — its line now spelled out («xavflar tahlili va kritik
  nazorat nuqtalari»), since «KNN» is explained nowhere in that guide now.
- **Into `haccp-sifat-va-oziq-ovqat-xavfsizligi`** — only what it did not
  already say (the seven principles, the CCP definition, its four examples
  and the four things set for each CCP were there, in fuller words):
  - section 3 «HACCP nima» — the one-sentence definition under the banner
    (`a3.p`), «HACCP tamoyillari kimlarga taalluqli»: producers, suppliers,
    distributors (`a3.whoK` / `a3.who`), and a block of its own BEFORE the
    seven principles, «Amal qilish kerak boʻlgan hujjatlar» — SanQvaN
    № 0079-24 and № 0050-23 (`c3`; «Hujjatlar» in the section's list);
  - section 4, principle 1 — «Tahlil uch qadamda»: identify hazards → assess
    the risk → control measures (`a4.flowK` / `a4.flow`), and its closing line
    «Xavflar tahlili — HACCP poydevori…» (`a4.base`);
  - section 6 — «Har bir KKT uchun HACCP ishchi guruhi albatta belgilaydi»
    (`b6.h`: the HACCP team sets them).
  The moved words are in that guide's own terms — KKT where the quality guide
  said KNN, «Анализ рисков» for principle 1 in ru.
- Both guides' feedback is keyed by slug, so each keeps its ratings and notes.
- **Still shared, left alone**: the two guides' first two sections («Sifat»,
  «Oziq-ovqat xavfsizligi») cover the same ground — quality indicators and
  factors, who answers for quality, defects; dangerous food and the hazard
  groups. The operator named HACCP only.

## A material's audience — who sees each one (2026-12-22)

The operator, on the guides' cards in «Materiallar»: «I should be able to
select to whom they are gonna be visible like we do with videos». Every
material — a guide's card, a file, a link — has an AUDIENCE of profiles, picked
with the video lessons' own tree.

- **One rule, one file: `services/material_audience.py`** (`Reader.sees`):
  - *picked* (`assessment_materials.targeted`) — exactly the profiles in
    `assessment_material_targets` see it, **a top-manager who was not picked
    included in «nobody else»**, as with a lesson. An empty list is an answer
    too: only the admins see it;
  - *nobody picked yet* — whoever holds the page key `education-materials`
    (top-managers by default). Every material was this on the day it shipped,
    so nothing changed for anybody until an admin picked;
  - the materials' managers (admins, `page.admin.education`) see every one,
    always — so the picker leaves the «Adminlar» branch out and says why;
  - a profile whose page `education-materials` an admin switched OFF on
    «Shaxsiy vakolatlar» sees none, picked or not.
- **Every read asks it**: the list is the reader's own, `…/{id}/file` and
  `…/{id}/send` refuse with `not_your_material`, and `can_materials` (does
  «Ta'lim» draw the tab at all) is `Reader.sees_any` — a leader picked for one
  file gets the tab with that one file on it.
- **A guide follows the materials that open it**: seeing ONE of them opens
  `/education/guide/<slug>`, its feedback included; a guide no material opens
  is still the page key's. So the route lost its page key: `EducationGuide`
  asks `GET /api/education/guides/access` (`hooks/useGuideAccess.js`; the
  attestation page's guide links ask it too) and says «Bu qo'llanma sizga
  ochilmagan» to anybody else. Browser-side only, as before — a guide is a
  static chunk with no data behind it.
- **Where it is picked** — ONE picker with the lessons,
  `components/education/AudiencePicker.jsx` (`useAudience`, `StepRail`; taken
  out of `LessonWizard`, which uses it now): «Material qo'shish» has two steps,
  the material and «Kimga ko'rinadi»; «Tahrirlash» has the two as views; the ⋮
  «Kimga ko'rinadi» and the count itself open the second at once. The managers
  read the count on every card («Kimga ko'rinadi: 12 ta profil», «… faqat
  adminlar»), in the table's column and on a phone's row.
- **The picker opens on the truth**: a material nobody was picked for shows
  today's readers ticked (`default_targets`, sent to managers with the list),
  and `targets` is sent only when the ticks CHANGED — saving a title leaves the
  material following the page. A body without `targets` leaves the audience
  alone; `[]` empties it.
- **Nobody is messaged** when picked — a lesson DMs its class, a material does
  not; the hint under the tree says so. Asked for or not, it is a switch to
  add, not a change to this.
- The Jurnal's row for an added / edited material carries how many profiles it
  is for, added and removed. `tests/test_education_materials.py`
  (`AudienceTest`, `GuideOfTest`), `tests/test_guide_feedback.py`.

## How many profiles opened a material (2026-12-23)

The operator, on the guides' cards: «can we also see how many profiles opened
it, like it is in Videos currently». Beside «Kimga ko'rinadi» the managers now
read an eye and the number, no word («We dont need word Opened just eye icon is
enough», the same day; the words stay on hover and for a screen reader) — on a
guide's card, in the table's own sortable column and on a phone's row
(`OpenedTag` in `MaterialList.jsx`).

- **The count is of the material's OWN audience** (`opened` in the list,
  managers only — `material_audience.opened_counts`): the profiles that see it
  AND opened it, so it never passes «Kimga ko'rinadi». An admin looking in is
  not counted, the lessons' rule. Everybody's first opening is kept, though
  (`education_material_views`, `MaterialView`), so a profile picked later counts
  with the opening it already has, and one taken out of the audience stops
  counting.
- **What an opening is**: a guide — its page showed it (`POST
  /api/education/guides/seen/{slug}`, sent by `EducationGuide` once the document
  is on screen, whatever link led there); a file — it was downloaded or the bot
  put it into the reader's chat; any other link — its address was tapped (`POST
  /api/education/materials/seen/{id}`). «Send to me» on a LINK is not an opening.
  Both `/seen/` paths are telemetry: not in the Jurnal, hidden from «Yordamchi».
- **Keyed like the feedback**: a guide by its slug (two materials opening one
  guide share its openings, each counting its own audience), anything else by
  «material:<id>» — those go when the material is deleted.
- **Counted from 23 Dec 2026** (the count's hint says so). Before it nothing
  recorded who opened a guide — the activity ping names only launcher screens.
  What could be proved was filled in once (`startup.material_views_backfill`): a
  guide somebody rated or left a remark on, a file the bot had sent.
- WHO opened it is stored but not shown — the videos' «Hisobot» is where that
  list would go. `tests/test_education_materials.py` (`AudienceTest`).

## The public link — «Ta'lim» with no sign-in (2026-12-23)

The operator: workers have no profile, «but the materials are provided there. You
need to create a link where anyone can access the education page without signing
in». `/talim/<code>` (`pages/PublicEducation.jsx`, `routers/education_public.py`,
`services/public_education.py`), drawn outside `AuthGate` and `Layout`.

- **What it shows** (his answer «Materials and videos»): EVERY material and every
  live lesson, whoever they were given to — so an audience («Kimga ko'rinadi», a
  lesson's class) narrows the app, never this page. Archived lessons are out.
  Names, audiences and feedback are not in the answer.
- **The code is the whole key**: one for the platform, unguessable, kept in
  `app_settings` (`education_public_code`). «Ochiq havola» on «Ta'lim» (its
  managers) shows it, copies it and **replaces it — the old link stops at once,
  in messages already sent too** (Jurnal: `education.public_link_replaced`). A
  wrong code is a 404, never a limit by address.
- A guide opens at `/talim/<code>/guide/<slug>` — `EducationGuide` itself, with
  no feedback form and nothing recorded; only a guide some material opens. A
  lesson at `/talim/<code>/lesson/<id>`; nothing is measured.
- The page asks search engines not to list it, and the sign-in notices
  (`PasswordNotice`, `OpenInAppPrompt`) stay off it.
