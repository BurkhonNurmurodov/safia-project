/**
 * «Oylik hisobot» (/technologists/report) — one camera's month on one sheet:
 * every day down the side, the six control times across, each reading's
 * sensor / thermometer figures and who took it. docs/technologists.md.
 */
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Printer } from "lucide-react";
import Layout from "../../components/layout/Layout";
import Button from "../../components/ui/Button";
import DayStepper from "../../components/ui/DayStepper";
import EmptyState from "../../components/ui/EmptyState";
import StyledSelect from "../../components/ui/StyledSelect";
import TableCard, { Th } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { isWebSession } from "../../utils/session";
import api from "../../utils/api";
import { Card, LoadFailed } from "./techShared";
import {
  API, fill, fmtDate, fmtStd, fmtTemp, HUE, monthLabel, monthOf, placeKey, STATE_HUE, stdBounds, usePlace, useT, useTechMeta,
} from "./techUtil";

export default function TechReport() {
  const T = useT();
  const { t } = useLang();
  const P = usePlace();
  const { tl } = useTranslit();
  const meta = useTechMeta();
  const today = meta.data?.now?.date;
  const [params] = useSearchParams();
  const [pickedMonth, setMonth] = useState(() => (/^\d{4}-\d{2}$/.test(params.get("month") || "") ? params.get("month") : ""));
  const month = pickedMonth || monthOf(today);
  const [picked, setPicked] = useState("");
  // The month's cameras first (the report without a place answers just those),
  // then the grid of the one picked — the month's first while none is, or
  // while the picked one has no reading this month.
  const list = useQuery({
    queryKey: ["tech", "report", month, ""],
    queryFn: () => api.get(`${API}/report`, { params: { month } }).then((r) => r.data),
    enabled: !!month,
  });
  const places = list.data?.places || [];
  const key = places.some((p) => placeKey(p) === picked) ? picked : placeKey(places[0]);
  const place = places.find((p) => placeKey(p) === key) || null;
  const q = useQuery({
    queryKey: ["tech", "report", month, key],
    queryFn: () => api.get(`${API}/report`, { params: { month, ...place } }).then((r) => r.data),
    enabled: !!month && !!place,
  });
  const options = places.map((p) => ({ value: placeKey(p), label: P.label(p) }));
  const days = q.data?.days;
  const counts = q.data?.counts;

  let body;
  if (meta.isError || list.isError || q.isError) body = <LoadFailed onRetry={() => { meta.refetch(); list.refetch(); q.refetch(); }} />;
  else if (!month || list.isLoading || (place && q.isLoading)) body = <SkeletonBlock className="h-[480px] rounded-2xl" />;
  else if (!places.length) body = <Card><EmptyState title={T.reportNone} message={T.reportHint} showUploadLink={false} icon={FileSpreadsheet} /></Card>;
  else {
    body = (
      <TableCard icon={FileSpreadsheet} headSize="lg"
        title={place ? P.label(place) : T.reportPick}
        subtitle={`${monthLabel(t, month)}${stdBounds(q.data) ? ` · ${fill(T.stdIs, { v: fmtStd(q.data) })}` : ""}`}
        right={counts && (
          <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
            {T.filled}: <b style={{ color: "var(--text-1)" }}>{counts.readings}</b> / {counts.expected}
            {" · "}{T.offCount}: <b style={{ color: counts.off ? HUE.red : "var(--text-1)" }}>{counts.off}</b>
          </span>
        )}
        maxHeight="none" className="tech-report">
        <thead>
          <tr>
            <Th label={T.date} />
            {(q.data?.slots || []).map((s) => <Th key={s} label={s} align="center" />)}
          </tr>
        </thead>
        <tbody>
          {(days || []).map((d) => (
            <tr key={d.date}>
              <td className="px-3 py-1.5 tabular-nums font-medium">{fmtDate(d.date)}</td>
              {d.slots.map((r, i) => (
                <td key={i} className="px-2 py-1.5 text-center tabular-nums"
                  title={r ? `${T.sensor}: ${fmtTemp(r.sensor)} · ${T.actual}: ${fmtTemp(r.actual)} · ${tl(r.person)}` : undefined}
                  style={r?.state === "off" ? { background: `${STATE_HUE.off}14` } : undefined}>
                  {r ? (
                    <span className="inline-flex items-center gap-1.5">
                      <b style={{ color: r.state === "off" ? `color-mix(in srgb, ${HUE.red} 75%, var(--text-1))` : "var(--text-1)" }}>
                        {fmtTemp(r.sensor)} / {fmtTemp(r.actual)}
                      </b>
                      <span className="max-w-[90px] truncate" style={{ color: "var(--text-3)" }}>{tl(String(r.person || "").split(" ")[0])}</span>
                    </span>
                  ) : <span style={{ color: "var(--text-4)" }}>{T.empty}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableCard>
    );
  }

  return (
    <Layout title={t("nav.techReport")}>
      <div className="flex flex-wrap items-center gap-2 mb-3 print:hidden">
        {month && <DayStepper month value={`${month}-01`} max={today} onChange={(d) => setMonth(d.slice(0, 7))} />}
        {places.length > 0 && (
          <StyledSelect value={key} onChange={setPicked} options={options} searchable
            placeholder={T.reportPick} className="w-full sm:w-96" ariaLabel={T.camera} />
        )}
        {isWebSession() && days && (
          <Button size="lg" variant="secondary" className="ml-auto" icon={<Printer size={15} />} onClick={() => window.print()}>{T.print}</Button>
        )}
      </div>
      {body}
    </Layout>
  );
}
