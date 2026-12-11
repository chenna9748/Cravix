# 📍 WHERE IS THE "SETTLE PAYMENT" BUTTON?

## Location in UI

The **"Settle payment"** button appears in the **Restaurant Orders View** in the **Status column** of the orders table.

### Visual Layout

```
┌─────────────────────────────────────────────────────────────────┐
│                    RESTAURANT DASHBOARD                         │
│                     Order Management                            │
└─────────────────────────────────────────────────────────────────┘

Order Table Header:
┌──────────────┬──────────────────┬──────────────────┬─────────────┐
│ Order / time │ Customer & items │ Amount / payment │   Status    │
└──────────────┴──────────────────┴──────────────────┴─────────────┘

Order Row Example:
┌──────────────────────┬────────────────────────────┬───────────────┬─────────────────────┐
│ HB-MX0HXOIQ-E49732   │ Suman                      │ ₹480          │ Delivered           │
│ Dec 10, 4:00 PM      │ 2 × Biryani (₹200 each)   │ Cash on       │                     │
│                      │                            │ delivery      │ [Settle payment]    │
│                      │                            │               │ ← BUTTON APPEARS    │
│                      │                            │               │   HERE!             │
└──────────────────────┴────────────────────────────┴───────────────┴─────────────────────┘
```

## Code Location

**File:** `src/owner/shared.jsx`  
**Component:** `OrderTable`  
**Line:** Approximately line 60

### Exact Code:

```jsx
// This is the button rendering logic:
{actions && isCOD && order.status === "delivered" && !order.codSettled && onSettleCOD && 
  <div className="owner-actions">
    <button type="button" className="owner-button" 
            aria-label={`Settle payment for order ${order.id}`} 
            disabled={busy} 
            onClick={() => onSettleCOD(order)}>
      Settle payment
    </button>
  </div>}

// After settlement, this shows:
{actions && isCOD && order.codSettled && 
  <small className="owner-hint">Payment settled ✓</small>}
```

## When Does It Show?

The button appears ONLY when ALL these conditions are true:

```
✅ actions = true          (Viewing "Orders" section, not history)
✅ isCOD = true            (Payment method is "Cash on delivery")
✅ order.status = "delivered"  (Order has been delivered)
✅ !codSettled = true      (Not already settled/marked paid)
✅ onSettleCOD callback    (Function is passed down from parent)
```

## Navigation Path to See It

1. **Login as Restaurant Staff**
   ```
   URL: http://localhost:5174/restaurant/login
   Auth: Requires Firebase credentials (staff account)
   ```

2. **Go to Restaurant Dashboard**
   ```
   URL: http://localhost:5174/restaurant/dashboard
   View: Orders section
   ```

3. **Look for Delivered COD Orders**
   ```
   Status: "Delivered" ✓
   Payment: "Cash on delivery"
   Column: Status (right side)
   ```

4. **Click "Settle payment"**
   ```
   Action: Mark payment as received
   Result: Status changes to "Payment settled ✓"
   ```

## Code Flow

```
User clicks "Settle payment" button
           ↓
onSettleCOD(order) called
           ↓
OwnerOrders.jsx passes call to settleCODPayment
           ↓
OwnerLayout.jsx handles the action
           ↓
API call: PATCH /api/staff/orders/{orderId}/settle-cod
           ↓
Backend validates (server/owner.js):
   - Restaurant staff authorization ✓
   - Order exists and belongs to restaurant ✓
   - Payment method is "Cash on delivery" ✓
   - Order is "delivered" ✓
   - Not already settled ✓
           ↓
Database updated:
   - cod_settled = TRUE
   - cod_settled_at = NOW()
           ↓
API response includes updated order
           ↓
Frontend updates:
   - Button disappears
   - Shows "Payment settled ✓" instead
```

## Component Hierarchy

```
OwnerLayout.jsx
  ├─ Provides settleCODPayment function via context
  └─ Outlet context = { 
       restaurant, 
       orders, 
       settleCODPayment,  ← Settlement function
       ...
     }

  OwnerOrders.jsx
    ├─ Extracts settleCODPayment from context
    └─ Passes as onSettleCOD prop

      OrderTable component (shared.jsx)
        ├─ Accepts onSettleCOD callback
        └─ For each order row:
           ├─ Checks conditions (above)
           └─ Renders button if all true
              └─ onClick calls onSettleCOD(order)
```

## Why Can't You See It Yet?

You need:
1. ✅ **Authentication** - Log in as restaurant staff (requires Firebase)
2. ✅ **Restaurant Assignment** - Your account must be assigned to a restaurant
3. ✅ **Delivered COD Orders** - Orders must be in "delivered" status with "Cash on delivery" payment

## Test Data Available

Your system already has:
- ✅ 17 delivered orders (ready to test with!)
- ✅ All have "Cash on delivery" payment method
- ✅ All have "Delivered" status
- ✅ All need settlement confirmation

**Once you log in as a restaurant staff member, you'll see the "Settle payment" button for all 17 of these orders.**

## Example With Settlement

**Before clicking:**
```
Order: HB-MX0HXOIQ-E49732-7331
Status: Delivered
Payment: Cash on delivery · Pay on delivery
Action: [Settle payment]  ← Button visible
```

**After clicking:**
```
Order: HB-MX0HXOIQ-E49732-7331
Status: Delivered
Payment: Cash on delivery · Payment settled ✓
Action: (no button)
```

## Implementation Files

| File | Purpose |
|------|---------|
| `src/owner/shared.jsx` | Button rendering logic (line ~60) |
| `src/owner/OwnerOrders.jsx` | Callback connection |
| `src/owner/OwnerLayout.jsx` | Settlement function implementation |
| `server/owner.js` | Backend endpoint (PATCH settle-cod) |
| `server/schema.sql` | Database columns (cod_settled, cod_settled_at) |

---

**The button is fully implemented and ready to use once you authenticate!** 🚀
