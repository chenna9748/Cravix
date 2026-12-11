# Firebase AI Agent Prompt - Cravixe

Build the complete SQL database and Firebase integration for **Cravixe**, a mobile-first campus food ordering application.

## Project context

- Frontend: React and Vite
- Backend: Node.js and Express
- Authentication: Firebase Authentication
- Database: PostgreSQL or MySQL-compatible Cloud SQL
- Existing API files: `/server/index.js`, `/server/domain.js`, `/server/data.js`, `/server/firebase.js`, `/server/owner.js`, `/server/payout.js`, and `/server/api.test.js`
- Existing SQL file: `/server/schema.sql`
- Frontend API service: `/src/services/api.js`
- Seed campuses:
  - GITAM University Hyderabad
  - ICFAI Hyd

Inspect the existing server and schema files before making changes. Preserve current frontend API response shapes and route compatibility wherever possible.

## App purpose

Cravixe connects campus students with nearby restaurants. Students browse restaurants and menus, manage a cart, place orders, receive status updates, and view order history. Restaurant owners manage menus and orders, track earnings, and request payouts. Staff and admins manage operational activity and payouts.

## User roles

### Student

- Sign up using Firebase Phone OTP
- Register name, mobile number, email, campus, hostel type, block or building, and room number
- Browse restaurants and menu items
- Manage a restaurant-scoped cart
- Place and cancel eligible orders
- Track order status
- Edit profile information
- View order history

### Restaurant owner

- Sign in separately
- Manage restaurant profile
- Manage menu categories and menu items
- Accept or reject orders
- Update order preparation status
- View earnings
- Request payouts

### Staff

- Assist with restaurant and order operations
- View active orders
- Update permitted order statuses

### Admin

- Monitor restaurants and users
- Approve or reject restaurant accounts
- Review payout requests
- Approve or reject payouts
- Monitor application activity

## Required database tables

### users

Store the application user linked to Firebase Authentication:

- `id` or UUID primary key
- `firebase_uid`, unique and required
- `name`
- `mobile_number`
- `email`
- `role`: student, owner, staff, or admin
- `campus_id`
- `hostel_type`
- `block`
- `room_number`
- `active`
- `created_at`
- `updated_at`

### campuses

- `id`
- `name`
- `address`
- `is_active`
- `created_at`
- `updated_at`

### restaurants

- `id`
- `owner_id`
- `campus_id`
- `name`
- `description`
- `category`
- `address`
- `cover_image`
- `rating`
- `preparation_time`
- `opening_time`
- `closing_time`
- `delivery_fee`
- `minimum_order_amount`
- `is_open`
- `is_active`
- `created_at`
- `updated_at`

### menu_categories

- `id`
- `restaurant_id`
- `name`
- `display_order`
- `is_active`

### menu_items

- `id`
- `restaurant_id`
- `category_id`
- `name`
- `description`
- `price`
- `image`
- `food_type`: veg or non-veg
- `is_available`
- `is_featured`
- `preparation_time`
- `created_at`
- `updated_at`

### carts

- `id`
- `user_id`
- `restaurant_id`
- `created_at`
- `updated_at`

Add a unique constraint for `(user_id, restaurant_id)`.

### cart_items

- `id`
- `cart_id`
- `menu_item_id`
- `quantity`
- `variant`
- `notes`
- `line_price`

Add a unique constraint for `(cart_id, menu_item_id, variant)` or another safe cart-item key.

### orders

- `id`
- `order_number`
- `user_id`
- `restaurant_id`
- `campus_id`
- `subtotal`
- `delivery_fee`
- `tax`
- `discount`
- `total_amount`
- `payment_status`
- `payment_reference`
- `order_status`
- `hostel_type`
- `block`
- `room_number`
- `delivery_notes`
- `cancellation_reason`
- `rejection_reason`
- `created_at`
- `updated_at`

### order_items

- `id`
- `order_id`
- `menu_item_id`
- `item_name`
- `unit_price`
- `quantity`
- `total_price`
- `variant`
- `notes`

### order_status_history

- `id`
- `order_id`
- `previous_status`
- `new_status`
- `changed_by`
- `notes`
- `created_at`

### notifications

- `id`
- `user_id`
- `order_id`
- `restaurant_id`
- `type`
- `title`
- `message`
- `is_read`
- `created_at`

### owner_earnings

- `id`
- `owner_id`
- `restaurant_id`
- `order_id`
- `gross_amount`
- `commission_amount`
- `net_amount`
- `settlement_status`
- `settled_at`
- `created_at`

### payout_requests

- `id`
- `owner_id`
- `restaurant_id`
- `requested_amount`
- `status`
- `payment_method`
- `payout_reference`
- `reviewed_by`
- `review_notes`
- `requested_at`
- `reviewed_at`
- `completed_at`

### reviews

- `id`
- `user_id`
- `restaurant_id`
- `menu_item_id`
- `rating`
- `comment`
- `created_at`

## Relationships

- One campus has many users and restaurants.
- One owner has many restaurants.
- One restaurant has many categories and menu items.
- One student has one cart per restaurant.
- One cart has many cart items.
- One user places many orders.
- One restaurant receives many orders.
- One order has many order items.
- One order has status history.
- One restaurant has many payout requests and earnings records.
- Preserve order and status history records; use restricted or audited deletion instead of ordinary cascade deletion where appropriate.

## Order workflow

Valid statuses:

1. `Placed`
2. `Accepted`
3. `Preparing`
4. `Ready`
5. `Out for delivery`
6. `Delivered`

Terminal statuses:

- `Rejected`
- `Cancelled`
- `Failed`

Do not allow direct transitions from `Placed` to `Delivered`, or invalid backward transitions. Add database checks or an application transition validator.

## Payment states

- `Pending`
- `Paid`
- `Failed`
- `Refunded`
- `Cash on delivery`

## Database requirements

- Use UUID primary keys or existing Firebase UID values as stable identifiers
- Use UTC timestamps
- Enable foreign keys
- Add unique constraints
- Add indexes for:
  - Firebase UID
  - Campus
  - Restaurant
  - Owner
  - User
  - Order status
  - Payment status
  - Creation timestamp
- Prevent negative quantities
- Prevent negative or invalid prices and totals
- Use decimal types for monetary values
- Do not store frontend-calculated totals
- Copy menu item name and unit price into order items
- Use database transactions for checkout and status changes
- Use parameterized SQL queries
- Add migrations and rollback-safe seed scripts
- Add seed data for GITAM University Hyderabad, ICFAI Hyd, restaurants, categories, menu items, test users, and test owners
- Do not include real credentials, OTP codes, passwords, or private keys

## Firebase integration

- Use Firebase Authentication for student and owner identity
- Store Firebase UID in `users.firebase_uid`
- Verify Firebase ID tokens in Express middleware
- Create or synchronize SQL user records after successful Firebase signup
- Never store OTP values or raw passwords
- Configure Firebase using environment variables
- Never expose service-account JSON or database credentials
- Return Firebase UID and application role with authenticated profile responses
- Verify owner and restaurant ownership on owner endpoints
- Apply role-based access control to every route

## Checkout transaction

When a student places an order:

1. Validate Firebase authentication.
2. Validate the student owns the cart.
3. Verify that the restaurant is active and open.
4. Verify all cart items exist and are available.
5. Read current menu item prices from the database.
6. Calculate subtotal, delivery fee, tax, discount, and total on the backend.
7. Create the order and order items.
8. Copy item names and prices into order item snapshots.
9. Create an owner earnings record.
10. Create an order notification.
11. Clear the cart.
12. Commit only if every step succeeds.
13. Roll back everything on any failure.

Never trust item prices or totals sent by the frontend.

## API requirements

Generate REST APIs for:

- Authentication and Firebase UID synchronization
- Student profiles
- Campuses
- Restaurants
- Menu categories
- Menu items
- Carts and cart items
- Checkout
- Orders and order status history
- Notifications
- Owner earnings
- Payout requests
- Reviews
- Staff operations
- Admin restaurant and payout operations

Each API should include:

- Input validation
- Pagination
- Filtering
- Sorting
- Consistent success and error response shapes
- Appropriate HTTP status codes
- Authentication middleware
- Role authorization middleware
- Rate limiting for login and checkout

## Security requirements

- Students can access only their own profile, cart, and orders
- Owners can access and modify only their assigned restaurants
- Staff may access only permitted operations
- Admin has restricted administration privileges
- Protect every payout endpoint
- Protect database credentials using environment variables
- Use parameterized queries
- Enable CORS for approved frontend origins
- Validate mobile numbers and emails
- Log authorization failures without exposing secrets
- Add database backups and audit logging
- Add migration scripts for all schema changes

## Required deliverables

1. Complete SQL schema
2. SQL migrations
3. Seed data and seed script
4. Prisma or Sequelize models only if they fit the existing project
5. Express API endpoints
6. Firebase ID token verification middleware
7. Firebase UID synchronization
8. Cart checkout transaction
9. Order status transition validation
10. Role-based authorization
11. Database indexes and constraints
12. API documentation
13. Local setup instructions
14. Firebase deployment instructions
15. Environment variable template
16. Brief explanation of every database and API change

## Compatibility instruction

Before generating code:

1. Inspect `/server/schema.sql`
2. Inspect `/server/domain.js`
3. Inspect `/server/data.js`
4. Inspect `/server/index.js`
5. Inspect `/server/firebase.js`
6. Inspect `/server/owner.js`
7. Inspect `/server/payout.js`
8. Inspect `/src/services/api.js`

Preserve existing routes and response fields used by the frontend. Do not make breaking changes unless an existing response is explicitly migrated and the frontend is updated together.
