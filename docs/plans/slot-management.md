# Plan: slot management (Epic 4)

Status: **approved 2026-10-12**; steps 1-5 done.
Builds on ADR-0009 (availability windows, meeting types, bookings as the only appointment rows), ADR-0004/0005 (acting on behalf), ADR-0006 (Hebrew-only), ADR-0007/0008 (libs, stores, contracts).

## Goal

A Provider defines when they work and which kinds of meetings they hold, opens their calendar for a period, adds one-off extra hours, and sets up their Clients' fixed weekly meetings. They see their week at a glance, and their home page tells them what's coming up and how far ahead they are open. An Admin can do all of it for a selected Provider.

## In scope

- **Appointment settings** (new screen, "הגדרות תורים"):
  - time unit: 30 or 60 minutes; meetings start only on its grid;
  - meeting types: name, length (a multiple of the time unit), "for new Clients by default". No break field;
  - weekly working hours, with breaks inside the day ("הוספת הפסקה"); underneath, a day is one or more windows, and the grid restarts at each one (a break at 14:00-14:45 gives starts at 14:45, 15:45, ...);
  - cancellation window (moved here from onboarding).
- **Onboarding** keeps only the business details: business name and Client label.
- **Opening a period**: move "open until" forward, with a preview first. The dialog suggests one month past the current "open until" (or today), and any later date can be picked, up to the Provider's **opening limit**: a new setting "עד כמה זמן קדימה אפשר לפתוח", in weeks, default 12, allowed 1-52 (decided 2026-10-12). The backend enforces it too. The future automatic job will call the same "open until" logic; its own "keep N weeks open" number is a separate, later setting.
- **Extra windows**: a one-off window on a specific date, any length (e.g. Sunday 10:00-13:00).
- **Recurring appointments**: Client + meeting type + weekday + start time + start date (optional end date). Booked for every open date; added right away for dates already open. Before saving, every open date is checked and the taken ones are listed for confirmation ("14.1 and 28.1 are taken. Continue?"); the series is created without them. The same check serves the Client's own series booking in Epic 5.
- **Weekly view**: windows, booked appointments, and what isn't open yet. Week navigation. On a phone: one day at a time.
- **Provider home page**: "open until" with an "open more" action, and the upcoming appointments.
- **Schedule cache** (decided 2026-10-12): an app-wide Signal Store (`ScheduleStore`, `providedIn: 'root'`, never in a route's `providers`) keeps what the home page and the weekly view loaded, so leaving and coming back costs no request. Cleared by any change made in this tab (like `usersChanged$`), by switching Provider or logging out, and after 5 minutes. A "רענון" button with "עודכן ב-10:42" on both screens forces a fresh load, for changes made by others (e.g. Client bookings in Epic 5).

## Out of scope (later)

- Client booking, the Client's home page, the per-Client meeting types screen (Epic 5). The data model for per-Client types is decided in ADR-0009. Decided for Epic 5 (2026-10-12): the Client chooses one-time (the default) or series; a series shows the taken dates and asks to confirm, and the Client books alternatives for those dates themselves.
- ~~A Provider booking a single meeting for a Client (Epic 5)~~: moved into Epic 4 as step 8 (2026-11-29).
- Cancelling (Epic 6).
- The automatic daily job that moves "open until" (future; it will call the same "open period" logic).
- Notifications, including "time to open next month" (Epic 7).
- Closed dates (vacation) and one-off closed hours on a specific date ("out on Thursday 12:00-13:00"). Later, together; for now the Provider adjusts windows.

## Screens

```
הגדרות תורים
┌──────────────────────────────────────────────┐
│ יחידת זמן     (•) שעה   ( ) חצי שעה            │
│ סוגי פגישות                        [הוספה]   │
│  פגישה רגילה    שעה          ✓ ברירת מחדל      │
│  פגישת היכרות   3 שעות                         │
│ שעות פעילות                                   │
│  רביעי   08:00-18:00  הפסקה 14:00-14:45  [הוספת הפסקה] │
│  חמישי   09:00-15:00                [הוספת הפסקה] │
│ חלון ביטול   [24 שעות]                         │
└──────────────────────────────────────────────┘

דף הבית
┌──────────────────────────────────────────────┐
│ פתוח להזמנות עד 30.11      [פתיחת תורים]      │
│ התורים הקרובים                                │
│  רביעי 15:00  דנה כהן   פגישה רגילה            │
└──────────────────────────────────────────────┘

פתיחת תורים (dialog)
  פתיחה עד [31.12]
  ייפתחו 9 ימי עבודה. ייקבעו 8 פגישות קבועות.
  לא נקבעו 2: דנה כהן 24.12 (השעה תפוסה), ...
  [פתיחה] [ביטול]
```

Weekly view: a column per day (one day on a phone), hours down the side. Windows are a light background, bookings are blocks with the Client's name and type, extra windows are marked, days after "open until" are greyed out with "עוד לא נפתח".

## Where things live

| Piece | Where |
|---|---|
| Entities, migrations, free-time calculation, open period, recurring | backend: new `scheduling` module |
| API shapes | `@app/shared/types` (`MeetingType`, `WeeklyWindow`, `ExtraWindow`, `Appointment`, `…Request`) |
| Appointment settings page, weekly view, open-period dialog, extra window and recurring forms | new lib `feature-schedule`, mounted inside the Provider area (so Admin acting works with no extra routes) |
| Home page | `feature-provider` overview page. Pieces it shares with `feature-schedule` (e.g. a list of a day's appointments) live in a shared schedule-components lib, since one feature lib can't use another (lint rule; decided 2026-10-12) |
| HTTP | new `ScheduleApiService` (stateless, like `UsersApiService`), announces changes |
| Cache | `ScheduleStore` (Signal Store, app-wide) in a new `@app/shared/schedule` lib, used by both `feature-provider` and `feature-schedule` |

**Data** (ADR-0009): `meeting_types`, `weekly_windows`, `extra_windows`, `recurring_appointments`, `appointments` (with the exclusion constraint), `client_meeting_types` (filled from defaults on Client creation; screen in Epic 5), `provider_settings.open_until`. `provider_settings.time_unit_minutes` is new. `allowed_durations_minutes` is migrated into meeting types ("פגישה של X דקות", default for new Clients) and then dropped: the time unit becomes 60 if every duration is a multiple of 60, otherwise 30, and a duration that isn't a multiple of 30 is dropped (the only Provider in the dev database has 30/60/120, so nothing is lost).

## Steps (each reviewed and committed separately)

1. **ADR-0009 accepted + CONTEXT.md vocabulary** (docs only). ADR-0001 marked replaced. ROADMAP Epics 4-6 and the deferred list aligned.
2. **Backend: settings model.** Time unit, meeting types (lengths validated against it), weekly windows, cancellation window, migration from allowed durations, `client_meeting_types` defaults. CRUD endpoints, Admin with `providerId`.
3. **Frontend: split settings.** Onboarding = business details. New "הגדרות תורים" page.
4. **Backend: availability**, in two parts:
   - **4a**: the free-time calculation as pure logic + Jest unit tests (no DB, no endpoints).
   - **4b**: `appointments` table + exclusion constraint, extra windows, "open until" and the opening limit (`max_open_weeks`, default 12), endpoints for free times and opening a period (preview + apply), API tests.
5. **Frontend: weekly view**, in two parts:
   - **5a**: the "יומן" page (grid on wide screens, day picker + agenda on narrow ones, week navigation), `ScheduleStore` and the "רענון" button.
   - **5b**: the open-period dialog and the extra window form (`@defer`), deleting an extra window, the opening-limit field in "הגדרות תורים". Decided (2026-10-14): the dialog has a date picker (suggestion filled in, out-of-range dates not selectable) plus quick buttons "+1 week", "+2 weeks", "+1 month", "until the limit"; a live preview; no closing of an opened period for now (closed dates come later).
6. **Recurring appointments and cancellations**, backend + frontend, in three sub-steps (each reviewed and committed separately). Wording in the UI is "ביטול" (cancel) for every action below; a cancelled row is marked `CANCELLED` and is never physically deleted (ADR-0009).
   - **6a: recurring rule.** Client, meeting type, weekday, start time, start date, optional end date. Booked into every open date; dates already open get it right away, and dates that aren't open yet get it when the period opens (the `openPeriod` hook). Before saving, the preview lists the dates that can't be booked, with the reason (taken, outside the windows). Rejected outright: an inactive Client, and a weekday that has no weekly window. The booking code written here is shared with Epic 5.
   - **6b: cancellations and the shrink block.**
     - The Provider's single-appointment cancel is the default action (no cancellation window; the Client's own cancel stays in Epic 6). It writes one `AppointmentEvent`.
     - Removing a recurring rule asks for confirmation with the number of future appointments that will be freed. All future `BOOKED` appointments of the rule are cancelled in one transaction, each with an event. Past appointments stay.
     - Decision 5: changing windows or deleting an extra window is refused while a booking would fall outside the new hours. The refusal carries the list.
   - **6c: frontend** for 6a and 6b: the recurring form (Client chosen by autocomplete inside the form, `@defer` on open), the skipped report, the opening preview listing every date that recurring rules would skip, with client and reason (edge cases 2–4 in [docs/edge-cases.md](../edge-cases.md)), the cancel and remove popups, and the shrink-block popup with a link to the weekly view. Written by Claude for this step, as agreed in the discussion.
7. **Provider home page**: "open until" card + upcoming appointments.
8. **Provider books a single appointment** (moved from Epic 5, 2026-11-29; closes Epic 4). `POST /schedule/appointments` (Provider, Admin with `?providerId=`): `clientId`, `meetingTypeId`, `date`, `start`, optional `confirm`.
   - The Client must be an active Client of the Provider and the meeting type the Provider's and not archived (not found and "another Provider's" give the same 404). The start must be a free start for that date (same calculation as the free times: windows, time-unit grid, meeting length, no overlap with `BOOKED`), else 409 `taken` / `outside_windows`. The Provider may book beyond "open until" (ADR-0009), but the working hours still apply there. Past dates are refused (400).
   - Series clash: when the date is not open yet, an active rule that covers the date (weekday, start/end date, active Client, its start a real free start for that day) and overlaps the new booking makes the call answer 409 `{ message, reason: 'series_clash', requiresConfirmation: true, clashes: [{ date, clientName, meetingTypeName }] }` and nothing is saved. With `confirm: true` it saves; when the period opens, placement finds the time taken and skips that date (the existing "taken" path). On an open date a rule has already been placed, so a taken time is simply "taken".
   - Written through `bookAppointment` in a transaction under the settings lock; the `BOOKED` event carries the real actor.
   - Frontend: in the weekly grid a free start for the meeting type picked beside the grid (default: the default type) opens "תור חדש" pre-filled; a click outside the hours shows a hint; on a phone the day agenda has a "תור חדש" button. The free starts come from the week already in `ScheduleStore` plus the settings (time unit, meeting types), calculated in `freeStartsOfDay` (a mirror of the server logic; the server decides on save). The clash list is shown inside the same dialog with "המשך ושמירה".

The `ScheduleStore` and the refresh button arrive with the first screen that loads schedule data (step 5) and are reused in step 7.

## How each step is tested

- Backend steps: API tests as before (seeded test users, cleaned up after), including tenant isolation (a Provider never sees or changes another Provider's schedule) and Admin acting.
- The free-time calculation: many cases (several windows, breaks between windows and the grid restarting after them, extra windows, mixed meeting lengths, edges of windows, "open until", past times). See open question 3.
- Frontend steps: browser tests as before, plus screenshots at desktop, mid and phone widths.
- Every step: build, lint, regression suites, `/code-review`.

## Decisions (2026-10-12)

1. **Breaks**: decided (2026-10-12). No break field on meeting types (a Provider who wants time to themselves ends a 1-hour meeting at :45). Holes are prevented by the time unit: every length is a multiple of it and starts are on its grid. Breaks inside the day are gaps between windows; the grid restarts after each.
2. **Weekly view**: decided (2026-10-12), our own component, no calendar library.
3. **Tests for the free-time calculation**: decided (2026-10-12), add Jest to the backend (dev-time only) for this logic; API tests alone are a slow way to cover its many cases.
4. **Removing a meeting type that has appointments**: decided (2026-10-12), it is archived (hidden for new bookings, kept on existing ones). A type with no appointments is deleted.
5. **Changing windows when the period is already open** (revised 2026-10-14; replaces the 2026-10-12 version, which cancelled automatically). Shrinking windows is **blocked, not cancelled**. Changing the weekly windows, or deleting an extra window, that would leave a `BOOKED` appointment outside the new windows (from today on, up to "open until") is refused. The refusal lists the affected appointments (date, time, Client, meeting type), and the settings screen shows them in a popup with a link to the weekly view. The Provider moves them there by cancelling each one, then retries the change. Nothing is cancelled automatically, because no Client notifications exist until Epic 7, and an automatic cancel would hurt a Client without them knowing. A single-appointment cancel by the Provider (no cancellation window; the Client's own cancel stays in Epic 6) is built in step 6, so the popup is actionable. Cancelling many appointments in one go is deferred. A booking that still fits inside the new windows is kept, even when it is off the time-unit grid. Past appointments are never affected. Cancelled = marked `CANCELLED` with an `AppointmentEvent`, as every cancel (ADR-0009).
6. **Series dates that aren't open yet**: decided (2026-10-12). They can only be taken by a Provider booking beyond "open until", and that booking is warned about the series at the time (ADR-0009). When the period opens, such a date is skipped and shown in the opening preview (and, once Epic 7 exists, notified to the Client).

7. **Deferrable views and resources** (decided 2026-10-14): use `@defer` where it buys something: in step 5 the opening dialog and the extra-window form load only when opened (`on interaction` / when open); in step 7 the home page sections below the fold load `on viewport`, with a skeleton `@placeholder`. Not `httpResource` (experimental in Angular 21); reads stay `rxResource` + the API services (also experimental, but already in use in three places and a small change if it moves).

## Decision 8: recurring rules get their own page (decided after step 6c)

- Recurring rules are not a setting, so they leave the "הגדרות תורים" page (where step 6c put them) and get their own page, "תורים חוזרים", in the scheduling area next to "יומן" and "הגדרות תורים". The rule list, the rule form and the delete flow live only there.
- The Provider home page (step 7) shows a card with the number of active rules and a link to that page. It does not hold the form.
- The one-time appointment form (see "Deferred" in the roadmap) may later sit on the same page with a "פעם אחת / קבוע" switch, so one-time and recurring bookings are created in one place.
- Moving the section is a UI change to the 6c work. It is a separate step after approval, before step 7.

## Next (decided 2026-11-30)

- **Step 9: edit and drag in the week grid.**
  - Edit an appointment from its details dialog: change the day, the start and the meeting type. Each change goes through the same checks as a single booking (working hours, time grid, other bookings, series clashes). The client can be changed too, if the Provider chooses; it is checked as a Client of the same Provider.
  - Drag to create: drag over free 30-minute slots to create an appointment for that range.
  - Drag to move: moving a booking is done as one transaction (cancel the old row, book the new one, both events written).
  - Dropped (decided 2026-11-30): dragging a window edge. Meeting types have fixed lengths and a time grid, so free dragging of hours does not fit. Working hours are changed only on the settings screen, under the existing block.
  - Warn the Provider before a move: the Client is not notified until Epic 7.
- **Epic 7 (notifications), on the home page for both roles.** Decided 2026-11-30: a notification area on the home page of the Provider and of the Client, not only a separate inbox.

## Testing plan (added with step 6)

- **Backend API tests** live in `apps/backend-e2e`, the existing Jest `e2e` target. They call the endpoints with `supertest`, which is a new dev dependency (approved).
- They run against a **separate database** (`appointments_test`) on the local PostgreSQL server, never the development database. A script creates it and applies the migrations. Each test file seeds its own users and cleans up after itself.
- Every endpoint gets: the happy path, validation errors, **tenant isolation** (a Provider never sees or changes another Provider's schedule), and Admin acting with `providerId`.
- Pure logic keeps its Jest unit tests (`free-times.spec.ts` and similar).
- Frontend: browser checks plus screenshots at desktop, mid and phone widths, as before.
- **Swagger / OpenAPI** (`@nestjs/swagger`): optional, later. Not part of step 6. The tests themselves document the request and response shapes meanwhile.

## Open, later (raised 2026-10-12, deferred "if needed")

- **Visual editing in the weekly view**: stage 1 (click an empty spot to open the form pre-filled, click a meeting to open it) is **done for meetings** (step 8). Stage 2 (drag to create, move, resize) stays deferred, see the roadmap.

- Edge cases found while building are collected in [docs/edge-cases.md](../edge-cases.md).

- **Time unit guidance**: recommend "unit = the shortest meeting type" on the settings screen, and warn when the unit is shorter than every type (a gap of one unit can then be unusable). ADR-0009 says every gap "is still bookable"; that holds only when a type of the unit's length exists. Fix the wording with this.
- **More time units** (15, 45): one constant, the type, and a DB check (migration).
- **Windows ending at midnight**: `HH:MM` stops at 23:59 and native time inputs can't express 24:00, so a day can't run until midnight. Fine for the POC.
- **A shared `ui-segmented`** (the toggle used by the users list status filter and the time unit choice): extract it in the redesign audit.
- **Backend lint**: the backend project has no Nx tags, so every `@app/shared/*` import fails `@nx/enforce-module-boundaries` (pre-existing). Tag it and allow it to depend on shared libs.
