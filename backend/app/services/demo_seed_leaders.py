"""The demo world's rows for «Liderlar» and «Imtihon»: checklist days, verdicts, objections, late proofs, exam attempts.

Called by `services/demo_seed.seed` with the core world (`demo_seed.World`),
inside a demo process only (app/demo_mode.py).
"""
from __future__ import annotations

from sqlalchemy.orm import Session


def seed(db: Session, world) -> dict:
    return {}
