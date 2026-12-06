require('dotenv').config();
const mariadb = require('mariadb');
const bcrypt = require('bcryptjs');

// MariaDB connection pool (official MariaDB Node.js connector)
const pool = mariadb.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: +(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '@Asali1093',
  database: process.env.DB_NAME || 'foodie',
  connectionLimit: 10,
  // Return plain JS numbers instead of BigInt / strings so res.json() works
  insertIdAsNumber: true,
  bigIntAsNumber: true,
  decimalAsNumber: true,
});

// Create the admin account if it doesn't exist yet (safe to run on every start).
async function ensureAdmin(email, password, name = 'Admin') {
  const rows = await pool.query('SELECT id, role FROM users WHERE email=?', [email]);
  if (rows.length) {
    if (rows[0].role !== 'admin') {
      await pool.query("UPDATE users SET role='admin' WHERE id=?", [rows[0].id]);
      return 'promoted';
    }
    return 'exists';
  }
  await pool.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    [name, email, await bcrypt.hash(password, 10), 'admin']);
  return 'created';
}

module.exports = { pool, ensureAdmin };
