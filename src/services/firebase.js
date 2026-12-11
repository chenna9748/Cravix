import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber, signInWithCustomToken, signOut } from "firebase/auth";
import firebaseConfig, { firebasePhoneAuthConfigured } from "./firebaseConfig.js";

const auth = firebasePhoneAuthConfigured
  ? getAuth(getApps().length ? getApp() : initializeApp(firebaseConfig))
  : null;

export function createPhoneVerifier(containerId) {
  if (!auth) throw new Error("Firebase Phone Authentication is not configured.");
  return new RecaptchaVerifier(auth, containerId, { size: "compact" });
}

export function sendPhoneVerificationCode(phoneNumber, verifier) {
  if (!auth) throw new Error("Firebase Phone Authentication is not configured.");
  return signInWithPhoneNumber(auth, phoneNumber, verifier);
}

export function signInWithCustomTokenFirebase(customToken) {
  if (!auth) throw new Error("Firebase is not configured.");
  return signInWithCustomToken(auth, customToken);
}

export function observeFirebaseAuth(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export function getCurrentFirebaseUser() {
  return auth?.currentUser || null;
}

export function signOutFirebaseUser() {
  return auth ? signOut(auth) : Promise.resolve();
}
