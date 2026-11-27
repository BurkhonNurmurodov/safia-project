"""«Yordamchi» out loud (2026-11-26): the speech feature's request, the audio
it hands back, what is sent to be spoken, and the one-shot that opened the
assistant to top-managers.
"""
import asyncio
import base64
import os
import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import ai_features, assistant_ai, assistant_gemini, gemini


def _reply(data: bytes, key: str = "inlineData") -> dict:
    return {"candidates": [{"content": {"parts": [{key: {"data": base64.b64encode(data).decode()}}]}}],
            "usageMetadata": {"promptTokenCount": 7}}


class SpeakTest(unittest.TestCase):
    def setUp(self):
        assistant_gemini._speech_shape = 0
        self.addCleanup(setattr, assistant_gemini, "_speech_shape", 0)

    def _speak(self, payload):
        usage = {}
        with mock.patch.object(assistant_gemini, "_post", mock.AsyncMock(return_value=payload)) as post:
            out = asyncio.run(assistant_gemini.speak("Salom", model="m-tts", key="k", usage=usage))
        return out, usage, post

    def test_a_wav_comes_back_as_it_is(self):
        wav = assistant_gemini._wav(b"\x01\x00" * 50)
        out, usage, post = self._speak(_reply(wav))
        self.assertEqual(out, wav)
        self.assertEqual(usage, {"promptTokenCount": 7})
        self.assertEqual(post.call_args.args[:2], ("m-tts", gemini.speech_body("Salom")))

    def test_raw_pcm_gets_a_header(self):
        pcm = b"\x01\x00" * 50
        out, _, _ = self._speak(_reply(pcm, "inline_data"))
        self.assertEqual(out[:4] + out[8:12], b"RIFFWAVE")
        self.assertEqual(len(out), 44 + len(pcm))
        self.assertEqual(int.from_bytes(out[24:28], "little"), 24000)
        self.assertEqual(out[44:], pcm)

    def test_no_audio_is_an_error(self):
        with self.assertRaises(assistant_gemini.AssistantAIError) as e:
            self._speak({"candidates": [{"content": {"parts": [{"text": "hm"}]}}]})
        self.assertEqual(e.exception.code, "empty")

    def test_the_tab_checks_a_speech_pair_with_the_speech_request(self):
        res = mock.Mock(status_code=200)
        with mock.patch.object(gemini.httpx, "Client") as client:
            post = client.return_value.__enter__.return_value.post
            post.return_value = res
            ai_features.ping("gemini", "k", "m-tts", "speech")
            # «can this pair speak» — asked with no voice named, the shape every TTS model takes
            self.assertEqual(post.call_args.kwargs["json"],
                             {"contents": [{"role": "user", "parts": [{"text": "OK"}]}],
                              "generationConfig": {"responseModalities": ["AUDIO"]}})
            ai_features.ping("gemini", "k", "m", "voice")
            self.assertNotIn("responseModalities", post.call_args.kwargs["json"]["generationConfig"])

    def test_a_refused_shape_gives_way_to_the_next_and_the_one_that_works_is_kept(self):
        wav = assistant_gemini._wav(b"\x01\x00" * 50)
        refused = assistant_gemini.AssistantAIError("rejected", 'Gemini 400: Unknown name "voice"')
        post = mock.AsyncMock(side_effect=[refused, _reply(wav), _reply(wav)])
        with mock.patch.object(assistant_gemini, "_post", post):
            self.assertEqual(asyncio.run(assistant_gemini.speak("Salom", model="m", key="k")), wav)
            asyncio.run(assistant_gemini.speak("Yana", model="m", key="k"))
        bodies = [c.args[1] for c in post.call_args_list]
        self.assertEqual(bodies, [gemini.speech_body("Salom", 0), gemini.speech_body("Salom", 1),
                                  gemini.speech_body("Yana", 1)])

    def test_a_refusal_that_is_not_about_the_request_is_not_retried(self):
        broke = assistant_gemini.AssistantAIError("rejected", "Gemini 402: Your prepayment credits are depleted")
        post = mock.AsyncMock(side_effect=broke)
        with mock.patch.object(assistant_gemini, "_post", post), self.assertRaises(assistant_gemini.AssistantAIError):
            asyncio.run(assistant_gemini.speak("Salom", model="m", key="k"))
        self.assertEqual(post.call_count, 1)

    def test_speech_is_a_gemini_only_feature(self):
        self.assertEqual(ai_features.BY_ID["speech"].providers, ("gemini",))
        self.assertIn("speech", ai_features.NAMES_UZ)


class StopwatchTest(unittest.TestCase):
    def test_only_the_stopwatchs_own_marks_are_kept(self):
        from app.routers.assistant import clean_timing
        self.assertEqual(
            clean_timing({"stt": 1840.6, "first_sound": 9e9, "run": -5, "auto": True, "spoken": "yes",
                          "tts": float("inf"), "listen": True, "evil": "x", "filler": False, "mic": 12}),
            {"mic": 12, "stt": 1840, "first_sound": 3_600_000, "run": 0, "auto": True, "filler": False})

    def test_every_calls_seconds_are_kept_in_order(self):
        from app.services import assistant as engine
        u = engine._usage_add(engine._usage_add({}, {}, 4.26), {}, 1.31)
        self.assertEqual((u["calls"], u["call_s"], u["model_s"]), (2, [4.3, 1.3], 5.6))


class SpeechTextTest(unittest.TestCase):
    def test_one_line_and_capped(self):
        self.assertEqual(assistant_ai.speech_text("  Bugun \n\n 5 ta  vazifa "), "Bugun 5 ta vazifa")
        self.assertEqual(len(assistant_ai.speech_text("a" * 5000)), assistant_ai.MAX_SPEECH)
        self.assertEqual(assistant_ai.speech_text(" \n "), "")

    def test_one_apostrophe_for_the_letters_and_one_for_the_stop(self):
        self.assertEqual(assistant_ai.speech_text("O'rtacha yuklama: G`ulom ma'lum qildi, to’g’ri", "uz"),
                         "Oʻrtacha yuklama: Gʻulom maʼlum qildi, toʻgʻri")
        self.assertEqual(assistant_ai.speech_text("It's the dog's load", "en"), "It's the dog's load")

    def test_uzbek_cyrillic_is_latinised_and_russian_is_not(self):
        self.assertEqual(assistant_ai.speech_text("Ўртача юклама 87 фоиз"), "Oʻrtacha yuklama 87 foiz")
        self.assertEqual(assistant_ai.speech_text("Средняя загрузка 87 процентов", "ru"),
                         "Средняя загрузка 87 процентов")
        # a Russian answer naming an Uzbek person stays Russian
        self.assertEqual(assistant_ai.speech_text("Лидирует Ҳасанов — 97 процентов", "ru"),
                         "Лидирует Ҳасанов — 97 процентов")
        self.assertEqual(assistant_ai.speech_text("Ҳасанов олдинда", "uz_cyrl"), "Hasanov oldinda")
        # … whatever the reader's interface is in: the answer follows the QUESTION's language
        self.assertEqual(assistant_ai.speech_text("Первый — Ҳасанов, у него лучший результат", "uz"),
                         "Первый — Ҳасанов, у него лучший результат")


def _assign(feature, key="k"):
    return ai_features.Assign(feature, "gemini" if key else "", f"{feature}-model" if key else "",
                              key, None, "", "", "x")


class FastTest(unittest.TestCase):
    """A question spoken to the orb is answered on the voice feature's model,
    asked to think less, in words to be heard, in fewer steps."""

    def test_the_fast_assignment_is_the_orbs_own_row_then_the_voice_row(self):
        def having(*on):
            return lambda f: _assign(f, "k" if f in on else "")
        with mock.patch.object(ai_features, "resolve", side_effect=having("assistant", "voice", "orb")):
            self.assertEqual(assistant_ai.current().feature, "assistant")
            self.assertEqual(assistant_ai.current(True).feature, "orb")
        with mock.patch.object(ai_features, "resolve", side_effect=having("assistant", "voice")):
            self.assertEqual(assistant_ai.current(True).feature, "voice")       # its own row is off
        with mock.patch.object(ai_features, "resolve", side_effect=having("assistant")):
            self.assertEqual(assistant_ai.current(True).feature, "assistant")   # … and voice too: the chat's own

    def test_the_orb_is_heard_on_its_fast_row_and_a_chat_voice_message_on_the_voice_row(self):
        heard = mock.AsyncMock(return_value="savol")
        with mock.patch.object(ai_features, "resolve", side_effect=_assign), \
             mock.patch.object(assistant_ai.gemini_t, "transcribe", heard), \
             mock.patch.object(assistant_ai, "_record", mock.AsyncMock()):
            asyncio.run(assistant_ai.transcribe(b"x", "audio/wav", "uz", fast=True))
            self.assertEqual((heard.call_args.kwargs["model"], heard.call_args.kwargs["fast"]), ("orb-model", True))
            asyncio.run(assistant_ai.transcribe(b"x", "audio/wav", "uz"))
            self.assertEqual((heard.call_args.kwargs["model"], heard.call_args.kwargs["fast"]), ("voice-model", False))

    def test_a_fast_transcription_thinks_less_too(self):
        self.addCleanup(setattr, assistant_gemini, "_think_less", True)
        post = mock.AsyncMock(return_value={"candidates": [{"content": {"parts": [
            {"text": "o'ylayapman", "thought": True}, {"text": "Bugungi yuklama qancha?"}]}}]})
        with mock.patch.object(assistant_gemini, "_post", post):
            text = asyncio.run(assistant_gemini.transcribe(b"x", "audio/wav", model="m", key="k", fast=True))
            self.assertEqual(text, "Bugungi yuklama qancha?")
            self.assertEqual(post.call_args.args[1]["generationConfig"],
                             {"temperature": 0, "thinkingConfig": {"thinkingLevel": "low"}})
            asyncio.run(assistant_gemini.transcribe(b"x", "audio/wav", model="m", key="k"))
            self.assertEqual(post.call_args.args[1]["generationConfig"], {"temperature": 0})

    def _generate(self, post, fast):
        with mock.patch.object(assistant_gemini, "_post", post):
            return asyncio.run(assistant_gemini.generate(
                system="s", contents=[{"role": "user", "parts": [{"text": "q"}]}], tools=None,
                model="m", key="k", fast=fast))

    def test_a_fast_turn_thinks_less_and_an_older_model_is_asked_without(self):
        self.addCleanup(setattr, assistant_gemini, "_think_less", True)
        answer = {"candidates": [{"content": {"parts": [{"text": "87"}]}}]}
        post = mock.AsyncMock(return_value=answer)
        self._generate(post, False)
        self.assertNotIn("generationConfig", post.call_args.args[1])
        self._generate(post, True)
        self.assertEqual(post.call_args.args[1]["generationConfig"],
                         {"thinkingConfig": {"thinkingLevel": "low"}})
        refused = assistant_gemini.AssistantAIError("rejected", "Gemini 400: Thinking level is not supported")
        post = mock.AsyncMock(side_effect=[refused, answer, answer])
        self.assertEqual(self._generate(post, True).text, "87")
        self._generate(post, True)
        self.assertEqual(["generationConfig" in c.args[1] for c in post.call_args_list], [True, False, False])

    def test_a_fast_model_that_refuses_hands_the_run_to_the_chats_own(self):
        from app.services import assistant as engine
        state = ([{"role": "user", "parts": [{"text": "q"}]}], {}, {"_orb": True, "_now": "2026-11-26 12:00"},
                 "voice-model", 0)
        done = []

        async def db(fn, *a, **kw):
            if fn is engine._load:
                return state
            if fn is engine._cancel_asked:
                return False
            if fn is engine._finish:
                done.append((a, kw))
            return None

        answer = assistant_gemini.Reply(content={"role": "model", "parts": [{"text": "87"}]},
                                        text="87", calls=[], finish="STOP")
        refused = assistant_gemini.AssistantAIError("rejected", "Gemini 400: bad tool schema")
        gen = mock.AsyncMock(side_effect=[refused, answer])
        ctx = engine.Ctx({"full_name": "A", "role": "admin"}, {}, "p:1", None)
        with mock.patch.object(engine, "_db", db), mock.patch.object(engine, "_system", return_value="s"), \
             mock.patch.object(engine.ai, "current", side_effect=lambda fast=False: _assign("voice" if fast else "assistant")), \
             mock.patch.object(engine.ai, "generate", gen), \
             mock.patch.object(engine.ai, "transcode", side_effect=lambda c: c):
            asyncio.run(engine._drive(1, ctx, 0.0))
        self.assertEqual([c.args[0].feature for c in gen.call_args_list], ["voice", "assistant"])
        self.assertEqual(done[0][0][1], "done")
        # a failure the chat's model would share is the run's failure, not a reason to switch
        gen = mock.AsyncMock(side_effect=assistant_gemini.AssistantAIError("quota", "limit"))
        with mock.patch.object(engine, "_db", db), mock.patch.object(engine, "_system", return_value="s"), \
             mock.patch.object(engine.ai, "current", side_effect=lambda fast=False: _assign("voice" if fast else "assistant")), \
             mock.patch.object(engine.ai, "generate", gen), self.assertRaises(assistant_gemini.AssistantAIError):
            asyncio.run(engine._drive(1, ctx, 0.0))
        self.assertEqual(gen.call_count, 1)

    def test_a_spoken_question_gets_its_own_prompt(self):
        from app.services import assistant as engine
        a = engine.Ctx({"full_name": "Aziz", "role": "admin"}, {}, "p:1", None)
        b = engine.Ctx({"full_name": "Botir", "role": "top-manager"}, {}, "p:2", None)
        with mock.patch.object(engine.docs, "toc", return_value="TOC " * 500), \
             mock.patch.object(engine.api, "index_text", return_value="API " * 500):
            chat = engine._system(a, {"path": "/", "_now": "2026-11-26 12:00"})
            orb = engine._system(a, {"path": "/", "_now": "2026-11-26 12:00", "_orb": True})
            other = engine._system(b, {"path": "/zagruzka", "_now": "2026-11-26 12:31", "_orb": True})
        self.assertNotIn("A SPOKEN QUESTION", chat)
        self.assertIn("HOW AN ANSWER LOOKS\nBefore you write", chat)       # the chat keeps the shape catalog
        # the spoken prompt: the core rules, no shape catalog, the SAY line asked for last
        self.assertLess(len(engine._RULES_CORE), len(engine._RULES) // 2)
        self.assertTrue(orb.startswith(engine._RULES_CORE))
        self.assertNotIn("Before you write, decide what KIND", orb)
        self.assertIn(engine._SPOKEN, orb)
        self.assertTrue(orb.rstrip().endswith("line."))
        # … and everything that is the same for everybody comes FIRST, so two
        # people at two minutes share the provider's cached prefix up to «THE USER»
        shared = len(os.path.commonprefix([orb, other]))
        self.assertGreaterEqual(shared, orb.index("THE USER"))
        self.assertGreater(orb.index("THE USER"), orb.index("API "))
        self.assertLess(engine.MAX_STEPS_SPOKEN, engine.MAX_STEPS)

    def test_the_say_line_is_taken_out_of_what_is_shown(self):
        from app.services import assistant as engine
        self.assertEqual(
            engine.split_say("O'rtacha yuklama 87%.\n\n| a | b |\n\nSAY: O'rtacha yuklama sakson yetti foiz."),
            ("O'rtacha yuklama 87%.\n\n| a | b |", "O'rtacha yuklama sakson yetti foiz."))
        self.assertEqual(engine.split_say("**say:** «Bugun besh kishi.»"),
                         ("Bugun besh kishi.", "Bugun besh kishi."))      # nothing else was written
        self.assertEqual(engine.split_say("Oddiy javob."), ("Oddiy javob.", ""))
        # however a model dresses the marker, the word SAY never reaches the screen or the voice
        said = "Yuklama sakson yetti foiz."
        for dressed in ("«SAY: » " + said, "«SAY: " + said + "»", "- SAY: " + said, "> **SAY**: " + said,
                        'say : "' + said + '"'):
            self.assertEqual(engine.split_say("Yuklama 87%.\n" + dressed), ("Yuklama 87%.", said), dressed)
        # … and a line that merely contains the letters is left alone
        self.assertEqual(engine.split_say("Essay: bu matn."), ("Essay: bu matn.", ""))
        self.assertEqual(engine.split_say("U aytdi: say: yo'q."), ("U aytdi: say: yo'q.", ""))

    def test_a_spoken_run_saves_what_to_say_and_has_no_file_tools(self):
        from app.services import assistant as engine
        state = ([{"role": "user", "parts": [{"text": "q"}]}], {}, {"_orb": True, "_now": "2026-11-26 12:00"},
                 "voice-model", 0)
        done = []

        async def db(fn, *a, **kw):
            if fn is engine._load:
                return state
            if fn is engine._cancel_asked:
                return False
            if fn is engine._finish:
                done.append((a, kw))
            return None

        raw = "Yuklama 87%.\nSAY: Yuklama sakson yetti foiz."
        gen = mock.AsyncMock(return_value=assistant_gemini.Reply(
            content={"role": "model", "parts": [{"text": raw}]}, text=raw, calls=[], finish="STOP"))
        ctx = engine.Ctx({"full_name": "A", "role": "admin"}, {}, "p:1", None)
        with mock.patch.object(engine, "_db", db), mock.patch.object(engine, "_system", return_value="s"), \
             mock.patch.object(engine.ai, "current", side_effect=lambda fast=False: _assign("voice")), \
             mock.patch.object(engine.ai, "generate", gen):
            asyncio.run(engine._drive(1, ctx, 0.0))
        self.assertEqual(done[0][1]["text"], "Yuklama 87%.")
        self.assertEqual(done[0][1]["msg"], {"say": "Yuklama sakson yetti foiz."})
        names = {t["name"] for t in gen.call_args.kwargs["tools"]}
        self.assertFalse(names & set(engine._FILE_TOOLS))
        self.assertIn("call_api", names)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class TopManagersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_the_oneshot_opens_it_once(self):
        from app import startup
        from app.permissions import get_page_access, set_page_access

        def access():
            s = self.pg.Session()
            try:
                return get_page_access(s)["assistant"]
            finally:
                s.close()

        def matrix_with(roles):
            s = self.pg.Session()
            try:
                m = get_page_access(s)
                m["assistant"] = roles
                set_page_access(s, m)
            finally:
                s.close()

        matrix_with([])                      # an Access-tab save that names the page, nobody ticked
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
             mock.patch.object(startup, "_dm_admins_plain") as dm:
            startup.assistant_top_managers()
            self.assertEqual(access(), ["top-manager"])
            matrix_with([])                  # an admin unticks it later
            startup.assistant_top_managers()
            self.assertEqual(access(), [])
            self.assertEqual(dm.call_count, 1)

    def test_speech_takes_the_voice_key_once(self):
        from app import startup
        from app.models import AiFeature, AppSetting

        def rows(**new):
            s = self.pg.Session()
            try:
                for feature, ref in new.items():
                    r = s.get(AiFeature, feature) or AiFeature(feature=feature)
                    r.key_ref, r.model = ref, ("m" if ref else None)
                    s.add(r)
                s.commit()
                return {r.feature: (r.key_ref, r.model) for r in s.query(AiFeature).all()}
            finally:
                s.close()

        def forget():
            s = self.pg.Session()
            try:
                s.query(AppSetting).filter_by(key=startup.SPEECH_ON_FLAG).delete()
                s.commit()
            finally:
                s.close()

        tts = ai_features.BY_ID["speech"].defaults["gemini"]
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
             mock.patch.object(startup, "_dm_admins_plain"):
            rows(voice="env")
            startup.speech_on_voice_key()
            self.assertEqual(rows()["speech"], ("env", tts))
            rows(speech=None)                    # an admin switches it off later
            startup.speech_on_voice_key()
            self.assertEqual(rows()["speech"], (None, None))
            forget()
            rows(speech="7")                     # a row somebody set is left alone
            startup.speech_on_voice_key()
            self.assertEqual(rows()["speech"], ("7", "m"))
            forget()
            rows(voice=None, speech=None)        # no voice key: nothing to take
            startup.speech_on_voice_key()
            self.assertEqual(rows()["speech"], (None, None))
            # the orb's own row: the voice feature's KEY, a fast model — and the voice row untouched
            rows(voice="env")
            startup.orb_on_voice_key()
            self.assertEqual(rows()["orb"], ("env", "gemini-flash-latest"))
            self.assertEqual(rows()["voice"], ("env", "m"))
            rows(orb=None)
            startup.orb_on_voice_key()           # once: an admin's later «off» sticks
            self.assertEqual(rows()["orb"], (None, None))


if __name__ == "__main__":
    unittest.main()
