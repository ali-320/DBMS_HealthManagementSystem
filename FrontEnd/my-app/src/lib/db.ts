import mysql from "mysql2/promise"

const dbConfig = {
  host: "localhost",
  port: 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "405658",
  database: process.env.DB_NAME || "ai_health_prototype_2",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
}

// Create connection pool for better performance
export const pool = mysql.createPool(dbConfig)

// Helper function to execute queries
export async function executeQuery(query: string, params: any[] = []) {
  try {
    const [results] = await pool.execute(query, params)
    return results
  } catch (error) {
    console.error("Database query error:", error)
    throw error
  }
}

// Helper function to get a single connection
export async function getConnection() {
  return await pool.getConnection()
}
