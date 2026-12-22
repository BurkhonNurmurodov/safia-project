// What stands behind a profile's Verifix position and department
// (backend `services/profile_post.py`) in one line: WHO on Verifix they were
// read from and how that person was found — or why there is nobody.
const WHY = ["no_read", "untied", "ambiguous", "not_working", "not_found"];

export function postNote(post, t, { tl, tx }) {
  if (!post) return "";
  if (post.why) return t(`profile.post.why.${WHY.includes(post.why) ? post.why : "not_found"}`);
  return [
    `Verifix: ${tl(post.name)}`,
    post.seat ? tx(post.seat) : null,
    post.by === "name" ? t("profile.post.byName") : null,
    post.left ? t("profile.post.left") : null,
    !post.job && !post.dept ? t("profile.post.blank") : null,
  ].filter(Boolean).join(" · ");
}
