/**
 * «Yangi o'lchov» (/technologists) — a cold room's reading: the place, the
 * control time (now, or a past one for a manager), the sensor's and the
 * thermometer's figures, photos. docs/technologists.md.
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Clock4, NotebookTabs, ThermometerSnowflake } from "lucide-react";
import Layout from "../../components/layout/Layout";
import Button from "../../components/ui/Button";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { usePersistentState } from "../../hooks/usePersistentState";
import api from "../../utils/api";
import { Card, LoadFailed, ReadingFields, StandardModal, StateChip } from "./techShared";
import { API, fill, fmtTemp, monthOf, usePlace, useReadingForm, useStandards, useT, useTechMeta } from "./techUtil";

function EntryForm({ meta, standards, toast }) {
  const T = useT();
  const [lastPlace, setLastPlace] = usePersistentState("tech.entry.place", null);
  const [stdFor, setStdFor] = useState(null);
  const f = useReadingForm({ meta, standards, lastPlace, setLastPlace, toast });
  return (
    <Card>
      <SectionHead icon={ThermometerSnowflake} title={T.secTemps}
        right={<span className="inline-flex items-center gap-1 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
          <Clock4 size={13} style={{ color: "var(--text-3)" }} />{fill(T.nowSlot, { slot: meta.now.slot })}
        </span>} />
      <div className="p-4 space-y-4">
        <ReadingFields f={f} known={standards?.places} rooms={standards?.ranges} onSetStandard={setStdFor} />
        <div className="flex justify-end">
          <Button size="lg" onClick={f.submit} loading={f.busy}>{T.submit}</Button>
        </div>
      </div>
      {stdFor && (
        <StandardModal place={stdFor} known={standards?.places} toast={toast} onClose={() => setStdFor(null)} />
      )}
    </Card>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl px-3 py-2.5" style={{ background: "var(--bg-inner)" }}>
      <div className="flex items-center gap-1.5 text-[11px] uppercase font-semibold" style={{ color: "var(--text-3)" }}>
        <Icon size={13} />{label}
      </div>
      <div className="text-2xl font-bold tabular-nums mt-0.5" style={{ color: "var(--text-1)" }}>{value}</div>
    </div>
  );
}

function Today({ meta }) {
  const T = useT();
  const P = usePlace();
  const navigate = useNavigate();
  const month = monthOf(meta.now.date);
  const q = useQuery({
    queryKey: ["tech", "measurements", { month, page: 1 }],
    queryFn: () => api.get(`${API}/measurements`, { params: { month, page: 1 } }).then((r) => r.data),
  });
  const rows = (q.data?.rows || []).filter((r) => r.date === meta.now.date).slice(0, 8);
  return (
    <Card>
      <SectionHead icon={NotebookTabs} title={meta.manager ? T.allReadings : T.mine} />
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Stat icon={CalendarDays} label={T.month} value={meta.stats.month} />
          <Stat icon={Clock4} label={T.today} value={meta.stats.today} />
        </div>
        {q.isLoading ? <SkeletonBlock className="h-24 rounded-xl" /> : rows.length > 0 && (
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 text-xs min-w-0">
                <span className="tabular-nums flex-shrink-0" style={{ color: "var(--text-3)" }}>{r.slot}</span>
                <span className="truncate flex-1" title={P.label(r)} style={{ color: "var(--text-1)" }}>{P.label(r)}</span>
                <span className="tabular-nums flex-shrink-0" style={{ color: "var(--text-2)" }}>{fmtTemp(r.actual)}</span>
                <StateChip state={r.state} />
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" className="w-full" onClick={() => navigate("/technologists/journal")}>{T.toJournal}</Button>
      </div>
    </Card>
  );
}

export default function TechEntry() {
  const { t } = useLang();
  const toast = useToast();
  const meta = useTechMeta();
  const std = useStandards();
  let body;
  if (meta.isLoading || std.isLoading) {
    body = (
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
        <SkeletonBlock className="h-[560px] rounded-2xl" />
        <SkeletonBlock className="h-64 rounded-2xl" />
      </div>
    );
  } else if (meta.isError || std.isError) {
    body = <LoadFailed onRetry={() => { meta.refetch(); std.refetch(); }} />;
  } else {
    body = (
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <EntryForm meta={meta.data} standards={std.data} toast={toast} />
        <Today meta={meta.data} />
      </div>
    );
  }
  return (
    <Layout title={t("nav.techEntry")}>
      {body}
      {toast.node}
    </Layout>
  );
}
