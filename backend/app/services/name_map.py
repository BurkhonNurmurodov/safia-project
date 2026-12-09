"""name_map.py — resolve which ``Manager`` a source-sheet row belongs to.

The Verifix-linked ``Manager.name`` is the canonical (Latin, "uz") name shown in
the admin Profiles tab. The production / headcount / downtime source sheets list
those same brigadirs inconsistently — some rows in Cyrillic, some in Latin, and
the sheets can even disagree with each other for the same person. Admins record
the Cyrillic spelling as the profile's **ru** (and/or **uz_cyrl**) display
override.

So instead of picking one spelling to match against, we accept *every* known
spelling of a brigadir — the canonical Latin name plus its Cyrillic overrides —
and map them all back to the single canonical name the app keys everything by."""

from functools import lru_cache
from typing import Iterable

from sqlalchemy.orm import Session

from app.models import Translation

# Display overrides that may carry a Cyrillic sheet spelling of a brigadir's name.
SHEET_LANGS = ("ru", "uz_cyrl")

# Cross-person sheet-name pins for the SOURCE / shift-report pipelines
# (production, downtime, workers, brigadirs). Unlike the ru/uz_cyrl display
# overrides — which are just other spellings of the SAME brigadir — these
# deliberately fold one person's sheet rows onto a DIFFERENT platform unit's
# canonical name. Keyed by the EXACT «Бригадир ФИО» text the sheets carry
# (read_downtime_data matches it verbatim). The QA register has its own
# equivalent below in _OVERRIDES / supervisor_match.
_SHEET_NAME_PINS = {
    "Файзуллаева Малика": "Murodali Ochilov",
}


def sheet_alias_map(db: Session, names: Iterable[str]) -> dict[str, str]:
    """Return ``{sheet_spelling: canonical_name}`` covering every known spelling
    of the given canonical manager names: the canonical name itself plus its
    ru/uz_cyrl display overrides, and any cross-person pins (see
    ``_SHEET_NAME_PINS``). Sheet rows in either alphabet resolve to the same
    canonical ``Manager.name``."""
    canon = {n for n in names if n}
    if not canon:
        return {}
    alias = {n: n for n in canon}  # canonical spelling maps to itself
    key_to_canon = {f"name.{n}": n for n in canon}
    for t in db.query(Translation).filter(
        Translation.lang.in_(SHEET_LANGS),
        Translation.key.in_(list(key_to_canon.keys())),
    ).all():
        val = (t.value or "").strip()
        if val:
            alias[val] = key_to_canon[t.key]
    # A unit the Verifix sync renamed keeps its earlier spellings
    # (`managers.name_aliases`) — its sheet-era rows carry the old one.
    from app.models import Manager
    for m in db.query(Manager).filter(Manager.name.in_(list(canon)),
                                      Manager.name_aliases.isnot(None)).all():
        for a in (m.name_aliases or []):
            a = (a or "").strip()
            if a and a not in alias:
                alias[a] = m.name
    # Cross-person pins: resolve each target to whichever canonical spelling this
    # manager set actually holds (order/alphabet-tolerant, so a Latin/Cyrillic or
    # surname-first profile name still matches), and skip a pin whose unit isn't
    # in this set — those rows simply stay unmatched, exactly as before.
    canon_by_norm: dict[str, str] = {}
    for n in canon:
        canon_by_norm.setdefault(" ".join(sorted(_name_tokens(n))), n)
    for spelling, target in _SHEET_NAME_PINS.items():
        resolved = canon_by_norm.get(" ".join(sorted(_name_tokens(target))))
        if resolved:
            alias[spelling] = resolved
    return alias


# ─── A unit that changed brigadir keeps its sheet history ────────────────────
# The source sheets name the PERSON on every row («Рахимова Камола»), while a
# brigadir change renames the unit in place and the person's spellings follow
# them (docs/plan-brigadir-change-oct24.md, ruling 2: past scores follow the
# unit). Matched by name alone, Kamola's unit-10 rows went to unit 9 and
# Suvonov's unit-6 rows to unit 5, so units 6 and 10 read empty before 24 Oct.
# A row under one of these EXACT spellings dated before the day is re-filed
# under that unit's name as it is now. A brigadir change that hands a person's
# name to another unit adds its rows here (the next boot re-files them).
SHEET_NAME_ERAS = (
    # (the sheet's exact spelling, the new brigadir's first day, unit id)
    ("Мирмахмудова Мунира", "2026-10-24", 9),
    ("Рахимова Камола", "2026-10-24", 10),
    ("Сувонов Элшод", "2026-10-24", 6),
    ("Сувонов Элшод ОФ", "2026-10-24", 5),
)


def rekey_sheet_eras(db: Session) -> dict[str, int]:
    """Re-file the stored sheet rows `SHEET_NAME_ERAS` names under their unit's
    current name; the caller commits. Idempotent: a re-filed row carries a
    unit's name, which an era spelling never is, so a second pass finds
    nothing. Run after every wipe-and-reload of these sheets and at boot."""
    from datetime import date, datetime
    from app.models import (DowntimeData, HeadcountData, LeaderChecklist, Manager,
                            ProductionData)
    db.flush()
    names = dict(db.query(Manager.id, Manager.name).all())
    eras = {s: (date.fromisoformat(d), names[u]) for s, d, u in SHEET_NAME_ERAS
            if u in names and s not in names.values()}
    out: dict[str, int] = {}
    for col, fmt in ((ProductionData.manager_name, "%d.%m.%Y"),
                     (HeadcountData.manager_name, "%d.%m.%Y"),
                     (DowntimeData.manager_name, "%d.%m.%Y"),
                     (LeaderChecklist.supervisor, "%Y-%m-%d")):
        n = 0
        for r in db.query(col.class_).filter(col.in_(list(eras))).all():
            until, owner = eras[getattr(r, col.key)]
            if datetime.strptime(r.date, fmt).date() < until:
                setattr(r, col.key, owner)
                n += 1
        if n:
            out[col.class_.__tablename__] = n
    return out


@lru_cache(maxsize=1024)
def _era_of(name: str) -> tuple | None:
    """(first day, unit id) of the `SHEET_NAME_ERAS` person a REGISTER name
    («SUVONOV ELSHOD VALIJON O'G'LI») names, matched like `supervisor_match`
    scores. An exact folded name wins outright; on a tie the plain name beats
    one carrying a unit tag («Сувонов Элшод» over «Сувонов Элшод ОФ»)."""
    toks = _name_tokens(name)
    best, key = None, (0.0, 0)
    for spelling, until, unit in SHEET_NAME_ERAS:
        et = _name_tokens(spelling)
        score = 2.0 if et == toks else _pair_score(toks, et)
        if score and (score, -len(et)) > key:
            best, key = (until, unit), (score, -len(et))
    return best


def era_unit(name: str | None, day) -> int | None:
    """The unit a person's name meant on `day` (ISO) when a brigadir change has
    since handed that name to another unit, else None — the date rule for the
    registers matched by name (the Quality register's «Отв. бригадир»)."""
    era = _era_of(name or "")
    return era[1] if era and str(day or "")[:10] < era[0] else None


# ─── Passport-style names → supervisor units ─────────────────────────────────
#
# The quality register names the responsible person in full passport form
# ("ABDUKARIMOV SANJARBEK XAYRULLA O'G'LI"), while a Manager (supervisor unit)
# carries the short canonical name from the Profiles tab ("Абдукаримов Санжар"),
# usually in Cyrillic. So a match has to survive three gaps at once:
#
#   alphabet   Cyrillic ↔ Latin        (Хакимов / XAKIMOV)
#   spelling   the sheet's own drift   (Эргашев / ERGASHOV, Уразов / O'ROZOV)
#   form       short vs full name      (Санжар / SANJARBEK ... O'G'LI)
#
# The register also names plenty of people who are NOT supervisors (technologists,
# IT, logistics, individual leaders) — those must stay unmatched, so the rules
# below are deliberately strict on the FIRST name. Surnames alone are treacherous:
# "SULTONOV ABROR" and "Султонова Умида" share a surname stem but are two
# different people, and one of them owns 1,287 rows.

import difflib
import re

from app.translit import transliterate

_VOWELS = "AEIOU"


def _name_tokens(name: str) -> list[str]:
    """Fold a name onto a comparable Latin skeleton: transliterate, drop the
    Uzbek patronymic suffixes, and normalize the letter pairs the two sources
    disagree on. ZH→J still matters even though the transliterator now writes ж
    the Uzbek way (Санжар → Sanjar): a sheet typed in Latin may carry the Russian
    spelling of the same name (SANZHAR vs SANJARBEK)."""
    s = transliterate(name or "", "uz").upper()
    s = re.sub(r"[ʻ'’‘`´]", "", s)
    s = re.sub(r"\b(O\s*G\s*LI|OGLI|QIZI|UGLI|O\s*G\s*L)\b", " ", s)
    s = (s.replace("KH", "X").replace("ZH", "J").replace("DJ", "J")
          .replace("H", "X").replace("YO", "O").replace("YE", "E")
          .replace("Y", "I").replace("W", "V").replace("Q", "K"))
    return [t for t in re.sub(r"[^A-Z]", " ", s).split() if len(t) > 1]


def _skeleton(word: str) -> str:
    """Consonant skeleton — the last resort for surnames whose vowels drift
    between sources (O'ROZOV vs Уразов → RZV)."""
    return "".join(c for c in word if c not in _VOWELS)


def _pair_score(sheet: list[str], canon: list[str]) -> float:
    """0 when the two names can't be the same person, else how well they agree.
    Never a hit on the surname alone: 'SULTONOV ABROR' and 'Султонова Умида'
    share a surname stem and are two different people."""
    if len(sheet) < 2 or len(canon) < 2:
        return 0.0
    s_sur, s_first = sheet[0], sheet[1]
    c_sur, c_first = canon[0], canon[1]

    sur = difflib.SequenceMatcher(None, s_sur, c_sur).ratio()
    first = difflib.SequenceMatcher(None, s_first, c_first).ratio()

    sur_ok = sur >= 0.75 or _skeleton(s_sur) == _skeleton(c_sur)   # O'ROZOV ≡ Уразов
    # A clear short-form prefix counts as a full first-name hit (SANJAR ⊂ SANJARBEK).
    prefix = (min(len(s_first), len(c_first)) >= 4
              and (s_first.startswith(c_first) or c_first.startswith(s_first)))
    first_ok = first >= 0.70 or prefix
    if not (sur_ok and first_ok):
        return 0.0
    return 0.5 * sur + 0.5 * (1.0 if prefix else first)


@lru_cache(maxsize=4096)
def _norm(name: str) -> str:
    """The folded token skeleton used as a lookup key on both sides of a match.

    Memoised: it is a pure function of the string, and the callers hit it with
    the SAME few dozen names thousands of times — `/api/leaders` alone folds
    every row's supervisor about eight times (relabel, spelling census, scope,
    shift lookup …), which was 15k transliterations per open. The key space is
    bounded (a few hundred sheet spellings, ever), so the cache never grows past
    a few hundred entries in practice; 4096 is a ceiling, not a target."""
    return " ".join(_name_tokens(name))


# ─── Manual sheet-name → unit overrides ──────────────────────────────────────
# Real cases the fuzzy scorer above can't handle:
#   • the register names someone in a form unrelated to their unit's profile
#     name — "XAYRULLO O'G'LI ХABIBULLO" is the unit that was shown as "Suvonov
#     Elshod OF" (unit 5), which scores 0 against it and would drop every one
#     of that unit's rows;
#   • two units shared the same surname+first name until 2026-10-24, so every
#     candidate tied on the two-token score and iteration order alone would
#     decide the winner — "SUVONOV ELSHOD VALIJON O'G'LI" scored 1.0 for BOTH
#     "Suvonov Elshod" and "Suvonov Elshod OF". Since the brigadir change of
#     2026-10-24 (docs/plan-brigadir-change-oct24.md) unit 5 is «Suvonov
#     Elshod» and unit 6 is «Erkanboyev Zafarjon»: every row naming Suvonov
#     is unit 5's (the operator's ruling 6), so both Suvonov pins name that
#     unit — except, from 2026-11-12, a record dated before 24 Oct, which
#     `era_unit` hands to the unit he ran then (6; «XAYRULLO» stays 5's);
#   • the register attributes a whole unit's complaints to an entirely different
#     person's name — "FAYZULLAYEVA MALIKA ABDUMANNOB QIZI" is the unit shown as
#     "Murodali Ochilov" (shares no tokens, so the scorer can never reach it).
# Keyed and valued on the folded skeleton (via _norm) so alphabet/spelling drift
# on either the sheet or the profile name still resolves.
_OVERRIDES = {
    _norm(sheet): _norm(unit)
    for sheet, unit in {
        "SUVONOV ELSHOD VALIJON O'G'LI": "Suvonov Elshod",
        "XAYRULLO O'G'LI ХABIBULLO": "Suvonov Elshod",
        "FAYZULLAYEVA MALIKA ABDUMANNOB QIZI": "Murodali Ochilov",
    }.items()
}


# ─── Register rows a brigadir pin must NOT reach ─────────────────────────────
# A pin above names a SPELLING, and a spelling cannot tell two sites apart.
# «XAYRULLO O'G'LI ХABIBULLO» is pinned to «Suvonov Elshod» for the workshop
# rows the register files under that name — but the same person is also named
# on the «Келес B2B» rows, which are not Suvonov's (the operator, 2026-10-29).
# Such a row is matched to NO unit: it stays in the register under the sheet's
# own spelling and counts for no brigadir — the Quality page, the shift
# report's «Sifat nazorati %», the brigadir ranking and «Hisobotlar» alike.
# Keyed on (place, brigadir), both folded, so an alphabet or spacing drift on
# either column still matches («Келес В2В» typed on the Russian layout too).
@lru_cache(maxsize=4096)
def _place_key(place: str | None) -> str:
    from app.services.latin_code import latin_code
    toks = [latin_code(t) for t in str(place or "").split()]
    s = transliterate(" ".join(toks), "uz").upper()
    return " ".join(re.sub(r"[^A-Z0-9]", " ", s).split())


_PLACE_EXCLUSIONS = {
    (_place_key(place), _norm(brigadir))
    for place, brigadir in (
        ("Келес B2B", "XAYRULLO O'G'LI ХABIBULLO"),
    )
}
# The brigadirs any exclusion names — a row naming anybody else is never
# excluded, so its place is never folded (/api/quality folded every record's
# place, ~7,700 of them, on every open: «Server was slow», 2 Nov 2026).
_EXCLUDED_BRIGADIRS = {b for _p, b in _PLACE_EXCLUSIONS}


# ─── Keles B2B answers to no brigadir (the operator, 2026-12-09) ─────────────
# «B2B» is the Keles B2B site, not a cell of any IMS unit, yet its rows name
# Suvonov Elshod as «Отв. бригадир» under several spellings and places
# («Келес», «келесb2b», «Келес B2B») — the exclusion above caught only one of
# them. The operator: «remove from him all B2B problems, he is not
# responsible for that». A row whose culprit code is B2B, or whose place
# names B2B, counts for NO brigadir on every reader; it stays in the register.
_B2B_FOLD = {ord("В"): "B", ord("в"): "B"}   # «В2В» typed on the Russian layout


def _is_b2b(place: str | None, code: str | None) -> bool:
    def key(v) -> str:
        return _place_key(str(v).translate(_B2B_FOLD)).replace(" ", "")
    if code and key(code) == "B2B":
        return True
    return bool(place) and "B2B" in key(place)


def register_brigadir(place: str | None, brigadir: str | None,
                      code: str | None = None) -> str | None:
    """The quality-register «Отв. бригадир» to resolve to a unit for ONE row —
    None when that row must count for no brigadir (see _PLACE_EXCLUSIONS and
    `_is_b2b`; `code` is the row's «Номер виновного цеха»)."""
    if brigadir and _is_b2b(place, code):
        return None
    if brigadir:
        nb = _norm(brigadir)
        if nb in _EXCLUDED_BRIGADIRS and (_place_key(place), nb) in _PLACE_EXCLUSIONS:
            return None
    return brigadir


def register_rows(rows: Iterable[tuple]) -> list[tuple]:
    """Grouped register rows ``(brigadir, place, *rest)`` → ``(brigadir, *rest)``
    with the brigadir blanked where `register_brigadir` says so. For the
    per-unit counts that group in SQL: they group by place as well, then drop it
    here, and every reader already skips a row with no brigadir."""
    return [(register_brigadir(place, b), *rest) for b, place, *rest in rows]


# ─── Leaders-form supervisor relabels ────────────────────────────────────────
# A different problem from _OVERRIDES above: these rows name a person who is
# not the supervisor of the unit the rows belong to, so the NAME itself is
# corrected on read (grouping, scoping and ranking all follow it) rather than
# just its unit lookup. Keyed on the folded skeleton so any alphabet resolves.
#
# Lives here, not in routers/leaders.py, because the AI proof reviewer resolves
# the same rows to a unit — and the unit decides the shift, which decides the
# allowed photo-timestamp window. Two copies would silently judge one unit's
# night photos against the wrong window.
_SUPERVISOR_RELABEL = {
    # The OF unit's rows — unit 5, «Suvonov Elshod» since 2026-10-24.
    _norm("Abdugamitov Muhammad"): "Suvonov Elshod",
}


def relabel_supervisor(name: str | None) -> str:
    return _SUPERVISOR_RELABEL.get(_norm(name or ""), name)


def supervisor_match(managers: Iterable, names: Iterable[str]) -> dict[str, dict]:
    """Map each sheet name to the supervisor unit it belongs to.

    Returns ``{sheet_name: {"name": canonical, "id": manager_id, "shift": n}}``,
    skipping every name that isn't one of the given managers (the register is
    full of them). Resolved per request rather than baked into the synced rows,
    so renaming a unit in the Profiles tab takes effect without a re-sync.
    """
    canon = [(m, _name_tokens(m.name)) for m in managers]
    by_norm = {" ".join(ctok): m for m, ctok in canon}
    # Token-order-insensitive index, used only to resolve a pinned override unit
    # (see _OVERRIDES): the Profiles tab may store a name surname-first or
    # first-first, and a hand-written pin shouldn't have to guess which.
    by_sorted = {" ".join(sorted(ctok)): m for m, ctok in canon}
    out: dict[str, dict] = {}
    for raw in names:
        if not raw:
            continue
        tokens = _name_tokens(raw)
        if len(tokens) < 2:            # "Технологи", "IT отдел", "АХО" …
            continue
        # Explicit override wins over the score when the register spelling can't
        # be reached by fuzzy matching (see _OVERRIDES). Falls through to the
        # scorer when the pinned unit isn't in this manager set.
        forced = _OVERRIDES.get(" ".join(tokens))
        if forced:
            m = by_norm.get(forced) or by_sorted.get(" ".join(sorted(forced.split())))
            if m is not None:
                out[raw] = {"name": m.name, "id": m.id, "shift": m.shift}
                continue
        # An exact folded-name hit wins outright, before any fuzzy scoring: the
        # scorer only compares surname + first name, so «Сувонов Элшод» and
        # «Сувонов Элшод ОФ» tie at 1.0 against BOTH Suvonov units and iteration
        # order would fold two real units onto one id. The leaders «Daily» sheet
        # spells brigadirs exactly as the unit names, so this is also the path
        # nearly every row takes.
        m = by_norm.get(" ".join(tokens))
        if m is not None:
            out[raw] = {"name": m.name, "id": m.id, "shift": m.shift}
            continue
        # Best candidate, not the first acceptable one: two supervisors can both
        # clear the bar (TALIPOVA MAMURA also half-resembles Арипова Манзура),
        # and the register hands those rows to the wrong unit if order decides.
        best, best_score = None, 0.0
        for m, ctok in canon:
            score = _pair_score(tokens, ctok)
            if score > best_score:
                best, best_score = m, score
        if best is not None:
            out[raw] = {"name": best.name, "id": best.id, "shift": best.shift}
    return out


def unit_display_names(sup_match: dict[str, dict],
                       spellings: Iterable[tuple[str | None, int]]) -> dict[int, str]:
    """unit id → the (relabelled) supervisor spelling the leaders sheet prints
    for it most often.

    ``spellings`` are ``(raw sheet «Бригадир ФИО», rows carrying it)`` pairs
    over the WHOLE sheet, ``sup_match`` the ``supervisor_match`` of their
    relabelled forms. Bot-filed rows have no sheet spelling of their own and
    adopt this one, so a unit that answered under two names never splits its
    own picker entry or standings row. Shared by ``/api/leaders`` and the AI
    queue: the page's supervisor picker holds exactly these strings, and a
    queue row labelled by any other rule would be invisible to that picker.
    Ties break on the name so the label is stable across syncs.
    """
    seen: dict[int, dict[str, int]] = {}
    for raw, n in spellings:
        name = relabel_supervisor(raw)
        mid = (sup_match.get(name) or {}).get("id")
        if mid is None:
            continue
        per = seen.setdefault(mid, {})
        per[name] = per.get(name, 0) + n
    return {mid: max(per.items(), key=lambda kv: (kv[1], kv[0]))[0]
            for mid, per in seen.items()}


# ─── Manual leaders-sheet name → leader PROFILE pins ─────────────────────────
# The checklist form captures whatever spelling the leader typed, and some of
# those name the person in a form _pair_score can never reach: it requires the
# given names to agree, and «SARIMSAQOVA ARAPATXON» is the profile «Sarimsoqova
# Arofat Qosimjonovna» — the surname folds clean but ARAPATXON vs AROFAT scores
# 0, so her rows kept the raw sheet spelling and stood in the dashboard as a
# second, profile-less person. Keyed and valued on the folded skeleton (via
# _norm) like _OVERRIDES, so either side may drift alphabet or spelling.
#
# A pin is also the one way to reach a profile in ANOTHER unit than the one the
# form filed the leader under. «TURDIMURODOV NODIRJON» filled the form with
# Aripova Manzura as his brigadir (1 Apr – 25 Aug 2026) while his leader
# profile sat in the unit made to measure his cell's load, so the unit pool
# could not reach it and his history stood beside his bot days as a second
# person in every leader picker (reported 25 Sep 2026). His profile is back in
# Aripova's unit since 26 Sep (a one-shot, since deleted), and so is his cell
# since 2 Nov (`services/unit_merge_nov02.py`); the pin
# keeps the Form spelling his wherever the profile sits. The one day he filed
# through both doors (25 Aug) is settled by `leader_day_sources`.
_LEADER_PINS = {
    _norm(sheet): _norm(profile)
    for sheet, profile in {
        "SARIMSAQOVA ARAPATXON": "Sarimsoqova Arofat Qosimjonovna",
        "TURDIMURODOV NODIRJON": "Turdimurodov Nodirjon Latibjon O'g'li",
    }.items()
}


def leader_is(sheet_name: str, profile_name: str) -> bool:
    """True when a leaders-sheet spelling names the given leader profile.

    A pin wins outright where one exists — it is a human saying these two
    spellings are one person, and the spellings it fixes are by definition ones
    the scorer can't reach. Everything else falls back to the fuzzy score.
    """
    sheet_tok, prof_tok = _name_tokens(sheet_name), _name_tokens(profile_name)
    if len(sheet_tok) < 2 or len(prof_tok) < 2:
        return False
    pinned = _LEADER_PINS.get(" ".join(sheet_tok))
    if pinned:
        return sorted(pinned.split()) == sorted(prof_tok)
    return _pair_score(sheet_tok, prof_tok) > 0


def leader_match(profiles: Iterable, entries: Iterable) -> dict[tuple, dict]:
    """Map each (sheet leader name, unit) pair to the leader PROFILE it names.

    The leaders sheet identifies people by whatever spelling the form captured,
    so identity there is a name string. That makes one person two people the
    moment a spelling drifts (their score splits in half across two rows), and
    merges two different leaders who happen to share a surname+first name in
    different units. Resolving to a profile fixes both: the profile is the
    person.

    ``entries`` are ``(sheet_name, manager_id | None)`` pairs. The unit is the
    disambiguator — two leaders with the same name in different units are
    different people and must never collapse — so candidates are restricted to
    that unit whenever it is known. Returns
    ``{(sheet_name, manager_id): {"id", "name", "manager_id"}}``, omitting names
    that match no profile confidently (they keep their raw sheet spelling
    rather than being attributed to the wrong person).
    """
    canon = [(p, _name_tokens(p.name)) for p in profiles]
    # A profile renamed (by hand, or by a Verifix rename the operator applied)
    # keeps its earlier spellings (`role_profiles.name_aliases`) — the sheet
    # rows filed under the old name still resolve to the person.
    canon += [(p, _name_tokens(a)) for p, _t in list(canon)
              for a in (getattr(p, "name_aliases", None) or []) if a]
    by_unit: dict = {}
    for p, ctok in canon:
        by_unit.setdefault(p.manager_id, []).append((p, ctok))

    def _pinned(target: str, pool) -> list:
        """Profiles in ``pool`` whose folded name is the pin target, token-order
        tolerantly — a hand-written pin shouldn't have to guess whether the
        Profiles tab stores the name surname-first or first-first."""
        key = " ".join(sorted(target.split()))
        return [p for p, ctok in pool
                if " ".join(ctok) == target or " ".join(sorted(ctok)) == key]

    out: dict[tuple, dict] = {}
    for raw, manager_id in entries:
        if not raw:
            continue
        tokens = _name_tokens(raw)
        if len(tokens) < 2:
            continue
        # Same unit first; fall back to the whole roster only when the row's
        # unit is unknown, never when it is known but has no match (that would
        # hand the row to a same-named leader of another brigade).
        pool = by_unit.get(manager_id) if manager_id is not None else canon
        # A pin beats both the unit pool and the scorer (see _LEADER_PINS). It
        # resolves inside the row's unit first, then across the whole roster —
        # the sheet's «Бригадир ФИО» can file a pinned leader under a unit their
        # profile doesn't belong to, and the pin is still the surer statement.
        # Two profiles under one folded name ⇒ skip: a pin must never guess
        # which of two same-named leaders it meant.
        forced = _LEADER_PINS.get(" ".join(tokens))
        if forced:
            hits = _pinned(forced, pool or []) or _pinned(forced, canon)
            if len(hits) == 1:
                p = hits[0]
                out[(raw, manager_id)] = {"id": p.id, "name": p.name,
                                          "manager_id": p.manager_id}
                continue
        if not pool:
            continue
        exact = next((p for p, ctok in pool if " ".join(ctok) == " ".join(tokens)), None)
        if exact is not None:
            out[(raw, manager_id)] = {"id": exact.id, "name": exact.name,
                                      "manager_id": exact.manager_id}
            continue
        best, best_score = None, 0.0
        for p, ctok in pool:
            score = _pair_score(tokens, ctok)
            if score > best_score:
                best, best_score = p, score
        if best is not None and best_score > 0:
            out[(raw, manager_id)] = {"id": best.id, "name": best.name,
                                      "manager_id": best.manager_id}
    return out
