"""The admin's report when the in-app proof camera fails on somebody's device.

`/proof/camera` (frontend/src/pages/ProofCamera.jsx) puts a leader on a failure
screen when the camera cannot be opened, or opens and sends no picture. Until
this existed the only record of that screen was a leader's screenshot, which
says WHAT happened and nothing about WHY — and the why lives only on that
device. So the page keeps a flight recorder of every camera event, and on a
failure it runs a few bounded probes and posts everything through the one
client-failure door, `POST /api/crash-report` with kind "camera"
(frontend/src/utils/cameraDiag.js gathers it).

This module turns that payload into the admin's Telegram message, the log line
and the de-duplication key. It names a LIKELY CAUSE and prints every fact the
guess was drawn from underneath it, so a wrong guess shows itself as one.

The probes, and what each one separates:
  frames   one frame read straight off the stream, bypassing the <video>
           element — a camera that sends while the page does not show it (a
           playback fault in the page), against a camera sending nothing.
  smaller  the same stream re-asked for 640×480 — a device that cannot deliver
           the size the page asks for, against a camera that sends nothing at
           any size (stuck, or held somewhere else).
  others   the other camera pages open in the same Telegram, asked over a
           BroadcastChannel — a minimized camera page still holding the camera.
  holders  what earlier camera pages on the device last wrote to localStorage —
           the same question, for a page too frozen to answer.

Nothing here may raise: the payload is shaped by a client, and a report that
fails to render is a failure nobody hears about.
"""
import hashlib
import html
import json
from datetime import datetime, timedelta, timezone

# The plant's wall clock (Tashkent, no DST) — the hours a shift is read in.
_TZ = timezone(timedelta(hours=5))
# Telegram refuses a message over 4096 characters. The timeline is what gives.
_MAX_TEXT = 3900
_MAX_LOG = 20000
_TIMELINE_MAX = 60
# How recently an earlier camera page must have been seen holding the camera
# to be named as the likely holder.
_SUSPECT_MS = 30 * 60 * 1000

_BUSY = {"NotReadableError", "TrackStartError", "AbortError"}
_CONSTRAINT = {"OverconstrainedError", "ConstraintNotSatisfiedError"}
_MISSING = {"NotFoundError", "DevicesNotFoundError"}

# What the leader was looking at, in the words on their screen.
_SCREEN = {
    "stalled": "«Kamera tasvir bermayapti»",
    # From 2026-10-05 the 45 s open deadline has a screen of its own — it used to
    # borrow «no picture», which describes a camera that opened.
    "hung": "«Kamera javob bermadi»",
    # From 2026-09-18: the page ASKED the other camera pages of that Telegram to
    # let go, one answered that it still holds the camera, and the leader was
    # shown that and told to close it. So this row is not «we do not know why» —
    # it is «we know, we said so, and it was still held after being asked».
    "held": "«Kamerani boshqa oyna band qilgan» (the leader was told to close it)",
    "failed": "«Kamera ochilmadi»",
    "none": "«Kamera topilmadi»",
}


def _d(v) -> dict:
    return v if isinstance(v, dict) else {}


def _l(v) -> list:
    return v if isinstance(v, list) else []


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _t(v, n: int = 120) -> str:
    """Client-supplied text made safe to print: one line, trimmed, escaped."""
    if v is None or v == "":
        return ""
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, default=str)
    s = " ".join(s.split())
    if len(s) > n:
        s = s[: n - 1] + "…"
    return html.escape(s)


def _yn(v) -> str:
    return "yes" if v is True else "no" if v is False else "?"


def _fmt(n) -> str:
    if n is None:
        return "?"
    return str(int(n)) if float(n).is_integer() else f"{n:.1f}"


def _size(w, h) -> str:
    w, h = _num(w), _num(h)
    return "?" if w is None or h is None else f"{_fmt(w)}×{_fmt(h)}"


def _pair(v) -> str:
    p = _l(v)
    return _size(p[0], p[1]) if len(p) == 2 else "?"


def _range(v) -> str:
    p = _l(v)
    if len(p) != 2 or all(_num(x) is None for x in p):
        return ""
    return f"{_fmt(_num(p[0]))}–{_fmt(_num(p[1]))}"


def _clock(ms) -> str:
    n = _num(ms)
    if not n:
        return "?"
    try:
        return datetime.fromtimestamp(n / 1000, _TZ).strftime("%H:%M")
    except (OverflowError, OSError, ValueError):
        return "?"


def _ago(ms) -> str:
    n = _num(ms)
    if n is None:
        return "?"
    s = max(0, int(n / 1000))
    if s < 90:
        return f"{s} s"
    if s < 90 * 60:
        return f"{s // 60} min"
    return f"{s // 3600} h"


def _label(o: dict) -> str:
    """How a camera page is named in a message: by the task it was shooting."""
    name = o.get("taskName") or (f"task {o.get('task')}" if o.get("task") else "a camera page")
    return f"«{_t(name, 60)}»"


def _rows(c: dict) -> list:
    out = []
    for r in _l(c.get("timeline"))[-_TIMELINE_MAX:]:
        r = _l(r)
        if len(r) >= 3 and _num(r[0]) is not None:
            out.append(r)
    return out


def _last(c: dict, ev: str) -> str:
    for r in reversed(_rows(c)):
        if r[1] == ev:
            return str(r[2] or "")
    return ""


# An "open" row that is NOT the start of an open. Exactly one row IS the start,
# and it carries «why · which lens»; every other open row is a step along the
# way or an ending. Reading one of those as the start is how this function came
# to answer with the «slow» row on every report that reached the 45 s screen —
# which silently narrowed `_hidden_during_last_open` to the rows after the
# ninth second, so a page that went to the background before that read as one
# that never left the screen.
_OPEN_NOT_START = ("no answer", "failed", "superseded", "put off", "slow", "no camera")


def _is_open_start(detail: str) -> bool:
    return " · " in detail and not detail.startswith(_OPEN_NOT_START)


def _last_open(c: dict):
    """(index, detail) of the last open that STARTED, or (None, "")."""
    rows = _rows(c)
    for i in range(len(rows) - 1, -1, -1):
        if rows[i][1] == "open" and _is_open_start(str(rows[i][2])):
            return i, str(rows[i][2])
    return None, ""


def _hidden_during_last_open(c: dict) -> bool:
    i, _ = _last_open(c)
    if i is None:
        return False
    return any((r[1] == "page" and r[2] == "hidden") or (r[1] == "telegram" and r[2] == "deactivated")
               for r in _rows(c)[i + 1:])


def _after_open(c: dict, ev: str) -> list:
    """Every row of one kind recorded AFTER the last open started."""
    i, _ = _last_open(c)
    if i is None:
        return []
    return [str(r[2] or "") for r in _rows(c)[i + 1:] if r[1] == ev]


def _stalled_step(c: dict) -> str:
    """Which step of an open was still waiting when the page gave up, and whose
    answer it was waiting for.

    Every step now writes its line BEFORE it waits, so the last one names where
    the open stopped; and the page's own FOCUS says whether Telegram's «Allow
    camera?» sheet was ever in front of the leader — the one thing that tells a
    prompt nobody answered from a prompt that never appeared. Three reports of
    this failure carried neither fact, so all three could only be read as «one
    of two things happened». A bundle older than this writes none of these
    rows, and then the sentence is the old one, which names both.
    """
    asked = _after_open(c, "ask")
    listed = _after_open(c, "list")
    focus = _after_open(c, "focus")
    access = _after_open(c, "access")
    lost = any(f.startswith("lost") for f in focus)
    back = lost and focus[-1].startswith("back")
    # The open's first focus row is the BASELINE. A page that did not have
    # focus when it asked has none to lose, so the absence of a «lost» row
    # proves nothing there: a sheet over it leaves no trace either. Read as
    # «nothing came up» on 2026-10-05, on a tablet whose page never had focus.
    unfocused = bool(focus) and focus[0].startswith("not on the page")

    if asked:
        step = (f"The page asked Android for the camera ({_t(asked[-1], 40)}) and no answer ever came.")
    elif listed:
        step = ("The page never got as far as asking for the camera — it was still waiting for the "
                "device list.")
    else:
        return ("The page stayed on screen, so either «Allow camera?» was left unanswered or Android "
                "never answered the request.")

    if lost and not back:
        who = ("Telegram's «Allow camera?» sheet came up and was never answered: the page lost focus while "
               "the camera was opening and never got it back.")
    elif lost:
        who = ("Telegram's «Allow camera?» sheet came up and was answered, and the camera still never "
               "opened — so the request stalled below Telegram, in Android.")
    elif focus and unfocused:
        who = ("The page did not have focus when it asked (a WebView nobody has tapped yet often has none), so "
               "focus cannot tell whether «Allow camera?» came up — a sheet over it would have left no trace "
               "either; either way nothing answered the request.")
    elif focus:
        who = ("Nothing ever came up in front of the page — it never lost focus — so «Allow camera?» was "
               "never shown and nothing answered the request either.")
    else:
        who = ""
    if any(", 0 named" in a or "permission prompt" in a or "permission denied" in a for a in access):
        who = (who + " " if who else "") + ("The page still held no camera permission while it waited, "
                                            "which is the step it stopped at.")
    return " ".join(x for x in (step, who) if x)


def _last_stream(c: dict) -> str:
    """How the last stream on the page opened, e.g. «1080x1920@30 · camera 0, facing back»."""
    for r in reversed(_rows(c)):
        if r[1] == "stream" and str(r[2]) not in ("mute", "unmute", "ended"):
            return str(r[2])
    return ""


def _worked_before(c: dict) -> str:
    """Whether the camera had delivered a picture on this page before it failed —
    the one fact that clears the camera itself."""
    last = _last_stream(c)
    frames = _num(_d(c.get("video")).get("frames"))
    if not last or not frames:
        return ""
    return (f"The camera had worked on this page before ({_t(last.split(' · ')[0], 20)}, "
            f"{_fmt(frames)} frames shown), so the camera itself is not broken.")


def _live_other(c: dict) -> dict:
    """Another camera page of this Telegram that answered holding a live camera."""
    for o in _l(c.get("others")):
        o = _d(o)
        if o.get("live"):
            return o
    return {}


def _stale(c: dict) -> str:
    """An earlier camera page on this device, seen holding the camera recently.

    Recently, because a WebView Telegram destroys may never get to write that it
    let go: a line hours old is a page nobody closed cleanly, not a suspect. The
    details section still lists every line with its age."""
    now = _num(c.get("now"))
    for h in _l(c.get("holders")):
        h = _d(h)
        beat = _num(h.get("beat"))
        if h.get("live") and not h.get("released") and now and beat and now - beat <= _SUSPECT_MS:
            return (f"An earlier camera page ({_label(h)}) took the camera at {_clock(h.get('opened'))} "
                    f"and was still holding it {_ago(now - beat)} ago.")
    return ""


def fingerprint(cam, who: str) -> str:
    """One message per person, per kind of failure, per hour.

    The PERSON is in it on purpose: leaders on identical tablets share one user
    agent, and folding them together would hide how far a failure has spread.
    Whether the failing page was on screen is in it too, so a minimized page
    failing in the background cannot silence the report from the page the
    leader is actually looking at."""
    c = _d(cam)
    env = _d(c.get("env"))
    raw = "|".join(str(x or "") for x in (
        "camera", who, c.get("screen"), c.get("trigger"),
        _d(c.get("error")).get("name"), env.get("model"), env.get("vis"),
    ))
    return hashlib.sha1(raw.encode("utf-8", "replace")).hexdigest()


def log_json(cam) -> str:
    try:
        s = json.dumps(cam, ensure_ascii=False, default=str, separators=(",", ":"))
    except Exception:
        s = repr(cam)
    return s if len(s) <= _MAX_LOG else s[:_MAX_LOG] + "…"


def verdict(cam) -> str:
    """The most likely cause, in a sentence or two, drawn only from facts the
    message prints below it. HTML-safe: every client string is escaped."""
    c = _d(cam)
    trig = c.get("trigger")
    err = str(_d(c.get("error")).get("name") or "")
    other = _live_other(c)
    held = ""
    if other:
        where = ("minimized" if other.get("active") is False
                 else "in the background" if other.get("vis") != "visible" else "on screen")
        held = (f"Another camera page in this Telegram is still open ({_label(other)}, {where}) "
                "and holds the camera.")
    cut = (" The leader pressed Retry while the report was being collected, so not every probe ran."
           if c.get("interrupted") else "")

    if c.get("still") is False and not c.get("interrupted"):
        return "The camera came back by itself before the report was sent: a slow start, not a lasting failure."

    if trig == "gum_error":
        if err in _BUSY:
            base = ("Android refused to start the camera: another app or window is using it, "
                    "or the camera service is stuck.")
        elif err in _CONSTRAINT:
            base = "The camera has no mode that matches what the page asked for."
        elif err in _MISSING:
            base = "The device reported no usable camera."
        else:
            base = f"Opening the camera failed with {html.escape(err) or 'an unnamed error'}."
        return " ".join(x for x in (base, held) if x) + cut

    if trig in ("open_timeout", "return_hung"):
        parts = ["Opening the camera never finished; the page gave up after 45 s." if trig == "open_timeout" else
                 "Opening the camera never finished: the request was still unanswered once the page was back on "
                 "screen, and a second one would only have queued behind it, so the page gave up then."]
        _, start = _last_open(c)
        if held:
            parts.append(held)
        elif "page hidden" in start:
            # Only a tab still running a bundle from before the page kept every
            # open ON SCREEN can report this; the page no longer starts one there.
            parts.append("The page itself started this open while it was in the background, where an open can "
                         "never finish: nobody can answer «Allow camera?» there, and Android does not give the "
                         "camera to an app it cannot see.")
        elif _hidden_during_last_open(c):
            parts.append("The page went to the background while the camera was opening, which can leave the "
                         "open hanging.")
        else:
            parts.append(_stalled_step(c))
        reload = _d(_d(c.get("opens")).get("reload"))
        if reload:
            parts.append("This page was itself a reload made to clear the same hang on the page before, so a "
                         "fresh page did not help: what holds the request is outside the page — Telegram or "
                         "Android. The leader was told to close Telegram completely and open the task again.")
        worked = _worked_before(c)
        if worked:
            parts.append(worked)
        return " ".join(parts) + cut

    if trig == "no_frames":
        frames = _d(c.get("frames"))
        smaller = _d(c.get("smaller"))
        track = _d(c.get("track"))
        st = _d(track.get("settings"))
        opened = _size(st.get("w"), st.get("h"))
        if frames.get("got") is True:
            play = _last(c, "play")
            return ("The camera IS sending frames (one was read straight off the stream), but the page's "
                    "video element is not showing them: a playback fault in the page, not the camera"
                    + (f"; play() was rejected with {_t(play, 60)}." if play else ".") + cut)
        if held:
            return held + " This page receives no frames while it does." + cut
        if track.get("state") == "ended":
            return "Android ended the camera stream before it sent a single frame." + cut
        if smaller.get("got") is True:
            if _l(smaller.get("to")) and smaller.get("to") == smaller.get("from"):
                return ("Frames started once the stream was re-configured, at the same size: the camera was "
                        "stuck on its first start rather than unable to deliver the size." + cut)
            return (f"The camera sends nothing at {opened} but works at {_pair(smaller.get('to'))}: this "
                    "device cannot deliver the picture size the page asks for." + cut)
        if smaller.get("tried") and smaller.get("got") is False:
            stale = _stale(c)
            return (f"The camera sends nothing at any size tried ({opened}, then {_pair(smaller.get('to'))}): "
                    "it is stuck, or held outside this page — by another app, or by a Telegram window too "
                    "frozen to answer." + (f" {stale}" if stale else "") + cut)
        stale = _stale(c)
        return (f"The camera opened ({opened}) and sent no frames; the probes could not narrow it further."
                + (f" {stale}" if stale else "") + cut)

    return "The page did not say which check failed; see the details below." + cut


def _frames_text(f: dict) -> str:
    if not f:
        return "not run"
    via = f" ({_t(f.get('via'), 12)})" if f.get("via") else ""
    if f.get("got") is True:
        return f"YES — {_size(f.get('w'), f.get('h'))} after {_t(f.get('after'), 6)} ms{via}"
    if f.get("got") is False:
        if f.get("error"):
            return f"failed: {_t(f.get('error'), 40)}{via}"
        if f.get("waited"):
            return f"none in {_t(f.get('waited'), 6)} ms{via}"
        return f"none ({_t(f.get('why'), 30) or '?'}){via}"
    return f"not run ({_t(f.get('why'), 40) or '?'})"


def _smaller_text(s: dict) -> str:
    if not s:
        return "not run (only for a stream that opened and sent nothing)"
    if not s.get("tried"):
        return f"not run ({_t(s.get('why'), 40) or '?'})"
    if s.get("applied") != "ok":
        return f"{_pair(s.get('from'))} → re-configuring {_t(s.get('applied'), 30)}"
    return f"{_pair(s.get('from'))} → {_pair(s.get('to'))}, frames: {_frames_text(s)}"


def message(cam, *, who: str, version: str = "", ua: str = "", repeats: int = 0) -> str:
    """The admin's Telegram message (HTML, under Telegram's 4096 limit)."""
    try:
        return _message(_d(cam), who=who, version=version, ua=ua, repeats=repeats)
    except Exception as e:  # a malformed payload must still reach somebody
        return ("📷 <b>Camera failure</b> — the report could not be laid out "
                f"({html.escape(type(e).__name__)}).\nWho: {html.escape(who)}\n\n"
                f"<pre>{html.escape(log_json(cam)[:3000])}</pre>")


def _message(c: dict, *, who: str, version: str, ua: str, repeats: int) -> str:
    ctx = _d(c.get("ctx"))
    env = _d(c.get("env"))
    tg = _d(env.get("tg"))
    track = _d(c.get("track"))
    st = _d(track.get("settings"))
    caps = _d(track.get("caps"))
    video = _d(c.get("video"))
    opens = _d(c.get("opens"))
    err = _d(c.get("error"))
    trig = c.get("trigger")

    L = ["📷 <b>Camera failure</b>" + (f" · v{_t(version, 20)}" if version else ""),
         f"Who: {html.escape(who)}"]
    proof = " · ".join(x for x in (
        f"«{_t(ctx.get('task'), 80)}»" if ctx.get("task") else "",
        _t(ctx.get("leader"), 60),
        _t(ctx.get("date"), 12),
        f"cell {_t(ctx.get('cell'), 12)}" if ctx.get("cell") else "",
        "late filing" if ctx.get("late") else "",
    ) if x)
    if proof:
        L.append(f"Proof: {proof}")
    what = {
        "no_frames": "the camera opened but no picture arrived (no frame for 6 s; the page had already re-opened it once)",
        "open_timeout": "opening the camera did not finish within 45 s",
        "return_hung": "the camera request was still unanswered when the page came back on screen",
        "gum_error": f"opening failed with {_t(err.get('name'), 40) or '?'}"
                     + (f": {_t(err.get('message'), 140)}" if err.get("message") else ""),
    }.get(trig, _t(trig, 40) or "no check named")
    L.append(f"Screen: {_SCREEN.get(c.get('screen'), _t(c.get('screen'), 20))} — {what}")
    if repeats:
        L.append(f"Also seen {repeats}× in the previous hour")
    L += ["", f"<b>Likely cause:</b> {verdict(c)}"]

    # ── the device ─────────────────────────────────────────────────────────
    L += ["", "<b>Device</b>"]
    L.append(" · ".join(x for x in (
        _t(env.get("model"), 60) or "model unknown",
        f"Android {_t(env.get('android'), 12)}" if env.get("android") else "",
        f"WebView {_t(env.get('webview'), 24)}" if env.get("webview") else "",
        f"Telegram {_t(env.get('telegram'), 16)}" if env.get("telegram") else "",
        f"performance class {_t(env.get('perf'), 12)}" if env.get("perf") else "",
        f"Bot API {_t(tg.get('api'), 8) or '?'} ({_t(tg.get('platform'), 16) or '?'})" if tg else "",
    ) if x))
    L.append(" · ".join(x for x in (
        f"screen {_t(env.get('screen'), 24)}" if env.get("screen") else "",
        f"{_fmt(_num(env.get('mem')))} GB RAM" if _num(env.get("mem")) else "",
        f"{_fmt(_num(env.get('cores')))} cores" if _num(env.get("cores")) else "",
        "online" if env.get("online") is True else "OFFLINE" if env.get("online") is False else "",
        f"page {_t(env.get('vis'), 10)}" if env.get("vis") else "",
        f"Telegram active {_yn(tg.get('active'))}" if "active" in tg else "",
        f"camera permission {_t(env.get('perm'), 10)}" if env.get("perm") else "",
    ) if x))
    if env.get("chModel") or env.get("chPlatform"):
        L.append(f"Client hints: {_t(env.get('chModel'), 40) or '?'} · platform {_t(env.get('chPlatform'), 16) or '?'}")
    if ua:
        L.append(f"UA: {_t(ua, 260)}")

    # ── the cameras ────────────────────────────────────────────────────────
    cams = c.get("cameras")
    L.append("")
    if isinstance(cams, list):
        L.append(f"<b>Cameras</b> ({len(cams)})")
        for cm in cams[:8]:
            cm = _d(cm)
            L.append(f"▸ {_t(cm.get('label'), 60) or '(no label)'} · {_t(cm.get('id'), 10) or '?'}"
                     + ("  ← this stream" if cm.get("open") else ""))
    else:
        L.append(f"<b>Cameras</b>: not listed ({_t(_d(cams).get('error'), 30) or 'no answer'})")
    if opens.get("lens"):
        used = ""
        if track:
            used = " (this stream was opened with it)" if opens.get("remembered") else " (not used for this stream)"
        L.append(f"Remembered lens: {_t(opens.get('lens'), 10)}{used}")

    # ── the stream ─────────────────────────────────────────────────────────
    L += ["", "<b>Stream</b>"]
    if track:
        L.append(f"Asked: {_t(track.get('asked'), 170) or '?'}")
        L.append(" · ".join(x for x in (
            f"Opened {_size(st.get('w'), st.get('h'))}",
            f"{_fmt(_num(st.get('fps')))} fps" if _num(st.get("fps")) else "",
            f"facing {_t(st.get('facing'), 12)}" if st.get("facing") else "",
            f"resize {_t(st.get('resize'), 16)}" if st.get("resize") else "",
            f"zoom {_fmt(_num(st.get('zoom')))}" if _num(st.get("zoom")) is not None else "",
            f"«{_t(track.get('label'), 50)}»" if track.get("label") else "",
        ) if x))
        L.append(f"Track: {_t(track.get('state'), 10) or '?'} · muted {_yn(track.get('muted'))} · "
                 f"enabled {_yn(track.get('enabled'))}")
        can = " · ".join(x for x in (
            f"width {_range(caps.get('w'))}" if _range(caps.get("w")) else "",
            f"height {_range(caps.get('h'))}" if _range(caps.get("h")) else "",
            f"fps {_range(caps.get('fps'))}" if _range(caps.get("fps")) else "",
            f"zoom {_range(caps.get('zoom'))}" if _range(caps.get("zoom")) else "",
        ) if x)
        if can:
            L.append(f"Camera can do: {can}")
    else:
        last = _last_stream(c)
        frames = _num(video.get("frames"))
        if last:
            L.append(f"No stream is open now. The last one on this page opened at {_t(last, 90)}"
                     + (f", and {_fmt(frames)} frames reached the screen before it stopped." if frames else "."))
        else:
            L.append("No stream is open, and the recorded events show none opening on this page.")
    if video:
        L.append(("Video element" if track else "Video element, still on the last stream")
                 + f": ready {_t(video.get('ready'), 3) or '?'} · {_size(video.get('w'), video.get('h'))}"
                 f" · t {_t(video.get('t'), 10) or '?'} · paused {_yn(video.get('paused'))}"
                 f" · frames {_t(video.get('frames'), 10) or '?'} · stream attached {_yn(video.get('attached'))}"
                 + (f" · box {_t(video.get('box'), 12)}" if video.get("box") else ""))
    stall = _d(c.get("stall"))
    if stall:
        L.append(f"When it was called: video {_size(stall.get('w'), stall.get('h'))} · t {_t(stall.get('t'), 10) or '?'}"
                 f" · paused {_yn(stall.get('paused'))} · ready {_t(stall.get('ready'), 3) or '?'}")
    if opens:
        L.append(f"Camera opens on this page: {_t(opens.get('total'), 4) or '0'}"
                 f" ({_t(opens.get('hidden'), 4) or '0'} asked for while the page was hidden)"
                 + (f" · the last took {_t(opens.get('lastMs'), 6)} ms" if _num(opens.get("lastMs")) is not None else "")
                 + (f" · page open {_ago(env.get('uptime'))}" if _num(env.get("uptime")) is not None else ""))
    reload = _d(opens.get("reload"))
    if reload:
        how = {"auto": "by itself", "retry": "from «Qayta urinish»",
               "back on screen": "when it came back on screen"}.get(str(reload.get("why")), _t(reload.get("why"), 20))
        waited = _num(reload.get("waited"))
        L.append(f"This page is a reload, made {how}: the camera request on the page before"
                 + (f" ({_t(reload.get('path'), 40)})" if reload.get("path") else "")
                 + (f" had no answer for {_fmt(waited)} s" if waited is not None else " never finished"))

    # ── the probes ─────────────────────────────────────────────────────────
    L += ["", "<b>Probes</b>"]
    L.append(f"A frame read straight off the stream: {_frames_text(_d(c.get('frames')))}")
    L.append(f"Re-asked for 640×480: {_smaller_text(_d(c.get('smaller')))}")
    others = c.get("others")
    if isinstance(others, list):
        if not others:
            L.append("Other camera pages in this Telegram: none answered")
        for o in others[:4]:
            o = _d(o)
            L.append("Other camera page: " + " · ".join(x for x in (
                _label(o),
                f"page {_t(o.get('vis'), 10)}" if o.get("vis") else "",
                f"Telegram active {_yn(o.get('active'))}",
                f"camera live {_yn(o.get('live'))}",
                f"muted {_yn(o.get('muted'))}",
                _t(o.get("size"), 12),
                f"last frame {_ago(o.get('frameAgo'))} ago" if _num(o.get("frameAgo")) is not None else "",
                f"opens {_t(o.get('opens'), 4) or '0'} ({_t(o.get('opensHidden'), 4) or '0'} hidden)",
                f"showing {_t(o.get('err'), 12)}" if o.get("err") else "",
            ) if x))
    else:
        L.append(f"Other camera pages in this Telegram: not asked ({_t(_d(others).get('why'), 20) or 'unsupported'})")
    now = _num(c.get("now"))
    for h in _l(c.get("holders"))[:4]:
        h = _d(h)
        seen = f"{_ago(now - h['beat'])} ago" if now and _num(h.get("beat")) else "?"
        state = ("was holding the camera when last seen" if h.get("live") and not h.get("released")
                 else f"let it go at {_clock(h.get('released'))}" if _num(h.get("released")) else "not holding it")
        L.append("Earlier camera page on this device: " + " · ".join(x for x in (
            _label(h),
            f"took the camera at {_clock(h.get('opened'))}",
            f"last seen {seen} ({_t(h.get('vis'), 10) or '?'})",
            state,
        ) if x))
    if c.get("interrupted"):
        L.append("The probes were cut short: the leader pressed Retry.")

    head = "\n".join(L)
    if len(head) > _MAX_TEXT:  # every line closes its own tags, so a line boundary is a safe cut
        head = head[:_MAX_TEXT].rsplit("\n", 1)[0] + "\n…"

    # ── the timeline: as much of the END as still fits ─────────────────────
    lines = []
    for r in _rows(c):
        n = _num(r[3]) if len(r) > 3 else None
        lines.append(f"{r[0] / 1000:7.1f}  {_t(r[1], 12)} {_t(r[2], 150)}"
                     + (f" ×{int(n)}" if n and n > 1 else ""))
    budget = _MAX_TEXT - len(head) - 140
    kept = []
    for line in reversed(lines):
        if budget - len(line) - 1 < 0:
            break
        budget -= len(line) + 1
        kept.append(line)
    if not kept:
        return head
    kept.reverse()
    dropped = len(lines) - len(kept)
    return (head + "\n\n<b>Timeline</b> (seconds since the page opened"
            + (f"; {dropped} earlier events left out" if dropped else "") + ")\n<pre>"
            + "\n".join(kept) + "</pre>")
