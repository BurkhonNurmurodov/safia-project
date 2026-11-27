import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldOff } from "lucide-react";
import api, { detailToText } from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { capName } from "../../utils/capLabel";
import { SectionHead } from "../../components/ui/DataTable";
import CheckboxTree from "../../components/ui/CheckboxTree";
import StyledSelect from "../../components/ui/StyledSelect";
import SearchInput from "../../components/ui/SearchInput";
import Button from "../../components/ui/Button";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";

/**
 * Rights switched OFF for a regular admin, or for every regular admin (later
 * ones included) — a view of the Permissions tab offered to the owners alone
 * (`owner` from /api/my-capabilities; routers/admin_rights.py, which answers
 * 404 to anyone else). A tick = switched off. On one admin, what is off for
 * every admin shows ticked and locked.
 */
const ALL = "*";

export default function AdminRights() {
  const { t } = useLang();
  const { tl } = useTranslit();
  const toast = useToast();
  const qc = useQueryClient();
  const [target, setTarget] = useState(ALL);
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-rights"],
    queryFn: () => api.get("/api/admin/rights").then((r) => r.data),
  });

  const forAll = useMemo(() => new Set(data?.blocks?.[ALL] ?? []), [data]);
  const saved = useMemo(() => data?.blocks?.[target] ?? [], [data, target]);
  const own = draft ?? saved;
  const dirty = draft != null && (draft.length !== saved.length || draft.some((k) => !saved.includes(k)));
  const locked = useMemo(() => (target === ALL ? new Set() : forAll), [target, forAll]);

  const groups = useMemo(() => {
    const by = new Map();
    for (const c of data?.capabilities ?? []) {
      if (!by.has(c.group)) by.set(c.group, []);
      by.get(c.group).push({
        key: c.key,
        label: capName(t, c.key),
        disabled: locked.has(c.key),
        hint: locked.has(c.key) ? t("admin.rights.forAll") : undefined,
      });
    }
    return (data?.groups ?? []).filter((g) => by.has(g)).map((g) => ({
      key: `g:${g}`, label: t(`admin.perms.group.${g}`), children: by.get(g),
    }));
  }, [data, t, locked]);

  const save = useMutation({
    mutationFn: () => api.put("/api/admin/rights", { target, caps: own }).then((r) => r.data),
    onSuccess: (res) => {
      qc.setQueryData(["admin-rights"], res);
      qc.invalidateQueries({ queryKey: ["my-capabilities"] });
      setDraft(null);
      toast.success(t("admin.rights.saved"));
    },
    onError: (e) => toast.error(detailToText(e?.response?.data?.detail) || t("admin.rights.failed")),
  });

  const options = [
    { value: ALL, label: t("admin.rights.all") },
    ...(data?.admins ?? []).map((a) => ({ value: a.tid, label: tl(a.name) })),
  ];
  const offCount = new Set([...own, ...locked]).size;

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead
        icon={ShieldOff}
        color="#ef4444"
        title={t("admin.rights.title")}
        right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{offCount}</span>}
      />
      <div className="p-3 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <StyledSelect
            value={target}
            options={options}
            searchable
            ariaLabel={t("admin.rights.target")}
            className="w-full sm:w-72"
            onChange={(v) => { setTarget(v); setDraft(null); }}
          />
          <SearchInput value={search} onChange={setSearch} placeholder={t("admin.perms.searchPlaceholder")} className="w-full sm:w-64" />
          <Button size="lg" className="ml-auto" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
            {t("common.save")}
          </Button>
        </div>
        <div className="px-2 py-2 rounded-xl overflow-y-auto"
          style={{ maxHeight: "62vh", background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
          {isLoading
            ? <div className="space-y-2 p-1">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-5 w-full" />)}</div>
            : <CheckboxTree
                groups={groups}
                selected={[...new Set([...own, ...locked])]}
                filter={search}
                emptyText={t("admin.perms.noPeople")}
                onChange={(next) => setDraft(next.filter((k) => !locked.has(k)))}
              />}
        </div>
      </div>
      {toast.node}
    </div>
  );
}
