// «Uskunalar tozaligi» (/equipment-clean, page key `equipment-clean`) — every
// machine photographed three times a day, three photos a round (2026-12-08),
// and the AI's word on each round (backend
// services/equipment_clean_day.py, docs/equipment-clean.md «The daily page»).
//
// Insight: the responsible person must finish today's photos of each machine
// fast, and the managers must see which machines are not sent or not clean
// while there is still time to act.
// Concept: for the responsible person, today's machines as a list that empties
// itself — three frames and one button per machine, the AI's answer on the
// card; for managers and admins, exceptions first — the day split by state on
// top (a tap on a state filters the list), who has not sent beside it, the
// list ordered dirty → unclear → not sent. One answer, two views: whoever holds
// both switches between them. Since 2026-12-09 the managers' view is
// «Nazorat»: the period's pulse on top — how its rounds ended, day by day, a
// day column opening that day below — then the day, then the people ranked
// and what the AI found (Board.jsx). A responsible person alone reads their
// own period as «Natijalarim»; the page's admins also set «Raund vaqtlari»,
// each machine's round windows per shift. «Sozlash» (2026-12-16) is where an
// Automation Specialist registers each machine with its three photos — a slot
// owes nothing until its machine has them, its person and its windows.
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import api from "../utils/api";
import { useTranslit } from "../utils/transliterate";
import useIsMobile from "../hooks/useIsMobile";
import { fill, useEcT } from "./equipmentClean/ecText";
import MyMachines from "./equipmentClean/MyMachines";
import Board from "./equipmentClean/Board";
import ItemDialog from "./equipmentClean/ItemDialog";
import MyResults from "./equipmentClean/Analysis";
import Times from "./equipmentClean/Times";
import Setup from "./equipmentClean/Setup";

const KEY = "equipment-clean";
const anyPending = (d) => !!d && [d.mine?.items, d.board?.items].some((l) => l?.some((i) => i.status === "pending"));
// a machine with a round still owed today (`round` is null once every one is answered)
const owes = (d) => !!d?.mine?.items.some((i) => i.round != null);

export default function EquipmentClean() {
  const T = useEcT();
  const qc = useQueryClient();
  const toast = useToast();
  const [day, setDay] = useState(null);       // null = the server's today
  // A bot button opens the page ON one slot — `?m=<machine>&s=<shift>`, `c=1`
  // to open its camera whatever its state (equipment_clean_chat.slot_url). Read
  // once: the card is brought into view and then the page is its usual self.
  const [params] = useSearchParams();
  // `?tab=setup&m=<machine>` (a setup's DM) opens «Sozlash» on that machine
  const toSetup = params.get("tab") === "setup";
  const [focus, setFocus] = useState(() => (params.get("m") && !toSetup
    ? { key: `${params.get("m")}:${params.get("s") || 1}`, cam: params.get("c") === "1" } : null));
  const [tab, setTab] = useState(toSetup ? "setup" : focus ? "mine" : null);   // null = the view the day calls for
  const [opened, setOpened] = useState(null); // { item, day }
  const { tx } = useTranslit();
  const phone = useIsMobile(768);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [KEY, day],
    queryFn: () => api.get("/api/equipment-clean", { params: day ? { day } : undefined }).then((r) => r.data),
    placeholderData: keepPreviousData,
    // the AI's answer comes in seconds; otherwise the day moves slowly
    refetchInterval: (q) => (anyPending(q.state.data) ? 4000 : 60_000),
  });

  // A sending's answer is the machine as it now stands: on the card at once,
  // then the day read again.
  const onSent = (item) => {
    if (item) {
      const fresh = { ...item };
      delete fresh.history;
      const swap = (list) => list.map((i) => (i.key === fresh.key ? { ...i, ...fresh } : i));
      qc.setQueryData([KEY, day], (d) => d && {
        ...d,
        mine: d.mine && { ...d.mine, items: swap(d.mine.items) },
        board: d.board && d.board.day === d.today ? { ...d.board, items: swap(d.board.items) } : d.board,
      });
    }
    qc.invalidateQueries({ queryKey: [KEY] });
  };

  // The AI's answer on one of the viewer's own machines is said where they are
  // — they have moved on to the next machine by then. Sent back, it persists
  // and leads to the card; clean, it goes by itself. Read off the SENDING, not
  // the machine: a clean round leaves the machine «not sent» for the next one.
  const seen = useRef(null);
  const { show } = toast;
  useEffect(() => {
    const items = data?.mine?.items;
    if (!items) return;
    const was = seen.current;
    seen.current = new Map(items.map((i) => [i.key, i.check ? `${i.check.id}:${i.check.status}` : ""]));
    if (!was) return;
    for (const i of items) {
      const c = i.check;
      if (!c || c.status === "pending" || was.get(i.key) !== `${c.id}:pending`) continue;
      const round = (i.rounds?.length || 1) > 1 ? ` · ${fill(T.roundN, { i: c.round })}` : "";
      const msg = `${tx(i.name)}${round} — ${T.status[c.status] || c.status}`;
      if (c.status === "clean") show(msg, "success");
      else {
        show(msg, c.status === "dirty" ? "error" : "warning", undefined, {
          action: { label: T.see, onClick: () => document.getElementById(`ec-m-${i.key}`)?.scrollIntoView({ block: "start", behavior: "smooth" }) },
        });
      }
    }
  }, [data, tx, T, show]);

  const hasMine = !!data?.mine;
  const hasBoard = !!data?.board;
  // Somebody who holds both opens on their own machines while they still owe
  // photos today, on the board once they do not.
  const views = [
    hasMine && ["mine", T.tabMine],
    hasBoard && ["board", T.tabBoard],
    hasMine && !hasBoard && ["results", T.tabResults],
    (data?.can_times ?? (hasBoard && data?.admin)) && ["times", T.tabTimes],
    data?.can_setup && ["setup", T.tabSetup],
  ].filter(Boolean);
  const auto = hasMine && (!hasBoard || owes(data)) ? "mine" : hasBoard || !data?.can_setup ? "board" : "setup";
  const view = views.some(([v]) => v === tab) ? tab : auto;
  const lead = views.length > 1 ? (
    <SegmentedToggle asTabs fill={phone} value={view} onChange={setTab} options={views} />
  ) : null;

  let body;
  if (isPending) {
    body = (
      <div className="space-y-4" aria-hidden>
        <SkeletonBlock className="h-[132px] w-full rounded-xl" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-[300px] w-full rounded-2xl" />)}
        </div>
      </div>
    );
  } else if (isError && !data) {
    body = (
      <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <EmptyState tone="danger" icon={AlertTriangle} title={T.loadFail} message="" showUploadLink={false} height="h-56"
          action={<Button variant="secondary" onClick={() => refetch()}>{T.retry}</Button>} />
      </div>
    );
  } else if (view === "mine" && hasMine) {
    body = (
      <div className="space-y-4">
        {lead && <div className="flex flex-wrap items-center gap-2">{lead}</div>}
        <MyMachines mine={data.mine} photos={data.photos} T={T} onSent={onSent}
          onOpen={(item) => setOpened({ item, day: item.day })} toast={toast.show}
          focus={focus} onFocused={() => setFocus(null)} />
      </div>
    );
  } else if (view === "results") {
    body = <MyResults T={T} lead={lead} today={data.today} />;
  } else if (view === "times") {
    body = <Times T={T} lead={lead} toast={toast.show} />;
  } else if (view === "setup") {
    body = <Setup T={T} lead={lead} toast={toast.show} />;
  } else if (hasBoard) {
    body = (
      <Board board={data.board} today={data.today} asked={day ?? data.today} photos={data.photos} rounds={data.rounds} T={T} lead={lead}
        onSetup={data.can_setup ? () => setTab("setup") : null} onTimes={(data.can_times ?? data.admin) ? () => setTab("times") : null}
        onDay={(d) => setDay(d >= data.today ? null : d)}
        onOpen={(item) => setOpened({ item, day: item.day })} />
    );
  } else {
    body = (
      <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <EmptyState title={T.emptyTitle} message={T.emptyAsk} showUploadLink={false} height="h-56" />
      </div>
    );
  }

  return (
    <Layout title={T.title}>
      {body}
      {opened && <ItemDialog item={opened.item} day={opened.day} T={T} onClose={() => setOpened(null)} />}
      {toast.node}
    </Layout>
  );
}
