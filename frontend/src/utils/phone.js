/**
 * A phone number stored as its digits («Texnologlar biriktiruvi» keeps a
 * technologist's that way — `tech_cells.clean_phone`), as a reader sees it and
 * as a `tel:` link dials it. Nine digits are an Uzbek national number:
 * «909199682» → «+998 90 919 96 82». Anything else keeps its digits behind «+».
 */
const digits = (v) => String(v ?? "").replace(/\D/g, "");

export function phoneText(v) {
  const s = digits(v);
  if (!s) return "";
  if (s.length === 9) return `+998 ${s.slice(0, 2)} ${s.slice(2, 5)} ${s.slice(5, 7)} ${s.slice(7)}`;
  return `+${s}`;
}

export function phoneHref(v) {
  const s = digits(v);
  if (!s) return null;
  return `tel:+${s.length === 9 ? `998${s}` : s}`;
}
