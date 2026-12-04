"""A unit's incoming transfers handed to another brigadir (2026-12-04)."""
import json
import unittest

from app.services import exchange_approver as ea


class _Row:
    def __init__(self, key, value):
        self.key, self.value = key, value


class _Q:
    def __init__(self, db):
        self.db = db

    def filter_by(self, key):
        self.key = key
        return self

    def first(self):
        return self.db.rows.get(self.key)


class _DB:
    def __init__(self):
        self.rows = {}

    def query(self, _model):
        return _Q(self)

    def add(self, row):
        self.rows[row.key] = row


class ExchangeApproverTest(unittest.TestCase):
    def test_default_is_the_receiving_unit(self):
        db = _DB()
        self.assertEqual(ea.approver_unit(db, 5), 5)
        self.assertEqual(ea.covered_units(db, 5), [5])
        self.assertEqual(ea.handed_in(db, 7), [])

    def test_handed_over(self):
        db = _DB()
        ea.set_delegate(db, 5, 7)
        self.assertEqual(json.loads(db.rows[ea.SETTING_KEY].value), {"5": 7})
        self.assertEqual(ea.approver_unit(db, 5), 7)
        self.assertEqual(ea.approver_unit(db, "5"), 7)
        self.assertEqual(ea.approver_unit(db, 6), 6)
        self.assertEqual(ea.covered_units(db, 5), [])        # Suvonov loses it
        self.assertEqual(ea.covered_units(db, 7), [7, 5])    # Sanjar gains it
        self.assertEqual(ea.handed_in(db, 7), [5])

    def test_given_back_and_broken_row(self):
        db = _DB()
        ea.set_delegate(db, 5, 7)
        ea.set_delegate(db, 5, None)
        self.assertEqual(ea.approver_unit(db, 5), 5)
        db.rows[ea.SETTING_KEY].value = "not json"
        self.assertEqual(ea.approver_unit(db, 5), 5)
        self.assertIsNone(ea.approver_unit(db, None))


if __name__ == "__main__":
    unittest.main()
