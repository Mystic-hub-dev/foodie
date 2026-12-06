// Usage: node create-admin.js "Your Name" you@example.com YourPassword
const { pool, ensureAdmin } = require('./db');
(async () => {
  const [name, email, password] = process.argv.slice(2);
  if (!name || !email || !password || password.length < 6) {
    console.log('Usage: node create-admin.js "Name" email password(6+ chars)');
    process.exit(1);
  }
  console.log('Admin', email, '->', await ensureAdmin(email, password, name));
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
