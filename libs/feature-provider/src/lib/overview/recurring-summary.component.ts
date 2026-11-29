import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService } from '@app/shared/schedule';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';

/**
 * "תורים חוזרים" card of the home page (plan decision 8): how many recurring rules there are,
 * with a link to their own page. No form here. `refresh` changes when the page wants a reload.
 */
@Component({
  selector: 'feature-provider-recurring-summary',
  standalone: true,
  imports: [RouterLink, UiButtonComponent, UiCardComponent],
  templateUrl: './recurring-summary.component.html',
  styleUrl: './recurring-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringSummaryComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);

  readonly refresh = input(0);

  protected readonly rules = rxResource({
    params: () => ({ providerId: this.actingContext.providerIdForRequest(), refresh: this.refresh() }),
    stream: ({ params }) => this.scheduleApi.listRecurring(params.providerId),
  });

  protected readonly countLabel = computed(() => {
    const count = this.rules.hasValue() ? this.rules.value().length : 0;

    if (count === 0) {
      return 'אין תורים חוזרים.';
    }

    return count === 1 ? 'תור חוזר אחד' : `${count} תורים חוזרים`;
  });

  protected readonly recurringUrl = computed(
    () => `${this.actingContext.providerBaseUrl() ?? '/provider'}/recurring`,
  );
}
