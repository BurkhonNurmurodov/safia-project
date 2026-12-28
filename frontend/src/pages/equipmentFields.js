// «Uskunalar» — a machine's stored fields, shared by the page (search, export)
// and the machine's window (the one form). The server's twin is
// `routers/equipment.EquipmentIn`; widen both together.
// «Mas'ul shaxs» is the 1-smena person; the 2-smena one and each shift's
// round windows came with «Uskunalar tozaligi»'s shifts (2026-12-09).
export const EMPTY = {
  name_real: "", name_doc: "", serial: "", status: "", inv_code: "", department: "", brigadir: "", leader: "", cell_code: "",
  responsible: "", responsible_id: "", responsible2: "", responsible2_id: "", times1: "", times2: "",
};
export const FIELD_KEYS = Object.keys(EMPTY);
// «Holati» — the sheet's grade letters (`STATUSES` in the router).
export const GRADES = ["a", "b", "c"];
// «Mas'ul yacheyka» may name two cells: «9412, 9423».
export const CODE_SPLIT = /[\s,;/]+/;
