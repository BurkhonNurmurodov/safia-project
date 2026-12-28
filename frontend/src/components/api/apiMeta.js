import { Factory, Wrench } from "lucide-react";
import { CATEGORY_COLORS } from "../../utils/chartPalette";

/**
 * The «API» page's pieces (2026-11-27). Each API wears ONE hue wherever it
 * appears — its endpoints in the page's picker (under its `label`), its
 * endpoints on a token, its label on a profile — so
 * who reads what is seen before it is read. The endpoint list itself comes
 * from the server (`apis` on GET /api/api-tokens, services/api_tokens.APIS).
 */
export const API_META = {
  production: { color: CATEGORY_COLORS[2], icon: Factory, label: "apiAccess.tabProduction", title: "apiAccess.prodApi" },
  equipment:  { color: CATEGORY_COLORS[4], icon: Wrench,  label: "apiAccess.tabEquipment",  title: "apiAccess.eqApi" },
};
export const EP_DESC = {
  cells: "apiAccess.epCells", teams: "apiAccess.epTeams", production: "apiAccess.epProduction",
  attendance: "apiAccess.epAttendance", equipment: "apiAccess.epEquipment",
};
export const metaOf = (key) => API_META[key] || { color: CATEGORY_COLORS[8], label: key, title: key };

/** {endpoint: api} from the server's `apis`. */
export const apiOfMap = (apis) =>
  Object.fromEntries((apis || []).flatMap((a) => a.endpoints.map((e) => [e, a.key])));

