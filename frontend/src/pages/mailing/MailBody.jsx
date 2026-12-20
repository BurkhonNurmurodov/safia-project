import { useEffect, useMemo, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { openExternal } from "../../utils/openLink";
import { useMailText, fill } from "./mailText";

/**
 * A letter's body.
 *
 * HTML is drawn in a frame with NO scripts (`sandbox` without allow-scripts);
 * the server has already stripped scripts, frames, forms and event handlers
 * (`mailing.clean_html`) and turned the letter's own pictures (cid:) into
 * data: URIs. Pictures from outside servers are taken out here, before the
 * frame exists: the platform's Content-Security-Policy would block them
 * anyway, and an outside picture in a letter is how a sender learns that, and
 * when, it was opened. The frame is same-origin so the page can size it to its
 * content and send its links through `openExternal` — which works the same in
 * a browser, the installed app, Telegram and the Android app.
 */
export default function MailBody({ html, text, onMailto }) {
  if (html) return <HtmlBody html={html} onMailto={onMailto} />;
  return <TextBody text={text || ""} />;
}

function prepare(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let blocked = 0;
  doc.querySelectorAll("img").forEach((img) => {
    const src = (img.getAttribute("src") || "").trim();
    if (/^(https?:)?\/\//i.test(src)) {
      blocked += 1;
      img.removeAttribute("src");
      img.removeAttribute("srcset");
      // a 1×1 tracking pixel leaves nothing; a real picture leaves its alt
      const w = Number(img.getAttribute("width") || 0);
      if (w && w <= 2) img.remove();
      else img.setAttribute("data-blocked", "1");
    }
  });
  doc.querySelectorAll("[background]").forEach((el) => el.removeAttribute("background"));
  return { body: doc.body ? doc.body.innerHTML : "", blocked };
}

const FRAME_CSS = `
html,body{margin:0;padding:0;background:#fff;color:#1f2328}
body{padding:16px 18px;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;
  overflow-wrap:anywhere;word-break:normal;overflow-x:auto}
img{max-width:100%;height:auto}
img[data-blocked]{display:inline-block;min-width:24px;min-height:16px;background:#f1f3f5;border-radius:4px}
table{max-width:100%}
pre{white-space:pre-wrap}
blockquote{margin:6px 0 6px 6px;padding-left:10px;border-left:3px solid #d0d7de;color:#57606a}
a{color:#0969da}
`;

function HtmlBody({ html, onMailto }) {
  const T = useMailText();
  const ref = useRef(null);
  const [height, setHeight] = useState(160);
  const { body, blocked } = useMemo(() => prepare(html), [html]);
  const doc = useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">`
      + `<style>${FRAME_CSS}</style></head><body>${body}</body></html>`,
    [body],
  );

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return undefined;
    let ro = null;
    let inner = null;
    const measure = () => {
      const d = frame.contentDocument;
      if (!d?.documentElement) return;
      setHeight(Math.max(60, Math.ceil(d.documentElement.scrollHeight)));
    };
    const click = (e) => {
      const a = e.target?.closest?.("a[href]");
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href") || "";
      if (/^mailto:/i.test(href)) {
        onMailto?.(decodeURIComponent(href.slice(7).split("?")[0]));
      } else if (/^https?:\/\//i.test(href)) {
        openExternal(href);
      }
    };
    const onLoad = () => {
      inner = frame.contentDocument;
      measure();
      inner?.addEventListener("click", click);
      if (typeof ResizeObserver !== "undefined" && inner?.body) {
        ro = new ResizeObserver(measure);
        ro.observe(inner.body);
      }
      // pictures change the height as they decode
      inner?.querySelectorAll("img").forEach((img) => img.addEventListener("load", measure));
    };
    frame.addEventListener("load", onLoad);
    return () => {
      frame.removeEventListener("load", onLoad);
      inner?.removeEventListener("click", click);
      ro?.disconnect();
    };
  }, [doc, onMailto]);

  return (
    <div className="space-y-2">
      {blocked > 0 && (
        <div className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
          <ImageOff size={14} aria-hidden className="flex-shrink-0" />
          <span>{fill(T.read.remote, { n: blocked })}</span>
        </div>
      )}
      <iframe
        ref={ref}
        title={T.read.files}
        sandbox="allow-same-origin"
        srcDoc={doc}
        className="w-full block rounded-xl"
        style={{ height, border: "1px solid var(--border)", background: "#fff", colorScheme: "light" }}
      />
    </div>
  );
}

const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g;

function Line({ line }) {
  const parts = line.split(URL_RE);
  return parts.map((p, i) => (i % 2 === 1 ? (
    <button key={i} type="button" onClick={() => openExternal(p)} className="underline break-all text-left"
      style={{ color: "var(--brand-text)" }}>
      {p}
    </button>
  ) : <span key={i}>{p}</span>));
}

function TextBody({ text }) {
  const lines = text.replace(/\r/g, "").split("\n");
  return (
    <div className="text-[15px] md:text-sm leading-relaxed whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>
      {lines.map((l, i) => {
        const quoted = /^\s*>/.test(l);
        return (
          <div key={i} style={quoted ? { color: "var(--text-3)", borderLeft: "3px solid var(--border)", paddingLeft: 8 } : undefined}>
            {l ? <Line line={l} /> : "\u00a0"}
          </div>
        );
      })}
    </div>
  );
}
