import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService, israelToday } from '@app/shared/schedule';
import { shortDate, timeRange, weekdayName } from '@app/shared/schedule-components';
import { addDays } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { groupByDate, upcomingAppointments } from './upcoming';

/** How far ahead the home page looks (days, today included); well under the server's range limit. */
const UPCOMING_DAYS = 14;
const UPCOMING_LIMIT = 10;

/**
 * "התורים הקרובים": the next booked appointments, from the existing days endpoint for the next two
 * weeks. Loads itself, for the Provider on screen (the Provider, or the one an Admin selected);
 * `refresh` changes when the page wants it loaded again (e.g. after opening a period).
 */
@Component({
  selector: 'feature-provider-upcoming-appointments',
  standalone: true,
  imports: [RouterLink, UiButtonComponent, UiCardComponent],
  templateUrl: './upcoming-appointments.component.html',
  styleUrl: './upcoming-appointments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpcomingAppointmentsComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);

  readonly refresh = input(0);

  protected readonly days = rxResource({
    params: () => ({ providerId: this.actingContext.providerIdForRequest(), refresh: this.refresh() }),
    stream: ({ params }) => {
      const today = israelToday();
      return this.scheduleApi.getDays(today, addDays(today, UPCOMING_DAYS - 1), params.providerId);
    },
  });

  private readonly upcoming = computed(() =>
    upcomingAppointments(this.days.hasValue() ? this.days.value() : [], UPCOMING_LIMIT),
  );

  protected readonly groups = computed(() => groupByDate(this.upcoming().appointments));
  protected readonly hasMore = computed(() => this.upcoming().hasMore);
  protected readonly today = computed(() => (this.days.hasValue() ? israelToday() : ''));

  protected readonly scheduleUrl = computed(
    () => `${this.actingContext.providerBaseUrl() ?? '/provider'}/schedule`,
  );

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;
}
