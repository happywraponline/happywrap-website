# Happy Memories — e-commerce starter

A responsive Next.js storefront for personalised photo magnets, gifting, machines, raw materials, digital templates, workshops and event enquiries.

## Run locally
1. Install Node.js 18.17+.
2. Run `npm install`
3. Run `npm run dev`
4. Open http://localhost:3000

## Deploy to GitHub + Vercel
1. Create a GitHub repository and push this project.
2. In Vercel choose **Add New → Project**, import the repository, and deploy.
3. No environment variables are required for the included demo storefront. Set `NEXT_PUBLIC_SITE_URL` to your deployed Vercel domain to enable the sitemap URL.

## Included
- Responsive storefront and category filters
- Product detail modal, add-to-cart, quantity updates and persistent cart
- Photo upload and preview in the custom magnet studio
- Checkout form that creates a locally stored demo order
- Demo admin area to view orders and update order status
- Enquiry form for events / B2B
- SEO metadata and sitemap/robots routes

## Important production notes
This is a functional front-end MVP with browser-local demo persistence. Orders, customer accounts, inventory and admin data are **not shared between devices** and can be lost when browser storage is cleared. The admin demo is not protected authentication. Checkout does not charge a payment method or send orders to a server. Do not accept real payments or rely on it for live fulfilment until you connect a database, secure admin authentication, server-side order APIs, email/WhatsApp notifications, and a payment gateway such as Razorpay with server-side signature verification.

Supabase can be added using the optional environment variables in `.env.example`; this starter deliberately works without a paid backend.
