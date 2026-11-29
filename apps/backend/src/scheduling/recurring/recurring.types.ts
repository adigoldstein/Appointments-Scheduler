/** A recurring rule as placement needs it: stored (`id`) or, in a preview, not saved yet. */
export interface RuleToPlace {
  /** The saved rule; null in a preview. */
  id: string | null;
  providerId: string;
  clientId: string;
  meetingTypeId: string;
  weekday: number;
  /** `HH:MM`. */
  startTime: string;
  startDate: string;
  endDate: string | null;
  createdBy: string;
}
