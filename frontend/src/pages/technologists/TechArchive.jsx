/**
 * «Arxiv» (/technologists/archive) — every month the journal holds, newest
 * first: how many readings, cameras, readings off their standard, problems not
 * closed, readings with photos. A month opens its journal or its report.
 * docs/technologists.md.
 */
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Archive, FileSpreadsheet, NotebookTabs } from "lucide-react";
import Layout from "../../components/layout/Layout";
import ActionMenu from "../../components/ui/ActionMenu";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useLang } from "../../context/LangContext";
import api from "../../utils/api";
import { LoadFailed } from "./techShared";
import { API, HUE, monthLabel, useT } from "./techUtil";

export default function TechArchive() {
  const T = useT();
  const { t } = useLang();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ["tech", "periods"],
    queryFn: () => api.get(`${API}/periods`).then((r) => r.data.periods),
  });
  const rows = q.data || [];
  const open = (m) => navigate(`/technologists/journal?month=${m}`);
  const num = (n, hue) => <span className="tabular-nums" style={{ color: n && hue ? `color-mix(in srgb, ${hue} 75%, var(--text-1))` : n ? "var(--text-1)" : "var(--text-4)" }}>{n}</span>;
  let tbody;
  if (q.isLoading) {
    tbody = Array.from({ length: 4 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: 7 }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-16" /></td>)}</tr>
    ));
  } else if (!rows.length) {
    tbody = <EmptyRow colSpan={7}><span className="text-sm" style={{ color: "var(--text-3)" }}>{T.arcNone}</span></EmptyRow>;
  } else {
    tbody = rows.map((p) => (
      <tr key={p.month} className="cursor-pointer" onClick={() => open(p.month)}>
        <td className="px-3 py-2 font-semibold">{monthLabel(t, p.month)}</td>
        <td className="px-3 py-2 text-right">{num(p.count)}</td>
        <td className="px-3 py-2 text-right">{num(p.cameras)}</td>
        <td className="px-3 py-2 text-right">{num(p.off, HUE.red)}</td>
        <td className="px-3 py-2 text-right">{num(p.open, HUE.yellow)}</td>
        <td className="px-3 py-2 text-right">{num(p.with_files)}</td>
        <td className="px-1 py-1 w-12" onClick={(e) => e.stopPropagation()}>
          <ActionMenu label={monthLabel(t, p.month)} items={[
            { key: "journal", label: t("nav.techJournal"), icon: NotebookTabs, onSelect: () => open(p.month) },
            { key: "report", label: T.report, icon: FileSpreadsheet, onSelect: () => navigate(`/technologists/report?month=${p.month}`) },
          ]} />
        </td>
      </tr>
    ));
  }
  return (
    <Layout title={t("nav.techArchive")}>
      {q.isError ? <LoadFailed onRetry={q.refetch} /> : (
        <TableCard icon={Archive} title={t("nav.techArchive")} maxHeight="70vh">
          <thead>
            <tr>
              <Th label={T.arcMonth} /><Th label={T.arcCount} align="right" /><Th label={T.arcCams} align="right" />
              <Th label={T.arcOff} align="right" /><Th label={T.arcOpen} align="right" /><Th label={T.arcFiles} align="right" />
              <Th label="" />
            </tr>
          </thead>
          <tbody>{tbody}</tbody>
        </TableCard>
      )}
    </Layout>
  );
}
