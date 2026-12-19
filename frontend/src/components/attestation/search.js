// The search box's folding: case, apostrophes and the two scripts' shared
// letters out of the way, so «Oʻ», «O'» and «o» find the same person.
const CYR = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "q",
  л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ҳ: "h", ц: "ts",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

export function fold(s) {
  return String(s ?? "").toLowerCase()
    .replace(/[\u02bb\u02bc'`’‘]/g, "")
    .replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? c)
    .replace(/\s+/g, " ").trim();
}
