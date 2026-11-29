/** What it takes to create one appointment row (the shared booking primitive, ADR-0009). */
export interface BookAppointmentInput {
  providerId: string;
  clientId: string;
  meetingTypeId: string;
  /** Israel date, `YYYY-MM-DD`. */
  date: string;
  /** Start, in minutes since that date's Israel midnight. */
  startMinutes: number;
  lengthMinutes: number;
  /** The real actor (ADR-0004): the Client, the Provider, an Admin, or the rule's creator. */
  createdBy: string;
  /** Set when a recurring rule books it. */
  recurringAppointmentId?: string;
}
