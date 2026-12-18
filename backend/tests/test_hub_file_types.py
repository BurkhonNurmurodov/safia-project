"""The Hub tasks page's file check (routers/hub_tasks._sniff) and the rule book's list — no database."""
import io
import unittest
import zipfile

from app.routers.hub_tasks import _sniff
from app.services import hub_rules as R

PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


def office(*names):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        for n in names:
            z.writestr(n, "<x/>")
    return buf.getvalue()


class FileTypes(unittest.TestCase):
    def test_pptx_read_off_its_bytes(self):
        data = office("ppt/presentation.xml", "ppt/slides/slide1.xml")
        self.assertEqual(_sniff(data, "Устранение волос в продукции.pptx"), PPTX)
        self.assertEqual(_sniff(data, "deck.PPTX"), PPTX)

    def test_pptx_name_on_other_bytes_refused(self):
        self.assertIsNone(_sniff(office("word/document.xml"), "deck.pptx"))
        self.assertIsNone(_sniff(office("ppt/presentation.xml"), "deck.zip"))

    def test_docx_xlsx_unchanged(self):
        self.assertTrue(_sniff(office("word/document.xml"), "a.docx").endswith("wordprocessingml.document"))
        self.assertTrue(_sniff(office("xl/workbook.xml"), "a.xlsx").endswith("spreadsheetml.sheet"))

    def test_every_sniffed_type_is_one_the_rule_book_keeps(self):
        # A file the page accepts must survive the Hub's FileMeta coming back through clean_file.
        self.assertIn(PPTX, R.MIMES)
