require('dotenv').config();
const express = require('express');
const { pool: db, ensureAdmin } = require('./db');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken'), path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const STATUSES = ['Placed', 'Preparing', 'On the way', 'Delivered', 'Cancelled'];

const wrap = f => (req, res) => f(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error' }); });
const sign = u => jwt.sign({ id: u.id, name: u.name, role: u.role }, SECRET, { expiresIn: '7d' });
const auth = (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in' }); }
};
const admin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only' });

app.post('/api/register', wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '') || (password || '').length < 6)
    return res.status(400).json({ error: 'Enter your name, a valid email and a password of 6+ characters' });
  const ex = await db.query('SELECT id FROM users WHERE email=?', [email]);
  if (ex.length) return res.status(409).json({ error: 'That email is already registered' });
  const role = 'user'; // public sign-up is always a customer; admins create admins
  const r = await db.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    [name, email, await bcrypt.hash(password, 10), role]);
  const user = { id: r.insertId, name, role };
  res.json({ token: sign(user), user });
}));

app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  const [u] = await db.query('SELECT * FROM users WHERE email=?', [email || '']);
  if (!u || !(await bcrypt.compare(password || '', u.password_hash)))
    return res.status(401).json({ error: 'Wrong email or password' });
  res.json({ token: sign(u), user: { id: u.id, name: u.name, role: u.role } });
}));

app.get('/api/products', wrap(async (req, res) => {
  const rows = await db.query('SELECT * FROM products WHERE available=1 ORDER BY category, name');
  res.json(rows);
}));

app.post('/api/products', auth, admin, wrap(async (req, res) => {
  const { name, description, price, category, image_url } = req.body;
  if (!name || !(+price > 0)) return res.status(400).json({ error: 'Name and a price above 0 are required' });
  const r = await db.query('INSERT INTO products (name,description,price,category,image_url) VALUES (?,?,?,?,?)',
    [name, description || '', (+price).toFixed(2), category || 'Other', image_url || null]);
  res.json({ id: r.insertId });
}));

app.delete('/api/products/:id', auth, admin, wrap(async (req, res) => {
  await db.query('UPDATE products SET available=0 WHERE id=?', [req.params.id]); // soft delete keeps order history
  res.json({ ok: true });
}));

// Prices are read from the database, never trusted from the browser.
app.post('/api/orders', auth, wrap(async (req, res) => {
  const { items, address } = req.body;
  if (!Array.isArray(items) || !items.length || !address)
    return res.status(400).json({ error: 'Add items and a delivery address' });
  const ids = items.map(i => +i.id).filter(Number.isInteger);
  if (!ids.length) return res.status(400).json({ error: 'Add items and a delivery address' });
  const ps = await db.query(`SELECT id,price FROM products WHERE available=1 AND id IN (${ids.map(() => '?').join(',')})`, ids);
  const price = Object.fromEntries(ps.map(p => [p.id, +p.price]));
  const lines = items.filter(i => price[i.id] && i.qty > 0 && i.qty <= 50);
  if (!lines.length) return res.status(400).json({ error: 'Those items are no longer available' });
  const total = lines.reduce((s, i) => s + price[i.id] * (i.qty | 0), 0);
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const o = await c.query('INSERT INTO orders (user_id,total,address) VALUES (?,?,?)', [req.user.id, total.toFixed(2), address]);
    await c.batch('INSERT INTO order_items (order_id,product_id,qty,price) VALUES (?,?,?,?)',
      lines.map(i => [o.insertId, +i.id, i.qty | 0, price[i.id]]));
    await c.commit();
    res.json({ id: o.insertId, total });
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}));

app.get('/api/orders', auth, wrap(async (req, res) => {
  const rows = await db.query(
    `SELECT o.id,o.total,o.status,o.address,o.created_at,u.name customer,
            CAST(GROUP_CONCAT(CONCAT(oi.qty,'× ',p.name) SEPARATOR ', ') AS CHAR) items
     FROM orders o JOIN users u ON u.id=o.user_id
     JOIN order_items oi ON oi.order_id=o.id JOIN products p ON p.id=oi.product_id
     WHERE (? OR o.user_id=?) GROUP BY o.id ORDER BY o.id DESC`,
    [req.user.role === 'admin' ? 1 : 0, req.user.id]);
  res.json(rows);
}));

app.patch('/api/orders/:id', auth, admin, wrap(async (req, res) => {
  if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid status' });
  await db.query('UPDATE orders SET status=? WHERE id=?', [req.body.status, req.params.id]);
  res.json({ ok: true });
}));

/* ---------- admin: manage users ---------- */
app.get('/api/users', auth, admin, wrap(async (req, res) => {
  res.json(await db.query('SELECT id,name,email,role,created_at FROM users ORDER BY id'));
}));

app.post('/api/users', auth, admin, wrap(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '') || (password || '').length < 6)
    return res.status(400).json({ error: 'Enter a name, a valid email and a password of 6+ characters' });
  if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'Role must be user or admin' });
  const ex = await db.query('SELECT id FROM users WHERE email=?', [email]);
  if (ex.length) return res.status(409).json({ error: 'That email is already registered' });
  const r = await db.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    [name, email, await bcrypt.hash(password, 10), role]);
  res.json({ id: r.insertId, name, email, role });
}));

(async () => {
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    try {
      const st = await ensureAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD, process.env.ADMIN_NAME || 'Admin');
      console.log('Admin account (' + process.env.ADMIN_EMAIL + '): ' + st);
    } catch (e) { console.error('Could not set up admin (is the database created? run schema.sql):', e.message); }
  } else console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set - no admin account was created.');
})();

app.listen(process.env.PORT || 3000, () => console.log('Foodie running on http://localhost:' + (process.env.PORT || 3000)));
