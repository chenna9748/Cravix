import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { apiRequest } from "../services/api.js";
import { earningsMoney } from "../utils/earnings.js";
import { Heading, dateTime } from "./shared.jsx";

export default function OwnerPayouts() {
  const { restaurant } = useOutletContext();
  const [data, setData] = useState(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const path = `/staff/restaurants/${encodeURIComponent(restaurant.id)}/payouts`;
  const refresh = useCallback(async () => {
    const result = await apiRequest(path);
    setData(result);
    setError("");
  }, [path]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await apiRequest(path);
        if (active) { setData(result); setError(""); }
      } catch (err) {
        if (active) { setData(null); setError(err.message); }
      }
    }
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [path]);

  async function submit(event) {
    event.preventDefault();
    setMessage("");
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      setError("Enter an amount with at most two decimal places.");
      return;
    }
    const [rupees, fraction = ""] = amount.split(".");
    const amountPaise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > data.balance.availablePaise) {
      setError("Enter an amount greater than zero and no more than the available balance.");
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(path, { method: "POST", body: { amountPaise } });
      setAmount("");
      setData(null);
      setMessage("Payout request submitted for admin review. No transfer has been made.");
      try { await refresh(); } catch (err) { setError(`Request submitted, but the balance could not be refreshed: ${err.message}`); }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const pending = data?.requests.some((request) => request.status === "pending");
  return <>
    <Heading title="Payout requests" description="Request a manual payout from your available online earnings." />
    <div className="owner-alert">Delivered paid online orders contribute discounted food, less 10% commission. For cash-on-delivery orders, that commission and the platform fee are deducted. Historical orders retain their original charges and calculation. Pending and paid requests reduce the balance. Test payments are not real funds; the admin must verify settlements and arrange payment separately.</div>
    {error && <div className="owner-alert" role="alert">{error} <button type="button" onClick={() => refresh().catch((err) => setError(err.message))}>Retry refresh</button></div>}
    {message && <p role="status">{message}</p>}
    {!data ? <div className="owner-empty">{error ? "Payout information is unavailable." : "Loading payout information..."}</div> : <>
      <div className="owner-stats">
        <div className="owner-stat"><span>Delivered paid online net</span><b>{earningsMoney(data.balance.onlineNetPaise)}</b></div>
        <div className="owner-stat"><span>COD commission and platform charges deducted</span><b>{earningsMoney(data.balance.codCommissionPaise)}</b></div>
        <div className="owner-stat"><span>Pending and paid requests</span><b>{earningsMoney(data.balance.reservedPaise)}</b></div>
        <div className="owner-stat"><span>Available to request</span><b>{earningsMoney(data.balance.availablePaise)}</b></div>
      </div>
      {data.balance.balancePaise < 0 && <div className="owner-alert">The balance is short by {earningsMoney(-data.balance.balancePaise)} after COD deductions and requests. No payout is currently available.</div>}
      <section className="owner-panel"><div className="owner-section-head"><h2>Request payout</h2></div>
        {pending ? <p className="owner-hint">A request is awaiting admin review. You can make another request after it is resolved.</p>
          : <form className="owner-form" onSubmit={submit}><label>Amount (₹)<input type="number" min="0.01" step="0.01" max={data.balance.availablePaise / 100} value={amount} onChange={(event) => setAmount(event.target.value)} required /></label><div><button className="owner-button" type="submit" disabled={submitting || data.balance.availablePaise === 0}>{submitting ? "Submitting..." : "Request payout"}</button></div></form>}
      </section>
      <section className="owner-panel"><div className="owner-section-head"><h2>Request history</h2></div>
        {data.requests.length ? <div className="owner-table-wrap"><table className="owner-table"><thead><tr><th>Requested</th><th>Amount</th><th>Status</th><th>Resolved</th></tr></thead><tbody>{data.requests.map((request) => <tr key={request.id}><td>{dateTime(request.requestedAt)}</td><td>{earningsMoney(request.amountPaise)}</td><td>{request.status === "paid" ? "Marked paid manually" : request.status}</td><td>{request.resolvedAt ? dateTime(request.resolvedAt) : "—"}</td></tr>)}</tbody></table></div> : <div className="owner-empty">No payout requests yet.</div>}
      </section>
    </>}
  </>;
}
