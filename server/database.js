import { Pool } from "pg";

export function createDatabasePool(connectionString) {
  const pool = new Pool({ connectionString });
  pool.on("error", (error) => {
    console.error("Unexpected idle database connection error:", error.message);
  });
  return pool;
}
