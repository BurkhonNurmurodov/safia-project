/**
 * «Kamera standartlari» (/technologists/standards) — each camera's standard,
 * the temperature its readings are judged against. A standard is copied onto
 * a reading when it is saved, so changing one never re-judges the past. Anyone
 * holding the page gives a camera its FIRST standard; changing or removing one
 * is a manager's. Below it, the cameras the journal holds with no standard.
 * docs/technologists.md.
 */
import { useMemo, useState } from "react";
import { Pencil, Plus, Snowflake, ThermometerSnowflake, Trash2 } from "lucide-react";
import Layout from "../../components/layout/Layout";
import ActionMenu from "../../components/ui/ActionMenu";
import Button from "../../components/ui/Button";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import SearchInput from "../../components/ui/SearchInput";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { LoadFailed, StandardModal, usePlaceSections } from "./techShared";
import {
  API, errorText, fill, fmtStamp, fmtTemp, NO_FILTERS, placeKey, usePlace, useStandards, useT, useTechRefresh,
} from "./techUtil";


export default function TechStandards() {
  const T = useT();
  const { t } = useLang();
  const P = usePlace();
  const { tl } = useTranslit();
  const toast = useToast();
  const refresh = useTechRefresh();
  const q = useStandards();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // {place?, existing?}
  const [gone, setGone] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const manager = !!q.data?.manager;
  const sections = usePlaceSections({ filters, setFilters, places: q.data?.places });

  const keep = (p) => Object.entries(filters).every(([k, v]) => !v || p[k] === v)
    && (!search.trim() || P.label(p).toLowerCase().includes(search.trim().toLowerCase()));
  const standards = useMemo(() => (q.data?.standards || []).filter(keep), [q.data, filters, search, P]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = useMemo(() => {
    const have = new Set((q.data?.standards || []).map(placeKey));
    return (q.data?.places || []).filter((p) => !have.has(placeKey(p))).filter(keep);
  }, [q.data, filters, search, P]); // eslint-disable-line react-hooks/exhaustive-deps

  const drop = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.delete(`${API}/standards/${gone.id}`);
      setGone(null);
      refresh();
      toast.success(T.deleted);
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };

  const skeleton = Array.from({ length: 5 }).map((_, i) => (
    <tr key={i}>{Array.from({ length: 5 }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-20" /></td>)}</tr>
  ));

  return (
    <Layout title={t("nav.techStandards")}>
      {q.isError ? <LoadFailed onRetry={q.refetch} /> : (
        <div className="space-y-3">
          <TableCard icon={ThermometerSnowflake} title={T.stdTitle}
            subtitle={manager ? undefined : T.stdOnlyNew} headSize={manager ? "sm" : "lg"}
            right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{standards.length}</span>}
            maxHeight="60vh"
            toolbar={<>
              <FilterPanel sections={sections} />
              <SearchInput value={search} onChange={setSearch} placeholder={T.camera} className="w-full sm:w-64" />
              <Button size="lg" className="ml-auto" icon={<Plus size={15} />} onClick={() => setEditing({})}>{T.stdAdd}</Button>
            </>}>
            <thead>
              <tr>
                <Th label={T.camera} /><Th label={T.stdValue} align="right" /><Th label={T.stdBy} /><Th label={T.stdAt} /><Th label="" />
              </tr>
            </thead>
            <tbody>
              {q.isLoading ? skeleton : standards.length ? standards.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 max-w-[360px] truncate" title={P.label(s)}>{P.label(s)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmtTemp(s.value)} °C</td>
                  <td className="px-3 py-2 max-w-[200px] truncate">{tl(s.updated_by) || "—"}</td>
                  <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>{fmtStamp(s.updated_at)}</td>
                  <td className="px-1 py-1 w-12">
                    {manager ? (
                      <ActionMenu label={P.label(s)} items={[
                        { key: "edit", label: T.stdEdit, icon: Pencil, onSelect: () => setEditing({ place: s, existing: s }) },
                        { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: () => { setErr(""); setGone(s); } },
                      ]} />
                    ) : <span className="block w-8 h-8" />}
                  </td>
                </tr>
              )) : <EmptyRow colSpan={5}><span className="text-sm" style={{ color: "var(--text-3)" }}>{T.stdNoneYet}</span></EmptyRow>}
            </tbody>
          </TableCard>
          {missing.length > 0 && (
            <TableCard icon={Snowflake} title={T.stdMissing} subtitle={T.stdMissingHint} headSize="lg"
              right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{missing.length}</span>}
              maxHeight="40vh">
              <tbody>
                {missing.map((p) => (
                  <tr key={placeKey(p)}>
                    <td className="px-3 py-2 max-w-[420px] truncate" title={P.label(p)}>{P.label(p)}</td>
                    <td className="px-3 py-1.5 w-40 text-right">
                      <Button size="sm" tint variant="primary" onClick={() => setEditing({ place: p })}>{T.stdSet}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableCard>
          )}
        </div>
      )}
      {editing && (
        <StandardModal place={editing.place} existing={editing.existing} known={q.data?.places} toast={toast}
          onClose={() => setEditing(null)} />
      )}
      {gone && (
        <ConfirmDialog tone="danger" title={T.stdDelTitle} confirmLabel={T.del} loading={busy} error={err}
          message={fill(T.stdDelMsg, { place: P.label(gone) })} onCancel={() => setGone(null)} onConfirm={drop} />
      )}
      {toast.node}
    </Layout>
  );
}
