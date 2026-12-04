This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Branch-Based Environments (`dev` and `prod`)

Use separate local env files so each branch points to the correct database/project:

- `.env.development.local` for your `dev` branch
- `.env.production.local` for your `prod` branch

Setup:

```bash
# from repo root
cp .env.development.local.example .env.development.local
cp .env.production.local.example .env.production.local
```

Then fill each file with the correct credentials for that environment.

Required auth variable:

- `AUTH_JWT_SECRET`

Optional development database fallback:

- Set `DATABASE_URL` to local Postgres.
- Set `SUPABASE_DB_URL` to the Supabase connection pooler URI.
- The app switches to Supabase only when the local database cannot be reached.
- SQL and authentication errors do not trigger a fallback.

Login credentials are read from the `public.users` table in your database.

Notes:

- `npm run dev` uses development env files.
- `npm run build` / `npm run start` use production env files.
- `npm run db:check:dev` checks DB using `.env.development.local`.
- `npm run db:check:prod` checks DB using `.env.production.local`.
- Create/update login user in DB:
  - `npm run db:user:create:dev -- <username> <password>`
  - `npm run db:user:create:prod -- <username> <password>`

## Transaction payment rollout

Back up the transaction database and replace the previous app version before
staff resume entering transactions. On the first database-backed request,
the app creates the payment table and records an opening payment for each
previously paid transaction. Opening payments have no receipt date. The
migration can run again without duplicating a payment.

After deployment, compare transaction counts, received totals, and outstanding
balances against the backup. If you need to roll back after staff record new
payments, preserve the new transaction and payment records for reconciliation
before reopening the previous app version.

## Device reminders

The dashboard uses the Jakarta calendar to show dispatch and payment
reminders. Balances with no payment due date appear on the dashboard.
Under **Profile → Pengaturan notifikasi**, staff can enable
notifications and choose delivery, payment, or both types of reminder for
each device. **Kirim notifikasi uji** checks how an alert appears on that
device. The daily push summary contains counts and opens the dashboard when
tapped.

Generate a persistent VAPID key pair with `npx web-push generate-vapid-keys`.
Configure the following environment variables on the HTTPS deployment:

| Variable | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY` | The generated public key |
| `VAPID_PRIVATE_KEY` | The generated private key, stored as a secret |
| `VAPID_SUBJECT` | A contact URI such as `mailto:admin@example.com` |
| `CRON_SECRET` | A strong secret used by the reminder scheduler |

`vercel.json` schedules the production reminder run daily at 08:00 Jakarta
time. Vercel supplies `CRON_SECRET` as the bearer token. For self-hosting,
schedule an HTTPS GET to `/api/reminders/dispatch` at 01:00 UTC with the
header `Authorization: Bearer <CRON_SECRET>`. A retry on the same Jakarta
day skips devices that already received the summary. A `503` from the route
indicates missing configuration or a delivery failure.

On iPhone and iPad, add the app to the Home Screen and enable notifications
from the installed app. On supported devices, the browser can display the
summary while the app is closed.

## Import orders with Groq

Set the server-side `GROQ_API_KEY` in the environment where you want to enable
the feature. In **Add Transaction**, open **Import order**. Paste an Indonesian
or English order message, or upload one JPEG, PNG, or WebP screenshot or photo
up to 3 MB. Select **Read order** or **Read image**. Review the product matches
and quantities, then apply the draft and save the transaction. Tokoebo uses
catalog pricing. Enter fees, due dates, and payments in the transaction form.

Tokoebo sends the selected message or image to Groq for extraction and keeps
the source out of the transaction record. Remove or crop out unnecessary
customer details before submitting. The database records a per-user cooldown
to allow one request every 15 seconds
across app instances.

For the pilot, compare manual and assisted entry on 20–30 anonymized orders
and track the time to save a correct order, order-line corrections, and Groq
usage per saved order. The proposed rollout target is a 30% reduction in median
entry time with no increase in saved-order errors.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
