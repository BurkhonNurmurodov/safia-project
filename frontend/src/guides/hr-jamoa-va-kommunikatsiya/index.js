// «HR: jamoa va kommunikatsiya» — HR's handbook on teamwork and communication
// for Safia staff and managers (culture, motivation, Safia Coins and KPI, the
// employee's road with the mentor and the pay-rise attestation, communication
// and hard situations, a self-check), as ONE document for an <iframe srcdoc>
// (why not an .html of its own: ../mehnat-muhofazasi/index.js).
import html from "./guide.html?raw";
import attest from "./img/attest.jpg";
import coins from "./img/coins.jpg";
import crd from "./img/crd.jpg";
import hero from "./img/hero.jpg";
import logo from "./img/logo.png";
import s1 from "./img/s1.jpg";
import s2 from "./img/s2.jpg";
import s3 from "./img/s3.jpg";
import s4 from "./img/s4.jpg";
import ustoz from "./img/ustoz.jpg";
import { withPictures } from "../srcdoc";

export default withPictures(html, {
  "attest.jpg": attest, "coins.jpg": coins, "crd.jpg": crd, "hero.jpg": hero, "logo.png": logo,
  "s1.jpg": s1, "s2.jpg": s2, "s3.jpg": s3, "s4.jpg": s4, "ustoz.jpg": ustoz,
});
