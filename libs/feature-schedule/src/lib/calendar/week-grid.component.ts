import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { freeStartsOfDay } from '@app/shared/schedule';
import { toMinutes, toTimeOfDay, type ScheduleAppointment, type ScheduleDay, type ScheduleWindow } from '@app/shared/types';
import { UiIconComponent } from '@app/ui/icons';
import {
  hourAxis,
  isolatedTimeRange,
  removableExtraWindow,
  shortDate,
  timeRange,
  weekdayName,
  type ExtraWindowTarget,
} from '@app/shared/schedule-components';

/** Mirrors `--hour-height` (3.5rem at the default 16px root size) in week-grid.component.scss. */
const HOUR_HEIGHT_PX = 56;
/** Two lines (name + type) with their padding need about 46px; 48px leaves a little air. */
const TWO_LINE_MIN_HEIGHT_PX = 48;

/**
 * The week as a grid (desktop): a column per day, hours down the side. Working hours are white,
 * the rest of the day is muted, extra windows have a dashed edge, booked appointments are blocks.
 * Days not open for booking yet and past days are toned down. Presentational: no data loading.
 */
@Component({
  selector: 'feature-schedule-week-grid',
  standalone: true,
  imports: [UiIconComponent],
  templateUrl: './week-grid.component.html',
  styleUrl: './week-grid.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeekGridComponent {
  /** Asked to delete an extra window (today or later); the page confirms and deletes. */
  readonly removeExtraWindow = output<ExtraWindowTarget>();
  /** A booked appointment was clicked; the page opens its details. */
  readonly selectAppointment = output<ScheduleAppointment>();
  /** A free slot was clicked: the page opens the new-appointment form with it. */
  readonly newAppointment = output<{ date: string; start: string }>();
  /** A click that can't start a meeting; the page shows the Hebrew reason. */
  readonly blockedClick = output<string>();
  readonly days = input.required<readonly ScheduleDay[]>();
  readonly today = input.required<string>();
  /** The time unit and the length of the meeting type picked for new appointments; null = not loaded. */
  readonly timeUnitMinutes = input<number | null>(null);
  readonly meetingLengthMinutes = input<number | null>(null);

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;
  protected readonly isolatedTimeRange = isolatedTimeRange;

  protected removable(date: string, window: ScheduleWindow): ExtraWindowTarget | null {
    return removableExtraWindow(date, this.today(), window);
  }

  /** Per date, the free starts of the chosen meeting type (from the loaded windows and bookings). */
  protected readonly slots = computed(() => {
    const unit = this.timeUnitMinutes();
    const length = this.meetingLengthMinutes();
    const byDate = new Map<string, number[]>();

    if (unit && length) {
      for (const day of this.days()) {
        byDate.set(day.date, freeStartsOfDay(day, unit, length, this.today()));
      }
    }

    return byDate;
  });

  protected slotLabel(date: string, minutes: number): string {
    return `תור חדש, ${weekdayName(date)} ${shortDate(date)} ${toTimeOfDay(minutes)}`;
  }

  /** A slot is one time unit tall, so slots of neighbouring starts never overlap. */
  protected readonly slotHeight = computed(() => `calc(${(this.timeUnitMinutes() ?? 60) / 60} * var(--hour-height))`);

  protected slotTime(minutes: number): string {
    return toTimeOfDay(minutes);
  }

  /**
   * A click on the day's background (slot buttons and appointments handle their own clicks):
   * says why nothing opens there. Outside the working hours is the common one.
   */
  protected onColumnClick(day: ScheduleDay, event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('button') || !this.meetingLengthMinutes()) {
      return;
    }

    if (day.date < this.today()) {
      this.blockedClick.emit('אי אפשר לקבוע תור בזמן שעבר.');
      return;
    }

    const column = event.currentTarget as HTMLElement;
    const rect = column.getBoundingClientRect();
    const minute = this.hours()[0] * 60 + ((event.clientY - rect.top) / rect.height) * this.hours().length * 60;
    const inWindow = day.windows.some((window) => minute >= toMinutes(window.start) && minute < toMinutes(window.end));

    this.blockedClick.emit(
      inWindow ? 'השעה הזאת לא פנויה לסוג הפגישה שנבחר.' : 'השעה מחוץ לשעות הפעילות.',
    );
  }

  protected readonly hours = computed(() =>
    hourAxis(this.days().flatMap((day) => [...day.windows, ...day.appointments])),
  );

  /** `top` for something starting at `time`, relative to the first hour on the axis. */
  protected top(time: string): string {
    return `calc(${(toMinutes(time) - this.hours()[0] * 60) / 60} * var(--hour-height))`;
  }

  protected height(start: string, end: string): string {
    return `calc(${(toMinutes(end) - toMinutes(start)) / 60} * var(--hour-height))`;
  }

  /**
   * The meeting type is a second line on a block only when the block is tall enough for two full
   * lines: its height in px (the hour row, see `--hour-height` in the scss, times its length) must
   * reach `TWO_LINE_MIN_HEIGHT_PX`. Shorter blocks show the client name only.
   */
  protected showMeetingType(start: string, end: string): boolean {
    const heightPx = ((toMinutes(end) - toMinutes(start)) / 60) * HOUR_HEIGHT_PX;
    return heightPx >= TWO_LINE_MIN_HEIGHT_PX;
  }

  protected hourLabel(hour: number): string {
    return toTimeOfDay(hour * 60);
  }

  /** Future days with hours that aren't open for booking yet. */
  protected notOpenYet(day: ScheduleDay): boolean {
    return !day.open && day.date >= this.today() && day.windows.length > 0;
  }
}
