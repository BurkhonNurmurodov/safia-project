import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Users } from "lucide-react";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import Button from "../ui/Button";
import SearchInput from "../ui/SearchInput";
import CheckboxTree, { collectLeafKeys } from "../ui/CheckboxTree";
import { useMarkDraft } from "../ui/dialogLayers";
import { buildRecipientGroups, profileTargetKey, profileKeyOf, isProfileTarget }
  from "../../utils/broadcastTree";

/**
 * «Kimga» — who on «Ta'lim» a thing is for. ONE picker for the video lessons'
 * wizard and for a material (2026-12-22, the operator on the materials' cards:
 * «I should be able to select to whom they are gonna be visible like we do
 * with videos»), so the two never grow two answers to the same question.
 *
 * `useAudience` is its state: the profile tree, what is ticked and whether the
 * person changed it. `AudiencePicker` draws it.
 *
 * Keys are PROFILE keys («leader:14», «supervisor:7») on the outside; the
 * tree's own prefixed leaf keys never leave this file.
 */
export function useAudience({ open = true, initial, skipRoles }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  // null — untouched: what is ticked is `initial`, which may still be loading.
  const [picked, setPicked] = useState(null);

  const { data: recip, isLoading, isError, refetch } = useQuery({
    queryKey: ["education-recipients"],
    queryFn: () => api.get("/api/education/recipients").then((r) => r.data),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  // `only: true` makes the PROFILE the selectable leaf and drops its Telegram
  // accounts from the tree — the shape the Permissions tab uses. That is the
  // whole difference from the broadcast picker next door: a lesson is addressed
  // to a POST, so listing logins underneath would offer a target this feature
  // cannot write to.
  const skip = (skipRoles || []).join(",");
  const groups = useMemo(() => {
    const out = skip.split(",");
    return buildRecipientGroups(
      (recip?.tree || []).filter((b) => !out.includes(b.role)), t, tl, t("education.wizard.noHolders"),
      undefined,
      (p) => ({ only: true, hint: (p.users || []).length ? undefined : t("education.wizard.unclaimed") }),
    );
  }, [recip, skip, t, tl]);

  // A saved target whose profile has since been deleted must not drive a tree
  // that cannot show it — the same reconciliation the Permissions picker makes.
  const was = useMemo(() => {
    const ok = new Set(collectLeafKeys(groups));
    return (initial || []).map(profileTargetKey).filter((k) => ok.has(k));
  }, [groups, initial]);
  const selected = picked ?? was;

  // Changed, not merely touched: a tick put on and taken off again is nothing
  // to save.
  const changed = useMemo(() => {
    if (!picked) return false;
    const before = new Set(was);
    return before.size !== picked.length || picked.some((k) => !before.has(k));
  }, [picked, was]);

  return {
    groups, selected, changed, isLoading, isError, refetch,
    /** The ticked leaf keys; `null` goes back to `initial`. */
    setSelected: setPicked,
    count: selected.length,
    /** The picked profiles, as the server takes them. */
    keys: () => selected.filter(isProfileTarget).map(profileKeyOf),
  };
}

export default function AudiencePicker({ audience, hint }) {
  const { t } = useLang();
  const markDraft = useMarkDraft();
  const [filter, setFilter] = useState("");
  const { groups, selected, count, isLoading, isError, refetch, setSelected } = audience;
  const pick = (keys) => { markDraft(); setSelected(keys); };

  return (
    <div className="space-y-3">
      {/* The clear button is always there, so the first tick never moves the
          tree under the finger. */}
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={filter}
          onChange={setFilter}
          placeholder={t("education.wizard.searchProfiles")}
          className="w-full sm:w-auto sm:min-w-[200px] sm:flex-1"
        />
        <span
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium tabular-nums"
          style={{
            background: count ? "color-mix(in srgb, var(--brand) 12%, transparent)" : "var(--bg-inner)",
            border: `1px solid ${count ? "var(--brand)" : "var(--border)"}`,
            color: count ? "var(--brand-text)" : "var(--text-3)",
          }}
        >
          <Users size={13} aria-hidden />
          {t("education.wizard.selectedN").replace("{n}", count)}
        </span>
        <Button variant="ghost" size="md" disabled={!count} onClick={() => pick([])}>
          {t("education.wizard.clear")}
        </Button>
      </div>

      <div
        className="h-[46vh] overflow-y-auto rounded-xl p-1"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}
      >
        {isLoading ? (
          <p className="px-3 py-6 text-center text-xs" style={{ color: "var(--text-3)" }}>
            {t("education.loading")}
          </p>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 px-3 py-6 text-center text-xs" role="alert"
            style={{ color: "var(--text-3)" }}>
            {t("education.error.message")}
            <Button variant="secondary" size="md" onClick={() => refetch()}>{t("common.retry")}</Button>
          </div>
        ) : (
          <CheckboxTree
            groups={groups}
            selected={selected}
            onChange={pick}
            filter={filter}
            emptyText={t("education.wizard.noMatch")}
          />
        )}
      </div>

      {hint && <p className="text-[11px]" style={{ color: "var(--text-3)" }}>{hint}</p>}
    </div>
  );
}

/**
 * The step rail over a two-step form. Named steps, not dots: "1 of 2" says how
 * long this is, the names say what is still coming.
 */
export function StepRail({ steps, step }) {
  const { t } = useLang();
  return (
    <ol className="flex items-center gap-2" aria-label={t("education.wizard.steps")}>
      {steps.map((name, i) => {
        const done = i < step;
        const now = i === step;
        return (
          <li key={name} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
              style={{
                background: now || done ? "var(--brand)" : "var(--bg-inner)",
                color: now || done ? "#fff" : "var(--text-3)",
                border: `1px solid ${now || done ? "var(--brand)" : "var(--border)"}`,
              }}
            >
              {done ? <Check size={13} aria-hidden /> : i + 1}
            </span>
            <span
              className="truncate text-xs font-medium"
              style={{ color: now ? "var(--text-1)" : "var(--text-3)" }}
              aria-current={now ? "step" : undefined}
            >
              {name}
            </span>
            {i < steps.length - 1 && (
              <span className="h-px flex-1" style={{ background: "var(--border)" }} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
