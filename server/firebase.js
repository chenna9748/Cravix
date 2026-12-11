import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function firebaseAdminApp() {
  if (getApps().length) return getApp();

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required to verify Firebase ID tokens.");

  const options = { projectId };
  if (serviceAccountJson) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(serviceAccountJson);
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.");
    }
    options.credential = cert(serviceAccount);
  }
  return initializeApp(options);
}

export async function verifyFirebaseToken(token) {
  return getAuth(firebaseAdminApp()).verifyIdToken(token, true);
}

export function firebaseAuthenticationError(cause) {
  const invalidSessionCodes = [
    "auth/argument-error",
    "auth/invalid-id-token",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/user-disabled",
    "auth/user-not-found",
  ];
  const invalidSession = invalidSessionCodes.includes(cause?.code);
  return Object.assign(
    new Error(invalidSession
      ? "Your sign-in is invalid or has expired. Verify your phone number again."
      : "Phone authentication is temporarily unavailable. Please contact support."),
    { status: invalidSession ? 401 : 503, cause },
  );
}
