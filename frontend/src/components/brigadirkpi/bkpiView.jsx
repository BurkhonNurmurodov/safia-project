// What the leaders' podium (`kpi/BoardHero` BoardPodium) shows of a
// «Brigadirlar KPI» row: the brigadir's face and name, their shift (or that
// Verifix brought them), the result in percent, and each counted criterion's
// verdict where the leaders' card has its score meters.
import { fill } from "../../pages/brigadirsKpiText";
import { BrigAvatar, GateCell } from "./BkpiHero";

export function brigadirView({ live, T, tl, photoVers }) {
  const name = (x) => (x.name ? tl(x.name) : "—");
  const sub = (x) => (x.kind === "verifix" ? T.srcVerifix : x.shift ? fill(T.shiftN, { n: x.shift }) : "—");
  return {
    name,
    avatar: (x, size) => <BrigAvatar row={x} tl={tl} photoVers={photoVers} size={size} />,
    sub,
    ariaSub: sub,
    total: (x) => x.pct ?? 0,
    totalText: (x) => String(x.pct ?? 0),
    unit: "%",
    ariaTotal: (x) => `${x.pct ?? 0}%`,
    lines: (x) => live.map((k) => ({ key: k, label: T.tabs[k], node: <GateCell row={x} k={k} live={live} T={T} size="sm" /> })),
  };
}
