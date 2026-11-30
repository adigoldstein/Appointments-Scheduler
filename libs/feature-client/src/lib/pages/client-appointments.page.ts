import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ScheduleApiService } from '@app/shared/schedule';
import type { ClientAppointmentsScope } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { ClientAppointmentListComponent } from '../components/client-appointment-list.component';

/** Rows shown per "טען עוד" press. */
const PAGE_SIZE = 20;

/** "התורים שלי": the Client's upcoming and past meetings. No cancelling yet (Epic 6). */
@Component({
  selector: 'feature-client-appointments-page',
  standalone: true,
  imports: [ClientAppointmentListComponent, UiButtonComponent, UiCardComponent],
  templateUrl: './client-appointments.page.html',
  styleUrl: './client-appointments.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAppointmentsPageComponent {
  private readonly api = inject(ScheduleApiService);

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

  protected loadMore(): void {
    const shown = this.scope() === 'upcoming' ? this.upcomingShown : this.pastShown;
    shown.update((count) => count + PAGE_SIZE);
  }
}
