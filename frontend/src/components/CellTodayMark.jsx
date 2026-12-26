import { useLang } from "../context/LangContext";

const ON = "#22c55e";
const OFF = "#94a3b8";

/**
 * Does the cell work today — the server's one answer (`services/cell_status.py`):
 * «Ishlayapti» when at least one of its products has a ПЛАН, else «Reja yo'q».
 * `today` = {working, planned}; nothing is drawn without it (an archived cell,
 * an older worker during a swap). `pill` is the tinted form of the cell page's
 * hero and the phone card, the plain dot + word a table row's.
 */
export default function CellTodayMark({ today, pill = false }) {
  const { t } = useLang();
  if (!today) return null;
  const on = !!today.working;
  const color = on ? ON : OFF;
  const tip = on
    ? t("cellStatus.workingTip").replace("{n}", String(today.planned))
    : t("cellStatus.noPlanTip");
  return (
    <span title={tip}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${pill ? "px-2 py-0.5 rounded-full text-[11px] font-semibold" : ""}`}
      style={pill
        ? { background: `${color}1f`, border: `1px solid ${color}40`, color: on ? "var(--status-ok)" : "var(--text-2)" }
        : { color: on ? "var(--text-1)" : "var(--text-3)" }}>
      <span aria-hidden="true" className="w-2 h-2 rounded-full flex-shrink-0"
        style={on ? { background: ON } : { boxShadow: `inset 0 0 0 1.5px ${OFF}` }} />
      {t(on ? "cellStatus.working" : "cellStatus.noPlan")}
    </span>
  );
}
