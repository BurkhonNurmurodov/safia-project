import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Package, SearchX, AlertTriangle } from "lucide-react";
import Layout from "../components/layout/Layout";
import ErrorScreen from "../components/ui/ErrorScreen";
import CellLink from "../components/ui/CellLink";
import GroupBadge from "../components/ui/GroupBadge";
import { SplitBar, SplitLegend } from "../components/ui/Meter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import PersonTile from "../components/people/PersonTile";
import { useFactory, factoryName } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { fill } from "../components/plan/planUtil";
import api from "../utils/api";

// One SKU (/skus/view?k=…, 2026-12-02; backend GET /api/skus/item). Concept:
// the SKU, then one card per cell that makes it — the cell, its «Egasi» and
// brigadir as the /cells/:id people tiles, and the time it takes there; where
// it takes several operations, one bar splits that time between them. The key
// rides in the query: a code-less SKU is «~name», and names carry «/».

const CARD = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const LABEL = "text-[11px] font-semibold uppercase tracking-wider";
const SKU_HUE = "#f97316";
// One hue per operation of a place — never red / green / yellow (a status) or
// the SKU's own orange.
const OP_HUES = ["#3b82f6", "#a855f7", "#14b8a6", "#ec4899", "#6366f1", "#06b6d4", "#84cc16", "#d946ef"];

const num = (v) => +Number(v).toFixed(2);

function CodeChip({ children, title }) {
  return (
    <span title={title} className="font-mono text-xs px-2 py-0.5 rounded-md whitespace-nowrap"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
      {children}
    </span>
  );
}

function Place({ p, t, tl, tx, lang, factories }) {
  const labors = p.lines.map((l) => l.labor).filter((v) => v != null);
  const total = labors.length ? num(labors.reduce((a, b) => a + b, 0)) : null;
  const plant = factories.find((f) => f.id === p.unit.factory_id);
  const where = [plant && factoryName(plant, lang), p.unit.shift && `${t("filter.shift")} ${p.unit.shift}`].filter(Boolean).join(" · ");
  const ops = p.lines.map((l, i) => ({
    key: l.id, label: l.op ? tx(l.op) : `#${i + 1}`, value: l.labor || 0,
    text: l.labor != null ? fill(t("skus.sec"), { n: num(l.labor) }) : "—", color: OP_HUES[i % OP_HUES.length],
  }));
  return (
    <div className="rounded-2xl p-5" style={CARD}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {p.cell ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[22px] font-semibold leading-none" style={{ color: "var(--text-1)" }}>
                <CellLink id={p.cell.id}>{p.cell.code}</CellLink>
              </span>
              <GroupBadge group={p.cell.group} />
              {p.wc && <CodeChip title={t("production.col.wc")}>{p.wc}</CodeChip>}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold leading-none" style={{ color: "var(--status-warn)" }}>{t("skus.noCellTitle")}</span>
              {p.wc && <CodeChip>{p.wc}</CodeChip>}
            </div>
          )}
          {where && <div className="mt-2 text-[13px]" style={{ color: "var(--text-3)" }}>{where}</div>}
        </div>
        <div className="text-right flex-shrink-0">
          <div className={LABEL} style={{ color: "var(--text-3)" }} title={t("production.col.laborHint")}>{t("production.col.labor")}</div>
          <div className="mt-1 text-xl font-semibold tabular-nums leading-none" style={{ color: "var(--text-1)" }}>
            {total != null ? fill(t("skus.sec"), { n: total }) : "—"}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {p.cell && (
          <PersonTile role={t("admin.profiles.colCellOwner")} raw={p.owner} shown={p.owner ? tl(p.owner) : ""}
            profileKey={p.cell.owner_id ? `leader:${p.cell.owner_id}` : undefined}
            code={p.cell.code} empty={t("skus.noOwner")} warn />
        )}
        <PersonTile role={t("admin.profiles.colSupervisor")} raw={p.unit.name} shown={tl(p.unit.name || "")}
          profileKey={p.unit.id ? `supervisor:${p.unit.id}` : undefined}
          empty={t("admin.profiles.cellUnassigned")} warn />
      </div>

      {ops.length > 1 && (
        <div className="mt-4">
          <div className={`${LABEL} mb-2`} style={{ color: "var(--text-3)" }}>{t("production.col.op")}</div>
          <SplitBar parts={ops} height={8} />
          <SplitLegend className="mt-2" parts={ops} />
        </div>
      )}
    </div>
  );
}

export default function SkuDetails() {
  const { t } = useLang();
  const { tl, tx, lang } = useTranslit();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const key = sp.get("k") || "";
  const { factories } = useFactory();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["sku", key],
    queryFn: () => api.get("/api/skus/item", { params: { k: key } }).then((r) => r.data),
    enabled: !!key,
    retry: (n, e) => e?.response?.status !== 404 && n < 2,
  });

  const back = (
    <button onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-[var(--text-2)] hover:text-[var(--text-1)] text-sm mb-5 transition-colors">
      <ArrowLeft size={15} /> {t("profile.back")}
    </button>
  );

  if (!key || isError) {
    const gone = !key || error?.response?.status === 404;
    return (
      <Layout title={t("nav.skus")}>
        <ErrorScreen
          inline
          tone={gone ? "neutral" : "danger"}
          icon={gone ? SearchX : AlertTriangle}
          code={gone ? "404" : undefined}
          title={gone ? t("skus.notFound") : t("error.title")}
          message={gone ? t("skus.notFoundMsg") : (error?.response?.data?.detail || t("error.reload"))}
          action={gone
            ? { label: t("nav.skus"), onClick: () => navigate("/skus") }
            : { label: t("error.reload"), onClick: () => refetch() }}
        />
      </Layout>
    );
  }

  if (isPending) {
    return (
      <Layout title={t("nav.skus")}>
        <div className="mx-auto w-full max-w-4xl">
          {back}
          <div className="space-y-4">
            <SkeletonBlock className="h-[104px] w-full rounded-2xl" />
            <SkeletonBlock className="h-[220px] w-full rounded-2xl" />
          </div>
        </div>
      </Layout>
    );
  }

  const name = tx(data.name);
  const cells = new Set(data.places.filter((p) => p.cell).map((p) => p.cell.id)).size;
  const units = new Set(data.places.map((p) => p.unit.id)).size;
  const uom = data.uom && t(`production.uom.${data.uom}`) !== `production.uom.${data.uom}` ? t(`production.uom.${data.uom}`) : data.uom;

  return (
    <Layout title={name}>
      <div className="mx-auto w-full max-w-4xl">
        {back}
        <div className="space-y-4">
          <div className="rounded-2xl p-5 flex items-start gap-4" style={CARD}>
            <span aria-hidden="true" className="w-12 h-12 rounded-2xl grid place-items-center flex-shrink-0"
                  style={{ background: `${SKU_HUE}1f`, color: SKU_HUE }}>
              <Package size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] sm:text-2xl font-semibold leading-tight break-words" style={{ color: "var(--text-1)" }}>{name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]" style={{ color: "var(--text-3)" }}>
                {data.sap ? <CodeChip>{data.sap}</CodeChip> : <span>{t("skus.codeless")}</span>}
                {uom && <span>{uom}</span>}
                <span>{fill(t("skus.kpiSub"), { cells, units })}</span>
              </div>
            </div>
          </div>
          {data.places.map((p) => (
            <Place key={p.cell ? `c${p.cell.id}` : `u${p.unit.id}:${p.wc}`} p={p} t={t} tl={tl} tx={tx} lang={lang} factories={factories} />
          ))}
        </div>
      </div>
    </Layout>
  );
}
