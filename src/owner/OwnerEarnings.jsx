import { useOutletContext } from "react-router-dom";
import { Heading, OrderTable, money, today } from "./shared.jsx";
import { earningsMoney, restaurantSalesPaise, summarizeEarnings } from "../utils/earnings.js";

export default function OwnerEarnings() {
  const { orders } = useOutletContext();
  const completed = orders.filter((order) => order.status === "delivered");
  const earnings = summarizeEarnings(orders);
  const now = new Date();
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const sum = (list) => money(list.reduce((total, order) => total + restaurantSalesPaise(order), 0) / 100);
  const stats = [
    ["Total sales", sum(completed)], ["Today's sales", sum(completed.filter((order) => today(order.createdAt)))],
    ["This week", sum(completed.filter((order) => new Date(order.createdAt) >= weekStart))],
    ["This month", sum(completed.filter((order) => new Date(order.createdAt) >= monthStart))],
    ["Delivered orders", completed.length],
    ["Cash on delivery orders", earningsMoney(earnings.cash)], ["Online orders", earningsMoney(earnings.online)],
    ["Platform commission (10%)", earningsMoney(earnings.commission)], ["Restaurant net earnings", earningsMoney(earnings.net)],
    ...(earnings.otherOrders ? [["Other payment methods", earningsMoney(earnings.other)]] : []),
  ];
  return <>
    <Heading title="Earnings" description="A summary of delivered orders." />
    <div className="owner-stats">{stats.map(([label, value]) => <div className="owner-stat" key={label}><span>{label}</span><b>{value}</b></div>)}</div>
    <div className="owner-alert">Sales exclude platform fees and include any food GST charged on past orders. Commission is 10% of discounted food; historical orders retain their original calculation. Cash and online amounts are customer totals. Estimates are not payouts and exclude payment fees and refunds.</div>
    <section className="owner-panel"><div className="owner-section-head"><h2>Delivered orders</h2><span>Grouped by order date; not payouts</span></div><OrderTable orders={completed} /></section>
  </>;
}
