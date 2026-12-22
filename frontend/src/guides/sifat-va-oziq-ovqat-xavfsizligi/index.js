// «Sifat va oziq-ovqat xavfsizligi» — the quality and food-safety handbook
// (GHP · GMP · 5S) for production staff — its HACCP section moved into
// ../haccp-sifat-va-oziq-ovqat-xavfsizligi on 2026-12-22 — as ONE document for an
// <iframe srcdoc> (why not an .html of its own: ../mehnat-muhofazasi/index.js).
import html from "./guide.html?raw";
import crd from "./img/crd.jpg";
import hero from "./img/hero.jpg";
import logo from "./img/logo.png";
import s1 from "./img/s1.jpg";
import s2 from "./img/s2.jpg";
import s3 from "./img/s3.jpg";
import s4 from "./img/s4.jpg";
import s5 from "./img/s5.jpg";
import s6 from "./img/s6.jpg";
import { withPictures } from "../srcdoc";

export default withPictures(html, {
  "crd.jpg": crd, "hero.jpg": hero, "logo.png": logo,
  "s1.jpg": s1, "s2.jpg": s2, "s3.jpg": s3, "s4.jpg": s4, "s5.jpg": s5, "s6.jpg": s6,
});
