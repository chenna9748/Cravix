import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { readStorage, storageKeys, writeStorage } from "../services/storage.js";
import { newPendingOrders, playOrderSound } from "./orderAlerts.js";

export function useOwnerOrderAlerts(orders, ownerId) {
  const preferenceKey = `${storageKeys.orderSound}.${ownerId}`;
  const [initialPreference] = useState(() => {
    try {
      const value = readStorage(preferenceKey, true);
      if (typeof value !== "boolean") throw new Error("The saved sound preference is invalid.");
      return { enabled: value, error: "" };
    } catch (error) {
      return { enabled: true, error: `Could not read the saved order sound preference: ${error.message}` };
    }
  });
  const seen = useRef(new Set());
  const audio = useRef(null);
  const soundEndsAt = useRef(0);
  const enabledRef = useRef(initialPreference.enabled);
  const readyRef = useRef(false);
  const mounted = useRef(false);
  const starting = useRef(false);
  const [enabled, setEnabled] = useState(initialPreference.enabled);
  const [ready, setReady] = useState(false);
  const [activating, setActivating] = useState(false);
  const [soundError, setSoundError] = useState("");
  const [storageError, setStorageError] = useState(initialPreference.error);
  const [alerts, setAlerts] = useState([]);
  const hasPending = orders?.some((order) => order.status === "placed") || false;
  const pendingRef = useRef(hasPending);
  pendingRef.current = hasPending;

  const playSoundIfReady = useCallback(() => {
    if (audio.current?.state === "running" && audio.current.currentTime < soundEndsAt.current) return;
    soundEndsAt.current = playOrderSound(audio.current);
  }, []);

  const playAlert = useCallback(() => {
    if (!enabledRef.current || !readyRef.current) return;
    try {
      playSoundIfReady();
    } catch (error) {
      readyRef.current = false;
      setReady(false);
      setSoundError(`Could not play the order alert: ${error.message}`);
    }
  }, [playSoundIfReady]);

  const activateSound = useCallback(async (allowResume = true, testSound = false) => {
    if (!enabledRef.current || starting.current) return;
    let context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error("This browser does not support order sound.");
      if (!audio.current || audio.current.state === "closed") {
        audio.current = new AudioContext();
        soundEndsAt.current = 0;
        const current = audio.current;
        current.onstatechange = () => {
          if (!mounted.current || audio.current !== current || !enabledRef.current) return;
          if (current.state !== "running") {
            readyRef.current = false;
            setReady(false);
          } else if (!starting.current) {
            readyRef.current = true;
            setReady(true);
            setSoundError("");
            if (pendingRef.current) playAlert();
          }
        };
      }
      context = audio.current;
      if (context.state !== "running" && !allowResume) return;
      starting.current = true;
      if (allowResume) setActivating(true);
      if (context.state !== "running") {
        let timeout;
        try {
          await Promise.race([
            context.resume(),
            new Promise((_, reject) => { timeout = window.setTimeout(() => reject(new Error("Browser audio did not start. Tap to retry.")), 3000); }),
          ]);
        } finally {
          window.clearTimeout(timeout);
        }
      }
      if (!mounted.current || audio.current !== context || !enabledRef.current) return;
      if (context.state !== "running") throw new Error("Browser audio is paused. Tap to retry.");
      readyRef.current = true;
      setReady(true);
      setSoundError("");
      if (testSound || pendingRef.current) playSoundIfReady();
    } catch (error) {
      if (mounted.current && (!context || audio.current === context) && enabledRef.current) {
        readyRef.current = false;
        setReady(false);
        setSoundError(`Could not activate order sound: ${error.message}`);
      }
    } finally {
      starting.current = false;
      if (mounted.current) setActivating(false);
    }
  }, [playAlert, playSoundIfReady]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      readyRef.current = false;
      const context = audio.current;
      audio.current = null;
      if (context && context.state !== "closed") {
        context.close().catch((error) => console.error("Could not close order audio:", error));
      }
    };
  }, []);

  useEffect(() => {
    if (enabled && !ready) activateSound(false);
  }, [enabled, ready, activateSound]);

  useEffect(() => {
    if (!enabled || ready) return;
    function onInteraction(event) {
      if (event.target instanceof Element && event.target.closest("[data-order-sound-switch]")) return;
      activateSound(true);
    }
    document.addEventListener("pointerdown", onInteraction);
    document.addEventListener("keydown", onInteraction);
    return () => {
      document.removeEventListener("pointerdown", onInteraction);
      document.removeEventListener("keydown", onInteraction);
    };
  }, [enabled, ready, activateSound]);

  useEffect(() => {
    function onStorage(event) {
      if (event.key !== preferenceKey) return;
      try {
        const next = event.newValue === null ? true : JSON.parse(event.newValue);
        if (typeof next !== "boolean") throw new Error("The saved sound preference is invalid.");
        enabledRef.current = next;
        setEnabled(next);
        if (!next) { readyRef.current = false; setReady(false); }
        setStorageError("");
      } catch (error) {
        setStorageError(`Could not read the saved order sound preference: ${error.message}`);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [preferenceKey]);

  useEffect(() => {
    if (!orders) return;
    const incoming = newPendingOrders(orders, seen.current);
    incoming.forEach((order) => seen.current.add(order.id));
    const pendingIds = new Set(orders.filter((order) => order.status === "placed").map((order) => order.id));
    setAlerts((previous) => [...previous.filter((order) => pendingIds.has(order.id)), ...incoming]);
    if (incoming.length) playAlert();
  }, [orders, playAlert]);

  useEffect(() => {
    if (!enabled || !ready || !hasPending) return;
    const timer = window.setInterval(playAlert, 1000);
    return () => window.clearInterval(timer);
  }, [enabled, ready, hasPending, playAlert]);

  function savePreference(next) {
    try {
      writeStorage(preferenceKey, next);
      setStorageError("");
    } catch (error) {
      setStorageError(`The order sound setting changed for this session but could not be saved: ${error.message}`);
    }
  }

  function enableSound() {
    enabledRef.current = true;
    setEnabled(true);
    savePreference(true);
    activateSound(true, true);
  }

  function disableSound() {
    enabledRef.current = false;
    readyRef.current = false;
    setEnabled(false);
    setReady(false);
    setSoundError("");
    savePreference(false);
  }

  return { enabled, ready, activating, soundError, storageError, enableSound, disableSound, activateSound, alerts, dismissAlerts: () => setAlerts([]) };
}

export default function OwnerOrderAlerts({ orderAlerts, selectRestaurant }) {
  const { soundError, storageError, enabled, ready, alerts, dismissAlerts } = orderAlerts;
  const navigate = useNavigate();
  return <>
    {soundError && <div className="owner-alert" role="alert">{soundError} <Link to="/restaurant/profile">Open settings</Link></div>}
    {storageError && <div className="owner-alert" role="alert">{storageError}</div>}
    {enabled && !ready && !soundError && <div className="owner-alert" role="status">Order sound is on, but your browser needs an interaction before it can play. Tap anywhere in this workspace.</div>}
    {alerts.length > 0 && <div className="owner-new-orders" role="status" aria-live="polite">
      <strong>{alerts.length === 1 ? "New order received" : `${alerts.length} new orders received`}</strong>
      {alerts.map((order) => <button key={order.id} type="button" onClick={() => { selectRestaurant(order.restaurantId); navigate("/restaurant/dashboard"); }}>{order.restaurantName} · {order.id} →</button>)}
      <button type="button" onClick={dismissAlerts}>Dismiss</button>
    </div>}
  </>;
}
