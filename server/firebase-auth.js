import { getAuth } from "firebase-admin/auth";
import { getApp, getApps, initializeApp, cert } from "firebase-admin/app";
import { readFileSync } from "fs";

let auth = null;

function firebaseAdminApp() {
  if (getApps().length) return getApp();

  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const credentialsJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  
  if (!projectId) {
    throw new Error("FIREBASE_PROJECT_ID is required");
  }

  const options = { projectId };
  
  // Try to load from JSON environment variable first (for Render/cloud deployments)
  if (credentialsJson) {
    try {
      const serviceAccount = JSON.parse(credentialsJson);
      options.credential = cert(serviceAccount);
      console.log("[firebase-auth] Firebase service account loaded from FIREBASE_SERVICE_ACCOUNT_JSON");
    } catch (error) {
      console.warn("[firebase-auth] Could not parse FIREBASE_SERVICE_ACCOUNT_JSON:", error.message);
    }
  }
  
  // Fallback to file path (for local development)
  if (credentialsPath && !options.credential) {
    try {
      const credentialsContent = readFileSync(credentialsPath, "utf8");
      const serviceAccount = JSON.parse(credentialsContent);
      options.credential = cert(serviceAccount);
      console.log("[firebase-auth] Firebase service account loaded from credentials file");
    } catch (error) {
      console.warn("[firebase-auth] Could not load credentials file:", error.message);
    }
  }

  return initializeApp(options);
}

function getFirebaseAuth() {
  if (!auth) {
    auth = getAuth(firebaseAdminApp());
    console.log("[firebase-auth] Firebase Auth initialized");
  }
  return auth;
}

// Store OTP codes in memory (for testing/demo)
// In production, use a database or Redis
const otpStore = new Map();

export async function sendOTP(phoneNumber) {
  try {
    console.log(`[firebase-auth] sendOTP called for ${phoneNumber}`);
    
    getFirebaseAuth();
    
    // Generate a 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    
    // Store OTP with 10 minutes expiry
    const expiryTime = Date.now() + 10 * 60 * 1000;
    otpStore.set(phoneNumber, { otp, expiryTime });
    
    console.log(`[firebase-auth] OTP generated for ${phoneNumber}: ${otp} (expires in 10 minutes)`);
    
    return { success: true, otp };
  } catch (error) {
    console.error("[firebase-auth] Failed to generate OTP:", error.message);
    throw new Error(`Failed to send OTP: ${error.message}`);
  }
}

export async function validateOTP(phoneNumber, otp) {
  try {
    console.log(`[firebase-auth] Validating OTP for ${phoneNumber}`);
    console.log(`[firebase-auth] Received OTP: ${otp}`);
    console.log(`[firebase-auth] OTP store keys:`, Array.from(otpStore.keys()));
    
    getFirebaseAuth();
    
    const stored = otpStore.get(phoneNumber);
    
    if (!stored) {
      console.log(`[firebase-auth] No OTP found for ${phoneNumber}`);
      throw new Error("No OTP found for this phone number");
    }
    
    console.log(`[firebase-auth] Stored OTP: ${stored.otp}`);
    console.log(`[firebase-auth] Match: ${stored.otp === otp}`);
    
    // Check if OTP has expired
    if (Date.now() > stored.expiryTime) {
      otpStore.delete(phoneNumber);
      throw new Error("OTP has expired");
    }
    
    // Check if OTP matches
    if (stored.otp !== otp) {
      throw new Error("Invalid OTP");
    }
    
    // OTP is valid, delete it
    otpStore.delete(phoneNumber);
    
    console.log(`[firebase-auth] OTP verified for ${phoneNumber}`);
    return { success: true };
  } catch (error) {
    console.error("[firebase-auth] OTP verification failed:", error.message);
    throw new Error(`OTP verification failed: ${error.message}`);
  }
}

export async function createCustomToken(phoneNumber) {
  try {
    console.log(`[firebase-auth] Creating custom token for ${phoneNumber}`);
    
    const authInstance = getFirebaseAuth();
    
    // Create or get user by phone
    let user;
    try {
      user = await authInstance.getUserByPhoneNumber(phoneNumber);
    } catch (error) {
      if (error.code === "auth/user-not-found") {
        // Create new user
        user = await authInstance.createUser({
          phoneNumber,
        });
      } else {
        throw error;
      }
    }
    
    // Create custom token
    const token = await authInstance.createCustomToken(user.uid);
    console.log(`[firebase-auth] Custom token created for ${phoneNumber}`);
    return { success: true, token, uid: user.uid };
  } catch (error) {
    console.error("[firebase-auth] Failed to create custom token:", error.message);
    throw new Error(`Failed to create custom token: ${error.message}`);
  }
}

export function getOTPForDebug(phoneNumber) {
  const stored = otpStore.get(phoneNumber);
  if (!stored) {
    return null;
  }
  if (Date.now() > stored.expiryTime) {
    otpStore.delete(phoneNumber);
    return null;
  }
  return stored.otp;
}

