import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Paperclip, Reply, Hourglass, Check, Inbox, SearchX, AlertCircle } from "lucide-react";
import api from "../../utils/api";
import Button from "../../components/ui/Button";
import SearchInput from "../../components/ui/SearchInput";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useMailText, fill } from "./mailText";
import { QK, mailErr, useWho, rowTime, dayGroup, waitedFor } from "./mailUtil";

const TRAY_SHOWN = 3;

/**
 * The letters of one folder, newest first, grouped by day — and, on top of
 * the Inbox, «Javobingizni kutmoqda»: letters a PERSON wrote straight to this
 * person that have not been answered, oldest first, with how long each has
 * waited. That tray is the page's reason to exist: a mailbox shows what came;
 * this shows what is owed.
 */
export default function MailList({
  folder, role, show, setShow, search, setSearch, selected, onOpen, waiting, onDone, action, phone,
}) {
  const T = useMailText();
  const [q, setQ] = useState(search);
  useEffect(() => { setQ(search); }, [search]);
  useEffect(() => {
    const h = setTimeout(() => { if (q !== search) setSearch(q); }, 350);
    return () => clearTimeout(h);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useInfiniteQuery({
    queryKey: QK.list(folder, show, search),
    queryFn: ({ pageParam }) => api.get("/api/mailing/messages", {
      params: { folder, show, q: search || undefined, before: pageParam || undefined },
    }).then((r) => r.data),
    initialPageParam: null,
    getNextPageParam: (last) => (last?.more ? last.next_before : undefined),
    refetchInterval: 60_000,
    staleTime: 15_000,
  });

  const items = useMemo(() => (list.data?.pages || []).flatMap((p) => p.items || []), [list.data]);
  const groups = useMemo(() => {
    const out = [];
    for (const it of items) {
      const g = dayGroup(it.date, T);
      if (!out.length || out[out.length - 1].key !== g.key) out.push({ ...g, items: [] });
      out[out.length - 1].items.push(it);
    }
    return out;
  }, [items, T]);

  // Load the next page as its end comes into view.
  const sentinel = useRef(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !list.hasNextPage || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !list.isFetchingNextPage) list.fetchNextPage();
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.hasNextPage, list.isFetchingNextPage, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const showTray = role === "inbox" && show === "all" && !search;
  const filtered = show !== "all" || !!search;

  return (
    <div className={phone ? "" : "flex flex-col h-full min-h-0"}>
      <div className={`flex-shrink-0 space-y-2 ${phone ? "pb-3" : "p-3"}`} style={phone ? undefined : { borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder={T.search} className="flex-1 min-w-0" />
          {action}
        </div>
        <SegmentedToggle fill value={show} onChange={setShow} ariaLabel={T.folder}
          options={[["all", T.show.all], ["unread", T.show.unread], ["files", T.show.files]]} />
      </div>

      <div className={phone ? "" : "flex-1 min-h-0 overflow-y-auto"}>
        {showTray && <WaitingTray waiting={waiting} onOpen={onOpen} onDone={onDone} selected={selected} folder={folder} />}

        {list.isLoading ? (
          <div className="p-3 space-y-3" aria-busy="true">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex gap-3 items-center">
                <SkeletonBlock className="w-9 h-9 rounded-full flex-shrink-0" />
                <div className="flex-1 space-y-1.5"><SkeletonBlock className="h-3.5 w-1/2 rounded" /><SkeletonBlock className="h-3 w-5/6 rounded" /></div>
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <div className="p-4">
            <EmptyState tone="danger" icon={AlertCircle} title={mailErr(list.error, T)} message="" showUploadLink={false}
              action={<Button variant="secondary" onClick={() => list.refetch()}>{T.account.refresh}</Button>} />
          </div>
        ) : !items.length ? (
          <div className="p-4">
            <EmptyState icon={filtered ? SearchX : Inbox} title={filtered ? T.list.nothing : T.list.empty} message="" showUploadLink={false}
              action={filtered ? <Button variant="secondary" onClick={() => { setShow("all"); setSearch(""); setQ(""); }}>{T.list.clear}</Button> : null} />
          </div>
        ) : (
          <div>
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                <h3 className="sticky top-0 z-[1] px-4 py-1 text-[11px] font-medium uppercase tracking-wide"
                  style={{ color: "var(--text-3)", background: "var(--bg-card)" }}>{g.label}</h3>
                <ul>
                  {g.items.map((it) => (
                    <Row key={it.uid} it={it} role={role} active={selected === it.uid} onOpen={() => onOpen(folder, it.uid)} />
                  ))}
                </ul>
              </section>
            ))}
            <div ref={sentinel} className="p-3 flex justify-center min-h-[52px]">
              {list.hasNextPage && (
                <Button variant="ghost" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{T.list.more}</Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ it, role, active, onOpen }) {
  const who = useWho();
  const T = useMailText();
  const outgoing = role === "sent" || role === "drafts" || it.mine;
  const person = outgoing ? (it.to?.[0] || it.cc?.[0]) : it.from;
  const name = outgoing ? fill(T.list.to, { who: [...(it.to || []), ...(it.cc || [])].map(who).join(", ") || "—" }) : who(it.from);
  const unread = !it.seen && !outgoing;
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={active ? "true" : undefined}
        className="w-full flex items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--bg-inner)]"
        style={{ background: active ? "var(--bg-inner)" : "transparent", boxShadow: active ? "inset 3px 0 0 var(--brand)" : "none" }}>
        <ProfileAvatar name={who(person) || "?"} colorKey={person?.email || "?"} size={38} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={`truncate text-sm ${unread ? "font-semibold" : "font-medium"}`} style={{ color: "var(--text-1)" }}>{name}</span>
            <span className={`ml-auto text-xs flex-shrink-0 tabular-nums ${unread ? "font-semibold" : ""}`}
              style={{ color: unread ? "var(--brand-text)" : "var(--text-3)" }}>{rowTime(it.date, T)}</span>
          </span>
          <span className="flex items-center gap-1.5 mt-0.5">
            <span className={`truncate text-[13px] ${unread ? "font-medium" : ""}`} style={{ color: unread ? "var(--text-1)" : "var(--text-2)" }}>
              {it.subject || T.list.noSubject}
            </span>
            <span className="ml-auto flex items-center gap-1 flex-shrink-0" style={{ color: "var(--text-3)" }}>
              {it.answered && <Reply size={13} aria-label={T.list.answered} />}
              {it.has_files && <Paperclip size={13} aria-label={T.list.files} />}
              {unread && <span className="w-2 h-2 rounded-full" style={{ background: "var(--brand)" }} aria-hidden />}
            </span>
          </span>
          <span className="block truncate text-xs mt-0.5" style={{ color: "var(--text-3)" }}>{it.preview || "\u00a0"}</span>
        </span>
      </button>
    </li>
  );
}

function WaitingTray({ waiting, onOpen, onDone, selected, folder }) {
  const who = useWho();
  const T = useMailText();
  const [all, setAll] = useState(false);
  const items = waiting.data || [];
  if (waiting.isLoading || waiting.isError || !items.length) return null;
  const shown = all ? items : items.slice(0, TRAY_SHOWN);
  return (
    <section aria-label={T.waiting.title} className="m-3 rounded-2xl overflow-hidden"
      style={{ border: "1px solid rgba(234,179,8,0.4)", background: "rgba(234,179,8,0.06)" }}>
      <div className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
        <span className="w-7 h-7 rounded-lg grid place-items-center flex-shrink-0" style={{ background: "rgba(234,179,8,0.16)", color: "#ca8a04" }}>
          <Hourglass size={15} aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: "var(--text-1)" }}>
            {T.waiting.title}
            <span className="text-xs font-semibold px-1.5 rounded-md tabular-nums" style={{ background: "rgba(234,179,8,0.18)", color: "var(--status-warn)" }}>{items.length}</span>
          </div>
          <div className="text-[11px] truncate" style={{ color: "var(--text-3)" }}>{T.waiting.sub}</div>
        </div>
      </div>
      <ul>
        {shown.map((w) => (
          <li key={w.uid} className="flex items-center gap-2 px-2 py-1">
            <button type="button" onClick={() => onOpen(w.folder || folder, w.uid)}
              className="flex-1 min-w-0 flex items-center gap-2.5 px-1.5 py-1.5 rounded-xl text-left hover:bg-[rgba(234,179,8,0.10)]"
              style={{ background: selected === w.uid ? "rgba(234,179,8,0.12)" : "transparent" }}>
              <ProfileAvatar name={who(w.from)} colorKey={w.from?.email} size={30} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`text-sm truncate ${w.seen ? "font-medium" : "font-semibold"}`} style={{ color: "var(--text-1)" }}>{who(w.from)}</span>
                  <span className="ml-auto text-[11px] flex-shrink-0 font-medium" style={{ color: w.late ? "var(--status-bad)" : "var(--status-warn)" }}>
                    {fill(T.waiting.waited, { t: waitedFor(w.date, T) })}
                  </span>
                </span>
                <span className="block text-xs truncate" style={{ color: "var(--text-2)" }}>{w.subject || T.list.noSubject}</span>
              </span>
            </button>
            <button type="button" onClick={() => onDone(w)} title={T.waiting.doneTitle} aria-label={`${T.waiting.done}: ${w.subject || ""}`}
              className="h-9 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 flex-shrink-0"
              style={{ color: "var(--text-2)", border: "1px solid var(--border)", background: "var(--bg-card)" }}>
              <Check size={13} aria-hidden /> <span className="max-sm:sr-only">{T.waiting.done}</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > TRAY_SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="w-full text-xs font-medium py-2"
          style={{ color: "var(--status-warn)", borderTop: "1px solid rgba(234,179,8,0.25)" }}>
          {all ? T.waiting.less : fill(T.waiting.more, { n: items.length - TRAY_SHOWN })}
        </button>
      )}
    </section>
  );
}
