"""The demo world's rows for «Vazifalar», «Xavotirlar», «Yacheyka xavotirlari», «Ojidaniya», «Kutish yechimlari», «Perenaladka», «Sifat», «Qabul»: the unit's records.

Called by `services/demo_seed.seed` with the core world (`demo_seed.World`),
inside a demo process only (app/demo_mode.py).
"""
from __future__ import annotations

from sqlalchemy.orm import Session


def seed(db: Session, world) -> dict:
    return {}
