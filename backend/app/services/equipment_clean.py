"""Is this equipment CLEAN? — the AI's reading of an equipment photo.

The operator, 2026-12-05: people who answer for equipment will file a photo of
each item every day — after saying whether it is broken — and «the AI should
analyze if the equipment is clean or not if not broken». This module is that
judge and nothing else: photos in, one verdict out. The daily tasks, their
users and where a verdict is stored are built on top of it (docs/equipment-clean.md).

How a photo is judged, and why it is shaped this way:

- **The model LOOKS, the platform DECIDES** — the proof reviewer's rule for
  clocks (services/leader_ai), applied to dirt. The model lists the residue it
  can see (which part · what · how much), grades the equipment itself and the
  spot it stands on, and copies down any inventory number painted on it;
  `verdict()` turns that into pass or fail on rules kept HERE, so a rule can
  change without one photo being read again.
- **A fault counts only when it is SEEN.** Polished steel is all glare and
  scratches, a washed machine is wet, and half the parts of a bakery machine
  are white plastic — each of them reads as «flour» to a careless eye. The
  prompt names what residue is NOT, and «unsure» is never residue.
- **A few specks are not a dirty machine.** Three levels — clean · traces ·
  dirty — and only `dirty` (a clearly visible patch of residue) fails. A judge
  that refuses a cleaned machine over two dots is switched off within a week.
- **The spot it stands on is graded apart** (`place`) and by default costs
  nothing (`PLACE_COUNTS`): the question asked is the equipment's own state.
- **A photo that does not show the equipment is never accepted** (2026-12-25,
  the operator on a round passed with a blurred frame among its three: «If
  the equipment is not visible do not accept it»). The model names every such
  photo by its number (`discard`), each looked at ON ITS OWN, and one of them
  makes the whole sending `unreadable` — a sharp photo never carries a blur.
- **Nothing here knows who filed the photo or which day it is for.**

Every call runs on the «equipment» row of the admin «AI kalitlari» tab
(services/ai_features) — its key, its model, its usage, its alerts.
"""
from __future__ import annotations

import io
import re
from dataclasses import asdict, dataclass, field

from app.services import ai_features

FEATURE = "equipment"
LANGS = ("uz", "uz_cyrl", "ru", "en")

# Photos judged per call — one item from a few sides. The proof reviewer's cap,
# for its reason: a request of twenty photos spends a day's quota at once.
MAX_IMAGES = 4
# Reference photos (the same kind of equipment, clean or dirty) ahead of them.
MAX_REFERENCES = 2
# The machine's OWN setup photos (2026-12-16 — «Sozlash»: an Automation
# Specialist registers each machine with three photos of it clean and, from
# that evening, three of it NOT clean). Ahead of the photos judged, they say
# WHICH machine the photos must show, and what dirt on it looks like. Per set.
MAX_MACHINE = 3
SET_KINDS = ("clean", "dirty")

LEVELS = ("clean", "traces", "dirty", "unknown")
PLACE_LEVELS = ("clean", "traces", "dirty", "unseen")
PARTS = ("working", "body", "place")
RESIDUES = ("flour", "dough", "crumbs", "product", "grease", "burnt", "dust", "other")
SIZES = ("specks", "patch", "heavy")

# Does residue on the spot the equipment stands on fail the photo? The task is
# «is the EQUIPMENT clean», so no — the place is graded, shown and stored, and
# costs nothing. Turning this on needs no new reading: `verdict()` re-derives
# every stored answer.
PLACE_COUNTS = False

FLAGS = ("off_topic", "other_machine", "mixed", "unreadable", "not_dirty", "dirty", "dirty_place")

# How a call reads its photos (2026-12-16):
#   check  — the photos alone (the bench, a machine with no setup photos);
#   match  — the machine's own setup photos ahead of them: «is this THAT
#            machine?» (`alike`) is asked before anything about dirt;
#   setup  — the three photos an Automation Specialist registers a machine
#            with: «are all three ONE machine?» (the machine of its other set,
#            when it has one), and is it clean — or, for the set of it NOT
#            clean, does it show residue (`not_dirty` when it does not).
MODES = ("check", "match", "setup")
ALIKE = ("same", "different", "unsure")

# The model answers in THIS order — what it is looking at, whether it can be
# judged, what it sees, and only then the grade — and the keys are named so
# that alphabetical order IS that order: one provider writes a schema's
# properties as listed, another may sort them, and a grade written before the
# evidence is a guess the evidence is then bent to fit.
_FINDING = {
    "type": "OBJECT",
    "properties": {
        "part": {"type": "STRING", "enum": list(PARTS)},
        "residue": {"type": "STRING", "enum": list(RESIDUES)},
        "size": {"type": "STRING", "enum": list(SIZES)},
    },
    "required": ["part", "residue", "size"],
}

SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "about": {"type": "STRING"},
        "checkable": {"type": "BOOLEAN"},
        "discard": {"type": "ARRAY", "items": {"type": "STRING"}},
        "equipment": {"type": "BOOLEAN"},
        "findings": {"type": "ARRAY", "items": _FINDING},
        "inv": {"type": "ARRAY", "items": {"type": "STRING"}},
        "level": {"type": "STRING", "enum": list(LEVELS)},
        "place": {"type": "STRING", "enum": list(PLACE_LEVELS)},
        "reason_en": {"type": "STRING"},
        "reason_ru": {"type": "STRING"},
        "reason_uz": {"type": "STRING"},
        "reason_uz_cyrl": {"type": "STRING"},
    },
    "required": ["about", "checkable", "discard", "equipment", "findings", "inv", "level", "place",
                 "reason_en", "reason_ru", "reason_uz", "reason_uz_cyrl"],
}

# The same answer with `alike` — asked right after `about`, and named so that
# it still sorts there (about → alike → checkable …).
MATCH_SCHEMA = {
    "type": "OBJECT",
    "properties": {"about": SCHEMA["properties"]["about"],
                   "alike": {"type": "STRING", "enum": list(ALIKE)},
                   **{k: v for k, v in SCHEMA["properties"].items() if k != "about"}},
    "required": ["about", "alike", *SCHEMA["required"][1:]],
}


def schema(mode: str = "check") -> dict:
    return SCHEMA if mode == "check" else MATCH_SCHEMA


# ── what the model is asked ──────────────────────────────────────────────────
def _span(word: str, n: int) -> str:
    return f"«{word} 1/1»" if n <= 1 else f"«{word} 1/{n}» … «{word} {n}/{n}»"


def image_labels(references: list[str], n_images: int, machine: int = 0, dirty: int = 0) -> list[str]:
    """The line sent right BEFORE each image (`gemini.labelled`), references
    first — the order `judge` sends them in and `prompt` describes. A model
    told only the ORDER counts a reference as a photo to judge (the proof
    reviewer's lesson of 2026-10-19). `machine` / `dirty` photos (the machine's
    own setup photos, clean / not clean) take the references' place."""
    if machine or dirty:
        head = [f"MACHINE {i}/{machine} — THE machine these photos must show, photographed clean "
                f"when it was registered. Not judged." for i in range(1, machine + 1)]
        which = "the same machine" if machine else "THE machine these photos must show,"
        head += [f"MACHINE DIRTY {i}/{dirty} — {which} NOT clean, photographed before its "
                 f"cleaning when it was registered. Not judged." for i in range(1, dirty + 1)]
    else:
        k = len(references)
        head = [f"REFERENCE {i}/{k} — this kind of equipment when it is "
                f"{'DIRTY' if state == 'dirty' else 'CLEAN'}. Not judged."
                for i, state in enumerate(references, 1)]
    return head + [f"PHOTO TO JUDGE {i}/{n_images}" for i in range(1, n_images + 1)]


def _sets(machine: int, dirty: int) -> str:
    """«3 MACHINE photos and 3 MACHINE DIRTY photos» — the sets ahead, by name."""
    parts = []
    if machine:
        parts.append(f"{machine} MACHINE photo{'s' if machine > 1 else ''}")
    if dirty:
        parts.append(f"{dirty} MACHINE DIRTY photo{'s' if dirty > 1 else ''}")
    return " and ".join(parts)


def _spans(machine: int, dirty: int) -> str:
    return ", then ".join(([_span("MACHINE", machine)] if machine else [])
                          + ([_span("MACHINE DIRTY", dirty)] if dirty else []))


def _learn(machine: int, dirty: int) -> str:
    """What the machine's own photos are for — said once, ahead of the steps."""
    out = ""
    if machine:
        out += ("The MACHINE photos show the one piece of equipment the photos to judge must be of, "
                "photographed clean from a few sides when it was registered on the plant. Use them to "
                "learn this machine — its kind, its shape, its colours, its main parts, its permanent "
                "marks — and what it looks like clean.\n")
    if dirty and machine:
        out += ("The MACHINE DIRTY photos show the SAME machine before its cleaning, as it was "
                "registered. Use them to learn what the residue of its work looks like on THIS "
                "machine and where it gathers. A mark that looks the same in the MACHINE photos and "
                "the MACHINE DIRTY photos — a stain, worn or discoloured metal, a painted mark — "
                "belongs to the machine and is never residue.\n")
    elif dirty:
        out += ("The MACHINE DIRTY photos show the one piece of equipment the photos to judge must "
                "be of, photographed NOT clean, before its cleaning, when it was registered on the "
                "plant. Use them to learn this machine — its kind, its shape, its colours, its main "
                "parts — and what the residue of its work looks like on it.\n")
    return out


def _never(machine: int, dirty: int) -> str:
    which = " or ".join((["MACHINE"] if machine else []) + (["MACHINE DIRTY"] if dirty else []))
    return (f"A {which} photo is NEVER judged: nothing seen in it (its residue, its inventory "
            "number) goes into your answer. Every question below is about the «PHOTO TO JUDGE» "
            "images only.")


def prompt(*, n_images: int, name: str = "", note: str = "",
           references: list[str] | tuple = (), omitted: int = 0,
           machine: int = 0, dirty: int = 0, mode: str = "check", kind: str = "clean") -> str:
    """The whole question. The model is told the equipment's NAME when the
    register has one — it says which machine in the frame is meant — and never
    its inventory number: a number it expects is a number it will «read». For
    the same reason the text shows no example number at all.

    `mode` (:data:`MODES`): «match» puts the machine's setup photos ahead —
    `machine` of it clean, `dirty` of it not clean — and asks first whether the
    photos show THAT machine; «setup» asks whether the photos of the set of
    `kind` (:data:`SET_KINDS`) are all of ONE machine — the machine of its other
    set, when `machine` / `dirty` photos of that one are given. «check» is the
    text as it was.

    A SETUP is never told the name (2026-12-17, the operator on a refused
    «Rastoyka Revent»: «Turn off this. It is a right device.»): the AI read
    the register's name, decided the photos showed «a conveyor forming machine
    instead of the Revent proofer» and refused the set as `off_topic`. The
    specialist standing at the machine says which machine it is; the setup
    asks only one machine, readable, clean / not clean.

    The DAILY «match» text drops it too (the same day, «Turn off daily
    too»): a machine that is set up is known by its own MACHINE photos, so
    a round is never sent back for not looking like the register's name —
    only for showing another machine than those photos. Only «check» (no
    photos of its own — the bench) still carries the name."""
    if mode == "setup" or (mode == "match" and machine + dirty):
        name = ""
    name = " ".join((name or "").split())[:200]
    note = " ".join((note or "").split())[:1000]
    refs = list(references)
    many = n_images > 1
    photos = f"{n_images} photos" if many else "one photo"
    own = machine + dirty
    if mode == "match" and own and not dirty:
        intro = (
            f"You are given {machine} MACHINE photo{'s' if machine > 1 else ''} and then {photos} to "
            f"judge. Each image comes right after its own label: {_span('MACHINE', machine)}, then "
            f"{_span('PHOTO TO JUDGE', n_images)}. Tell the images apart by these labels only.\n"
            "The MACHINE photos show the one piece of equipment the photos to judge must be of, "
            "photographed clean from a few sides when it was registered on the plant. Use them to "
            "learn this machine — its kind, its shape, its colours, its main parts, its permanent "
            "marks — and what it looks like clean. A MACHINE photo is NEVER judged: nothing seen in "
            "it (its residue, its inventory number) goes into your answer. Every question below is "
            "about the «PHOTO TO JUDGE» images only.")
    elif mode == "match" and own:
        intro = (
            f"You are given {_sets(machine, dirty)} and then {photos} to judge. Each image comes "
            f"right after its own label: {_spans(machine, dirty)}, then "
            f"{_span('PHOTO TO JUDGE', n_images)}. Tell the images apart by these labels only.\n"
            f"{_learn(machine, dirty)}{_never(machine, dirty)}")
    elif mode == "setup":
        state = ("CLEAN — cleaned, ready for work" if kind != "dirty"
                 else "NOT CLEAN — before its cleaning, with the residue of its work on it")
        intro = (f"You are given {photos} taken to REGISTER one piece of equipment on the plant, "
                 f"{state}: they will become the reference every later photo of this machine is "
                 "compared with.")
        if own:
            intro += (
                f" Ahead of them come {_sets(machine, dirty)} of the machine as it is already "
                f"registered. Each image comes right after its own label: {_spans(machine, dirty)}, "
                f"then {_span('PHOTO TO JUDGE', n_images)}. Tell the images apart by these labels "
                f"only.\n{_learn(machine, dirty)}{_never(machine, dirty)}")
        else:
            intro += f" Each image comes right after its label: {_span('PHOTO TO JUDGE', n_images)}."
        if kind == "dirty":
            intro += ("\nThese photos are MEANT to show the machine not clean: residue on it is "
                      "expected here. Grade it exactly as on any photo and list every residue you "
                      "see — the list teaches what dirt on this machine looks like.")
    elif refs:
        intro = (
            f"You are given {len(refs)} REFERENCE photo{'s' if len(refs) > 1 else ''} and then "
            f"{photos} to judge. Each image comes right after its own label: "
            f"{_span('REFERENCE', len(refs))}, then {_span('PHOTO TO JUDGE', n_images)}. Tell the "
            "images apart by these labels only.\n"
            "A REFERENCE shows this kind of equipment in the state its label names. Use it to "
            "learn what belongs to the machine — its colours, its permanent marks — and what a "
            "clean one looks like. A reference is NEVER judged: nothing seen in it (its residue, "
            "its inventory number) goes into your answer. Every question below is about the "
            "«PHOTO TO JUDGE» images only.")
    else:
        intro = (f"You are given {photos} of one piece of equipment, "
                 f"{'each ' if many else ''}right after its label: "
                 f"{_span('PHOTO TO JUDGE', n_images)}.")
    if omitted:
        intro += (f"\nNote: more photos were filed; only the first {n_images} are here "
                  f"({omitted} not sent).")
    together = ("\n  The photos show the SAME equipment from different sides: judge them "
                "together. Residue seen in any one photo counts; a part that no photo shows is "
                "simply not judged." if many else "")
    which = (f" When one photo matters, name it by its number («2-rasm» is «PHOTO TO JUDGE "
             f"2/{n_images}»); there are {n_images} photos and none has a higher number."
             if many else "")
    named = f"\nEQUIPMENT (as the plant's register names it): {name}" if name else ""
    rule = (f"\nTHE PLANT'S OWN RULE FOR THIS EQUIPMENT — it outranks the general rules below: {note}"
            if note else "")
    subject = ("the equipment named above" if name
               else "the machine of the MACHINE photos — where several stand in the frame, that "
                    "one" if mode == "match" and own
               else "the machine or item that fills the frame or sits at its centre")
    shots_are, shots_show = (("the photos are", "the photos show") if many
                             else ("the photo is", "the photo shows"))
    # Only a NAMED item can be the wrong kind of thing; and a register's name is
    # as often a brand («Matas PM30») as a kind, which must never read as «wrong».
    wrong_kind = (" — or when it is plainly a different kind of thing than the equipment named "
                  "above. A name in the register may be a brand, a model or a local word you do "
                  "not know: then it says nothing about the kind, and equipment is true"
                  if name else "")
    if mode == "match" and own:
        alike = (
            "  alike — is the subject of the «PHOTO TO JUDGE» images the machine of the MACHINE "
            "photos?\n"
            "    \"same\" — that machine, or one that looks just like it: the same kind, the same "
            "model, the same shape and colours (two identical machines of one model count as "
            "\"same\"). A different side, angle, distance or light, an open lid or door, a part "
            "taken off, the machine now dirty, wet or in use — all still \"same\";\n"
            "    \"different\" — plainly NOT that machine: another kind of equipment (a mixer "
            "instead of a dough sheeter, a table instead of an oven) or a clearly different model — "
            "a different shape, different colours, different main parts;\n"
            "    \"unsure\" — it cannot be told (too dark, too close, too blurred to compare).\n"
            "  Only a difference you actually SEE makes it \"different\". When unsure: \"unsure\".\n")
        other = (" When alike is \"different\", say that the photos show another piece of "
                 "equipment than the registered one, and what they show.")
    elif mode == "setup" and own:
        alike = (
            "  alike — do ALL the «PHOTO TO JUDGE» images show the same single piece of equipment, "
            "and is it the machine of the MACHINE photos?\n"
            "    \"same\" — every photo shows that one machine, or one that looks just like it: the "
            "same kind, model, shape and colours (from different sides, angles and distances, clean "
            "or not — that is expected);\n"
            "    \"different\" — the photos show two or more different pieces of equipment, or "
            "another machine than the MACHINE photos: another kind, or a clearly different machine — "
            "a different shape, different colours, different main parts;\n"
            "    \"unsure\" — it cannot be told.\n"
            "  Only a difference you actually SEE makes it \"different\". When unsure: \"unsure\".\n")
        other = (" When alike is \"different\", say which photo shows other equipment, and what it "
                 "shows.")
    elif mode == "setup":
        alike = (
            "  alike — do ALL the photos show the same single piece of equipment?\n"
            "    \"same\" — every photo shows the same one machine (from different sides, angles "
            "and distances — that is expected);\n"
            "    \"different\" — the photos show two or more different pieces of equipment: another "
            "kind, or a clearly different machine — a different shape, different colours, different "
            "main parts;\n"
            "    \"unsure\" — it cannot be told.\n"
            "  Only a difference you actually SEE makes it \"different\". When unsure: \"unsure\".\n")
        other = (" When alike is \"different\", say which photo shows other equipment than the "
                 "rest.")
    else:
        alike = other = ""
    ref_word = "MACHINE" if mode in ("match", "setup") and own else "reference"
    # Asked per photo (2026-12-25): one `checkable` for the whole set let two
    # sharp photos carry a third that showed nothing.
    each = ("look at each «PHOTO TO JUDGE» image ON ITS OWN and give the number of every one"
            if many else "give the number of the photo when it is one")
    never = (" Another photo never makes up for it: a sharp photo of one side says nothing about "
             "the side a blurred or stray one was meant to show." if many else "")
    return f"""You inspect photos of production equipment in a bakery and confectionery plant. \
Your one question: has this equipment been CLEANED — is it free of product residue — or not?

{intro}{named}{rule}

Work through the steps in this order.

1) THE SUBJECT. Find the one piece of equipment {shots_are} about: {subject}. Everything \
else is BACKGROUND and is never judged, however dirty it is: other machines, other tables and \
trolleys, trays and crates standing beside it, people, walls, the floor away from it.
  about — name the equipment in a few Uzbek words, Latin script (for example «xamir yoyish \
apparati», «planetar mikser», «pech», «ish stoli»).
{alike}  equipment — true when {shots_show} a piece of the plant's equipment: a machine, an oven, a \
proofer, a fridge or a freezer, a work table, a conveyor, a tool, a container, a trolley, \
scales, a printer, a cleaning machine. false ONLY when no equipment is the subject at all — a \
document, a screen, a person, an empty room, food alone{wrong_kind}. When unsure: true.

2) CAN IT BE JUDGED?
  checkable — true when the surfaces of the equipment can actually be seen: sharp enough, lit \
enough, close enough. false when {shots_are} too dark, too blurred, too far away or too \
covered to tell whether residue is there.
  discard — {each} in which the equipment CANNOT BE SEEN: so blurred, so dark or so covered \
that the equipment and its parts cannot be made out, or with no equipment in the frame at all \
(a wall, the floor, a hand, a blank surface).{never} A photo is NOT listed for being a little \
soft, for showing the whole machine from a distance, or for showing just one side or one part \
of it: when you can make out what it shows of the equipment, it stays. The number only \
(«{n_images}» for «PHOTO TO JUDGE {n_images}/{n_images}»), each photo its own entry; nothing \
seen in a listed photo goes into your answer. The equipment is seen in every photo — an empty \
list.

3) RESIDUE. Go over the equipment part by part and list every residue you can SEE.
  part:
    "working" — what touches or holds the product: rollers, blades, bowl, hook, whisk, belt, \
hopper, nozzle, trays, shelves and racks, the chamber of an oven, a proofer or a fridge, the \
top of a work table;
    "body" — the rest of the equipment: housing, panels, guards, lid, door, controls, handles, \
legs, wheels, cable;
    "place" — the spot it stands on: the table top or floor right under it and within about a \
hand's width around its foot.
  residue:
    "flour" — flour or any powder: a dusting, a film, a pile;
    "dough" — pieces, smears or dried crust of dough or batter;
    "crumbs" — crumbs, grains, seeds, bits of baked product;
    "product" — cream, filling, chocolate, jam, syrup, egg, meat, vegetables, or the product \
itself still lying on or in the equipment;
    "grease" — oil or fat smears, a greasy film;
    "burnt" — burnt-on deposits, soot, baked-on crust;
    "dust" — dust, dirt, mould, cobwebs, sticky grime;
    "other" — residue of another kind.
  size:
    "specks" — a few tiny separate dots or crumbs, countable on your fingers;
    "patch" — a clearly visible spot, smear, dusting or lump on one area;
    "heavy" — a wide area covered, a thick layer, many lumps.
  One entry per part and kind of residue, not per dot. No residue seen — an empty list.

  These are NOT residue. Never list them and never let them lower a level:
  - scratches, scuffs, dents, worn or dull metal, weld marks, heat discolouration, the mottled \
pattern of galvanized metal, permanent stains in plastic;
  - reflections, glare, light streaks and shadows on polished or brushed steel;
  - water: drops, a wet shine, streaks left by washing — a washed machine that is still wet \
is clean;
  - stickers, plates, labels, inventory numbers (printed, painted or stencilled), marker \
handwriting, paint marks;
  - rust, peeling or chipped paint, cracked enamel — that is the equipment's condition, not \
its cleanliness;
  - lubricant where the machine needs it: on chains, gears, bearings, guide rails;
  - things left on or beside it that are not product: a cloth, a brush, a scraper, gloves, a \
bottle;
  - parts that are white, cream or yellow BY DESIGN: plastic or nylon rollers, cutting boards, \
belts, silicone, seals. Colour alone is never residue. Flour is a powder lying ON a surface — \
grainy, uneven, with edges and piles, dulling the shine under it; dough is a lump or a smear \
with thickness.
  A fault counts only when it is actually SEEN. If you cannot tell whether a mark is residue \
or wear, glare or water, it is not residue.

4) THE LEVELS.
  level — the equipment ITSELF, its "working" and "body" parts only:
    "clean"   — no residue on it;
    "traces"  — nothing more than specks: it has been cleaned and a few tiny leftovers remain;
    "dirty"   — at least one patch or heavy residue on it: it has not been cleaned, or it is \
in use;
    "unknown" — it cannot be judged (checkable is false, or equipment is false).
  place — the same scale for the spot it stands on: "clean", "traces", "dirty", or "unseen" \
when that spot is not in the frame or cannot be judged. The place never changes the level.{together}

5) THE INVENTORY NUMBER.
  inv — every inventory number written on the SUBJECT ITSELF, on its own housing: a plate, a \
sticker, paint or a stencil — the letters «ИНВ», «INV» or «Инв. №» and then digits. The DIGITS \
only, exactly as you read them, each number its own entry.
  - One piece of equipment can carry more than one: an older number and a newer one, a small \
plate and a large painted stencil — and one of them is often written sideways, along an edge \
of the housing. Look over every side the photo shows and give each number you can read.
  - Only a number that is physically on the subject. A number on anything else — another \
machine beside or behind it, the table, a wall, a crate — is left out, even when it is the \
easier one to read.
  - Read it digit by digit and stop at the last digit you are sure of: a part of the machine \
hides the end of a plate as often as not, and a shorter number is right where a completed one \
is wrong. Never fill in a digit from what such numbers usually look like.
  - A serial number, a model number, a phone number or a date is not an inventory number.
  None readable on the subject — an empty list.

6) THE REASON, in four languages: reason_uz (Uzbek, Latin script), reason_uz_cyrl (Uzbek, \
Cyrillic script), reason_ru (Russian), reason_en (English). One or two short plain sentences \
each, no markdown, the same meaning in all four: what residue is seen and where — or that the \
equipment is clean; for traces, name them. When it cannot be judged, say what is wrong with \
the photo (too dark, blurred, too far away); when it is not the equipment, say what the photo \
shows instead. When a photo is listed in discard, say first which photo it is, what is wrong \
with it, and that it has to be taken again so that the equipment is seen.{other}{which} Say nothing about a {ref_word} photo, the background or the \
inventory number."""


# ── what the platform makes of the answer ────────────────────────────────────
@dataclass
class Verdict:
    """One reading of one item. `status` is the answer: clean (passes) · dirty
    (clean it and photograph it again) · unclear (the photo cannot answer —
    take another). `flags` is why it did not pass, the proof reviewer's words
    where they mean the same thing."""
    status: str = "unclear"
    flags: list = field(default_factory=list)
    level: str = "unknown"
    place: str = "unseen"
    findings: list = field(default_factory=list)
    about: str = ""
    inv: list = field(default_factory=list)
    inv_state: str | None = None
    reasons: dict = field(default_factory=dict)
    photos: int = 0
    alike: str | None = None        # match / setup: same · different · unsure
    provider: str = ""
    model: str = ""

    def as_dict(self) -> dict:
        return asdict(self)


def _one_of(value, allowed: tuple, default: str) -> str:
    v = str(value or "").strip().lower()
    return v if v in allowed else default


def clean_findings(raw) -> list[dict]:
    """The model's residue list as the platform keeps it: known words only,
    one entry per part × residue (the larger size wins), the worst first."""
    best: dict[tuple[str, str], int] = {}
    for f in raw if isinstance(raw, list) else []:
        if not isinstance(f, dict):
            continue
        part = _one_of(f.get("part"), PARTS, "")
        size = _one_of(f.get("size"), SIZES, "")
        if not part or not size:
            continue
        key = (part, _one_of(f.get("residue"), RESIDUES, "other"))
        best[key] = max(best.get(key, -1), SIZES.index(size))
    rows = [{"part": p, "residue": r, "size": SIZES[s]} for (p, r), s in best.items()]
    rows.sort(key=lambda f: (-SIZES.index(f["size"]), PARTS.index(f["part"]),
                             RESIDUES.index(f["residue"])))
    return rows


def inv_digits(value) -> str:
    """An inventory number as its digits: «ИНВ-13000853» → «13000853»."""
    return re.sub(r"\D", "", str(value or ""))


def clean_inv(raw) -> list[str]:
    """What was read off the equipment, digits only, in reading order, once
    each. Two digits are not a number anybody painted on a machine."""
    out: list[str] = []
    for item in raw if isinstance(raw, list) else []:
        d = inv_digits(item)[:20]
        if len(d) >= 3 and d not in out:
            out.append(d)
    return out[:8]


def clean_discard(raw, photos: int = 0) -> list[int]:
    """The photos the model could not see the equipment in, by number, once
    each. «3», «3/3» and «PHOTO TO JUDGE 3/3» are all photo 3; a number no
    photo carries («0», a 7th of three) says nothing."""
    out: list[int] = []
    for item in raw if isinstance(raw, list) else []:
        m = re.search(r"\d+", str(item))
        n = int(m.group()[:3]) if m else 0
        if n >= 1 and (not photos or n <= photos) and n not in out:
            out.append(n)
    return sorted(out)


# How much of a number must be read before it speaks for or against an item.
_INV_MIN = 5


def inv_state(seen: list[str], expected: str) -> str | None:
    """Does a number read off the photo name THIS item?

      None      the register holds no number to compare with
      «none»    nothing readable was on the photo
      «match»   a number read IS the item's
      «partial» no whole number was read, but what was read is a part of the
                item's — a roller hides the end of a plate as often as not.
                Agreement as far as it goes: every number of the register
                opens with the same digits, so the fewer were read the less
                it says
      «other»   numbers were read and none of them is the item's

    A fact for the reader; nothing fails on it, and nothing should ever be
    LOOKED UP by it. The sheeter this was calibrated on carries two numbers —
    a plate «13000853» and a painted «13000761» — so a photo of its other side
    reads «other» about the right machine; and the painted one, written
    sideways, came back once as «13000781», one digit off and the number of a
    different machine in the same plant."""
    want = inv_digits(expected)
    if not want:
        return None
    read = [s for s in seen if len(s) >= _INV_MIN]
    if not read:
        return "none"
    if want in read:
        return "match"
    if any(len(s) < len(want) and s in want for s in read):
        return "partial"
    return "other"


def verdict(out: dict, *, inv_code: str = "", photos: int = 0,
            provider: str = "", model: str = "", mode: str = "check", kind: str = "clean") -> Verdict:
    """The model's answer → the platform's verdict. Pure: the same answer
    always gives the same verdict, so a stored answer can be judged again
    under a changed rule without a photo being read twice.

    In «match» mode a photo of plainly ANOTHER machine (`alike` different) is
    `other_machine`; in «setup» mode three photos that are not one machine are
    `mixed`. Either says nothing about dirt — like `off_topic` — and is
    «unclear»: take the photos again. «unsure» never rejects. The setup set of
    a machine NOT clean (`kind` «dirty») that shows no residue at all is
    `not_dirty` — its dirt is what it is for.

    A photo the equipment cannot be seen in (`discard`, 2026-12-25) makes the
    sending `unreadable` whatever the other photos show. Dirt seen in the
    others still reads «dirty»; an answer stored before the question was
    asked lists none and is judged as it was."""
    out = out if isinstance(out, dict) else {}
    is_equipment = out.get("equipment") is not False
    checkable = out.get("checkable") is not False
    level = _one_of(out.get("level"), LEVELS, "unknown")
    place = _one_of(out.get("place"), PLACE_LEVELS, "unseen")
    findings = clean_findings(out.get("findings"))
    alike = _one_of(out.get("alike"), ALIKE, "unsure") if mode in ("match", "setup") else None
    discard = clean_discard(out.get("discard"), photos)
    other = alike == "different"

    flags: list[str] = []
    if not is_equipment:
        # Whatever was graded was not equipment: nothing about dirt is said.
        flags.append("off_topic")
    elif other:
        # Not the registered machine / not one machine: its dirt is not the question.
        flags.append("other_machine" if mode == "match" else "mixed")
    else:
        if level == "dirty":
            flags.append("dirty")
        elif not checkable or level == "unknown":
            flags.append("unreadable")
        if discard:
            # a photo the equipment is not seen in: the sending is not one to
            # keep, whatever the others show — beside «dirty» too, so that the
            # unclean setup set never registers a blur as its reference
            flags.append("unreadable")
        if PLACE_COUNTS and place == "dirty":
            flags.append("dirty_place")
        if mode == "setup" and kind == "dirty" and not flags and level == "clean":
            flags.append("not_dirty")
    flags = [f for f in FLAGS if f in flags]

    if not flags:
        status = "clean"
    elif "dirty" in flags or "dirty_place" in flags:
        status = "dirty"
    else:
        status = "unclear"

    graded = is_equipment and not other
    seen = clean_inv(out.get("inv")) if is_equipment else []
    return Verdict(
        status=status, flags=flags, level=level if graded else "unknown",
        place=place if graded else "unseen",
        findings=findings if graded else [],
        about=" ".join(str(out.get("about") or "").split())[:120],
        inv=seen, inv_state=inv_state(seen, inv_code),
        reasons={l: (str(out.get(f"reason_{l}") or "").strip()[:1500] or None) for l in LANGS},
        photos=photos, provider=provider, model=model, alike=alike,
    )


# ── the call ─────────────────────────────────────────────────────────────────
def _upright(raw: bytes, mime: str) -> tuple[bytes, str]:
    """A photo the way it was taken. A phone stores a portrait shot lying on
    its side with a note saying «turn me»; the resize on the way to the model
    (`gemini.shrink_image`) drops the note, and the model is then shown a
    machine on its side. A web upload already arrives upright
    (`leader_checklist.normalize_image`) and passes through untouched — this
    is for the caller that hands over a file as the camera wrote it."""
    try:
        from PIL import Image, ImageOps
        img = Image.open(io.BytesIO(raw))
        if (img.getexif().get(0x0112) or 1) == 1:
            return raw, mime
        buf = io.BytesIO()
        ImageOps.exif_transpose(img).convert("RGB").save(buf, format="JPEG", quality=92)
        return buf.getvalue(), "image/jpeg"
    except Exception:  # noqa: BLE001 — an odd file is the transport's to refuse, not ours
        return raw, mime


def active(db=None):
    """The judge's assignment right now (`ai_features.Assign`)."""
    return ai_features.resolve(FEATURE, db)


def available() -> bool:
    return bool(active().key)


def judge(images: list, *, name: str = "", inv_code: str = "", note: str = "",
          references: list | tuple = (), machine: list | tuple = (), dirty: list | tuple = (),
          assign=None) -> Verdict:
    """Judge ONE item from its photos.

    `images` — [(bytes, mime), …], the photos filed for it (the first
    `MAX_IMAGES` are read). `name` — what the register calls it,
    sent only with no `machine` / `dirty` photos (2026-12-17 —
    :func:`prompt`); `inv_code` — its inventory number there, compared with what is read off the photo and
    never shown to the model; `note` — the plant's own rule for this item,
    where one is written; `references` — [(bytes, mime, "clean" | "dirty"), …],
    photos of this kind of equipment in a known state; `machine` —
    [(bytes, mime), …], THIS machine's own setup photos of it clean, `dirty`
    of it not clean («match» mode: a photo of another machine is
    `other_machine`). Given, they take the references' place.

    Raises the AI callers' errors (`gemini.GeminiError`; `GeminiQuotaError`
    means stop and try later) and ValueError when no photo is given."""
    images = [(i[0], i[1]) for i in images or [] if i and i[0]]
    if not images:
        raise ValueError("no photos to judge")
    omitted = max(0, len(images) - MAX_IMAGES)
    images = [_upright(raw, mime) for raw, mime in images[:MAX_IMAGES]]
    own = [_upright(m[0], m[1]) for m in machine or [] if m and m[0]][:MAX_MACHINE]
    own_dirty = [_upright(m[0], m[1]) for m in dirty or [] if m and m[0]][:MAX_MACHINE]
    refs = [] if own or own_dirty else [
        (*_upright(r[0], r[1]), "dirty" if (r[2] if len(r) > 2 else "") == "dirty" else "clean")
        for r in references or [] if r and r[0]][:MAX_REFERENCES]
    mode = "match" if own or own_dirty else "check"
    a = assign or active()
    labels = image_labels([r[2] for r in refs], len(images), machine=len(own), dirty=len(own_dirty))
    sent = [(raw, mime, label) for (raw, mime), label in
            zip(own + own_dirty + [(r[0], r[1]) for r in refs] + images, labels)]
    out = ai_features.generate_json(
        FEATURE,
        prompt(n_images=len(images), name=name, note=note, references=[r[2] for r in refs],
               omitted=omitted, machine=len(own), dirty=len(own_dirty), mode=mode),
        sent, schema(mode), assign=a)
    return verdict(out, inv_code=inv_code, photos=len(images),
                   provider=a.provider, model=a.model, mode=mode)


def judge_setup(images: list, *, name: str = "", kind: str = "clean",
                machine: list | tuple = (), dirty: list | tuple = (), assign=None) -> Verdict:
    """Read one set of the photos an Automation Specialist registers a machine
    with (2026-12-16): the machine CLEAN (`kind` «clean») or NOT clean
    («dirty»). Are they ONE machine — the machine of its other set, given as
    `machine` (clean) / `dirty` photos when it has one (`mixed` when not) —
    readable, and clean / showing residue? :func:`setup_ok` says whether it
    registers. `name` is NOT sent (2026-12-17 — :func:`prompt`): a set is
    never refused for not looking like the register's name. Raises as
    :func:`judge` does."""
    images = [(i[0], i[1]) for i in images or [] if i and i[0]]
    if not images:
        raise ValueError("no photos to judge")
    kind = kind if kind in SET_KINDS else "clean"
    images = [_upright(raw, mime) for raw, mime in images[:MAX_MACHINE]]
    own = [_upright(m[0], m[1]) for m in machine or [] if m and m[0]][:MAX_MACHINE]
    own_dirty = [_upright(m[0], m[1]) for m in dirty or [] if m and m[0]][:MAX_MACHINE]
    a = assign or active()
    labels = image_labels([], len(images), machine=len(own), dirty=len(own_dirty))
    out = ai_features.generate_json(
        FEATURE, prompt(n_images=len(images), name=name, mode="setup", kind=kind,
                        machine=len(own), dirty=len(own_dirty)),
        [(raw, mime, label) for (raw, mime), label in zip(own + own_dirty + images, labels)],
        schema("setup"), assign=a)
    return verdict(out, photos=len(images), provider=a.provider, model=a.model, mode="setup", kind=kind)


def setup_ok(v: Verdict | dict, kind: str = "clean") -> bool:
    """Does a setup verdict register the machine's set of `kind`? One machine,
    judged, and clean — or, for the set of it NOT clean, residue seen
    (traces are enough; «dirty» is what that set is for)."""
    d = v.as_dict() if isinstance(v, Verdict) else (v or {})
    flags = d.get("flags") or []
    if kind == "dirty":
        return not [f for f in flags if f not in ("dirty", "dirty_place")] and d.get("level") in ("traces", "dirty")
    return d.get("status") == "clean" and not flags
