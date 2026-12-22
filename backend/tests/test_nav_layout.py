"""The launcher's stored layout keeps its SHAPE (services/nav_layout.py)."""
import unittest

from app.services.nav_layout import LayoutError, clean, counts, move_screen


def app(ident, pages=(), tabs=(), **extra):
    return {"id": ident, "pages": list(pages), "tabs": list(tabs), **extra}


class Clean(unittest.TestCase):
    def test_nothing_is_the_default(self):
        self.assertIsNone(clean(None))
        self.assertIsNone(clean({"apps": []}))

    def test_a_layout_round_trips(self):
        raw = {"apps": [
            app("overview", ["/overview", "/cells"]),
            app("x4f9k2a", [], [{"id": "xk81m0c", "label": {"ru": " Отчёты  дня "},
                                 "icon": "Folder", "pages": ["/reports"]}],
                label={"ru": "Склад", "en": ""}, icon="Package", hue="teal"),
        ], "loose": ["/assistant", "/cells"]}
        got = clean(raw)
        self.assertEqual(got["v"], 1)
        # Placed in an app first, so not loose as well.
        self.assertEqual(got["loose"], ["/assistant"])
        self.assertEqual([a["id"] for a in got["apps"]], ["overview", "x4f9k2a"])
        self.assertNotIn("label", got["apps"][0])
        mine = got["apps"][1]
        # An empty language is not stored; spaces are folded.
        self.assertEqual(mine["label"], {"ru": "Склад"})
        self.assertEqual((mine["icon"], mine["hue"]), ("Package", "teal"))
        self.assertEqual(mine["tabs"][0]["label"], {"ru": "Отчёты дня"})
        self.assertEqual(clean(got), got)
        self.assertEqual(counts(got), (2, 1, 4))

    def test_a_screen_sits_in_one_place(self):
        got = clean({"apps": [
            app("a", ["/x", "/y", "/x"]),
            app("b", ["/y"], [{"id": "t", "pages": ["/x", "/z"]}]),
        ]})
        self.assertEqual(got["apps"][0]["pages"], ["/x", "/y"])
        self.assertEqual(got["apps"][1]["pages"], [])
        self.assertEqual(got["apps"][1]["tabs"][0]["pages"], ["/z"])

    def test_what_is_not_a_layout_is_refused(self):
        bad = [
            [],                                             # not an object
            {"apps": "overview"},
            {"apps": [app("Over view")]},                   # id
            {"apps": [app("a"), app("a")]},                 # an app twice
            {"apps": [app("a", ["cells"])]},                # a path has a slash
            {"apps": [app("a", ["/x?y=1"])]},
            {"apps": [app("a", ["/" + "x" * 90])]},
            {"apps": [app("a", icon="<svg>")]},
            {"apps": [app("a", hue="#ff0000")]},
            {"apps": [app("a", label={"ru": "я" * 61})]},
            {"apps": [app("a", label="Склад")]},
            {"apps": [app("a", tabs=[{"id": "top"}])]},     # the headerless row
            {"apps": [app("a", tabs=[{"id": "t"}]), app("b", tabs=[{"id": "t"}])]},
            {"apps": [app(f"a{i}") for i in range(41)]},
            {"apps": [app("a", tabs=[{"id": f"t{i}"} for i in range(21)])]},
            {"apps": [app("a")], "loose": "/assistant"},
        ]
        for raw in bad:
            with self.assertRaises(LayoutError, msg=repr(raw)[:60]):
                clean(raw)


class MoveScreen(unittest.TestCase):
    def test_a_screen_moves_out_of_a_tab_into_an_app(self):
        got = clean({"apps": [
            app("prod", ["/zagruzka"]),
            app("admin", [], [{"id": "adm-daily", "pages": ["/panel/attendance", "/panel/production"]}]),
        ], "loose": []})
        moved = move_screen(got, "/panel/production", "prod")
        self.assertEqual(moved["apps"][0]["pages"], ["/zagruzka", "/panel/production"])
        self.assertEqual(moved["apps"][1]["tabs"][0]["pages"], ["/panel/attendance"])
        self.assertEqual(clean(moved), moved)
        self.assertEqual(got["apps"][0]["pages"], ["/zagruzka"])      # the original untouched

    def test_no_such_app_moves_nothing(self):
        got = clean({"apps": [app("admin", ["/panel/production"])], "loose": []})
        self.assertIsNone(move_screen(got, "/panel/production", "prod"))


class KitchenAndMedCheckIntoHr(unittest.TestCase):
    """22 Dec 2026: two apps became part of HR in a layout saved on the org chart."""
    MED = ["/med-check/today", "/med-check", "/med-check/trend"]

    def move(self, raw):
        from app.startup import _kitchen_medcheck_into_hr
        self.before = clean(raw)
        got = _kitchen_medcheck_into_hr(self.before)
        if got is not None:
            self.assertEqual(clean(got), got)                       # still a valid layout …
            self.assertEqual(self.screens(got) - set(self.MED), self.screens(self.before) - set(self.MED))
            self.assertLessEqual(set(self.MED), self.screens(got))  # … that loses no screen
        return got

    @staticmethod
    def screens(layout):
        return {p for a in layout["apps"] for ps in (a["pages"], *(t["pages"] for t in a["tabs"])) for p in ps} \
            | set(layout["loose"])

    def test_both_apps_become_part_of_hr(self):
        got = self.move({"apps": [
            app("overview", ["/overview"]),
            app("hr", ["/staff", "/leaders-kpi"], [{"id": "verifix", "pages": ["/verifix/api"]}]),
            app("kitchen", ["/kitchen"]), app("medcheck", self.MED), app("admin", ["/panel/users"]),
        ], "loose": ["/assistant"]})
        self.assertEqual([a["id"] for a in got["apps"]], ["overview", "hr", "admin"])
        hr = got["apps"][1]
        self.assertEqual(hr["pages"], ["/staff", "/kitchen", "/leaders-kpi"])   # behind the attendance screens
        self.assertEqual([(t["id"], t["pages"]) for t in hr["tabs"]],
                         [("medcheck", self.MED), ("verifix", ["/verifix/api"])])
        self.assertEqual(hr["tabs"][0]["label"]["ru"], "Медосмотр")   # a tab from before names it too
        self.assertEqual(len(self.before["apps"]), 5)                 # the original untouched

    def test_a_layout_saved_before_the_medical_check_existed(self):
        got = self.move({"apps": [app("hr", ["/leaders-kpi"]), app("kitchen", ["/kitchen"])]})
        self.assertEqual(got["apps"][0]["pages"], ["/leaders-kpi", "/kitchen"])   # no attendance screen: last
        self.assertEqual([a["id"] for a in got["apps"]], ["hr"])
        self.assertEqual(got["apps"][0]["tabs"][0]["pages"], self.MED)

    def test_what_else_the_two_apps_held_goes_along(self):
        got = self.move({"apps": [
            app("kitchen", ["/kitchen", "/containers"], [{"id": "xk1", "pages": ["/ovens"]}]),
            app("lab", ["/med-check"]), app("hr", ["/staff"])]})
        self.assertEqual([a["id"] for a in got["apps"]], ["lab", "hr"])
        self.assertEqual(got["apps"][1]["pages"], ["/staff", "/kitchen", "/containers"])
        self.assertEqual([t["id"] for t in got["apps"][1]["tabs"]], ["medcheck", "xk1"])
        self.assertEqual(got["apps"][0]["pages"], [])

    def test_already_in_hr_stays_where_it_was_put(self):
        got = self.move({"apps": [app("hr", ["/kitchen", "/staff"], [{"id": "xk2", "pages": self.MED}])]})
        self.assertEqual(got["apps"], self.before["apps"])

    def test_no_hr_app_changes_nothing(self):
        self.assertIsNone(self.move({"apps": [app("kitchen", ["/kitchen"])]}))


if __name__ == "__main__":
    unittest.main()
