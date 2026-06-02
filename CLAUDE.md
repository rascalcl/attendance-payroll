# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
pnpm dev                 # Start server (tsx watch) + Vite dev server

# Build & production
pnpm build               # Vite build client + esbuild server → dist/
pnpm start               # Run production build

# Type checking
pnpm check               # tsc --noEmit (no emit, strict)

# Formatting
pnpm format              # prettier --write .

# Tests
pnpm test                # vitest run (all server/**/*.test.ts)

# Database
pnpm db:push             # drizzle-kit generate + drizzle-kit migrate
```

Tests run in Node environment and cover only `server/**/*.test.ts`. Tests use `appRouter.createCaller(ctx)` directly — no HTTP layer, no real DB required (DB errors are caught and accepted).

## Architecture

### Stack
- **Frontend**: React 19 + Vite, TypeScript, TailwindCSS v4, shadcn/ui (Radix), wouter (routing), TanStack Query + tRPC client
- **Backend**: Express + tRPC v11, Node/tsx in dev, esbuild bundle for prod
- **Database**: MySQL via `drizzle-orm/mysql2` (connection pool with `timezone: 'Z'`)
- **Auth**: Manus OAuth — `/api/oauth/callback` exchanges code for session JWT stored in `app_session_id` cookie

### Monorepo layout (single `package.json`)
```
client/src/    React app (root: client/, index: client/index.html)
server/        Express + tRPC backend
shared/        Types and constants shared between client and server
drizzle/       Schema, migrations, relations
```

Path aliases (configured in both `tsconfig.json` and `vite.config.ts`):
- `@/*` → `client/src/*`
- `@shared/*` → `shared/*`

### Request flow
1. Browser → `POST /api/trpc` → tRPC Express middleware → `appRouter` in `server/routers.ts`
2. `createContext` (`server/_core/context.ts`) authenticates via `sdk.authenticateRequest`, reads preview-role cookies (admin-only), sets `effectiveRole`
3. Procedures use three middleware tiers: `publicProcedure`, `protectedProcedure` (requires auth), `adminProcedure` / `adminOrAccountingProcedure` (role-checked)

### Role system
Roles in `users.role`: `admin`, `accounting`, `display`, `employee`, `user`.

Admin-only preview mode: admins can impersonate any role via `preview_role` + `preview_employee_id` cookies (set via `auth.setPreviewRole`). The context exposes `previewRole`, `effectiveRole`, and `previewEmployeeId` — procedures must check these for data scoping (see `attendance.list` for the pattern).

### tRPC router structure (`server/routers.ts`)
All domain routers are nested under `appRouter`:
- `system` — Manus system router
- `auth` — login/logout/previewRole
- `users` — admin user management
- `employees` — employee CRUD
- `attendance` — check-in/check-out, records, today status
- `payroll` — calculation, settings, monthly summary, payslips
- `wageSettings` — wage history, transportation settings, withholding tax, tax settings
- `payrollAdjustments` — refund/surcharge adjustments
- `residentTax` — resident tax per employee per year-month
- `employmentInsurance` / `socialInsurance` — insurance settings
- `yearEndAdjustments` — bulk year-end adjustments
- `shift` — shift requests (available/unavailable) and confirmed shifts

### Database (`drizzle/schema.ts`)
Key tables and their relationships:
- `users` — auth accounts (1:1 optional link to `employees` via `employees.userId`)
- `employees` — employee master; `employeeCode` is the QR code identifier
- `attendance_records` — check-in/out per employee; `workMinutes` is stored computed on checkout
- `payroll_records` — monthly computed payroll snapshot (upserted on calculation)
- `wage_histories` — time-series wage changes; payroll calculation picks the record effective on the pay period
- `transportation_settings` — daily or monthly transport fee per employee
- `payroll_adjustments` — refund/surcharge queue; applied and marked on calculation
- `withholding_tax_table` — NTA tax table cache (seeded separately)
- `employee_tax_settings`, `employee_resident_tax_settings`, `employee_employment_insurance_settings`, `employee_social_insurance_settings` — per-employee tax/insurance overrides

Monetary columns use `decimal(10,2)` in the DB but are returned as strings by Drizzle; always parse with `parseFloat()` or `Number()` before arithmetic.

All timestamps are stored as UTC; the server uses JST (`UTC+9`) for payroll period calculations. The `timezone: 'Z'` option on the MySQL pool ensures mysql2 treats TIMESTAMP columns as UTC correctly.

### Payroll calculation (`server/db.ts` → `calculatePayrollFromAttendance`)
- Aggregates attendance records for a closing-day-based period (not calendar month)
- Work time is rounded down to 15-minute units
- Overtime is hours above `overtimeThresholdMinutes` per day
- Applies wage history (uses the effective record on the last day of the period)
- Applies transportation settings (daily × work days, or monthly fixed)
- Calculates withholding tax from `insuranceCalc.ts` (NTA Reiwa 7 monthly table, column = dependents count) or from DB table cache
- Calculates employment/health/pension insurance from `insuranceCalc.ts` (prefecture-based rates, Kumamoto default)
- Applies pending `payrollAdjustments` and marks them applied

### Automatic payroll recalculation (`server/payrollCron.ts`)
A daily cron job recalculates payroll for all employees at a configured JST hour (default 19:00). Cron is rescheduled dynamically when `payroll.updateSettings` changes `autoCalcHour`.

### Frontend patterns
- tRPC client is configured in `client/src/main.tsx` with `superjson` transformer and `credentials: "include"`
- `useAuth` hook (`client/src/_core/hooks/useAuth.ts`) wraps `trpc.auth.me`; it exposes `isPreviewMode`, `previewRole`, `actualRole`
- All UI components in `client/src/components/ui/` are shadcn/ui primitives — do not rewrite them, extend via composition
- Routing uses `wouter`; the wouter package is patched (`patches/wouter@3.7.1.patch`)
- Pages live in `client/src/pages/`; the layout wrapper (`DashboardLayout`) provides the shell with `PageHeader` and `BottomNav`

### Seeding
- `seed-dummy.mjs` / `seed-dummy-v2.mjs` — dummy employee + attendance data
- `seed-real-data.mjs` — real employee data
- `seed-withholding-tax.mjs` — populate `withholding_tax_table` from hardcoded NTA data

### Environment variables
Required at runtime (via `.env` or process env):
- `DATABASE_URL` — MySQL connection string
- `JWT_SECRET` — session cookie signing
- `VITE_APP_ID` — Manus app ID
- `OAUTH_SERVER_URL` — Manus OAuth server
- `OWNER_OPEN_ID` — first admin user's openId
- `BUILT_IN_FORGE_API_URL` / `BUILT_IN_FORGE_API_KEY` — S3-compatible file storage proxy
