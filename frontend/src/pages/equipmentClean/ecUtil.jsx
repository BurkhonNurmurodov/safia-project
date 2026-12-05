// «Uskunalar tozaligi» — what both views share that is not drawn: the state
// hues, the reading order, the Tashkent clock, the AI's words in the reader's
// language, where a machine stands, and a photo made ready to leave the phone.
import { CircleCheck, CircleDashed, CircleHelp, CircleX, Loader2, Wrench } from "lucide-react";
import CellLink from "../../components/ui/CellLink";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { bolimLine } from "../../utils/bolim";
import { fill } from "./ecText";

// One hue per state, everywhere on the page. A FILL takes the raw hue; INK on
// the card a token that holds AA on both themes. Brand gold is never a state.
export const STATUS = {
  dirty:   { fill: "#ef4444", ink: "var(--status-bad)",  Icon: CircleX },
  unclear: { fill: "#eab308", ink: "var(--status-warn)", Icon: CircleHelp },
  broken:  { fill: "#f97316", ink: "var(--status-over)", Icon: Wrench },
  todo:    { fill: "#94a3b8", ink: "var(--text-3)",      Icon: CircleDashed },
  pending: { fill: "#3b82f6", ink: "var(--kpi-blue)",    Icon: Loader2, spin: true },
  clean:   { fill: "#22c55e", ink: "var(--status-ok)",   Icon: CircleCheck },
};
// The board's reading order — what needs a person first; the server sorts the
// list the same way (`equipment_clean_day._ORDER`).
export const ORDER = ["dirty", "unclear", "todo", "pending", "broken", "clean"];

const TZ_TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" });
export const hhmm = (iso) => (iso ? TZ_TIME.format(new Date(iso)) : "");

// What the AI said, in the reader's language: its one-line reason and the
// residue it saw (the bench's words). `ai_failed` is the platform's own flag.
export function verdictWords(check, T, lang) {
  const v = check?.verdict;
  if (!v) return { reason: "", findings: [], failed: false };
  const failed = (v.flags || []).includes("ai_failed");
  const r = v.reasons || {};
  const reason = failed ? "" : (r[lang] || r.uz || r.ru || r.en || "").trim();
  const findings = (v.findings || []).map((f) => fill(T.finding, {
    part: T.part[f.part] || f.part, residue: T.residue[f.residue] || f.residue, size: T.size[f.size] || f.size,
  }));
  return { reason, findings, failed };
}

// Where the machine stands, in one line: its INV, its cells, its room.
export function useWhere() {
  const { t, lang } = useLang();
  const { tx } = useTranslit();
  return (item, { link = true } = {}) => {
    const place = item.bolims?.length ? bolimLine(t, tx, lang, item.bolims[0]) : tx(item.department || "");
    const parts = [];
    if (item.inv) parts.push(<span key="inv" className="font-mono">INV {item.inv}</span>);
    if (item.cells?.length) {
      parts.push(
        <span key="cells" className="font-mono">
          {item.cells.map((c, i) => (
            <span key={c.code}>{i > 0 && ", "}{link ? <CellLink id={c.id}>{c.code}</CellLink> : c.code}</span>
          ))}
        </span>,
      );
    }
    if (place) parts.push(<span key="place">{place}</span>);
    return parts.map((p, i) => <span key={p.key}>{i > 0 && <span aria-hidden> · </span>}{p}</span>);
  };
}

// ── a photo leaving the phone ────────────────────────────────────────────────
// The camera's own clock, read off a JPEG before the shrink drops it (EXIF
// DateTimeOriginal, else DateTime) — «YYYY:MM:DD HH:MM:SS», or "".
export async function cameraClock(file) {
  try {
    const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (v.getUint16(0) !== 0xffd8) return "";
    let off = 2;
    while (off + 10 < v.byteLength) {
      const marker = v.getUint16(off);
      if ((marker & 0xff00) !== 0xff00) return "";
      if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return tiffClock(v, off + 10);
      off += 2 + v.getUint16(off + 2);
    }
  } catch { /* a photo that does not say is not refused for it */ }
  return "";
}

function tiffClock(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o) => v.getUint16(t + o, le);
  const u32 = (o) => v.getUint32(t + o, le);
  const ifd = (o) => {
    const out = {};
    for (let i = 0, n = u16(o); i < n; i += 1) out[u16(o + 2 + i * 12)] = o + 2 + i * 12;
    return out;
  };
  const text = (e) => {
    const count = Math.min(u32(e + 4), 20);
    const at = count > 4 ? u32(e + 8) : e + 8;
    let s = "";
    for (let i = 0; i < count; i += 1) {
      const c = v.getUint8(t + at + i);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const top = ifd(u32(4));
  const exif = top[0x8769] != null ? ifd(u32(top[0x8769] + 8)) : {};
  const e = exif[0x9003] ?? top[0x0132];
  return e != null ? text(e) : "";
}

// Scaled to the archive's own ceiling (Telegram keeps 2560 px) and as JPEG —
// a phone's 4000 px photo is 4–8 MB, three of them a long wait on the floor.
const MAX_EDGE = 2560;
export async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 2.5e6) return file;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return out ? new File([out], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    // a format the browser cannot decode goes as it is; the server re-encodes
    // what it can and refuses, by photo, what it cannot
    return file;
  }
}
