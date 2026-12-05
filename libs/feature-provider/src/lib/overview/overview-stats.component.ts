import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { ScheduleApiService, israelToday } from '@app/shared/schedule';
import { addDays } from '@app/shared/types';
import { overviewStats } from './overview-stats.util';

/** How many days the first stat counts ahead, today included. */
const STATS_DAYS = 7;

/**
 * Three numbers at the top of the overview, from the endpoints the page already uses: the
 * appointments of the next seven days, and the recurring series that are still running.
 */
@Component({
  selector: 'feature-provider-overview-stats',
  standalone: true,
  templateUrl: './overview-stats.component.html',
  styleUrl: './overview-stats.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewStatsComponent {
  private readonly scheduleApi = inject(ScheduleApiService);

  readonly refresh = input(0);

  protected readonly data = rxResource({
    params: () => ({ refresh: this.refresh() }),
    stream: () => {
      const today = israelToday();
      return forkJoin({
        days: this.scheduleApi.getDays(today, addDays(today, STATS_DAYS - 1)),
        rules: this.scheduleApi.listRecurring(),
      });
    },
  });

  protected readonly stats = computed(() =>
    this.data.hasValue() ? overviewStats(this.data.value(), israelToday()) : null,
  );
}
