"""«Nuqsonlar» — the shared list made standard, once (2026-12-28). TEMPORARY:
the pass only. The rules it applies stay in `services/defects.py`
(`none_name`, `standard_name`, `name_key`, `merge`, `retire`) and are written
down in docs/defects.md «Real defects only, and a standard list».

The operator (2026-12-28), shown that six spellings of «no brak» («0»,
«Bbrak yuq», «Rak yuq», «brak yuq», «брак йук», «brak yo`q») were the only
defect on 1,133 of 1,573 lines and held 69 % of every typed number: «Real
defects only but do not deduct their scores for this. We'll inform them not to
do this again. Also standardize the defect categories.»

What the pass does, in one transaction:

1. **«Brak yo'q» leaves the list.** Every name that says «none»
   (`defects.none_name`) becomes ONE entry, renamed :data:`UNNAMED` and taken
   out of the list. Its rows stop standing from :data:`NONE_END` — the
   checklist day 28 December is answered as it was typed, the night of 28 → 29
   included — and NO stored number is removed: a past day's task №14 reads
   answered exactly as before, so nobody's score moves. The numbers above 0
   typed under those names are real brak whose defect was never named; they
   stay on the register under that one entry.
2. **One defect, one entry.** Names equal in the list's new fold
   (`defects.name_key` — қ typed as к, apostrophes, case) become the entry with
   the lower code; :data:`SAME` adds the rewordings one leader typed of one
   thing.
3. **One spelling.** Every name still in the list is stored in the standard
   form (`defects.standard_name`), and :data:`SPELLING` puts right what a
   transliteration cannot (к for қ, a dialect form, a Cyrillic stock word).

Delete this module with `startup.register_defects_standard` and its calls in
BOTH entrypoints once the flag is set.
"""
from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from app.models import DefectCount, DefectName, DefectRow
from app.services import defects

NONE_END = date(2026, 12, 29)          # the first day a «none» row no longer stands
UNNAMED = "Nuqson turi yozilmagan"

# Rewordings of one thing by the one leader who typed them: (the duplicate, the entry it joins).
SAME = (
    ("Остаткада бор болган", "Остаткада"),
    ("Остаткада бор", "Остаткада"),
    ("Каймокни приходи камайтилган", "Каймок приход камайтирилган"),
)

# The stored spelling → the standard one, where transliterating is not enough.
SPELLING = (
    ("соч чиккан", "Soch chiqqan"),
    ("лист кири чиккан", "List kiri chiqqan"),
    ("PAST BULGAN", "Past bo'lgan"),
    ("Guli kotta siqilgan", "Guli katta siqilgan"),
    ("Кизариб кетган", "Qizarib ketgan"),
    ("Теги тешилган", "Tagi teshilgan"),
    ("Каймок приход камайтирилган", "Qaymoq prixodi kamaytirilgan"),
    ("бисквит йук", "Biskvit yo'q"),
    ("meyordan ortiq vaznda", "Me'yordan ortiq vaznda"),
    ("meyordan ortiq", "Me'yordan ortiq"),
    ("suyuq bolgan", "Suyuq bo'lgan"),
    ("MUSS SUYUQ CHIQGAN", "Muss suyuq chiqqan"),
)


def _label(n: DefectName) -> str:
    return f"{n.code} «{n.name}»"


def apply(db: Session) -> dict:
    """The whole pass; idempotent — a second run finds nothing left to do.
    Flushes, never commits: the caller commits it with its flag."""
    out = {"none": [], "none_lines": 0, "none_counts": 0, "none_brak": 0, "unnamed": None,
           "merged": [], "renamed": []}
    live = lambda: (db.query(DefectName).filter(DefectName.merged_into.is_(None))        # noqa: E731
                    .order_by(DefectName.id).all())

    # 1. «none» is not a defect
    none = [n for n in live() if n.retired_at is None and defects.none_name(n.name)]
    if none:
        keep = none[0]
        out["none"] = [_label(n) for n in none]
        defects.merge(db, none[1:], keep)
        keep.name = UNNAMED
        out["unnamed"] = keep.code
        out["none_lines"] = defects.retire(db, keep, NONE_END)
        out["none_counts"] = db.query(DefectCount.id).filter(DefectCount.defect_id == keep.id).count()
        out["none_brak"] = (db.query(DefectCount.id)
                            .filter(DefectCount.defect_id == keep.id, DefectCount.value > 0).count())

    # 2. one defect, one entry
    def join(dup: DefectName, into: DefectName) -> None:
        if dup.id == into.id or dup.retired_at is not None or into.retired_at is not None:
            return
        out["merged"].append((_label(dup), _label(into)))
        defects.merge(db, [dup], into)

    first: dict = {}
    for n in live():
        if n.retired_at is not None:
            continue
        k = defects.name_key(n.name)
        if k in first:
            join(n, first[k])
        else:
            first[k] = n
    for dup, into in SAME:
        a, b = first.get(defects.name_key(dup)), first.get(defects.name_key(into))
        if a is not None and b is not None and a.merged_into is None:
            join(a, b)

    # 3. one spelling
    better = {defects.name_key(old): new for old, new in SPELLING}
    for n in live():
        if n.retired_at is not None:
            continue
        want = better.get(defects.name_key(n.name)) or defects.standard_name(n.name)
        if want != n.name:
            out["renamed"].append((n.code, n.name, want))
            n.name = want[:defects.NAME_MAX]
    db.flush()
    return out


def sweep(db: Session) -> int:
    """A row or a number written under a merged name while the pass ran (a
    request already on its way) follows the name. → how many it moved."""
    moved = 0
    by_id = {n.id: n for n in db.query(DefectName).all()}
    gone = [n for n in by_id.values() if n.merged_into is not None]
    held = {i for (i,) in db.query(DefectRow.defect_id).distinct().all()} | \
           {i for (i,) in db.query(DefectCount.defect_id).distinct().all()}
    for n in gone:
        if n.id not in held:
            continue
        into = by_id.get(n.merged_into)
        while into is not None and into.merged_into is not None:
            into = by_id.get(into.merged_into)
        if into is None:
            continue
        got = defects.merge(db, [n], into)
        moved += got["rows"] + got["counts"]
        if into.retired_at is not None:
            defects.retire(db, into, NONE_END)
    return moved
