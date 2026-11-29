import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService } from '@app/shared/schedule';
import { UiButtonComponent } from '@app/ui/button';
import { RecurringSectionComponent } from './recurring-section.component';

/**
 * "תורים קבועים" page (plan Decision 8): hosts the recurring rules section. The section needs the
 * Provider's meeting types and weekly hours, so the page loads the settings itself. Works on the
 * Provider on screen: the Provider themselves, or the one an Admin selected.
 */
@Component({
  selector: 'feature-schedule-recurring-rules-page',
  standalone: true,
  imports: [RecurringSectionComponent, RouterLink, UiButtonComponent],
  templateUrl: './recurring-rules.page.html',
  styleUrl: './recurring-rules.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringRulesPageComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);

  protected readonly settings = rxResource({
    params: () => ({ providerId: this.actingContext.providerIdForRequest() }),
    stream: ({ params }) => this.scheduleApi.getSettings(params.providerId),
  });

  protected readonly current = computed(() => (this.settings.hasValue() ? this.settings.value() : null));

  /** 404: the business details (onboarding) aren't done yet, so there's nothing to set up. */
  protected readonly notOnboarded = computed(() => {
    const error = this.settings.error();
    const cause = error instanceof HttpErrorResponse ? error : (error as { cause?: unknown } | undefined)?.cause;
    return cause instanceof HttpErrorResponse && cause.status === 404;
  });

  protected readonly businessDetailsUrl = computed(
    () => `${this.actingContext.providerBaseUrl() ?? '/provider'}/settings`,
  );

  protected readonly actingProviderName = this.actingContext.actingProviderName;

  protected onRetry(): void {
    this.settings.reload();
  }
}
