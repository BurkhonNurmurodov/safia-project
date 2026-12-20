// «Mailing» — helpers shared by the page's parts (docs/mailing.md).
import { useCallback } from "react";
import { fill } from "./mailText";
import { useTranslit } from "../../utils/transliterate";

export const QK = {
  state: ["mailing", "state"],
  folders: ["mailing", "folders"],
  list: (folder, show, q) => ["mailing", "list", folder, show, q],
  listAll: ["mailing", "list"],
  waiting: ["mailing", "waiting"],
  msg: (folder, uid) => ["mailing", "msg", folder, uid],
  people: (q) => ["mailing", "people", q],
};

/** The words for a failed mail request — the server's `{code, extra}`. */
export function mailErr(e, T) {
  const d = e?.response?.data?.detail_raw ?? e?.response?.data?.detail;
  const code = d && typeof d === "object" ? d.code : null;
  const extra = d && typeof d === "object" ? d.extra : null;
  if (!code) return e?.response ? T.e.other : T.e.unreachable;
  const mins = Math.max(1, Math.ceil((Number(extra) || 60) / 60));
  return fill(T.e[code] || T.e.other, { extra: extra ?? "", mins });
}

export const errCode = (e) => {
  const d = e?.response?.data?.detail_raw ?? e?.response?.data?.detail;
  return d && typeof d === "object" ? d.code : null;
};

export const folderLabel = (f, T) => (f?.role && T.folders[f.role]) || f?.label || f?.name || "";

/** A person on a letter: their name, else the address's part before «@». */
export const who = (a) => (a?.name || (a?.email || "").split("@")[0] || "");

/** `who` as DRAWN: a person's name in the reader's script, like every name on
 *  the platform (`tl`). A letter's own text — and the quote a reply carries —
 *  keeps the name as written (`who`). */
export function useWho() {
  const { tl } = useTranslit();
  return useCallback((a) => (a?.name ? tl(a.name) : who(a)), [tl]);
}

const pad = (n) => String(n).padStart(2, "0");
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** The time a list row shows: the clock today, the day before that. */
export function rowTime(iso, T) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (sameDay(d, now)) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return T.yesterday;
  const base = `${d.getDate()} ${T.months[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** The whole date and time, for the letter's header. */
export function fullTime(iso, T) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getDate()} ${T.months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The day group a row falls in: «Bugun», «Kecha», then the date. */
export function dayGroup(iso, T) {
  if (!iso) return { key: "none", label: "—" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { key: "none", label: "—" };
  const now = new Date();
  const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (sameDay(d, now)) return { key, label: T.today };
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return { key, label: T.yesterday };
  const base = `${d.getDate()} ${T.months[d.getMonth()]}`;
  return { key, label: d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}` };
}

/** How long a letter has waited: «3 soat», «2 kun». */
export function waitedFor(iso, T) {
  const d = new Date(iso);
  const h = Math.max(0, (Date.now() - d.getTime()) / 3_600_000);
  if (h < 1) return T.waiting.minutes;
  if (h < 48) return fill(T.waiting.hours, { n: Math.floor(h) });
  return fill(T.waiting.days, { n: Math.floor(h / 24) });
}

/** A guess at the person's address from their name: «Surname.Name@domain»
 * (how mail.safiacorp.uz names mailboxes). Latin letters only. */
export function guessAddress(fullName, domain) {
  const map = {
    а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k",
    қ: "q", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ў: "o", ф: "f", х: "x",
    ҳ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
  };
  const latin = String(fullName || "").toLowerCase().split("").map((c) => map[c] ?? c).join("")
    .replace(/[ʻʼ'`‘’]/g, "").replace(/[^a-z\s-]/g, " ").trim();
  const parts = latin.split(/\s+/).filter(Boolean);
  if (parts.length < 2 || !domain) return "";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return `${cap(parts[0])}.${cap(parts[1])}@${domain}`;
}

export const EMAIL_RE = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** «Re: » once. */
export const reSubject = (s) => (/^\s*(re|ответ|javob)\s*:/i.test(s || "") ? s : `Re: ${s || ""}`.trim());

/** The original quoted under a reply, the way mail clients do. */
export function quoteOf(msg, T) {
  const body = String(msg?.text || "").replace(/\r/g, "").trim().slice(0, 6000);
  if (!body) return "";
  const head = fill(T.read.wrote, { date: fullTime(msg.date, T), who: `${who(msg.from)} <${msg.from?.email || ""}>` });
  return `\n\n${head}\n${body.split("\n").map((l) => `> ${l}`).join("\n")}`;
}

/** Who a reply goes to. `all` adds everybody else on the letter as Cc. */
export function replyTargets(msg, me, all) {
  const lower = (a) => (a?.email || "").toLowerCase();
  const mine = (me || "").toLowerCase();
  let to;
  if (msg.mine) to = (msg.to || []).map(lower);
  else to = [lower((msg.reply_to || [])[0] || msg.from)];
  to = to.filter((e) => e && e !== mine);
  let cc = [];
  if (all) {
    cc = [...(msg.mine ? [] : msg.to || []), ...(msg.cc || [])].map(lower)
      .filter((e) => e && e !== mine && !to.includes(e));
  }
  return { to: [...new Set(to)], cc: [...new Set(cc)] };
}
