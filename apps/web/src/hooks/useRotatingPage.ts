import { useEffect, useState } from 'react';

const PAGE_MS = 8_000;

/** Shows a list page by page: nobody can scroll a big screen. */
export function useRotatingPage<T>(items: T[], pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (pageCount === 1) return;
    const timer = setInterval(() => setTurn((current) => current + 1), PAGE_MS);
    return () => clearInterval(timer);
  }, [pageCount]);

  const page = turn % pageCount;
  return {
    pageItems: items.slice(page * pageSize, (page + 1) * pageSize),
    pageLabel: pageCount > 1 ? `第 ${page + 1} / ${pageCount} 頁` : null,
  };
}
