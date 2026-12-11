export function restaurantSalesPaise(order) {
  const totalPaise = Math.round(order.total * 100);
  return order.platformFeePaise == null ? totalPaise : totalPaise - order.platformFeePaise - order.platformGstPaise;
}

export function summarizeEarnings(orders) {
  const summary = { sales: 0, cash: 0, online: 0, other: 0, otherOrders: 0, commission: 0, net: 0 };
  for (const order of orders) {
    if (order.status !== "delivered") continue;
    const amount = Math.round(order.total * 100);
    const restaurantSales = restaurantSalesPaise(order);
    const commission = order.platformFeePaise == null ? Math.round(amount / 10) : (order.subtotal - order.discount) * 10;
    summary.sales += amount;
    summary.commission += commission;
    summary.net += restaurantSales - commission;
    if (order.paymentMethod === "Cash on delivery") summary.cash += amount;
    else if (order.paymentMethod === "UPI") summary.online += amount;
    else {
      summary.other += amount;
      summary.otherOrders += 1;
    }
  }
  return summary;
}

export function earningsMoney(paise) {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function summarizeRestaurantSales(orders, restaurantId, date) {
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const weekStart = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7);
  const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const sales = { day: 0, week: 0, month: 0, total: 0 };

  for (const order of orders) {
    if (order.restaurantId !== restaurantId || order.status !== "delivered") continue;
    const amount = restaurantSalesPaise(order);
    const created = new Date(order.createdAt);
    sales.total += amount;
    if (created >= dayStart && created < dayEnd) sales.day += amount;
    if (created >= weekStart && created < weekEnd) sales.week += amount;
    if (created >= monthStart && created < monthEnd) sales.month += amount;
  }
  return sales;
}
