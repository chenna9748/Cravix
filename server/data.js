import { offers, restaurants } from "../src/data/mockData.js";

export async function seedCatalog(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const restaurant of restaurants) {
      await client.query(
        `INSERT INTO restaurants
          (id, name, tagline, cuisines, rating, reviews, time, min_order, open, featured, offer, image, phone, menu_reference)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (id) DO NOTHING`,
        [restaurant.id, restaurant.name, restaurant.tagline, restaurant.cuisines, restaurant.rating, restaurant.reviews,
          restaurant.time, restaurant.minOrder, restaurant.open, restaurant.featured, restaurant.offer, restaurant.image,
          restaurant.phone, restaurant.menuReference],
      );
      for (const item of restaurant.menu) {
        await client.query(
          `INSERT INTO menu_items
            (id, restaurant_id, name, description, price, category, veg, image, bestseller, available)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO NOTHING`,
          [item.id, restaurant.id, item.name, item.description, item.price, item.category, item.veg,
            item.image, item.bestseller, item.available],
        );
      }
    }
    for (const offer of offers) {
      await client.query(
        `INSERT INTO offers (code, title, detail, kind, amount, discount_type, cap, minimum)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (code) DO NOTHING`,
        [offer.code, offer.title, offer.detail, offer.kind, offer.amount, offer.discountType, offer.cap || null, offer.minimum || 0],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
