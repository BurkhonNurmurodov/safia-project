import { useQuery } from "@tanstack/react-query";
import api from "../utils/api";
import { useCanOpen } from "../components/people/peopleUtil";

/**
 * Which «Ta'lim» guides may this viewer open? The server's own answer
 * (`GET /api/education/guides/access`): a guide follows the audience of the
 * materials that open it (2026-12-22), so a leader picked for one opens it
 * without holding the page key «Materiallar» — and a top-manager who was not
 * picked does not.
 *
 * `can(slug)` is true, false, or null while nobody has answered. With no
 * answer to be had (offline, the server down) a holder of the page key is let
 * through, as they always were; anybody else stays null with `failed` set, for
 * the caller to say «try again» rather than «not yours».
 */
export function useGuideAccess(enabled = true) {
  const holds = useCanOpen("education-materials");
  const q = useQuery({
    queryKey: ["guide-access"],
    queryFn: () => api.get("/api/education/guides/access").then((r) => r.data),
    staleTime: 60_000,
    enabled,
  });
  const failed = !q.data && (q.isError || q.fetchStatus === "paused");
  const can = (slug) => {
    if (q.data) {
      const yes = !!(q.data.guides?.[slug] ?? q.data.other);
      // A «no» kept on the device from before is asked again before it is said.
      return yes || q.isFetchedAfterMount || !q.isFetching ? yes : null;
    }
    return failed && holds ? true : null;
  };
  return { can, failed, retry: q.refetch };
}
