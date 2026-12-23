import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Paperclip, PenLine, Server, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import api from "../../utils/api";
import Modal from "../../components/ui/Modal";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import RichTextEditor from "../../components/ui/RichTextEditor";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import { FileTile, humanSize } from "../../components/ui/FileIcon";
import { useMarkDraft } from "../../components/ui/dialogLayers";
import { useMailText, fill } from "./mailText";
import { QK, EMAIL_RE, mailErr, errCode, useWho } from "./mailUtil";

const field = "w-full px-3 rounded-xl text-[16px] md:text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const fieldStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

/** Send a letter (or a reply) — multipart, the files as they are. */
export function useSendMail({ onSent, onError } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ to, cc, subject, text, html, files, reply }) => {
      const fd = new FormData();
      fd.append("to", JSON.stringify(to || []));
      fd.append("cc", JSON.stringify(cc || []));
      fd.append("subject", subject || "");
      fd.append("text", text || "");
      if (html) fd.append("html", html);
      if (reply?.folder && reply?.uid) {
        fd.append("reply_folder", reply.folder);
        fd.append("reply_uid", String(reply.uid));
      }
      (files || []).forEach((f) => fd.append("files", f, f.name));
      return api.post("/api/mailing/send", fd, { timeout: 120_000 }).then((r) => r.data);
    },
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: QK.listAll });
      qc.invalidateQueries({ queryKey: QK.waiting });
      qc.invalidateQueries({ queryKey: QK.folders });
      if (vars?.reply) qc.invalidateQueries({ queryKey: QK.msg(vars.reply.folder, vars.reply.uid) });
      onSent?.(res, vars);
    },
    onError: (e, vars) => {
      // the server has just re-checked its ports — `send_ready` follows
      if (errCode(e) === "cert_untrusted") qc.invalidateQueries({ queryKey: QK.state });
      onError?.(e, vars);
    },
  });
}

/** A failed send as the composers keep it: its words and its code. */
export const sendError = (e, T) => ({ text: mailErr(e, T), code: errCode(e) });

/**
 * Why a letter will not go, under a composer (2026-12-21): the last try's
 * failure, or — before anybody types — that the server's SENDING certificate
 * is not trusted (`send_ready` false: reading can work while it is not). For a
 * viewer who may open «Pochta serveri» (`server_admin`) the way there; for
 * everybody else who has to act.
 */
export function SendNote({ error, server, onOpenServer, align = "left" }) {
  const T = useMailText();
  const blocked = server?.send_ready === false;
  if (!error && !blocked) return null;
  const cert = error ? error.code === "cert_untrusted" : blocked;
  const link = cert && server?.server_admin && onOpenServer;
  const right = align === "right";
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${right ? "items-end text-right" : "items-start"}`} role="alert">
      <p className="text-xs" style={{ color: error ? "#ef4444" : "var(--status-warn)" }}>
        {error ? error.text : T.compose.noSend}
        {!error && !server?.server_admin && <span className="block">{T.compose.noSendWho}</span>}
      </p>
      {link && (
        <Button variant="secondary" size="sm" icon={<Server size={13} />} onClick={onOpenServer}>{T.compose.openServer}</Button>
      )}
    </div>
  );
}

// A new letter set aside while its writer opens «Pochta serveri», handed back
// when the mailbox opens again (Mailing's Mailbox takes it on mount) — the
// letter must not be the price of fixing the server.
// Read in a state initializer (pure: StrictMode calls it twice) and dropped
// by an effect once the composer holds it.
let parked = null;
export const parkedLetter = () => parked;
export const dropParked = () => { parked = null; };

/** Files picked for a letter: kept in order, the total checked against the limit. */
export function useAttachments(limit, initial) {
  const [files, setFiles] = useState(() => initial || []);
  const inputRef = useRef(null);
  const total = files.reduce((n, f) => n + f.size, 0);
  const over = limit && total > limit;
  const add = (list) => setFiles((old) => [...old, ...Array.from(list || [])].slice(0, 20));
  const remove = (i) => setFiles((old) => old.filter((_, j) => j !== i));
  const picker = (
    <input ref={inputRef} type="file" multiple hidden data-no-draft
      onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
  );
  return { files, total, over, add, remove, clear: () => setFiles([]), open: () => inputRef.current?.click(), picker };
}

export function AttachList({ att, limit }) {
  const T = useMailText();
  if (!att.files.length) return null;
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {att.files.map((f, i) => (
          <FileTile key={`${f.name}-${i}`} name={f.name} bytes={f.size} onRemove={() => att.remove(i)} removeLabel={T.reply.remove} />
        ))}
      </div>
      {att.over && (
        <p className="text-xs" style={{ color: "#ef4444" }} role="alert">
          {fill(T.compose.size, { s: humanSize(att.total), max: humanSize(limit) })}
        </p>
      )}
    </div>
  );
}

/**
 * «Kimga» / «Nusxa» — addresses as chips, the typed text suggesting
 * colleagues who connected their mailbox in the IMS and the people this
 * person writes to most. Enter, comma or leaving the field adds a typed
 * address; Backspace on an empty field takes the last chip back.
 */
export function AddressField({ label, value, onChange, autoFocus, error }) {
  const who = useWho();
  const T = useMailText();
  const markDraft = useMarkDraft();
  const id = useId();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [bad, setBad] = useState("");

  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(h);
  }, [text]);

  const peopleQ = useQuery({
    queryKey: QK.people(q),
    queryFn: () => api.get("/api/mailing/people", { params: { q } }).then((r) => r.data.items),
    enabled: open,
    staleTime: 60_000,
  });
  const options = useMemo(
    () => (peopleQ.data || []).filter((p) => !value.includes(p.email)).slice(0, 6),
    [peopleQ.data, value],
  );

  const add = (raw) => {
    const parts = String(raw || "").split(/[,;\s]+/).map((s) => s.trim().replace(/^<|>$/g, "")).filter(Boolean);
    if (!parts.length) return true;
    const wrong = parts.find((p) => !EMAIL_RE.test(p));
    if (wrong) { setBad(fill(T.compose.badAddr, { a: wrong })); return false; }
    const next = [...value];
    parts.forEach((p) => { const e = p.toLowerCase(); if (!next.includes(e)) next.push(e); });
    onChange(next);
    markDraft?.();
    setText("");
    setBad("");
    return true;
  };
  const pick = (p) => { add(p.email); setActive(0); };

  const onKey = (e) => {
    if (e.key === "ArrowDown" && options.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % options.length); return; }
    if (e.key === "ArrowUp" && options.length) { e.preventDefault(); setActive((a) => (a - 1 + options.length) % options.length); return; }
    if (e.key === "Enter" || e.key === "," || e.key === ";") {
      if (open && options.length && text.trim() && !EMAIL_RE.test(text.trim())) { e.preventDefault(); pick(options[active]); return; }
      if (text.trim()) { e.preventDefault(); add(text); }
      return;
    }
    if (e.key === "Backspace" && !text && value.length) { onChange(value.slice(0, -1)); return; }
    if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); }
  };

  const listId = `${id}-list`;
  return (
    <FormField label={label} error={bad || error || undefined}>
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-xl min-h-[44px] md:min-h-[40px]" style={fieldStyle}
        onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
        {value.map((e) => (
          <span key={e} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg text-sm max-w-full"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
            <span className="truncate">{e}</span>
            <button type="button" aria-label={`${T.reply.remove}: ${e}`} className="w-6 h-6 grid place-items-center rounded-md"
              style={{ color: "var(--text-3)" }} onClick={(ev) => { ev.stopPropagation(); onChange(value.filter((x) => x !== e)); }}>
              <X size={13} aria-hidden />
            </button>
          </span>
        ))}
        <input
          className="flex-1 min-w-[140px] bg-transparent outline-none text-[16px] md:text-sm px-1 py-1"
          style={{ color: "var(--text-1)" }}
          value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); setBad(""); }}
          onFocus={() => setOpen(true)}
          onBlur={() => { setTimeout(() => setOpen(false), 150); if (text.trim() && EMAIL_RE.test(text.trim())) add(text); }}
          onKeyDown={onKey}
          placeholder={value.length ? "" : T.compose.toHint}
          autoFocus={autoFocus}
          autoCapitalize="off" spellCheck={false} inputMode="email"
          role="combobox" aria-expanded={open && options.length > 0} aria-controls={listId} aria-label={label}
          aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
          data-no-draft
        />
      </div>
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" className="mt-1 rounded-xl overflow-hidden"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "0 8px 24px rgba(0,0,0,0.12)" }}>
          {options.map((p, i) => (
            <li key={p.email} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" className="w-full flex items-center gap-2.5 px-3 py-2 text-left"
                style={{ background: i === active ? "var(--bg-inner)" : "transparent" }}
                onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(p)}>
                <ProfileAvatar name={who(p)} colorKey={p.email} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm truncate" style={{ color: "var(--text-1)" }}>{who(p)}</span>
                  <span className="block text-xs truncate" style={{ color: "var(--text-3)" }}>{p.email}</span>
                </span>
                {p.colleague && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded-md flex-shrink-0"
                    style={{ background: "rgba(6,182,212,0.12)", color: "#0e7490" }}>{T.compose.colleague}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </FormField>
  );
}

/** «Yangi xat» — a whole new letter. `initial.to` pre-fills a recipient (a mailto: link). */
export default function MailCompose({ open, onClose, limits, server, initial, toast }) {
  const T = useMailText();
  const navigate = useNavigate();
  const [to, setTo] = useState(initial?.to || []);
  const [cc, setCc] = useState(initial?.cc || []);
  const [showCc, setShowCc] = useState(!!initial?.cc?.length);
  const [subject, setSubject] = useState(initial?.subject || "");
  const [{ text, html }, setBody] = useState({ text: "", html: "" }); // the editor reports `initial.html` on mount
  const [error, setError] = useState(null);
  const att = useAttachments(limits?.attach_bytes, initial?.files);

  const send = useSendMail({
    onSent: () => { toast?.(T.compose.sent, "success"); onClose(); },
    onError: (e) => setError(sendError(e, T)),
  });
  const openServer = () => {
    parked = { to, cc, subject, html, files: att.files };
    navigate("/panel/mail");
  };
  const dirty = !!(to.length || cc.length || subject.trim() || text.trim() || att.files.length);
  const go = () => {
    if (!to.length && !cc.length) { setError({ text: T.compose.needTo }); return; }
    if (att.over) return;
    setError(null);
    send.mutate({ to, cc, subject, text, html, files: att.files });
  };

  return (
    <Modal open={open} onClose={onClose} title={T.compose.title} icon={<PenLine size={18} />} maxWidth="max-w-2xl" dirty={dirty}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.compose.cancel}</Button>
          <Button variant="primary" onClick={go} loading={send.isPending} disabled={att.over}>{T.compose.send}</Button>
        </>
      )}>
      <AddressField label={T.compose.to} value={to} onChange={(v) => { setTo(v); setError(null); }} autoFocus={!to.length} />
      {showCc ? (
        <AddressField label={T.compose.cc} value={cc} onChange={setCc} />
      ) : (
        <button type="button" className="text-xs font-medium -mt-1" style={{ color: "var(--brand-text)" }} onClick={() => setShowCc(true)}>
          + {T.compose.addCc}
        </button>
      )}
      <FormField label={T.compose.subject}>
        <input className={`${field} h-[44px] md:h-[40px]`} style={fieldStyle} value={subject} maxLength={500}
          onChange={(e) => setSubject(e.target.value)} aria-label={T.compose.subject} />
      </FormField>
      <FormField label={T.compose.body}>
        <RichTextEditor mail initialHtml={initial?.html || ""} onChange={setBody}
          ariaLabel={T.compose.body} autoFocus={!!initial?.to?.length} />
      </FormField>
      {att.picker}
      <AttachList att={att} limit={limits?.attach_bytes} />
      <div className="flex items-start justify-between gap-2">
        <Button variant="ghost" className="flex-shrink-0 whitespace-nowrap" icon={<Paperclip size={15} />} onClick={att.open}>{T.reply.attach}</Button>
        <SendNote error={error} server={server} onOpenServer={openServer} align="right" />
      </div>
    </Modal>
  );
}
