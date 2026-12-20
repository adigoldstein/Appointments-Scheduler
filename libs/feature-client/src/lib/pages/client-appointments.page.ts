import { NoteStore } from '@app/shared/notes';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ScheduleApiService } from '@app/shared/schedule';
import { shortDate, weekdayName } from '@app/shared/schedule-components';
import type { ClientAppointmentsScope, ScheduleAppointment } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { UiModalComponent } from '@app/ui/modal';
import { cancelErrorMessage } from '../booking/cancel-error-messages';
import { ClientAppointmentListComponent } from '../components/client-appointment-list.component';

/** Rows shown per "טען עוד" press. */
const PAGE_SIZE = 20;

/**
 * "התורים שלי": the Client's upcoming and past meetings. An upcoming meeting can be cancelled after
 * a confirmation; the server decides (cancellation window), so every upcoming row offers the button.
 */
@Component({
  selector: 'feature-client-appointments-page',
  standalone: true,
  imports: [ClientAppointmentListComponent, UiButtonComponent, UiCardComponent, UiModalComponent],
  templateUrl: './client-appointments.page.html',
  styleUrl: './client-appointments.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAppointmentsPageComponent {
  private readonly api = inject(ScheduleApiService);
  private readonly notes = inject(NoteStore);

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;

  protected readonly scope = signal<ClientAppointmentsScope>('upcoming');
  protected readonly appointments = rxResource({
    params: () => this.scope(),
    stream: ({ params }) => this.api.getOwnAppointments(params),
  });

  /** Rows shown per list; kept separately so switching tabs preserves each list's count. */
  private readonly upcomingShown = signal(PAGE_SIZE);
  private readonly pastShown = signal(PAGE_SIZE);
  protected readonly shownCount = computed(() =>
    this.scope() === 'upcoming' ? this.upcomingShown() : this.pastShown(),
  );

  /** The meeting whose "ביטול" was pressed, waiting for the Client's confirmation. */
  protected readonly pendingCancel = signal<ScheduleAppointment | null>(null);
  protected readonly cancelling = signal(false);

  constructor() {
    // A change made elsewhere (the assistant confirms a booking or a cancel): load the list again.
    this.api.scheduleChanged$.pipe(takeUntilDestroyed()).subscribe(() => this.appointments.reload());

  }

  protected onCancelRequested(appointment: ScheduleAppointment): void {
    this.pendingCancel.set(appointment);
  }

  protected onDismissCancel(): void {
    if (!this.cancelling()) {
      this.pendingCancel.set(null);
    }
  }

  protected onConfirmCancel(): void {
    const appointment = this.pendingCancel();

    if (!appointment || this.cancelling()) {
      return;
    }

    this.cancelling.set(true);
    this.api.cancelOwnAppointment(appointment.id).subscribe({
      next: () => {
        this.cancelling.set(false);
        this.pendingCancel.set(null);
        this.notes.success('התור בוטל.');
        this.appointments.reload();
      },
      error: (error: unknown) => {
        this.cancelling.set(false);
        this.pendingCancel.set(null);
        this.notes.error(cancelErrorMessage(error));
        // The list may be out of date (already cancelled, started): load it again.
        this.appointments.reload();
      },
    });
  }

  protected loadMore(): void {
    const shown = this.scope() === 'upcoming' ? this.upcomingShown : this.pastShown;
    shown.update((count) => count + PAGE_SIZE);
  }
}
