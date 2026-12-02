# Appointments: a multi-tenant scheduling platform

A scheduling system where independent **Providers** (a clinic, a salon, a therapist) manage their own calendar and their own **Clients**. Each Provider's data is isolated from every other Provider. Built as a POC/MVP in an Nx monorepo: a NestJS REST API with PostgreSQL, and an Angular 21 single-page app in Hebrew (RTL).

---

## TL;DR

| Area | What it is |
|---|---|
| **Backend** | NestJS 11 (TypeScript), REST API under `/api`, TypeORM 1.0 on PostgreSQL, validation with class-validator and a strict global `ValidationPipe`. |
| **Frontend** | Angular 21 (standalone components, signals, `@defer`, lazy routes), Angular Material/CDK, NgRx Signal Store, `rxResource`. Hebrew-only UI, RTL. |
| **Tooling** | Nx 22 monorepo (26 projects, module-boundary tags), ESLint 9, Prettier, **Storybook 10** (9 stories for the shared UI library, `npm run storybook`), Node 22 in CI. |
| **Auth** | Passport + JWT. Short-lived access token (15 min) and a refresh token (7 days) stored server-side as a bcrypt hash, revoked on logout. Login is rate-limited per account. |
| **RBAC** | Three roles: `ADMIN`, `PROVIDER`, `CLIENT`. Role guards on every route, plus tenant checks in the service layer (a Provider only ever sees its own data). |
| **Scheduling domain** | Availability is stored as rules (weekly windows, extra windows, "open until"), not as pre-created slots. Free times are calculated on demand. Bookings are the only appointment rows. |
| **Data integrity** | Postgres exclusion constraint (`btree_gist`) forbids overlapping bookings per Provider, even under concurrent requests. Row locks on the Provider's settings serialize schedule writes. Multi-step changes run in one transaction. |
| **Audit** | Append-only `AppointmentEvent` log: every booking and cancellation records what happened and who did it. |
| **Notifications** | Written in the same transaction as the event (fan-out on write), one row per recipient with its own read state. Cursor-based feed. |
| **Testing** | Jest unit tests for the pure scheduling logic (47), and API tests with supertest against a real PostgreSQL test database (143), plus browser walk-throughs. |
| **CI** | GitHub Actions on every pull request: lint (26 Nx projects), frontend and backend builds, unit tests, and API tests against a PostgreSQL 16 service container. |
| **Accessibility** | Target: WCAG 2.1 Level AA. Measured with axe-core on 11 main pages: no critical issues, but a colour-contrast problem on every page. Fixes are in progress; not certified yet (see the Accessibility section). |
| **Status** | V1 complete (client booking, client cancellation, notifications). Later epics (summaries, payments) are planned, not built. |

---

## Install and run

**Prerequisites:**
- Node 22 or newer, and npm. Nothing else: no Python, no .NET, no Docker.
- PostgreSQL 16 or 17, running locally, with a user that can create databases (needed by the test setup).
- On Windows, if `npm install` fails while building `bcrypt`, install the Visual Studio Build Tools (C++ workload). This is needed only when no prebuilt binary matches your Node version.

**1. Create the development database** (once), in `psql` or pgAdmin, with the user and password you will put in `.env`:

```sql
CREATE DATABASE appointments;
```

**2. Install and configure:**

```bash
npm install
cp .env.example .env              # set DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_DATABASE=appointments, and the JWT values
npm run migration:run             # create the schema in the development database
npm run admin:create -- --email admin@example.com --password "Admin123" --first-name Admin --last-name Owner
npm run start                     # backend on port 3000 (/api) and frontend dev server together
```

**3. Open** the frontend dev server (default `http://localhost:4200`) and sign in with the admin you created. An admin creates Providers; a Provider creates its Clients.

The password must follow the same rules as the rest of the app: 6 to 72 characters of English letters, digits and symbols (no spaces), with at least one letter and one digit. `admin:create` refuses an email that already exists, and never prints the password.

**Tests and checks** (the API tests use their own database, `appointments_test`, never the development one):

```bash
npm run e2e:db                                   # create and migrate appointments_test
npx nx e2e backend-e2e --skip-nx-cache           # API tests (supertest)
npx jest -c apps/backend/jest.config.cts         # unit tests
npx nx run-many -t lint --all --skip-nx-cache    # lint all projects
npm run storybook                                # UI component stories (port 6006)
```

---

## What it does

**Provider**
- Sets appointment settings: time unit (30 or 60 minutes), meeting types with lengths, weekly working hours with breaks, cancellation window, opening limit.
- Opens the calendar for a period ("open until") with a preview of what will be booked and what will be skipped.
- Adds one-off extra windows, and recurring series ("every Wednesday 15:00 for this client") with a preview that lists taken dates.
- Books single appointments (including beyond "open until"), edits them (time, date, meeting type, client), moves them by dragging in the weekly calendar, and cancels them.
- Sees a home page with notifications, upcoming appointments and series.
- Controls which meeting types each client may book.

**Client**
- Sees its own home page and upcoming meetings.
- Books one-time meetings on open days, from its allowed meeting types, and only inside the Provider's booking rules.
- Cancels its own future meetings, as long as they are outside the cancellation window.
- Sees a notification card for bookings, cancellations and changes made for it.

**Admin**
- Manages Providers: list, create, edit details, deactivate and reactivate.

---

## Architecture

```
apps/
  backend/            NestJS API (auth, provider-settings, scheduling, notifications, localities)
  frontend/           Angular shell (thin: routes, app config)
  backend-e2e/        API tests (supertest, in-process Nest app, appointments_test database)
libs/
  feature-auth, feature-provider, feature-client, feature-users, feature-schedule, feature-shell
                      vertical-slice Angular feature libraries (routes + pages)
  shared/types        API contracts shared by backend and frontend (one copy of every shape)
  shared/schedule     schedule API service and ScheduleStore (cache)
  shared/auth         SessionStore, onboarding guard
  shared/navigation   nav items per role
  shared/schedule-components   reusable schedule UI (opening dialog, meeting types list)
  ui/*                presentational components with Storybook stories
  design-system       SCSS tokens, mixins and reset
docs/
  adr/                Architecture Decision Records (0001 to 0010)
  plans/              step-by-step plans, reviewed before implementation
  ROADMAP.md          epics and progress
```

**Backend modules.** `auth` owns users, login, refresh, JWT strategy and guards. `provider-settings` holds per-Provider configuration. `scheduling` holds the domain: meeting types, windows, opening, free times, booking, recurring series, the appointment event log, client endpoints and notifications. Each controller is guarded by role, and each service re-checks ownership.

**Frontend.** Each feature library exports its own routes, loaded lazily. State that the whole app shares is held in NgRx Signal Stores. Data loading uses `rxResource` with explicit loading, error and retry states. Dialogs and below-the-fold content are deferred with `@defer`, and every component keeps its template and styles in separate files.

---

## Authentication and authorization

- **Access token:** a short-lived JWT (15 minutes by default), sent as a bearer token and validated by a `passport-jwt` strategy. The payload is minimal (`sub`, `role`).
- **Refresh token:** a second JWT (7 days). Only a bcrypt hash of it is stored in the `refresh_tokens` table, so a database leak does not expose usable tokens. Logout sets `revokedAt` instead of deleting the row.
- **Login throttling:** `@nestjs/throttler` with a per-account key (the normalized email from the request body), so brute force against one account is limited even when the attacker rotates IPs.
- **Role guards:** `JwtAuthGuard` for authentication, `RolesGuard` with a `@Roles(...)` decorator for the role check. Every route declares its roles explicitly.
- **Tenant isolation:** the Provider is always taken from the logged-in user, never from a request parameter. A Provider cannot read or change another Provider's data; a Client can only see its own Provider and its own meetings. Tests cover these cross-tenant cases.
- **Actor vs owner:** every write records the actor (who did it). Notifications use the actor to decide who must be told, and never notify a user about their own action.

The earlier design had "acting on behalf" (an Admin or Provider working on another user's data through a selected context). It was removed on 2026-12-02 in favour of role-scoped data (ADR-0010), which removed a large amount of frontend state and backend parameters.

---

## Scheduling model

- **Availability is rules, not rows.** Weekly windows and extra windows describe when a Provider works. "Open until" describes how far ahead bookings are allowed. Free times are computed for a day from the windows, minus bookings, on a time-unit grid. Nothing free is stored.
- **Bookings are the only appointment rows.** An appointment exists only when something is booked. Cancelling marks the row `CANCELLED` (history is kept) and frees the time.
- **Time zone correctness.** Schedule times are wall-clock times in Israel. Conversions go through small helpers (`toIsraelTime`, `fromIsraelTime`) so that daylight-saving changes do not shift bookings. Stored instants are `timestamptz`.
- **Double booking is impossible at the database level.** A Postgres exclusion constraint on `(provider_id, tstzrange(starts_at, ends_at))` for `BOOKED` rows. Application checks give good error messages; the constraint is the guarantee, including under concurrent requests.
- **Serialized writes.** Schedule changes lock the Provider's settings row (`SELECT ... FOR UPDATE` through TypeORM), so two requests for the same Provider run one after the other.
- **Atomic multi-step changes.** Editing a meeting cancels the old row and books the new one in one transaction. If the booking fails, the cancellation is rolled back. Recurring series are placed date by date, with a savepoint per date, so one clash skips that date and does not fail the rest.
- **Previews without side effects.** Opening a period and creating a series both have a preview endpoint that computes what would happen (booked, skipped, and why) without writing anything.
- **Safe changes.** Shrinking working hours over existing bookings is refused, with the list of affected appointments, instead of silently cancelling them.

---

## Notifications

- A notification is written in the **same transaction** as the event that causes it, so an event never exists without its notifications, and the reverse.
- The **fan-out is on write**: one row per recipient, with its own `read_at`. Reading is a simple indexed query (`recipient_id`, `read_at`, `created_at`).
- The **feed is cursor-based**. The cursor is the pair `(created_at, id)` encoded as JSON, and it is taken from Postgres text to keep microsecond precision (a JavaScript `Date` would round it and break paging).
- Series produce one notification, not one per date. An edit produces one `CHANGED` notification for the client, not a cancel and a booking.
- The feed is limited to the last 30 days; rows are kept.

The design deliberately avoids a second channel until one is needed. A future email or SMS channel would read from the same table through an outbox.

---

## Data

- **PostgreSQL** (16 in CI). Schema changes only through **TypeORM migrations**; `synchronize` is off.
- **Entities:** users, refresh tokens, provider settings, meeting types, weekly and extra windows, appointments, appointment events, client meeting types, recurring appointments, notifications.
- **Constraints as documentation:** check constraints for enums and ordering (`starts_at < ends_at`), foreign keys with explicit `ON DELETE` behaviour, and the exclusion constraint for overlapping bookings.

---

## Testing and quality

- **Unit tests (Jest, 47):** the pure scheduling logic (free starts, windows, grid, time conversion) and Israel-time edge cases.
- **API tests (supertest, 143):** run against the real Nest app in-process, using a separate `appointments_test` database created and migrated by `npm run e2e:db`. They cover the rules above (booking, clashes, series, edits, cancellations, notifications) and the cross-tenant and role cases. Test data is built relative to the current Israel time, so the tests hold on any day.
- **Browser walk-throughs:** scripted runs of the real UI against the test database, for each feature. They found and fixed real bugs (for example, an empty-day heading, a message scrolled out of view, a 403 caused by a route that mixed roles).
- **Lint:** ESLint 9 with Angular and TypeScript rules across 26 Nx projects; Nx module-boundary tags to keep feature libraries independent.

---

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request to `main` and on pushes to `main`:

1. `npm ci` on Node 22 (with the npm cache).
2. Lint across all projects.
3. Frontend and backend builds.
4. Backend unit tests.
5. A **PostgreSQL 16 service container** is started, the test database is prepared with the migrations, and the API tests run.

All environment values in the workflow are test values; no real secret is needed to run it.

---

## Engineering process

This project was built step by step with AI coding agents (Claude Code, with a model-routing policy: a stronger model for design and reviews, a cheaper model for mechanical work). The process itself is part of the deliverable:

- **Decisions are written down first.** Architecture Decision Records (`docs/adr/`) record each significant choice and what was rejected. Some were later superseded, and the supersession is recorded.
- **Plans before code.** Each epic has a plan in `docs/plans/` with steps, decisions and a test plan. Steps are small, reviewed, committed separately, and merged through pull requests.
- **Every change is verified.** Before each commit, the full set of checks runs (lint, builds, unit and API tests), and the result is reported.
- **Scope changes are explicit.** For example, the "acting on behalf" design was built, then removed once it turned out to cost more than it gave, and the removal is documented.

---

## Running it locally

The step-by-step setup, including the database, the first admin and the test commands, is in **Install and run** near the top of this file.

Required environment variables are validated at boot (`apps/backend/src/config/env.validation.ts`): database connection, `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, and `BCRYPT_SALT_ROUNDS` (optional, default 12).

---

## Input validation and API contract

- A **global `ValidationPipe`** (set in `main.ts`) runs with `whitelist` and `forbidNonWhitelisted`, so unknown body or query fields are rejected, not silently dropped.
- Every request and response shape lives **once** in `libs/shared/types` (ADR-0008). Backend DTOs `implements` the shared interface, and the frontend uses the same interface. A shape cannot drift between the two sides without a compile error.
- Backend error messages are English. The frontend maps each known case to Hebrew, and never shows a raw server message to the user.
- Israeli **locality reference data** (`israel-localities.json`) backs a locality search endpoint and a custom validator for the city field.

## Frontend tooling

- **Standalone Angular 21** components with **signals** for local state, `rxResource` for data loading (explicit loading, error and retry), and `@defer` for dialogs and below-the-fold content.
- **Lazy routes** per feature library; **Angular Material/CDK** for overlays and forms, with a small in-house UI library (`libs/ui/*`: button, input, modal, card, badge, autocomplete, date-picker, pagination, header, icons) and **nine Storybook stories**.
- **Design tokens** in `libs/design-system` (colours, spacing, type, motion), used in every component; no hard-coded colours.
- **Hebrew, RTL** throughout (ADR-0006). Icons are Phosphor SVG paths copied into the repo under the MIT licence.
- **Architecture boundaries** enforced by Nx tags and the module-boundaries lint rule: a feature library cannot import another feature library, so shared pieces move to `libs/shared/*`.

## Data reference

- **Twelve migrations**, in order: initial auth schema, user names, user provider link, phone and city, provider settings, deactivation, schedule settings, onboarding details, availability (with the exclusion constraint), recurring appointments, appointment events, notifications.
- **Enum-like columns** are `varchar` with a `CHECK` constraint (`BOOKED`/`CANCELLED` for appointments, `BOOKED`/`CANCELLED`/`CHANGED` for notifications), not Postgres enum types, so a new value is a migration with a clear diff.
- **Foreign keys** use explicit `ON DELETE` rules: cascade where the child has no meaning without the parent (windows, events), set null where history must survive (an appointment keeps its row when a series is deleted), and no action where the parent must not vanish under booked data (a meeting type with appointments is archived, never deleted).
- **Actor ids are not foreign keys** on the event and notification tables, so the history outlives an account.

## Accessibility

What is in place:
- Native HTML controls (buttons, links, labelled inputs) so keyboard and screen-reader behaviour comes from the browser.
- Status and alert regions (`role="status"`, `role="alert"`) for asynchronous results, errors and loading text, and visually hidden loading text for skeletons. There are about 170 ARIA or role attributes across the templates.
- RTL layout and Hebrew throughout.

What is not in place (honest status):
- No automated accessibility checks (no axe or Lighthouse in CI) and no formal WCAG AA audit.
- Known gaps from the redesign backlog: a muted text colour below WCAG AA contrast, an input whose error text sits inside its label (so the accessible name merges label and error), and Latin text inside RTL inputs.
- The weekly calendar's drag and drop is pointer-based (mouse or pen). Keyboard users use the forms instead of dragging.

**Baseline measurement (axe-core, WCAG 2.1 AA, 11 pages at desktop width):**
- No critical, moderate or minor findings; every finding is "serious".
- **Colour contrast** on every logged-in page: the secondary text colour is slightly too pale (4.03:1 on the sidebar, 4.47:1 on white; the target is 4.5:1). This is one token value, and it accounts for most of the findings.
- **Two structural issues:** an appointment button whose accessible name does not contain its visible text, and a meeting-type list that is not a real list.
- **Page titles** were identical on every page; **focus indicator** contrast was too low; the **mobile menu** button did not report its open state.

**Fixes in progress** on the `a11y-wcag21aa` branch, followed by a re-measurement. Still not verified: screen-reader behaviour, zoom to 400%, and the Latin-text-in-RTL-input and pointer-only calendar drag issues, which need design decisions.

So the app is built with accessibility in mind, but it is **not certified** against WCAG AA yet.

## Security posture

In place:
- Password hashing with bcrypt (salt rounds configurable, default 12).
- Refresh tokens stored only as bcrypt hashes; logout revokes them.
- Login rate limit per account; all other endpoints are authenticated and role-guarded.
- Tenant isolation tested at the API level (cross-Provider and cross-Client cases).
- Secrets only from environment variables, validated at boot; the CI uses clearly fake test values.

Not in place (see Known limits): security headers (for example Helmet), an explicit CORS policy (the frontend reaches the API through the dev proxy and same-origin deployment), HTTPS termination, and a general rate limit beyond login.

## Known limits (deliberate, for a POC)

- No payments, no email or SMS delivery yet (notifications are in-app only).
- Client-side lists are capped (the API returns at most 100 of a client's appointments per request). Paging is planned, not built.
- No server-side caching; the database is queried per request.
- No background jobs (for example, automatic opening of periods).
- The frontend has no unit tests; its behaviour is covered by builds, lint and browser walk-throughs.
- No password reset, email verification, MFA or social login.
- No security headers, no explicit CORS policy, no HTTPS setup, and no rate limit beyond login (see Security posture).
- The backend project has no Nx module-boundary tags, so its imports of `@app/shared/*` do not pass the module-boundaries rule (pre-existing, documented in the plan).
- Client-side style budgets: two SCSS files are over their size budget (warnings, not errors).
- Accessibility is measured with axe-core but not certified against WCAG 2.1 AA (see the Accessibility section).

---

## Where to read more

- [`CONTEXT.md`](CONTEXT.md): the domain vocabulary (appointment, window, open until, free time, cancel, actor).
- [`docs/adr/`](docs/adr/): the architecture decisions, including the scheduling model (ADR-0009) and tenancy (ADR-0002).
- [`docs/plans/`](docs/plans/): the plan for each epic, with decisions and test plans.
- [`docs/ROADMAP.md`](docs/ROADMAP.md): epics, progress, and what is planned next.
