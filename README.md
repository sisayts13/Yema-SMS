# Yema School Management System

A school management system for Kindergarten through Grade 12, with role-based
access for administrators, registrars, teachers, and accountants.

## Technology stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express 5, TypeScript, Zod validation
- **Database:** PostgreSQL (plain SQL migrations, `pg` driver)
- **Authentication:** JWT in an HTTP-only cookie, bcrypt password hashing

## Modules

Students, Teachers, Subjects and Academics, Attendance, Assessments and
Grading, Finance (fee structures, invoices, payments), Reports, Settings, and
User Management (administrators only).

## Roles and permissions

Every signed-in user can read all modules except Finance. Changes are limited
by role, and the API enforces this (the interface only hides what a role
cannot use).

| Module | Read | Create, edit, delete |
|---|---|---|
| Students, Teachers, Subjects | all roles | `school_admin`, `registrar` |
| Attendance, Assessments | all roles | `school_admin`, `teacher` |
| Finance | `school_admin`, `accountant` | `school_admin`, `accountant` |
| Reports | all roles | n/a |
| Settings | all roles | `school_admin` |
| User management | `school_admin` | `school_admin` |

Invoices use the fee structure amount. Only a `school_admin` can issue an
invoice for a different amount, for example a discount.

Roles are read from the database on every request, so a role change or an
account deactivation takes effect immediately.

## Getting started

Requirements: Node.js 22 or newer and PostgreSQL.

1. **Create a database** and run the migrations in order (PowerShell):

   ```powershell
   Get-ChildItem database/migrations/*.sql | Sort-Object Name |
     ForEach-Object { psql -h localhost -p 5433 -U <user> -d <database> -f $_.FullName }
   ```

2. **Configure the backend.** Copy `.env.example` to `backend/.env` and fill in
   the `DB_*` values and a long random `JWT_SECRET`. The frontend works without
   a `.env` file in development.

3. **Install dependencies and create the first administrator:**

   ```powershell
   cd backend
   npm install
   npx tsx src/scripts/create-admin.ts
   cd ../frontend
   npm install
   ```

4. **Run both servers** (two terminals):

   ```powershell
   npm run dev:backend    # http://localhost:5000
   npm run dev:frontend   # http://localhost:5173
   ```

New accounts, and accounts whose password an administrator resets, must choose
a new password the first time they sign in.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev:backend` | Start the API with automatic reload |
| `npm run dev:frontend` | Start the web app |
| `npm run test:backend` | Run the backend unit tests |
| `npm --prefix backend run build` | Compile the API to `backend/dist` |
| `npm --prefix frontend run build` | Build the web app to `frontend/dist` |

## Deploying

- Set `NODE_ENV=production`. Login cookies are then HTTPS-only.
- Set `JWT_SECRET` (32+ characters), `FRONTEND_URL` (the exact web app
  origin), and the `DB_*` variables on the server.
- Build the web app with `VITE_API_URL` set to the public API address.
- Host the web app and the API on the same site (for example
  `app.example.com` and `api.example.com`), because the session cookie uses
  `SameSite=Lax`.
- Behind a reverse proxy, set `TRUST_PROXY` to the number of proxies so rate
  limiting sees real client addresses.

## Project layout

```
backend/    Express API (src/routes, src/middleware, src/config)
frontend/   React app (src/pages, src/components)
database/   SQL migrations, applied in numeric order
```
