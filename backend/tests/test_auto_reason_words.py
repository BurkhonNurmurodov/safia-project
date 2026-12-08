"""Every reason an automatic check can give has words wherever it is printed,
and every fact the screen prints reaches the screen.

2026-12-08: task 4 («kru_missing», «no_department») had words in the bot's DM
only — every report screen printed the bare code — and its missing cards
(`facts.kru`) were dropped by `leader_auto.results_for`, so no reader could
see WHICH card failed a leader. A new code or fact now fails here first.
"""
from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "backend" / "app"
SRC = ROOT / "frontend" / "src"
LANGS = 4  # uz · uz_cyrl · ru · en


def _read(p: Path) -> str:
    return p.read_text(encoding="utf-8")


def _codes() -> set[str]:
    """Every code a verdict that reaches a leader (passed / failed) can carry,
    read off `leader_auto`'s own `Verdict(PASSED|FAILED…, "<code>"…)` calls."""
    s = _read(APP / "services" / "leader_auto.py")
    out: set[str] = set()
    for m in re.finditer(r'Verdict\(\s*(?:PASSED|FAILED)[^,]*,\s*'
                         r'("[a-z_]+"(?:\s+if\s+\w+\s+else\s+"[a-z_]+")?)', s):
        out |= set(re.findall(r'"([a-z_]+)"', m.group(1)))
    return out


def _block(s: str, start: str, end: str = "\n}") -> str:
    i = s.index(start)
    return s[i:s.index(end, i)]


class ReasonWords(unittest.TestCase):
    codes = _codes()

    def test_the_codes_are_read(self):
        self.assertTrue({"ok", "no_plan", "kru_missing", "no_department", "not_filled"} <= self.codes,
                        self.codes)

    def test_backend_maps(self):
        why = _block(_read(APP / "services" / "leader_auto.py"), "\n_WHY = {")
        bot = _block(_read(APP / "telegram_bot.py"), "\n_AUTO_WHY = {")
        obj = _block(_read(APP / "services" / "admin_objections_report.py"), "\nCODE_TEXT = {")
        for c in sorted(self.codes):
            with self.subTest(code=c):
                self.assertIn(f'"{c}":', why, "leader_auto._WHY (the verdict DM)")
                self.assertEqual(bot.count(f'"{c}":'), LANGS, "telegram_bot._AUTO_WHY")
                self.assertIn(f'"{c}":', obj, "admin_objections_report.CODE_TEXT")

    def test_frontend_maps(self):
        for name in ("pages/Leaders.jsx", "components/leaders/DayReportView.jsx"):
            lines = [ln for ln in _read(SRC / name).splitlines() if "autoWhy: {" in ln]
            self.assertEqual(len(lines), LANGS, name)
            for c in sorted(self.codes):
                for ln in lines:
                    self.assertRegex(ln, rf"\b{c}:", f"{name}: autoWhy lacks {c}")
        vb = _read(SRC / "components" / "leaders" / "VerdictBlock.jsx")
        blocks = [vb[i:vb.index("},", i)] for i in (m.end() for m in re.finditer(r"\bwhy: \{", vb))]
        self.assertEqual(len(blocks), LANGS)
        tr = _read(SRC / "i18n" / "translations.js")
        for c in sorted(self.codes):
            with self.subTest(code=c):
                for b in blocks:
                    self.assertRegex(b, rf"\b{c}:", "VerdictBlock.jsx why")
                self.assertEqual(tr.count(f'"admin.ltd.autoWhy.{c}"'), LANGS, "translations.js")


class ResultFactsReachTheScreen(unittest.TestCase):
    def test_every_fact_the_screen_prints_is_served(self):
        from app.services import leader_auto
        read = set(re.findall(r"\bf\.([a-z_]+)", _read(SRC / "utils" / "autoResult.js")))
        self.assertIn("kru", read)
        self.assertEqual(sorted(read - set(leader_auto._RESULT_KEYS)), [],
                         "utils/autoResult.js prints a fact leader_auto.results_for drops")


if __name__ == "__main__":
    unittest.main()
