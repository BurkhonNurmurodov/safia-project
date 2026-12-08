import { useState } from "react";
import SegmentedToggle from "./SegmentedToggle";
import { useLang } from "../../context/LangContext";

/**
 * LangTextInput — THE template for a text field that exists in all four UI
 * languages (workshop names, and any future per-language label the user types).
 *
 * Never stack one input per language: the field shows a `SegmentedToggle` of
 * language tabs plus ONE input for the selected tab, so a four-language field
 * costs a single row of vertical space instead of four.
 *
 * Every language is optional. `fallbackLang` (Russian — the language the plant
 * actually fills in) is the one that gets displayed when the viewer's language
 * is blank, so an empty tab shows the fallback text as its PLACEHOLDER: the
 * editor sees exactly what the app will render there without that text being
 * saved into the column. The tabs themselves stay plain — no filled/empty
 * markers — deliberately.
 *
 * Props:
 *   langs        – tab order (default: the app's canonical uz · uz_cyrl · ru · en)
 *   defaultLang  – tab opened first (default "ru", the fallback language)
 *   value        – { <lang>: text } — missing / "" means "not set" for that language
 *   onChange     – (lang, text) => void, fired for the edited language only
 *   fallbackLang – language whose text placeholders the empty tabs ("ru")
 *   placeholder  – shown when the fallback language is empty too
 *   placeholderFn – (lang) => string, for fields whose empty state previews
 *                  something computed rather than the Russian text — e.g. a
 *                  transliteration of the canonical name. Takes precedence over
 *                  the fallback preview for the languages it answers for.
 *   action       – node rendered to the right of the input for the ACTIVE tab
 *                  (e.g. a "transliterate into this language" button). This is
 *                  what lets per-language name editors adopt the template
 *                  instead of forking it into one stacked input per language.
 *   hint         – false to drop the "empty → Russian is shown" explainer line
 *   readOnlyLangs – languages whose text is not the editor's to type (shown,
 *                  selectable, read-only on a recessed fill) — the cell form's
 *                  Russian name, which the Verifix live sync keeps. Say WHY in
 *                  the surrounding FormField's `hint`.
 *   rows         – a number makes the field MULTI-LINE: a textarea of that
 *                  many rows (resizable, 16px below sm so a phone never zooms)
 *                  for prose kept in four languages — a bank question and its
 *                  expected answer («Nomzodlarni baholash», 2026-12-08).
 *   maxLength    – passed to the input / textarea.
 *   className    – extra wrapper classes (spacing only)
 */

const LANG_LABEL = { uz: "UZ", uz_cyrl: "ЎЗ", ru: "RU", en: "EN" };
const LANG_TITLE = { uz: "O‘zbekcha", uz_cyrl: "Ўзбекча", ru: "Русский", en: "English" };

const DEFAULT_LANGS = ["uz", "uz_cyrl", "ru", "en"];

const inputCls = "w-full rounded-lg px-2.5 py-2 text-xs focus:outline-none";
const inputStyle = {
  background: "var(--input-bg)",
  border: "1px solid var(--border-md)",
  color: "var(--text-1)",
};

export default function LangTextInput({
  langs = DEFAULT_LANGS,
  defaultLang = "ru",
  value = {},
  onChange,
  fallbackLang = "ru",
  placeholder = "",
  placeholderFn = null,
  action = null,
  hint = true,
  readOnlyLangs = [],
  autoFocus = false,
  rows = 0,
  maxLength,
  className = "",
}) {
  const { t } = useLang();
  const [active, setActive] = useState(
    langs.includes(defaultLang) ? defaultLang : langs[0]
  );

  const current = value[active] || "";
  const locked = readOnlyLangs.includes(active);
  const fallback = (value[fallbackLang] || "").trim();
  const computed = placeholderFn ? (placeholderFn(active) || "").trim() : "";
  // An empty non-fallback tab previews the Russian text rather than saving it —
  // unless placeholderFn answers for this language, which wins because it
  // previews what the app would actually derive.
  const showFallback = !computed && active !== fallbackLang && !!fallback;
  const shownPlaceholder = computed || (showFallback ? fallback : placeholder);

  return (
    <div className={className}>
      <SegmentedToggle
        size="sm"
        fill
        value={active}
        onChange={setActive}
        options={langs.map((l) => ({
          value: l,
          label: LANG_LABEL[l] || l.toUpperCase(),
          title: LANG_TITLE[l] || l,
        }))}
      />
      <div className={`mt-2 flex gap-1.5 ${rows ? "items-start" : "items-center"}`}>
        {(() => {
          const shared = {
            value: current,
            onChange: (e) => { if (!locked) onChange?.(active, e.target.value); },
            readOnly: locked,
            "aria-readonly": locked || undefined,
            placeholder: shownPlaceholder,
            maxLength,
            style: locked
              ? { ...inputStyle, background: "var(--bg-inner)", color: "var(--text-2)", cursor: "default" }
              : inputStyle,
            autoFocus: autoFocus && !locked,
          };
          return rows
            ? <textarea {...shared} rows={rows}
                className={inputCls.replace("text-xs", "text-base sm:text-sm leading-relaxed") + " flex-1 min-w-0 resize-y"} />
            : <input type="text" {...shared} className={inputCls + " flex-1 min-w-0"} />;
        })()}
        {typeof action === "function" ? action(active) : action}
      </div>
      {hint && showFallback && !current && (
        <p className="mt-1 text-[10px] leading-snug" style={{ color: "var(--text-4)" }}>
          {t("ui.langInput.ruFallback")}
        </p>
      )}
    </div>
  );
}
