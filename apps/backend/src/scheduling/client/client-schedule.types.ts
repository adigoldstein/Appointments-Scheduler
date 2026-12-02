/** What a booking would create, from the same checks as the real booking (no write). */
export interface ClientBookingPreview {
  date: string;
  start: string;
  end: string;
  meetingType: { id: string; name: string; lengthMinutes: number };
}

/** The Client's own appointment that a cancel would cancel, from the same checks as the real cancel (no write). */
export interface ClientCancelPreview {
  id: string;
  date: string;
  start: string;
  end: string;
  meetingType: { id: string; name: string };
}
