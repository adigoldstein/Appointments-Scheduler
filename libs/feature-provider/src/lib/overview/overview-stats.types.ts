export interface OverviewStats {
  /** Booked appointments on the days from today on (the days endpoint returns booked ones only). */
  upcomingCount: number;
  /** Recurring rules that still repeat: no end date, or one on or after today. */
  activeSeries: number;
}
