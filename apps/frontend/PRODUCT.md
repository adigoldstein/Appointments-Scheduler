# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Sole practitioners (עוסק ביחיד) who run their own appointments. Each one works alone, with no staff, and uses the system to open their working hours, set meeting types and manage their week.

Their clients are regulars. Clients mainly use the app to book appointments, and they also move and cancel their own appointments.

For providers, the app is a practice-management tool: a calendar, appointment management, and a list of their clients.

The app also has an ADMIN role (see the role model in CLAUDE.md), but it is not a primary audience for this redesign.

## Product Purpose
Lets a solo provider run their week and their bookings in one place: open windows of time, offer meeting types, see upcoming appointments, and move or cancel them. Regular clients book and cancel their own appointments within the rules the provider sets.

Success for the provider: the week reads at a glance and changes take a few clicks. Success for the client: booking or cancelling takes a few steps with no need to call.

## Positioning
The provider chooses this over a plain calendar for the whole set of capabilities together: client self-booking within a cancellation window, recurring series, availability windows and meeting types, notifications, and the client-side assistant. None of these is the single reason on its own; the combination is the product.

## Operating Context
- Provider works from a desktop and from a phone, about equally often.
- Daily use is checking the coming days and reacting to changes (cancellations, moves, notifications).
- Weekly use is setting working hours and opening new bookable time.
- Clients use the app from a phone and from a desktop, mainly to book appointments.
- Israel: Israeli phone numbers and localities are validated; scheduling is in Israel time.

## Capabilities and Constraints
- Provider week calendar: weekly grid, drag to move an appointment, open bookable slots, extra windows.
- Opening bookable time up to a number of weeks ahead, set in provider settings.
- Settings: time unit (how often a slot starts), cancellation window (hours and minutes), weekly working hours, meeting types.
- Recurring series; a series can be ended from a date.
- Notifications for bookings, cancellations and changes, grouped by day.
- Client-side assistant: the client can propose a booking or a cancellation; the client confirms.
- Hebrew only, right to left (ADR-0006). Email and password fields are left to right.
- Text meets WCAG AA (ADR-0014).
- Planned, not committed: session summaries, billing and invoices. These are future goals only and must not be designed as if they exist.
- Undecided product facts: none that block design.

## Brand Commitments
- Name: open. The current name in the UI is Schedula, and the repository is Appointments-Scheduler. The name can be changed, and a different name can be proposed later.
- Motion to keep: the route transitions and the enter and exit animations of dialogs and modals (PRs #27 and #28). Redesign work must keep them.
- Voice: warm and personal. The product should feel like a small, trusted business tool, not a corporate system.
- Language: all visible text in Hebrew.

## Evidence on Hand
No real logo, photos, testimonials, customer quotes or case studies exist. Future work must not invent any of them. The name is open, so no brand asset should be treated as final.

## Product Principles
- The provider's week is the centre of the product: whatever the provider opens first should answer "what is coming up".
- Clients should be able to act on their own appointments without needing the provider.
- This redesign is also a showcase of the developer's front-end work, so the result should look deliberate and polished.

## Accessibility & Inclusion
Hebrew right-to-left layout is required. Text and interactive elements meet WCAG AA contrast (ADR-0014). The layout must work on a phone for both the provider and the client.
