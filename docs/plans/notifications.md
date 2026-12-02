# Plan: in-app notifications (Epic 7)

Status: **draft, for approval.** Builds on the roadmap (Epic 7, "notifications on the home page for both roles", decided 2026-11-30) and ADR-0009 (`AppointmentEvent` is the log of what happened to an appointment). V1 = Epics 5, 6 and 7.

## Goal

The Provider and the Client see what changed for them, on their home page: a Client's booking or cancellation for the Provider, and a booking, cancellation or change made by the Provider for the Client. Each notification can be marked as read, one by one or all at once.

## Design (revised 2026-12-02)

A dedicated notifications table, filled when the event happens ("fan-out on write"):
- When an appointment event is written (booking or cancellation), the same transaction also writes one notification row for each recipient who should see it.
- Reading is a simple query: this user's notifications, not read yet first or newest first, in pages.
- Each notification has its own `read_at`. Marking one as read, or all as read, is an update on the rows.
- This also prepares the ground for other channels later (email, SMS, WhatsApp), which can read from the same table.

Trade-off accepted: each event writes a few rows instead of one. For V1 this is negligible.

## Notification table

`notifications`:
- `id`
- `recipient_id` (the user who sees it; Provider or Client)
- `appointment_id` (the appointment it is about)
- `kind` (`BOOKED`, `CANCELLED`, or `CHANGED`, see decision 2)
- `actor_id` (who did it: the Client, the Provider or the Admin)
- `created_at`
- `read_at` (null until read)

Indexes: `(recipient_id, read_at, created_at)` for the feed and the unread count.

Rule for who receives a notification (decided here, written in one place next to the event code): a notification is created for a recipient only when the actor is the other side. The Provider never gets a notification for the Provider's own action, and the Client never gets one for the Client's own action. Admin actions count as the Provider's side.

| Recipient | Created when |
|---|---|
| Provider | the Client booked a meeting (`BOOKED`, actor = Client) |
| Provider | the Client cancelled a meeting (`CANCELLED`, actor = Client) |
| Client | the Provider or Admin booked a meeting for them (`BOOKED`) |
| Client | the Provider or Admin cancelled their meeting (`CANCELLED`) |
| Client | the Provider or Admin changed their meeting (edit or move, see decision 2) |

## Steps

**7a: backend.**
- Migration: the `notifications` table above, with its indexes. No backfill (POC).
- Write the notification rows in the same transaction as the event, in the shared booking and cancellation code (`bookAppointment`, `cancelAppointment` and the edit path), so an event never exists without its notifications.
- `GET /notifications?cursor=&limit=` (Provider and Client only, the logged-in user): newest first, page size 20, with `unreadCount`. Each item: id, kind, the appointment's date, time, the other party's name, the meeting type, created_at, read or not. Only the last 30 days (decision 3).
- `POST /notifications/:id/read` (one) and `POST /notifications/read-all` (all of the user's unread).
- Tests: each row of the table above; no notification for the user's own actions; tenant isolation (another user's notifications are never returned or changed); read and read-all; the 30-day limit; Admin refused.

**7b: frontend, Provider home.**
- A notifications card on the Provider's home page (`feature-provider`): unread count, the list, a "סמן כנקרא" button per item, "סמן הכול כנקרא", and "טען עוד" (20 at a time, as on "התורים שלי"). The list is `@defer (on viewport)` with a skeleton, because it sits below the fold.
- Store calls go through the existing schedule API service (no new store unless needed).

**7c: frontend, Client home.**
- The same card on the Client's home page (`feature-client`), with the Client's wording (for example "הספק קבע לך תור", "הספק ביטל את התור שלך", "התור שלך הועבר").
- Browser walk-through on `appointments_test`: a Client books, the Provider sees the notification; the Provider moves a meeting, the Client sees it; marking as read clears the count.

Each step: lint, builds, unit tests, API tests, then a commit and PR after approval, as before.

## Decisions to confirm

1. **Series:** a series creates many `BOOKED` events. Proposed: one notification per series ("נקבעה סדרה: יום רביעי 15:00, 12 תורים"), not one per date. Needs the series id on the notification (the recurring rule id is already on the appointment row).
2. **Changed meeting (edit or move):** the edit writes `CANCELLED` + `BOOKED` in one transaction. Proposed: one notification of kind `CHANGED` ("התור הועבר") with the old and new time. Alternative: two separate notifications (cancelled, booked).
3. **Retention:** the feed shows the last 30 days. Older rows stay in the table but are not shown. Proposed: keep.
4. **Admin acting for a Provider:** the Admin's own inbox is not used; the Provider's inbox shows only the Provider's own notifications. Proposed: keep.
5. **Empty state:** a short Hebrew message when there are no notifications, no card noise.

## Testing

- Backend API tests in `apps/backend-e2e`, as in the earlier epics.
- Browser walk-through on `appointments_test` only.
- The development database changes only through the migration, which the user runs on their own database.

## Model

Sonnet 5.5, medium effort, through a subagent for 7a, 7b and 7c. Haiku only for pure Hebrew strings if they are split out.
