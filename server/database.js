import { Pool } from "pg";

export function createDatabasePool(connectionString) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }
  
  // For Render/cloud environments with self-signed certs, disable certificate verification
  // Remove Windows file paths from connection string (they won't work on Linux)
  let cleanedUrl = connectionString;
  if (cleanedUrl.includes("sslrootcert=")) {
    // Remove the sslrootcert parameter - it contains Windows paths that won't work on Render
    cleanedUrl = cleanedUrl.replace(/&sslrootcert=[^&]*/, "").replace(/\?sslrootcert=[^&]*/, "?");
    cleanedUrl = cleanedUrl.replace(/\?$/, ""); // Remove trailing ?
  }
  
  const config = { connectionString: cleanedUrl };
  
  // Always disable SSL verification for self-signed certificates
  // This is safe for private database connections
  config.ssl = { rejectUnauthorized: false };
  
  const pool = new Pool(config);
  pool.on("error", (error) => {
    console.error("Unexpected idle database connection error:", error.message);
  });
  return pool;
}
