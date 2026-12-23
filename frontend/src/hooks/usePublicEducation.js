import { useQuery } from "@tanstack/react-query";
import api from "../utils/api";

/** «Ta'lim» as its public link opens it (`/talim/<code>`, no sign-in): the
 *  lessons and the materials, or a 404 for a replaced code. `gone` is that 404
 *  — never a dropped connection, which is `isError` alone. */
export function usePublicEducation(code) {
  const base = `/api/public/education/${encodeURIComponent(code)}`;
  const q = useQuery({
    queryKey: ["public-education", code],
    enabled: !!code,
    queryFn: () => api.get(base).then((r) => r.data),
    retry: (n, e) => e?.response?.status !== 404 && n < 2,
  });
  return {
    base, data: q.isError && q.error?.response?.status === 404 ? null : q.data,
    gone: q.error?.response?.status === 404, isError: q.isError && !q.data, refetch: q.refetch,
  };
}
