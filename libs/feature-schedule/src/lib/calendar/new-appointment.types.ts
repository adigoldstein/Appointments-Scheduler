/** What the new-appointment form starts with; every field is editable in the form. */
export interface NewAppointmentPrefill {
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`, or empty when the Provider didn't pick a slot (the phone's "תור חדש" button). */
  start: string;
  /** The meeting type picked beside the grid; empty = the first one. */
  meetingTypeId: string;
}
