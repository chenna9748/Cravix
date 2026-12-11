import twilio from "twilio";
import { generateOTP, storeOTP, verifyOTP } from "./otp-storage.js";

let twilioClient = null;

function getTwilioClient() {
  if (!twilioClient) {
    console.log("[aws-sns] Initializing Twilio client...");
    console.log("[aws-sns] Account SID:", process.env.TWILIO_ACCOUNT_SID ? "✓" : "✗ MISSING");
    console.log("[aws-sns] Auth Token:", process.env.TWILIO_AUTH_TOKEN ? "✓" : "✗ MISSING");
    
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
      throw new Error("Twilio credentials not configured");
    }
    
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
    console.log("[aws-sns] Twilio client initialized");
  }
  return twilioClient;
}

export async function sendOTPViaSNS(phoneNumber) {
  try {
    console.log(`[aws-sns] Sending OTP to ${phoneNumber}`);
    const otp = generateOTP();
    
    // Store OTP
    await storeOTP(phoneNumber, otp, 10 * 60);
    
    // Format phone number
    const formattedPhone = phoneNumber.startsWith("+") ? phoneNumber : `+91${phoneNumber}`;
    
    // Get Twilio client
    const client = getTwilioClient();
    
    console.log("[aws-sns] Creating SMS message...");
    console.log("[aws-sns] From:", process.env.TWILIO_PHONE_NUMBER);
    console.log("[aws-sns] To:", formattedPhone);
    
    // Send SMS
    const message = await client.messages.create({
      body: `Your Cravixe verification code is: ${otp}. This code will expire in 10 minutes.`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: formattedPhone,
    });
    
    console.log(`[aws-sns] OTP sent successfully. Message SID: ${message.sid}`);
    return { success: true, messageSid: message.sid };
  } catch (error) {
    console.error("[aws-sns] Error:", error.message);
    console.error("[aws-sns] Error details:", error);
    throw error;
  }
}

export async function validateOTP(phoneNumber, otp) {
  try {
    const isValid = await verifyOTP(phoneNumber, otp);
    if (!isValid) {
      throw new Error("Invalid or expired OTP");
    }
    return { success: true };
  } catch (error) {
    console.error("[aws-sns] Verification error:", error.message);
    throw error;
  }
}


