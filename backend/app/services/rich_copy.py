"""A RECEIVED rich message (Bot API 10.1+, `Message.rich_message`) as something
the bot can send again, and as plain text.

Used by the bot's /broadcast (docs/notifications-and-telegram.md): the message is
copied like any other, and only when Telegram refuses to copy it is it rebuilt
from its blocks — `InputRichMessage.blocks`, Bot API 10.2. What is received and
what is sent differ in very little: a media block holds the file itself and is
sent back by its file_id, and a list item's printed label is read-only.
No database, no network.
"""
from __future__ import annotations

from typing import Any

# A media block names its payload by its own type: {"type": "photo", "photo": …}.
_MEDIA = frozenset({"animation", "audio", "document", "photo", "video", "voice_note"})


def to_input(rich: dict) -> dict:
    """The `InputRichMessage` that says what this received `RichMessage` says."""
    out = {"blocks": [_block(b) for b in rich.get("blocks") or []]}
    if rich.get("is_rtl"):
        out["is_rtl"] = True
    return out


def _block(v: Any) -> Any:
    if isinstance(v, list):
        return [_block(x) for x in v]
    if not isinstance(v, dict):
        return v
    kind = v.get("type")
    if kind in _MEDIA and kind in v:
        out = {k: _block(x) for k, x in v.items() if k not in (kind, "has_spoiler")}
        media = v[kind]
        if isinstance(media, list):          # a photo is a ladder of its sizes
            media = media[-1]
        out[kind] = {"type": kind, "media": media["file_id"]}
        if v.get("has_spoiler"):
            out[kind]["has_spoiler"] = True
        return out
    drop = set()
    if "blocks" in v:
        drop.add("label")                    # a list item's label is worked out
        if kind == "expandable_blockquote":
            drop.add("text")                 # the older form of the same content
    return {k: _block(x) for k, x in v.items() if k not in drop}


def plain(rich: dict) -> str:
    """The message's words, a line per block — for the history's short preview."""
    lines: list[str] = []
    _lines(rich.get("blocks") or [], lines)
    return "\n".join(s for s in (x.strip() for x in lines) if s)


def _lines(blocks: list, out: list[str]) -> None:
    for b in blocks:
        if not isinstance(b, dict):
            continue
        if b.get("summary") is not None:
            out.append(_words(b["summary"]))
        if b.get("type") == "table":
            out.extend(" | ".join(filter(None, (_words(c.get("text")).strip() for c in row)))
                       for row in b.get("cells") or [])
        elif b.get("items"):
            for item in b["items"]:
                inner: list[str] = []
                _lines(item.get("blocks") or [], inner)
                out.append(f"{item.get('label') or ''} {' '.join(inner)}")
        elif b.get("blocks"):
            _lines(b["blocks"], out)
        elif b.get("text") is not None:
            out.append(_words(b["text"]))
        elif b.get("expression"):
            out.append(b["expression"])
        cap = b.get("caption")
        if cap is not None:
            # A table's caption is text itself, a media block's holds its text.
            is_block_caption = isinstance(cap, dict) and "type" not in cap
            out.append(_words(cap.get("text") if is_block_caption else cap))


def _words(t: Any) -> str:
    """RichText → its characters: a string, a list of pieces, or one styled piece."""
    if isinstance(t, str):
        return t
    if isinstance(t, list):
        return "".join(_words(x) for x in t)
    if isinstance(t, dict):
        if t.get("type") == "button":
            return _words((t.get("button") or {}).get("text"))
        return _words(t.get("text")) or t.get("alternative_text") or t.get("expression") or ""
    return ""
