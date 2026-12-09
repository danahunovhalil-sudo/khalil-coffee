# KHALIL COFFEE + TiDB Cloud

This project serves the mobile-friendly website and a small Node.js API from one service. The API reads the menu from TiDB and saves checkout orders in `customers`, `orders`, and `order_items`.

## Required TiDB tables

The app expects the tables already created in the `khalil_coffee` database:
- `customers(customer_id, full_name, phone, email)`
- `employees(employee_id, full_name, position, phone)`
- `categories(category_id, category_name, description)`
- `drinks(drink_id, category_id, drink_name, price, is_available)`
- `orders(order_id, customer_id, employee_id, order_datetime, order_status, discount_percent, tip_amount)`
- `order_items(order_item_id, order_id, drink_id, quantity, unit_price)`

The ingredients tables may remain as they are. This app does not need them to place an order.

## Environment variables

Set these on the hosting service (do not put real secrets in source code):
- `DB_HOST`: TiDB Cloud public endpoint host, without `https://`
- `DB_PORT`: `4000`
- `DB_USER`: TiDB database username
- `DB_PASSWORD`: newly generated TiDB password
- `DB_NAME`: `khalil_coffee`
- `DB_SSL_CA`: optional path to the CA certificate if your provider requires it

The TiDB public endpoint connection uses TLS 1.2 or later.

## Run locally

Requires Node.js 18+.

```bash
npm install
cp .env.example .env
# Edit .env with your TiDB connection values
npm start
```

Open `http://localhost:3000`. Check `http://localhost:3000/api/health`.

## Deploy

Deploy this folder as a Node.js web service on a host such as Railway. Set the environment variables above in the service settings. The start command is `npm start`. Do not commit `.env`.

## API

- `GET /api/health` - checks database connection.
- `GET /api/products` - reads available drinks and categories from TiDB.
- `POST /api/orders` - creates/reuses a customer, creates an order, and inserts order items in a transaction. Prices are read from TiDB, not trusted from the browser.
- `GET /api/orders?phone=...` - returns recent orders for a phone number.
