import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { campusOptions } from "../data/campuses.js";
import { firebasePhoneAuthConfigured } from "../services/firebaseConfig.js";
import { apiRequest } from "../services/api.js";
import { sendOTPViaTwilio, verifyOTPViaTwilio } from "../services/twilio.js";
import { capitalizeWords } from "../utils/text.js";
import { customerLoginDestination } from "../utils/loginDestination.js";

const emptyStudentDetails = {
  name: "",
  phone: "",
  email: "",
  college: "",
  hostelType: "Boys hostel",
  block: "",
  room: "",
};

export default function LoginPage({ owner = false, register = false }) {
  const { updateProfile, authenticate, isAuthenticated, profile } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState(register ? "signup" : "login");
  const [form, setForm] = useState(() => register && isAuthenticated ? { ...emptyStudentDetails, name: profile.name, phone: profile.phone, email: profile.email } : emptyStudentDetails);
  const [restaurantName, setRestaurantName] = useState("");
  const [registrationVerified, setRegistrationVerified] = useState(false);
  const [loginPhone, setLoginPhone] = useState("");
  const [signupStep, setSignupStep] = useState("details");
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [loginStep, setLoginStep] = useState("details");
  const [loginConfirmation, setLoginConfirmation] = useState(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [sendStatus, setSendStatus] = useState("");
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(null);

  function updateField(key, value) {
    const shouldCapitalize = ["name", "block", "room"].includes(key);
    setForm((current) => ({ ...current, [key]: shouldCapitalize ? capitalizeWords(value) : value }));
    setError("");
  }

  async function continueToApp(nextProfile) {
    const access = await authenticate(nextProfile);
    if (!access) {
      setError("Your verified account could not be loaded. Please try again.");
      return;
    }

    const destination = access.owner ? "/restaurant/dashboard" : access.admin ? "/admin" : customerLoginDestination(location.state?.from);
    navigate(destination, { replace: true });
  }

  function switchMode(nextMode) {
    setConfirmationResult(null);
    setLoginConfirmation(null);
    setVerificationCode("");
    setSignupStep("details");
    setLoginStep("details");
    setMode(nextMode);
    setError("");
  }

  function createStudentProfile() {
    return {
      ...form,
      id: `student-${form.phone.slice(-4)}`,
      name: form.name.trim(),
      college: form.college,
      block: form.block.trim(),
      room: form.room.trim(),
      email: form.email.trim(),
    };
  }

  function firebaseErrorMessage(error, action) {
    switch (error.code) {
      case "auth/invalid-phone-number":
        return "Enter a valid mobile number and try again.";
      case "auth/too-many-requests":
      case "auth/quota-exceeded":
        return "Too many verification attempts. Please wait before trying again.";
      case "auth/captcha-check-failed":
        return "reCAPTCHA verification failed. Please try again.";
      case "auth/unauthorized-domain":
        return "This domain is not authorized for Firebase sign-in. Add it in Firebase Authentication settings.";
      case "auth/network-request-failed":
        return "The verification service could not be reached. Check your internet connection and try again.";
      case "auth/operation-not-allowed":
        return "Phone verification is not allowed. Check the Firebase phone sign-in and SMS region policy settings.";
      case "auth/invalid-verification-code":
        return "That code is incorrect. Check the SMS and try again.";
      case "auth/code-expired":
        return "That code has expired. Request a new one.";
      default:
        return action === "send"
          ? "We couldn't send a verification code. Check your connection and Firebase settings, then try again."
          : "We couldn't verify that code. Please try again.";
    }
  }

  async function requestCode(phone, onSuccess) {
    setIsSendingCode(true);
    setSendStatus("Sending OTP...");
    setError("");
    
    try {
      if (!owner) {
        // Use Twilio for customers
        const result = await sendOTPViaTwilio(phone);
        setSendStatus("OTP sent! Check your SMS.");
        setTimeout(() => setSendStatus(""), 3000);
        onSuccess(result);
      } else {
        // Keep Firebase for restaurant owners
        const { createPhoneVerifier, sendPhoneVerificationCode } = await import("../services/firebase.js");
        const request = { verifier: null };
        requestRef.current = request;
        const containerId = owner ? "owner-recaptcha" : "customer-recaptcha";
        request.verifier = createPhoneVerifier(containerId);
        await request.verifier.render();
        setSendStatus("Complete the reCAPTCHA below to receive your code.");
        await request.verifier.verify();
        setSendStatus("Sending code...");
        const result = await sendPhoneVerificationCode(phone, request.verifier);
        if (requestRef.current === request) {
          request.verifier?.clear();
          onSuccess(result);
        }
      }
    } catch (error) {
      setError(error.message || "Failed to send OTP. Please try again.");
    } finally {
      setIsSendingCode(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(form.phone)) {
      setError("Enter your name and a valid 10-digit Indian mobile number.");
      return;
    }
    if (register && (!form.email.trim() || !campusOptions.includes(form.college) || restaurantName.trim().length < 2)) {
      setError("Enter your email, restaurant name and campus.");
      return;
    }
    if (register && isAuthenticated) {
      setIsVerifyingCode(true);
      try { await registerRestaurant(); } catch (registrationError) { setError(registrationError.message); }
      finally { setIsVerifyingCode(false); }
      return;
    }
    if (!register && (!form.email.trim() || !campusOptions.includes(form.college) || [form.block, form.room].some((value) => !value.trim()))) {
      setError("Enter your email, select a campus and complete your hostel delivery details.");
      return;
    }

    if (!owner && !firebasePhoneAuthConfigured) {
      setError("Phone verification is not configured. Contact support.");
      return;
    }
    if (owner && !firebasePhoneAuthConfigured) {
      setError("Phone verification is not configured. Set up Firebase using the project instructions before creating an account.");
      return;
    }

    await requestCode(`+91${form.phone}`, (result) => {
      setConfirmationResult(result);
      setSignupStep("otp");
    });
  }

  async function registerRestaurant() {
    const result = await apiRequest("/restaurants/register", {
      method: "POST",
      body: { ownerName: form.name, email: form.email, restaurantName, campus: form.college },
    });
    await continueToApp(result.profile);
  }

  async function verifySignup(event) {
    event.preventDefault();
    setError("");
    if (!confirmationResult && !registrationVerified) {
      setError("Request a new verification code before continuing.");
      return;
    }
    if (!registrationVerified && !/^\d{6}$/.test(verificationCode)) {
      setError("Enter the 6-digit code sent to your mobile number.");
      return;
    }

    setIsVerifyingCode(true);
    try {
      if (!registrationVerified) {
        if (!owner) {
          // Use Twilio for customers
          const response = await verifyOTPViaTwilio(form.phone, verificationCode);
          if (response?.customToken) {
            const { signInWithCustomTokenFirebase } = await import("../services/firebase.js");
            await signInWithCustomTokenFirebase(response.customToken);
          }
        } else {
          // Use Firebase for owners
          const credential = await confirmationResult.confirm(verificationCode);
          const verifiedPhone = credential.user.phoneNumber?.replace(/\D/g, "").slice(-10);
          if (verifiedPhone !== form.phone) {
            setError("The verified number does not match your account details.");
            return;
          }
        }
        if (register) setRegistrationVerified(true);
      }
      if (register) {
        await registerRestaurant();
        return;
      }
      const savedProfile = await updateProfile(createStudentProfile());
      await continueToApp(savedProfile);
    } catch (verifyError) {
      setError(verifyError.message || "OTP verification failed. Please try again.");
    } finally {
      setIsVerifyingCode(false);
    }
  }

  function returnToDetails() {
    setConfirmationResult(null);
    setRegistrationVerified(false);
    setVerificationCode("");
    setSignupStep("details");
    setError("");
  }

  async function logIn(event) {
    event.preventDefault();
    const enteredPhone = loginPhone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(enteredPhone)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!owner && !firebasePhoneAuthConfigured) {
      setError("Phone verification is not configured. Contact support.");
      return;
    }
    if (owner && !firebasePhoneAuthConfigured) {
      setError("Phone verification is not configured. Set up Firebase using the project instructions before logging in.");
      return;
    }
    await requestCode(`+91${enteredPhone}`, (result) => {
      setLoginConfirmation(result);
      setLoginStep("otp");
    });
  }

  async function verifyLogin(event) {
    event.preventDefault();
    setError("");
    if (!loginConfirmation || !/^\d{6}$/.test(verificationCode)) {
      setError("Enter the 6-digit code sent to your mobile number.");
      return;
    }
    setIsVerifyingCode(true);
    try {
      const enteredPhone = loginPhone.replace(/\D/g, "").slice(-10);
      if (!owner) {
        // Use Twilio for customers
        const response = await verifyOTPViaTwilio(enteredPhone, verificationCode);
        if (response?.customToken) {
          const { signInWithCustomTokenFirebase } = await import("../services/firebase.js");
          await signInWithCustomTokenFirebase(response.customToken);
        }
      } else {
        // Use Firebase for owners
        const credential = await loginConfirmation.confirm(verificationCode);
        const verifiedPhone = credential.user.phoneNumber?.replace(/\D/g, "").slice(-10);
        if (verifiedPhone !== enteredPhone) {
          setError("The verified number does not match the mobile number entered.");
          return;
        }
      }
      const savedProfile = await apiRequest("/profile");
      await continueToApp(savedProfile);
    } catch (verifyError) {
      setError(owner && verifyError.status === 404
        ? "No profile was found for this number. Create an account first, then ask an administrator to assign your restaurant."
        : verifyError.message || "OTP verification failed. Please try again.");
    } finally {
      setIsVerifyingCode(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-logo-section">
          <div className="login-mark"><img src="/cravix-logo.jpeg" alt="Cravixe" /></div>
          <span className="login-logo-text">Cravixe</span>
        </div>
        {!owner && <div className="auth-mode-tabs" role="tablist" aria-label="Account options">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} disabled={isSendingCode || isVerifyingCode} onClick={() => switchMode("login")}>Log in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} disabled={isSendingCode || isVerifyingCode} onClick={() => switchMode("signup")}>Sign up</button>
        </div>}
        <p className="eyebrow">{owner ? "CRAVIXE RESTAURANT PARTNERS" : "CAMPUS FOOD, MADE PERSONAL"}</p>
        <h1>{register ? <>Register your<br /><em>restaurant.</em></> : owner ? <>Restaurant<br /><em>owner login.</em></> : mode === "signup" ? <>Welcome to<br /><em>Cravixe.</em></> : <>Welcome<br /><em>back.</em></>}</h1>
        <p>{register ? "Choose the campus your restaurant serves. Add your menu and open your restaurant after signing up." : owner ? "Sign in with the phone number assigned to your restaurant." : mode === "signup" ? "Create your student account to explore campus restaurants and order." : "Log in securely with a code sent to your verified mobile number."}</p>
        {mode === "signup" ? (
          signupStep === "details" ? (
            <form onSubmit={submit}>
              <fieldset className="signup-fields" disabled={isSendingCode}>
                <label>{register ? "Owner name" : "Student name"}<input autoComplete="name" autoCapitalize="words" value={form.name} required minLength={2} maxLength={60} onChange={(event) => updateField("name", event.target.value)} /></label>
                <label>Mobile number<div className="mobile-field"><span>+91</span><input autoComplete="tel-national" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" value={form.phone} required readOnly={register && isAuthenticated} onChange={(event) => updateField("phone", event.target.value.replace(/\D/g, "").slice(0, 10))} /></div></label>
                <label>Email<input autoComplete="email" type="email" value={form.email} required maxLength={100} onChange={(event) => updateField("email", event.target.value)} /></label>
                {register && <label>Restaurant name<input value={restaurantName} required minLength={2} maxLength={70} onChange={(event) => { setRestaurantName(event.target.value); setError(""); }} /></label>}
                <label>College / campus<select autoComplete="organization" value={form.college} required onChange={(event) => updateField("college", event.target.value)}><option value="" disabled>Select your campus</option>{campusOptions.map((campus) => <option value={campus} key={campus}>{campus}</option>)}</select></label>
                {!register && <><label>Hostel type<select value={form.hostelType} onChange={(event) => updateField("hostelType", event.target.value)}><option>Boys hostel</option><option>Girls hostel</option><option>Other student housing</option></select></label>
                <label>Block / building<input autoCapitalize="words" value={form.block} required maxLength={30} onChange={(event) => updateField("block", event.target.value)} /></label>
                <label>Room number<input autoCapitalize="words" value={form.room} required maxLength={20} onChange={(event) => updateField("room", event.target.value)} /></label></>}
              </fieldset>
              {sendStatus && <p className="otp-setup-notice" role="status">{sendStatus}</p>}
              {owner && isSendingCode && <button className="auth-secondary-button" type="button">Cancel verification</button>}
              {owner && firebasePhoneAuthConfigured ? (
                <div id="signup-recaptcha-container" className="signup-recaptcha" />
              ) : owner ? (
                <p className="otp-setup-notice" role="status">Firebase Phone Authentication needs project configuration. Follow the setup steps in README.md.</p>
              ) : null}
              {error && <p className="login-error" role="alert">{error}</p>}
              <button className="primary-button full-button" type="submit" disabled={(!firebasePhoneAuthConfigured && owner && !isAuthenticated) || isSendingCode || isVerifyingCode}>
                {isSendingCode ? "Verification in progress..." : isVerifyingCode ? "Registering..." : register && isAuthenticated ? "Register restaurant" : "Send OTP"} <span>→</span>
              </button>
            </form>
          ) : (
            <form onSubmit={verifySignup}>
              {registrationVerified ? <p className="otp-destination">Phone verified. Retry registration below.</p> : <><p className="otp-destination">Enter the 6-digit code sent to <b>+91 {form.phone}</b>.</p>
              <label>Verification code<input autoComplete="one-time-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={verificationCode} required onChange={(event) => { setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} /></label></>}
              {error && <p className="login-error" role="alert">{error}</p>}
              <button className="primary-button full-button" type="submit" disabled={isVerifyingCode}>
                {isVerifyingCode ? "Verifying..." : registrationVerified ? "Retry registration" : "Verify and create account"} <span>→</span>
              </button>
              <button className="auth-secondary-button" type="button" disabled={isVerifyingCode} onClick={returnToDetails}>Change details or request another code</button>
            </form>
          )
        ) : loginStep === "details" ? (
          <form onSubmit={logIn}>
            <label>Mobile number<div className="mobile-field"><span>+91</span><input autoComplete="tel-national" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" value={loginPhone} required onChange={(event) => { setLoginPhone(event.target.value.replace(/\D/g, "").slice(0, 10)); setError(""); }} /></div></label>
            {owner && sendStatus && <p className="otp-setup-notice" role="status">{sendStatus}</p>}
            {owner && isSendingCode && <button className="auth-secondary-button" type="button">Cancel verification</button>}
            {owner && <div id="login-recaptcha-container" className="signup-recaptcha" />}
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="primary-button full-button" type="submit" disabled={owner && !firebasePhoneAuthConfigured || isSendingCode}>{isSendingCode ? "Verification in progress..." : "Send login code"} <span>→</span></button>
          </form>
        ) : (
          <form onSubmit={verifyLogin}>
            <p className="otp-destination">Enter the 6-digit code sent to <b>+91 {loginPhone}</b>.</p>
            <label>Verification code<input autoComplete="one-time-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={verificationCode} required onChange={(event) => { setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} /></label>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="primary-button full-button" type="submit" disabled={isVerifyingCode}>{isVerifyingCode ? "Verifying..." : "Verify and log in"} <span>→</span></button>
            <button className="auth-secondary-button" type="button" disabled={isVerifyingCode} onClick={() => { setLoginConfirmation(null); setVerificationCode(""); setLoginStep("details"); setError(""); }}>Change number or request another code</button>
          </form>
        )}
        <small className="login-demo-note">{owner ? (firebasePhoneAuthConfigured ? "Phone OTP is verified by Firebase. Restaurant details and orders are stored by the Cravixe backend." : "Firebase phone verification and backend configuration are required before continuing.") : "Phone OTP is verified by Twilio. Student profiles, menus and orders are stored by the Cravixe backend."}</small>
        {owner && !register && <Link className="auth-interface-link" to="/restaurant/signup">New restaurant? Sign up →</Link>}
        {register && <Link className="auth-interface-link" to="/restaurant/login">Already registered? Restaurant login →</Link>}
        <Link className="auth-interface-link" to={owner ? "/login" : "/restaurant/login"}>{owner ? "← Customer login or sign up" : "Restaurant owner? Log in →"}</Link>
      </section>
    </main>
  );
}
