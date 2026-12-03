import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ScheduleApiService } from '@app/shared/schedule';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { ClientAppointmentListComponent } from '../components/client-appointment-list.component';
import { NotificationsCardComponent } from '../overview/notifications-card.component';

/** How many upcoming meetings the home page shows. */
const NEXT_COUNT = 8;

/** "סקירה כללית" for the Client: the next meetings and the way to book one. */
@Component({
  selector: 'feature-client-overview-page',
  standalone: true,
  imports: [ClientAppointmentListComponent, NotificationsCardComponent, UiButtonComponent, UiCardComponent],
  templateUrl: './client-overview.page.html',
  styleUrl: './client-overview.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientOverviewPageComponent {
  private readonly api = inject(ScheduleApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly upcoming = rxResource({ stream: () => this.api.getOwnAppointments('upcoming') });
  protected readonly next = computed(() => (this.upcoming.hasValue() ? this.upcoming.value().slice(0, NEXT_COUNT) : []));

  constructor() {
    // A change made elsewhere (the assistant confirms a booking or a cancel): load the list again.
    this.api.scheduleChanged$.pipe(takeUntilDestroyed()).subscribe(() => this.upcoming.reload());
  }

  protected onBook(): void {
    void this.router.navigate(['book'], { relativeTo: this.route });
  }
}
