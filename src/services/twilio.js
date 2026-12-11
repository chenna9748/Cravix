import { apiRequest } from "./api.js";

export async function sendOTPViaTwilio(phoneNumber) {
  try {
    const response = await apiRequest("/auth/send-otp", {
      method: "POST",
      body: { phone: phoneNumber.replace(/\D/g, "").slice(-10) },
      authenticated: false,
    });
    return response;
  } catch (error) {
    throw new Error(error.message || "Failed to send OTP");
  }
}

export async function verifyOTPViaTwilio(phoneNumber, otp) {
  try {
    const response = await apiRequest("/auth/verify-otp", {
      method: "POST",
      body: { phone: phoneNumber.replace(/\D/g, "").slice(-10), otp },
      authenticated: false,
    });
    return response;
  } catch (error) {
    throw new Error(error.message || "Failed to verify OTP");
  }
}
