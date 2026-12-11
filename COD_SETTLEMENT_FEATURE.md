# COD (Cash on Delivery) Payment Settlement Feature

## Overview
Added the ability for restaurant admins to mark Cash on Delivery (COD) orders as "settled" - meaning they have physically received the cash payment from the customer.

## Changes Made

### 1. Database Schema (`server/schema.sql`)
Added two new columns to the `orders` table:
- `cod_settled` (BOOLEAN, DEFAULT FALSE) - Tracks whether the COD payment has been settled
- `cod_settled_at` (TIMESTAMPTZ) - Timestamp of when the payment was settled

```sql
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cod_settled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cod_settled_at TIMESTAMPTZ;
```

### 2. Backend API (`server/owner.js`)
Added new endpoint: `PATCH /api/staff/orders/:orderId/settle-cod`

**Functionality:**
- Requires restaurant staff authentication
- Only works for "Cash on delivery" payment method orders
- Prevents settling if payment is already settled
- Sets `cod_settled = TRUE` and records the settlement timestamp
- Returns the updated order object

**Validations:**
- Order must belong to the authenticated staff's restaurant
- Order must use "Cash on delivery" payment method
- Order payment must not already be settled
- Prevents race conditions with database constraints

### 3. Frontend Changes

#### `src/owner/shared.jsx` - OrderTable Component
Updated the `OrderTable` component to:
- Accept new `onSettleCOD` callback prop
- Display settlement status in the payment info (shows "✓ Payment settled" if settled)
- Show a "Settle payment" button for delivered COD orders that haven't been settled
- Display "Payment settled ✓" message for already settled orders
- Only show settlement button when:
  - Order is a COD order
  - Order status is "delivered"
  - Payment hasn't already been settled
  - In actions view (not history view)

#### `src/owner/OwnerOrders.jsx`
- Extracted `settleCODPayment` from context
- Passed it to `OrderTable` component as `onSettleCOD` prop

#### `src/owner/OwnerLayout.jsx`
- Added `settleCODPayment` function to handle the settlement API call
- Added it to the outlet context so it's available to child components
- Follows same pattern as `changeOrderStatus`

### 4. API Response Mapping (`server/index.js`)
Updated `mapOrder` function to include:
- `codSettled` - Boolean indicating settlement status
- `codSettledAt` - ISO timestamp of when settled

## User Flow

### For Restaurant Admins:
1. Navigate to Orders section in restaurant dashboard
2. Wait for a COD order to be delivered
3. When delivery is confirmed, the "Settle payment" button appears
4. Click "Settle payment" to mark that the cash has been received
5. Order now shows "✓ Payment settled" status
6. Admin can track which COD payments have been physically collected

## UI/UX Details

### Visual Indicators:
- **Unsettled COD orders (delivered)**: Show "Settle payment" button
- **Settled orders**: Show "Payment settled ✓" message
- **Non-COD orders**: No settlement option shown
- **Non-delivered orders**: Settlement button not shown

### Payment Status Display:
- For unsettled COD: "Cash on delivery · Pay on delivery"
- For settled COD: "Cash on delivery · ✓ Payment settled"
- For other methods: Shows payment status as before

## Database Query Performance
- Settlement check uses indexed `payment_method` column
- No additional indexes needed as updates are infrequent and not performance-critical
- Atomic update ensures no race conditions

## Testing Considerations

### Manual Testing:
1. Create a COD order
2. Mark it as "delivered" in the order management UI
3. Verify "Settle payment" button appears
4. Click the button
5. Verify button changes to "Payment settled ✓"
6. Refresh page and verify status persists

### Edge Cases:
- Attempting to settle non-COD order (error message shown)
- Attempting to settle already settled order (error message shown)
- Attempting to settle non-delivered order (button not shown)
- Concurrent settlement attempts (database constraint prevents duplicates)

## API Error Responses

| Scenario | Status | Response |
|----------|--------|----------|
| Not authenticated | 403 | "Restaurant staff access is required." |
| Order not found | 404 | "Order not found for your restaurant." |
| Not a COD order | 409 | "This order is not a cash on delivery order." |
| Already settled | 409 | "This order's payment has already been settled." |
| Race condition | 409 | "The order changed. Refresh and try again." |
| Success | 200 | Updated order object with `codSettled: true` |

## Future Enhancements

Possible future features:
- Filter orders by settlement status
- Bulk settlement for multiple orders
- Settlement confirmation dialog with order total
- Payment settlement reports for accounting
- Automatic settlement tracking for revenue reconciliation
- Settlement timestamp display for auditing
