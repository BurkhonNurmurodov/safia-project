// «Uskunalar» · «Tarix» — how one history row is READ. Shared by the page's
// history view (EquipmentHistory.jsx) and the machine's window (its «Tarix»
// tab, EquipmentMachineHistory.jsx): a change says `field: old → new` under the
// register's OWN column labels, a picked person by their name.
import { Plus, Pencil, Trash2 } from "lucide-react";

export const WHEN = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const KINDS = ["created", "updated", "deleted"];
export const KIND_ICON = { created: Plus, updated: Pencil, deleted: Trash2 };
export const KIND_LABEL = { created: "hCreated", updated: "hUpdated", deleted: "hDeleted" };
// A stored field → the register table's own column label (the T key).
const FIELD_LABEL = {
  name_real: "colReal", name_doc: "colDoc", serial: "colSerial", status: "colStatus", inv_code: "colInv",
  department: "colDept", brigadir: "colBrig", leader: "colLeader", cell_code: "colCell",
  responsible: "colResp1", responsible_id: "colResp1", responsible2: "colResp2", responsible2_id: "colResp2",
  times1: "hTimes1", times2: "hTimes2",
};
const PERSON = new Set(["responsible", "responsible2", "brigadir", "leader"]);
const IDS = { responsible_id: "responsible", responsible2_id: "responsible2" };

// The row's changes as the reader reads them: a person's id beside their name
// is said once (by the name); an id alone is said by the directory's name.
export function readChanges(changes, names, T, tl, tx) {
  const fields = new Set(changes.map((c) => c.f));
  const val = (f, v) => {
    if (v == null || String(v).trim() === "") return "—";
    if (IDS[f]) return names?.[v] ? tl(names[v]) : `#${v}`;
    if (f === "status") return String(v).toUpperCase();
    if (PERSON.has(f)) return tl(String(v));
    return tx(String(v));
  };
  return changes
    .filter((c) => !(IDS[c.f] && fields.has(IDS[c.f])))
    .map((c) => ({ label: T[FIELD_LABEL[c.f]] || c.f, old: val(c.f, c.old), new: val(c.f, c.new) }));
}

// a job (the one-shot fills) writes the actor "system" — said in the reader's words, no avatar
export const isSystem = (r) => !r.actor || r.actor === "system" || r.actor_role === "system";
// the actor's role in the reader's language; nothing where the platform has no word for it
export const roleOf = (r, t) => {
  if (isSystem(r) || !r.actor_role) return "";
  const k = `roles.${r.actor_role}`;
  const s = t(k);
  return s && s !== k ? s : "";
};
