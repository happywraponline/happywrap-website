# Happy Memories — local-first e-commerce starter

A warm, responsive storefront with a custom photo-magnet preview, browser-persisted cart, SQLite order database and password-protected admin area.

## Requirements
- Node.js 18 or newer
- npm

## Run locally
1. Extract this folder.
2. Open a terminal in the `happy-memories` folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env` and change the admin password and session secret.
5. Start the website:
   ```bash
   npm start
   ```
6. Visit http://localhost:3000

## Admin
Click **Store admin** in the footer.

Default local credentials (change these in `.env` before use):
- Email: `admin@happymemories.local`
- Password: `HappyMemories@123`

## Included functionality
- Product catalogue, category filtering and search
- Photo upload preview with zoom and position controls
- Browser-persisted cart
- Checkout and order creation in SQLite
- Cash on Delivery and manual UPI selection (UPI is not automatically verified)
- Admin product create/edit/archive, stock view and order status management
- Local image upload endpoint for admin products

## Important production work before taking real orders
- Use HTTPS and configure secure session cookies and a persistent production session store.
- Configure real shipping rates, tax rules, privacy/retention policy and customer support details.
- Integrate a payment gateway (e.g. Razorpay) with server-side signature verification and webhook handling; no payment gateway is connected in this local build.
- Add order email/SMS notifications, customer accounts, password reset and automated backups.
- Customer photos are currently compressed and previewed in the browser, then represented in the order as a photo-attached flag and custom note. The actual photo file is **not uploaded or attached to the order**. Add a secure upload/order-asset workflow before production.
- Product demo images use remote Unsplash URLs; replace with owned/licensed product photography before launch.
- The admin dashboard is a functional local admin, but customer accounts, refunds, discount codes, automated tax/shipping integrations and payment reconciliation are not implemented yet.

## Data
- SQLite database: `data/happy-memories.sqlite`
- Admin product images: `uploads/`

Back up both directories before moving the store.
