# Ending a series from a date

Decided 2026-12-05.

- A Provider can end a recurring series from a chosen date. The date itself is included: appointments booked on or after it are cancelled, each with its own event.
- The rule stays, with its last date set to the day before. The appointments before the date that are still booked are unlinked from the rule and become regular appointments; they no longer show the series marker.
- If the rule already ends before the date, its own end is kept.
- The date must be a real date, not in the past, and not on or before the first date of the series (deleting the series is the way for that).
- Deleting a series cancels its future booked appointments and deletes the rule. Past appointments stay and are unlinked by the foreign key.
- The removal preview takes the same date, so it shows exactly what would be cancelled.
- The client and the other provider are notified once for the series, with the date it stops from.
