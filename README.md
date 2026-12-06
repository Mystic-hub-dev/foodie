# Foodie – food delivery app
HTML + CSS + vanilla JS front end, Node/Express API, MariaDB database.

## Run it
1. Install Node 18+ and MariaDB 10.5+.
2. `mariadb -u root -p < schema.sql` (or `mysql -u root -p < schema.sql`) (creates the `foodie` database, tables and 9 sample dishes)
3. `cp .env.example .env` and set `DB_PASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`
4. `npm install && npm start`
5. Open http://localhost:3000

## Using it
- On start the server creates the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (if it doesn't exist). Log in with it; a **Manage** tab appears to create users (customer or admin), add/remove products and update order statuses.
- Need another admin from the terminal? `npm run create-admin -- "Name" email password`
- Any other account can browse, fill the cart, and place and track orders.

## Notes
- Passwords are hashed (bcrypt); login uses a JWT stored in the browser.
- Order totals are calculated on the server from database prices.
- Removing a product hides it but keeps old orders intact.
- Not included yet: payments, image upload, password reset.
