// «Brigadirlar reytingi» — the scoring rule, edited (2026-12-08, the operator:
// «I should be able to give point out of 5 for each one of the metrics like it
// is in KPI»). A row per scored statistic: its WEIGHT (a share of the total in
// percent — the ten add up to 100) and the four EDGES a figure must pass for
// 5 · 4 · 3 · 2 points; anything short of the last edge scores 1. A percent
// earns a score strictly ABOVE its edge, Ojidaniya (minutes — fewer is better)
// AT OR BELOW it — the sign stands inside each field.
//
// The server holds the rule and validates it whole (services/brigadir_rule.py);
// the checks here are the same ones, said beside the field before the request
// is made. Nothing is stored until «Saqlash». The page's admins only — the
// page opens this for nobody else and the server refuses anybody else.
import { useMemo, useState } from "react";
import { SlidersHorizontal, RotateCcw } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import api from "../../utils/api";
import { fmtNum } from "../../utils/brigadirScore";

const num = (text) => {
  const s = String(text ?? "").trim().replace(",", ".");
  return s === "" ? NaN : Number(s);
};
const toDraft = (rule, keys) => Object.fromEntries(keys.map((k) => [k, {
  weight: fmtNum(rule[k].weight), edges: rule[k].edges.map((e) => fmtNum(e)),
}]));
const same = (a, b, keys) => keys.every((k) => a[k].weight === b[k].weight && a[k].edges.every((e, i) => e === b[k].edges[i]));

/* One number, in the house control skin at the toolbar's 38px. `sign` is the
 * comparison the field stands for («>» or «≤»); `caption` names the field on
 * a phone, where the column heads are not drawn. 16px text below md, so iOS
 * never zooms the sheet. */
function Num({ value, onChange, invalid, sign, label, caption }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="md:hidden text-[10px] font-semibold uppercase tracking-wide truncate" style={{ color: "var(--text-3)" }}>{caption}</span>
      <span className="flex items-center gap-1 rounded-xl px-2.5 h-[38px] focus-within:ring-2 focus-within:ring-[var(--brand-ring)]"
        style={{ background: "var(--bg-inner)", border: `1px solid ${invalid ? "var(--status-bad)" : "var(--border)"}` }}>
        {sign && <span aria-hidden="true" className="text-xs flex-shrink-0" style={{ color: "var(--text-3)" }}>{sign}</span>}
        <input type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done"
          value={value} onChange={(e) => onChange(e.target.value)}
          aria-label={label} aria-invalid={invalid || undefined}
          className="w-full min-w-0 bg-transparent outline-none text-right tabular-nums text-base md:text-sm"
          style={{ color: "var(--text-1)" }} />
      </span>
    </label>
  );
}

const GRID = "grid grid-cols-4 md:grid-cols-[minmax(0,1fr)_92px_repeat(4,84px)] gap-x-2 gap-y-1.5 items-end md:items-center";

export default function BoardRuleModal({ data, metrics, t, onClose, onSaved }) {
  const keys = useMemo(() => metrics.map((m) => m.key), [metrics]);
  const scores = data.scores || [5, 4, 3, 2];
  const start = useMemo(() => toDraft(data.rule, keys), [data.rule, keys]);
  const [draft, setDraft] = useState(start);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState("");

  const setWeight = (k, v) => setDraft((d) => ({ ...d, [k]: { ...d[k], weight: v } }));
  const setEdge = (k, i, v) => setDraft((d) => ({ ...d, [k]: { ...d[k], edges: d[k].edges.map((e, j) => (j === i ? v : e)) } }));

  // The server's own checks (brigadir_rule.clean), field by field: which
  // fields are wrong, and the first thing to say about them.
  const check = useMemo(() => {
    const bad = {};
    let message = "";
    const say = (m) => { if (!message) message = m; };
    let sum = 0;
    for (const m of metrics) {
      const d = draft[m.key];
      const w = num(d.weight);
      const row = { weight: false, edges: d.edges.map(() => false) };
      if (!Number.isFinite(w) || w < 0 || w > 100) { row.weight = true; say(t("leaderboard.rule.errNumber")); }
      else sum += w;
      const top = m.lower ? 1440 : 1000;
      const es = d.edges.map(num);
      es.forEach((e, i) => {
        if (!Number.isFinite(e) || e < 0 || e > top) { row.edges[i] = true; say(t("leaderboard.rule.errNumber")); }
      });
      if (!row.edges.some(Boolean)) {
        // 5 is the hardest to reach: the highest percent, the fewest minutes.
        es.forEach((e, i) => {
          if (i > 0 && (m.lower ? e <= es[i - 1] : e >= es[i - 1])) {
            row.edges[i] = true;
            say(`${m.name}: ${t("leaderboard.rule.errOrder")}`);
          }
        });
      }
      bad[m.key] = row;
    }
    sum = Math.round(sum * 100) / 100;
    const anyBad = Object.values(bad).some((r) => r.weight || r.edges.some(Boolean));
    const sumBad = !Object.values(bad).some((r) => r.weight) && Math.abs(sum - 100) > 0.01;
    return { bad, sum, sumBad, message, ok: !anyBad && !sumBad };
  }, [draft, metrics, t]);

  const dirty = !same(draft, start, keys);
  const isDefault = same(draft, toDraft(data.default, keys), keys);

  async function save() {
    if (!check.ok || saving) return;
    setSaving(true);
    setFailed("");
    try {
      const rule = Object.fromEntries(metrics.map((m) => [m.key, {
        weight: num(draft[m.key].weight), edges: draft[m.key].edges.map(num),
      }]));
      const res = await api.put("/api/leaderboard/rule", { rule });
      onSaved(res.data);
    } catch (e) {
      const d = e?.response?.data;
      const said = d?.detail?.message || (typeof d?.detail === "string" ? d.detail : "");
      setFailed(said ? `${t("leaderboard.rule.saveFailed")}: ${said}` : t("leaderboard.rule.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const note = failed || (check.sumBad ? t("leaderboard.rule.sumBad") : check.message);
  return (
    <Modal open onClose={onClose} title={t("leaderboard.rule.title")} subtitle={t("leaderboard.rule.subtitle")}
      maxWidth="max-w-3xl" dirty={dirty} dismissable={!saving}
      icon={<SlidersHorizontal size={18} style={{ color: "var(--brand-text)" }} />}
      bodyClassName="px-5 py-4 space-y-3"
      footer={<>
        <Button variant="ghost" icon={<RotateCcw size={14} />} disabled={isDefault || saving}
          onClick={() => { setFailed(""); setDraft(toDraft(data.default, keys)); }}>{t("leaderboard.rule.reset")}</Button>
        <Button variant="secondary" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        <Button variant="primary" onClick={save} loading={saving} disabled={!check.ok || !dirty}>{t("common.save")}</Button>
      </>}>
      <p className="text-xs leading-relaxed" style={{ color: "var(--text-2)" }}>{t("leaderboard.rule.how")}</p>

      <div>
        {/* the column heads — md and up; a phone names each field above it */}
        <div className={`${GRID} max-md:hidden pb-1.5 text-[11px] font-semibold uppercase tracking-wide`} style={{ color: "var(--text-3)" }}>
          <span>{t("leaderboard.rule.metric")}</span>
          <span className="text-right">{t("leaderboard.rule.weight")}</span>
          {scores.map((sc) => <span key={sc} className="text-right">{t("leaderboard.rule.scoreN").replace("{n}", sc)}</span>)}
        </div>
        {metrics.map((m) => {
          const d = draft[m.key], bad = check.bad[m.key];
          return (
            <div key={m.key} className={`${GRID} py-2`} style={{ borderTop: "1px solid var(--border)" }}>
              <span className="col-span-3 md:col-span-1 inline-flex items-center gap-2 min-w-0 max-md:self-center text-sm font-medium" style={{ color: "var(--text-1)" }}>
                <span className="rounded-full flex-shrink-0" style={{ width: 8, height: 8, background: m.hue }} />
                <span className="truncate">{m.name}</span>
                {m.lower && <span className="text-xs font-normal flex-shrink-0" style={{ color: "var(--text-3)" }}>· {t("leaderboard.minUnit")}</span>}
              </span>
              <Num value={d.weight} onChange={(v) => setWeight(m.key, v)} invalid={bad.weight || check.sumBad}
                caption={t("leaderboard.rule.weight")} label={`${m.name} — ${t("leaderboard.rule.weight")}`} />
              {d.edges.map((e, i) => (
                <Num key={scores[i]} value={e} onChange={(v) => setEdge(m.key, i, v)} invalid={bad.edges[i]}
                  sign={m.lower ? "≤" : ">"} caption={t("leaderboard.rule.scoreN").replace("{n}", scores[i])}
                  label={`${m.name} — ${t("leaderboard.rule.scoreN").replace("{n}", scores[i])}`} />
              ))}
            </div>
          );
        })}
      </div>

      {/* the sum of the weights and whatever stops the save — always here, at
          one height, so typing never moves the fields above it; pinned to the
          body's bottom edge, because on a phone the ten blocks scroll and a
          disabled «Saqlash» must never stand without its reason in view */}
      <div className="sticky -bottom-4 -mx-5 -mb-4 px-5 py-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 min-h-[38px] text-xs"
        style={{ background: "var(--bg-card)", borderTop: "1px solid var(--border)" }} role="status" aria-live="polite">
        <span className="font-semibold tabular-nums" style={{ color: check.sumBad ? "var(--status-bad)" : "var(--text-2)" }}>
          {t("leaderboard.rule.sum").replace("{n}", fmtNum(check.sum))}
        </span>
        <span style={{ color: "var(--status-bad)" }}>{note}</span>
      </div>
    </Modal>
  );
}
