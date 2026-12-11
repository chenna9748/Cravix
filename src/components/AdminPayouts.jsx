import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";
import { earningsMoney } from "../utils/earnings.js";

export default function AdminPayouts() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const result = await apiRequest("/admin/payouts");
    setRequests(result);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest("/admin/payouts").then((result) => {
      if (active) setRequests(result);
    }).catch((err) => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, []);

  async function resolve(request, status) {
    if (status === "paid" && !window.confirm("Only mark this request paid after verifying funds and completing the transfer outside Cravixe. No transfer will be made here. Continue?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/admin/payouts/${encodeURIComponent(request.id)}`, { method: "PATCH", body: { status } });
      setRequests((current) => current.map((entry) => entry.id === request.id ? { ...entry, status } : entry));
      setMessage(status === "paid" ? "Request marked paid; no transfer was made by Cravixe." : "Request rejected.");
      try { await refresh(); } catch (err) { setError(`Decision saved, but the list could not be refreshed: ${err.message}`); }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="dashboard-section">
    <div className="dashboard-section-heading"><div><p className="eyebrow">MANUAL REVIEW</p><h2>Payout requests</h2></div><button className="outline-button" type="button" onClick={() => refresh().catch((err) => setError(err.message))}>Refresh</button></div>
    <p className="payout-note">Verify actual settled funds, prior payouts and bank details with the restaurant before paying outside Cravixe. Test payments are not real funds. Marking a request paid only records your decision; it does not transfer money.</p>
    {error && <p className="login-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!requests ? <div className="dashboard-empty">{error ? "Unable to load payout requests." : "Loading payout requests..."}</div>
      : !requests.length ? <div className="dashboard-empty">No payout requests yet.</div>
        : <div className="payout-list">{requests.map((request) => <div className="payout-row" key={request.id}>
          <div><b>{request.restaurantName}</b><small>{new Date(request.requestedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {request.id}</small>{request.status === "pending" && request.balance.balancePaise < 0 && <small className="login-error">Balance is short by {earningsMoney(-request.balance.balancePaise)} after pending and paid requests.</small>}</div>
          <b>{earningsMoney(request.amountPaise)}</b><span>{request.status === "paid" ? "Marked paid manually" : request.status}</span>
          {request.status === "pending" && <div className="payout-actions"><button className="outline-button" type="button" disabled={busy} onClick={() => resolve(request, "rejected")}>Reject</button><button className="primary-button" type="button" disabled={busy} onClick={() => resolve(request, "paid")}>Mark paid</button></div>}
        </div>)}</div>}
  </section>;
}
