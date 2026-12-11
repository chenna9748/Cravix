import crypto from "crypto";

const otpStore = new Map(); // In-memory store for demo (use database for production)

export function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function storeOTP(phoneNumber, otp, expirySeconds = 600) {
  const expiryTime = Date.now() + expirySeconds * 1000;
  
  // Store in memory (replace with database for production)
  otpStore.set(phoneNumber, { otp, expiryTime });
  
  console.log(`OTP stored for ${phoneNumber}. Expires in ${expirySeconds}s`);
}

export async function verifyOTP(phoneNumber, otp) {
  const storedData = otpStore.get(phoneNumber);
  
  if (!storedData) {
    throw new Error("No OTP found for this number");
  }
  
  // Check if OTP has expired
  if (Date.now() > storedData.expiryTime) {
    otpStore.delete(phoneNumber);
    throw new Error("OTP has expired");
  }
  
  // Check if OTP matches
  if (storedData.otp !== otp) {
    throw new Error("Invalid OTP");
  }
  
  // OTP verified, remove it
  otpStore.delete(phoneNumber);
  return true;
}

export function clearExpiredOTPs() {
  const now = Date.now();
  for (const [phone, data] of otpStore.entries()) {
    if (now > data.expiryTime) {
      otpStore.delete(phone);
    }
  }
}

// Clear expired OTPs every minute
setInterval(clearExpiredOTPs, 60000);
