import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive, Trash2, Inbox, MailOpen, ShieldAlert, Paperclip, SendHorizontal, Reply, ReplyAll,
  Bot, Trash, MailX, ChevronRight,
} from "lucide-react";
import api from "../../utils/api";
import { isWebSession } from "../../utils/session";
import { saveBlob } from "../../utils/exportXlsx";
import Button from "../../components/ui/Button";
import ActionMenu from "../../components/ui/ActionMenu";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import EmptyState from "../../components/ui/EmptyState";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { FileTile } from "../../components/ui/FileIcon";
import MailBody from "./MailBody";
import { useSendMail, useAttachments, AttachList, SendNote, sendError } from "./MailCompose";
import { useMailText, fill } from "./mailText";
import { QK, mailErr, errCode, useWho, fullTime, rowTime, reSubject, quoteOf, replyTargets } from "./mailUtil";

// A reply typed and left for another letter waits here until the page closes.
const drafts = new Map();

const peopleLine = (list, who) => (list || []).map((a) => who(a)).join(", ");

/** The letter, read: its header, the earlier letters of its conversation,
 * the body, the files, and a reply box docked under it. */
export default function MailReader({ folder, role, uid, me, limits, server, phone, onOpen, onMove, onDeleted, onCompose, toast }) {
  const who = useWho();
  const T = useMailText();
  const qc = useQueryClient();
  const [confirmForever, setConfirmForever] = useState(false);
  const [sending, setSending] = useState(null);

  const q = useQuery({
    queryKey: QK.msg(folder, uid),
    queryFn: () => api.get("/api/mailing/message", { params: { folder, uid } }).then((r) => r.data),
    staleTime: 30_000,
    retry: (n, e) => n < 1 && errCode(e) !== "not_found",
  });
  const msg = q.data;

  // Reading marks the letter seen on the server — the list and the folder
  // counts follow without a reload.
  useEffect(() => {
    if (!msg) return;
    qc.setQueriesData({ queryKey: QK.listAll }, (old) => {
      if (!old?.pages) return old;
      return { ...old, pages: old.pages.map((p) => ({ ...p, items: (p.items || []).map((it) => (it.uid === msg.uid && it.folder === msg.folder ? { ...it, seen: true } : it)) })) };
    });
    qc.invalidateQueries({ queryKey: QK.folders });
  }, [msg?.uid, msg?.folder]); // eslint-disable-line react-hooks/exhaustive-deps

  const unread = useMutation({
    mutationFn: () => api.post("/api/mailing/msg/seen", { folder, uids: [uid], seen: false }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.listAll });
      qc.invalidateQueries({ queryKey: QK.folders });
      toast(T.read.markedUnread, "success");
      onDeleted?.();
    },
    onError: (e) => toast(mailErr(e, T), "error"),
  });
  const forever = useMutation({
    mutationFn: () => api.post("/api/mailing/msg/delete", { folder, uids: [uid] }),
    onSuccess: () => {
      setConfirmForever(false);
      qc.invalidateQueries({ queryKey: QK.listAll });
      qc.invalidateQueries({ queryKey: QK.folders });
      toast(T.read.deleted, "success");
      onDeleted?.();
    },
  });

  const openFile = async (a) => {
    if (sending) return;
    setSending(a.part);
    try {
      if (isWebSession()) {
        const r = await api.get("/api/mailing/attachment", { params: { folder, uid, part: a.part }, responseType: "blob", timeout: 120_000 });
        saveBlob(r.data, a.name);
      } else {
        await api.post("/api/mailing/msg/attachment/send", { folder, uid, part: a.part });
        toast(T.read.sentToChat, "success");
      }
    } catch (e) {
      // a blob answer carries its error as a Blob — read it back
      let err = e;
      if (e?.response?.data instanceof Blob) {
        try { err = { response: { ...e.response, data: JSON.parse(await e.response.data.text()) } }; } catch { /* keep */ }
      }
      toast(mailErr(err, T), "error");
    } finally {
      setSending(null);
    }
  };

  if (q.isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-4" aria-busy="true">
        <SkeletonBlock className="h-7 w-2/3 rounded-lg" />
        <div className="flex gap-3 items-center"><SkeletonBlock className="w-10 h-10 rounded-full" /><SkeletonBlock className="h-4 w-1/3 rounded" /></div>
        <SkeletonBlock className="h-64 rounded-xl" />
      </div>
    );
  }
  if (q.isError || !msg) {
    const gone = errCode(q.error) === "not_found";
    return (
      <div className="p-4 md:p-6">
        <EmptyState tone={gone ? "neutral" : "danger"} icon={MailX} title={gone ? T.e.not_found : mailErr(q.error, T)}
          message={gone ? T.read.gone : ""} showUploadLink={false} />
      </div>
    );
  }

  const act = (key, label, Icon, onClick, extra = {}) => ({ key, label, Icon, onClick, ...extra });
  const primary = [];
  const more = [];
  if (role === "trash") {
    primary.push(act("inbox", T.read.toInbox, Inbox, () => onMove(msg, "inbox")));
    primary.push(act("forever", T.read.forever, Trash, () => setConfirmForever(true), { danger: true }));
  } else if (role === "archive" || role === "junk") {
    primary.push(act("inbox", T.read.toInbox, Inbox, () => onMove(msg, "inbox")));
    primary.push(act("trash", T.read.trash, Trash2, () => onMove(msg, "trash")));
  } else {
    primary.push(act("archive", T.read.archive, Archive, () => onMove(msg, "archive")));
    primary.push(act("trash", T.read.trash, Trash2, () => onMove(msg, "trash")));
    if (role !== "sent" && role !== "drafts") more.push(act("junk", T.read.spam, ShieldAlert, () => onMove(msg, "junk")));
  }
  more.unshift(act("unread", T.read.unread, MailOpen, () => unread.mutate()));

  const scroll = phone ? "" : "flex-1 min-h-0 overflow-y-auto";
  return (
    <div className={phone ? "" : "flex flex-col h-full min-h-0"}>
      {/* the letter's actions — one row, never moving the letter under it */}
      <div className={`flex items-center gap-1.5 flex-shrink-0 ${phone ? "pb-3" : "px-4 md:px-5 py-2.5"}`}
        style={phone ? undefined : { borderBottom: "1px solid var(--border)" }}>
        {primary.map((a) => (
          <Button key={a.key} size="lg" variant={a.danger ? "danger" : "secondary"} tint={a.danger} icon={<a.Icon size={16} />}
            onClick={a.onClick} aria-label={a.label} title={a.label} className={phone ? "!px-3" : ""}>
            <span className={phone ? "sr-only" : "max-lg:sr-only"}>{a.label}</span>
          </Button>
        ))}
        <div className="ml-auto">
          <ActionMenu label={T.read.actions} size="lg"
            items={more.map((a) => ({ key: a.key, label: a.label, icon: a.Icon, onSelect: a.onClick }))} />
        </div>
      </div>

      <div className={scroll}>
        <article className={phone ? "space-y-4" : "px-4 md:px-6 py-5 space-y-4"}>
          <h2 className="text-lg md:text-xl font-semibold leading-snug break-words" style={{ color: "var(--text-1)" }}>
            {msg.subject || T.list.noSubject}
          </h2>

          {msg.thread?.length > 0 && (
            <section aria-label={T.read.earlier} className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
              <div className="px-3 py-1.5 text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)", background: "var(--bg-inner)" }}>
                {T.read.earlier}
              </div>
              {msg.thread.map((t) => (
                <button key={`${t.folder}:${t.uid}`} type="button" onClick={() => onOpen(t.folder, t.uid)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-[var(--bg-inner)]"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <ProfileAvatar name={t.mine ? me : who(t.from)} colorKey={t.mine ? me : t.from?.email} size={26} />
                  <span className="text-sm font-medium flex-shrink-0 max-w-[40%] truncate" style={{ color: "var(--text-1)" }}>
                    {t.mine ? T.list.me : who(t.from)}
                  </span>
                  <span className="text-sm truncate flex-1 min-w-0" style={{ color: "var(--text-3)" }}>{t.preview}</span>
                  <span className="text-xs flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>{rowTime(t.date, T)}</span>
                  <ChevronRight size={14} aria-hidden style={{ color: "var(--text-4)" }} className="flex-shrink-0" />
                </button>
              ))}
            </section>
          )}

          <header className="flex items-start gap-3">
            <ProfileAvatar name={who(msg.from)} colorKey={msg.from?.email} size={40} />
            <div className="min-w-0 flex-1 text-sm space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold" style={{ color: "var(--text-1)" }}>{msg.mine ? T.list.me : who(msg.from)}</span>
                <span className="text-xs break-all" style={{ color: "var(--text-3)" }}>{msg.from?.email}</span>
              </div>
              {msg.to?.length > 0 && (
                <div className="text-xs" style={{ color: "var(--text-2)" }}><span style={{ color: "var(--text-3)" }}>{T.read.to}: </span>{peopleLine(msg.to, who)}</div>
              )}
              {msg.cc?.length > 0 && (
                <div className="text-xs" style={{ color: "var(--text-2)" }}><span style={{ color: "var(--text-3)" }}>{T.read.cc}: </span>{peopleLine(msg.cc, who)}</div>
              )}
              <div className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{fullTime(msg.date, T)}</div>
            </div>
          </header>

          {msg.auto && (
            <div className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
              <Bot size={14} aria-hidden /> {T.read.auto}
            </div>
          )}

          <MailBody html={msg.html} text={msg.text} onMailto={(addr) => onCompose({ to: [addr.toLowerCase()] })} />

          {msg.attachments?.length > 0 && (
            <section aria-label={T.read.files} className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
                <Paperclip size={12} aria-hidden /> {T.read.files} · {msg.attachments.length}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {msg.attachments.map((a) => (
                  <FileTile key={a.part} name={a.name} bytes={a.size} loading={sending === a.part} onClick={() => openFile(a)} />
                ))}
              </div>
            </section>
          )}
        </article>
      </div>

      {role !== "drafts" && role !== "trash" && (
        <ReplyBox key={`${folder}:${uid}`} msg={msg} folder={folder} me={me} limits={limits} server={server} phone={phone} toast={toast} />
      )}

      <ConfirmDialog open={confirmForever} tone="danger" title={T.read.foreverTitle} message={T.read.foreverText}
        confirmLabel={T.read.forever} loading={forever.isPending} error={forever.isError ? mailErr(forever.error, T) : null}
        onConfirm={() => forever.mutate()} onCancel={() => { setConfirmForever(false); forever.reset(); }} />
    </div>
  );
}

/** The reply, docked under the letter: «Javob» / «Hammaga», one growing
 * field, files, send. The original is quoted under the text, as mail
 * clients do; the thread headers are the server's (In-Reply-To). */
function ReplyBox({ msg, folder, me, limits, server, phone, toast }) {
  const navigate = useNavigate();
  const T = useMailText();
  const key = `${folder}:${msg.uid}`;
  const [text, setText] = useState(() => drafts.get(key) || "");
  const [mode, setMode] = useState("one");
  const [openAuto, setOpenAuto] = useState(false);
  const [error, setError] = useState(null);
  const att = useAttachments(limits?.attach_bytes);
  const area = useRef(null);

  const one = replyTargets(msg, me, false);
  const all = replyTargets(msg, me, true);
  const hasAll = all.cc.length > 0;
  const target = mode === "all" && hasAll ? all : one;

  useEffect(() => { drafts.set(key, text); }, [key, text]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, phone ? 180 : 240)}px`;
  }, [text, phone]);

  const send = useSendMail({
    onSent: () => {
      drafts.delete(key);
      setText("");
      att.clear();
      toast(T.reply.sent, "success");
    },
    onError: (e) => setError(sendError(e, T)),
  });

  if (msg.auto && !openAuto && !text) {
    return (
      <div className={`flex-shrink-0 ${phone ? "pt-4" : "px-4 md:px-6 py-3"}`} style={phone ? undefined : { borderTop: "1px solid var(--border)" }}>
        <Button variant="secondary" icon={<Reply size={15} />} onClick={() => setOpenAuto(true)}>{T.reply.open}</Button>
      </div>
    );
  }

  const go = () => {
    if (!text.trim() && !att.files.length) return;
    if (!target.to.length || att.over) return;
    setError(null);
    send.mutate({
      to: target.to, cc: target.cc, subject: reSubject(msg.subject), text: text.trim() + quoteOf(msg, T),
      files: att.files, reply: { folder, uid: msg.uid },
    });
  };
  const names = [...target.to, ...target.cc].join(", ");

  return (
    <div
      className={`flex-shrink-0 ${phone ? "sticky z-10 -mx-[var(--main-pad)] px-[var(--main-pad)] pt-2 pb-[calc(var(--tg-safe-bottom,0px)+8px)] mt-4" : "px-4 md:px-6 py-3"}`}
      style={{
        borderTop: "1px solid var(--border)", background: "var(--bg-base)",
        ...(phone ? { bottom: "calc(var(--main-pad) * -1)" } : {}),
      }}>
      <div className="flex items-center gap-2 mb-2 min-w-0">
        {hasAll && (
          <SegmentedToggle size="sm" value={mode} onChange={setMode} ariaLabel={T.reply.one}
            options={[{ value: "one", label: <span className="inline-flex items-center gap-1"><Reply size={13} aria-hidden />{T.reply.one}</span> },
              { value: "all", label: <span className="inline-flex items-center gap-1"><ReplyAll size={13} aria-hidden />{T.reply.all}</span> }]} />
        )}
        <span className="text-xs truncate min-w-0" style={{ color: "var(--text-3)" }} title={names}>
          {fill(T.reply.to, { who: names })}
        </span>
      </div>
      {att.picker}
      <AttachList att={att} limit={limits?.attach_bytes} />
      <div className="flex items-end gap-2 mt-1.5 rounded-2xl pl-1.5 pr-1.5 py-1.5" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        <button type="button" onClick={att.open} aria-label={T.reply.attach} title={T.reply.attach}
          className="w-10 h-10 grid place-items-center rounded-xl flex-shrink-0" style={{ color: "var(--text-3)" }}>
          <Paperclip size={18} aria-hidden />
        </button>
        <textarea ref={area} rows={1} value={text} onChange={(e) => { setText(e.target.value); setError(null); }}
          placeholder={T.reply.placeholder} aria-label={T.reply.placeholder}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } }}
          className="flex-1 min-w-0 bg-transparent outline-none resize-none py-2 text-[16px] md:text-sm leading-relaxed"
          style={{ color: "var(--text-1)" }} />
        <button type="button" onClick={go} disabled={send.isPending || (!text.trim() && !att.files.length)}
          aria-label={T.reply.send} title={T.reply.send}
          className="w-10 h-10 grid place-items-center rounded-full flex-shrink-0 disabled:opacity-40"
          style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
          <SendHorizontal size={17} aria-hidden className={send.isPending ? "animate-pulse" : ""} />
        </button>
      </div>
      {/* the typed reply waits in `drafts` while «Pochta serveri» is open */}
      <div className="mt-1.5 empty:hidden">
        <SendNote error={error} server={server} onOpenServer={() => navigate("/panel/mail")} />
      </div>
    </div>
  );
}
