import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { History, List } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import AssessmentList from "../components/assessment/AssessmentList";
import QuestionBank from "../components/assessment/QuestionBank";
import BankHistory from "../components/assessment/BankHistory";
import TicketList from "../components/assessment/TicketList";
import { useAT } from "../components/assessment/assessmentUtil";
import { useAuth } from "../context/AuthContext";
import { useCapabilities } from "../hooks/useCapabilities";
import { usePersistentState } from "../hooks/usePersistentState";

// The tabs an admin may stand on. A tab remembered from before is dropped
// rather than left selecting nothing — «materials» moved to «Ta'lim».
const ADMIN_TABS = ["list", "tickets", "bank"];

/**
 * «Nomzodlarni baholash» (/assessment) — the panel that grades a Supervisor
 * candidate in a live, verbal assessment. Laboratory, page key `assessment`
 * (admin-only until the operator opens it to the judges).
 *
 * Three tabs: the sittings (every judge's door into a scorecard, /assessment/:id),
 * «Biletlar» — every drawn set as a numbered ticket, opened whole (2026-11-20) —
 * and the question bank the 20 questions are drawn from. The tickets and the
 * bank are the admin's alone, and the server refuses them to anybody else.
 * «Materiallar» — the files a candidate prepares from (2026-11-21) — was the
 * fourth tab until 2026-12-07 and is a view of «Ta'lim» since.
 *
 * The bank has two views, «Ro'yxat · Tarix» (2026-12-23): its list and its own
 * history (`BankHistory`). The history is kept in the URL — `?v=history`,
 * `&q=<id>` for one question (a bank row's «Tarix» opens it there) — so the
 * app bar's back leaves it for the list; a link carrying it opens the bank tab.
 */
export default function Assessment() {
  const T = useAT();
  const { auth } = useAuth();
  const { adminOn } = useCapabilities();
  const isAdmin = auth?.role === "admin" || adminOn("assessment");
  const [tab, setTab] = usePersistentState("assessment_tab", "list");
  const [params, setParams] = useSearchParams();
  const history = isAdmin && params.get("v") === "history";
  const question = history ? Number(params.get("q")) || null : null;
  const view = history ? "bank" : isAdmin && ADMIN_TABS.includes(tab) ? tab : "list";
  // The history belongs to the bank tab: leaving it (the app bar's back) lands
  // on the bank's list. Keyed on `history` ALONE — a tab picked while the
  // history is still in the URL must not be pulled back to the bank.
  useEffect(() => { if (history) setTab("bank"); }, [history]);   // eslint-disable-line react-hooks/exhaustive-deps

  const setBankView = (v, q = null, replace = false) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v === "history") n.set("v", "history"); else n.delete("v");
    if (v === "history" && q) n.set("q", String(q)); else n.delete("q");
    return n;
  }, { replace });
  const pickTab = (v) => {
    setTab(v);
    if (params.has("v") || params.has("q")) setBankView("list", null, true);
  };

  return (
    <Layout title={T.title}>
      <div className="space-y-4">
        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedToggle asTabs value={view} onChange={pickTab} ariaLabel={T.title}
              options={[["list", T.tabList], ["tickets", T.tabTickets], ["bank", T.tabBank]]} />
            {view === "bank" && (
              <SegmentedToggle asTabs value={history ? "history" : "list"} onChange={(v) => setBankView(v)}
                ariaLabel={T.tabBank}
                options={[
                  { value: "list", label: <><List size={14} aria-hidden="true" />{T.vList}</> },
                  { value: "history", label: <><History size={14} aria-hidden="true" />{T.vHistory}</> },
                ]} />
            )}
          </div>
        )}
        {view === "bank" ? (history
          ? <BankHistory question={question} onQuestion={(id) => setBankView("history", id)} />
          : <QuestionBank onHistory={(id) => setBankView("history", id)} />)
          : view === "tickets" ? <TicketList />
          : <AssessmentList isAdmin={isAdmin} onOpenBank={() => setTab("bank")} />}
      </div>
    </Layout>
  );
}
