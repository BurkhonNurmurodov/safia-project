// The handbooks «Ta'lim» shows as pages of its own — `/education/guide/:slug`
// (pages/EducationGuide.jsx). A guide is a whole designed page kept in this
// folder and drawn in a frame; its language and theme follow the IMS's.
// `title` heads the app bar in each UI language; `load` fetches the document
// only when the guide is opened. A «Materiallar» link to the guide's address
// opens it here, inside the app (components/education/MaterialList.jsx).
export const GUIDES = {
  "mehnat-muhofazasi": {
    title: {
      uz: "Mehnat muhofazasi va texnik xavfsizlik",
      uz_cyrl: "Меҳнат муҳофазаси ва техник хавфсизлик",
      ru: "Охрана труда и техника безопасности",
      en: "Occupational and technical safety",
    },
    load: () => import("./mehnat-muhofazasi/index.js"),
  },
  "yacheyka-tashkil-qilish": {
    title: {
      uz: "Yacheyka tashkil qilish bo'yicha o'quv qo'llanma",
      uz_cyrl: "Ячейка ташкил қилиш бўйича ўқув қўлланма",
      ru: "Учебное пособие по организации ячейки",
      en: "Production cell set-up guide",
    },
    load: () => import("./yacheyka-tashkil-qilish/index.js"),
  },
  "kundalik-kaizen": {
    title: {
      uz: "Kundalik kaizen — liderlar uchun o'quv qo'llanma",
      uz_cyrl: "Кундалик кайдзен — лидерлар учун ўқув қўлланма",
      ru: "Ежедневный кайдзен — учебное пособие для лидеров",
      en: "Daily Kaizen — a training guide for leaders",
    },
    load: () => import("./kundalik-kaizen/index.js"),
  },
  "sifat-va-oziq-ovqat-xavfsizligi": {
    title: {
      uz: "Sifat va oziq-ovqat xavfsizligi",
      uz_cyrl: "Сифат ва озиқ-овқат хавфсизлиги",
      ru: "Качество и пищевая безопасность",
      en: "Quality and food safety",
    },
    load: () => import("./sifat-va-oziq-ovqat-xavfsizligi/index.js"),
  },
  "hr-jamoa-va-kommunikatsiya": {
    title: {
      uz: "HR: jamoa va kommunikatsiya",
      uz_cyrl: "HR: жамоа ва коммуникация",
      ru: "HR: команда и коммуникация",
      en: "HR: teamwork and communication",
    },
    load: () => import("./hr-jamoa-va-kommunikatsiya/index.js"),
  },
  "haccp-sifat-va-oziq-ovqat-xavfsizligi": {
    title: {
      uz: "HACCP: sifat va oziq-ovqat xavfsizligi",
      uz_cyrl: "HACCP: сифат ва озиқ-овқат хавфсизлиги",
      ru: "НАССР: качество и пищевая безопасность",
      en: "HACCP: quality and food safety",
    },
    load: () => import("./haccp-sifat-va-oziq-ovqat-xavfsizligi/index.js"),
  },
};

export const guidePath = (slug) => `/education/guide/${slug}`;

/** The guide an in-app address opens (`/education/guide/<slug>`, from
 *  `utils/openLink.appPath`), or null — what makes a «Materiallar» link a
 *  guide's card rather than a row. */
export function guideSlugOf(path) {
  const m = /^\/education\/guide\/([\w-]+)\/?(?:[?#].*)?$/.exec(path || "");
  return m && GUIDES[m[1]] ? m[1] : null;
}

// The thumbnails — each guide's first screen in every UI language and both
// themes (`thumbs/<lang>-<theme>.webp`, made by frontend/tools/guides/thumbs.cjs).
// Only their addresses are bundled; a card downloads the one it shows.
const THUMBS = import.meta.glob("./*/thumbs/*.webp", { eager: true, import: "default", query: "?url" });

/** The thumbnail of `slug` in the reader's language and theme — the Russian
 *  one, then any, when that pair was never made; null for none at all. */
export function guideThumb(slug, lang, theme) {
  const at = (l, t) => THUMBS[`./${slug}/thumbs/${l}-${t}.webp`];
  return at(lang, theme) || at("ru", theme) || at(lang, "dark") || at("ru", "dark")
    || Object.entries(THUMBS).find(([k]) => k.startsWith(`./${slug}/`))?.[1] || null;
}
