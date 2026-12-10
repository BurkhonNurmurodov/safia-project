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
  `admin_only`). **A material has no audience of its own**, unlike a lesson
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
- **«НАССР на русско-узбекском» opens the same guide** (2026-12-10). The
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
- **A new guide**: a folder under `frontend/src/guides/` (its `guide.html`,
  pictures and an `index.js` calling `withPictures` from `guides/srcdoc.js`),
  a row in `GUIDES`, and a link material pointing at
  `/education/guide/<slug>` (by hand, or a `_point_material_at_guide`
  one-shot).
