// «Nuqsonlar» (/defects) — what the sheet, «Ro'yxat» and «Tahlil» share.
import { CATEGORY_COLORS } from "../../utils/chartPalette";

// One hue per defect, everywhere it appears — by its code, so D03 wears the
// same colour in every cell, every week, on every tab of the page.
export const hueOf = (code) =>
  CATEGORY_COLORS[(Math.max(1, parseInt(String(code).slice(1), 10) || 1) - 1) % CATEGORY_COLORS.length];

// The brak % metric — one metric, one hue, on every tab (the sheet's month line too).
export const RATE_HUE = "#6366f1";

// A defect's code in its own hue, the chip its row on the sheet wears.
export function DefectCode({ code }) {
  const hue = hueOf(code);
  return (
    <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
      style={{ color: hue, background: `${hue}1f` }}>{code}</span>
  );
}

// «28.11» inside the current year, «28.11.25» outside it.
export const fmtDay = (iso, thisYear) => {
  if (!iso) return "";
  const dm = `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  return iso.slice(0, 4) === thisYear ? dm : `${dm}.${iso.slice(2, 4)}`;
};

// The Monday of an ISO day, as an ISO day (never through UTC).
export const mondayOf = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};
