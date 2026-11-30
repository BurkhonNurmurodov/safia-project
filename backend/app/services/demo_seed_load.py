"""The demo world's rows for «Zagruzka fayli», «Zagruzka», «Kunlik», «Odam soni», «Ish grafigi», «Xodimlar»: typed plan/fact, people, closed days, attendance, placements.

Called by `services/demo_seed.seed` with the core world (`demo_seed.World`),
inside a demo process only (app/demo_mode.py).
"""
from __future__ import annotations

from sqlalchemy.orm import Session


def seed(db: Session, world) -> dict:
    return {}
