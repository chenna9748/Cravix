import { Pool } from "pg";

export function createDatabasePool(connectionString) {
  const config = { connectionString };
  
  // Disable SSL certificate verification for self-signed certificates
  // This is needed for Supabase/Render deployments
  if (connectionString && connectionString.includes("sslmode=")) {
    config.ssl = { rejectUnauthorized: false };
  }
  
  const pool = new Pool(config);
  pool.on("error", (error) => {
    console.error("Unexpected idle database connection error:", error.message);
  });
  return pool;
}
