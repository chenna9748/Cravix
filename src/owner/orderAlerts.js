export function newPendingOrders(orders, seen) {
  return orders.filter((order) => order.status === "placed" && !seen.has(order.id));
}

export function playOrderSound(context) {
  if (context.state !== "running") throw new Error("Order sound is paused. Enable it again.");
  const start = context.currentTime;
  for (const [offset, frequency] of [[0, 960], [0.22, 720], [0.44, 960], [0.66, 720]]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.32, start + offset + 0.02);
    gain.gain.setValueAtTime(0.32, start + offset + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.16);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.16);
  }
  return start + 0.82;
}
