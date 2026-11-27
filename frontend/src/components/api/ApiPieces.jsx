import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { EP_DESC, metaOf } from "./apiMeta";
import { buildRecipientGroups, profileKeyOf, profileTargetKey } from "../../utils/broadcastTree";
import CheckboxTree from "../ui/CheckboxTree";
import SearchInput from "../ui/SearchInput";
import Button from "../ui/Button";
import { SkeletonBlock } from "../ui/Skeleton";

/** A pressable choice in an API's own hue — on: tinted, off: neutral. */
export function ToggleChip({ color, on, onClick, children, title, mono = false }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 min-h-[32px] text-xs font-semibold transition-colors ${mono ? "font-mono" : ""}`}
      style={on
        ? { background: `${color}1f`, border: `1px solid ${color}80`, color }
        : { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}
    >
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: on ? color : "var(--text-4)" }} />
      {children}
    </button>
  );
}

/** A token's endpoints, each in its API's hue — one line, never wrapping. */
export function EndpointTags({ endpoints, apiOf }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {endpoints.map((e) => {
        const c = metaOf(apiOf[e]).color;
        return (
          <span key={e} className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md"
            style={{ color: c, background: `${c}1a`, border: `1px solid ${c}40` }}>
            {e}
          </span>
        );
      })}
    </span>
  );
}

/** A profile's APIs, each in its hue. */
export function ApiTags({ tabs }) {
  const { t } = useLang();
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {tabs.map((k) => {
        const m = metaOf(k);
        return (
          <span key={k} className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: m.color }}>
            <span className="w-2 h-2 rounded-full" style={{ background: m.color }} />
            {t(m.label)}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Endpoints grouped by API: the API's chip toggles all of its endpoints,
 * each endpoint chip toggles itself. `apis` = the groups on offer.
 */
export function EndpointPicker({ apis, value, onChange }) {
  const { t } = useLang();
  const set = new Set(value);
  const flip = (eps, on) => {
    const next = new Set(set);
    eps.forEach((e) => (on ? next.add(e) : next.delete(e)));
    onChange([...next]);
  };
  return (
    <div className="space-y-2">
      {apis.map((a) => {
        const m = metaOf(a.key);
        const n = a.endpoints.filter((e) => set.has(e)).length;
        return (
          <div key={a.key} className="rounded-xl px-3 py-2.5 space-y-2"
            style={{ background: "var(--bg-inner)", border: `1px solid ${n ? `${m.color}55` : "var(--border)"}` }}>
            <ToggleChip color={m.color} on={n === a.endpoints.length} onClick={() => flip(a.endpoints, n !== a.endpoints.length)}>
              {t(m.label)}
              <span className="tabular-nums opacity-80">{n}/{a.endpoints.length}</span>
            </ToggleChip>
            <div className="flex flex-wrap gap-1.5">
              {a.endpoints.map((e) => (
                <ToggleChip key={e} mono color={m.color} on={set.has(e)} title={t(EP_DESC[e] || e)}
                  onClick={() => flip([e], !set.has(e))}>
                  /{e}
                </ToggleChip>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Profiles from the role → shift → profile tree (the broadcast picker's
 *  shape, the PROFILE as the leaf). `value` / `onChange` speak profile keys. */
export function ProfilePicker({ value, onChange }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["api-tokens", "profiles"],
    queryFn: () => api.get("/api/api-tokens/profiles").then((r) => r.data),
    staleTime: 60_000,
  });
  const groups = useMemo(() => buildRecipientGroups(
    data?.tree, t, tl, t("admin.broadcast.notRegistered"), undefined, () => ({ only: true }),
  ), [data, t, tl]);
  const selected = useMemo(() => value.map(profileTargetKey), [value]);
  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <SearchInput value={search} onChange={setSearch} placeholder={t("apiAccess.searchProfiles")} className="flex-1" />
        <Button variant="ghost" size="sm" disabled={!value.length} onClick={() => onChange([])}>
          {t("admin.broadcast.clearAll")}
        </Button>
      </div>
      <div className="px-2 py-2 rounded-xl overflow-y-auto"
        style={{ maxHeight: 260, background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        {isLoading
          ? <div className="space-y-2 p-1">{[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-5 w-full" />)}</div>
          : <CheckboxTree groups={groups} selected={selected} filter={search} emptyText={t("apiAccess.noMatch")}
              onChange={(next) => onChange(next.map(profileKeyOf))} />}
      </div>
      <div className="text-[11px] mt-1 tabular-nums" style={{ color: "var(--text-3)" }}>
        {t("apiAccess.selected").replace("{n}", value.length)}
      </div>
    </div>
  );
}
