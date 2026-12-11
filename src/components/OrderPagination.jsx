import { useEffect, useState } from "react";

const pageSize = 10;

export function useOrderPagination(orders) {
  const [page, setPage] = useState(0);
  const pageCount = Math.ceil(orders.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);
  return {
    visibleOrders: orders.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    currentPage,
    pageCount,
    setPage,
  };
}

export function OrderPagination({ currentPage, pageCount, setPage }) {
  if (pageCount <= 1) return null;
  return <nav className="order-pagination" aria-label="Order pages">
    <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
    <span aria-live="polite">Page {currentPage + 1} of {pageCount}</span>
    <button type="button" disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
  </nav>;
}
