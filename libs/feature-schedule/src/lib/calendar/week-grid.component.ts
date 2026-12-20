import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { freeStartsOfDay, hasStarted } from '@app/shared/schedule';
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
import { cellStartAt, nearestFreeStart, rangeIsFree } from './week-grid-drag';
import type { AppointmentMove, DragPreview, GridDrag } from './week-grid.types';

/** Mirrors `--hour-height` (3.5rem at the default 16px root size) in week-grid.component.scss. */
const HOUR_HEIGHT_PX = 56;
/** Two lines (name + type) with their padding need about 46px; 48px leaves a little air. */
const TWO_LINE_MIN_HEIGHT_PX = 48;
/** Blocks shorter than this (px) are set in the label font, not the handwriting font (ADR-0015). */
const HAND_MIN_HEIGHT_PX = 36;
/** A press that moves less than this is a click, not a drag. */
const DRAG_THRESHOLD_PX = 5;

/**
 * The week as a grid (desktop): a column per day, hours down the side. Working hours are white,
 * the rest of the day is muted, extra windows have a dashed edge, booked appointments are blocks.
 * Days not open for booking yet and past days are toned down. With a mouse, dragging over free
 * slots creates a range and dragging a booked block moves it (the page confirms). A press that
 * doesn't move stays a click. Presentational: no data loading.
 */
@Component({
  selector: 'feature-schedule-week-grid',
  standalone: true,
  imports: [UiIconComponent],
  templateUrl: './week-grid.component.html',
  styleUrls: ['./week-grid.component.scss', './week-grid-appointments.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeekGridComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Asked to delete an extra window (today or later); the page confirms and deletes. */
  readonly removeExtraWindow = output<ExtraWindowTarget>();
  /** A booked appointment was clicked; the page opens its details. */
  readonly selectAppointment = output<ScheduleAppointment>();
  /** A free slot was clicked, or a free range dragged: the page opens the new-appointment form with it. */
  readonly newAppointment = output<{ date: string; start: string }>();
  /** A booked appointment was dragged to another free start; the page asks the Provider to confirm. */
  readonly moveAppointment = output<AppointmentMove>();
  /** A click or drag that can't start a meeting; the page shows the Hebrew reason (empty = clear it). */
  readonly blockedClick = output<string>();
  readonly days = input.required<readonly ScheduleDay[]>();
  readonly today = input.required<string>();
  /** The time unit and the length of the meeting type picked for new appointments; null = not loaded. */
  readonly timeUnitMinutes = input<number | null>(null);
  readonly meetingLengthMinutes = input<number | null>(null);

  /** The rectangle drawn while dragging. */
  protected readonly preview = signal<DragPreview | null>(null);
  /** The appointment being dragged (its own block is dimmed). */
  protected readonly movingId = signal<string | null>(null);

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;
  protected readonly isolatedTimeRange = isolatedTimeRange;

  private drag: GridDrag | null = null;
  private suppressClick = false;

  constructor() {
    this.destroyRef.onDestroy(() => this.endListening());
  }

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
    if (this.consumeSuppressedClick() || (event.target as HTMLElement).closest('button') || !this.meetingLengthMinutes()) {
      return;
    }

    if (day.date < this.today()) {
      this.blockedClick.emit('אי אפשר לקבוע תור בזמן שעבר.');
      return;
    }

    const column = event.currentTarget as HTMLElement;
    const minute = this.minuteAt(column, event.clientY);
    const inWindow = day.windows.some((window) => minute >= toMinutes(window.start) && minute < toMinutes(window.end));

    this.blockedClick.emit(
      inWindow ? 'השעה הזאת לא פנויה לסוג הפגישה שנבחר.' : 'השעה מחוץ לשעות הפעילות.',
    );
  }

  protected onSlotClick(date: string, minutes: number): void {
    if (!this.consumeSuppressedClick()) {
      this.newAppointment.emit({ date, start: this.slotTime(minutes) });
    }
  }

  protected onAppointmentClick(appointment: ScheduleAppointment): void {
    if (!this.consumeSuppressedClick()) {
      this.selectAppointment.emit(appointment);
    }
  }

  /** Whether the block gets the "grab" cursor: a booked appointment that hasn't started. */
  protected canMove(appointment: ScheduleAppointment, date: string): boolean {
    return !!this.timeUnitMinutes() && !hasStarted(date, appointment.start);
  }

  /** A press on the day's background or a free slot (not a booked block): may become a drag to create. */
  protected onColumnPointerDown(day: ScheduleDay, event: PointerEvent): void {
    const unit = this.timeUnitMinutes();
    const target = event.target as HTMLElement;

    if (!unit || !this.isMousePress(event) || target.closest('.grid__appointment, .grid__remove')) {
      return;
    }

    const column = event.currentTarget as HTMLElement;
    const minute = this.minuteAt(column, event.clientY);
    this.beginDrag({
      kind: 'create',
      date: day.date,
      anchorCell: cellStartAt(day, unit, minute) ?? Math.floor(minute / unit) * unit,
      pointerX: event.clientX,
      pointerY: event.clientY,
      active: false,
      column,
    });
  }

  /** A press on a booked block: a click opens the details, a drag moves it (refused once it has started). */
  protected onAppointmentPointerDown(appointment: ScheduleAppointment, event: PointerEvent): void {
    if (!this.timeUnitMinutes() || !this.isMousePress(event)) {
      return;
    }

    const column = (event.currentTarget as HTMLElement).closest('.grid__column') as HTMLElement;
    this.beginDrag({
      kind: 'move',
      appointment,
      gripMinutes: this.minuteAt(column, event.clientY) - toMinutes(appointment.start),
      pointerX: event.clientX,
      pointerY: event.clientY,
      active: false,
      column,
    });
  }

  protected readonly hours = computed(() =>
    hourAxis(this.days().flatMap((day) => [...day.windows, ...day.appointments])),
  );

  /** `top` for something starting at `time`, relative to the first hour on the axis. */
  protected top(time: string): string {
    return this.topAt(toMinutes(time));
  }

  protected topAt(minutes: number): string {
    return `calc(${(minutes - this.hours()[0] * 60) / 60} * var(--hour-height))`;
  }

  protected height(start: string, end: string): string {
    return `calc(${(toMinutes(end) - toMinutes(start)) / 60} * var(--hour-height))`;
  }

  protected heightOfMinutes(start: number, end: number): string {
    return `calc(${(end - start) / 60} * var(--hour-height))`;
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

  /** A block too short for comfortable handwriting: its name is set in the label font (ADR-0015). */
  protected isCompact(start: string, end: string): boolean {
    return ((toMinutes(end) - toMinutes(start)) / 60) * HOUR_HEIGHT_PX < HAND_MIN_HEIGHT_PX;
  }

  protected hourLabel(hour: number): string {
    return toTimeOfDay(hour * 60);
  }

  /** Future days with hours that aren't open for booking yet. */
  protected notOpenYet(day: ScheduleDay): boolean {
    return !day.open && day.date >= this.today() && day.windows.length > 0;
  }

  /** The click that follows a drag is not a click on whatever is under the pointer. */
  private consumeSuppressedClick(): boolean {
    const suppressed = this.suppressClick;
    this.suppressClick = false;
    return suppressed;
  }

  private isMousePress(event: PointerEvent): boolean {
    return event.button === 0 && event.pointerType !== 'touch';
  }

  private beginDrag(drag: GridDrag): void {
    this.endListening();
    this.drag = drag;
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.stopDrag);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private endListening(): void {
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.stopDrag);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;

    if (!drag) {
      return;
    }

    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.pointerX, event.clientY - drag.pointerY) < DRAG_THRESHOLD_PX) {
        return;
      }

      drag.active = true;
      // A new drag replaces an old hint on the page.
      this.blockedClick.emit('');
    }

    drag.pointerX = event.clientX;
    drag.pointerY = event.clientY;
    this.updatePreview(drag);
  };

  private readonly onPointerUp = (): void => {
    const drag = this.drag;
    const preview = this.preview();
    this.stopDrag();

    if (drag?.active) {
      this.swallowNextClick();
      this.finishDrag(drag, preview);
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.drag?.active) {
      this.swallowNextClick();
      this.stopDrag();
    }
  };

  /** Stops listening and clears the rectangle; decides nothing. */
  private readonly stopDrag = (): void => {
    this.endListening();
    this.drag = null;
    this.preview.set(null);
    this.movingId.set(null);
  };

  private swallowNextClick(): void {
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false));
  }

  private updatePreview(drag: GridDrag): void {
    const unit = this.timeUnitMinutes();

    if (!unit) {
      return;
    }

    if (drag.kind === 'create') {
      const day = this.dayOf(drag.date);

      if (day) {
        const minute = this.minuteAt(drag.column, drag.pointerY);
        const cell = cellStartAt(day, unit, minute) ?? Math.floor(minute / unit) * unit;
        const from = Math.min(drag.anchorCell, cell);
        const to = Math.max(drag.anchorCell, cell);
        this.preview.set({
          date: drag.date,
          startMinutes: from,
          endMinutes: to + unit,
          valid: rangeIsFree(day, unit, this.today(), from, to),
          label: '',
        });
      }

      return;
    }

    const { appointment } = drag;
    const length = toMinutes(appointment.end) - toMinutes(appointment.start);
    const under = this.columnAt(drag.pointerX);
    const day = under?.day ?? this.dayOf(appointment.date);

    if (!day) {
      return;
    }

    const raw = this.minuteAt(under?.column ?? drag.column, drag.pointerY) - drag.gripMinutes;
    // The block's own time is free for itself.
    const others = { ...day, appointments: day.appointments.filter((other) => other.id !== appointment.id) };
    const snapped = nearestFreeStart(freeStartsOfDay(others, unit, length, this.today()), unit, raw);
    const start = snapped ?? raw;
    this.movingId.set(appointment.id);
    this.preview.set({
      date: day.date,
      startMinutes: start,
      endMinutes: start + length,
      valid: snapped !== null,
      label: appointment.client.name,
    });
  }

  private finishDrag(drag: GridDrag, preview: DragPreview | null): void {
    if (!preview) {
      return;
    }

    if (drag.kind === 'create') {
      const slotStarts = this.slots().get(preview.date) ?? [];

      if (!preview.valid) {
        this.blockedClick.emit(
          preview.date < this.today() ? 'אי אפשר לקבוע תור בזמן שעבר.' : 'הזמן שנבחר לא פנוי.',
        );
      } else if (!slotStarts.includes(preview.startMinutes)) {
        this.blockedClick.emit('השעה הזאת לא פנויה לסוג הפגישה שנבחר.');
      } else {
        this.newAppointment.emit({ date: preview.date, start: this.slotTime(preview.startMinutes) });
      }

      return;
    }

    const { appointment } = drag;

    if (hasStarted(appointment.date, appointment.start)) {
      this.blockedClick.emit('התור כבר התחיל, ולכן אי אפשר להזיז אותו.');
      return;
    }

    if (!preview.valid) {
      this.blockedClick.emit('אי אפשר להזיז את התור לשם: הזמן לא פנוי.');
      return;
    }

    const start = this.slotTime(preview.startMinutes);

    if (preview.date !== appointment.date || start !== appointment.start) {
      this.moveAppointment.emit({ appointment, date: preview.date, start });
    }
  }

  private dayOf(date: string): ScheduleDay | undefined {
    return this.days().find((day) => day.date === date);
  }

  /** The day column under a horizontal position, or null between or outside the columns. */
  private columnAt(clientX: number): { day: ScheduleDay; column: HTMLElement } | null {
    const columns = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.grid__column'));
    const index = columns.findIndex((column) => {
      const rect = column.getBoundingClientRect();
      return clientX >= rect.left && clientX < rect.right;
    });
    const day = this.days()[index];

    return index >= 0 && day ? { day, column: columns[index] } : null;
  }

  /** The minute of the day at a vertical position in a column (can be outside the axis while dragging). */
  private minuteAt(column: HTMLElement, clientY: number): number {
    const rect = column.getBoundingClientRect();
    return this.hours()[0] * 60 + ((clientY - rect.top) / rect.height) * this.hours().length * 60;
  }
}
