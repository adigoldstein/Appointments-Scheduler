import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService } from '@app/shared/schedule';
import { shortDate, weekdayName } from '@app/shared/schedule-components';
import type { BookingSeriesClash, ScheduleAppointment, UpdateAppointmentRequest } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiModalComponent } from '@app/ui/modal';
import { bookingClashes, httpStatus, toBookingErrorMessage } from '../common/schedule-errors';
import type { AppointmentMove } from './week-grid.types';

/**
 * The confirmation after dragging a booked block to another free start (Epic 4 step 9): the old
 * and the new time, the client, and the warning that the Client is not told yet (Epic 7). On
 * "אישור" it calls the edit endpoint with the new date and start. A series clash is listed and
 * asked about, like in the booking form. Rendered only while open (the page wraps it in `@defer`).
 */
@Component({
  selector: 'feature-schedule-move-appointment-dialog',
  standalone: true,
  imports: [UiButtonComponent, UiModalComponent],
  templateUrl: './move-appointment-dialog.component.html',
  styleUrl: './move-appointment-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveAppointmentDialogComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly move = input.required<AppointmentMove>();
  readonly closed = output<void>();
  /** Saved: the answer is the new appointment (the old row was cancelled). */
  readonly moved = output<ScheduleAppointment>();
  /** The appointment changed elsewhere (not found, cancelled, started, or the time was taken): the page reloads. */
  readonly stale = output<void>();

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly clashes = signal<readonly BookingSeriesClash[] | null>(null);

  protected onConfirm(): void {
    this.send(false);
  }

  /** The Provider approved the clashes: the same move again, now with `confirm`. */
  protected onConfirmClashes(): void {
    this.send(true);
  }

  private send(confirm: boolean): void {
    if (this.saving()) {
      return;
    }

    const { appointment, date, start } = this.move();
    const request: UpdateAppointmentRequest = { date, start, ...(confirm ? { confirm: true } : {}) };
    this.saving.set(true);
    this.error.set(null);
    this.scheduleApi
      .updateAppointment(appointment.id, request, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.moved.emit(saved);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const clashes = confirm ? null : bookingClashes(error);

          if (clashes) {
            this.clashes.set(clashes);
            return;
          }

          this.clashes.set(null);
          this.error.set(toBookingErrorMessage(error));

          if (httpStatus(error) === 404 || httpStatus(error) === 409) {
            this.stale.emit();
          }
        },
      });
  }
}
