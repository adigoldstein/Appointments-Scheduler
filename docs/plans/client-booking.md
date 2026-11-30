# Plan: client booking (Epic 5)

Status: **approved 2026-11-30** (decisions confirmed by the user; amended the same day: clients book one-time only). Step 5a is merged; step 5b is in progress. Builds on ADR-0009 (availability, meeting types, bookings), ADR-0004 (acting on behalf), ADR-0006 (Hebrew only), ADR-0007/0008 (libs, stores, contracts), and the Epic 4 work (free times, booking primitive, series, edit and drag, all merged).

## Goal

A Client books a meeting with their own Provider, from the dates that are open, only for the meeting types the Provider allowed them. They can book one time or a series. They see their own upcoming and past meetings. A Provider or Admin can see and set which meeting types each Client may book.

## In scope

- Free times for the Client, only for open dates ("פתוח עד") and only for the Client's allowed meeting types.
- One-time booking by the Client. Series are created by the Provider or the Admin only (decided 2026-11-30).
- Removed (decided 2026-11-30): clients do not create series, so there is no taken-dates check for clients.
- Client lead time (decided 2026-11-30): a Client cannot book a start inside the Provider's cancellation window, counted from now. It is the same window as cancelling; clients only (the Provider and the Admin are not restricted). Free times for the Client start after it; a booking inside it is refused with 409 `too_soon`.
- The Client's own meeting types: the list the Client can book, set by the Provider or Admin. New Clients get the defaults (already built: `grantDefaultMeetingTypes`).
- The Client's home page ("סקירה כללית") and "התורים שלי": upcoming and past meetings.
- A Provider or Admin screen to change a Client's meeting types.

## Out of scope (later)

- Cancelling by the Client, with the cancellation window: Epic 6. Until then the Client cannot cancel in the app; the screen says so in Hebrew and tells them to contact their provider.
- Notifications: Epic 7 (home page, both roles).
- Meeting summaries and follow-ups: Epic 8 (Provider only, not the Client).
- Payments and prices: Epic 9.
- Booking beyond "open until": the Client is not allowed; only the Provider can.

## What exists today (checked in the code)

- The Client area is a placeholder: `libs/feature-client` has only a route file and an overview page, and the route is already mounted under `/client`.
- The schedule endpoints (free times, days, recurring rules, appointments, settings) are guarded to PROVIDER and ADMIN only. Clients have no access yet.
- `ClientMeetingTypeEntity` exists, and new Clients get the defaults. Nothing reads it yet for booking.

## Steps (each reviewed and committed separately, as in Epic 4)

**5a: Client read access (backend).**
- `GET /client/schedule/free-times`: the Client's own Provider, open dates only, the Client's allowed meeting types only. Reuses the existing free-times logic; no new calculation.
- `GET /client/meeting-types`: the Client's allowed types.
- Tests: a Client sees only their Provider's open dates and their own types; another Provider's data is never returned; a Client cannot pass another Client's or Provider's id.

**5b: Client booking (backend).**
- `POST /client/appointments`: one time, with the same checks as the Provider's booking (free start, windows, grid, length), except: beyond "open until" is refused, and the meeting type must be one of the Client's allowed types. Saves through the shared booking primitive, actor = the Client.
- Removed (decided 2026-11-30): no series endpoints for the Client.
- Tests: every refusal above, the series preview with taken dates, confirm, and tenant isolation.

**5c: Client meeting types (backend + Provider/Admin screen).**
- `GET /schedule/clients/:clientId/meeting-types` and `PUT /schedule/clients/:clientId/meeting-types` (Provider for their own Clients, Admin with providerId). Only the Provider's active types can be chosen. An archived type is removed from the list automatically.
- Frontend: a section on the Client's page in the Provider area (the existing client edit page), with checkboxes per meeting type.

**5d: Client home page and booking screens (frontend, Hebrew).**
- Home page: the next meetings and a "קביעת תור" button.
- Booking screen: a list of open days with free times for one chosen type, one-time or series. A series shows the taken dates and asks to confirm, as in the Provider's form.
- "התורים שלי": upcoming and past meetings. Cancellation is not shown yet (Epic 6); the screen says "לביטול פנו למטפל".
- Phone first: one day at a time, with the same list pattern on desktop.

**5e: Checks and browser walk-through.**
- Lint, builds, unit tests, API tests (all earlier tests stay green), and a browser walk-through on `appointments_test` with a seeded Client: book one time, book a series with a taken date, see the list of own meetings, and check that a meeting type not allowed is not offered.

## Decisions to confirm before step 5a

1. **Booking beyond "open until" by the Client:** refused, as in ADR-0009. Proposed: keep.
2. **Free-times screen layout:** a list of open days with their free times (phone first), not a week grid. Proposed: list.
3. **Client cancellation in Epic 5:** not available; the screen points to the provider. Proposed: keep until Epic 6.
4. **Series dates that are taken:** withdrawn (decided 2026-11-30): clients cannot create series.
5. **A Client whose meeting-type list is empty:** the booking screen says that no meeting types are open for them, and asks them to contact the provider. Proposed: keep.

## Model

Sonnet 5.5, medium effort, through a subagent for 5a, 5b, 5c and 5d; Haiku 5.5, low effort, for pure Hebrew strings if they are split out. Opus only after Sonnet fails twice on the same problem.

## Testing

- Backend API tests in `apps/backend-e2e` (supertest, in process, `appointments_test`), as in Epic 4.
- Browser walk-through on `appointments_test` only. No development database.
- Each step: lint, builds, unit tests, API tests, then a commit and PR, and a merge only after the user approves.
