import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import api from "../utils/api";
import { useAuth } from "./AuthContext";
import { usePersistentState } from "../hooks/usePersistentState";
import { useLang } from "./LangContext";
import { rememberPlants } from "../utils/capLabel";

/**
 * The factory (plant) context — WHICH plant the six factory-aware pages are
 * reporting on (Overview, Zagruzka, Ojidaniya, Workers, Quality, Concerns).
 *
 * Why it is a context and not per-page state, when every other filter on this
 * platform is per-page (usePersistentState): a factory is not a filter, it is a
 * PLACE. Six pages that each remember a different plant would let you read
 * Overview for plant A and Ojidaniya for plant B in the same sitting, draw a
 * conclusion across them, and never see the contradiction — the numbers look
 * fine on both screens. So the selection is ONE value, shared by every page and
 * carried across navigation, and the tab strip is on screen the whole time.
 *
 * Three states, deliberately distinguished:
 *   • no stored choice → open on the admin-configured default tab
 *   • "all"            → the combined view (stored as the string "all", because
 *                        usePersistentState treats null as "forget this key")
 *   • a number         → that factory
 *
 * A LOCKED viewer (supervisor / leader — see services/factory_scope.py)
 * overrides all three: the value is forced to their own plant and the UI shows
 * a static chip instead of a switcher. The server pins them regardless; the
 * lock here only stops the UI from offering a choice that would be overruled.
 */

const FactoryContext = createContext(null);

// Shared across all six pages ON PURPOSE — see the note above.
const LS_KEY = "factory_current";
const ALL = "all";

// Language fallback for factory names, ru-first, matching utils/cellName.js:
// Russian is what the plant actually fills in, so it is the safest fallback
// before the remaining languages.
const NAME_LANGS = ["ru", "uz", "uz_cyrl", "en"];

export function factoryName(f, lang = "ru") {
  if (!f) return "";
  for (const l of [lang, ...NAME_LANGS]) {
    const v = f[`name_${l}`];
    if (v) return String(v);
  }
  return f.code || "";
}

export function FactoryProvider({ children }) {
  const { auth } = useAuth();
  const [data, setData] = useState(null);
  const [ready, setReady] = useState(false);
  // "all" | <id> | null(unset). Never null-as-"all" — see the docblock.
  const [stored, setStored] = usePersistentState(LS_KEY, null);

  const load = useCallback(() => {
    return api
      .get("/api/factories")
      .then((r) => setData(r.data || null))
      .catch(() => setData(null))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (auth?.status !== "approved") return;
    load();
  }, [auth?.status, load]);

  const factories = useMemo(() => data?.factories || [], [data]);
  const { lang } = useLang() || {};
  // Plant names for labels printed outside a component's own context (the
  // per-plant SAP grants on the Permissions tab — utils/capLabel.js). Kept
  // during render so a language switch never paints the old name first.
  useMemo(() => rememberPlants(Object.fromEntries(
    factories.map((f) => [f.id, factoryName(f, lang)]))), [factories, lang]);
  const lockedId = data?.locked_factory_id ?? null;
  const allTab = !!data?.all_tab;

  // Reconcile the stored choice against what actually exists NOW. A factory can
  // be archived, deleted or renamed between two visits, and a tab that points
  // at a factory nobody can see is worse than no memory at all: the page opens
  // empty with a selected tab, which reads as "there is no data" rather than
  // "that plant is gone".
  useEffect(() => {
    if (!ready || !data) return;
    if (lockedId !== null) {
      if (stored !== lockedId) setStored(lockedId);
      return;
    }
    const live = new Set(factories.map((f) => f.id));
    // The admin's configured landing tab (null there means they chose «All»),
    // then the first factory if the combined tab isn't on offer.
    const fallback = data.default_factory_id
      ?? (allTab ? ALL : (factories[0]?.id ?? null));
    if (stored === null || stored === undefined) {
      if (fallback !== null) setStored(fallback);
      return;
    }
    if (Array.isArray(stored)) {
      // Several plants (the multi-pick). Drop the ones gone;
      // one left is a plain pick, every plant (or none) is «All».
      const kept = stored.filter((id) => live.has(id));
      if (kept.length === stored.length && kept.length > 1 && kept.length < live.size) return;
      if (kept.length === 1) setStored(kept[0]);
      else if (kept.length > 1 && kept.length < live.size) setStored(kept);
      else setStored(allTab ? ALL : fallback);
      return;
    }
    if (stored === ALL) {
      // The admin turned the combined tab off while it was the user's choice.
      if (!allTab) setStored(fallback === ALL ? (factories[0]?.id ?? null) : fallback);
      return;
    }
    if (!live.has(stored)) setStored(fallback);
  }, [ready, data, factories, lockedId, allTab, stored, setStored]);

  // The plants picked: null = «All factories», else a list of ids — one or
  // several (the multi-pick: Ojidaniya 2026-12-06, every page 2026-12-09).
  const factoryIds = useMemo(() => {
    if (lockedId !== null) return [lockedId];
    if (stored === null || stored === undefined || stored === ALL) return null;
    return Array.isArray(stored) ? stored : [stored];
  }, [stored, lockedId]);

  // What every page sends as `?factory=` and compares rows with: null = «All
  // factories», a NUMBER for one plant (exactly what it always was), an ARRAY
  // of ids for several (`?factory=1&factory=3` — the server reads both). A
  // page compares a row's plant with `inFactory(factory, row.factory_id)`,
  // never `===`, since the value may be a list. The array is the stored one,
  // so it is one stable reference per pick and can sit in a react-query key.
  const factory = !factoryIds ? null
    : factoryIds.length === 1 ? factoryIds[0]
    : (Array.isArray(stored) && lockedId === null ? stored : factoryIds);

  // A number, null («All») or a list of ids (one → that plant, none or every
  // plant → «All»).
  const setFactory = useCallback(
    (v) => {
      if (lockedId !== null) return;
      if (Array.isArray(v)) {
        const ids = [...new Set(v)];
        if (ids.length === 1) setStored(ids[0]);
        else if (ids.length === 0 || ids.length >= factories.length) setStored(ALL);
        else setStored(ids);
        return;
      }
      setStored(v == null ? ALL : v);
    },
    [lockedId, setStored, factories.length]
  );

  const value = useMemo(() => ({
    factories,
    factory,                       // null = all factories (or several picked)
    factoryIds,                    // null = all factories, else the picked ids
    setFactory,
    locked: lockedId !== null,
    lockedId,
    allTab,
    ready,
    // Whether any factory chrome should render at all. One plant is the state
    // this platform ran in for years — showing a switcher with a single option
    // would add a control that can never do anything.
    enabled: factories.length > 1,
    current: factories.find((f) => f.id === factory) || null,
    reload: load,
  }), [factories, factory, factoryIds, setFactory, lockedId, allTab, ready, load]);

  return <FactoryContext.Provider value={value}>{children}</FactoryContext.Provider>;
}

export const useFactory = () => useContext(FactoryContext) || {
  factories: [], factory: null, factoryIds: null, setFactory: () => {}, locked: false,
  lockedId: null, allTab: true, ready: false, enabled: false, current: null,
  reload: () => {},
};

/**
 * Merge the current factory into a page's request params.
 *
 * On «All factories» the key is left OFF entirely rather than sent as null —
 * that is the backend's "no narrowing" path, and it also keeps the react-query
 * key identical to what it was before this feature, so a single-plant install
 * reuses its existing cache instead of refetching everything once.
 */
export function useFactoryParams(params) {
  const sel = useFactory().factory;
  return useMemo(
    () => (sel == null ? params : { ...params, factory: sel }),
    [params, sel]
  );
}

/**
 * Does a row of plant `id` fall inside the pick `factory` (null = «All», a
 * number, or an array of ids)? THE comparison — never `factory_id === factory`.
 */
export function inFactory(factory, id) {
  if (factory == null) return true;
  return Array.isArray(factory) ? factory.includes(id) : factory === id;
}

/** The page's plant pick — `useFactory().factory`; kept for its callers. */
export function useFactoryScope() {
  return useFactory().factory;
}

/**
 * Keep a supervisor picker honest about the factory tab it is sitting on.
 *
 * Returns the supervisors that belong to the current plant, and — the part that
 * actually matters — clears a selected supervisor who does NOT. Without this,
 * switching plants while a supervisor is picked leaves a valid-looking toolbar
 * over an empty page, and every user reads that as "no data" rather than "that
 * person works somewhere else".
 *
 * `supervisors` is any array of objects carrying `factory_id` and an id under
 * `idKey` (/api/managers/all says `manager_id`, /api/quality says `id`).
 *
 * `loadOnly` is for a workload page (/zagruzka, Overview, attendance, movements,
 * /downtime, «Kutish yechimlari»): it also drops every
 * unit whose загрузка is switched off (`zagruzka_on` false on
 * /api/managers/all) — the загрузка skips such a unit, so picking it could
 * only show an empty page — and clears such a pick on «All factories» too.
 */
export function useFactorySupervisors(supervisors, selectedIds, onClear, idKey = "manager_id",
                                      { loadOnly = false } = {}) {
  const { factory } = useFactory();

  const scoped = useMemo(() => {
    const list = loadOnly
      ? (supervisors || []).filter((s) => s.zagruzka_on !== false)
      : (supervisors || []);
    if (factory == null) return list;
    return list.filter((s) => inFactory(factory, s.factory_id));
  }, [supervisors, factory, loadOnly]);

  useEffect(() => {
    if ((factory == null && !loadOnly) || !supervisors?.length || !selectedIds?.length) return;
    const live = new Set(scoped.map((s) => s[idKey]));
    const kept = selectedIds.filter((id) => live.has(id));
    if (kept.length !== selectedIds.length) onClear(kept);
    // `onClear` is re-created every render by FilterContext, so it stays out of
    // the deps; the real triggers are the plant, the loaded list and the pick.
  }, [factory, scoped, selectedIds]); // eslint-disable-line react-hooks/exhaustive-deps

  return scoped;
}
