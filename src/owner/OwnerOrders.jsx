import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Heading, OrderTable, isFinished } from "./shared.jsx";

export default function OwnerOrders({ history = false }) {
  const { orders, busy, changeOrderStatus, settleCODPayment } = useOutletContext();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const filters = history
    ? [["all", "All history"], ["delivered", "Delivered"], ["cancelled", "Cancelled / rejected"]]
    : [["all", "All orders"], ["placed", "Pending"], ["preparing", "Preparing"], ["ready", "Ready for pickup"], ["delivered", "Delivered"], ["cancelled", "Cancelled / rejected"], ["out-for-delivery", "Out for delivery"]];
  const visible = orders.filter((order) => {
    const matchesStatus = status === "all" || order.status === status || (status === "cancelled" && order.status === "rejected");
    const localDate = new Date(order.createdAt);
    const key = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, "0")}-${String(localDate.getDate()).padStart(2, "0")}`;
    return (!history || isFinished(order)) && matchesStatus && order.id.toLowerCase().includes(query.trim().toLowerCase()) && (!history || !date || key === date);
  });
  return <>
    <Heading title={history ? "Order history" : "Order management"} description={history ? "Review delivered, cancelled and rejected orders." : "Review orders and keep your customers informed."} />
    <section className="owner-panel">
      <div className="owner-filters"><label>Search order ID<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search order ID" /></label>
        <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>{filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {history && <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>}</div>
      <OrderTable key={JSON.stringify([query, status, date])} orders={visible} actions={!history} onStatus={changeOrderStatus} onSettleCOD={settleCODPayment} busy={busy} />
    </section>
  </>;
}
