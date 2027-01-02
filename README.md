# MTL Coffee

Mobile-first QR ordering web app with weekly sales cycles, real-time order tracking, admin order/menu management, and sales reports. Built with a clean, neutral plain-design baseline ready for custom styling.

## Stack

- **Frontend:** React 19 + TypeScript + Vite + React Router
- **API & Worker:** Cloudflare Pages Functions + weekly rollover scheduled worker
- **Database / Auth / Realtime:** Supabase (runs 100% locally via Docker Desktop for testing)

## Local Setup with Docker Desktop (No Cloud Supabase Needed)

### 1. Start Docker Desktop & Local Supabase

From the repo root (`C:\projects\mtlcoffee`):

```powershell
npx supabase start
```

This starts local Postgres 17, Auth, Realtime, Storage, and Supabase Studio (`http://127.0.0.1:54323`), runs the consolidated schema in `supabase/migrations/`, and seeds the coffee menu from `supabase/seed.sql`.

Copy the printed **API URL**, **anon key**, and **service_role key** into:

- `app/.env.local` (see `app/.env.example`)
- `app/.dev.vars` (see `app/.dev.vars.example`)

### 2. Install App Dependencies & Seed a Local Admin Account

```powershell
Set-Location C:\projects\mtlcoffee\app
npm install
node ./scripts/seed-local-admin.mjs
```

Default local accounts:
- **Admin:** `admin@mtlcoffee.local` / `password123` (routes: `/admin/*`)
- **Super:** `super@mtlcoffee.local` / `password123` (routes: `/super/*`, includes Feature Flags)

### 3. Build & Run Locally

```powershell
npm run build
npm run pages:dev
```

Open:
- Storefront: `http://127.0.0.1:8788/`
- Customer Menu: `http://127.0.0.1:8788/q/main`
- Order Status: `http://127.0.0.1:8788/order-status`
- Admin Dashboard: `http://127.0.0.1:8788/admin/login`
- Local Supabase Studio: `http://127.0.0.1:54323`

### Resetting Local Database

```powershell
npx supabase db reset
Set-Location C:\projects\mtlcoffee\app
node ./scripts/seed-local-admin.mjs
```
