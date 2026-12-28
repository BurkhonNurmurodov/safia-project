"""The Hub sync's rules, with no database — what an event or a pulled task
DOES to a task (contract: docs/plan-hub-sync-contract.md, «Events», «Delivery»,
«Nightly reconciliation»). `hub_engine` loads and saves; everything it decides
is decided here, so it is tested without Postgres (tests/test_hub_rules.py).

A task's state is two dicts in the contract's own form: `fields` (key → value,
by the `fieldUpdatedAt` keys plus `decision`, `haccp.round`, `recurrenceOf`)
and `fat` (key → the change time as received). Times are kept as the wire
strings and compared as datetimes, so what is sent back is what came in.
"""
import re
import uuid
from datetime import date, datetime, timedelta, timezone

STATUSES = ("new", "progress", "review", "revision", "done", "rejected")
DECIDED = ("done", "revision", "rejected")      # a move to one carries a decision
CLOSED = ("done", "rejected")                   # leaving one clears the decision
EDITABLE = (
    "title", "description", "department", "owner", "coowners", "reviewer", "due",
    "priority", "standard", "recurrence", "help", "country",
    "haccp.participants", "haccp.reviewers", "haccp.result",
    "haccp.correctiveMeasures", "haccp.urgent",
)
FAT_KEYS = EDITABLE + ("status", "archived")
HACCP_KEYS = ("participants", "reviewers", "result", "correctiveMeasures", "urgent")
TYPES = ("task.created", "task.updated", "task.status_changed", "comment.added",
         "file.added", "file.removed", "task.archived", "task.unarchived", "task.deleted")
MIMES = (
    "image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain", "video/mp4",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    # PPTX — beyond contract v5, added 2026-12-18 on the operator's ask (docs/hub-sync.md).
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
)
MAX_FILE = 20 * 1024 * 1024
FUTURE = timedelta(minutes=5)
COUNTRIES = ("UZ", "KZ")
RESULT_PREFIX = "Результат: "
# `country` (change 5.1) has none on purpose: until the Hub sends it, a task's is unknown, not UZ.
DEFAULTS = {
    "description": "", "department": None, "owner": None, "coowners": [], "reviewer": None,
    "due": None, "priority": "normal", "standard": "", "recurrence": "none", "help": "",
    "status": "new", "decision": None, "archived": False, "recurrenceOf": None,
}
HACCP_DEFAULTS = {
    "haccp.participants": [], "haccp.reviewers": [], "haccp.result": "",
    "haccp.correctiveMeasures": "", "haccp.urgent": False, "haccp.round": 1,
}


class Invalid(ValueError):
    """The contract's `400 invalid_event` — its message says what broke."""


# ── values ────────────────────────────────────────────────────────────────────

def parse_time(raw) -> datetime | None:
    """An ISO 8601 time WITH its zone, as an aware datetime; None otherwise."""
    if not isinstance(raw, str) or not 10 < len(raw) <= 40:
        return None
    try:
        t = datetime.fromisoformat(raw[:-1] + "+00:00" if raw.endswith(("Z", "z")) else raw)
    except ValueError:
        return None
    return t if t.tzinfo else None


def wire(t: datetime) -> str:
    """A datetime as the contract writes it: UTC, milliseconds, Z."""
    return t.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def check_time(raw, what: str, now: datetime) -> str:
    t = parse_time(raw)
    if t is None:
        raise Invalid(f"{what}: not an ISO 8601 time with a zone")
    if t > now + FUTURE:
        raise Invalid(f"{what}: more than 5 minutes ahead")
    return raw


def _text(v, what: str, limit: int, required=False) -> str:
    if v is None and not required:
        return ""
    if not isinstance(v, str) or len(v) > limit or (required and not v.strip()):
        raise Invalid(f"{what}: a string of {'1–' if required else 'up to '}{limit} characters expected")
    return v


def _uuid(v, what: str) -> str:
    """A UUID checked and kept AS RECEIVED — ids are matched by their spelling."""
    try:
        if isinstance(v, str) and len(v) == 36:
            uuid.UUID(v)
            return v
    except ValueError:
        pass
    return _bad(what)


def _bad(what):
    raise Invalid(f"{what}: a UUID expected")


def _person(v, what: str, nullable=True, title=False):
    if nullable and (v is None or (isinstance(v, dict) and not (v.get("name") or "").strip())):
        return None                                 # nobody named
    if not isinstance(v, dict):
        raise Invalid(f"{what}: {{name}} expected")
    out = {"name": _text(v.get("name"), f"{what}.name", 300, required=True)}
    if title:
        out["title"] = _text(v.get("title"), f"{what}.title", 300)
    return out


def _people(v, what: str) -> list:
    if v is None:
        return []
    if not isinstance(v, list) or len(v) > 200:
        raise Invalid(f"{what}: a list of {{name}} expected")
    return [_person(p, f"{what}[{i}]", nullable=False) for i, p in enumerate(v)]


def _choice(v, what: str, options, default):
    if v is None:
        return default
    if v not in options:
        raise Invalid(f"{what}: one of {', '.join(options)} expected")
    return v


def _due(v, what: str):
    if v is None:
        return None
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        raise Invalid(f"{what}: YYYY-MM-DD expected")
    try:
        date.fromisoformat(v)
    except ValueError:
        raise Invalid(f"{what}: not a real date")
    return v


def _bool(v, what: str) -> bool:
    if not isinstance(v, bool):
        raise Invalid(f"{what}: true or false expected")
    return v


def clean_field(key: str, v):
    """One field's value checked and in the stored form; Invalid otherwise."""
    if key == "title":
        return _text(v, key, 300, required=True)
    if key == "description":
        return _text(v, key, 20000)
    if key in ("department", "owner", "reviewer"):
        return _person(v, key)
    if key in ("coowners", "haccp.participants", "haccp.reviewers"):
        return _people(v, key)
    if key == "due":
        return _due(v, key)
    if key == "priority":
        return _choice(v, key, ("normal", "high", "critical"), "normal")
    if key == "standard":
        return _text(v, key, 300)
    if key == "recurrence":
        return _choice(v, key, ("none", "daily", "weekly", "monthly"), "none")
    if key == "help":
        return _text(v, key, 2000)
    if key == "country":
        return _choice(v.upper() if isinstance(v, str) else v, key, COUNTRIES, "UZ")
    if key in ("haccp.result", "haccp.correctiveMeasures"):
        return _text(v, key, 20000)
    if key in ("haccp.urgent", "archived"):
        return _bool(v, key)
    if key == "status":
        return _choice(v, key, STATUSES, None) or _bad_status()
    raise Invalid(f"{key}: not a field this contract syncs")


def _bad_status():
    raise Invalid("status: one of " + ", ".join(STATUSES) + " expected")


def clean_round(v, what="haccpRound") -> int:
    if isinstance(v, bool) or not isinstance(v, int) or v < 1:
        raise Invalid(f"{what}: an integer ≥ 1 expected")
    return v


def clean_decision(v, what="decision", status=None):
    if v is None:
        return None
    if not isinstance(v, dict):
        raise Invalid(f"{what}: an object expected")
    action = _choice(v.get("action"), f"{what}.action", DECIDED, None)
    if action is None or (status is not None and action != status):
        raise Invalid(f"{what}.action: must equal the status it comes with")
    t = v.get("at")
    if parse_time(t) is None:
        raise Invalid(f"{what}.at: not an ISO 8601 time with a zone")
    return {"id": _uuid(v.get("id"), f"{what}.id"), "action": action,
            "note": _text(v.get("note"), f"{what}.note", 20000),
            "by": _person(v.get("by"), f"{what}.by", nullable=False, title=True), "at": t}


def clean_haccp_decision(v, what="haccpDecision") -> dict:
    if not isinstance(v, dict):
        raise Invalid(f"{what}: an object expected")
    t = v.get("at")
    if parse_time(t) is None:
        raise Invalid(f"{what}.at: not an ISO 8601 time with a zone")
    return {"id": _uuid(v.get("id"), f"{what}.id"),
            "by": _person(v.get("by"), f"{what}.by", nullable=False, title=True),
            "action": _choice(v.get("action"), f"{what}.action", ("done", "revision"), None)
            or _bad_action(what),
            "note": _text(v.get("note"), f"{what}.note", 20000), "at": t,
            "round": clean_round(v.get("round"), f"{what}.round")}


def _bad_action(what):
    raise Invalid(f"{what}.action: done or revision expected")


def clean_comment(v, what="comment") -> dict:
    if not isinstance(v, dict):
        raise Invalid(f"{what}: an object expected")
    t = v.get("at")
    if parse_time(t) is None:
        raise Invalid(f"{what}.at: not an ISO 8601 time with a zone")
    return {"id": _uuid(v.get("id"), f"{what}.id"),
            "author": _person(v.get("author"), f"{what}.author", nullable=False),
            "text": _text(v.get("text"), f"{what}.text", 20000), "at": t}


def clean_file(v, what="file") -> dict:
    if not isinstance(v, dict):
        raise Invalid(f"{what}: an object expected")
    size = v.get("size")
    if isinstance(size, bool) or not isinstance(size, int) or not 0 <= size <= MAX_FILE:
        raise Invalid(f"{what}.size: 0–{MAX_FILE} bytes expected")
    sha = v.get("sha256")
    if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", sha):
        raise Invalid(f"{what}.sha256: 64 hex characters expected")
    t = v.get("at")
    if parse_time(t) is None:
        raise Invalid(f"{what}.at: not an ISO 8601 time with a zone")
    url = v.get("url")
    if not isinstance(url, str) or not url.startswith("https://") or len(url) > 1000:
        raise Invalid(f"{what}.url: an https address expected")
    return {"id": _uuid(v.get("id"), f"{what}.id"),
            "name": _text(v.get("name"), f"{what}.name", 300, required=True),
            "mimeType": _choice(v.get("mimeType"), f"{what}.mimeType", MIMES, None)
            or _bad_mime(what),
            "size": size, "sha256": sha,
            "stage": _choice(v.get("stage"), f"{what}.stage", ("before", "after", "document"), None)
            or _bad_stage(what),
            "uploadedBy": _person(v.get("uploadedBy"), f"{what}.uploadedBy", nullable=False),
            "at": t, "url": url}


def _bad_mime(what):
    raise Invalid(f"{what}.mimeType: not a type this contract allows")


def _bad_stage(what):
    raise Invalid(f"{what}.stage: before, after or document expected")


def clean_ids(v, what="task") -> dict:
    if not isinstance(v, dict):
        raise Invalid(f"{what}: {{hub, partner}} expected")
    out = {}
    for side in ("hub", "partner"):
        x = v.get(side)
        if x is not None and (not isinstance(x, str) or not 0 < len(x) <= 100):
            raise Invalid(f"{what}.{side}: an ID of 1–100 characters expected")
        out[side] = x
    if not out["hub"] and not out["partner"]:
        raise Invalid(f"{what}: names no ID")
    return out


def flat(obj: dict) -> dict:
    """`haccp: {result}` and `"haccp.result"` read alike — the dotted key wins."""
    out = dict(obj)
    nested = out.pop("haccp", None)
    if isinstance(nested, dict):
        for k, v in nested.items():
            out.setdefault(f"haccp.{k}", v)
    return out


# ── «latest change wins» ──────────────────────────────────────────────────────

def wins(new_at: str, cur_at, origin: str) -> bool:
    """Does a change made at `new_at` replace the value kept since `cur_at`?
    Later wins; on an equal time the Hub's value wins (the IMS is the Partner)."""
    if cur_at is None:
        return True
    a, b = parse_time(new_at), parse_time(cur_at)
    if b is None:
        return True
    return a > b or (a == b and origin == "hub")


def _put(fields, fat, key, value, at, origin) -> bool:
    """Apply one field by the rule. True when the stored state changed."""
    if not wins(at, fat.get(key), origin):
        return False
    changed = fields.get(key) != value or fat.get(key) != at
    fields[key], fat[key] = value, at
    return changed


def _status(fields, fat, status, decision, at, origin) -> bool:
    cur = fields.get("status")
    if not wins(at, fat.get("status"), origin):
        return False
    if status in DECIDED:
        new_decision = decision
    elif cur in CLOSED:
        new_decision = None
    else:
        new_decision = fields.get("decision")
    changed = (cur, fields.get("decision"), fat.get("status")) != (status, new_decision, at)
    fields["status"], fields["decision"], fat["status"] = status, new_decision, at
    return changed


def _round(fields, n) -> bool:
    if n is None or n <= (fields.get("haccp.round") or 0):
        return False
    fields["haccp.round"] = n
    return True


class Delta:
    """What one event or one pulled task adds beside the fields: the rows the
    engine inserts when their id is new."""

    def __init__(self):
        self.changed = False
        self.comments: list[dict] = []
        self.files: list[dict] = []
        self.removed: list[str] = []
        self.decisions: list[dict] = []
        self.skipped: list[str] = []          # the pull's fields that failed a check


# ── an event ──────────────────────────────────────────────────────────────────

def check_envelope(ev, now: datetime) -> dict:
    """The envelope checked; the event back with `task` cleaned. Invalid on a breach."""
    if not isinstance(ev, dict):
        raise Invalid("the body is not a JSON object")
    _uuid(ev.get("eventId"), "eventId")
    if ev.get("type") not in TYPES:
        raise Invalid("type: not an event type this contract has")
    if ev.get("origin") not in ("hub", "partner"):
        raise Invalid("origin: hub or partner expected")
    check_time(ev.get("occurredAt"), "occurredAt", now)
    # The actor is for history only: kept if it is an object, never a reason to refuse.
    actor = ev.get("actor") if isinstance(ev.get("actor"), dict) else None
    if ev.get("data") is not None and not isinstance(ev.get("data"), dict):
        raise Invalid("data: an object expected")
    return {**ev, "actor": actor, "task": clean_ids(ev.get("task")), "data": ev.get("data") or {}}


def check_event(ev: dict) -> dict:
    """The event's `data` checked BEFORE anything is applied — a breach is a 400
    whatever the task's state. Returns the cleaned data."""
    t, d = ev["type"], ev["data"]
    if t == "task.updated":
        changes = d.get("changes")
        if not isinstance(changes, dict):
            raise Invalid("data.changes: an object expected")
        out = {}
        for k, v in flat(changes).items():
            if k not in EDITABLE:
                raise Invalid(f"data.changes.{k}: not an editable key")
            out[k] = clean_field(k, v)
        return {"changes": out}
    if t == "task.status_changed":
        out = {}
        if "status" in d and d["status"] is not None:
            out["status"] = clean_field("status", d["status"])
            if out["status"] in DECIDED:
                if d.get("decision") is None:
                    raise Invalid("data.decision: required with " + out["status"])
                out["decision"] = clean_decision(d["decision"], "data.decision", out["status"])
        if d.get("haccpDecision") is not None:
            out["haccpDecision"] = clean_haccp_decision(d["haccpDecision"], "data.haccpDecision")
        if "status" not in out and "haccpDecision" not in out:
            raise Invalid("data.status: required unless a haccpDecision is sent")
        if d.get("haccpRound") is not None:
            out["haccpRound"] = clean_round(d["haccpRound"], "data.haccpRound")
        out["resultText"] = _text(d.get("resultText"), "data.resultText", 20000)
        out["note"] = _text(d.get("note"), "data.note", 20000)
        return out
    if t == "comment.added":
        return {"comment": clean_comment(d.get("comment"), "data.comment")}
    if t == "file.added":
        return {"file": clean_file(d.get("file"), "data.file")}
    if t == "file.removed":
        return {"fileId": _uuid(d.get("fileId"), "data.fileId"),
                "reason": _text(d.get("reason"), "data.reason", 2000)}
    if t == "task.deleted":
        return {"reason": _text(d.get("reason"), "data.reason", 2000)}
    if t == "task.created":
        if not isinstance(d.get("task"), dict):
            raise Invalid("data.task: the full Task object expected")
        return {"task": d["task"]}
    return {}


def apply_event(fields: dict, fat: dict, ev: dict, data: dict, known: dict) -> Delta:
    """Apply a checked event (not task.created / task.deleted — the engine's)
    to the task's state. `known` = {"comments", "files", "removed", "decisions"}:
    the ids the task already holds. Mutates `fields` / `fat`."""
    out, t, at, origin = Delta(), ev["type"], ev["occurredAt"], ev["origin"]
    if t == "task.updated":
        for k, v in data["changes"].items():
            out.changed |= _put(fields, fat, k, v, at, origin)
    elif t == "task.status_changed":
        if "status" in data:
            out.changed |= _status(fields, fat, data["status"], data.get("decision"), at, origin)
        if "haccpRound" in data:
            out.changed |= _round(fields, data["haccpRound"])
        # Added even when the status above lost on time (contract, «Statuses»).
        if data["resultText"] and ev["eventId"] not in known["comments"]:
            out.comments.append({"id": ev["eventId"], "author": {"name": (ev.get("actor") or {}).get("name") or "—"},
                                 "text": RESULT_PREFIX + data["resultText"], "at": at})
        hd = data.get("haccpDecision")
        if hd and hd["id"] not in known["decisions"]:
            out.decisions.append(hd)
    elif t == "comment.added":
        if data["comment"]["id"] not in known["comments"]:
            out.comments.append(data["comment"])
    elif t == "file.added":
        f = data["file"]
        if f["id"] not in known["files"] and f["id"] not in known["removed"]:
            out.files.append(f)
    elif t == "file.removed":
        if data["fileId"] not in known["removed"]:
            out.removed.append(data["fileId"])
    elif t in ("task.archived", "task.unarchived"):
        out.changed |= _put(fields, fat, "archived", t == "task.archived", at, origin)
    out.changed |= bool(out.comments or out.files or out.removed or out.decisions)
    return out


# ── a whole task (task.created, the nightly pull) ─────────────────────────────

def merge_full(fields: dict, fat: dict, task: dict, known: dict, now: datetime,
               strict: bool, removed_ids=()) -> Delta:
    """Merge a full Task by the event rules into `fields` / `fat` (both empty
    for a task new here). `strict` (task.created) raises Invalid on the first
    breach; otherwise (the pull) a field that fails is skipped and named in
    `skipped`, and the rest is merged (contract, «Nightly reconciliation»)."""
    out = Delta()
    task = flat(task)
    sent_fat = task.get("fieldUpdatedAt")
    if not isinstance(sent_fat, dict):
        if strict:
            raise Invalid("task.fieldUpdatedAt: an object expected")
        sent_fat = {}

    def guard(what, fn):
        try:
            return fn()
        except Invalid as exc:
            if strict:
                raise
            out.skipped.append(str(exc))
            return _SKIP

    new = not fields
    for key in FAT_KEYS:
        if key not in task:
            continue
        at = sent_fat.get(key)
        if at is not None and guard(key, lambda: check_time(at, f"fieldUpdatedAt.{key}", now)) is _SKIP:
            continue
        value = guard(key, lambda: clean_field(key, task[key]))
        if value is _SKIP:
            continue
        if key == "status":
            dec = guard("decision", lambda: clean_decision(
                task.get("decision"), "task.decision", value if value in DECIDED else None))
            if dec is _SKIP:
                continue
            if value in DECIDED and dec is None:
                if strict:
                    raise Invalid("task.decision: required with " + value)
                out.skipped.append("task.decision: required with " + value)
                continue
            if at is None:
                if new:
                    fields["status"], fields["decision"] = value, dec
                continue
            if wins(at, fat.get("status"), "hub"):
                changed = (fields.get("status"), fields.get("decision"), fat.get("status")) != (value, dec, at)
                fields["status"], fields["decision"], fat["status"] = value, dec, at
                out.changed |= changed
            continue
        if at is None:
            if new:
                fields[key] = value
            continue
        out.changed |= _put(fields, fat, key, value, at, "hub")

    if new and "title" not in fields:
        raise Invalid("task.title: required")
    rnd = task.get("haccp.round")
    if rnd is not None:
        n = guard("haccp.round", lambda: clean_round(rnd, "task.haccp.round"))
        if n is not _SKIP:
            out.changed |= _round(fields, n)
    if new and fields.get("recurrenceOf") is None and task.get("recurrenceOf") is not None:
        r = guard("recurrenceOf", lambda: clean_ids(task["recurrenceOf"], "task.recurrenceOf"))
        if r is not _SKIP:
            fields["recurrenceOf"] = r

    for i, c in enumerate(_list(task.get("comments"), "task.comments", strict, out)):
        c = guard("comment", lambda: clean_comment(c, f"task.comments[{i}]"))
        if c is not _SKIP and c["id"] not in known["comments"]:
            out.comments.append(c)
    removed = set(known["removed"]) | set(removed_ids)
    for fid in removed_ids:
        if fid not in known["removed"]:
            out.removed.append(fid)
    for i, f in enumerate(_list(task.get("files"), "task.files", strict, out)):
        f = guard("file", lambda: clean_file(f, f"task.files[{i}]"))
        if f is not _SKIP and f["id"] not in known["files"] and f["id"] not in removed:
            out.files.append(f)
    for i, d in enumerate(_list(task.get("haccp.decisions"), "task.haccp.decisions", strict, out)):
        d = guard("decision", lambda: clean_haccp_decision(d, f"task.haccp.decisions[{i}]"))
        if d is not _SKIP and d["id"] not in known["decisions"]:
            out.decisions.append(d)
    out.changed |= bool(out.comments or out.files or out.removed or out.decisions)
    return out


_SKIP = object()


def _list(v, what, strict, out) -> list:
    if v is None:
        return []
    if isinstance(v, list):
        return v
    if strict:
        raise Invalid(f"{what}: a list expected")
    out.skipped.append(f"{what}: a list expected")
    return []


def with_defaults(fields: dict, kind: str) -> dict:
    """A new task's state, with every field the merge did not set at its default."""
    base = dict(DEFAULTS)
    if kind == "haccp":
        base.update(HACCP_DEFAULTS)
    base.update(fields)
    return base
