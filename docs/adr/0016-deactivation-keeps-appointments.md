# Deactivating an account keeps its appointments and series

Decided 2026-12-20. Builds on [ADR-0003](0003-no-hard-delete-for-users.md) (deactivation touches no data) and [ADR-0010](0010-role-scoped-data.md) (an Admin has no schedule access).

- **Nothing is cancelled or ended by deactivating.** A Client's future appointments stay `BOOKED` and their series stay open. When a Provider is deactivated, its Clients' appointments and series stay as they are too.
- **The Provider still manages them.** For a deactivated Client the Provider can move and cancel the existing appointments and end the series. Only *new* bookings are refused: a new appointment, a new series, or handing an appointment over to a different deactivated Client. Moving an appointment keeps its own (deactivated) Client; the old row is cancelled and the new one booked, as for any move.
- **The Client can do nothing.** Login is blocked, so every action stays with the Provider.
- **Series pause, they don't end.** When a period opens, a series of a deactivated Client is skipped. It resumes by itself after reactivation. Ending it is manual, on the recurring-appointments page.
- **A deactivated Provider's data waits.** Nobody can manage those appointments until the Provider is reactivated: the Admin has no schedule access, and the Clients can't log in.
- **The dialog says it first.** Before deactivating, the confirmation shows how many future appointments and open series there are, and that they stay. For a Provider (asked by the Admin) it shows the same counts over all its Clients and says nobody can manage them until reactivation. Nothing is shown when nothing is open. The counts are information, not a gate: if they are loading or fail, deactivating stays possible.
- **Counts only.** `GET /schedule/deactivation-summary/:userId` returns `futureAppointments` and `openSeries`. A Provider asks about their own Clients, an Admin about a Provider; anything else is 404. No rows leave the schedule, so an Admin learns nothing about who booked what.

Why: cancelling on the Provider's behalf would be a destructive side effect of a reversible action (reactivating restores the account but can't restore cancelled bookings), and would notify Clients who didn't ask for it. Keeping everything and letting the Provider decide keeps deactivation reversible, as ADR-0003 intends.

Left as is: a notification is still created for the Client when the Provider moves or cancels one of their appointments. They can't log in to read it, so it is harmless.

**Revisit if**: Providers ask to cancel everything of a Client in one step when deactivating. That would be a separate, explicit action next to "השבתה", not a side effect of it.
