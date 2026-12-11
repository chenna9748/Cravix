export function calculateOrderCharges(subtotal, discount = 0) {
  const foodPaise = (subtotal - discount) * 100;
  const foodGstPaise = 0;
  const platformFeePaise = 500;
  const platformGstPaise = 0;
  return {
    foodGstPaise,
    platformFeePaise,
    platformGstPaise,
    totalPaise: foodPaise + foodGstPaise + platformFeePaise + platformGstPaise,
  };
}
