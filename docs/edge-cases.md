# Edge cases (MVP backlog)

The app is an MVP / POC, not production. Edge cases found while building are collected here, with what we decided. Nothing in this list blocks the MVP unless it is marked **open decision**. See [ROADMAP.md](ROADMAP.md) for the plan and [plans/slot-management.md](plans/slot-management.md) for Epic 4.

| # | Case | Where it came from | Current behaviour | Status |
|---|------|--------------------|-------------------|--------|
| 1 | A recurring rule uses a meeting type that was later archived. When a period opens, the rule keeps booking that type. | Epic 4 step 6a review | Keeps booking. | Decided: leave as is (MVP). Option to stop booking instead, so archiving means "no new bookings of this type". |
| 2 | Two recurring rules take the same weekday and time. Both are saved, because the check covers only open dates. The second one loses at opening. | Epic 4 step 6a review | Silently skipped at opening. | **Required in step 6c**: the opening preview lists every skipped date with the client and the reason. Overwriting is not possible (the DB constraint refuses it), so the risk is a silent gap, not a double booking. |
| 3 | The provider changes weekly hours after a rule is created, so the rule's start time is no longer a free start. | Epic 4 step 6a review | Silently skipped at opening. | **Required in step 6c**: same fix as case 2. |
| 4 | The opening preview does not list dates skipped by recurring rules. | Plan decision 6 | Not shown. | **Required in step 6c**: the fix for cases 2 and 3. |
| 5 | A client is deactivated while they have future bookings. New rules are blocked, but existing bookings stay `BOOKED`. | Epic 4 step 6a review | Bookings and series stay. The Provider can still move and cancel them and end the series; new bookings for the client are refused. A series of a deactivated client is skipped when a period opens and resumes after reactivation. | **Decided** ([ADR-0016](adr/0016-deactivation-keeps-appointments.md)). The deactivate dialog shows how many future appointments and open series stay. |
