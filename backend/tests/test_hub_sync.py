"""The Hub sync's connection: the address it sends key B to, and key A failing closed."""
import unittest
from unittest import mock

from app.services import hub_sync


class NormBase(unittest.TestCase):
    def test_host_or_full_address(self):
        want = "https://hub.example.uz/hub/api/partner-sync/v1"
        for raw in ("hub.example.uz", "https://hub.example.uz/", want, want + "/"):
            self.assertEqual(hub_sync.norm_base(raw), want)
        self.assertIsNone(hub_sync.norm_base("  "))

    def test_refused(self):
        for raw in ("http://hub.example.uz", "https://localhost:8000", "https://10.0.0.5",
                    "https://127.0.0.1", "https://hub.example.uz/other", "https://u:p@hub.example.uz",
                    "https://hub.example.uz/?x=1"):
            with self.assertRaises(ValueError, msg=raw):
                hub_sync.norm_base(raw)


class KeyMatches(unittest.TestCase):
    def _keys(self, current, nxt):
        stored = {hub_sync.K_KEY_IN: current, hub_sync.K_KEY_IN_NEXT: nxt}
        return mock.patch.object(hub_sync, "_open", lambda db, k: (stored[k] is not None, stored[k]))

    def test_current_and_next(self):
        with self._keys("aaa", "bbb"):
            self.assertEqual(hub_sync.key_matches(None, "aaa"), "current")
            self.assertEqual(hub_sync.key_matches(None, "bbb"), "next")
            self.assertIsNone(hub_sync.key_matches(None, "ccc"))

    def test_fails_closed(self):
        with self._keys(None, None):
            self.assertIsNone(hub_sync.key_matches(None, ""))
            self.assertIsNone(hub_sync.key_matches(None, None))
            self.assertIsNone(hub_sync.key_matches(None, "anything"))
        with self._keys("aaa", None):
            self.assertIsNone(hub_sync.key_matches(None, ""))


class TypedKey(unittest.TestCase):
    def test_kept_as_typed(self):
        k = "Ab-_.~" * 5
        self.assertEqual(hub_sync.typed_key(f"  {k}\n"), k)

    def test_refused(self):
        for raw in ("", "short-key", "x" * 23, "has a space in it 1234567890", "tab\tinside-1234567890abcdef",
                    "кириллица-кириллица-кириллица", "x" * 301):
            with self.assertRaises(ValueError, msg=raw):
                hub_sync.typed_key(raw)


class MatchKey(unittest.TestCase):
    def test_case_and_spaces(self):
        self.assertEqual(hub_sync.match_key("  Aripova   Manzura "), hub_sync.match_key("aripova manzura"))


if __name__ == "__main__":
    unittest.main()
