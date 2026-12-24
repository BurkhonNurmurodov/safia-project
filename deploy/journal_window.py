"""A window of the service's own journal, printed into a deploy's job log.

Why it exists: what the server says about itself while it is slow or failing —
`[SERVER-STALL]`, `[SLOW-REQUEST]`, a traceback, the supervisor's lines — is
written to the journal and nowhere else (services/perf_watch.py), and the
journal is on the production box, which no session and no report door reaches.
On 23 Dec 2026 the platform stopped answering for 28 minutes in the evening and
came back by itself; the database could say WHEN, only the journal could say
WHY (docs/server-operations.md, «The journal through a deploy»).

Two ways to ask, both read by this one script:

  * a commit that CHANGES `deploy/journal-ask` — the window written there is
    printed by that commit's own deploy, once;
  * «Run workflow» (workflow_dispatch) with `journal_since` / `journal_until`
    (+ `journal_grep`) — no commit, no new bundle.

Read-only, bounded, never fails the deploy:
  * `journalctl` is run without a shell, for THIS unit only, at most 6 hours;
  * access-log lines are dropped unless they are a 5xx, query strings and
    anything shaped like a key are cut out of what is printed;
  * a traceback keeps its message lines and loses its `File …` frames unless
    `frames: keep` is asked; lines are cut at 500 characters, 1500 lines by
    default, never more than 4000.

Stdlib only; the deploy never depends on it.

    python journal_window.py <sha being deployed>
"""
from __future__ import annotations

import calendar
import os
import re
import subprocess
import sys

UNIT = "safia-production"
ASK_PATH = "deploy/journal-ask"
MAX_SPAN_S = 6 * 3600
MAX_DEFAULT = 1500
MAX_HARD = 4000
LINE_CHARS = 500

_STAMP = re.compile(r"^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)(?::(\d\d))?(?: UTC)?$")
_ACCESS = re.compile(r'"(?:GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD) \S+ HTTP/[\d.]+" (\d{3})')
_FRAME = re.compile(r'^\s+File ".*", line \d+')
_QUERY = re.compile(r"\?[^\s\"']+")
_SECRETS = (
    re.compile(r"\b\d{6,12}:[A-Za-z0-9_-]{30,}"),                 # a bot token
    re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}"),
    re.compile(r"(?i)\b(password|passwd|secret|token|api[_-]?key|authorization)"
               r"(\"?\s*[=:]\s*\"?)[^\s\"',;&]{4,}"),
    re.compile(r"\b[A-Za-z0-9_-]{40,}\b"),                        # any long opaque string
)


def stamp(text: str):
    """«2026-12-23 14:20» (UTC, always) → (journalctl's form, seconds) or None."""
    m = _STAMP.match((text or "").strip())
    if not m:
        return None
    y, mo, d, h, mi, s = (int(x) if x else 0 for x in m.groups())
    if not (1 <= mo <= 12 and 1 <= d <= 31 and h < 24 and mi < 60 and s < 60):
        return None
    try:
        secs = calendar.timegm((y, mo, d, h, mi, s, 0, 0, 0))
    except (ValueError, OverflowError):
        return None
    return f"{y:04d}-{mo:02d}-{d:02d} {h:02d}:{mi:02d}:{s:02d} UTC", secs


def parse_ask(text: str) -> dict:
    """`key: value` lines of the ask file; `#` comments and unknown keys ignored."""
    out = {}
    for line in (text or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        k, v = line.split(":", 1)
        k = k.strip().lower()
        if k in ("since", "until", "grep", "frames", "max"):
            out[k] = v.strip()
    return out


def redact(line: str) -> str:
    line = _QUERY.sub("?…", line)
    line = _SECRETS[0].sub("<bot-token>", line)
    line = _SECRETS[1].sub(lambda m: m.group(1) + " <cut>", line)
    line = _SECRETS[2].sub(lambda m: m.group(1) + m.group(2) + "<cut>", line)
    line = _SECRETS[3].sub("<cut>", line)
    return line[:LINE_CHARS]


def message(line: str) -> str:
    """The part after journald's «stamp host unit[pid]: » prefix."""
    i = line.find("]: ")
    return line[i + 3:] if i >= 0 else line


def select(lines, grep=None, frames="drop", limit=MAX_DEFAULT):
    """(kept lines, counts) — the filter, apart from journalctl so it is tested."""
    kept, n_access, n_frames, n_grep, over = [], 0, 0, 0, 0
    frame_before = False
    for raw in lines:
        msg = message(raw)
        was_frame, frame_before = frame_before, False
        m = _ACCESS.search(msg)
        if m and not m.group(1).startswith("5"):
            n_access += 1
            continue
        if frames != "keep":
            if _FRAME.match(msg):
                n_frames += 1
                frame_before = True
                continue
            if was_frame and msg.startswith("    "):   # the frame's source line
                n_frames += 1
                continue
        if grep is not None and not grep.search(msg):
            n_grep += 1
            continue
        if len(kept) >= limit:
            over += 1
            continue
        kept.append(redact(raw))
    return kept, {"access": n_access, "frames": n_frames, "grep": n_grep, "over": over}


def _git(*args) -> str | None:
    try:
        r = subprocess.run(["git", *args], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout if r.returncode == 0 else None


def the_ask(sha: str) -> tuple[dict, str] | None:
    """What was asked, and how: the dispatch inputs win, else an ask file this
    commit changed against the checkout (still the previously deployed commit)."""
    env = {k: (os.environ.get("JOURNAL_" + k.upper()) or "").strip()
           for k in ("since", "until", "grep", "frames", "max")}
    if env["since"] or env["until"]:
        return {k: v for k, v in env.items() if v}, "the «Run workflow» inputs"
    new = _git("show", f"{sha}:{ASK_PATH}") if sha else None
    if new is None:
        return None
    old = _git("show", f"HEAD:{ASK_PATH}")
    if old is not None and old == new:
        return None
    ask = parse_ask(new)
    return (ask, f"{ASK_PATH} at {sha[:8]}") if ask.get("since") else None


def main(argv) -> int:
    asked = the_ask(argv[1] if len(argv) > 1 else "")
    if not asked:
        print("journal: no window asked")
        return 0
    ask, how = asked
    since, until = stamp(ask.get("since", "")), stamp(ask.get("until", ""))
    if not since or not until:
        print(f"journal: `since` and `until` must read «YYYY-MM-DD HH:MM» (UTC) — got "
              f"{ask.get('since')!r} / {ask.get('until')!r}")
        return 0
    if not 0 < until[1] - since[1] <= MAX_SPAN_S:
        print("journal: the window must end after it starts and span at most 6 hours")
        return 0
    grep = None
    if ask.get("grep"):
        try:
            grep = re.compile(ask["grep"][:300])
        except re.error as e:
            print(f"journal: `grep` is not a regular expression ({e})")
            return 0
    try:
        limit = max(1, min(MAX_HARD, int(ask.get("max") or MAX_DEFAULT)))
    except ValueError:
        limit = MAX_DEFAULT
    frames = "keep" if ask.get("frames", "").lower() == "keep" else "drop"

    cmd = ["journalctl", "-u", UNIT, "--since", since[0], "--until", until[0],
           "--utc", "--no-pager", "-o", "short-iso"]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=45)
    except (OSError, subprocess.SubprocessError) as e:
        print(f"journal: journalctl could not be read ({type(e).__name__}: {e})")
        return 0
    lines = [ln for ln in r.stdout.splitlines() if ln.strip()]
    kept, n = select(lines, grep=grep, frames=frames, limit=limit)
    print(f"journal: {UNIT}, {since[0]} → {until[0]} (asked by {how})")
    print(f"journal: {len(lines)} lines in the window · {len(kept)} printed · left out: "
          f"{n['access']} access lines, {n['frames']} traceback frames, "
          f"{n['grep']} not matching `grep`, {n['over']} past the limit of {limit}")
    if r.returncode != 0 or r.stderr.strip():
        print(f"journal: journalctl said (rc {r.returncode}): {r.stderr.strip()[:400]}")
    for ln in kept:
        print(ln)
    print("journal: end")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Exception as e:                      # never the deploy's problem
        print(f"journal: failed ({type(e).__name__}: {e})")
        sys.exit(0)
