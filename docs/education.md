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

## «Materiallar» — moved here from «Nomzodlarni baholash» (2026-12-07)

The operator: «The materials tab that we have in Assessment Grading page
should be moved to Education». The table of files and links people prepare
from (built 2026-11-21 as the fourth tab of `/assessment` — its whole record,
uploads in pieces, links, sending through the bot, is `docs/laboratory.md`
«Materiallar») is now a VIEW of «Ta'lim».

- **Where**: the fourth segment of the managers' toggle — «Faol · Arxiv ·
  Hisobot · Materiallar» (`education.view.materials`). Only a manager of the
  lessons sees it (`can_manage`); a remembered «materials» outliving that
  grant falls back to «Faol», as «Hisobot» does (`MANAGER_VIEWS` in
  `pages/Education.jsx`). On this view the grid's search, label filter and
  count step aside (the table carries its own), and so does «Yangi dars»:
  the table's «Material qo'shish» is the view's one primary action.
- **The component** is `components/education/MaterialList.jsx` (moved whole,
  `git mv`); its words stay in `pages/assessmentText.js` beside the five
  departments a material is filed under, and its department filter keeps its
  remembered key (`assessment_mat_dept`).
- **The door and who holds it moved; the data did not.** The endpoints are
  `routers/education_materials.py` at `/api/education/materials` (the same
  nine: list, upload, `parts`, `complete`, `link`, edit, delete, `file`,
  `send`), guarded by `require_page("education")` + `page_admin(…,
  "education")` — so the managers of the lessons hold it and it is grantable
  through «education — admin». Whoever held only «assessment — admin» no
  longer reaches it. The rows, tables (`assessment_materials`,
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
- **Still not built**: a view of the materials for the people who LEARN —
  the list is the managers' alone, and a material still reaches anybody else
  through «Telegramga yuborish» → forward, as the table's footer says.
