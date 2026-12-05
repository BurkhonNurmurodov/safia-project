"""The cell page's technologist tiles (`profiles._tech_faces`): `photo` says
Verifix holds that person's face — the answer «Texnologlar biriktiruvi» gives —
and nobody is asked about somebody the directory does not know."""
import os
import unittest
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.routers import profiles  # noqa: E402


class TechFaces(unittest.TestCase):
    def test_a_face_only_where_verifix_holds_one(self):
        techs = [{"id": 1, "name": "Raximova Xilola", "employee_id": "2673"},
                 {"id": 2, "name": "Basida opa", "employee_id": None},
                 {"id": 3, "name": "Raimov Dilmurod", "employee_id": "9"}]
        with mock.patch("app.routers.tech_cells._photo_emps",
                        lambda _db: {"2673": {"photo": "abc"}, "9": {}}):
            out = profiles._tech_faces(None, techs)
        self.assertEqual([t["photo"] for t in out], [True, False, False])

    def test_nobody_tied_to_verifix_reads_nothing(self):
        def boom(_db):
            raise AssertionError("the Verifix read was asked for nobody")
        with mock.patch("app.routers.tech_cells._photo_emps", boom):
            out = profiles._tech_faces(None, [{"id": 2, "name": "Basida opa", "employee_id": None}])
        self.assertNotIn("photo", out[0])
        self.assertEqual(profiles._tech_faces(None, []), [])


if __name__ == "__main__":
    unittest.main()
