# HappyWrap: build prompt

You are a senior full-stack developer and designer working in my existing repository. Turn the current static HappyWrap landing page into a React + Node.js shop with an admin panel.

## How to work
1. Read the whole repo first (`index.html`, `styles.css`, `script.js`, `assets/`, `wed/`).
2. Reply with a short plan, folder structure, database schema and any questions. Wait for my approval.
3. Work on a new branch. Build one phase at a time, run and test it, tell me how to check it, then stop and wait.
4. Never invent products, prices, reviews or contact details. Use clearly labelled sample data.
5. Never commit secrets. Keep a `.env.example` up to date.

## Business
- HappyWrap: "Personalised Gifts. Crafted Creatively." Based in India, prices in INR.
- Orders are placed through WhatsApp: **919787778647**. No online payment.
- Event and workshop bookings are enquiry forms that I confirm manually.
- Guest checkout only. The only login is for admin.

## Stack
- `client/`: React, Vite, React Router, plain CSS with design tokens (CSS variables).
- `server/`: Node.js, Express, Prisma, PostgreSQL (hosted on Neon or Supabase, via `DATABASE_URL`).
- Images: Cloudinary.
- Deploy on Vercel Hobby as one project. React is served from `client/dist`, `/api/*` uses one Express function, and other routes fall back to `index.html`.
- Run Vercel functions in Mumbai (`bom1`). Keep `wed/` static pages at their existing URLs.
- This is a non-commercial student project. Do not switch the live domain until approval.
- Validate all input on the server (Zod).

## Pages
| Route | Content |
|---|---|
| `/` | Home: all the content of the current page, with a new look and layout |
| `/shop` | All four categories |
| `/shop/:category` | Fridge Magnets, Personalised Gifts, 3D Printed Gifts, Machines & Materials |
| `/product/:slug` | Photo gallery, price, options, quantity, add to cart |
| `/create` | Create your own fridge magnet |
| `/events` | Event booking enquiry |
| `/workshops` | Upcoming workshops and booking enquiry |
| `/cart`, `/checkout` | Cart and WhatsApp order |
| `/admin` | Admin panel |

Keep the files in `wed/` working at their current URLs, unchanged.

Feature reference: https://snaptalesmagnet.in/ . Follow its user flows for Create, Machines & Materials and the bookings. Do not copy its design, text, images or code. Check `docs/reference/` for screenshots. If it is empty, ask me for them before building those pages.

## Design
- Keep the logo and brand colours: teal `#009ea8`, orange `#f47739`, yellow `#ffc94a`, brown `#342b29`, cream `#fcefe1`.
- Keep the warm, playful tone, but give the layout a clearly different look from both the current page and the reference site. The memorable idea: the customer's photos as magnets (for example, a hero "fridge door" with magnets that can be dragged).
- Propose type, layout and a Home wireframe for my approval before styling.
- Mobile first (most visitors will be on phones). Keyboard accessible, visible focus, respects reduced motion.
- Every list and form needs loading, empty and error states.

## Data
Money is stored as integer paise.
- `Category`, `Product` (name, slug, description, price, stock or made-to-order, needs photo, active), `ProductOption`, `ProductImage` (Cloudinary public ID, order)
- `Upload` (public ID, created date, linked order item, delete-after date)
- `Order` (code like HW-7K3Q9, name, phone, address, pincode, status, total), `OrderItem` (snapshot of name, price and options)
- `Workshop` (date, venue, seats, price), `Enquiry` (type: event or workshop, details, status, notes)
- `AdminUser`

## Create your own magnet
1. Upload one or more photos (JPG, PNG, HEIC).
2. Pick size and shape. Crop, zoom, rotate. Add an optional short caption.
3. Show a live magnet preview.
4. In the browser, export the crop as a JPEG about 1500 px on the long side, under 10 MB. Warn if the source is too small to print well.
5. Upload and add to cart. The cart survives a page refresh.

## Cart and WhatsApp order
1. Customer enters name, phone, address and pincode.
2. The server recalculates every price from the database (never trust the browser), saves the order as "New" and creates the order code.
3. Show a confirmation with an "Send order on WhatsApp" button that opens `wa.me` with the code, items, quantities and total.
4. The message has no photos or photo links. I find photos in admin by order code.
5. Say clearly that the order is confirmed only after I reply. Delivery charge and payment are agreed on WhatsApp.

## Bookings
- Event form: name, phone, event type, date, city, expected guests, message.
- Workshop form: chosen workshop, name, phone, seats, message.
- Save the enquiry first, then offer a WhatsApp button with a summary.
- Seats reduce only when I mark an enquiry "Confirmed". Block confirming more seats than are left.

## Images and privacy
- Product images: public, uploaded from admin, delivered resized with automatic format and quality.
- Customer photos: Cloudinary `authenticated` delivery. Only logged-in admin gets signed links.
- Signed uploads only; the API secret stays on the server. Limit file type and size in Cloudinary signatures. Do not use server-memory or local-disk rate limits.
- Do not use cron jobs or scheduled photo cleanup. Customer photos expire after 60 days after delivery or cancellation; an admin confirmation button deletes expired photos manually.
- Tell the customer about this on the Create page.
- Never store images in Git or as database blobs.

## Admin
- Secure login (hashed password, httpOnly cookie, rate limit, CSRF protection). First admin created by a seed script.
- Manage categories, products, images and workshops.
- Orders: search by code or phone, view and download photos, set status (New, Confirmed, In production, Shipped, Delivered, Cancelled).
- Enquiries: view, add notes, set status.

## Phases
1. Project setup, database schema, seed data.
2. Design system, header, footer, Home.
3. Admin login, products and image uploads.
4. Shop and product pages.
5. Create your own magnet.
6. Cart, checkout, WhatsApp order, admin orders.
7. Event and workshop bookings.
8. SEO, performance, photo cleanup, tests for pricing, orders and access control, and a beginner-friendly deployment guide.