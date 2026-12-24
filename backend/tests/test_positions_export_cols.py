"""«Zagruzka fayli» · Excel: every column of the «Pozitsiyalar» table fits the
file. The server reads at most ABC_EXTRA_MAX columns of what the page sends; at
30 the table outgrew it and its last column was dropped without a word."""
import re
import unittest
from pathlib import Path

from app.routers.production import ABC_EXTRA_MAX

PAGE = Path(__file__).resolve().parents[2] / "frontend/src/pages/Production.jsx"


class ExportCols(unittest.TestCase):
    def test_the_file_takes_every_column_of_the_table(self):
        src = PAGE.read_text(encoding="utf-8")
        cols = src[src.index("const COLS = ["):src.index("const COL_PREF_KEY")]
        boxes = src[src.index("const CONTAINERS = ["):src.index("const CONTAINER_BY_KEY")]
        fixed = len(re.findall(r'^  \{ key: "', cols, re.M))
        n = fixed + 2 * len(re.findall(r"\{ id: ", boxes))
        self.assertGreater(n, 25)          # the page's list was really read
        self.assertLessEqual(n, ABC_EXTRA_MAX)


if __name__ == "__main__":
    unittest.main()
