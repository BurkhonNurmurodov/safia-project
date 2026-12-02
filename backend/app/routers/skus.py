"""«SKUlar» (/skus) and one SKU's page (/skus/view?k=…) — `services/skus.py`.
The key rides in the QUERY: a code-less SKU is «~name», and names carry «/»."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.services import skus
from app.services.factory_scope import scoped_manager_ids

router = APIRouter(prefix="/api/skus", tags=["skus"])


def _units(db, payload, factory):
    # The plant lock first: `?factory=` never widens a locked viewer.
    return scoped_manager_ids(db, payload, factory, [])


@router.get("")
def list_skus(factory: Optional[int] = Query(default=None), db: Session = Depends(get_db),
              payload: dict = Depends(require_page("skus"))):
    """Every SKU of the plant as its places (cell · unit), plus the cells, units
    and owners they name — the page narrows by shift / brigadir itself."""
    out = skus.build(db, _units(db, payload, factory))
    out["skus"] = [{**{k: v for k, v in s.items() if k != "places"},
                    "places": [{"cell": p["cell"].id if p["cell"] else None,
                                "unit": p["unit"], "wc": p["wc"]} for p in s["places"]]}
                   for s in out["skus"].values()]
    return out


@router.get("/item")
def get_sku(k: str = Query(..., min_length=1), db: Session = Depends(get_db),
            payload: dict = Depends(require_page("skus"))):
    """One SKU: every cell that makes it, with its lines there (operation,
    labor, unit of measure), owner and brigadir. 404 outside the viewer's plant."""
    out = skus.build(db, _units(db, payload, None))
    s = out["skus"].get(k)
    if not s:
        raise HTTPException(404, "SKU not found")
    places = []
    for p in s["places"]:
        c = out["cells"].get(p["cell"].id) if p["cell"] else None
        u = out["units"].get(p["unit"]) or {}
        places.append({
            "cell": {"id": p["cell"].id, **c} if c else None,
            "owner": out["people"].get(c["owner_id"]) if c and c["owner_id"] else None,
            "unit": {"id": p["unit"], **u}, "wc": p["wc"], "lines": p["lines"],
        })
    return {k2: v for k2, v in s.items() if k2 != "places"} | {"places": places}
