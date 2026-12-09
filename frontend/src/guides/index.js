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
};

export const guidePath = (slug) => `/education/guide/${slug}`;
