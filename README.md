# Comfy Dhows Hotel: website preview

Live preview: https://comfy-dhows.comfy-dhows-preview.workers.dev
Staff dashboard: https://comfy-dhows.comfy-dhows-preview.workers.dev/admin/

The site runs on Cloudflare Workers:

- **Static pages**: `index.html`, `rooms.html`, `book.html`, `img/`, `admin/`. They are copied to `dist/` by `build.mjs`.
- **Booking server**: `src/index.js`.
- **Database**: Cloudflare D1, with the schema in `migrations/`.

The old GitHub Pages address forwards visitors here.

## Payments

- "Pay now" sends the guest to Paystack's hosted checkout, where they choose M-Pesa, card or Airtel Money.
- Paystack sends them back to `/book`. The server verifies the payment with Paystack, then marks the booking paid.
- There is a webhook at `/api/paystack/webhook`. It works only once its URL is set in the Paystack dashboard.

## Secrets

Secrets are set with `npx wrangler secret put NAME` and are never stored in this repository:

- `PAYSTACK_SECRET_KEY`: Paystack secret key. `sk_test_…` gives test mode.
- `ADMIN_PASSCODE`: staff dashboard passcode.

## Deploy

    npm install
    npm run deploy

## Local development

Put `ADMIN_PASSCODE=...` in `.dev.vars`, then run:

    npx wrangler d1 migrations apply comfy-dhows --local
    npm run dev

## Room rates

Room rates are demo values. Change them in both places:

- `ROOMS` in `src/index.js`
- `demoRates()` in the Book page
