# Render Environment Variables Configuration

Add these values in the Render dashboard under your service's **Environment** tab. Replace every placeholder with the corresponding value from your providers; do not commit real credentials.

## Database

```text
DATABASE_URL=<your-postgresql-connection-string>
```

## Firebase

Backend:

```text
FIREBASE_PROJECT_ID=<your-firebase-project-id>
FIREBASE_SERVICE_ACCOUNT_JSON=<paste-service-account-json>
```

Frontend build variables:

```text
VITE_FIREBASE_API_KEY=<your-firebase-web-api-key>
VITE_FIREBASE_AUTH_DOMAIN=<your-project-id>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<your-firebase-project-id>
VITE_FIREBASE_MESSAGING_SENDER_ID=<your-sender-id>
VITE_FIREBASE_APP_ID=<your-firebase-app-id>
```

## Twilio SMS

```text
TWILIO_ACCOUNT_SID=<your-twilio-account-sid>
TWILIO_AUTH_TOKEN=<your-twilio-auth-token>
TWILIO_PHONE_NUMBER=<your-twilio-phone-number>
```

## Razorpay

```text
RAZORPAY_KEY_ID=<your-razorpay-key-id>
RAZORPAY_KEY_SECRET=<your-razorpay-key-secret>
RAZORPAY_WEBHOOK_SECRET=<your-razorpay-webhook-secret>
```

## Admin and optional settings

```text
ADMIN_UIDS=<comma-separated-admin-firebase-uids>
API_PORT=3001
CLIENT_ORIGIN=<your-render-domain>
```

## Build and start commands

- Build: `npm install && npm run build`
- Start: `node server/index.js`

Keep `.env.local` and all real credentials out of GitHub. For local development, create `.env.local` from `.env.example` and fill in the values locally.
