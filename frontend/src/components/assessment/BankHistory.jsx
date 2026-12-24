// «Savollar banki» · «Tarix» (2026-12-23) — the bank's own history, the view
// beside «Ro'yxat» on the bank tab of /assessment. Read from the action
// register by `GET /api/assessment/questions/history`
// (services/assessment_history.py): every row a writer of the bank left —
// the page's add / edit / archive / restore, «Namunalarni o'chirish», and the
// one-shot imports and translations (the «Tizim» rows). Filtered and paged on
// the server, newest first. Each row is one line; a tap opens it whole — an
// edit's every field as «Oldin / Keyin», an add's questions. A question picked
// from a bank row's «Tarix» (`?q=`) narrows the view and stands as a chip; the
// line under the table then says when, and by whom, it entered the bank —
// the question's own record, which every question has (an add recorded before
// this view says how many questions, not which).
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  History, Library, Plus, Pencil, Languages, ArrowRightLeft, Archive, ArchiveRestore, Trash2, Tag, ChevronRight,
} from "lucide-react";
import TableCard, { Th } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import SearchInput from "../ui/SearchInput";
import DateRangePicker, { ALL_TIME_FROM } from "../ui/DateRangePicker";
import { FilterPanel, PickFilter } from "../ui/ColumnFilter";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import ProfileAvatar from "../ui/ProfileAvatar";
import { SkeletonBlock } from "../ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { useAT, useQTr, fill, errText, DeptChip, TypeChip, fmtDate } from "./assessmentUtil";

const PAGE_SIZE = 50;
const NUM = new Intl.NumberFormat("ru-RU");
const todayTk = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
const KINDS = ["added", "edited", "translated", "moved", "archived", "restored", "deleted"];
const KIND_ICON = {
  added: Plus, edited: Pencil, translated: Languages, moved: ArrowRightLeft,
  archived: Archive, restored: ArchiveRestore, deleted: Trash2,
};
// A language as its own speakers name it — the same word in every UI language.
const LANG_NAME = { uz: "O‘zbekcha", uz_cyrl: "Ўзбекча", ru: "Русский", en: "English" };
// Past this a value is prose (a question, an answer): read as two blocks.
const LONG = 48;

/** The server's instant, printed as sent — the plant's wall clock. */
function fmtWhen(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : "—";
}

// A row's changes as the reader reads them: the bank's own column names, a
// department and a type by their words, a translation by its language.
function readChanges(changes, T) {
  return (changes || []).map((c) => {
    const [base, lang] = String(c.f).split(".");
    const plain = (v) => (v == null || String(v).trim() === "" ? "—" : String(v));
    let label = c.f;
    let val = plain;
    if (base === "department") { label = T.colDept; val = (v) => T.dept[v] || plain(v); }
    else if (base === "type") { label = T.colType; val = (v) => T.type[v] || plain(v); }
    else if (base === "text") label = T.colText;
    else if (base === "answer") label = T.answer;
    else if (base === "text_tr") label = fill(T.hist.fTextTr, { lang: LANG_NAME[lang] || lang });
    else if (base === "answer_tr") label = fill(T.hist.fAnswerTr, { lang: LANG_NAME[lang] || lang });
    const o = val(c.old);
    const n = val(c.new);
    return { label, old: o, new: n, long: o.length > LONG || n.length > LONG || /\n/.test(o + n) };
  });
}

export default function BankHistory({ question, onQuestion }) {
  const T = useAT();
  const H = T.hist;
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qtr = useQTr();
  const [from, setFrom] = useState(ALL_TIME_FROM);
  const [to, setTo] = useState(todayTk());
  const [q, setQ] = useState("");
  const [qSent, setQSent] = useState("");   // the search, sent once typing pauses
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);   // the row opened whole

  useEffect(() => { const id = setTimeout(() => setQSent(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  // any filter change goes back to page 1 (keyed on the VALUES)
  useEffect(() => { setPage(1); }, [from, to, qSent, kind, question]);

  const histQ = useQuery({
    queryKey: ["assessment-bank-history", from, to, qSent, kind, question, page],
    queryFn: () => api.get("/api/assessment/questions/history", {
      params: { date_from: from || undefined, date_to: to || undefined, q: qSent || undefined,
        kind: kind || undefined, qid: question || undefined, page, size: PAGE_SIZE },
    }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const data = histQ.data;
  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, read: readChanges(r.changes, T) })), [data, T]);
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // An add of several questions lists them from the bank itself — the list
  // the tab beside this one already holds; asked for only once such a row opens.
  const listed = open && !open.question_id ? open.ids : [];
  const bank = useQuery({
    queryKey: ["assessment-bank"],
    queryFn: () => api.get("/api/assessment/questions").then((r) => r.data),
    enabled: listed.length > 0,
  });
  const byId = useMemo(() => new Map((bank.data?.rows || []).map((x) => [x.id, x])), [bank.data]);

  // the question a narrowed view is about, in the reader's language
  const head = question ? data?.question : null;
  const headName = !question ? "" : head ? (head.exists ? qtr(head.text, head.text_tr) : head.text || `#${question}`) : `#${question}`;

  // a job (an import, a translation pass) writes the actor "system" — said in the reader's words, no avatar
  const isSystem = (r) => r.system || !r.actor || r.actor === "system";
  const roleOf = (r) => { if (isSystem(r)) return ""; const k = `roles.${r.actor_role}`; const s = r.actor_role ? t(k) : ""; return s && s !== k ? s : ""; };
  const who = (r) => (isSystem(r) ? H.system : tl(r.actor));
  // a question is printed AS WRITTEN — its translation where the bank holds one, never transliterated
  const one = (r) => (r.exists ? qtr(r.text, r.text_tr) : r.name || `#${r.question_id}`);
  const many = (r) => [r.count != null ? fill(T.questionsN, { n: NUM.format(r.count) }) : "",
    T.dept[r.department] || "", T.type[r.qtype] || ""].filter(Boolean).join(" · ") || "—";
  const subject = (r) => (r.question_id ? one(r) : many(r));
  // the lines a row carries beside its count: [label, value]
  const facts = (r) => [
    r.info.from && r.info.to && [H.movedTo, `${T.dept[r.info.from] || r.info.from} → ${T.dept[r.info.to] || r.info.to}`],
    r.info.skipped && [H.skipped, NUM.format(r.info.skipped)],
    r.info.answered && [H.answered, NUM.format(r.info.answered)],
    r.info.assessments && [H.sittings, NUM.format(r.info.assessments)],
    r.info.source && [H.source, tx(String(r.info.source))],
  ].filter(Boolean);
  // «what changed» on one line: a short value in full, a prose field by its name alone
  const summary = (r) => (r.read.length
    ? r.read.map((c) => (c.long ? c.label : `${c.label}: ${c.old} → ${c.new}`)).join("; ")
    : facts(r).map(([l, v]) => `${l}: ${v}`).join("; ") || "—");

  const sections = [
    {
      key: "kind", icon: Tag, label: H.kindCol, active: !!kind, display: kind ? H.kind[kind] : "",
      onClear: () => setKind(""),
      render: ({ close }) => <PickFilter opts={[{ value: "", label: H.allKinds }, ...KINDS.map((k) => ({ value: k, label: H.kind[k] }))]}
        value={kind} onChange={setKind} close={close} />,
    },
    question && {
      key: "question", icon: Library, label: H.question, active: true, display: headName,
      onClear: () => onQuestion(null),
      render: ({ close }) => <PickFilter opts={[{ value: "", label: H.allQuestions }, { value: String(question), label: headName }]}
        value={String(question)} onChange={(v) => onQuestion(v ? Number(v) : null)} close={close} />,
    },
  ].filter(Boolean);
  const filtered = !!qSent || !!kind || !!question || from !== ALL_TIME_FROM || to !== todayTk();
  const clearAll = () => { setQ(""); setKind(""); onQuestion(null); setFrom(ALL_TIME_FROM); setTo(todayTk()); };

  const KindChip = ({ k }) => {
    const Icon = KIND_ICON[k] || Pencil;
    return (
      <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
        <Icon size={12} aria-hidden="true" />{H.kind[k] || k}
      </span>
    );
  };
  const Who = ({ r, size = 24 }) => (
    <span className="inline-flex items-center gap-2 min-w-0 max-w-full" style={{ minHeight: size }}>
      {!isSystem(r) && <ProfileAvatar name={tl(r.actor)} colorKey={r.actor} profileKey={r.actor_key || undefined} size={size} />}
      <span className="truncate">{who(r)}</span>
      {roleOf(r) && <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>{roleOf(r)}</span>}
    </span>
  );
  const Subject = ({ r }) => (
    <span className="flex items-center gap-2 min-w-0">
      <span className="truncate">{subject(r)}</span>
      {r.exists === false && <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>· {H.gone}</span>}
    </span>
  );

  const nCols = 5;
  let tbody;
  if (histQ.isPending) {
    tbody = Array.from({ length: 8 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: nCols }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-24" /></td>)}</tr>
    ));
  } else if (!rows.length) {
    tbody = <tr><td colSpan={nCols} className="px-3 py-8 text-center" style={{ color: "var(--text-3)" }}>
      {filtered ? <span className="inline-flex items-center gap-2">{H.none}
        <button type="button" className="underline" style={{ color: "var(--brand-text)" }} onClick={clearAll}>{H.clearAll}</button>
      </span> : H.empty}
    </td></tr>;
  } else {
    tbody = rows.map((r) => (
      <tr key={r.id} className="cursor-pointer" title={H.openTip} onClick={() => setOpen(r)} tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter") setOpen(r); }}>
        <td className="px-3 py-2 tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>{fmtWhen(r.at)}</td>
        <td className="px-3 py-2"><Who r={r} /></td>
        <td className="px-3 py-2"><KindChip k={r.kind} /></td>
        <td className="px-3 py-2"><Subject r={r} /></td>
        <td className="px-3 py-2 truncate" style={{ color: "var(--text-2)" }}>{summary(r)}</td>
      </tr>
    ));
  }

  const mobile = (
    <>
      {histQ.isPending && Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="px-4 py-3 space-y-2" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
          <SkeletonBlock className="h-4 w-1/2" /><SkeletonBlock className="h-3 w-full" />
        </div>
      ))}
      {!histQ.isPending && !rows.length && (
        <div className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>
          {filtered ? <span className="inline-flex flex-wrap items-center justify-center gap-2">{H.none}
            <button type="button" className="underline" style={{ color: "var(--brand-text)" }} onClick={clearAll}>{H.clearAll}</button>
          </span> : H.empty}
        </div>
      )}
      {!histQ.isPending && rows.map((r, i) => (
        <button key={r.id} type="button" onClick={() => setOpen(r)} className="w-full text-left px-4 py-3 space-y-1.5"
          style={{ borderTop: i ? "1px solid var(--border)" : undefined, color: "var(--text-1)" }}>
          <div className="flex items-center justify-between gap-2">
            <KindChip k={r.kind} />
            <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fmtWhen(r.at)}</span>
          </div>
          <div className="text-sm"><Subject r={r} /></div>
          <div className="text-xs truncate" style={{ color: "var(--text-2)" }}>{summary(r)}</div>
          <div className="text-xs" style={{ color: "var(--text-3)" }}><Who r={r} size={20} /></div>
        </button>
      ))}
    </>
  );

  if (histQ.isError && !data) {
    return <EmptyState tone="danger" title={T.loadFailed} message={errText(histQ.error, T)} showUploadLink={false}
      action={<Button variant="secondary" onClick={() => histQ.refetch()}>{T.retry}</Button>} />;
  }

  // Under the rows, only while ONE question is picked: when and by whom it
  // entered the bank — its own record, whatever the register kept of the add.
  const born = head?.created_at
    ? fill(head.created_by ? H.createdBy : H.created, { date: fmtDate(head.created_at), who: tl(head.created_by || "") })
    : null;

  return (
    <>
      <TableCard
        icon={History}
        title={H.title}
        headSize="lg"
        subtitle={H.sub}
        right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
          {fill(H.rowsN, { n: NUM.format(total) })}
        </span>}
        mobile={mobile}
        fixed minWidth={900}
        footer={born ? <div className="px-4 py-2.5 text-xs" style={{ color: "var(--text-3)" }}>{born}</div> : null}
        toolbar={<>
          <DateRangePicker dateFrom={from} dateTo={to} setDateFrom={setFrom} setDateTo={setTo} max={todayTk()}
            compactLabel triggerClassName="px-3 py-2 text-sm" />
          <SearchInput value={q} onChange={setQ} placeholder={H.search} className="w-full sm:w-72" />
          <FilterPanel sections={sections} />
        </>}
      >
        <colgroup>
          <col style={{ width: 150 }} /><col style={{ width: 230 }} /><col style={{ width: 170 }} /><col /><col style={{ width: "26%" }} />
        </colgroup>
        <thead>
          <tr>
            <Th label={H.when} />
            <Th label={H.who} />
            <Th label={H.kindCol} />
            <Th label={H.question} />
            <Th label={H.what} />
          </tr>
        </thead>
        <tbody>{tbody}</tbody>
      </TableCard>
      <Pagination page={Math.min(page, pageCount)} pageCount={pageCount} total={total} pageSize={PAGE_SIZE} onPage={setPage} />

      {open && (
        <Modal onClose={() => setOpen(null)} title={H.kind[open.kind] || open.kind}
          subtitle={fmtWhen(open.at)}
          icon={<History size={18} />} maxWidth="max-w-2xl"
          footer={<>
            {open.question_id && open.question_id !== question && (
              <Button variant="secondary" onClick={() => { onQuestion(open.question_id); setOpen(null); }}>{H.onlyThis}</Button>
            )}
            <Button onClick={() => setOpen(null)}>{T.close}</Button>
          </>}
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2"><Who r={open} size={28} /></div>

            {/* ONE question: what it reads today (or the line the row kept) */}
            {open.question_id ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {open.department && <DeptChip dept={open.department} T={T} />}
                  {open.qtype && <TypeChip type={open.qtype} T={T} />}
                  {open.exists === false && <span className="text-[11px]" style={{ color: "var(--text-3)" }}>{H.gone}</span>}
                </div>
                <p className="leading-relaxed whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{one(open)}</p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {open.department && <DeptChip dept={open.department} T={T} />}
                {open.qtype && <TypeChip type={open.qtype} T={T} />}
                {open.count != null && <span style={{ color: "var(--text-1)" }}>{H.count}: <b className="tabular-nums">{NUM.format(open.count)}</b></span>}
              </div>
            )}

            {/* an edit: every field, before and after */}
            {open.read.length > 0 && (
              <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                {open.read.map((c, i) => (
                  <div key={i} className="px-3 py-2 space-y-1" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{c.label}</div>
                    {c.long ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {[[H.before, c.old, "var(--text-2)"], [H.after, c.new, "var(--text-1)"]].map(([cap, v, ink]) => (
                          <div key={cap} className="rounded-lg px-2.5 py-2 min-w-0" style={{ background: "var(--bg-inner)" }}>
                            <div className="text-[11px] mb-0.5" style={{ color: "var(--text-3)" }}>{cap}</div>
                            <p className="whitespace-pre-wrap break-words" style={{ color: ink }}>{v}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="break-words">
                        <span style={{ color: "var(--text-3)", textDecoration: c.old !== "—" ? "line-through" : undefined }}>{c.old}</span>
                        <span className="mx-1.5" style={{ color: "var(--text-3)" }}>→</span>
                        <span className="font-medium">{c.new}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* what else the row says: duplicates left out, where an import came from */}
            {facts(open).length > 0 && (
              <dl className="space-y-1">
                {facts(open).map(([l, v]) => (
                  <div key={l} className="flex flex-wrap gap-x-2">
                    <dt style={{ color: "var(--text-3)" }}>{l}:</dt><dd className="break-words min-w-0" style={{ color: "var(--text-1)" }}>{v}</dd>
                  </div>
                ))}
              </dl>
            )}

            {/* an add of several: the questions themselves, each opening its own history */}
            {listed.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-wide mb-1" style={{ color: "var(--text-3)" }}>{H.addedList}</div>
                <ul className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                  {listed.map((id, i) => {
                    const x = byId.get(id);
                    return (
                      <li key={id} style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                        {bank.isPending ? <div className="px-3 py-2.5"><SkeletonBlock className="h-3 w-3/4" /></div> : (
                          <button type="button" className="w-full text-left px-3 py-2 flex items-start gap-2"
                            onClick={() => { onQuestion(id); setOpen(null); }}>
                            <span className="tabular-nums shrink-0" style={{ color: "var(--text-3)" }}>{i + 1}.</span>
                            <span className="min-w-0 flex-1 break-words" style={{ color: x ? "var(--text-1)" : "var(--text-3)" }}>
                              {x ? qtr(x.text, x.text_tr) : `#${id} · ${H.gone}`}
                            </span>
                            <ChevronRight size={16} className="shrink-0 mt-0.5" style={{ color: "var(--text-3)" }} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {open.kind === "added" && !open.system && !open.question_id && listed.length === 0 && (
              <p className="text-xs" style={{ color: "var(--text-3)" }}>{H.notListed}</p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
