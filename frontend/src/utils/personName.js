// A person's DB name written surname-first with an optional patronymic
// («Radjapov Shuxrat Raxim O'g'li») → «R. Shuxrat»: enough to tell two people
// apart in a dense column or a chart axis, with the full spelling one hover
// away wherever the caller keeps it. Applied AFTER `tl()`, or the initial
// would be in a different script from the name standing beside it. A
// single-word name is left exactly as it is: there is no surname to shorten,
// and an initial on its own names nobody.
//
// ONE definition — the ARC register's owner columns and the ARC analysis
// charts both read it, and two spellings of «how a name shortens» is how a
// chart row and the table cell it drills into stop looking like one person.
//
// A brigadir with a unit on each shift is «Artikova Masuda · 2-smena» (backend
// `unit_twins.shift_labels`): the tag is what tells the two units apart, so it
// is never shortened away.
export const shortPerson = (name) => {
  const [who, ...tag] = String(name || "").split(" · ");
  const p = who.trim().split(/\s+/).filter(Boolean);
  const short = p.length < 2 ? p[0] || "" : `${p[0][0].toUpperCase()}. ${p[1]}`;
  return [short, ...tag].filter(Boolean).join(" · ");
};

// The other way round — the SURNAME kept whole and the given name down to an
// initial: «Ortiqova Mohlaroyim Ziodullo Qizi» → «Ortiqova M.». A phone's name
// column, where rows are sorted by surname and the surname is what tells two
// of them apart (/leaders' day calendar, /zagruzka's grids). Applied after
// `tl()`, and a single-word name is left as it is, like `shortPerson`.
export const surnameInitial = (name) => {
  const p = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return p[0] || String(name ?? "");
  return `${p[0]} ${p[1][0].toUpperCase()}.`;
};

// …and the third form — the GIVEN name first and whole, the surname down to
// its initial: «Raimov Dilmurod Karim o'g'li» → «Dilmurod R.». How people at
// the plant call each other; for a short list of colleagues where the first
// name is what a reader looks for («Texnologlar biriktiruvi»). Applied after
// `tl()`; only for a name KNOWN to be written surname-first (the Verifix
// directory's form) — a typed «Basida opa» would come out «opa B.». An Uzbek
// letter written with two signs stays one letter: «Shodiyev» → «Sh.»,
// «O'razov» → «O'.». A single-word name is left as it is.
const TWO_SIGN = /^(sh|ch|[og]['ʻʼ’‘`])/i;
export const givenInitial = (name) => {
  const p = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return p[0] || String(name ?? "");
  const two = p[0].match(TWO_SIGN)?.[0];
  const first = two ? two[0].toUpperCase() + two.slice(1).toLowerCase() : p[0][0].toUpperCase();
  return `${p[1]} ${first}.`;
};

// Soft hyphens inside a VERY long word (13+ letters — longer than a name
// column holds on a 320px phone; at least four letters kept on each side), so
// it breaks WITH a visible hyphen instead of being cut or breaking silently,
// which turned «Abdurakhmonova» into «Abdurakhmono va…», i.e. «… and …».
// Shorter words get none: a hyphen is honoured greedily, so «Gulchehra» would
// split even where it fits a line of its own. Invisible wherever the word fits.
// (The «Smena hisoboti» board's name column and /worker-concerns' phone rows.)
const SHY = "\u00AD";
export const softHyphenate = (s) => String(s ?? "").replace(/\S{13,}/g, (w) => [...w]
  .map((ch, i, a) => (i >= 4 && a.length - i >= 4 ? SHY + ch : ch)).join(""));

// Verifix spells names in CAPITALS («QODIROVA DILNOZA BAXTIYOR QIZI»); a
// shouted name reads in title case (only the first letter of each word is
// raised, /kelish's rule, so «O'G'LI» reads «O'g'li»). A name already in mixed
// case is left exactly as typed. ONE rule — the «Xodim kartasi» hero and the
// assessment's candidate both read it.
export function nameCase(s) {
  const v = String(s || "");
  if (/\p{Ll}/u.test(v)) return v;
  return v.toLocaleLowerCase().replace(/(^|[\s-])(\S)/gu, (_, a, b) => a + b.toLocaleUpperCase());
}
