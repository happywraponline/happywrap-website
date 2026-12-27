# HappyWrap: change request (27 Dec)

You are working in my existing HappyWrap repo (React + Vite in `client/`, Express + Prisma in `server/`, Supabase, Cloudinary, one Vercel project). You have no web access. Everything you need is in this file and in `references/`.

## 0. Ground rules
- Start from the latest `main`, on a new branch `feature/changes-27dec`. Do not push to `main` or deploy to production.
- First read every file in `client/src`, `server/src`, `server/prisma`, `references/`, plus `vercel.json`, `.env.example` and `README.md`. Then give me a short plan and wait.
- Where this file conflicts with `happywrap-build-prompt.md`, this file wins.
- The database already exists. Add new Prisma migrations. Never edit `0_init`, never run `migrate reset`, and tell me before any step that could lose data.
- Never invent prices, products, reviews or contact details. Never print or commit secrets.
- Keep HappyWrap's logo, colours and fonts. No cron jobs. No server memory or disk for state.
- Do not touch `wed/` or its URLs.
- Money is integer paise. Recalculate all prices on the server.
- Finish one phase, run `npm test` and `npm run build`, tell me what to click to check it, then stop.

## Phase 1: Fix existing bugs first
1. **Ordered photos are never linked to orders.** `/api/uploads/register` creates an `Upload`, but `/api/orders` never sets `orderItemId`, so admin cannot see the photo. Cleanup would also delete it after 7 days.
   - Return `uploadId` to the client and keep it on the cart item.
   - Checkout accepts `uploadId`, checks it exists and is unused, and links it to the order item in a transaction.
   - Make `deleteAfterAt` nullable. Unlinked upload: now + 7 days. Linked, active order: null. Delivered or cancelled: now + 60 days. Back to an active status: null.
2. **Custom magnets cannot be checked out** (price 0, no product). Fixed in Phase 5.
3. **Product images may break:** the client uses `VITE_CLOUDINARY_CLOUD_NAME || "demo"`, but that variable is not in `.env.example`. Add it, and set `envDir: ".."` in `vite.config.js` so the root `.env` is read. Add it to the Vercel list in the README.
4. **Upload endpoints are open.** Add database-backed rate limiting to the signature and register endpoints. On register, verify with Cloudinary that the asset exists, is `authenticated` and is in `happywrap/customer-photos`.
5. **Source photo limit:** phone photos can exceed 10 MB. Accept source files up to 30 MB, since only the cropped export is uploaded. The export must stay under 10 MB.
6. Wrap `localStorage` cart reads in try/catch.

## Phase 2: Header, cart and Home

### Header (`App.jsx`)
- Remove the top band "Little things. Big smiles. Made personal." (`.announcement`) and its CSS.
- Menu order: **Home | Shop | Create | Bookings | Cart**.
- Home is shown in the menu but never gets the highlighted/active style.
- **Bookings** replaces the separate Events and Workshops links. It is a dropdown with "Event Booking" (`/events`) and "Workshop Booking" (`/workshops`). It must work by click, touch and keyboard, close on Escape, outside click and navigation, and expand inline in the mobile menu. Highlight Bookings on either route.
- **Cart** is a plain menu item: remove the orange `nav-cta` pill on all pages.
- Cart shows the number of items (sum of quantities) as a small badge, hidden at 0, with an accessible label such as "Cart, 3 items". Create one `CartContext` used by every page, so the badge updates instantly, persists on refresh and syncs across tabs.
- Update the footer links to match.

### Home
Section order:
1. Hero (unchanged)
2. Ticker (unchanged)
3. "Find your kind of happy": only **Fridge Magnets, Personalised Gifts, 3D Printed Gifts**, in a three-column grid (one column on mobile). Each card links to its own category page (currently they all link to `/shop`).
4. Create feature. Update its text: remove "shape".
5. Why HappyWrap
6. **New section:** heading "Everything you need to start your business", one short line, and a **Machines & Materials** button to `/shop/machines-and-materials`.
7. "Let's create something wonderful" (stays last)

## Phase 3: Data model and Shop

### Data model
- `Category`: add `sortOrder`. Order everywhere: Fridge Magnets, Personalised Gifts, 3D Printed Gifts, Machines & Materials. Stop sorting by name.
- `Category`: add `orderMode`: `CART` (Fridge Magnets, Machines & Materials) or `WHATSAPP` (Personalised Gifts, 3D Printed Gifts).
- Ready-made magnets: `Product.magnetTheme` = `RELIGION | CHARACTERS | QUOTE | OTHERS`.
- `ProductVariant` (productId, label, price, stock, active) for sizes with their own prices. Ready-made magnet sizes: **Square 2" × 2"** and **Rectangle 2.5" × 3.5"**.
- Update the seed to be safe to re-run.

### Routes
| Route | Content |
|---|---|
| `/shop` | Heading "All categories". Four category cards in the same style as Home's "Find your kind of happy". No product grid. |
| `/shop/fridge-magnets` | Two large choices: **Make your own photo magnets** (to `/create`) and **Readily available photo magnets** |
| `/shop/fridge-magnets/ready-made` | Tabs: Religion, Characters, Quote, Others (theme kept in the URL query). Product grid with size choice. |
| `/shop/personalised-gifts` | Product list |
| `/shop/3d-printed-gifts` | Product list |
| `/shop/machines-and-materials` | Product list |

- On category pages keep a menu of the four categories in the order above.
- Loading, empty and error states everywhere. Unknown slug shows "not found".

### Ordering behaviour
- `CART` products: **Add to cart**. A size must be chosen when variants exist.
- `WHATSAPP` products: no cart button. Show **Send order on WhatsApp**, which opens `https://wa.me/919787778647?text=...` with product name, chosen options, quantity, price and page link, URL-encoded. No database record.
- The server rejects `WHATSAPP` products in checkout. Remove any already stored in a cart and tell the customer.

## Phase 4: Checkout and payment
Cart items (ready-made magnets, custom magnets, machines and materials) go **cart → checkout → payment**. Use **Razorpay in TEST MODE only**. This is a student project, so no real money is taken. This replaces "Send order on WhatsApp" for cart orders.

- Env: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Refuse to start payment unless the key ID begins with `rzp_test_`. The secrets stay on the server.
- Install the official `razorpay` npm package.
- `POST /api/checkout`: validate details and items, price from the database, create the `Order` with `paymentStatus=PENDING`, create a Razorpay order (`amount` in paise, `currency: "INR"`, `receipt`: order code), store its ID, and return that ID, the amount and the key ID.
- Client loads `https://checkout.razorpay.com/v1/checkout.js` and opens it with `key`, `amount`, `currency`, `order_id`, `name`, `prefill` and `handler`.
- `handler` sends `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` to `POST /api/checkout/verify`. The server compares, in constant time, the HMAC-SHA256 (hex) of `storedOrderId + "|" + paymentId` using the key secret.
- `POST /api/payments/webhook` for `payment.captured`: verify the `x-razorpay-signature` header (HMAC-SHA256 of the **raw body** with the webhook secret), so register the raw parser before `express.json()`. Check the amount.
- Marking paid must be idempotent and reduce stock only once, never below zero.
- Clear the cart only after verified payment. Handle dismissal and failure with a retry.
- Success page: order code, items, total, "Test payment: no money was charged".
- Label checkout clearly as test mode. No delivery charge for now; say it is not included.
- Add unit tests for signature checks, price tampering and double verification.

## Phase 5: Create page (match `references/create.png`)
Open the screenshot first. Match its layout and flow using HappyWrap's colours, fonts and my own wording. Do not copy their header, footer, logo, text or prices.

**Layout**
- Centred badge, title and subtitle. Add a two-way size switch: **Square 50 × 50 mm** and **Rectangle 63.5 × 89 mm**. Badge and title change with the size. No shape control.
- Desktop: two columns. Stacked on mobile.
- Left: large "Upload Photos" drop zone (click or drag and drop, several files) with a counter such as 1/2; a tip to use Crop; **"Fill remaining N with duplicates"**; thumbnails with Crop and Remove, a "Ready" mark, and empty "+" slots.
- Right: "Select your bundle" radio cards (piece count, price, shipping fee or Free shipping); first six shown, then "Show N more packs"; "Special instructions" (max 500 characters); total price card with **Add to cart**.
- Only show "inclusive of GST" if I enable it in admin.

**Crop window (moving the photo)**
- Crop opens a dialog with a frame in the selected size's shape.
- **Move on X and Y:** drag with mouse or finger (Pointer Events, `touch-action: none`), arrow keys (Shift for bigger steps), and sliders "Move left/right" and "Move up/down".
- Zoom, rotate, Reset, Cancel, Save. Focus stays in the dialog and Escape cancels.
- The photo always covers the frame: clamp offsets for the zoom and rotation.
- Store offsets as fractions of the frame. Use one draw function for thumbnail and export. Respect EXIF orientation.
- Export 1181 × 1181 or 1500 × 2102 px JPEG. Warn below 300 DPI. If HEIC cannot be decoded, ask for JPG or PNG.
- Remove the old caption, circle and arch code.

**Rules**
- Add to cart is enabled only when the number of photos equals the bundle size and the price is set.
- Choosing a smaller bundle never silently deletes photos: ask which to remove.
- Changing size keeps the photos and resets their crops.
- One bundle is one cart line holding all its photos and the notes. It counts as 1 in the cart badge.
- Upload with progress; a failed photo can be retried without re-uploading the rest.
- Data: `MagnetBundle` (size, pieces, price, shippingFee, active, order). Seed piece counts 2, 4, 6, 8, 10, 15 with price 0 and inactive. I add prices and more packs in admin.
- An order item links to many `Upload` rows, with their order. Store the bundle's size, pieces and price on the order item.
- Shipping for the cart: free if any bundle has free shipping, otherwise the highest single bundle fee. Calculate on the server and show it in cart and checkout.
- This replaces the single "Custom photo magnet" variants and the "no delivery charge" line in Phase 4 for bundles.

## Phase 6A: Workshop page (match `references/workshop.png`)
- Breadcrumb Home > Workshop.
- Two columns: left, a large rounded poster with a "WORKSHOP" badge; right, title, long description (keep line breaks and emoji), four info cards (**Date, Time, Venue, Price**), then a **Book Your Seat** card.
- Form, in this order: **Your Name, Email Address, WhatsApp Number**. One seat per booking.
- Button: **Book Live Session • ₹price**, opening Razorpay test checkout.
- One upcoming workshop: show it at `/workshops`. Several: show a card list, each opening `/workshops/:slug`. None: friendly empty state.
- Full workshop: show "Sold out". Never oversell (check and hold in one transaction).
- Success screen: booking code, details, "Test payment", and a WhatsApp button.

## Phase 6B: Event page (match `references/event.png`)
Top to bottom:
1. Breadcrumb, then a gradient hero in HappyWrap colours: "Book Your Event", one line on the flow, and a card with Call and WhatsApp buttons (919787778647).
2. **Event Packages:** two cards (square, rectangle), each listing tiers with quantity range and price per piece, plus the extra-piece price on the day.
3. Left column, numbered cards:
   - **1. Date & slot:** event type dropdown, event date (no past dates), slot buttons **Morning till Afternoon, Evening till Night, Entire Day**, disabled until a date is chosen, then showing only free slots.
   - **2. Magnets:** size choice, number of pieces, and the matching package and rate.
   - **3. Venue:** Within base city (flat travel fee) or Outside (quoted), venue address, city.
   - **4. Your details:** Name, Mobile number, Email, optional notes.
4. Right column, sticky on desktop: **Estimated cost** (pieces × rate, travel, total, advance to pay now, balance), **Pay ₹X & lock slot**, and below it a "Prefer to talk to us?" card. On mobile it follows the form.
5. **Event FAQs** accordion with these questions: What do you do at an event? Which magnet sizes do you offer? What is the minimum order? Which slots can I book? How do I lock my date? Are there travel charges? Can guests get extra magnets on the day? How can I change my booking or ask a question?

**Rules**
- Tiers: 100, 101–250, 251–500, above 500 pieces. Minimum 100. All names, ranges, prices, travel fee, base city, advance percentage (default 90), sizes (default 2 × 2 in and 2.5 × 3.5 in), event types and FAQ answers are admin settings. Seed prices as 0 and disable payment until set. Never copy their prices, names or answers.
- Outside base city: no online payment. Save an enquiry and offer WhatsApp for a quote.
- Entire Day conflicts with both other slots. Morning and Evening can both be booked on one date.
- The server recalculates everything and prevents double booking with a transaction and a database constraint.

**Booking and payment (both pages)**
- This replaces "enquiry only" bookings.
- Reuse the Razorpay test-mode, verify and webhook code from Phase 4.
- A `Booking` (or extended `Enquiry`) stores type, code, customer details including email, amounts, advance, balance, payment status and `holdExpiresAt`.
- Hold a seat or slot for 15 minutes during payment. Treat expired holds as free when reading; no cron. If a late payment arrives for a seat or slot already taken, mark it "needs attention" for admin.
- No email service yet: do not claim that an email was sent. Show the confirmation on screen.

## Phase 7: Admin dashboard
- Dashboard layout with a left sidebar (drawer on mobile): **Dashboard, Orders, Products, Categories, Magnet bundles, Workshops, Events, Enquiries, Photos**, and Sign out. Each is its own route under `/admin/...`. Hide the public header and footer on admin.
- Dashboard: counts of new orders, paid orders, new enquiries, upcoming workshops and low stock, plus recent orders.
- **Remove "Slug" from all forms.** A slug is the readable part of a URL (`/product/heart-magnet`). Generate it on the server from the name, add `-2`, `-3` for duplicates, and keep it unchanged when the name is edited.
- Products: add, edit, hide, delete (block deleting if it has orders; hide it). Category, magnet theme, variants with price and stock, image upload, reorder and remove. Show only fields relevant to the category.
- Orders: search, payment status, order status, item details and sizes, photo downloads.
- Workshops: create and edit every detail on the public page: title, description, poster image, date, start and end time, venue (or Online), price, total seats, active. See who booked and their payment status. Add a migration.
- Magnet bundles: size, pieces, price, shipping fee, active, order.
- Events: packages and tiers, extra-piece price, travel fee, base city, advance percentage, event types, FAQs, blocked dates, and bookings with advance and balance.
- Enquiries: filter by event or workshop, notes, status, seats left.
- Photos: show expired count and delete after confirmation, using an in-page dialog.
- Every admin write endpoint keeps the auth and CSRF checks.

## Final check
- Test at 360 px, 768 px and 1440 px, and by keyboard.
- Test both order flows, workshop and event bookings, double-booking attempts, photo visibility in admin, direct URL refresh, and `/wed/index.html`.
- Update `.env.example` and the README, including new Vercel variables and the webhook URL.
- List anything not done or assumed.