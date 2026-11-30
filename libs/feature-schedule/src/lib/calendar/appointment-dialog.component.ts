import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService, hasStarted } from '@app/shared/schedule';
import type { ScheduleAppointment } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiModalComponent } from '@app/ui/modal';
import { httpStatus, toScheduleErrorMessage } from '../common/schedule-errors';
import { shortDate, timeRange, weekdayName } from '@app/shared/schedule-components';

/**
 * One booked appointment (opened by clicking it in the grid or the agenda), with the Provider's
 * "עריכה" and "ביטול תור": a confirmation step, then the cancel call (ADR-0009: no cancellation window for
 * the Provider; the appointment is kept, marked cancelled). The action is hidden once the
 * appointment has started. Rendered only while open (the page wraps it in `@defer`).
 */
@Component({
  selector: 'feature-schedule-appointment-dialog',
  standalone: true,
  imports: [UiButtonComponent, UiModalComponent],
  templateUrl: './appointment-dialog.component.html',
  styleUrl: './appointment-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentDialogComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly appointment = input.required<ScheduleAppointment>();
  readonly closed = output<void>();
  /** The Provider asked to edit it; the page opens the form in edit mode. */
  readonly edit = output<ScheduleAppointment>();
  /** The appointment was cancelled; the page reloads the week. */
  readonly cancelled = output<ScheduleAppointment>();
  /** The server says it changed elsewhere (not found / already cancelled): the page reloads. */
  readonly stale = output<void>();

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;

  /** Read once when the dialog opens: an appointment that has started can't be cancelled. */
  protected readonly canCancel = computed(() => !hasStarted(this.appointment().date, this.appointment().start));

  protected readonly confirming = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected onAskCancel(): void {
    this.error.set(null);
    this.confirming.set(true);
  }

  protected onBack(): void {
    if (!this.submitting()) {
      this.confirming.set(false);
    }
  }

  protected onConfirm(): void {
    if (this.submitting()) {
      return;
    }

    const appointment = this.appointment();
    this.submitting.set(true);
    this.error.set(null);
    this.scheduleApi
      .cancelAppointment(appointment.id, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.cancelled.emit(appointment);
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.confirming.set(false);
          this.error.set(toScheduleErrorMessage(error));

          if (httpStatus(error) === 404 || httpStatus(error) === 409) {
            this.stale.emit();
          }
        },
      });
  }
}
