// «Maxsus rollar» — the Profiles page's tab of SPECIAL roles (2026-12-02).
//
// The operator: «new tab called special roles, which shows all profiles who
// are special». A special role is a NAMED set of capabilities («Ishlab
// chiqarish direktori») given to profiles ON TOP of their own role — the
// profile keeps its tab, its role and everything that targets it.
//
// One table: DEPARTMENT → role → the profiles holding it (2026-12-23, the
// operator: «Special roles going to have departments as groups. Their position
// from Verifix is going to be their special role name»). A guest's role is made
// from Verifix (services/vfx_roles.py): nobody types it, names it or puts
// people in it — only its permissions are edited here. The hand-made roles are
// a group of their own under them (an end date, ⋮, «+ Profil qo'shish»), and
// the guests Verifix gives no position close the list, each with why. Cause
// owners («Kutish mas'ullari») are placed the same way since the same day, and
// top-managers since 2026-12-25 — the server's `vfx_roles.ROLES` decides who.
//
// Every group FOLDS, and stands closed at first (2026-12-25, the operator:
// «Departments should be collapsable and at first they should be collapsed») —
// the tab opens as the list of departments, a row's chevron opens its roles
// and people. A search opens every group it found something in.
//
// A person is drawn as on every other tab of the page — their photo, and the
// row opens their profile page (the operator, 2026-12-23). A DEPARTMENT carries
// permissions of its own («Vakolatlar» on its row): whoever holds a position in
// it has them on top of the position's (`depts` in the answer,
// `PUT /admin/special-depts/{key}`).
// Editing a role changes every holder at once; the server keeps the 30 Nov
// rule — a non-admin writes only capabilities they hold (`grantable`, locked
// rows here). Backend: routers/admin.py «Special roles», services/special_roles.py.
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronRight, Lock, Pencil, Plus, ShieldPlus, SquareArrowOutUpRight, Trash2, CalendarClock, UserX, X } from "lucide-react";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { usePersistentState } from "../../hooks/usePersistentState";
import { ROLE_LABEL_KEYS } from "../../config/pages";
import { capName, capHint } from "../../utils/capLabel";
import { searchFold, matchScore } from "../../utils/searchFold";
import TableCard, { Th, EmptyRow } from "../../components/ui/DataTable";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import FormField from "../../components/ui/FormField";
import SearchInput from "../../components/ui/SearchInput";
import StyledSelect from "../../components/ui/StyledSelect";
import DateRangePicker from "../../components/ui/DateRangePicker";
import ActionMenu from "../../components/ui/ActionMenu";
import EmptyState from "../../components/ui/EmptyState";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";

export const SPECIAL_KEY = ["admin-special-roles"];
const LOCALE = { uz: "uz-UZ", uz_cyrl: "uz-Cyrl-UZ", ru: "ru-RU", en: "en-GB" };
const INPUT_STYLE = { background: "var(--input-bg)", border: "1px solid var(--border-md)", color: "var(--text-1)" };

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The special roles answer — shared with the Profiles tab strip's count. */
export function useSpecialRoles(enabled = true) {
  return useQuery({
    queryKey: SPECIAL_KEY,
    queryFn: () => api.get("/admin/special-roles").then((r) => r.data),
    enabled,
    retry: false,
  });
}

/** Profiles holding at least one special role — the tab's count. */
export function specialCount(data) {
  return new Set((data?.roles || []).flatMap((r) => r.members.map((m) => m.profile_key))).size;
}

/** {profile_key: [{id, name, dept?}]} — the special roles each profile holds
 *  NOW (an ended membership is left out). The one made from Verifix comes first
 *  and carries `dept`; beside it a hand-made role counts only where it carries
 *  permissions. The server's twin: `special_roles.names_by_profile`. */
export function specialByProfile(data) {
  const out = {};
  const roles = data?.roles || [];
  for (const r of roles.filter((x) => x.vfx)) {
    for (const m of r.members) (out[m.profile_key] ||= []).push({ id: r.id, name: r.name, dept: r.dept ?? null });
  }
  const placed = new Set(Object.keys(out));
  for (const r of roles.filter((x) => !x.vfx)) {
    const empty = Object.keys(r.caps).length === 0;
    for (const m of r.members) {
      if (!m.ended && !(empty && placed.has(m.profile_key))) (out[m.profile_key] ||= []).push({ id: r.id, name: r.name });
    }
  }
  return out;
}

/** What a profile is CALLED by, of its `specialByProfile` roles — its Verifix
 *  position alone where it has one (`special_roles.called`). */
export function specialCalled(roles) {
  const made = (roles || []).filter((r) => "dept" in r);
  return (made.length ? made : roles || []).map((r) => r.name);
}

/** The chips beside a profile's NAME (2026-12-02) — one outlined chip per
 *  special role it holds, two at most and «+N» for the rest. With `onOpen` a
 *  chip is a button that opens the role on «Maxsus rollar» (clicks never
 *  reach the row under it); without, a plain label (the org chart). Renders
 *  nothing for a profile with none. */
export function SpecialChips({ roles, onOpen, className = "ml-1.5" }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  if (!roles?.length) return null;
  const shown = roles.slice(0, 2);
  const rest = roles.slice(2);
  const label = (r) => `${r.dept ? tx(r.dept) : t("admin.special.tab")}: ${tx(r.name)}`;
  return (
    <span className={`inline-flex items-center gap-1 align-middle max-w-full ${className}`}>
      {shown.map((r) => {
        // A label where nothing opens (the org chart), a button where it does.
        const Tag = onOpen ? "button" : "span";
        return (
          <Tag
            key={r.id} title={label(r)}
            {...(onOpen ? { type: "button", "aria-label": label(r),
              onClick: (e) => { e.stopPropagation(); onOpen(r); } } : {})}
            className="inline-flex items-center gap-1 min-w-0 max-w-[11rem] px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap"
            style={{ border: "1px solid var(--border-md)", color: "var(--brand-text)" }}
          >
            <ShieldPlus size={10} className="flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{tx(r.name)}</span>
          </Tag>
        );
      })}
      {rest.length > 0 && (
        <span className="text-[10px] font-semibold flex-shrink-0" style={{ color: "var(--text-3)" }}
          title={rest.map((r) => tx(r.name)).join(", ")}>
          +{rest.length}
        </span>
      )}
    </span>
  );
}

// The checkbox the Personal grants tab draws, for one capability row.
function Box({ on }) {
  return (
    <span
      className="inline-flex items-center justify-center w-5 h-5 rounded-md border flex-shrink-0"
      style={on ? { background: "var(--brand)", borderColor: "transparent" } : { borderColor: "var(--border-md)" }}
    >
      {on && <Check size={12} color="#fff" aria-hidden="true" />}
    </span>
  );
}

const errText = (e, fallback) => e?.response?.data?.detail || fallback;

// The groups somebody opened, per HISTORY ENTRY: «Ochish» leaves for a profile
// page, and Back must return to the list as it was left — while a fresh visit
// to the tab starts with every group closed. Kept in memory only.
const OPEN_BY_ENTRY = new Map();

export default function SpecialRoles({ focus = null }) {
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, isLoading, isError } = useSpecialRoles();

  const [search, setSearch] = usePersistentState("special_roles_search", "");
  // A chip pressed beside a profile's name opens its role here (`focus` = {name, at}).
  useEffect(() => { if (focus) setSearch(tx(focus.name)); }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editing, setEditing] = useState(null);   // {id?, name, caps} · {kind: "dept", key, name, caps}
  const [adding, setAdding] = useState(null);     // role
  const [dating, setDating] = useState(null);     // {role, member}
  const [removing, setRemoving] = useState(null); // {role, member}
  const [busy, setBusy] = useState(false);
  const [confirmErr, setConfirmErr] = useState(null);

  // Every group starts CLOSED; `open` holds the ones opened by hand.
  const { key: entry } = useLocation();
  const [open, setOpen] = useState(() => new Set(OPEN_BY_ENTRY.get(entry)));
  useEffect(() => { OPEN_BY_ENTRY.set(entry, open); }, [entry, open]);
  // A search shows what it found: every group with a hit stands open, and one
  // folded by hand meanwhile (`shut`) is forgotten with the next keystroke.
  const searching = Boolean(search.trim());
  const [shut, setShut] = useState(() => new Set());
  useEffect(() => { setShut((prev) => (prev.size ? new Set() : prev)); }, [search]);
  const isOpen = (key) => (searching ? !shut.has(key) : open.has(key));
  const toggle = (key) => (searching ? setShut : setOpen)((prev) => {
    const next = new Set(prev);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  const roles = data?.roles ?? [];
  const without = data?.without ?? [];
  const canEdit = Boolean(data?.can_edit);
  const S = (k) => t(`admin.special.${k}`);
  const fmt = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(LOCALE[lang] || "ru-RU",
    { day: "numeric", month: "short", year: "numeric" });
  const personName = (m) => tl(m.name || m.profile_key);
  // A profile's own page — where every other tab of the Profiles page goes:
  // «guest:12» is /profile/guest/12 (a brigadir's key carries the unit id).
  const openProfile = (key) => navigate(`/profile/${key.replace(":", "/")}`);
  // The whole row opens it; a real control inside a cell keeps its own meaning.
  const rowOpens = (key) => ({
    className: "cursor-pointer",
    onClick: (e) => { if (!e.target.closest("button, a, input")) openProfile(key); },
  });
  const person = (m, pad, dim = false) => (
    <span className={`flex items-center gap-2 min-w-0 ${pad}`}>
      <ProfileAvatar name={personName(m)} colorKey={m.name || m.profile_key} profileKey={m.profile_key} size={24} />
      <span className="truncate text-sm" style={{ color: dim ? "var(--text-3)" : "var(--text-1)" }}>
        {personName(m)}
      </span>
      {m.by_name && (
        <span className="truncate text-[11px]" style={{ color: "var(--text-3)" }} title={S("byNameHint")}>
          {S("byName")}
        </span>
      )}
    </span>
  );
  const openButton = (m) => (
    <Button size="sm" tint variant="primary" icon={<SquareArrowOutUpRight size={11} />}
      aria-label={`${t("profile.open")}: ${personName(m)}`} onClick={() => openProfile(m.profile_key)}>
      {t("profile.open")}
    </Button>
  );

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    // Either alphabet, like the profile picker (utils/searchFold.js).
    const folded = searchFold(q);
    const hit = (text) => text.toLowerCase().includes(q) || matchScore(folded, [searchFold(text)]) > 0;
    return roles.flatMap((r) => {
      if (hit(tx(r.name)) || (r.dept && hit(tx(r.dept)))) return [r];
      const members = r.members.filter((m) => hit(personName(m)));
      return members.length ? [{ ...r, members }] : [];
    });
  }, [roles, search, tx, tl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Department → its roles; the hand-made ones last (`dept` undefined). Keyed
  // by the department's Verifix id — what its own permissions are stored under.
  const groups = useMemo(() => {
    const by = new Map();
    for (const r of shown) {
      const key = r.vfx ? `d:${r.dept_key ?? `-${r.dept || ""}`}` : "hand";
      if (!by.has(key)) by.set(key, { key, vfx: r.vfx, dept: r.dept, deptKey: r.vfx ? r.dept_key : null, roles: [] });
      by.get(key).roles.push(r);
    }
    return [...by.values()];
  }, [shown]);

  // What each department gives everybody in it, and whom a change reaches: the
  // profiles TIED into one of its positions, whatever the search shows.
  const depts = useMemo(() => {
    const out = new Map((data?.depts || []).map((d) => [d.key, { ...d, reach: new Set() }]));
    for (const r of data?.roles || []) {
      const d = r.vfx ? out.get(r.dept_key) : null;
      if (d) for (const m of r.members) if (!m.by_name) d.reach.add(m.profile_key);
    }
    return out;
  }, [data]);

  const shownWithout = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return without;
    const folded = searchFold(q);
    return without.filter((m) => personName(m).toLowerCase().includes(q)
      || matchScore(folded, [searchFold(personName(m))]) > 0);
  }, [without, search, tl]); // eslint-disable-line react-hooks/exhaustive-deps

  async function refresh() {
    for (const key of [SPECIAL_KEY, ["my-capabilities"], ["admin-capabilities"], ["admin-org-chart"]]) {
      qc.invalidateQueries({ queryKey: key });
    }
  }

  async function run(fn, after) {
    setBusy(true);
    setConfirmErr(null);
    try {
      await fn();
      await refresh();
      toast.success(S("saved"));
      after?.();
    } catch (e) {
      const msg = errText(e, S("saveFailed"));
      if (removing) setConfirmErr(msg); else toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  const people = useMemo(() => {
    const n = new Set(roles.flatMap((r) => r.members.map((m) => m.profile_key))).size;
    return n;
  }, [roles]);

  // A group's own row: a department, the hand-made roles, the people with none.
  // A department's carries what it gives everybody in it, and the way to set it.
  // The row FOLDS its group: its name is the button (a turning chevron,
  // `aria-expanded`), and a press anywhere else on the row but «Vakolatlar»
  // does the same. Like SectionHead's fold it never dips — a wash instead.
  const groupRow = (key, Icon, name, n, dept = null) => (
    <tr key={`group-${key}`} className="cursor-pointer" style={{ background: "var(--bg-inner)" }}
      onClick={(e) => { if (!e.target.closest("button, a, input")) toggle(key); }}>
      <td colSpan={dept ? 3 : 4} className="px-1 py-0.5">
        <button type="button" aria-expanded={isOpen(key)} onClick={() => toggle(key)}
          className="sec-fold press-none w-full flex items-center gap-2 min-w-0 px-2 py-1.5 text-left">
          <ChevronRight size={14} className="flex-shrink-0" aria-hidden="true"
            style={{ color: "var(--text-3)", transform: isOpen(key) ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
          <Icon size={15} className="flex-shrink-0" style={{ color: "var(--text-2)" }} aria-hidden="true" />
          <span className="truncate text-sm font-semibold" style={{ color: "var(--text-1)" }} title={name}>{name}</span>
          <span className="flex-shrink-0 text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
            {dept ? `${n} · ${S("perms").replace("{n}", Object.keys(dept.caps).length)}` : n}
          </span>
        </button>
      </td>
      {dept && (
        <td className="px-3 py-2 text-right whitespace-nowrap">
          {canEdit && (
            <Button size="sm" variant="secondary" icon={<Pencil size={13} />}
              aria-label={`${S("editPerms")}: ${name}`}
              onClick={() => setEditing({ kind: "dept", key: dept.key, name: dept.name, caps: { ...dept.caps }, members: dept.reach.size })}>
              {S("editPerms")}
            </Button>
          )}
        </td>
      )}
    </tr>
  );

  const header = (r) => {
    const n = Object.keys(r.caps).length;
    return (
      <tr key={`role-${r.id}`}>
        <td colSpan={3} className="px-3 py-2">
          <span className="flex items-center gap-2 min-w-0 pl-[42px]">
            <ShieldPlus size={14} className="flex-shrink-0" style={{ color: "var(--brand-text)" }} aria-hidden="true" />
            <span className="truncate text-sm font-semibold" style={{ color: "var(--text-1)" }}>{tx(r.name)}</span>
            <span className="flex-shrink-0 text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
              {r.members.length} · {S("perms").replace("{n}", n)}
            </span>
          </span>
        </td>
        <td className="px-3 py-2 text-right whitespace-nowrap">
          {canEdit && (
            <span className="inline-flex gap-1.5">
              {!r.vfx && (
                <Button size="sm" variant="primary" tint icon={<Plus size={13} />} onClick={() => setAdding(r)}>
                  {S("addProfile")}
                </Button>
              )}
              <Button size="sm" variant="secondary" icon={<Pencil size={13} />}
                onClick={() => setEditing({ id: r.id, name: r.name, vfx: r.vfx, dept: r.dept, caps: { ...r.caps }, members: r.members.length,
                  inherited: (r.vfx && depts.get(r.dept_key)?.caps) || {} })}>
                {r.vfx ? S("editPerms") : S("edit")}
              </Button>
            </span>
          )}
        </td>
      </tr>
    );
  };

  const memberRow = (r, m) => (
    <tr key={`m-${r.id}-${m.profile_key}`} {...rowOpens(m.profile_key)}>
      <td className="px-3 py-2">{person(m, "pl-16", m.ended)}</td>
      <td className="px-3 py-2 text-xs whitespace-nowrap" style={{ color: "var(--text-2)" }}>
        {t(ROLE_LABEL_KEYS[m.role] ?? "role.guest")}
      </td>
      <td className="px-3 py-2 text-xs whitespace-nowrap tabular-nums">
        {m.until
          ? <span style={{ color: m.ended ? "#ef4444" : "var(--text-2)" }}>
              {fmt(m.until)}{m.ended ? ` · ${S("ended")}` : ""}
            </span>
          : <span style={{ color: "var(--text-3)" }}>{S("noEnd")}</span>}
      </td>
      <td className="px-3 py-1 text-right whitespace-nowrap">
        <span className="inline-flex items-center justify-end gap-1.5 min-h-[32px]">
          {openButton(m)}
          {canEdit && !r.vfx && (
            <ActionMenu
              label={`${S("edit")}: ${personName(m)}`}
              items={[
                { key: "until", label: S("changeUntil"), icon: CalendarClock, onSelect: () => setDating({ role: r, member: m }) },
                { key: "remove", label: S("remove"), icon: X, tone: "danger", onSelect: () => { setConfirmErr(null); setRemoving({ role: r, member: m }); } },
              ]}
            />
          )}
        </span>
      </td>
    </tr>
  );

  if (isError) {
    return <EmptyState tone="danger" title={S("loadFailed")} message="" showUploadLink={false} />;
  }

  if (!isLoading && roles.length === 0 && without.length === 0) {
    return (
      <>
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <EmptyState
            icon={ShieldPlus} height="h-64" title={S("emptyTitle")} message={S("emptyBody")} showUploadLink={false}
            action={canEdit && (
              <Button variant="primary" size="lg" icon={<Plus size={14} />}
                onClick={() => setEditing({ name: "", caps: {}, members: 0 })}>
                {S("newRole")}
              </Button>
            )}
          />
        </div>
        {editing && <RoleEditor draft={editing} data={data} busy={busy} S={S}
          onClose={() => setEditing(null)} onSave={(body) => run(
            () => api.post("/admin/special-roles", body), () => setEditing(null))} />}
      </>
    );
  }

  return (
    <>
      <TableCard
        icon={ShieldPlus}
        title={S("tab")}
        subtitle={S("subtitle")}
        right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-4)" }}>{people}</span>}
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={S("searchPh")} className="w-full sm:w-64" />
            {canEdit && (
              <Button variant="primary" size="lg" icon={<Plus size={14} />} className="sm:ml-auto"
                onClick={() => setEditing({ name: "", caps: {}, members: 0 })}>
                {S("newRole")}
              </Button>
            )}
          </>
        }
        footer={!canEdit && data ? (
          <p className="px-3 py-2 text-[11px]" style={{ color: "var(--text-3)" }}>{S("readOnly")}</p>
        ) : null}
      >
        <thead>
          {/* The name column takes whatever the others leave: with every group
              closed no row fills the narrow columns, and they would otherwise
              be re-divided — the header jumping — the moment one opens. */}
          <tr>
            <Th label={S("colName")} cls="w-full" />
            <Th label={S("colRole")} cls="sm:min-w-[7rem]" />
            <Th label={S("colUntil")} cls="sm:min-w-[8rem]" />
            <Th label="" align="right" />
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            [0, 1, 2].map((i) => (
              <tr key={i}><td colSpan={4} className="px-3 py-2"><SkeletonBlock className="h-5 w-full" /></td></tr>
            ))
          ) : shown.length === 0 && shownWithout.length === 0 ? (
            <EmptyRow colSpan={4}><span className="text-xs" style={{ color: "var(--text-3)" }}>{S("noMatch")}</span></EmptyRow>
          ) : [
            ...groups.flatMap((g) => [
              groupRow(g.key, g.vfx ? Building2 : ShieldPlus, g.vfx ? (tx(g.dept) || S("noDept")) : S("byHand"),
                new Set(g.roles.flatMap((r) => r.members.map((m) => m.profile_key))).size,
                (g.deptKey && depts.get(g.deptKey)) || null),
              ...(isOpen(g.key) ? g.roles : []).flatMap((r) => [
                header(r),
                ...(r.members.length
                  ? r.members.map((m) => memberRow(r, m))
                  : [<tr key={`none-${r.id}`}><td colSpan={4} className="px-3 py-2">
                      <span className="pl-16 text-xs" style={{ color: "var(--text-3)" }}>{S("noMembers")}</span>
                    </td></tr>]),
              ]),
            ]),
            ...(shownWithout.length ? [
              groupRow("without", UserX, S("without"), shownWithout.length),
              ...(isOpen("without") ? shownWithout : []).map((m) => (
                <tr key={`w-${m.profile_key}`} {...rowOpens(m.profile_key)}>
                  <td className="px-3 py-2">{person(m, "pl-[42px]")}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                    {t(ROLE_LABEL_KEYS[m.role] ?? "role.guest")}
                  </td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                    {t(`profile.post.why.${m.why}`)}
                  </td>
                  <td className="px-3 py-1 text-right whitespace-nowrap">
                    <span className="inline-flex items-center justify-end min-h-[32px]">{openButton(m)}</span>
                  </td>
                </tr>
              )),
            ] : []),
          ]}
        </tbody>
      </TableCard>

      {editing && (
        <RoleEditor
          draft={editing} data={data} busy={busy} S={S}
          onClose={() => setEditing(null)}
          onSave={(body) => run(
            () => (editing.kind === "dept"
              ? api.put(`/admin/special-depts/${encodeURIComponent(editing.key)}`, { caps: body.caps })
              : editing.id ? api.put(`/admin/special-roles/${editing.id}`, body) : api.post("/admin/special-roles", body)),
            () => setEditing(null))}
          onDelete={editing.id && !editing.vfx ? () => run(
            () => api.delete(`/admin/special-roles/${editing.id}`), () => setEditing(null)) : null}
        />
      )}

      {adding && (
        <MemberDialog
          title={S("addTitle").replace("{name}", tx(adding.name))}
          profiles={(data?.profiles || []).filter((p) => !adding.members.some((m) => m.profile_key === p.key))}
          busy={busy} S={S}
          onClose={() => setAdding(null)}
          onSave={(profileKey, until) => run(
            () => api.put(`/admin/special-roles/${adding.id}/members`, { profile_key: profileKey, until: until || null }),
            () => setAdding(null))}
        />
      )}

      {dating && (
        <MemberDialog
          title={S("untilTitle").replace("{name}", personName(dating.member))}
          fixedKey={dating.member.profile_key} initialUntil={dating.member.until}
          busy={busy} S={S}
          onClose={() => setDating(null)}
          onSave={(profileKey, until) => run(
            () => api.put(`/admin/special-roles/${dating.role.id}/members`, { profile_key: profileKey, until: until || null }),
            () => setDating(null))}
        />
      )}

      <ConfirmDialog
        open={!!removing}
        tone="danger"
        title={removing ? S("removeTitle").replace("{person}", personName(removing.member)).replace("{role}", tx(removing.role.name)) : ""}
        message={S("removeMsg")}
        confirmLabel={S("remove")}
        loading={busy}
        error={confirmErr}
        onCancel={() => { setRemoving(null); setConfirmErr(null); }}
        onConfirm={() => run(
          () => api.delete(`/admin/special-roles/${removing.role.id}/members`, { params: { profile_key: removing.member.profile_key } }),
          () => setRemoving(null))}
      />
    </>
  );
}

/** A role's name and permissions — new, or edited for every holder at once.
 *  `draft.kind === "dept"` edits what a DEPARTMENT gives everybody in it (no
 *  name: Verifix's); a role standing in a department shows what that already
 *  gives (`draft.inherited`) as a tag on the row. */
function RoleEditor({ draft, data, busy, S, onClose, onSave, onDelete }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const isDept = draft.kind === "dept";
  const named = !draft.vfx && !isDept;            // only a hand-made role is named here
  const inherited = draft.inherited || {};
  const [name, setName] = useState(draft.name || "");
  const [caps, setCaps] = useState(draft.caps);
  const [q, setQ] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const grantable = data?.grantable ?? null;
  const capabilities = data?.capabilities ?? [];
  const groups = data?.groups ?? [];

  const dirty = name !== (draft.name || "") || JSON.stringify(caps) !== JSON.stringify(draft.caps);
  const n = Object.keys(caps).length;
  const query = q.trim().toLowerCase();
  const visible = capabilities.filter((c) => !query || capName(t, c.key).toLowerCase().includes(query));

  const held = (c) => grantable == null || c.key in grantable;
  const wide = (c) => grantable == null || grantable[c.key] === "all";
  // A row the editor may not touch: not held, or held «own» while the role has it «all».
  const locked = (c) => !held(c) || (c.scoped && caps[c.key] === "all" && !wide(c));

  function toggle(c) {
    setCaps((prev) => {
      const out = { ...prev };
      if (c.key in out) delete out[c.key];
      else out[c.key] = c.scoped ? "own" : "all";
      return out;
    });
  }

  return (
    <>
      <Modal
        onClose={onClose}
        title={isDept ? S("deptTitle").replace("{name}", tx(draft.name) || S("noDept"))
          : draft.id ? S("editTitle").replace("{name}", tx(draft.name)) : S("createTitle")}
        subtitle={[draft.vfx ? tx(draft.dept) : null, S("selectedN").replace("{n}", n)].filter(Boolean).join(" · ")}
        icon={isDept ? Building2 : ShieldPlus}
        maxWidth="max-w-2xl"
        dirty={dirty}
        footer={
          <>
            {onDelete && (
              <Button variant="danger" tint size="md" icon={<Trash2 size={13} />} className="sm:mr-auto"
                onClick={() => setAskDelete(true)}>
                {S("deleteRole")}
              </Button>
            )}
            <Button variant="secondary" size="md" onClick={onClose}>{t("common.cancel")}</Button>
            <Button variant="primary" size="md" loading={busy} disabled={(named && !name.trim()) || !dirty}
              onClick={() => onSave({ name: name.trim(), caps })}>
              {t("admin.save")}
            </Button>
          </>
        }
      >
        {/* A Verifix position, and a department, are named by Verifix — only
            their permissions are edited. */}
        {named && (
          <FormField label={S("nameLabel")} required>
            <input
              value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
              placeholder={S("namePh")} className="w-full rounded-xl px-3 py-2 text-sm focus:outline-none"
              style={INPUT_STYLE}
            />
          </FormField>
        )}
        <FormField label={S("permsLabel")}
          hint={isDept
            ? [S("deptHint"), draft.members ? S("impact").replace("{n}", draft.members) : null].filter(Boolean).join(" ")
            : draft.id && draft.members ? S("impact").replace("{n}", draft.members) : undefined}>
          <SearchInput value={q} onChange={setQ} placeholder={S("permsSearch")} />
        </FormField>
        <div className="space-y-4">
          {groups.map((g) => {
            const rows = visible.filter((c) => c.group === g);
            if (!rows.length) return null;
            return (
              <div key={g} className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
                  {t(`admin.perms.group.${g}`)}
                </div>
                {rows.map((c) => {
                  const on = c.key in caps;
                  const lock = locked(c);
                  const hint = c.page ? null : capHint(t, c.key);
                  // What the role's department already gives everybody in it.
                  const given = inherited[c.key];
                  const givenText = given && (c.scoped
                    ? `${S("fromDept")} · ${t(`admin.perms.scope.${given}`)}` : S("fromDept"));
                  return (
                    <div key={c.key} className="flex items-center gap-3 min-h-[38px]"
                      title={lock ? t(held(c) ? "admin.perms.notHeldAll" : "admin.perms.notHeld") : undefined}>
                      <button type="button" role="checkbox" aria-checked={on} disabled={lock}
                        onClick={() => toggle(c)}
                        className={`min-w-0 flex-1 flex items-center gap-3 text-left ${lock ? "cursor-not-allowed" : ""}`}>
                        <Box on={on} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm" style={{ color: lock ? "var(--text-3)" : "var(--text-1)" }}>
                            <span className="truncate">{capName(t, c.key)}</span>
                            {lock && <Lock size={12} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden="true" />}
                            {given && (
                              <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap"
                                style={{ border: "1px solid var(--border-md)", color: "var(--text-2)" }} title={S("fromDeptHint")}>
                                <Building2 size={10} aria-hidden="true" />
                                {givenText}
                              </span>
                            )}
                          </span>
                          {hint && <span className="block text-[11px] truncate" style={{ color: "var(--text-3)" }}>{hint}</span>}
                        </span>
                      </button>
                      {c.scoped && on && (
                        <StyledSelect
                          value={caps[c.key]} disabled={lock}
                          onChange={(v) => setCaps((prev) => ({ ...prev, [c.key]: v }))}
                          triggerClassName="px-2.5 py-1.5 text-xs" className="w-32 flex-shrink-0"
                          options={[
                            { value: "own", label: t("admin.perms.scope.own") },
                            { value: "all", label: t("admin.perms.scope.all"), disabled: !wide(c),
                              title: !wide(c) ? t("admin.perms.notHeldAll") : undefined },
                          ]}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </Modal>
      <ConfirmDialog
        open={askDelete}
        tone="danger"
        title={S("deleteTitle").replace("{name}", tx(draft.name))}
        message={S("deleteMsg").replace("{n}", draft.members || 0)}
        confirmLabel={S("deleteRole")}
        loading={busy}
        onCancel={() => setAskDelete(false)}
        onConfirm={() => { setAskDelete(false); onDelete(); }}
      />
    </>
  );
}

/** Give a role to a profile (pick one), or change a holder's end date. */
function MemberDialog({ title, profiles = [], fixedKey = null, initialUntil = null, busy, S, onClose, onSave }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const [pick, setPick] = useState(fixedKey || "");
  const [until, setUntil] = useState(initialUntil || "");

  const options = useMemo(() => profiles
    .map((p) => ({ p, name: tl(p.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ p, name }) => {
      const role = t(ROLE_LABEL_KEYS[p.role] ?? "role.guest");
      return {
        value: p.key, short: name, title: `${name} · ${role}`,
        label: (
          <span className="flex items-baseline gap-2 min-w-0">
            <span className="truncate">{name}</span>
            <span className="text-[11px] flex-shrink-0" style={{ color: "var(--text-3)" }}>{role}</span>
          </span>
        ),
      };
    }), [profiles, t, tl]);

  const changed = fixedKey ? (until || null) !== (initialUntil || null) : Boolean(pick);

  return (
    <Modal
      onClose={onClose} title={title} icon={fixedKey ? CalendarClock : Plus} dirty={changed}
      footer={
        <>
          <Button variant="secondary" size="md" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" size="md" loading={busy} disabled={!pick || !changed}
            onClick={() => onSave(pick, until)}>
            {t("admin.save")}
          </Button>
        </>
      }
    >
      {!fixedKey && (
        <FormField label={S("profileLabel")} required>
          <StyledSelect searchable value={pick} onChange={(v) => setPick(v || "")} options={options}
            placeholder={S("profilePh")} ariaLabel={S("profileLabel")} />
        </FormField>
      )}
      <FormField label={S("untilLabel")} hint={S("untilHint")}>
        <div className="flex items-center gap-2">
          <DateRangePicker
            single min={todayISO()} placeholder={S("untilPh")}
            dateFrom={until} dateTo={until}
            setDateFrom={(d) => setUntil(d || "")} setDateTo={() => {}}
            triggerClassName="px-3 py-2 text-sm"
          />
          {until && (
            <Button variant="ghost" size="md" icon={<X size={13} />} onClick={() => setUntil("")}>
              {S("noEnd")}
            </Button>
          )}
        </div>
      </FormField>
    </Modal>
  );
}
