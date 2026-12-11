import { Pool } from "pg";

export function createDatabasePool(connectionString) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }
  
  // For Render/cloud deployments with self-signed certs
  // Remove all SSL/certificate parameters from connection string
  let cleanedUrl = connectionString;
  
  // Remove sslrootcert parameter (Windows file paths)
  cleanedUrl = cleanedUrl.replace(/[&?]sslrootcert=[^&]*/g, "");
  
  // Remove sslmode parameter (will cause certificate verification issues)
  cleanedUrl = cleanedUrl.replace(/[&?]sslmode=[^&]*/g, "");
  
  // Clean up any trailing ? or &
  cleanedUrl = cleanedUrl.replace(/[&?]$/, "");
  
  // Add simple sslmode=disable to avoid certificate verification
  const separator = cleanedUrl.includes("?") ? "&" : "?";
  cleanedUrl = cleanedUrl + separator + "sslmode=disable";
  
  const config = { connectionString: cleanedUrl };
  
  const pool = new Pool(config);
  pool.on("error", (error) => {
    console.error("Unexpected idle database connection error:", error.message);
  });
  return pool;
}
