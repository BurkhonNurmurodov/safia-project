import { useMemo } from "react";
import { Armchair, UserRoundCheck } from "lucide-react";
import TableCard, { Th, EmptyRow, SectionHead } from "../ui/DataTable";
import CellLink from "../ui/CellLink";
import { PersonLink } from "../people/peopleUtil";
import { useTranslit } from "../../utils/transliterate";
import { fold } from "./search";
import { fill } from "../../pages/attestationText";

/**
 * «Zaxira» — who could step up. Each cell with the konditers ready to lead
 * it (the cells with nobody ready first, then the ones nobody was tested in),
 * and whether its leader is ready to be a brigadir; above it, per brigadir,
 * the leaders ready to take a unit. A row opens «Tayyorlik» on that cell.
 */
export default function Bench({ B, T, q, onCell }) {
  const { tl } = useTranslit();
  const units = (B.units_bench || []).filter((u) => u.ready.length);
  const rows = useMemo(() => {
    const words = fold(q).split(" ").filter(Boolean);
    if (!words.length) return B.bench || [];
    return (B.bench || []).filter((b) => {
      const hay = [b.cell_code, b.leader, b.brigadir, ...b.ready.map((p) => p.name)].map((x) => fold(tl(x || ""))).join(" ");
      return words.every((w) => hay.includes(w));
    });
  }, [B.bench, q, tl]);

  const names = (list) => {
    if (!list.length) return <span style={{ color: "var(--status-warn)" }}>{T.nobody}</span>;
    const head = list.slice(0, 2);
    return (
      <span className="inline-flex items-center gap-1 min-w-0">
        {head.map((p, i) => (
          <span key={p.key} className="truncate">
            <PersonLink employeeId={p.employee_id} name={p.name}>{tl(p.name)}</PersonLink>{i < head.length - 1 ? "," : ""}
          </span>
        ))}
        {list.length > 2 && <span className="flex-shrink-0" style={{ color: "var(--text-3)" }}>{fill(T.more, { n: list.length - 2 })}</span>}
      </span>
    );
  };
  const leaderReady = (v) => (v === true
    ? <span style={{ color: "var(--status-ok)" }}>{T.yes}</span>
    : v === false ? <span style={{ color: "var(--text-2)" }}>{T.notYet}</span>
      : <span style={{ color: "var(--text-4)" }}>{T.notTested}</span>);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={UserRoundCheck} title={T.brigTitle} right={<span className="tabular-nums">{units.reduce((a, u) => a + u.ready.length, 0)}</span>} />
        {units.length ? (
          <ul className="grid sm:grid-cols-2 xl:grid-cols-3">
            {units.map((u) => (
              <li key={u.unit_id} className="px-4 py-2.5 min-w-0" style={{ borderTop: "1px solid var(--border)" }}>
                <div className="text-[11px] truncate" style={{ color: "var(--text-3)" }}>{tl(u.brigadir || "—")}</div>
                <div className="text-sm truncate" style={{ color: "var(--text-1)" }}>{names(u.ready)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-4 py-3 text-sm" style={{ color: "var(--text-3)", borderTop: "1px solid var(--border)" }}>{T.brigNone}</div>
        )}
      </div>

      <TableCard icon={Armchair} title={T.benchTitle} subtitle={T.benchSub} right={<span className="tabular-nums">{rows.length}</span>}
        mobile={(
          <ul>
            {rows.map((b) => (
              <li key={b.cell_id}>
                <button type="button" onClick={() => onCell(b.cell_id)} className="w-full text-left px-4 py-3"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{b.cell_code}</span>
                    <span className="text-xs truncate" style={{ color: "var(--text-3)" }}>{b.leader ? tl(b.leader) : "—"}</span>
                  </div>
                  <div className="mt-1 text-xs truncate" style={{ color: "var(--text-2)" }}>
                    {T.col.ready}: {b.ready.length ? b.ready.map((p) => tl(p.name)).join(", ") : <span style={{ color: "var(--status-warn)" }}>{T.nobody}</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}>
        <thead>
          <tr>
            <Th label={T.col.cell} />
            <Th label={T.col.leader} />
            <Th label={T.col.unit} />
            <Th label={T.col.tested} align="right" />
            <Th label={T.col.passed} align="right" />
            <Th label={T.col.ready} />
            <Th label={T.col.leaderReady} />
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.cell_id} className="cursor-pointer" onClick={() => onCell(b.cell_id)}>
              <td className="px-3 py-2 tabular-nums font-semibold"><CellLink id={b.cell_id}>{b.cell_code}</CellLink></td>
              <td className="px-3 py-2 max-w-[200px] truncate">{b.leader ? tl(b.leader) : <span style={{ color: "var(--text-4)" }}>—</span>}</td>
              <td className="px-3 py-2 max-w-[180px] truncate" style={{ color: "var(--text-2)" }}>{b.brigadir ? tl(b.brigadir) : "—"}</td>
              <td className="px-3 py-2 text-right tabular-nums">{b.tested || <span style={{ color: "var(--text-4)" }}>0</span>}</td>
              <td className="px-3 py-2 text-right tabular-nums">{b.tested ? b.passed : "—"}</td>
              <td className="px-3 py-2 max-w-[320px]">{b.tested ? names(b.ready) : <span style={{ color: "var(--text-4)" }}>{T.notTested}</span>}</td>
              <td className="px-3 py-2">{b.leader ? leaderReady(b.leader_ready) : <span style={{ color: "var(--text-4)" }}>—</span>}</td>
            </tr>
          ))}
          {!rows.length && (
            <EmptyRow colSpan={7}><div className="text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</div></EmptyRow>
          )}
        </tbody>
      </TableCard>
    </div>
  );
}
