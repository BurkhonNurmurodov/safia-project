import { useEffect, useRef, useState } from "react";
import { ScanSearch, Loader2, RotateCcw, Trash2, X, Clock, ImagePlus } from "lucide-react";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import ActionMenu from "../../components/ui/ActionMenu";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import Lightbox from "../../components/ui/Lightbox";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import { SectionHead } from "../../components/ui/DataTable";
import { UploadDropzone } from "../../components/ui/UploadDropzone";
import { useEquipmentTryText, fill } from "./equipmentTryText";

/**
 * «Uskuna tozaligi — sinov» — the bench the equipment judge is tried on
 * (docs/equipment-clean.md): drop photos of equipment, read what the AI says
 * about each. It runs on the «equipment» row of the table above — its key, its
 * model — so a model change is tried here before anything depends on it.
 *
 * Insight: the person here holds a handful of photos they already know the
 * answer to («these three are dirty, these three clean») and wants the AI's
 * answer beside each one. So a drop is judged at once, one verdict per photo,
 * each row leading with the verdict and then the AI's own sentence; what it
 * was built from (the residue list, the spot it stands on, the number read off
 * the machine) follows in small print. Nothing is stored — the list lives in
 * this tab and is gone with it.
 *
 * Two optional levers, both for the hard cases: «Bitta uskuna» sends the
 * dropped photos together as sides of one item, and a row's ⋮ makes its photo
 * the REFERENCE the next checks are judged against.
 */

const MAX_PHOTOS = 4;   // the judge's own cap (services/equipment_clean.MAX_IMAGES)
const PARALLEL = 2;     // checks in flight at once: fast enough, kind to a per-minute quota
const OK = "var(--status-ok, #22c55e)";
const WARN = "var(--status-warn, #eab308)";
const BAD = "var(--status-bad, #ef4444)";
const GREY = "#94a3b8";
const inputCls = "w-full min-w-0 px-3 rounded-xl text-base md:text-sm outline-none";
const inputStyle = { height: 38, background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

let seq = 0;
const nextId = () => `e${++seq}`;

/** The verdict as the row's headline: {tone, label, tip}. */
function headline(v, T) {
  if (v.status === "clean") return { tone: OK, label: v.level === "traces" ? T.st.cleanTraces : T.st.clean };
  if (v.status === "dirty") return { tone: BAD, label: T.st.dirty };
  if ((v.flags || []).includes("off_topic")) return { tone: GREY, label: T.st.offTopic, tip: T.tip.offTopic };
  return { tone: WARN, label: T.st.unreadable, tip: T.tip.unreadable };
}

function errorText(err, T, t) {
  if (!err) return T.err.other;
  if (err.code === "off") return T.err.off;
  if (err.code === "bad_photo") return T.err[err.why] || T.err.not_image;
  if (err.code === "too_many") return fill(T.err.too_many, { n: err.max || MAX_PHOTOS });
  if (err.code === "ai") {
    const key = `aik.err.${err.kind}`;
    return fill(T.err.ai, { why: t(key) !== key ? t(key) : t("aik.err.other") });
  }
  return err.code === "network" ? T.err.network : T.err.other;
}

// The verdict's words wrap rather than run under the ⋮: beside four thumbnails
// on a phone the column is 186px, and «Something else in the photo» is wider.
function Head({ tone, children, title }) {
  return (
    <span className="inline-flex items-start gap-1.5 text-sm font-semibold min-w-0" title={title || undefined}>
      <span className="inline-block w-2 h-2 mt-[6px] rounded-full flex-shrink-0" style={{ background: tone }} aria-hidden />
      <span className="min-w-0 break-words" style={{ color: tone === GREY ? "var(--text-2)" : tone }}>{children}</span>
    </span>
  );
}

function Row({ row, T, modelName, onZoom, onRerun, onRef, onRemove, busy }) {
  const { t, lang } = useLang();
  const { tx } = useTranslit();
  const v = row.verdict;
  const names = row.files.map((f) => f.name).join(", ");
  const many = row.urls.length > 1;

  let head;
  if (row.status === "waiting") {
    head = (
      <span className="inline-flex items-center gap-1.5 text-sm" style={{ color: "var(--text-3)" }}>
        <Clock size={13} aria-hidden /> {T.waiting}
      </span>
    );
  } else if (row.status === "running") {
    head = (
      <span className="inline-flex items-center gap-1.5 text-sm" style={{ color: "var(--text-2)" }} role="status">
        <Loader2 size={13} className="animate-spin" aria-hidden /> {T.running}
      </span>
    );
  } else if (row.status === "error") {
    head = <Head tone={BAD}>{T.failed}</Head>;
  } else {
    const h = headline(v, T);
    head = <Head tone={h.tone} title={h.tip}>{h.label}</Head>;
  }

  const facts = [];
  if (row.status === "done" && v) {
    if (v.about) facts.push(fill(T.about, { v: tx(v.about) }));
    if (v.status !== "unclear" && v.place && v.place !== "unseen") {
      facts.push(fill(T.place, { v: T.level[v.place] || v.place }));
    }
    if ((v.inv || []).length) {
      const word = { match: T.invMatch, partial: T.invPartial, other: T.invOther }[v.inv_state];
      const state = word ? ` — ${word}` : "";
      facts.push(fill(T.invRead, { v: v.inv.join(", ") }) + state);
    } else if (v.inv_state === "none" && v.status !== "unclear") {
      // Only beside a verdict: a photo that could not be judged at all needs no
      // second line saying its number could not be read either.
      facts.push(T.invNone);
    }
    // Whole seconds: a tenth says nothing to somebody comparing two models.
    const ran = [v.model ? modelName(v.model) : "",
      row.seconds != null ? fill(T.seconds, { n: Math.max(1, Math.round(row.seconds)) }) : "",
      row.usedRef ? T.withRef : ""].filter(Boolean).join(" · ");
    if (ran) facts.push(ran);
  }
  const reason = row.status === "done" && v
    ? (v.reasons?.[lang] || v.reasons?.uz || v.reasons?.ru || v.reasons?.en || "")
    : row.status === "error" ? errorText(row.error, T, t) : "";
  const detail = row.status === "error" && row.error?.code === "ai" ? row.error.message : "";

  // A failed check is retried where it failed; a photo the server could not
  // read fails the same way twice, so it offers nothing.
  const retry = row.status === "error" && !["bad_photo", "too_many"].includes(row.error?.code);
  const chips = row.status === "done" ? (v?.findings || []) : [];
  const body = !!(reason || detail || chips.length || facts.length || retry);

  // Three columns — photo · text · ⋮. From sm up the text column holds the
  // headline and everything under it; on a phone only the headline sits beside
  // the photo and the rest takes the row's whole width (a sentence in the 170px
  // left between a thumbnail and a menu wrapped into six lines).
  return (
    <li className="rounded-xl p-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 sm:gap-y-1"
      style={{ background: "var(--bg-inner)" }}>
      <div className={`sm:row-span-2 ${many ? "grid grid-cols-2 gap-1 w-[92px]" : ""}`}>
        {row.urls.map((url, i) => (
          <button key={url} type="button" onClick={() => onZoom(row.id, i)}
            aria-label={fill(T.zoom, { n: i + 1 })}
            className={`block rounded-lg overflow-hidden cursor-zoom-in ${many ? "w-[44px] h-[44px]" : "w-16 h-16"}`}
            style={{ border: "1px solid var(--border)" }}>
            <img src={url} alt="" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      <div className="min-w-0 self-center sm:self-start flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
        {head}
        <span className="text-xs truncate min-w-0" style={{ color: "var(--text-3)" }} title={names}>{names}</span>
      </div>
      <ActionMenu label={fill(T.menu, { name: names })} className="sm:row-span-2" items={[
        { key: "rerun", label: T.rerun, icon: RotateCcw, onSelect: onRerun,
          disabled: busy || row.status === "waiting" || row.status === "running" },
        !many && { key: "clean", label: T.asClean, icon: ImagePlus, onSelect: () => onRef("clean") },
        !many && { key: "dirty", label: T.asDirty, icon: ImagePlus, onSelect: () => onRef("dirty") },
        { key: "remove", label: T.remove, icon: Trash2, tone: "danger", onSelect: onRemove },
      ]} />
      {body && (
        <div className="col-span-3 sm:col-span-1 sm:col-start-2 min-w-0 space-y-1">
          {reason && (
            <p className="text-sm leading-snug break-words" style={{ color: "var(--text-1)" }}>{reason}</p>
          )}
          {detail && (
            <p className="text-xs leading-snug break-words" style={{ color: "var(--text-3)" }}>{detail}</p>
          )}
          {chips.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 pt-0.5">
              {chips.map((f) => {
                const ink = f.size === "heavy" ? BAD : f.size === "patch" ? WARN : "var(--text-2)";
                return (
                  <li key={`${f.part}-${f.residue}`} className="text-[11px] px-2 py-0.5 rounded-md"
                    style={{ border: "1px solid var(--border)", color: ink }}>
                    {fill(T.finding, {
                      part: T.part[f.part] || f.part, residue: T.residue[f.residue] || f.residue,
                      size: T.size[f.size] || f.size,
                    })}
                  </li>
                );
              })}
            </ul>
          )}
          {facts.length > 0 && (
            <p className="text-xs leading-relaxed break-words" style={{ color: "var(--text-3)" }}>{facts.join("  ·  ")}</p>
          )}
          {retry && (
            <div className="pt-1">
              <Button size="md" variant="secondary" icon={<RotateCcw size={13} />} disabled={busy} onClick={onRerun}>
                {T.rerun}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * `feature` — the «equipment» row of the tab's payload ({keyRef, …});
 * `runsOn` — «Claude · Sonnet 5.5», what it runs on now; `featureName` — the
 * row's own name, for the «switched off» sentence; `modelName(id)` — a
 * model's label (a row names the model that judged IT, which is the point of
 * re-running after a model change); `onUsed` — a call was made (the tab's
 * counters moved); `toast` — the page's one toast.
 */
export default function EquipmentTry({ feature, runsOn, featureName, modelName = (id) => id, onUsed, toast }) {
  const T = useEquipmentTryText();
  const off = !feature?.keyRef;

  const [rows, setRows] = useState([]);
  const [name, setName] = useState("");
  const [inv, setInv] = useState("");
  const [mode, setMode] = useState("each");
  const [ref, setRef] = useState(null);      // {file, url, state}
  const [zoom, setZoom] = useState(null);    // {id, i}

  // The queue lives outside React's state: a finished check starts the next
  // one whatever render the list is on.
  const queue = useRef([]);
  const active = useRef(0);
  const alive = useRef(true);
  const urls = useRef(new Set());
  const [flying, setFlying] = useState(0);
  const mint = (file) => { const u = URL.createObjectURL(file); urls.current.add(u); return u; };
  const drop = (u) => { if (urls.current.delete(u)) URL.revokeObjectURL(u); };
  useEffect(() => {
    alive.current = true;
    const mine = urls.current;
    return () => { alive.current = false; mine.forEach((u) => URL.revokeObjectURL(u)); mine.clear(); };
  }, []);

  const patch = (id, next) => {
    if (alive.current) setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...next } : r)));
  };
  const run = async (job) => {
    patch(job.id, { status: "running", error: null });
    const fd = new FormData();
    job.files.forEach((f) => fd.append("photos", f, f.name));
    if (job.name) fd.append("name", job.name);
    if (job.inv) fd.append("inv", job.inv);
    if (job.ref) {
      fd.append("reference", job.ref.file, job.ref.file.name);
      fd.append("reference_state", job.ref.state);
    }
    try {
      const { data } = await api.post("/api/admin/ai/equipment/try", fd);
      patch(job.id, { status: "done", verdict: data.verdict, seconds: data.seconds, usedRef: data.references > 0 });
      onUsed?.();
    } catch (e) {
      // `utils/api` flattens `detail` to text; the structure stays in `detail_raw`.
      const raw = e?.response?.data?.detail_raw;
      patch(job.id, {
        status: "error", verdict: null,
        error: raw && typeof raw === "object" && !Array.isArray(raw) ? raw
          : { code: e?.response ? "other" : "network" },
      });
      if (raw?.code === "ai") onUsed?.();
    }
  };
  const pump = () => {
    while (active.current < PARALLEL && queue.current.length) {
      const job = queue.current.shift();
      active.current += 1;
      setFlying(active.current + queue.current.length);
      run(job).finally(() => {
        active.current -= 1;
        if (!alive.current) return;
        setFlying(active.current + queue.current.length);
        pump();
      });
    }
  };
  const enqueue = (jobs) => { queue.current.push(...jobs); setFlying(active.current + queue.current.length); pump(); };
  const settings = () => ({ name: name.trim(), inv: inv.trim(), ref });

  const onFiles = (files) => {
    if (off || !files.length) return;
    const groups = mode === "one" ? [files.slice(0, MAX_PHOTOS)] : files.map((f) => [f]);
    if (mode === "one" && files.length > MAX_PHOTOS) {
      toast?.(fill(T.tooMany, { n: MAX_PHOTOS, m: files.length - MAX_PHOTOS }), "warning");
    }
    const made = groups.map((g) => ({ id: nextId(), files: g, urls: g.map(mint), status: "waiting" }));
    setRows((rs) => [...rs, ...made]);
    const s = settings();
    enqueue(made.map((r) => ({ id: r.id, files: r.files, ...s })));
  };
  const rerun = (row) => {
    patch(row.id, { status: "waiting", error: null });
    enqueue([{ id: row.id, files: row.files, ...settings() }]);
  };
  const remove = (row) => {
    queue.current = queue.current.filter((j) => j.id !== row.id);
    setFlying(active.current + queue.current.length);
    row.urls.forEach(drop);
    setRows((rs) => rs.filter((r) => r.id !== row.id));
    setZoom((z) => (z?.id === row.id ? null : z));
  };
  const clear = () => {
    queue.current = [];
    setFlying(active.current);
    rows.forEach((r) => r.urls.forEach(drop));
    setRows([]);
    setZoom(null);
  };
  const makeRef = (row, state) => {
    if (ref) drop(ref.url);
    const file = row.files[0];
    setRef({ file, url: mint(file), state });   // its own URL: the row may be removed
    toast?.(T.refSet, "success");
  };
  const clearRef = () => { if (ref) drop(ref.url); setRef(null); };

  const done = rows.filter((r) => r.status === "done");
  const count = (s) => done.filter((r) => r.verdict?.status === s).length;
  const zoomRow = zoom ? rows.find((r) => r.id === zoom.id) : null;
  const zoomSrc = zoomRow ? zoomRow.urls[zoom.i] : (zoom?.url || null);

  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={ScanSearch} title={T.title} subtitle={T.subtitle}
        right={runsOn ? <span className="text-xs truncate max-w-[60%]" style={{ color: "var(--text-3)" }} title={runsOn}>{runsOn}</span> : null} />
      <div className="p-4 sm:p-5 space-y-4">
        {off && (
          <p className="text-sm leading-snug px-3.5 py-2.5 rounded-xl" role="status"
            style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
            {fill(T.off, { f: featureName })}
          </p>
        )}

        <UploadDropzone accept={{ "image/*": [] }} multiple disabled={off} onFiles={onFiles}
          label={T.drop} activeLabel={T.dropActive} hint={T.dropHint} className="[&>div]:py-5" />

        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label={T.name} hint={T.nameHint} alignTop>
            <input className={inputCls} style={inputStyle} value={name} maxLength={200} disabled={off}
              placeholder={T.namePh} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={T.inv} hint={T.invHint} alignTop>
            <input className={inputCls} style={inputStyle} value={inv} maxLength={40} disabled={off}
              inputMode="numeric" placeholder={T.invPh} onChange={(e) => setInv(e.target.value)} />
          </FormField>
          <FormField label={T.mode} hint={fill(T.modeHint, { n: MAX_PHOTOS })} alignTop>
            <SegmentedToggle fill value={mode} onChange={setMode}
              options={[["each", T.modeEach], ["one", T.modeOne]]} />
          </FormField>
          <FormField label={T.ref} hint={T.refHint} alignTop>
            <div className="flex items-center gap-2 px-2.5 rounded-xl min-w-0"
              style={{ height: 38, background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
              {ref ? (
                <>
                  <button type="button" onClick={() => setZoom({ url: ref.url })} aria-label={fill(T.zoom, { n: 1 })}
                    className="w-6 h-6 rounded-md overflow-hidden flex-shrink-0 cursor-zoom-in">
                    <img src={ref.url} alt="" className="w-full h-full object-cover" />
                  </button>
                  <span className="text-sm truncate min-w-0 flex-1" style={{ color: "var(--text-1)" }} title={ref.file.name}>
                    {ref.state === "dirty" ? T.refDirty : T.refClean}
                    <span style={{ color: "var(--text-3)" }}>{` · ${ref.file.name}`}</span>
                  </span>
                  <Button size="sm" variant="ghost" aria-label={T.refClear} title={T.refClear}
                    icon={<X size={14} />} onClick={clearRef} />
                </>
              ) : (
                <span className="text-sm truncate" style={{ color: "var(--text-3)" }}>{T.refNone}</span>
              )}
            </div>
          </FormField>
        </div>

        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 min-h-[30px]">
              <span className="text-xs tabular-nums" style={{ color: "var(--text-2)" }} role="status" aria-live="polite">
                {fill(T.sum, { clean: count("clean"), dirty: count("dirty"), other: count("unclear") })}
              </span>
              <Button size="md" variant="ghost" onClick={clear}>{T.clear}</Button>
            </div>
            <ul className="space-y-2">
              {rows.map((r) => (
                <Row key={r.id} row={r} T={T} busy={off} modelName={modelName}
                  onZoom={(id, i) => setZoom({ id, i })}
                  onRerun={() => rerun(r)} onRef={(state) => makeRef(r, state)} onRemove={() => remove(r)} />
              ))}
            </ul>
          </div>
        )}
      </div>
      <Lightbox src={zoomSrc} onClose={() => setZoom(null)} prevLabel={T.prev} nextLabel={T.next}
        onPrev={zoomRow && zoom.i > 0 ? () => setZoom({ id: zoom.id, i: zoom.i - 1 }) : undefined}
        onNext={zoomRow && zoom.i < zoomRow.urls.length - 1 ? () => setZoom({ id: zoom.id, i: zoom.i + 1 }) : undefined} />
      <span className="sr-only" aria-live="polite">{flying > 0 ? T.running : ""}</span>
    </section>
  );
}
