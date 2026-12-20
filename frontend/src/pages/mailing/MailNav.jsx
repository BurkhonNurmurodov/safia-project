import { Inbox, Send, FileText, Archive, ShieldAlert, Trash2, Folder, PenLine } from "lucide-react";
import Button from "../../components/ui/Button";
import ActionMenu from "../../components/ui/ActionMenu";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useMailText } from "./mailText";
import { folderLabel } from "./mailUtil";

export const ROLE_ICON = { inbox: Inbox, sent: Send, drafts: FileText, archive: Archive, junk: ShieldAlert, trash: Trash2 };

/**
 * «Mailing»'s menu, drawn INSIDE the platform's sidebar (Layout `sidebar`) —
 * the operator, 2026-12-20: «Use the current sidebar for the mail's sidebar.
 * 2 sidebars are actually a bad UX». «Yangi xat», the folders, the mailbox.
 *
 * A folder row is the sidebar's own row (`nav-item`, the 16px icon column, the
 * label folding away on the icon rail) and the open folder carries
 * `aria-current="page"`, so the sidebar's one sliding pill marks it exactly as
 * it marks a page. Unread mail is a count beside the name — a fact, not an
 * alarm, so never the red of a queue badge; on the rail, a dot.
 */
export default function MailNav({ expanded, close, folders, loading, folder, onPick, onCompose, email, accountItems }) {
  const T = useMailText();
  return (
    <>
      <div className={`pb-2 ${expanded ? "px-0.5" : "flex justify-center"}`}>
        {expanded ? (
          <Button variant="primary" size="lg" className="w-full justify-center" icon={<PenLine size={16} />}
            onClick={() => { onCompose(); close?.(); }}>
            {T.compose.title}
          </Button>
        ) : (
          <Button variant="primary" size="lg" className="w-10 !px-0 justify-center" icon={<PenLine size={16} />}
            onClick={() => onCompose()} aria-label={T.compose.title} title={T.compose.title} />
        )}
      </div>

      {loading && Array.from({ length: 6 }).map((_, i) => (
        <SkeletonBlock key={i} className={`h-9 rounded-lg ${expanded ? "" : "w-9 mx-auto"}`} />
      ))}
      {folders.map((f) => {
        const Icon = ROLE_ICON[f.role] || Folder;
        const on = f.name === folder;
        const label = folderLabel(f, T);
        const unread = f.unread > 0 && f.role !== "sent" && f.role !== "trash" && f.role !== "junk" ? f.unread : 0;
        return (
          <button key={f.name} type="button"
            onClick={() => { onPick(f.name); close?.(); }}
            aria-current={on ? "page" : undefined}
            title={!expanded ? (unread ? `${label} · ${unread}` : label) : undefined}
            className="nav-item w-full flex items-center rounded-lg text-sm transition-colors px-2.5 py-3 md:py-2"
            style={{
              gap: "12px",
              position: "relative",
              zIndex: 1,
              color: on ? "var(--brand-text)" : unread ? "var(--text-1)" : "var(--text-3)",
              fontWeight: on || unread ? 600 : undefined,
              justifyContent: !expanded ? "center" : undefined,
            }}>
            <span className="relative flex-shrink-0">
              <Icon size={16} aria-hidden />
              {unread > 0 && !expanded && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full" style={{ background: "var(--brand)" }} />
              )}
            </span>
            <span className="truncate whitespace-nowrap transition-all duration-200 flex-1 text-left"
              style={{ opacity: expanded ? 1 : 0, maxWidth: expanded ? 200 : 0, overflow: "hidden", display: "block" }}>
              {label}
            </span>
            {unread > 0 && expanded && (
              <span className="flex-shrink-0 text-xs tabular-nums" style={{ color: on ? "var(--brand-text)" : "var(--text-2)" }}>
                {unread}
              </span>
            )}
          </button>
        );
      })}

      {expanded && email && (
        <div className="flex items-center gap-1 mt-2 pt-2 pl-2.5" style={{ borderTop: "1px solid var(--border)" }}>
          <span className="text-xs truncate flex-1 min-w-0" style={{ color: "var(--text-3)" }} title={email}>{email}</span>
          <ActionMenu label={`${T.account.menu}: ${email}`} items={accountItems} />
        </div>
      )}
    </>
  );
}
