// A guide's document made ready for an <iframe srcdoc>: its pictures, bundled
// as hashed /assets files, put where the page names them.
//
// The written-out paths first, the map after: a dev server's address of a
// picture itself ends in «img/x.jpg» and must not be rewritten a second time.
// Function replacers: a `$` in an address must never be read as a pattern.
export function withPictures(html, IMG) {
  return html
    .replace(/\bimg\/([a-z0-9]+\.(?:jpg|png))/g, (m, f) => IMG[f] || m)
    .replace("__GUIDE_IMG__", () => JSON.stringify(IMG));
}
