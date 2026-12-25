"""«Is this equipment clean?» (2026-12-05) — the question the model is asked,
the rules the platform keeps for itself, the bench an admin tries it on and the
one-shot that switched the feature on (docs/equipment-clean.md).

No test here calls a model: what a model SAYS about a photo is measured on the
bench, with photos. These hold the half that is ours — that the question is the
one that was calibrated, and that an answer always becomes the same verdict.
"""
import io
import re
import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import action_log, ai_features, equipment_clean as ec
from app.services.gemini import GeminiError


def _answer(**over) -> dict:
    out = {"about": "xamir yoyish apparati", "checkable": True, "equipment": True, "findings": [],
           "inv": [], "level": "clean", "place": "clean", "reason_en": "Clean.",
           "reason_ru": "Чисто.", "reason_uz": "Toza.", "reason_uz_cyrl": "Тоза."}
    out.update(over)
    return out


def _f(part, residue, size) -> dict:
    return {"part": part, "residue": residue, "size": size}


def _jpeg(size=(40, 20), orientation=None) -> bytes:
    from PIL import Image
    img = Image.new("RGB", size, (200, 200, 200))
    buf = io.BytesIO()
    if orientation:
        exif = Image.Exif()
        exif[0x0112] = orientation
        img.save(buf, format="JPEG", exif=exif)
    else:
        img.save(buf, format="JPEG")
    return buf.getvalue()


def _size(data: bytes) -> tuple:
    from PIL import Image
    return Image.open(io.BytesIO(data)).size


# The six photos the operator sent on 5 Dec — «1st 3 unclean, the last 3 clean» —
# as a model answered them on the shipped question (the grades, the residue and
# the numbers it read; the sentences left out). One Bogazici dough sheeter that
# carries TWO inventory numbers: a plate «13000853» and a painted «13000761».
SIX = {
    1: dict(level="dirty", place="dirty", inv=["13000853", "13000781"],
            findings=[_f("working", "flour", "heavy"), _f("body", "flour", "patch"),
                      _f("place", "flour", "heavy"), _f("place", "dough", "patch")]),
    2: dict(level="dirty", place="dirty", inv=["1300085"],
            findings=[_f("working", "flour", "patch"), _f("body", "flour", "patch"),
                      _f("place", "flour", "heavy")]),
    3: dict(level="dirty", place="dirty", inv=[],
            findings=[_f("body", "flour", "patch"), _f("working", "flour", "patch"),
                      _f("place", "flour", "heavy")]),
    4: dict(level="clean", place="clean", inv=["13000853"], findings=[]),
    5: dict(level="clean", place="traces", inv=[], findings=[_f("place", "flour", "specks")]),
    6: dict(level="clean", place="clean", inv=["13000761"], findings=[]),
}


class QuestionTest(unittest.TestCase):
    def test_one_photo_is_asked_about_in_the_singular(self):
        text = ec.prompt(n_images=1)
        self.assertIn("You are given one photo of one piece of equipment, right after its label: "
                      "«PHOTO TO JUDGE 1/1».", text)
        self.assertIn("the one piece of equipment the photo is about: the machine or item that "
                      "fills the frame", text)
        self.assertNotIn("the photos", text)
        self.assertNotIn("SAME equipment", text)
        self.assertNotIn("REFERENCE", text)

    def test_several_photos_are_sides_of_one_item(self):
        text = ec.prompt(n_images=3)
        self.assertIn("You are given 3 photos of one piece of equipment, each right after its "
                      "label: «PHOTO TO JUDGE 1/3» … «PHOTO TO JUDGE 3/3».", text)
        self.assertIn("The photos show the SAME equipment from different sides", text)
        self.assertIn("«2-rasm» is «PHOTO TO JUDGE 2/3»", text)

    def test_a_named_item_is_the_subject_and_only_it_can_be_the_wrong_kind(self):
        named = ec.prompt(n_images=1, name="  Testoraskatka   Xitoy ")
        self.assertIn("EQUIPMENT (as the plant's register names it): Testoraskatka Xitoy", named)
        self.assertIn("the photo is about: the equipment named above.", named)
        self.assertIn("plainly a different kind of thing than the equipment named above", named)
        # … and a register's name is as often a brand as a kind
        self.assertIn("may be a brand, a model or a local word you do not know", named)
        bare = ec.prompt(n_images=1)
        self.assertNotIn("named above", bare)
        self.assertNotIn("register", bare)

    def test_no_number_is_ever_shown_to_the_model(self):
        # A number it expects is a number it will «read»: no example, no item's own.
        for text in (ec.prompt(n_images=1), ec.prompt(n_images=4, name="Mikser", note="Har kuni yuviladi",
                                                       references=["clean", "dirty"], omitted=2)):
            self.assertIsNone(re.search(r"\d{5,}", text), text)
        self.assertIn("«ИНВ», «INV» or «Инв. №»", ec.prompt(n_images=1))

    def test_every_number_on_the_machine_is_asked_for(self):
        text = ec.prompt(n_images=1)
        self.assertIn("every inventory number written on the SUBJECT ITSELF", text)
        self.assertIn("each number its own entry", text)
        self.assertIn("One piece of equipment can carry more than one", text)
        self.assertIn("stop at the last digit you are sure of", text)
        self.assertIn("another machine beside or behind it", text)

    def test_what_is_not_residue_is_named(self):
        text = ec.prompt(n_images=1)
        for words in ("reflections, glare", "a washed machine that is still wet is clean",
                      "white, cream or yellow BY DESIGN", "rust, peeling or chipped paint",
                      "A fault counts only when it is actually SEEN"):
            self.assertIn(words, text)
        self.assertIn("The place never changes the level.", text)

    def test_references_are_shown_and_never_judged(self):
        text = ec.prompt(n_images=2, references=["clean"])
        self.assertIn("You are given 1 REFERENCE photo and then 2 photos to judge.", text)
        self.assertIn("«REFERENCE 1/1», then «PHOTO TO JUDGE 1/2» … «PHOTO TO JUDGE 2/2»", text)
        self.assertIn("A reference is NEVER judged", text)
        self.assertIn("2 REFERENCE photos", ec.prompt(n_images=1, references=["clean", "dirty"]))

    def test_a_plants_own_rule_and_the_photos_left_out_are_said(self):
        text = ec.prompt(n_images=4, note="Tasma  har kuni\nyuviladi", omitted=2)
        self.assertIn("THE PLANT'S OWN RULE FOR THIS EQUIPMENT — it outranks the general rules "
                      "below: Tasma har kuni yuviladi", text)
        self.assertIn("only the first 4 are here (2 not sent)", text)
        self.assertNotIn("PLANT'S OWN RULE", ec.prompt(n_images=1))

    def test_each_image_is_named_right_before_it(self):
        self.assertEqual(ec.image_labels([], 1), ["PHOTO TO JUDGE 1/1"])
        self.assertEqual(ec.image_labels(["clean", "dirty"], 2), [
            "REFERENCE 1/2 — this kind of equipment when it is CLEAN. Not judged.",
            "REFERENCE 2/2 — this kind of equipment when it is DIRTY. Not judged.",
            "PHOTO TO JUDGE 1/2", "PHOTO TO JUDGE 2/2"])

    def test_the_evidence_is_written_before_the_grade(self):
        keys = list(ec.SCHEMA["properties"])
        # alphabetical order IS the order asked for: one provider writes the
        # properties as listed, another sorts them
        self.assertEqual(keys, sorted(keys))
        self.assertLess(keys.index("findings"), keys.index("level"))
        self.assertLess(keys.index("equipment"), keys.index("findings"))
        self.assertEqual(ec.SCHEMA["required"], keys)
        self.assertEqual(ec.SCHEMA["properties"]["level"]["enum"], list(ec.LEVELS))
        self.assertEqual(ec.SCHEMA["properties"]["findings"]["items"]["properties"]["size"]["enum"],
                         list(ec.SIZES))


class VerdictTest(unittest.TestCase):
    def test_the_six_photos(self):
        got = {n: ec.verdict(_answer(**a), inv_code="13000853") for n, a in SIX.items()}
        self.assertEqual({n: v.status for n, v in got.items()},
                         {1: "dirty", 2: "dirty", 3: "dirty", 4: "clean", 5: "clean", 6: "clean"})
        self.assertEqual({n: v.flags for n, v in got.items()},
                         {1: ["dirty"], 2: ["dirty"], 3: ["dirty"], 4: [], 5: [], 6: []})
        # photo 5: a few specks on the table under a clean machine are shown, and cost nothing
        self.assertEqual((got[5].level, got[5].place), ("clean", "traces"))
        self.assertEqual(got[5].findings, [_f("place", "flour", "specks")])
        # the numbers: the plate read whole, read in part, not in the frame, and the other side
        self.assertEqual({n: v.inv_state for n, v in got.items()},
                         {1: "match", 2: "partial", 3: "none", 4: "match", 5: "none", 6: "other"})

    def test_a_few_specks_are_not_a_dirty_machine(self):
        v = ec.verdict(_answer(level="traces", findings=[_f("body", "flour", "specks")]))
        self.assertEqual((v.status, v.flags, v.level), ("clean", [], "traces"))

    def test_only_a_dirty_level_fails(self):
        v = ec.verdict(_answer(level="dirty", findings=[_f("working", "dough", "patch")]))
        self.assertEqual((v.status, v.flags), ("dirty", ["dirty"]))

    def test_the_spot_it_stands_on_costs_nothing_until_the_rule_says_so(self):
        answer = _answer(level="clean", place="dirty", findings=[_f("place", "flour", "heavy")])
        v = ec.verdict(answer)
        self.assertEqual((v.status, v.flags, v.place), ("clean", [], "dirty"))
        # the same stored answer, judged again under the other rule — no photo read twice
        with mock.patch.object(ec, "PLACE_COUNTS", True):
            v = ec.verdict(answer)
            self.assertEqual((v.status, v.flags), ("dirty", ["dirty_place"]))
            both = ec.verdict(_answer(level="dirty", place="dirty"))
            self.assertEqual(both.flags, ["dirty", "dirty_place"])

    def test_a_photo_that_cannot_answer_is_unclear_never_clean(self):
        for answer in (_answer(checkable=False, level="unknown"),
                       _answer(checkable=False, level="clean"),      # «clean» of a black frame
                       _answer(level="unknown"),
                       _answer(level="filthy"),                      # a word that is no level
                       {}, None, "clean", []):
            v = ec.verdict(answer)
            self.assertEqual((v.status, v.flags), ("unclear", ["unreadable"]), answer)

    def test_a_photo_that_does_not_show_the_equipment_is_never_accepted(self):
        """2026-12-25, the operator on a round passed with a blurred frame among
        its three: «If the equipment is not visible do not accept it.» One
        photo listed fails the sending, whatever the others show."""
        v = ec.verdict(_answer(discard=["3"]), photos=3)
        self.assertEqual((v.status, v.flags), ("unclear", ["unreadable"]))
        # dirt seen in the others still reads dirty
        v = ec.verdict(_answer(level="dirty", discard=["PHOTO TO JUDGE 3/3"]), photos=3)
        self.assertEqual((v.status, v.flags), ("dirty", ["unreadable", "dirty"]))
        # neither setup set registers a blur as the machine's reference
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same", discard=["1"]),
                                                mode="setup", photos=3)))
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same", level="dirty", discard=["2/3"]),
                                                mode="setup", kind="dirty", photos=3), "dirty"))
        # nothing listed, a number no photo carries, an answer from before the question
        for answer in (_answer(discard=[]), _answer(discard=["7", "0", "none", None]), _answer()):
            self.assertEqual(ec.verdict(answer, photos=3).flags, [], answer)
        self.assertEqual(ec.clean_discard(["3", "3/3", "1", 2, "x"], 3), [1, 2, 3])
        # asked per photo, and of one photo too
        self.assertIn("ON ITS OWN", ec.prompt(n_images=3))
        self.assertIn("«3» for «PHOTO TO JUDGE 3/3»", ec.prompt(n_images=3, machine=3, dirty=3, mode="match"))
        self.assertIn("«1» for «PHOTO TO JUDGE 1/1»", ec.prompt(n_images=1))
        self.assertIn("discard", ec.SCHEMA["required"])
        self.assertIn("discard", ec.MATCH_SCHEMA["required"])

    def test_dirt_seen_in_a_poor_photo_still_counts(self):
        v = ec.verdict(_answer(checkable=False, level="dirty"))
        self.assertEqual((v.status, v.flags), ("dirty", ["dirty"]))

    def test_what_is_not_equipment_is_graded_for_nothing(self):
        v = ec.verdict(_answer(equipment=False, about="hisobot hujjati", level="dirty", place="dirty",
                               findings=[_f("working", "flour", "heavy")], inv=["13000853"]),
                       inv_code="13000853")
        self.assertEqual((v.status, v.flags), ("unclear", ["off_topic"]))
        self.assertEqual((v.level, v.place, v.findings, v.inv), ("unknown", "unseen", [], []))
        self.assertEqual(v.inv_state, "none")
        self.assertEqual(v.about, "hisobot hujjati")

    def test_the_models_words_are_tidied(self):
        v = ec.verdict(_answer(level=" DIRTY ", place="Traces", about="  xamir   yoyish\napparati " + "x" * 200,
                               reason_uz="  Un bor.  ", reason_ru="", reason_en=None),
                       photos=2, provider="claude", model="m")
        self.assertEqual((v.level, v.place), ("dirty", "traces"))
        self.assertTrue(v.about.startswith("xamir yoyish apparati x"))
        self.assertEqual(len(v.about), 120)
        self.assertEqual(v.reasons, {"uz": "Un bor.", "uz_cyrl": "Тоза.", "ru": None, "en": None})
        self.assertEqual((v.photos, v.provider, v.model), (2, "claude", "m"))
        self.assertEqual(set(v.as_dict()), {"status", "flags", "level", "place", "findings", "about", "alike",
                                            "inv", "inv_state", "reasons", "photos", "provider", "model"})

    def test_another_machine_is_sent_again_and_its_dirt_is_not_the_question(self):
        """«Different kind or look» (2026-12-16): against the machine's own setup
        photos, a plainly different machine is `other_machine` — unclear, the
        round sent again; «unsure» never rejects; the bench's reading ignores it."""
        dirty = dict(level="dirty", place="dirty", findings=[_f("working", "flour", "heavy")])
        v = ec.verdict(_answer(alike="different", **dirty), mode="match")
        self.assertEqual((v.status, v.flags, v.alike), ("unclear", ["other_machine"], "different"))
        self.assertEqual((v.level, v.place, v.findings), ("unknown", "unseen", []))
        self.assertEqual(ec.verdict(_answer(alike="unsure"), mode="match").status, "clean")
        self.assertEqual(ec.verdict(_answer(alike="bogus"), mode="match").alike, "unsure")
        self.assertEqual(ec.verdict(_answer(alike="same", **dirty), mode="match").flags, ["dirty"])
        # not equipment at all stays off_topic, whatever it is compared with
        self.assertEqual(ec.verdict(_answer(equipment=False, alike="different"), mode="match").flags,
                         ["off_topic"])
        v = ec.verdict(_answer(alike="different"))
        self.assertEqual((v.status, v.alike), ("clean", None))

    def test_a_setup_is_one_clean_readable_machine(self):
        ok = ec.verdict(_answer(alike="same"), mode="setup")
        self.assertTrue(ec.setup_ok(ok))
        self.assertTrue(ec.setup_ok(ok.as_dict()))
        mixed = ec.verdict(_answer(alike="different"), mode="setup")
        self.assertEqual((mixed.status, mixed.flags), ("unclear", ["mixed"]))
        self.assertFalse(ec.setup_ok(mixed))
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same", level="dirty"), mode="setup")))
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same", checkable=False), mode="setup")))
        self.assertTrue(ec.setup_ok(ec.verdict(_answer(alike="unsure", level="traces"), mode="setup")))
        self.assertFalse(ec.setup_ok(None))

    def test_the_unclean_set_must_show_residue_on_the_same_machine(self):
        """3 clean + 3 unclean (2026-12-16): the unclean set registers when it is
        the machine of the clean set and residue is SEEN — traces are enough;
        one that looks clean is `not_dirty`, and neither set passes for the other."""
        dirty = dict(level="dirty", findings=[_f("working", "flour", "heavy")])
        v = ec.verdict(_answer(alike="same", **dirty), mode="setup", kind="dirty")
        self.assertEqual(v.flags, ["dirty"])
        self.assertTrue(ec.setup_ok(v, "dirty"))
        self.assertTrue(ec.setup_ok(v.as_dict(), "dirty"))
        self.assertFalse(ec.setup_ok(v, "clean"))
        traces = ec.verdict(_answer(alike="unsure", level="traces"), mode="setup", kind="dirty")
        self.assertTrue(ec.setup_ok(traces, "dirty"))
        looks_clean = ec.verdict(_answer(alike="same"), mode="setup", kind="dirty")
        self.assertEqual((looks_clean.status, looks_clean.flags), ("unclear", ["not_dirty"]))
        self.assertFalse(ec.setup_ok(looks_clean, "dirty"))
        other = ec.verdict(_answer(alike="different", **dirty), mode="setup", kind="dirty")
        self.assertEqual(other.flags, ["mixed"])
        self.assertFalse(ec.setup_ok(other, "dirty"))
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same", checkable=False, level="unknown"),
                                                mode="setup", kind="dirty"), "dirty"))
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(equipment=False), mode="setup", kind="dirty"), "dirty"))
        # the clean set is unchanged, and «not dirty» belongs to the unclean set alone
        self.assertFalse(ec.setup_ok(ec.verdict(_answer(alike="same"), mode="setup"), "dirty"))
        self.assertEqual(ec.verdict(_answer(alike="same"), mode="setup").flags, [])
        self.assertEqual(ec.verdict(_answer(alike="same"), mode="match").flags, [])


class FindingsTest(unittest.TestCase):
    def test_one_entry_per_part_and_residue_the_worst_first(self):
        got = ec.clean_findings([
            _f("place", "flour", "specks"), _f("body", "flour", "patch"), _f("body", "flour", "specks"),
            _f("working", "dough", "heavy"), _f("body", "FLOUR", " Heavy "), _f("working", "grease", "patch"),
        ])
        self.assertEqual(got, [_f("working", "dough", "heavy"), _f("body", "flour", "heavy"),
                               _f("working", "grease", "patch"), _f("place", "flour", "specks")])

    def test_words_the_platform_does_not_know(self):
        got = ec.clean_findings([_f("working", "glitter", "patch"),      # an unknown residue is «other»
                                 _f("roof", "flour", "patch"),           # an unknown part is dropped
                                 _f("body", "flour", "enormous"),        # … and an unknown size
                                 "flour", None, {"part": "body"}])
        self.assertEqual(got, [_f("working", "other", "patch")])
        self.assertEqual(ec.clean_findings(None), [])
        self.assertEqual(ec.clean_findings("flour everywhere"), [])


class InventoryTest(unittest.TestCase):
    def test_a_number_is_its_digits(self):
        self.assertEqual(ec.inv_digits("ИНВ-13000853"), "13000853")
        self.assertEqual(ec.inv_digits(" Инв. № 1300 0853 "), "13000853")
        self.assertEqual(ec.inv_digits(None), "")

    def test_what_was_read_is_kept_once_each_in_reading_order(self):
        self.assertEqual(ec.clean_inv(["ИНВ-13000853", "13000853", "12", None, "INV 13000761", 785]),
                         ["13000853", "13000761", "785"])
        self.assertEqual(ec.clean_inv("13000853"), [])
        self.assertEqual(len(ec.clean_inv([str(10_000 + i) for i in range(20)])), 8)
        self.assertEqual(ec.clean_inv(["1" * 40]), ["1" * 20])

    def test_does_a_number_read_name_this_item(self):
        s = ec.inv_state
        self.assertIsNone(s(["13000853"], ""))                  # the register holds none
        self.assertIsNone(s(["13000853"], "б/н"))
        self.assertEqual(s([], "13000853"), "none")
        self.assertEqual(s(["1300"], "13000853"), "none")       # too little read to say anything
        self.assertEqual(s(["13000853"], "ИНВ-13000853"), "match")
        self.assertEqual(s(["13000761"], "13000853"), "other")
        self.assertEqual(s(["130008531"], "13000853"), "other")  # longer than the item's own

    def test_a_number_read_in_part_agrees_only_as_far_as_it_goes(self):
        s = ec.inv_state
        self.assertEqual(s(["1300085"], "13000853"), "partial")  # a roller hides the last digit
        self.assertEqual(s(["13000"], "13000853"), "partial")    # … true, and worth little
        self.assertEqual(s(["1300078"], "13000853"), "other")    # the part that was read differs

    def test_one_machine_two_numbers(self):
        s = ec.inv_state
        # the plate and the painted one together: either being the register's is a match
        self.assertEqual(s(["13000853", "13000761"], "13000853"), "match")
        self.assertEqual(s(["13000853", "13000761"], "13000761"), "match")
        # the painted one misread by a digit beside the plate read right
        self.assertEqual(s(["13000853", "13000781"], "13000853"), "match")
        self.assertEqual(s(["13000781", "1300085"], "13000853"), "partial")
        # the other side of the right machine: a fact for the reader, never a failure
        v = ec.verdict(_answer(inv=["13000761"]), inv_code="13000853")
        self.assertEqual((v.status, v.flags, v.inv_state), ("clean", [], "other"))


class UprightTest(unittest.TestCase):
    def test_a_photo_lying_on_its_side_is_stood_up(self):
        raw = _jpeg((40, 20), orientation=6)
        out, mime = ec._upright(raw, "image/jpeg")
        self.assertEqual((_size(out), mime), ((20, 40), "image/jpeg"))

    def test_an_upright_photo_passes_through_untouched(self):
        raw = _jpeg((40, 20))
        self.assertIs(ec._upright(raw, "image/jpeg")[0], raw)
        marked = _jpeg((40, 20), orientation=1)
        self.assertIs(ec._upright(marked, "image/jpeg")[0], marked)

    def test_an_odd_file_is_the_transports_to_refuse(self):
        self.assertEqual(ec._upright(b"not an image", "image/png"), (b"not an image", "image/png"))


def _assign(key="k"):
    return ai_features.Assign("equipment", "claude" if key else "", "claude-sonnet-5-5" if key else "",
                              key, "1" if key else None, "", "", "row" if key else "off")


class JudgeTest(unittest.TestCase):
    def _judge(self, images, answer=None, **kw):
        with mock.patch.object(ai_features, "generate_json", return_value=answer or _answer()) as call:
            v = ec.judge(images, assign=_assign(), **kw)
        return v, call

    def test_the_photos_go_out_labelled_references_first(self):
        photo, side, ref = _jpeg((40, 20)), _jpeg((20, 40)), _jpeg((30, 30))
        v, call = self._judge([(photo, "image/jpeg"), (side, "image/jpeg")], name="Mikser",
                              inv_code="13000853", references=[(ref, "image/jpeg", "dirty")])
        feature, text, sent, schema = call.call_args.args
        self.assertEqual(feature, "equipment")
        self.assertIs(schema, ec.SCHEMA)
        self.assertEqual(call.call_args.kwargs["assign"], _assign())
        self.assertEqual(sent, [
            (ref, "image/jpeg", "REFERENCE 1/1 — this kind of equipment when it is DIRTY. Not judged."),
            (photo, "image/jpeg", "PHOTO TO JUDGE 1/2"), (side, "image/jpeg", "PHOTO TO JUDGE 2/2")])
        self.assertEqual(text, ec.prompt(n_images=2, name="Mikser", references=["dirty"]))
        # the item's own number is compared afterwards and never shown
        self.assertNotIn("13000853", text)
        self.assertEqual((v.photos, v.provider, v.model), (2, "claude", "claude-sonnet-5-5"))

    def test_the_machine_s_own_photos_go_first_and_ask_if_it_is_that_machine(self):
        own, photo, ref = _jpeg((30, 30)), _jpeg((40, 20)), _jpeg((20, 20))
        v, call = self._judge([(photo, "image/jpeg")], _answer(alike="different"), name="Mikser",
                              references=[(ref, "image/jpeg", "dirty")],
                              machine=[(own, "image/jpeg")] * 4)
        _feature, text, sent, schema = call.call_args.args
        self.assertIs(schema, ec.MATCH_SCHEMA)
        mark = ("— THE machine these photos must show, photographed clean when it was registered. "
                "Not judged.")
        # the machine's own photos take the generic references' place, three at most
        self.assertEqual([x[2] for x in sent], [f"MACHINE 1/3 {mark}", f"MACHINE 2/3 {mark}",
                                                f"MACHINE 3/3 {mark}", "PHOTO TO JUDGE 1/1"])
        self.assertEqual(text, ec.prompt(n_images=1, name="Mikser", machine=3, mode="match"))
        self.assertIn("alike — is the subject", text)
        self.assertIn("Say nothing about a MACHINE photo", text)
        self.assertEqual((v.status, v.flags), ("unclear", ["other_machine"]))

    def test_the_bench_question_is_unchanged_without_the_machine(self):
        text = ec.prompt(n_images=2, name="Mikser", references=["clean"])
        self.assertNotIn("alike", text)
        self.assertEqual(ec.schema("check"), ec.SCHEMA)
        # the answer keys are asked in their sorted order: alike right after about
        self.assertEqual(sorted(ec.MATCH_SCHEMA["properties"])[:3], ["about", "alike", "checkable"])
        self.assertEqual(set(ec.MATCH_SCHEMA["properties"]) - set(ec.SCHEMA["properties"]), {"alike"})

    def test_a_setup_asks_if_the_photos_are_one_machine(self):
        shots = [(_jpeg((30 + i, 30)), "image/jpeg") for i in range(4)]
        with mock.patch.object(ai_features, "generate_json", return_value=_answer(alike="same")) as call:
            v = ec.judge_setup(shots, name="Mikser", assign=_assign())
        _feature, text, sent, schema = call.call_args.args
        self.assertIs(schema, ec.MATCH_SCHEMA)
        self.assertEqual([x[2] for x in sent], ["PHOTO TO JUDGE 1/3", "PHOTO TO JUDGE 2/3", "PHOTO TO JUDGE 3/3"])
        self.assertEqual(text, ec.prompt(n_images=3, name="Mikser", mode="setup"))
        self.assertIn("REGISTER one piece of equipment", text)
        self.assertTrue(ec.setup_ok(v))
        # 2026-12-17: a setup is never told the register's name, so the photos
        # are never refused for not looking like it; nor is a daily round of
        # a set-up machine — only the bench («check») still is
        self.assertNotIn("Mikser", text)
        self.assertNotIn("different kind of thing", text)
        self.assertEqual(text, ec.prompt(n_images=3, mode="setup"))
        self.assertNotIn("Mikser", ec.prompt(n_images=3, name="Mikser", mode="setup", kind="dirty", machine=3))
        daily = ec.prompt(n_images=1, name="Mikser", mode="match", machine=3, dirty=3)
        self.assertNotIn("Mikser", daily)
        self.assertNotIn("different kind of thing", daily)
        self.assertEqual(daily, ec.prompt(n_images=1, mode="match", machine=3, dirty=3))
        self.assertIn("the machine of the MACHINE photos — where several stand in the frame", daily)
        self.assertNotIn("Mikser", ec.prompt(n_images=1, name="Mikser", mode="match", machine=3))
        self.assertIn("Mikser", ec.prompt(n_images=1, name="Mikser"))
        self.assertIn("different kind of thing", ec.prompt(n_images=1, name="Mikser"))
        with self.assertRaises(ValueError):
            ec.judge_setup([], assign=_assign())

    def test_an_unclean_set_is_judged_beside_the_clean_one(self):
        own = [(_jpeg((50 + i, 30)), "image/jpeg") for i in range(3)]
        shots = [(_jpeg((30 + i, 30)), "image/jpeg") for i in range(3)]
        answer = _answer(alike="same", level="dirty", findings=[_f("working", "flour", "heavy")])
        with mock.patch.object(ai_features, "generate_json", return_value=answer) as call:
            v = ec.judge_setup(shots, name="Mikser", kind="dirty", machine=own, assign=_assign())
        _feature, text, sent, schema = call.call_args.args
        self.assertIs(schema, ec.MATCH_SCHEMA)
        self.assertEqual([x[0] for x in sent], [o[0] for o in own] + [x[0] for x in shots])
        self.assertEqual([x[2].split(" —")[0] for x in sent],
                         ["MACHINE 1/3", "MACHINE 2/3", "MACHINE 3/3",
                          "PHOTO TO JUDGE 1/3", "PHOTO TO JUDGE 2/3", "PHOTO TO JUDGE 3/3"])
        self.assertEqual(text, ec.prompt(n_images=3, name="Mikser", mode="setup", kind="dirty", machine=3))
        self.assertIn("NOT CLEAN — before its cleaning", text)
        self.assertIn("MEANT to show the machine not clean", text)
        self.assertTrue(ec.setup_ok(v, "dirty"))
        # the clean set sent after the unclean one: judged beside THAT set
        with mock.patch.object(ai_features, "generate_json", return_value=_answer(alike="same")) as call:
            v = ec.judge_setup(shots, name="Mikser", kind="clean", dirty=own, assign=_assign())
        _feature, text, sent, _schema = call.call_args.args
        self.assertEqual(sent[0][2], "MACHINE DIRTY 1/3 — THE machine these photos must show, NOT clean, "
                                     "photographed before its cleaning when it was registered. Not judged.")
        self.assertNotIn("MEANT to show the machine not clean", text)
        self.assertIn("CLEAN — cleaned, ready for work", text)
        self.assertTrue(ec.setup_ok(v))

    def test_a_daily_photo_is_judged_beside_both_sets(self):
        clean = [(_jpeg((50 + i, 30)), "image/jpeg") for i in range(3)]
        dirty = [(_jpeg((60 + i, 30)), "image/jpeg") for i in range(3)]
        photo = _jpeg((40, 20))
        v, call = self._judge([(photo, "image/jpeg")], _answer(alike="same"), name="Mikser",
                              machine=clean, dirty=dirty)
        _feature, text, sent, schema = call.call_args.args
        self.assertIs(schema, ec.MATCH_SCHEMA)
        self.assertEqual([x[2].split(" —")[0] for x in sent],
                         ["MACHINE 1/3", "MACHINE 2/3", "MACHINE 3/3",
                          "MACHINE DIRTY 1/3", "MACHINE DIRTY 2/3", "MACHINE DIRTY 3/3", "PHOTO TO JUDGE 1/1"])
        self.assertEqual(sent[3][2], "MACHINE DIRTY 1/3 — the same machine NOT clean, photographed before "
                                     "its cleaning when it was registered. Not judged.")
        self.assertEqual(text, ec.prompt(n_images=1, name="Mikser", machine=3, dirty=3, mode="match"))
        self.assertIn("belongs to the machine and is never residue", text)
        self.assertEqual(v.status, "clean")

    def test_the_number_read_is_set_against_the_registers(self):
        v, _ = self._judge([(_jpeg(), "image/jpeg")], _answer(inv=["ИНВ-13000853"]), inv_code="13000853")
        self.assertEqual((v.inv, v.inv_state), (["13000853"], "match"))
        v, _ = self._judge([(_jpeg(), "image/jpeg")], _answer(inv=["13000853"]))
        self.assertIsNone(v.inv_state)

    def test_only_the_first_photos_are_read_and_the_model_is_told(self):
        v, call = self._judge([(_jpeg(), "image/jpeg")] * 6)
        _, text, sent, _ = call.call_args.args
        self.assertEqual([s[2] for s in sent], [f"PHOTO TO JUDGE {i}/4" for i in range(1, 5)])
        self.assertIn("only the first 4 are here (2 not sent)", text)
        self.assertEqual(v.photos, ec.MAX_IMAGES)

    def test_references_are_capped_and_their_state_is_one_of_two(self):
        ref = _jpeg()
        _, call = self._judge([(_jpeg(), "image/jpeg")],
                              references=[(ref, "image/jpeg", "dirty"), (ref, "image/jpeg", "spotless"),
                                          (ref, "image/jpeg"), None, (b"", "image/jpeg", "dirty")])
        labels = [s[2] for s in call.call_args.args[2]]
        self.assertEqual(labels, ["REFERENCE 1/2 — this kind of equipment when it is DIRTY. Not judged.",
                                  "REFERENCE 2/2 — this kind of equipment when it is CLEAN. Not judged.",
                                  "PHOTO TO JUDGE 1/1"])

    def test_a_sideways_photo_reaches_the_model_upright(self):
        _, call = self._judge([(_jpeg((40, 20), orientation=6), "image/jpeg")])
        self.assertEqual(_size(call.call_args.args[2][0][0]), (20, 40))

    def test_nothing_to_judge(self):
        with mock.patch.object(ai_features, "generate_json") as call:
            for images in ([], None, [(b"", "image/jpeg")], [None]):
                with self.assertRaises(ValueError):
                    ec.judge(images, assign=_assign())
            call.assert_not_called()

    def test_the_callers_errors_come_through(self):
        with mock.patch.object(ai_features, "generate_json", side_effect=GeminiError("429", kind="quota")):
            with self.assertRaises(GeminiError) as e:
                ec.judge([(_jpeg(), "image/jpeg")], assign=_assign())
        self.assertEqual(ai_features.error_kind(e.exception), "quota")

    def test_it_runs_on_its_own_row_of_the_ai_keys_tab(self):
        spec = ai_features.BY_ID["equipment"]
        self.assertEqual(spec.providers, ("gemini", "claude"))
        self.assertEqual(set(spec.defaults), {"gemini", "claude"})
        self.assertIn("equipment", ai_features.NAMES_UZ)
        with mock.patch.object(ai_features, "resolve", return_value=_assign()) as resolve:
            self.assertTrue(ec.available())
            resolve.assert_called_with("equipment", None)
        with mock.patch.object(ai_features, "resolve", return_value=_assign("")):
            self.assertFalse(ec.available())


def _upload(data: bytes, name: str = "a.jpg"):
    from starlette.datastructures import UploadFile
    return UploadFile(file=io.BytesIO(data), filename=name)


class BenchTest(unittest.TestCase):
    """`POST /api/admin/ai/equipment/try` — the bench on «AI kalitlari»."""

    def _try(self, photos, *, assign=None, judged=None, **kw):
        from app.routers import ai_admin
        args = dict(name="", inv="", reference=None, reference_state="clean", _={})
        args.update(kw)
        with mock.patch.object(ec, "active", return_value=assign or _assign()), \
             mock.patch.object(ec, "judge", **(judged or {"return_value": ec.verdict(_answer())})) as judge:
            return ai_admin.try_equipment(photos=photos, **args), judge

    def _refused(self, photos, **kw):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as e:
            self._try(photos, **kw)
        return e.exception.status_code, e.exception.detail

    def test_a_photo_is_judged_and_nothing_else_happens(self):
        out, judge = self._try([_upload(_jpeg((40, 20), orientation=6), "1.jpg")], name="Mikser", inv="13000853")
        self.assertTrue(out["ok"])
        self.assertEqual(out["verdict"]["status"], "clean")
        self.assertEqual(out["references"], 0)
        self.assertIsInstance(out["seconds"], float)
        (images,), kw = judge.call_args.args, judge.call_args.kwargs
        # it arrives the way every web upload does: proved an image, upright, a JPEG
        self.assertEqual([(m, _size(raw)) for raw, m in images], [("image/jpeg", (20, 40))])
        self.assertEqual((kw["name"], kw["inv_code"], kw["references"]), ("Mikser", "13000853", []))
        self.assertEqual(kw["assign"], _assign())

    def test_a_reference_photo_rides_along_in_its_state(self):
        out, judge = self._try([_upload(_jpeg())], reference=_upload(_jpeg((30, 30)), "ref.jpg"),
                               reference_state="dirty")
        self.assertEqual(out["references"], 1)
        (ref,) = judge.call_args.kwargs["references"]
        self.assertEqual((_size(ref[0]), ref[1], ref[2]), ((30, 30), "image/jpeg", "dirty"))
        _, judge = self._try([_upload(_jpeg())], reference=_upload(_jpeg()), reference_state="whatever")
        self.assertEqual(judge.call_args.kwargs["references"][0][2], "clean")

    def test_a_feature_that_is_off_is_said_before_a_photo_is_read(self):
        status, detail = self._refused([_upload(b"not even an image")], assign=_assign(""))
        self.assertEqual((status, detail), (409, {"code": "off"}))

    def test_what_is_not_a_photo_is_refused_by_name(self):
        self.assertEqual(self._refused([_upload(_jpeg()), _upload(b"%PDF-1.7 ...", "plan.pdf")]),
                         (400, {"code": "bad_photo", "why": "not_image", "file": "plan.pdf"}))
        self.assertEqual(self._refused([_upload(b"", "empty.jpg")]),
                         (400, {"code": "bad_photo", "why": "empty", "file": "empty.jpg"}))
        from app.routers import ai_admin
        with mock.patch.object(ai_admin, "TRY_PHOTO_MAX", 100):
            self.assertEqual(self._refused([_upload(_jpeg((400, 400)), "big.jpg")]),
                             (413, {"code": "bad_photo", "why": "too_big", "file": "big.jpg"}))
        self.assertEqual(self._refused([_upload(_jpeg())], reference=_upload(b"junk", "ref.txt")),
                         (400, {"code": "bad_photo", "why": "not_image", "file": "ref.txt"}))

    def test_more_photos_than_one_item_takes(self):
        status, detail = self._refused([_upload(_jpeg(), f"{i}.jpg") for i in range(ec.MAX_IMAGES + 1)])
        self.assertEqual((status, detail), (400, {"code": "too_many", "max": ec.MAX_IMAGES}))

    def test_the_providers_failure_is_named_not_swallowed(self):
        status, detail = self._refused(
            [_upload(_jpeg())], judged={"side_effect": GeminiError("429 RESOURCE_EXHAUSTED " + "x" * 400, kind="quota")})
        self.assertEqual((status, detail["code"], detail["kind"]), (502, "ai", "quota"))
        self.assertEqual(len(detail["message"]), 300)

    def test_a_try_is_no_change_so_the_register_skips_it(self):
        self.assertFalse(action_log.should_record("POST", "/api/admin/ai/equipment/try"))
        # … while the tab's real changes are still recorded
        self.assertTrue(action_log.should_record("PUT", "/api/admin/ai/features"))

    def test_it_is_a_door_of_the_ai_keys_tab(self):
        from app.routers import ai_admin
        route = next(r for r in ai_admin.router.routes if r.path == "/api/admin/ai/equipment/try")
        self.assertEqual(route.methods, {"POST"})
        # the tab's own guard (`require_tab("aikeys")`), like every other route of the tab
        self.assertIn(ai_admin._admin, [d.call for d in route.dependant.dependencies])


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class SwitchedOnTest(unittest.TestCase):
    """`startup.equipment_on_review_key` — the judge starts on the pair an
    admin already chose for judging photos, once."""

    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_it_takes_the_reviewers_key_and_model_once(self):
        from app import startup
        from app.models import AiFeature, AppSetting

        def rows(**new):
            s = self.pg.Session()
            try:
                for feature, pair in new.items():
                    r = s.get(AiFeature, feature) or AiFeature(feature=feature)
                    r.key_ref, r.model = pair or (None, None)
                    s.add(r)
                s.commit()
                return {r.feature: (r.key_ref, r.model) for r in s.query(AiFeature).all()}
            finally:
                s.close()

        def forget():
            s = self.pg.Session()
            try:
                s.query(AppSetting).filter_by(key=startup.EQUIPMENT_ON_FLAG).delete()
                s.commit()
            finally:
                s.close()

        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
             mock.patch.object(startup, "_dm_admins_plain") as dm:
            rows(review=("env", "gemini-pro-latest"))
            startup.equipment_on_review_key()
            self.assertEqual(rows()["equipment"], ("env", "gemini-pro-latest"))
            self.assertEqual(rows()["review"], ("env", "gemini-pro-latest"))      # the reviewer's row untouched
            self.assertEqual(dm.call_count, 1)
            self.assertIn("gemini-pro-latest", dm.call_args.args[0])
            rows(equipment=None)                     # an admin switches it off later
            startup.equipment_on_review_key()
            self.assertEqual(rows()["equipment"], (None, None))
            self.assertEqual(dm.call_count, 1)       # … and nobody is told twice
            forget()
            rows(equipment=("7", "claude-opus-5-5"))  # a row somebody set is left alone
            startup.equipment_on_review_key()
            self.assertEqual(rows()["equipment"], ("7", "claude-opus-5-5"))
            forget()
            rows(review=None, equipment=None)        # the reviewer is off: nothing to take
            startup.equipment_on_review_key()
            self.assertEqual(rows()["equipment"], (None, None))


if __name__ == "__main__":
    unittest.main()
