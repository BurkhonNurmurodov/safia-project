// «Mehnat muhofazasi va texnik xavfsizlik» — the safety handbook as ONE
// document, ready for an <iframe srcdoc>. It travels in a JS chunk with its
// pictures as hashed /assets files, never as an .html of its own: the Android
// app serves no HTML page but index.html (docs/android.md), so a separate page
// would open the IMS inside the frame there.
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
import s7 from "./img/s7.jpg";
import { withPictures } from "../srcdoc";

export default withPictures(html, {
  "crd.jpg": crd, "hero.jpg": hero, "logo.png": logo,
  "s1.jpg": s1, "s2.jpg": s2, "s3.jpg": s3, "s4.jpg": s4, "s5.jpg": s5,
  "s6.jpg": s6, "s7.jpg": s7,
});
