# HappyWrap

Student shop project for Vercel Hobby and Supabase Free.

## Development

1. Copy `.env.example` to `.env` and set `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
2. Run `npm install`.
3. Run `npm run prisma:generate -w server`.
4. Run `npm run prisma:migrate -w server`.
5. Run `npm run prisma:seed -w server`.
6. Run `npm run dev`.

The client runs on `http://localhost:5173`; the API runs on `http://localhost:3001`.

## Tests

Run `npm test` for server tests covering database-price totals, stock, workshop seat limits and Razorpay signature checks.

Run `npm run build` before previews. It generates Prisma and builds `client/dist`, then copies `wed/` pages into static output.

## Photo cleanup

There is no cron job. In `/admin`, use **Delete expired photos** after confirmation. The button removes only customer photo uploads whose retention date has passed.

## Existing static pages

The files in `wed/` remain at their current URLs and must not be moved or modified as part of the shop migration.

## Supabase setup

1. Create a Supabase project.
2. Set `DATABASE_URL` to the transaction pooler on port `6543`, with `?pgbouncer=true`.
3. Set `DIRECT_URL` to the session pooler on port `5432`.
4. Add `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` to `.env`.
5. Run `npm run prisma:migrate` locally to apply migrations.
6. Run `npm run prisma:seed` to create the first admin and four shop categories.

Never commit `.env` or the `server/.env` copy.

## Cloudinary setup

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `.env`.
Product images use public delivery. Customer magnet uploads use authenticated delivery and server-generated signatures.

## Vercel environment variables

Add these in the Vercel project settings:

- `DATABASE_URL` — Supabase transaction pooler, port `6543`, with `?pgbouncer=true`
- `DIRECT_URL` — Supabase session pooler, port `5432`, for migrations
- `CLIENT_URL` — the production domain or `https://<project>.vercel.app`
- `COOKIE_SECRET`
- `CSRF_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `ADMIN_NAME`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `VITE_CLOUDINARY_CLOUD_NAME` — Vite public Cloudinary cloud name
- `RAZORPAY_KEY_ID` — must start with `rzp_test_`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Do not add `PORT`; Vercel assigns the function port.

Configure the Razorpay test webhook at `https://<your-domain>/api/payments/webhook` for the `payment.captured` event. Use `RAZORPAY_WEBHOOK_SECRET` as the secret. Keep all Razorpay secrets on the server.

## Deploy to Vercel

1. Push the branch to GitHub.
2. Import it as one Vercel project.
3. Use the root directory. Vercel will read `vercel.json`.
4. Add the environment variables above.
5. Deploy a preview from a branch. Do not switch the live/production domain until it is approved.
6. Apply Supabase migrations locally using `DIRECT_URL`: `npm run prisma:migrate`.
7. Seed locally using `npm run prisma:seed`.
8. Check `/api/health`; it should return a successful tiny database query.
9. Test `/admin`, `/shop`, `/create`, `/wed/index.html`, and direct React routes.

Vercel serves `client/dist` as static files. `/api/*` is handled by one Express function in `bom1`, and other routes fall back to `index.html`.

## Change request migrations

The 27 December changes use new additive migrations:

- `20261227_phase1_upload_linking`
- `20261227_phase3_shop_model`
- `20261227_phase4_razorpay`
- `20261227_phase5_custom_bundles`
- `20261227_phase6_bookings`

Do not edit `0_init` or run `migrate reset`.

## Final verification checklist

- Test 360 px, 768 px and 1440 px widths.
- Test the header dropdown with mouse, touch and keyboard, including Escape and outside click.
- Test direct refresh for `/shop`, `/create`, `/events`, `/workshops`, `/admin/products`, and `/wed/index.html`.
- Test cart persistence, cross-tab badge updates, custom bundle photo upload/crop, checkout and Razorpay test dismissal/failure/retry.
- Test workshop and event payment holds, expired holds, sold-out state and double-booking attempts.
- Confirm an outside-base-city event saves a quote enquiry and does not open payment.
- Check admin photo downloads and the confirmed expired-photo cleanup.
