import twilio from "twilio";
import { generateOTP, storeOTP, verifyOTP } from "./otp-storage.js";

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const TWILIO_PHONE = process.env.TWILIO_PHONE_NUMBER;

export async function sendOTP(phoneNumber) {
  try {
    console.log(`[twilio.sendOTP] Starting OTP send for ${phoneNumber}`);
    
    const otp = generateOTP();
    console.log(`[twilio.sendOTP] Generated OTP: ${otp}`);
    
    // Store OTP in memory (10 minutes expiry)
    await storeOTP(phoneNumber, otp, 10 * 60);
    console.log(`[twilio.sendOTP] OTP stored`);

    // Format phone number
    const formattedPhone = phoneNumber.startsWith("+") ? phoneNumber : `+91${phoneNumber}`;
    console.log(`[twilio.sendOTP] Formatted phone: ${formattedPhone}`);

    // Send SMS via Twilio
    console.log(`[twilio.sendOTP] Sending SMS via Twilio...`);
    const message = await client.messages.create({
      body: `Your Cravixe verification code is: ${otp}. This code will expire in 10 minutes.`,
      from: TWILIO_PHONE,
      to: formattedPhone,
    });

    console.log(`[twilio.sendOTP] SMS sent! Message SID: ${message.sid}`);
    return { success: true, messageSid: message.sid };
  } catch (error) {
    console.error(`[twilio.sendOTP] Error:`, error.message);
    throw error;
  }
}

export async function validateOTP(phoneNumber, otp) {
  try {
    console.log(`[twilio.validateOTP] Verifying OTP for ${phoneNumber}`);
    
    const isValid = await verifyOTP(phoneNumber, otp);
    console.log(`[twilio.validateOTP] OTP is valid!`);
    
    return { success: true };
  } catch (error) {
    console.error(`[twilio.validateOTP] Error:`, error.message);
    throw error;
  }
}


