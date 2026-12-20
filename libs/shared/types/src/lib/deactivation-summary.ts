/**
 * What is still open for a Client (or for all the Clients of a Provider) when the account is
 * deactivated: deactivating changes none of it (ADR-0003), the dialog just says so first.
 * `GET /schedule/deactivation-summary/:userId`.
 */
export interface DeactivationSummary {
  /** BOOKED appointments that haven't started. */
  futureAppointments: number;
  /** Recurring rules that have not ended. */
  openSeries: number;
}
