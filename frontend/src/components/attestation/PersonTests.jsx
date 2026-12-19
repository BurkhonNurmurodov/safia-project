import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Award, ChevronRight } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { SkeletonBlock } from "../ui/Skeleton";
import { SectionHead } from "../ui/DataTable";
import { PersonLink } from "../people/peopleUtil";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { GuideLink, SECTIONS, StateMark, fmtDay, pctText } from "./attestUtil";
import { useAttestationT } from "../../pages/attestationText";

/** One person's tests from the kept copy — `who` names them by Verifix id,
 *  else by name (+ the cell code that places them). 404 = learn has nothing
 *  on them, or they are outside the viewer's reach. */
export function usePersonTests(who, enabled = true) {
  const params = { eid: who?.employee_id || undefined, name: who?.employee_id ? undefined : who?.name, code: who?.cell_code || undefined };
  return useQuery({
    queryKey: ["attestation-person", params],
    queryFn: () => api.get("/api/attestation/person", { params }).then((r) => r.data),
    enabled: enabled && Boolean(params.eid || params.name),
    retry: false,
  });
}

/** The tests, section by section: the section's mark and, where it failed,
 *  its guide; under it each test with its level, best score, attempts, date. */
function TestList({ data, T }) {
  const { tx } = useTranslit();
  const by = SECTIONS.map((s) => ({ s, tests: data.tests.filter((t) => t.section === s) })).filter((x) => x.tests.length);
  return (
    <div className="space-y-3">
      {by.map(({ s, tests }) => {
        const v = data.sections[s];
        return (
          <div key={s}>
            <div className="flex items-center gap-2">
              <StateMark v={v} T={T} />
              <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{T.section[s]}</span>
              {v?.state === "fail" && <span className="ml-auto text-xs"><GuideLink section={s} T={T} quiet /></span>}
            </div>
            <ul className="mt-1 ml-6 space-y-0.5">
              {tests.map((t, i) => (
                <li key={i} className="flex items-baseline gap-3 text-xs">
                  <span className="truncate min-w-0 flex-1" style={{ color: "var(--text-2)" }}
                    title={t.test ? tx(t.test) : undefined}>
                    {t.test ? tx(t.test) : T.level[t.level] || "—"}
                    {t.test && t.level && <span style={{ color: "var(--text-3)" }}> · {T.level[t.level] || t.level}</span>}
                  </span>
                  <span className="tabular-nums flex-shrink-0 w-12 text-right"
                    style={{ color: !t.taken ? "var(--text-4)" : t.passed === false ? "var(--status-bad)" : "var(--text-1)" }}>
                    {t.taken ? pctText(t.pct) : T.state.none}
                  </span>
                  <span className="tabular-nums flex-shrink-0 w-14 text-right" style={{ color: "var(--text-3)" }}>
                    {t.attempts ? `×${t.attempts}` : ""}
                  </span>
                  <span className="tabular-nums flex-shrink-0 w-20 text-right max-sm:hidden" style={{ color: "var(--text-3)" }}>
                    {fmtDay(t.last_at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Ready({ data, T }) {
  const flags = [data.ready_lead && T.readyLead, data.ready_brigadir && T.readyBrig].filter(Boolean);
  if (!flags.length) return null;
  return <div className="text-xs font-semibold" style={{ color: "var(--status-ok)" }}>{flags.join(" · ")}</div>;
}

/** The dialog the page opens on a person. */
export default function PersonTests({ who, onClose, T }) {
  const { tl } = useTranslit();
  const res = usePersonTests(who);
  const sub = [T.position[who.position] || null, who.cell_code, who.brigadir ? tl(who.brigadir) : null].filter(Boolean).join(" · ");
  return (
    <Modal open onClose={onClose} title={tl(who.name)} subtitle={sub} icon={Award} maxWidth="max-w-xl"
      footer={(
        <>
          <PersonLink employeeId={who.employee_id} name={who.name} code={who.cell_code} className="mr-auto text-sm">
            {T.openCard}
          </PersonLink>
          <Button variant="secondary" onClick={onClose}>{T.close}</Button>
        </>
      )}>
      {res.isLoading ? <SkeletonBlock className="h-48 rounded-xl" />
        : res.isError ? <div className="text-sm" style={{ color: "var(--text-3)" }}>{T.personNone}</div>
          : (
            <div className="space-y-3">
              <Ready data={res.data} T={T} />
              <TestList data={res.data} T={T} />
            </div>
          )}
    </Modal>
  );
}

/** «Xodim kartasi»' block: the person's seven sections at a glance and their
 *  tests under them — drawn only when learn has something on them and the
 *  viewer may open «Attestatsiya». */
export function AttestCard({ who }) {
  const T = useAttestationT();
  const navigate = useNavigate();
  const res = usePersonTests(who);
  if (!res.data) return null;
  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={Award} color="#22c55e" title={T.cardTitle}
        right={(
          <Button size="sm" variant="ghost" onClick={() => navigate("/attestation")}>
            {T.cardOpen}<ChevronRight size={14} />
          </Button>
        )} />
      <div className="px-4 pb-4 pt-1 space-y-3">
        <Ready data={res.data} T={T} />
        <TestList data={res.data} T={T} />
      </div>
    </div>
  );
}
