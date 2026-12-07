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
