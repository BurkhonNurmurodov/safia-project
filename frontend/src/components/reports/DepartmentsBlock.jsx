// «Xodimlar soni — bo'limlar bo'yicha» — the workforce movement with a column
// per Verifix department and their total (the operator, 2026-12-23: «We have
// to have columns to be a bit specific»). It sits under the Workforce table
// and counts EVERYBODY of a department, where that table counts only the cells
// in the KPI, and it is always the whole company, whatever the page's plant,
// shift and brigadir filters — the line under it says both, or the two totals
// read as an error.
//
// The columns are the departments, so the months share the table through a
// toggle, the picked month first. The figure's name stays in view while the
// departments scroll sideways.
import { useState } from "react";
import TableCard, { Th } from "../ui/DataTable";
import SegmentedToggle from "../ui/SegmentedToggle";
import { fill, fmtCell, monthLabel, rowLabel, useRT } from "./reportsUtil";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";

const PIN = "sticky left-0";

export default function DepartmentsBlock({ block, caption }) {
  const T = useRT();
  const { t } = useLang();
  const { tx } = useTranslit();
  const [picked, setPicked] = useState(null);
  const months = block.months || [];
  const m = months.find((x) => x.ym === picked) || months[months.length - 1];

  if (!m) return null;
  const cols = [...block.cols.map((c) => ({ key: c.key, name: tx(c.name) })),
                { key: "total", name: T.depTotal, total: true }];
  return (
    <TableCard title={caption} maxHeight="none"
      right={months.length > 1 ? (
        <SegmentedToggle size="sm" value={m.ym} onChange={setPicked}
          options={months.map((x) => ({ value: x.ym, label: monthLabel(x.ym, t) }))} />
      ) : undefined}
      footer={
        <p className="text-[11px] leading-snug" style={{ color: "var(--text-3)" }}>
          {T.depNote} {T.depWhole}
          {m.unplaced > 0 && <> {fill(T.depUnplaced, { n: m.unplaced })}</>}
        </p>
      }>
      <thead>
        <tr>
          <Th label={T.caps.figure} cls={`${PIN} z-20 min-w-[150px]`} />
          {cols.map((c) => (
            <Th key={c.key} align="right" cls="align-bottom"
              label={<span className="block w-[88px] whitespace-normal leading-tight"
                style={c.total ? { color: "var(--text-1)" } : undefined}>{c.name}</span>} />
          ))}
        </tr>
      </thead>
      <tbody>
        {m.rows.map((r) => (
          <tr key={r.key}>
            <td className={`${PIN} z-[1] px-3 py-2`}
              style={{ background: "var(--bg-card)", color: "var(--text-1)", fontWeight: r.bold ? 600 : 500 }}>
              {rowLabel(r, T, t)}
            </td>
            {r.values.map((v, i) => (
              <td key={cols[i].key} className="px-3 py-2 text-right tabular-nums"
                style={{
                  color: v == null ? "var(--text-4)" : "var(--text-1)",
                  fontWeight: r.bold || cols[i].total ? 600 : 400,
                  background: cols[i].total ? "var(--bg-inner)" : undefined,
                }}>
                {fmtCell(v, r.fmt)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </TableCard>
  );
}
