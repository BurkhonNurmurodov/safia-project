import { useState } from "react";

// A long list cut into pages for `Pagination`. `resetKey` is made of the filter
// and sort VALUES: when it changes the list goes back to page 1, while a
// refetch of the same rows keeps the page.
//   const { shown, pager } = usePaged(rows, `${search}|${status}`);
//   … <Pagination {...pager} />
export default function usePaged(rows, resetKey, pageSize = 50) {
  const [at, setAt] = useState({ key: resetKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(at.key === resetKey ? at.page : 1, pageCount);
  return {
    shown: rows.slice((page - 1) * pageSize, page * pageSize),
    pager: { page, pageCount, total: rows.length, pageSize, onPage: (p) => setAt({ key: resetKey, page: p }) },
  };
}
