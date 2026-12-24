"""Camera proofs a stale page clock stamped at the day's FIRST SECOND — re-judged
by the instant each photo ARRIVED (docs/checklist-camera.md «The clock»,
docs/data-fixes.md; the operator's ruling of 2026-12-24: «Re-judge the 15»).

Until v4.1016.1 the camera page could start on a session remembered from an
earlier shift, so a shot claimed a time a day old; the server refused the claim
and stamped the checklist day's floor instead — 17:00:00 for a night shift,
00:00:00 for a day one, 12:00:00 for Almaty's — a time nobody claimed. The date
rule then answered «date_mismatch» about that invented time.

What this does, and the three things it deliberately does not:

* **The photo's judged time becomes its arrival.** `captured_at` is set to
  `received_at` — the one instant the server knows for certain, and what
  `leader_proof.settle_clock` now writes for every impossible claim. `stamp`
  is left alone: it is the text BURNT into the picture, which nothing can
  change, and the two disagreeing on these rows is the truth about them.
* **The platform's own date rule answers again.** The verdict's clocks are
  rebuilt from the roll (`leader_proof.server_clocks`, what the reviewer wrote
  them with) and `leader_ai.sync_date_flags` re-derives the date flags — a
  time inside the task's window clears «date_mismatch», a time outside it
  leaves the refusal standing, now for a true reason. Nothing here decides
  what «inside the window» means.
* **It does not rule.** `resolution` is never written: no person looked, and
  an approval there would count as the AI being wrong in the calibration
  stats, when it was the clock.
* **It does not touch what a person ruled.** A verdict with a resolution, a
  task under an admin's own «done / not done», an objection already settled —
  each is left and named.
* **It does not touch a proof that passed.** A floor stamp that happened to
  sit inside the window cost nothing; moving its time could only take a
  passed task away.

An objection still OPEN on a verdict the re-derive cleared is settled in the
leader's favour, with the reason in its chat; one whose verdict still stands
(another flag, or a real time outside the window) stays open and gets a note
saying what changed. Nobody is messaged from here.

Everything is one transaction — the caller commits. Run it twice and the second
run finds nothing: a corrected photo is no longer floor-stamped.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (LeaderAiDispute, LeaderAiReview, LeaderTaskDay, LeaderTaskEntry,
                        LeaderTaskOverride, LeaderTaskPhoto, RoleProfile)

TASHKENT = timezone(timedelta(hours=5))

# The first second of a checklist day, by shift: a day shift's midnight,
# Almaty's 12:00, a night shift's 17:00 (`leader_ai.NIGHT_CLOCK`).
FLOORS = ("00:00:00", "12:00:00", "17:00:00")
# A floor stamp is told from an honest shot at that very second by the two
# clocks the row keeps: it ARRIVED well after its stamp, and the phone's own
# clock at the shutter (`skew_s` = phone − claimed) was further ahead still —
# the page claimed a time before the floor, and the floor is what was written.
MARGIN_S = 120

# What a row of the answer says happened (`state`).
CLEARED = "cleared"            # no flag left — the task counts
DATE_CLEARED = "date_cleared"  # the date flag went, another one stands
STANDS = "stands"              # the real time is outside the window too
RULED = "ruled"                # a person ruled — left to them
NOT_REFUSED = "not_refused"    # no date refusal on it — left as judged
NOT_FLOOR = "not_floor"        # not a floor stamp (or already corrected)
NO_REVIEW = "no_review"        # nothing was ever judged
GONE = "gone"                  # the photo row is no longer there


def floor_stamped(photo: LeaderTaskPhoto, day: str) -> bool:
    """Is this photo's stored time the checklist day's floor, written over a
    claim the server refused? True only for the rows this repair is about."""
    if photo.captured_at is None or photo.received_at is None or photo.skew_s is None:
        return False
    loc = photo.captured_at.astimezone(TASHKENT)
    if loc.strftime("%Y-%m-%d") != str(day)[:10] or loc.strftime("%H:%M:%S") not in FLOORS:
        return False
    gap = (photo.received_at - photo.captured_at).total_seconds()
    return gap >= MARGIN_S and photo.skew_s > gap + MARGIN_S


def _person_ruled(db: Session, rev: LeaderAiReview, day: LeaderTaskDay, task_id: int) -> bool:
    from app.services import leader_bot, leader_dispute
    if rev.resolution is not None:
        return True
    if db.query(LeaderTaskOverride.id).filter_by(
            uid=leader_bot.day_uid(day.id), task_id=task_id).first():
        return True
    return db.query(LeaderAiDispute.id).filter(
        LeaderAiDispute.ref == rev.ref,
        LeaderAiDispute.status.in_((leader_dispute.APPROVED, leader_dispute.REJECTED)),
    ).first() is not None


def hm(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(TASHKENT).strftime("%d.%m %H:%M")


def note_for(state: str, was: str, now: str) -> str:
    """The sentence an open objection's chat is given — Uzbek, like every
    system line a one-shot writes."""
    head = (f"Rasmga bosilgan vaqt ({hm(was)}) platforma xatosi edi: kamera sahifasi "
            f"eski soatni ko'rsatgan. Rasm aslida {hm(now)} da kelgan.")
    tail = {
        CLEARED: " Bu vaqt vazifa oynasi ichida — sana bo'yicha rad etish bekor qilindi, "
                 "e'tiroz qanoatlantirildi.",
        DATE_CLEARED: " Sana bo'yicha rad etish bekor qilindi; qolgan sabab bo'yicha "
                      "e'tiroz davom etadi.",
        STANDS: " Bu vaqt ham vazifa oynasidan tashqarida — sana bo'yicha rad etish "
                "o'z kuchida qoladi.",
    }
    return head + tail[state]


def rejudge(db: Session, photo_ids, *, by: str) -> list[dict]:
    """Correct the named photos' time and re-derive their verdicts. Returns one
    row per photo id, in order: who, which day and task, and its `state`.
    Does not commit."""
    from app.services import leader_ai, leader_dispute, leader_proof
    from app.services import leader_appeal_chat as chat

    out: list[dict] = []
    work: dict[int, dict] = {}
    for pid in photo_ids:
        row: dict = {"photo": int(pid)}
        out.append(row)
        p = db.get(LeaderTaskPhoto, int(pid))
        if p is None:
            row["state"] = GONE
            continue
        day = db.get(LeaderTaskDay, p.day_id)
        prof = db.get(RoleProfile, p.leader_id)
        row.update(leader_id=p.leader_id,
                   leader=getattr(prof, "name", None) or f"#{p.leader_id}",
                   day=str(getattr(day, "date", "") or "")[:10], task=p.task_id)
        if day is None or not floor_stamped(p, row["day"]):
            row["state"] = NOT_FLOOR
            continue
        entry = (db.query(LeaderTaskEntry)
                 .filter_by(day_id=p.day_id, task_id=p.task_id).first())
        rev = (db.query(LeaderAiReview)
               .filter_by(ref=leader_ai.bot_ref(entry.id)).first() if entry else None)
        if rev is None or rev.reviewed_at is None:
            row["state"] = NO_REVIEW
            continue
        row.update(ref=rev.ref, before=list(rev.flags or []))
        if "date_mismatch" not in row["before"]:
            row["state"] = NOT_REFUSED
            continue
        if _person_ruled(db, rev, day, p.task_id):
            row["state"] = RULED
            continue
        row.update(was=p.captured_at.isoformat(), now=p.received_at.isoformat())
        p.captured_at = p.received_at
        p.deferred = False
        w = work.setdefault(rev.id, {"rev": rev, "entry": entry, "rows": [], "photos": []})
        w["rows"].append(row)
        w["photos"].append(p)
    if not work:
        return out

    db.flush()
    for w in work.values():
        clocks = leader_proof.server_clocks(db, w["entry"].id)
        if clocks is not None:
            w["rev"].clocks = clocks
            w["rev"].image_date = leader_ai.clocks_text(clocks)[:200] or None
    db.flush()
    leader_ai.sync_date_flags(db, review_ids=list(work), commit=False)

    at = datetime.now(timezone.utc)
    for w in work.values():
        rev = w["rev"]
        after = list(rev.flags or [])
        late = "date_mismatch" in after
        state = STANDS if late else (DATE_CLEARED if after else CLEARED)
        for p in w["photos"]:
            p.late = late
        first = w["rows"][0]
        text = note_for(state, first["was"], first["now"])
        touched = []
        for d in (db.query(LeaderAiDispute)
                  .filter(LeaderAiDispute.ref == rev.ref,
                          LeaderAiDispute.status.in_(leader_dispute.OPEN_STATES))
                  .order_by(LeaderAiDispute.id).all()):
            if leader_dispute.kind_of(db, d) != leader_dispute.KIND_AI:
                continue
            if state == CLEARED:
                d.status = leader_dispute.APPROVED
                d.decision_note = text[:leader_dispute.REASON_MAX]
                d.decided_by_name = by[:160]
                d.decided_by_telegram = None
                d.decided_at = at
                chat.ruling(db, chat.DISPUTE, d.id, chat.APPROVED, note=text,
                            actor_name=by, actor_telegram=None, actor_role="admin")
            else:
                chat.add(db, chat.DISPUTE, d.id, kind=chat.MESSAGE, text=text,
                         author_name=by, author_role="admin")
            touched.append(d.id)
        for row in w["rows"]:
            row.update(state=state, after=after, objections=touched or None)
    db.flush()
    return out
