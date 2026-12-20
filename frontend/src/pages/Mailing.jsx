import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Inbox, Send, FileText, Archive, ShieldAlert, Trash2, Folder, PenLine, RefreshCw, LogOut, MailOpen, AlertCircle,
} from "lucide-react";
import api from "../utils/api";
import Layout from "../components/layout/Layout";
import BackButton from "../components/ui/BackButton";
import Button from "../components/ui/Button";
import ActionMenu from "../components/ui/ActionMenu";
import StyledSelect from "../components/ui/StyledSelect";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { useLang } from "../context/LangContext";
import { useAuth } from "../context/AuthContext";
import useIsMobile from "../hooks/useIsMobile";
import MailConnect from "./mailing/MailConnect";
import MailList from "./mailing/MailList";
import MailReader from "./mailing/MailReader";
import MailCompose from "./mailing/MailCompose";
import { useMailText } from "./mailing/mailText";
import { QK, mailErr, errCode, folderLabel } from "./mailing/mailUtil";

/**
 * «Mailing» — the person's own @safiacorp.uz mailbox inside the IMS
 * (routers/mailing.py, docs/mailing.md). The design the operator approved on
 * 2026-12-19: the Inbox opens on what is OWED («Javobingizni kutmoqda»), rows
 * read like a messenger, a letter is read with its conversation and answered
 * from a box docked under it.
 *
 * Where the reader is lives in the URL (`?f=<folder>&m=<uid>`), so a phone's
 * back — the app bar's, Telegram's, Android's — closes a letter, and a link to
 * a letter opens it. Wide screens show folders · list · letter side by side,
 * each scrolling on its own; a phone shows one at a time.
 */
const ROLE_ICON = { inbox: Inbox, sent: Send, drafts: FileText, archive: Archive, junk: ShieldAlert, trash: Trash2 };

export default function Mailing() {
  const T = useMailText();
  const { t } = useLang();
  const { auth } = useAuth();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });

  const stateQ = useQuery({
    queryKey: QK.state,
    queryFn: () => api.get("/api/mailing").then((r) => r.data),
    staleTime: 60_000,
    retry: (n, e) => n < 1 && !["impersonated", "no_profile"].includes(errCode(e)),
  });
  const st = stateQ.data;
  const connected = st?.account?.status === "ok";

  let body;
  if (stateQ.isLoading) {
    body = (
      <div className="space-y-3" aria-busy="true">
        <SkeletonBlock className="h-10 w-full max-w-md rounded-xl" />
        <SkeletonBlock className="h-[60vh] rounded-2xl" />
      </div>
    );
  } else if (stateQ.isError) {
    body = <EmptyState tone="danger" icon={AlertCircle} title={mailErr(stateQ.error, T)} message="" showUploadLink={false} />;
  } else if (!connected) {
    body = <MailConnect state={st} fullName={auth?.full_name || ""} />;
  } else {
    body = <Mailbox st={st} toast={toast} />;
  }

  return (
    <Layout title={t("apps.mailing")}>
      {body}
      {toastNode}
    </Layout>
  );
}

/** The height left under the bar, so the columns scroll on their own and the
 * page itself does not. */
function useFillHeight(on) {
  const ref = useRef(null);
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    if (!on) { setH(null); return undefined; }
    const main = ref.current?.closest("main");
    const calc = () => {
      const el = ref.current;
      if (!el || !main) return;
      // where the box starts inside <main>'s scrolled content, whatever the scroll
      const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const padB = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      // Layout's column wrapper adds the safe area + 1rem under the page
      const wrap = el.parentElement?.closest(".page-enter");
      const wrapB = wrap ? parseFloat(getComputedStyle(wrap).paddingBottom) || 0 : 16;
      setH(Math.max(440, Math.floor(main.clientHeight - top - padB - wrapB)));
    };
    calc();
    const ro = typeof ResizeObserver !== "undefined" && main ? new ResizeObserver(calc) : null;
    ro?.observe(main);
    window.addEventListener("resize", calc);
    return () => { ro?.disconnect(); window.removeEventListener("resize", calc); };
  }, [on]);
  return [ref, h];
}

function Mailbox({ st, toast }) {
  const T = useMailText();
  const qc = useQueryClient();
  const nav = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const phone = useIsMobile(768);
  const wide = !useIsMobile(1024);
  const folder = params.get("f") || "INBOX";
  const uid = Number(params.get("m")) || null;
  const [show, setShow] = useState("all");
  const [search, setSearch] = useState("");
  const [compose, setCompose] = useState(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [fillRef, height] = useFillHeight(!phone);

  const foldersQ = useQuery({
    queryKey: QK.folders,
    queryFn: () => api.get("/api/mailing/folders").then((r) => r.data.folders),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
  const folders = useMemo(() => foldersQ.data || [], [foldersQ.data]);
  const current = folders.find((f) => f.name === folder) || (folder === "INBOX" ? { name: "INBOX", role: "inbox" } : { name: folder, label: folder });
  const role = current.role || null;

  const waiting = useQuery({
    queryKey: QK.waiting,
    queryFn: () => api.get("/api/mailing/waiting").then((r) => r.data.items),
    enabled: role === "inbox",
    refetchInterval: 120_000,
    staleTime: 30_000,
  });

  // The password stopped working somewhere: back to the connect card.
  const anyErr = foldersQ.error || waiting.error;
  useEffect(() => {
    if (["reconnect", "not_connected"].includes(errCode(anyErr))) qc.invalidateQueries({ queryKey: QK.state });
  }, [anyErr, qc]);

  // Folder or filter changes start the list over.
  useEffect(() => { setShow("all"); setSearch(""); }, [folder]);

  const go = useCallback((f, m, { push = false } = {}) => {
    const next = new URLSearchParams(params);
    if (f && f !== "INBOX") next.set("f", f); else next.delete("f");
    if (m) next.set("m", String(m)); else next.delete("m");
    setParams(next, { replace: !push, state: push ? { mailPushed: true } : undefined });
  }, [params, setParams]);

  const openLetter = useCallback((f, m) => go(f, m, { push: phone }), [go, phone]);
  const closeLetter = useCallback(() => {
    if (phone && location.state?.mailPushed) nav(-1);
    else go(folder, null);
  }, [phone, location.state, nav, go, folder]);

  const refreshAll = () => {
    api.get("/api/mailing/folders", { params: { fresh: true } })
      .then((r) => qc.setQueryData(QK.folders, r.data.folders)).catch(() => {});
    qc.invalidateQueries({ queryKey: QK.listAll });
    qc.invalidateQueries({ queryKey: QK.waiting });
  };

  // ── moving a letter, with the way back ────────────────────────────────────
  const listItems = () => {
    const data = qc.getQueryData(QK.list(folder, show, search));
    return (data?.pages || []).flatMap((p) => p.items || []);
  };
  const undoMove = async (res) => {
    try {
      await api.post("/api/mailing/msg/undo", { frm: res.to, to: res.from, message_ids: res.message_ids });
      qc.invalidateQueries({ queryKey: QK.listAll });
      qc.invalidateQueries({ queryKey: QK.folders });
      qc.invalidateQueries({ queryKey: QK.waiting });
      toast(T.read.undone, "success");
    } catch (e) {
      toast(mailErr(e, T), "error");
    }
  };
  const moveMut = useMutation({
    mutationFn: ({ msg, to }) => api.post("/api/mailing/msg/move", { folder: msg.folder, uids: [msg.uid], to_role: to }).then((r) => r.data),
  });
  const moveLetter = async (msg, to) => {
    const items = listItems();
    const i = items.findIndex((it) => it.uid === msg.uid);
    const next = !phone && i >= 0 ? (items[i + 1] || items[i - 1]) : null;
    try {
      const res = await moveMut.mutateAsync({ msg, to });
      qc.setQueriesData({ queryKey: QK.listAll }, (old) => (old?.pages ? {
        ...old, pages: old.pages.map((p) => ({ ...p, items: (p.items || []).filter((it) => !(it.uid === msg.uid && it.folder === msg.folder)) })),
      } : old));
      qc.invalidateQueries({ queryKey: QK.listAll });
      qc.invalidateQueries({ queryKey: QK.folders });
      qc.invalidateQueries({ queryKey: QK.waiting });
      if (next) go(folder, next.uid); else closeLetter();
      const label = { archive: T.read.movedArchive, trash: T.read.movedTrash, inbox: T.read.movedInbox, junk: T.read.movedJunk }[to];
      toast(label, "success", 7000, res.message_ids?.length ? { action: { label: T.read.undo, onClick: () => undoMove(res) } } : undefined);
    } catch (e) {
      toast(mailErr(e, T), "error");
    }
  };

  // ── «Bajarildi»: off the tray without a reply ─────────────────────────────
  const setDone = async (w, done) => {
    try {
      await api.post("/api/mailing/msg/done", { message_id: w.message_id, done });
      if (done) qc.setQueryData(QK.waiting, (old) => (old || []).filter((x) => x.message_id !== w.message_id));
      qc.invalidateQueries({ queryKey: QK.waiting });
      if (done) toast(T.waiting.dropped, "success", 7000, { action: { label: T.read.undo, onClick: () => setDone(w, false) } });
    } catch (e) {
      toast(mailErr(e, T), "error");
    }
  };

  const disconnect = useMutation({
    mutationFn: () => api.post("/api/mailing/disconnect").then((r) => r.data),
    onSuccess: () => {
      setConfirmOff(false);
      qc.removeQueries({ queryKey: ["mailing"] });
      qc.invalidateQueries({ queryKey: QK.state });
    },
  });

  const accountItems = [
    { key: "refresh", label: T.account.refresh, icon: RefreshCw, onSelect: refreshAll },
    { key: "off", label: T.account.disconnect, icon: LogOut, tone: "danger", onSelect: () => setConfirmOff(true) },
  ];
  const openCompose = (initial = {}) => setCompose({ key: Date.now(), ...initial });

  const folderOptions = folders.map((f) => ({
    value: f.name,
    label: `${folderLabel(f, T)}${f.unread ? ` · ${f.unread}` : ""}`,
    short: folderLabel(f, T),
  }));
  const compactHeader = (
    <div className="flex items-center gap-2">
      <StyledSelect value={folder} onChange={(v) => go(v, null)} options={folderOptions.length ? folderOptions : [{ value: folder, label: folderLabel(current, T) }]}
        className="flex-1 min-w-0" ariaLabel={T.folder} />
      <Button variant="primary" size="lg" icon={<PenLine size={16} />} onClick={() => openCompose()} aria-label={T.compose.title} title={T.compose.title}>
        <span className="max-sm:sr-only">{T.compose.title}</span>
      </Button>
      <ActionMenu size="lg" label={`${T.account.menu}: ${st.account.email}`} items={accountItems} />
    </div>
  );

  const list = (
    <MailList folder={folder} role={role} show={show} setShow={setShow} search={search} setSearch={setSearch}
      selected={uid} onOpen={openLetter} waiting={waiting} onDone={(w) => setDone(w, true)}
      header={wide ? null : compactHeader} phone={phone} />
  );
  const reader = uid ? (
    <MailReader key={`${folder}:${uid}`} folder={folder} role={role} uid={uid} me={st.account.email} limits={st.limits}
      phone={phone} onOpen={openLetter} onMove={moveLetter} onDeleted={closeLetter} onCompose={openCompose} toast={toast} />
  ) : (
    <div className="h-full grid place-items-center p-6">
      <EmptyState icon={MailOpen} title={T.read.pick} message={T.read.pickSub} showUploadLink={false} />
    </div>
  );

  return (
    <>
      {phone && uid && <BackButton onClick={closeLetter} label={folderLabel(current, T)} to="/mailing" />}
      {phone ? (
        uid ? reader : list
      ) : (
        <div ref={fillRef} className="flex rounded-2xl overflow-hidden"
          style={{ height: height || "70vh", background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          {wide && (
            <nav aria-label={T.folder} className="w-[220px] flex-shrink-0 flex flex-col min-h-0" style={{ borderRight: "1px solid var(--border)" }}>
              <div className="p-3">
                <Button variant="primary" size="lg" className="w-full justify-center" icon={<PenLine size={16} />} onClick={() => openCompose()}>
                  {T.compose.title}
                </Button>
              </div>
              <ul className="flex-1 min-h-0 overflow-y-auto px-2 space-y-0.5">
                {foldersQ.isLoading && Array.from({ length: 5 }).map((_, i) => <li key={i}><SkeletonBlock className="h-9 rounded-lg" /></li>)}
                {folders.map((f) => {
                  const Icon = ROLE_ICON[f.role] || Folder;
                  const on = f.name === folder;
                  return (
                    <li key={f.name}>
                      <button type="button" onClick={() => go(f.name, null)} aria-current={on ? "page" : undefined}
                        className="w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-sm text-left hover:bg-[var(--bg-inner)]"
                        style={{ background: on ? "var(--bg-inner)" : "transparent", color: on ? "var(--text-1)" : "var(--text-2)", fontWeight: on ? 600 : 500 }}>
                        <Icon size={16} aria-hidden className="flex-shrink-0" style={{ color: on ? "var(--brand-text)" : "var(--text-3)" }} />
                        <span className="truncate flex-1">{folderLabel(f, T)}</span>
                        {f.unread > 0 && (
                          <span className="text-[11px] font-semibold tabular-nums px-1.5 rounded-md" style={{ background: "rgba(200,151,63,0.16)", color: "var(--brand-text)" }}>
                            {f.unread}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center gap-2 p-3" style={{ borderTop: "1px solid var(--border)" }}>
                <span className="text-xs truncate flex-1 min-w-0" style={{ color: "var(--text-3)" }} title={st.account.email}>{st.account.email}</span>
                <ActionMenu label={`${T.account.menu}: ${st.account.email}`} items={accountItems} />
              </div>
            </nav>
          )}
          <div className="w-[340px] xl:w-[380px] flex-shrink-0 min-h-0" style={{ borderRight: "1px solid var(--border)" }}>{list}</div>
          <div className="flex-1 min-w-0 min-h-0">{reader}</div>
        </div>
      )}

      {compose && (
        <MailCompose key={compose.key} open onClose={() => setCompose(null)} limits={st.limits} initial={compose} toast={toast} />
      )}
      <ConfirmDialog open={confirmOff} tone="danger" title={T.account.disTitle} message={T.account.disText} confirmLabel={T.account.disGo}
        loading={disconnect.isPending} error={disconnect.isError ? mailErr(disconnect.error, T) : null}
        onConfirm={() => disconnect.mutate()} onCancel={() => { setConfirmOff(false); disconnect.reset(); }} />
    </>
  );
}
