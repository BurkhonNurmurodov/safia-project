import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../../utils/api";
import { useAuth } from "../../context/AuthContext";

/**
 * THE avatar for a profile, everywhere one is drawn (header, sidebar footer,
 * /profile, admin Profiles rows). Shows the profile photo when one exists,
 * otherwise initials on a hue derived from the canonical name — the same
 * fallback the header always had, so a profile without a photo looks exactly
 * as it did before photos existed.
 *
 * The photo is fetched as a BLOB through the api client (auth headers ride
 * along — a bare <img src> would arrive anonymous and 401), keyed by
 * `photoVer` so react-query caches it forever and a replaced photo busts the
 * cache by key, never by guesswork.
 *
 * …and the BROWSER keeps it too (2026-11-13): the URL names the version
 * (`?v=`), so the server marks the answer immutable and a later session reads
 * it off the disk instead of downloading every face again. That is why the
 * request carries `_browserKept` — see utils/api.js. The picture is asked for
 * at the size it is drawn (`servedSize`): a 30 px avatar in a table row was
 * the full 512 px file, twelve times the bytes it needed.
 *
 * A PROFILE'S AVATAR IS THEIR PHOTO, WHEREVER IT IS DRAWN (the operator,
 * 2026-12-05). The caller says WHO — `profileKey`, "supervisor:<unit id>" or
 * "<role>:<role_profiles id>" — and the avatar finds the photo itself: a
 * payload that already carries the photo's version passes `photoVer` (a
 * number, or null for «none»), and one that does not leaves it OUT, which
 * makes the avatar look the version up in `usePhotoVersions` — one small read
 * shared by every avatar on the page. So a new surface that draws a person
 * with a profile only has to pass their key; initials stay for a profile with
 * no photo and for a person with no profile.
 */

/** The size to ask the server for, for an avatar drawn at `size` CSS px: the
 *  smallest it serves (backend `profile_photo.SIZES`) that still covers a 2×
 *  screen. Undefined = the stored picture — a podium card, a profile hero. */
const servedSize = (size) => (size <= 48 ? 96 : size <= 96 ? 192 : undefined);

/** The caller's own profile card (profile key + photo version for the avatar,
 *  web login state, holders). ONE query shared by the header, the sidebar
 *  footer and the /profile page — same key everywhere, so it fetches once. */
export function useMyProfileDetails() {
  const { auth } = useAuth();
  return useQuery({
    queryKey: ["my-profile-details"],
    queryFn: () => api.get("/api/profiles/me/details").then((r) => r.data),
    enabled: auth?.status === "approved",
    staleTime: 60_000,
  });
}

/** Every role a profile key can name (backend `profiles.PROFILE_TYPES`). Spelled
 *  out, never «all»: the endpoint answers nothing for a word it does not know. */
const PHOTO_ROLES = "top-manager,shift-manager,supervisor,leader,admin,guest,idle-owner";

/** {profile key: photo version} for every profile that HAS a photo — ONE read
 *  under ONE key, shared by every avatar and every page that needs to know
 *  whose face is on file (a profile with no photo is absent, and is never
 *  asked for bytes). `ProfileAvatar` reads it by itself when it is given a
 *  `profileKey` and no `photoVer`; a page calls it only to decide something
 *  of its own from the answer. A photo upload or removal invalidates it. */
export const PHOTO_VERSIONS_KEY = ["profile-photo-versions"];
export function usePhotoVersions(enabled = true) {
  return useQuery({
    queryKey: PHOTO_VERSIONS_KEY,
    queryFn: () => api.get("/api/profiles/photo-versions", { params: { roles: PHOTO_ROLES } })
      .then((r) => r.data?.versions || {}),
    enabled,
    staleTime: 5 * 60_000,
    retry: 0,
  });
}

/** `photoUrl` faces (Verifix photos) are asked at most PHOTO_PARALLEL at a
 *  time per tab (2026-12-21). On 21 Dec the medical-check page asked every
 *  listed worker's face at once, and that storm emptied the server's database
 *  pool until the whole platform answered 502. A face the server refuses as
 *  busy (429) is asked again a few seconds later; the initials stand until
 *  then. A face whose avatar left the screen before its turn is never asked. */
const PHOTO_PARALLEL = 4;
let photoActive = 0;
const photoQueue = [];
function photoSlot(signal, run) {
  return new Promise((resolve, reject) => {
    const go = () => {
      if (signal?.aborted) { reject(new Error("aborted")); photoNext(); return; }
      photoActive += 1;
      run().then(resolve, reject).finally(() => { photoActive -= 1; photoNext(); });
    };
    if (photoActive < PHOTO_PARALLEL) go();
    else photoQueue.push(go);
  });
}
function photoNext() {
  if (photoActive < PHOTO_PARALLEL && photoQueue.length) photoQueue.shift()();
}
const photoRetry = (n, err) => err?.response?.status === 429 && n < 4;
const photoRetryDelay = (n) => 3000 * (n + 1) + Math.random() * 2000;

export function nameInitials(name = "") {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

/** The hue a person's initials are painted on (0–359), from their canonical
 *  name. Exported so a surface drawing that person in COLOUR elsewhere — the
 *  chat thread's name above a bubble — uses the same hue as their avatar. */
export function nameHue(name = "") {
  let hash = 0;
  for (const c of name) hash = c.charCodeAt(0) + ((hash << 5) - hash);
  return Math.abs(hash) % 360;
}

export function nameToColor(name = "") {
  return `hsl(${nameHue(name)}, 50%, 42%)`;
}

export default function ProfileAvatar({
  name = "",        // display name (initials fallback)
  colorKey,         // hue source — raw canonical name, stable across languages
  profileKey,       // "role:id" — WHO this is; enables the photo
  // The photo's version, where the payload carries it: a number = fetch that
  // photo, null / 0 = known to have none (no request at all). Left OUT
  // (undefined) the avatar looks it up itself by `profileKey`.
  photoVer,
  // An API path to fetch the photo from instead of a profile's — a person
  // with no platform profile (the «Xodim kartasi» Verifix photo,
  // /api/people/:id/photo). Same blob fetch, same initials fallback.
  photoUrl,
  size = 32,
  className = "",
  style,
  // Initials on a NEUTRAL surface instead of the name's hue — for a page whose
  // avatar is large enough that a hue with no meaning becomes the loudest
  // thing on it (the «Xodim kartasi» hero). The photo, when there is one, is
  // unchanged.
  muted = false,
  // What to draw while there is no photo (none, or not loaded yet) instead of
  // the default initials circle — for a page with an initials style of its
  // own (the /leaders ranking), so a person with no photo looks exactly as
  // they did before photos reached that page.
  fallback,
  // Initials in a SOFT tint of the name's own hue instead of the solid circle
  // (2026-12-24, moved here from «Tibbiy ko'rik» when «Kaizen loyihalari» drew
  // people the same way): a row of faces reads calm and only the status
  // colours stand out. The photo, when there is one, is unchanged.
  soft = false,
}) {
  const s = servedSize(size);
  // The version: the caller's where it gave one, else the shared lookup's.
  const lookup = Boolean(profileKey) && photoVer === undefined && !photoUrl;
  const { data: versions } = usePhotoVersions(lookup);
  const ver = lookup ? versions?.[profileKey] : photoVer;
  const { data: blob } = useQuery({
    queryKey: photoUrl ? ["avatar-url", photoUrl] : ["avatar", profileKey, ver, s ?? 0],
    queryFn: ({ signal }) =>
      (photoUrl
        ? photoSlot(signal, () => api.get(photoUrl, { responseType: "blob", signal }))
        : api.get(`/api/profiles/photo/${encodeURIComponent(profileKey)}`, {
          responseType: "blob",
          params: s ? { v: ver, s } : { v: ver },
          _browserKept: true,
        })).then((r) => r.data),
    enabled: Boolean(photoUrl || (profileKey && ver)),
    staleTime: Infinity,
    retry: photoUrl ? photoRetry : 0,
    retryDelay: photoRetryDelay,
  });

  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const base = {
    width: size,
    height: size,
    ...style,
  };

  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className={`rounded-full object-cover flex-shrink-0 select-none ${className}`}
        style={base}
      />
    );
  }

  if (fallback !== undefined) return fallback;

  if (soft) {
    const h = nameHue(colorKey || name || "");
    return (
      <span aria-hidden className={`chat-ink rounded-full flex items-center justify-center font-semibold flex-shrink-0 select-none ${className}`}
        style={{ ...base, fontSize: Math.max(9, Math.round(size * 0.36)), background: `hsla(${h}, 70%, 55%, 0.17)`, "--ink": `hsl(${h}, 72%, 58%)` }}>
        {nameInitials(name || "")}
      </span>
    );
  }

  return (
    <div
      className={`rounded-full flex items-center justify-center ${muted ? "font-medium" : "font-bold text-white"} flex-shrink-0 select-none ${className}`}
      style={{
        ...base,
        ...(muted
          ? { background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border)" }
          : { background: nameToColor(colorKey || name) }),
        fontSize: Math.max(9, Math.round(size * 0.34)),
      }}
    >
      {nameInitials(name)}
    </div>
  );
}
