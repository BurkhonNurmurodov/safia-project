"""What a FROZEN worker was doing, read from outside before a deploy replaces it.

perf_watch arms faulthandler: a loop silent for 6 s has every thread's stack
written to an unlinked scratch file, again and again while the freeze lasts. The
app reads that file only once the freeze ENDS, so a worker that never thaws and
is swapped out took the answer with it (23 Dec 2026: every request hung, 09:0x).
Its open descriptor is still readable through /proc by the same user.

Read-only on the worker: signals nothing, stops nothing. Prints the last dump
and keeps it in backend/data/freezes/. Prints one line when nobody is frozen.
Stdlib only; the deploy never depends on it.
"""
import os
import stat
import sys
import time

TAIL = 256 * 1024
FRESH_S = 30          # a dump is written every 6 s while the loop is held
KEEP = 10


def workers(match: str):
    for name in os.listdir("/proc"):
        if not name.isdigit() or int(name) == os.getpid():
            continue
        try:
            with open(f"/proc/{name}/cmdline", "rb") as fh:
                cmd = fh.read().replace(b"\0", b" ").decode("utf-8", "replace")
        except OSError:
            continue
        if match in cmd:
            yield int(name)


def last_dump(pid: int):
    """(age in seconds, text of the newest dump) or None."""
    try:
        fds = os.listdir(f"/proc/{pid}/fd")
    except OSError:
        return None
    for fd in fds:
        path = f"/proc/{pid}/fd/{fd}"
        try:
            st = os.stat(path)
            # Unlinked regular files only: never a log, a socket or a database.
            if not stat.S_ISREG(st.st_mode) or st.st_nlink or not st.st_size:
                continue
            with open(path, "rb") as fh:
                if not fh.read(9) == b"Timeout (":
                    continue
                fh.seek(max(0, st.st_size - TAIL))
                raw = fh.read(TAIL)
        except OSError:
            continue
        # The newest may still be being written: take the last whole one.
        parts = raw.decode("utf-8", "replace").split("Timeout (")
        whole = parts[-2] if len(parts) > 2 else parts[-1]
        return time.time() - st.st_mtime, "Timeout (" + whole
    return None


def facts(pid: int) -> str:
    try:
        with open(f"/proc/{pid}/status") as fh:
            keep = ("State:", "Threads:", "VmRSS:", "VmSwap:")
            return " · ".join(" ".join(s.split()) for s in fh if s.startswith(keep))
    except OSError:
        return "gone"


def main(match: str = "app.supervisor --worker", out: str = "backend/data/freezes") -> None:
    found = False
    for pid in workers(match):
        hit = last_dump(pid)
        if not hit or hit[0] > FRESH_S:
            continue
        found = True
        text = f"worker pid {pid} is FROZEN · {facts(pid)} · load {os.getloadavg()}\n{hit[1]}"
        print(text, flush=True)
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(out, time.strftime(f"%Y%m%d-%H%M%S-{pid}.txt")), "w") as fh:
            fh.write(text)
        for old in sorted(os.listdir(out))[:-KEEP]:
            os.remove(os.path.join(out, old))
    if not found:
        print("no frozen worker")


if __name__ == "__main__":
    main(*sys.argv[1:])
