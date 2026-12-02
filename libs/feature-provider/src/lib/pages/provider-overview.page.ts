import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleStore, israelToday } from '@app/shared/schedule';
import { OpeningDialogComponent, shortDate, weekdayShortName } from '@app/shared/schedule-components';
import { Role, type OpeningResponse } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { NotificationsCardComponent } from '../overview/notifications-card.component';
import { RecurringSummaryComponent } from '../overview/recurring-summary.component';
import { UpcomingAppointmentsComponent } from '../overview/upcoming-appointments.component';

/**
 * "סקירה כללית" (plan step 7): the Provider's home page. "Open until" with the existing opening
 * dialog, the next appointments, and a summary of the recurring rules. The first card is on screen
 * at once; the other two are `@defer`red until they scroll into view. Works on the Provider on
 * screen (the Provider, or the one an Admin selected).
 */
@Component({
  selector: 'feature-provider-overview-page',
  standalone: true,
  imports: [
    NotificationsCardComponent,
    OpeningDialogComponent,
    RecurringSummaryComponent,
    UiButtonComponent,
    UiCardComponent,
    UpcomingAppointmentsComponent,
  ],
  templateUrl: './provider-overview.page.html',
  styleUrl: './provider-overview.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderOverviewPageComponent {
  private readonly store = inject(ScheduleStore);
  private readonly actingContext = inject(ActingContextStore);

  protected readonly actingProviderName = this.actingContext.actingProviderName;
  /** Only the Provider has an inbox; an Admin acting for a Provider does not see this card. */
  protected readonly showNotifications = computed(() => this.actingContext.actor()?.role === Role.PROVIDER);
  protected readonly today = signal(israelToday());

  protected readonly opening = rxResource({
    params: () => ({ providerId: this.actingContext.providerIdForRequest() }),
    stream: () => this.store.opening(),
  });

  /** The last loaded opening info, kept while a reload is on its way so the card doesn't blink. */
  protected readonly openingInfo = linkedSignal<OpeningResponse | null, OpeningResponse | null>({
    source: () => (this.opening.hasValue() ? this.opening.value().value : null),
    computation: (next, previous) => next ?? previous?.value ?? null,
  });

  protected readonly openUntilLabel = computed(() => {
    const info = this.openingInfo();

    if (!info) {
      return null;
    }

    if (!info.openUntil) {
      return 'לא נפתח עדיין';
    }

    const date = `${weekdayShortName(info.openUntil)}, ${shortDate(info.openUntil)}`;
    return info.openUntil >= this.today() ? date : `${date} (התקופה הסתיימה)`;
  });

  /** The dialog is `@defer`red: its code loads the first time it opens. */
  protected readonly openingDialogOpen = signal(false);
  protected readonly statusMessage = signal<string | null>(null);
  /** Bumped after a change so the deferred cards load again. */
  protected readonly refresh = signal(0);

  constructor() {
    // Another Provider on screen: nothing open belongs to them.
    effect(() => {
      this.actingContext.providerIdForRequest();
      untracked(() => {
        this.openingDialogOpen.set(false);
        this.statusMessage.set(null);
      });
    });
  }

  protected onOpenDialog(): void {
    this.statusMessage.set(null);
    this.today.set(israelToday());
    this.openingDialogOpen.set(true);
  }

  protected onOpened(opening: OpeningResponse): void {
    this.openingDialogOpen.set(false);
    this.statusMessage.set(opening.openUntil ? `התורים נפתחו להזמנה עד ${shortDate(opening.openUntil)}.` : null);
    this.reloadAfterChange();
  }

  /** The opening info the dialog worked with is out of date (e.g. opened in another tab). */
  protected onOpeningStale(): void {
    this.store.clear();
    this.reloadAfterChange();
  }

  private reloadAfterChange(): void {
    this.today.set(israelToday());
    this.opening.reload();
    this.refresh.update((value) => value + 1);
  }
}
