require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '20kb' }));
app.use('/api/', rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(path.join(__dirname, 'public')));

const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
const missing = required.filter((key) => !process.env[key]);
let pool = null;
if (missing.length === 0) {
  const ssl = process.env.DB_SSL_CA
    ? { ca: fs.readFileSync(process.env.DB_SSL_CA), minVersion: 'TLSv1.2' }
    : { minVersion: 'TLSv1.2' };
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    connectTimeout: 15000,
    decimalNumbers: true
  });
} else {
  console.error('Missing database environment variables:', missing.join(', '));
}

function requireDb(req, res, next) {
  if (!pool) return res.status(503).json({ error: 'Database is not configured on the server.' });
  next();
}

app.get('/api/health', async (req, res) => {
  if (!pool) return res.status(503).json({ ok: false, missing });
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'KHALIL COFFEE API' });
  } catch (err) {
    console.error('Health check failed:', err.message);
    res.status(503).json({ ok: false, error: 'Database connection failed.' });
  }
});

app.get('/api/products', requireDb, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT d.drink_id, d.drink_name, d.price, d.is_available,
             c.category_name
      FROM drinks d
      JOIN categories c ON c.category_id = d.category_id
      WHERE d.is_available = TRUE
      ORDER BY c.category_id, d.drink_id
    `);
    res.json(rows);
  } catch (err) {
    console.error('Products query failed:', err.message);
    res.status(500).json({ error: 'Could not load menu.' });
  }
});

app.post('/api/orders', requireDb, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const phone = String(req.body.phone || '').trim();
  const items = req.body.items;
  const discountPercent = Number(req.body.discount_percent || 0);
  const bonusAmount = Number(req.body.bonus_amount || 0);
  const tipPercent = Number(req.body.tip_percent || 0);

  if (!name || !phone) return res.status(400).json({ error: 'Enter customer name and phone.' });
  if (name.length > 120 || phone.length > 20) return res.status(400).json({ error: 'Name or phone is too long.' });
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: 'The cart is empty or contains too many items.' });
  }
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100 ||
      !Number.isFinite(bonusAmount) || bonusAmount < 0 ||
      !Number.isFinite(tipPercent) || tipPercent < 0 || tipPercent > 30) {
    return res.status(400).json({ error: 'Invalid discount, bonus or tip value.' });
  }

  const normalized = [];
  for (const item of items) {
    const drinkId = Number(item.drink_id);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(drinkId) || drinkId < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ error: 'Invalid item in cart.' });
    }
    normalized.push({ drinkId, quantity });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [employeeRows] = await connection.query(
      'SELECT employee_id FROM employees ORDER BY employee_id LIMIT 1'
    );
    if (!employeeRows.length) throw new Error('No employee exists in the employees table.');
    const employeeId = employeeRows[0].employee_id;

    let customerId;
    const [customerRows] = await connection.execute(
      'SELECT customer_id FROM customers WHERE phone = ? LIMIT 1', [phone]
    );
    if (customerRows.length) {
      customerId = customerRows[0].customer_id;
      await connection.execute('UPDATE customers SET full_name = ? WHERE customer_id = ?', [name, customerId]);
    } else {
      const [customerResult] = await connection.execute(
        'INSERT INTO customers (full_name, phone) VALUES (?, ?)', [name, phone]
      );
      customerId = customerResult.insertId;
    }

    let subtotal = 0;
    const pricedItems = [];
    for (const item of normalized) {
      const [drinkRows] = await connection.execute(
        'SELECT drink_id, drink_name, price, is_available FROM drinks WHERE drink_id = ? LIMIT 1',
        [item.drinkId]
      );
      if (!drinkRows.length || !drinkRows[0].is_available) {
        throw new Error(`Drink ${item.drinkId} is not available.`);
      }
      const price = Number(drinkRows[0].price);
      subtotal += price * item.quantity;
      pricedItems.push({ drinkId: item.drinkId, quantity: item.quantity, price });
    }

    const baseDiscount = subtotal * discountPercent / 100;
    const appliedBonus = Math.min(bonusAmount, Math.max(0, subtotal - baseDiscount));
    const totalDiscount = baseDiscount + appliedBonus;
    const effectiveDiscountPercent = subtotal > 0 ? (totalDiscount / subtotal) * 100 : 0;
    const afterDiscount = Math.max(0, subtotal - totalDiscount);
    const tipAmount = Math.round(afterDiscount * tipPercent / 100);
    const total = Math.round(afterDiscount + tipAmount);

    const [orderResult] = await connection.execute(
      `INSERT INTO orders
       (customer_id, employee_id, order_status, discount_percent, tip_amount)
       VALUES (?, ?, 'new', ?, ?)`,
      [customerId, employeeId, effectiveDiscountPercent, tipAmount]
    );
    const orderId = orderResult.insertId;

    for (const item of pricedItems) {
      await connection.execute(
        'INSERT INTO order_items (order_id, drink_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [orderId, item.drinkId, item.quantity, item.price]
      );
    }

    await connection.commit();
    res.status(201).json({
      ok: true,
      order_id: orderId,
      status: 'new',
      subtotal: Math.round(subtotal),
      discount_percent: Number(effectiveDiscountPercent.toFixed(2)),
      tip_amount: tipAmount,
      total
    });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Order creation failed:', err.message);
    const clientError = /not available|No employee exists/.test(err.message);
    res.status(clientError ? 409 : 500).json({ error: clientError ? err.message : 'Could not save order. Check server database settings.' });
  } finally {
    if (connection) connection.release();
  }
});

app.get('/api/orders', requireDb, async (req, res) => {
  const phone = String(req.query.phone || '').trim();
  if (!phone) return res.status(400).json({ error: 'Phone is required.' });
  try {
    const [rows] = await pool.execute(`
      SELECT o.order_id, o.order_datetime, o.order_status,
             o.discount_percent, o.tip_amount,
             c.full_name,
             SUM(oi.quantity * oi.unit_price) AS subtotal,
             SUM(oi.quantity * oi.unit_price) * (1 - o.discount_percent / 100) + o.tip_amount AS total
      FROM orders o
      JOIN customers c ON c.customer_id = o.customer_id
      JOIN order_items oi ON oi.order_id = o.order_id
      WHERE c.phone = ?
      GROUP BY o.order_id, o.order_datetime, o.order_status,
               o.discount_percent, o.tip_amount, c.full_name
      ORDER BY o.order_datetime DESC
      LIMIT 50
    `, [phone]);
    res.json(rows);
  } catch (err) {
    console.error('Orders query failed:', err.message);
    res.status(500).json({ error: 'Could not load orders.' });
  }
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`KHALIL COFFEE server listening on ${port}`));
