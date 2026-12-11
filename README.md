# Cravixe

A mobile-first campus food-ordering app built with React, Vite, Express and PostgreSQL. Profiles, restaurants, menus, offers and orders are stored by the backend; the cart remains local to the browser.

## Run locally

Requires Node.js 20 or newer and a running PostgreSQL database.

1. Install dependencies and create your local environment file:

   ```powershell
   npm install
   Copy-Item .env.example .env.local
   ```

2. Create a PostgreSQL database named `hostelbites` and set `DATABASE_URL` in `.env.local`.
3. Configure Firebase Phone Authentication and the backend Firebase Admin credentials as described below.
4. Add Razorpay **test-mode** credentials to `.env.local` to enable online checkout.
5. Start the API and web app in separate terminals:

   ```sh
   npm run api
   npm run dev
   ```

   The API restarts when application source, public assets, configuration or local environment files change. Vite refreshes the frontend automatically. Use `npm run api:start` for a non-watching API process.

   Vite proxies `/api` requests to `http://127.0.0.1:3001`. The API creates its tables and seeds the sample restaurant/menu/offer catalog on first startup. `npm run build` builds the web app and `npm run test:api` runs backend unit tests.

## Firebase phone authentication

1. In Firebase Console, enable **Phone** sign-in, allow the intended destinations in the SMS region policy, and authorize the app's local and production domains.
2. Copy the web app settings into the `VITE_FIREBASE_*` variables in `.env.local`.
3. Set `FIREBASE_PROJECT_ID` to the same Firebase project. Give the backend Firebase Admin credentials using `GOOGLE_APPLICATION_CREDENTIALS` (path to a service-account JSON file) or `FIREBASE_SERVICE_ACCOUNT_JSON`.

   For a local service-account key, use a service account from that Firebase project with permission to access Firebase Authentication. Generate its key in Firebase Console under Project settings > Service accounts, store it outside the repository, and set `GOOGLE_APPLICATION_CREDENTIALS` to its absolute path. Restart the API after changing credentials. Authentication permission failures are logged by the API and reported as a service error, not an expired sign-in.

The browser sends Firebase ID tokens to the backend; the server verifies them and checks that a profile phone number matches the verified phone. There is no demo OTP fallback in the server-backed flow. Do not commit `.env.local` or service-account credentials.

After requesting a code, complete the reCAPTCHA check. If it is blank or does not load in an embedded browser, open the app in Brave or Chrome, allow Google reCAPTCHA and third-party cookies in browser privacy or content-blocking settings, and confirm the exact hostname is authorized in Firebase Authentication. You can cancel and retry; an SMS already requested may still arrive.

## Payments

New orders accept cash on delivery only; online payment is unavailable. Historical online orders and payment records are retained.

Existing online payment orders time out two minutes after creation if capture has not been confirmed. A capture confirmed after the deadline keeps the order cancelled and flags it for a manual refund in the admin dashboard. No refund is issued automatically. Keep Razorpay capture webhooks, including `payment.captured` and `order.paid`, and `RAZORPAY_WEBHOOK_SECRET` configured to detect late payments from existing orders; the server must be running to process them.

Checkout adds only a ₹5 platform fee to discounted food; delivery and additional GST charges are shown as ₹0. The customer is told GST is managed by the platform and restaurant. Totals and charges are stored to the nearest paise and the server verifies the displayed total before creating an order. Historical orders retain their original charges.

Restaurant earnings and the admin dashboard estimate a 10% commission on discounted food. Restaurant net excludes platform charges and includes food GST charged on past orders. Historical orders keep their original commission calculation. Cash and online amounts are customer totals; estimates do not confirm cash payments, account for payment fees or refunds, or represent payouts.

The admin dashboard's restaurant insights show delivered restaurant sales excluding platform charges and including any food GST charged on past orders for a selected day, its Monday–Sunday week and calendar month, and all time. Periods use order creation dates in the viewer's local time; cash-on-delivery totals are not confirmed payments.

The admin dashboard's delivered orders count and recent campus orders list include delivered orders only; the list shows ten per page.

Restaurant staff can submit one pending partial payout request at a time under **Payout requests**. Delivered paid online orders contribute discounted food, less 10% commission. For delivered cash-on-delivery orders, the commission and platform fee are deducted. Pending or manually paid requests also reduce the balance. Historical orders keep their original charges and payout calculation. Rejected requests release their amount. The admin must verify previous payouts and actual settled funds before paying. Test-mode transactions are not real funds. The admin can reject requests or mark them paid after arranging payment outside the app; the app does not initiate transfers, account for payment fees or refunds, or verify bank details.

## Administrator and restaurant staff access

- Set `ADMIN_UIDS` to a comma-separated list of trusted Firebase user UIDs. Admin APIs reject all other identities.
- The admin dashboard can edit or delete offers. Deleting an offer disables it for future orders while preserving past orders; adding the same code again reactivates it with the new terms. Editing can change the title, discount type and amount, minimum order, and percentage cap. Coupon codes remain fixed; `FIRSTBITE` remains limited to first orders.
- To assign a restaurant owner or staff account, first have that phone number create a verified profile. Then add an assignment in PostgreSQL:

  ```sql
  INSERT INTO staff_assignments (firebase_uid, restaurant_id)
  VALUES ('FIREBASE_USER_UID', 'abhilash');
  ```

  Sign out and sign back in after an assignment changes. An account with multiple assignments can switch between those restaurants in the owner workspace. Assigned owners are redirected there after login; otherwise admins go to `/admin` and customers retain their usual destination. All staff operations are checked against assignments on the server. Configure `CLIENT_ORIGIN` for the deployed web origin.

## Restaurant owner workspace

Restaurant owners can register at `/restaurant/signup` using a verified phone number and select the single campus served. Registration immediately creates and assigns the restaurant, without administrator approval; verify partners separately before relying on this for production. A new restaurant starts closed with an empty menu, so the owner must add dishes and open it from the dashboard. Existing verified accounts can register without replacing their student profile. Owners can sign in at `/restaurant/login`; signing in alone does not grant access to existing restaurants. Additional staff assignments remain administrator-managed.

Existing restaurants are assigned to GITAM University Hyderabad when the schema is upgraded. Student discovery and checkout only show restaurants matching the student's saved campus, and the API also rejects orders to a different campus. The admin API requires a campus when creating a restaurant. Existing restaurant campuses can be corrected in PostgreSQL by an administrator.

The separate workspace at `/restaurant/dashboard` includes overview, orders, menu, history, earnings and restaurant settings. The existing `/restaurant-dashboard` staff view remains available. The restaurant workspace refreshes its order overview approximately every 5 seconds; customer order and catalog screens refresh approximately every 30 seconds, not in real time. Menu prices and availability are checked again by the API when an order is placed.

For assigned restaurant accounts, `/profile` and `/profile/edit` open restaurant settings instead of the student profile. The customer checkout still provides a separate delivery-details editor when an owner orders food.

Menu items can be added, edited, marked unavailable or deleted. Deletion retains existing order snapshots. Images are stored in PostgreSQL; uploads accept JPEG, PNG or WebP up to 2 MB. Restaurant hours and operating days are informational; owners must use the open/closed control to change order availability.

Accepting a pending order immediately moves it to Preparing and sends the customer an acceptance notification. Legacy Accepted orders also appear as Preparing. Owners can manage orders on the overview, with pending orders first, and use the Orders page to search and filter. Accept or reject pending orders beside their status; later stages can be moved to Ready and Delivered. Existing orders already out for delivery can still be marked delivered. Only pending orders can be rejected. Rejecting a paid order marks it as requiring a **manual refund**; the application does not issue or track the completion of refunds. Arrange refunds externally and contact the customer. Do not use this as a production refund workflow.

Order sound is on by default. An owner can turn it off under restaurant **Settings**; that choice is remembered for that owner in this browser. Browsers may block audio until the owner interacts with the workspace; if prompted, tap the page or use **Activate browser sound** in Settings. Pending orders are shown on first load, and the chime repeats while any assigned restaurant has pending orders, until they are accepted or rejected or sound is turned off. Dismissing the visual notice does not stop the sound. The workspace polls about every 5 seconds and refreshes when visible again, so decisions made elsewhere may take time to stop the sound. Browser background throttling, device volume and operating-system audio restrictions can delay or prevent sound; alerts do not work when the workspace is closed and are not push notifications.

Restaurant decisions create an in-app notification for the customer. The customer app checks for unread decisions every 15 seconds while visible and when it becomes visible again. Each notification is shown for three visible seconds and then marked as read; unseen notifications remain available after reload or a later sign-in. These are not browser push notifications and do not appear while the app is closed.

Sales figures sum delivered order totals by order creation date in the viewer's local time; cash-on-delivery orders are not verified payments. Commission and net earnings are estimates, payout requests are reviewed manually, and automatic transfers and refunds are not implemented.

To test the owner flow:

1. Assign a verified account to a restaurant as above and sign in with that account. Confirm it opens `/restaurant/dashboard`; a customer account should not enter the owner workspace.
2. With a separate customer account, place a cash-on-delivery order. In the owner workspace, find it by ID, accept it and move it through preparation, ready and completion; refresh or wait up to 30 seconds on the customer order page to see each change. Test rejection separately.
3. Add, edit and delete a menu item, upload an image and toggle availability. Check the customer menu and checkout; closed restaurants and unavailable items must not accept new orders.
4. Change restaurant settings and open/closed status, then refresh the customer view. Check history filters and completed-order sales against the orders you created.
5. To verify isolation, assign another account to a different restaurant and confirm it cannot read or modify the first restaurant's data, including by changing IDs in API requests.

`npm run test:api` runs unit tests. To include PostgreSQL-backed owner authorization and persistence tests, run `$env:HB_OWNER_INTEGRATION_TESTS='1'; npm run test:api` in PowerShell with `DATABASE_URL` configured. The test creates and removes a uniquely named temporary schema in that database.

## App areas

- `/`, `/restaurants`, `/restaurants/:restaurantId` — browse server-backed restaurants, menus and offers.
- `/cart`, `/checkout` — one-restaurant cart, validated coupons, cash on delivery and Razorpay checkout.
- `/orders` and `/orders/:orderId` — server-backed order history, tracking, eligible cancellation and reorder.
- `/login` and `/profile` — Firebase phone verification and server-backed student details.
- `/restaurant/dashboard`, `/restaurant/orders`, `/restaurant/menu`, `/restaurant/history`, `/restaurant/earnings`, `/restaurant/profile` — assignment-scoped owner workspace.
- `/restaurant-dashboard` — existing staff dashboard.
- `/admin` — server-authorized restaurant, order, student and offer management.

The API recalculates order prices and discounts from PostgreSQL, verifies Razorpay signatures, and enforces order ownership and staff/admin access on the server. Dashboard updates are request-based, not real-time. Before production, configure HTTPS, database backups and migrations, Firebase quotas, Razorpay production webhooks and a real refund and commission workflow, privacy/terms, monitoring and operational support. Never treat frontend route checks or local storage as authorization.

New order IDs end in four digits; existing order IDs remain unchanged.

The sample menu archive currently includes seven restaurants. Menu references and image credits are in `src/data/mockData.js`, `src/data/foodPhotoCredits.js` and `public/menu-references/`.

## Legacy Aurum360 demo

A multipage movie ticket booking concept with mobile/OTP sign-in, movie and show selection, an interactive Three.js auditorium, seat-specific previews and a mock checkout.

## Legacy demo entry

The original cinema demo files remain in the repository. Open `aurum360-login.html` using a local web server to try its sign-in flow. The site uses session storage to keep the demo sign-in and booking selections while moving between pages. Three.js, QR-code generation and Google Fonts load from CDNs; the theatre view requires WebGL.

## Booking flow

1. `aurum360-login.html` — enter a mobile number and verify the demo OTP `123456`.
2. `movies.html` — choose a movie.
3. `showtime.html` — choose a date and showtime.
4. `seats.html` — select seats, preview views and review the total.
5. `checkout.html` — enter a name and confirm the mock booking.
6. `ticket.html` — view or print a sample ticket with a reference QR.

The OTP is shown on screen for testing; no SMS is sent and this is not authentication. Showtimes, availability, ticketing and payment are demo-only. No seat is reserved and no payment is processed.

The movie list includes **ENE Repeat** (2h 43m · Comedy · Drama) with `ene-repeat-poster.webp`, **O.M Operation Mole** (2h 58m · Action · Thriller) with `operation-mole-poster.avif`, and **Aakasamlo Oka Tara** (2h 39m · Drama · Romantic) with `aakasamlo-oka-tara-poster.avif`.

## Seat previews

The 3D theatre and accessible seat map use the same demo seat IDs. In overview, drag to orbit and scroll to zoom; from a selected seat, drag horizontally for a 360° look, drag vertically to tilt, use arrow keys to look/tilt, scroll to zoom, and use **Overview** to return. The F5 seat opens `f5-seat-view.png`, a single reference photo, and offers a switch back to the generated 3D 360° view. Neither the generated perspective nor the single photo represents verified 360° capture data.

## Before production

Integrate a server-backed OTP provider, authorized cinema inventory and seat reservation service, server-side price validation and a payment provider. Use permitted auditorium measurements and seat-level panoramic captures for verified sightlines. Add production privacy/terms pages and required consent notices. Do not imply a partnership with a cinema or ticketing platform without authorization.
