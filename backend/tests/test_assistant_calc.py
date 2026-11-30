"""«Yordamchi»'s compute sandbox (2026-11-30): the four ways run 58/59 lost
steps — strftime/strptime died on KeyError '__import__', a print-only look
counted as a failure, a NameError never said calls start fresh, and a real
import must still be refused."""
import sys
import unittest
from unittest import mock

from app.services import assistant_calc as calc

# macOS cannot lower RLIMIT_AS; production (Linux) keeps the line as it is.
_RUNNER = calc._RUNNER if sys.platform != "darwin" else calc._RUNNER.replace(
    'resource.setrlimit(resource.RLIMIT_AS, (env["mem"], env["mem"]))', "pass")


class ComputeSandboxTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(calc, "_RUNNER", _RUNNER)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_dates_format_and_parse(self):
        res = calc.run('a = datetime(2026, 11, 30, 10).strftime("%Y-%m-%d")\n'
                       'b = datetime.strptime("30.11.2026", "%d.%m.%Y").day\n'
                       'result = [a, b, date(2026, 1, 1).strftime("%d.%m")]', {})
        self.assertEqual(res.get("result"), ["2026-11-30", 30, "01.01"], res)

    def test_print_only_is_a_look(self):
        res = calc.run("print(sum(x for x in r1))", {"r1": [1, 2, 3]})
        self.assertTrue(res["ok"], res)
        self.assertIsNone(res["result"])
        self.assertEqual(res["output"], "6\n")

    def test_nothing_at_all_is_still_an_error(self):
        self.assertFalse(calc.run("x = 1", {})["ok"])

    def test_name_error_says_calls_start_fresh(self):
        res = calc.run("result = d", {})
        self.assertIn("starts fresh", res["error"])

    def test_imports_still_refused(self):
        self.assertIn("imports are not allowed", calc.check_code("import os\nresult = 1"))


if __name__ == "__main__":
    unittest.main()
