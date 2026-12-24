import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Button from "./Button";
import { useLang } from "../../context/LangContext";

/**
 * THE pager for long data tables (the register-style tables that hold
 * thousands of rows and would otherwise dump everything into one DOM).
 *
 * Sits directly under a <TableCard>: range read-out on the left, page buttons
 * on the right, built from the Button template so heights match the rest of
 * the chrome. Renders nothing for a single page.
 *
 *   page      – current page, 1-based
 *   pageCount – total number of pages
 *   total     – row count across all pages (for the "x–y of N" read-out)
 *   pageSize  – rows per page
 *   onPage    – (nextPage) => void
 */
// The table this pager turns: the card around it, else the nearest one before it.
function tableOf(el) {
  const around = el?.closest("[data-table-card]");
  if (around) return around;
  for (let n = el; n && n.tagName !== "MAIN"; n = n.parentElement) {
    const prev = n.previousElementSibling;
    const card = prev?.matches("[data-table-card]") ? prev : prev?.querySelector("[data-table-card]");
    if (card) return card;
  }
  return null;
}

export default function Pagination({ page, pageCount, total, pageSize, onPage }) {
  const { t } = useLang();
  const rootRef = useRef(null);
  if (pageCount <= 1) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  // Windowed page numbers: always the first and last, plus the two neighbours
  // of the current page; the gaps collapse to an ellipsis.
  const nums = [];
  for (let i = 1; i <= pageCount; i++) {
    if (i === 1 || i === pageCount || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }

  // The table scrolls with the page, so the pager is reached at its end: a new
  // page starts from its first row, not from its last.
  const go = (n) => {
    onPage(n);
    const card = tableOf(rootRef.current);
    const main = card?.closest("main");
    if (main && card.getBoundingClientRect().top < main.getBoundingClientRect().top) card.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={rootRef} className="flex items-center justify-between gap-3 flex-wrap px-1 pt-3">
      <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
        {from}–{to} {t("pager.of")} {total.toLocaleString("ru-RU")}
      </span>
      {/* Below sm every button is a 36px square: the 26px desktop buttons
          were the smallest targets on a phone page, and a pager is pressed
          with a thumb, several times in a row. */}
      <div className="flex items-center gap-1 max-sm:gap-1.5">
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => go(page - 1)}
          aria-label={t("pager.prev")} className="max-sm:h-9 max-sm:min-w-9">
          <ChevronLeft size={14} />
        </Button>
        {nums.map((n, i) =>
          n === "…" ? (
            <span key={`gap-${i}`} className="px-1 text-[11px]" style={{ color: "var(--text-3)" }}>…</span>
          ) : (
            <Button key={n} size="sm" variant={n === page ? "primary" : "ghost"} onClick={() => go(n)}
              aria-current={n === page ? "page" : undefined}
              className="tabular-nums min-w-[30px] justify-center max-sm:h-9 max-sm:min-w-9">
              {n}
            </Button>
          )
        )}
        <Button size="sm" variant="ghost" disabled={page >= pageCount} onClick={() => go(page + 1)}
          aria-label={t("pager.next")} className="max-sm:h-9 max-sm:min-w-9">
          <ChevronRight size={14} />
        </Button>
      </div>
    </div>
  );
}
