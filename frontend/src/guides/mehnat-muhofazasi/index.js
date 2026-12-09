// «Mehnat muhofazasi va texnik xavfsizlik» — the safety handbook as ONE
// document, ready for an <iframe srcdoc>. It travels in a JS chunk with its
// pictures as hashed /assets files, never as an .html of its own: the Android
// app serves no HTML page but index.html (docs/android.md), so a separate page
// would open the IMS inside the frame there.
import html from "./guide.html?raw";
import hero from "./img/hero.jpg";
import logo from "./img/logo.png";
import s1 from "./img/s1.jpg";
import s2 from "./img/s2.jpg";
import s3 from "./img/s3.jpg";
import s4 from "./img/s4.jpg";
import s5 from "./img/s5.jpg";

const IMG = {
  "hero.jpg": hero, "logo.png": logo,
  "s1.jpg": s1, "s2.jpg": s2, "s3.jpg": s3, "s4.jpg": s4, "s5.jpg": s5,
};

// The written-out paths first, the map after: a dev server's address of a
// picture itself ends in «img/x.jpg» and must not be rewritten a second time.
// Function replacers: a `$` in an address must never be read as a pattern.
export default html
  .replace(/\bimg\/([a-z0-9]+\.(?:jpg|png))/g, (m, f) => IMG[f] || m)
  .replace("__GUIDE_IMG__", () => JSON.stringify(IMG));
