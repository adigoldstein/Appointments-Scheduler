import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ScheduleApiService, israelToday } from '@app/shared/schedule';
import { shortDate, weekdayName } from '@app/shared/schedule-components';
import { SCHEDULE_RANGE_MAX_DAYS, addDays, type ClientMeetingType, type DayFreeTimes } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { UiModalComponent } from '@app/ui/modal';
import { bookingErrorMessage } from '../booking/booking-error-messages';
import type { PendingBooking } from '../booking/client-booking.types';

/** The window the page asks for first, and how much "more days" adds. Never above the backend's limit. */
const DAYS_STEP = 14;

/**
 * "קביעת תור": the Client picks one of their allowed meeting types, then a free start time on an
 * open day, confirms, and books ONE meeting. There is no series here (decided 2026-11-30).
 */
@Component({
  selector: 'feature-client-booking-page',
  standalone: true,
  imports: [UiButtonComponent, UiCardComponent, UiModalComponent],
  templateUrl: './client-booking.page.html',
  styleUrl: './client-booking.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientBookingPageComponent {
  private readonly api = inject(ScheduleApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly maxDays = SCHEDULE_RANGE_MAX_DAYS;

  constructor() {
    // A change made elsewhere (the assistant booked a time): the free times are out of date.
    this.api.scheduleChanged$.pipe(takeUntilDestroyed()).subscribe(() => this.freeTimes.reload());
  }

  protected readonly types = rxResource({ stream: () => this.api.getOwnMeetingTypes() });
  private readonly chosenTypeId = signal<string | null>(null);

  /** The chosen type; a Client with exactly one allowed type has it chosen already. */
  protected readonly selectedType = computed<ClientMeetingType | null>(() => {
    const list = this.types.hasValue() ? this.types.value() : [];
    return list.find((type) => type.id === this.chosenTypeId()) ?? (list.length === 1 ? list[0] : null);
  });

  protected readonly today = signal(israelToday());
  protected readonly dayCount = signal(DAYS_STEP);

  protected readonly freeTimes = rxResource({
    params: () => {
      const type = this.selectedType();
      return type ? { typeId: type.id, today: this.today(), days: this.dayCount() } : undefined;
    },
    stream: ({ params }) =>
      this.api.getOwnFreeTimes(params.today, addDays(params.today, params.days - 1), params.typeId),
  });

  /** The last loaded days, kept while "more days" or a reload is on its way (reset on another type). */
  protected readonly days = linkedSignal<
    { typeId: string | undefined; value: DayFreeTimes[] | null },
    DayFreeTimes[] | null
  >({
    source: () => ({
      typeId: this.selectedType()?.id,
      value: this.freeTimes.hasValue() ? this.freeTimes.value() : null,
    }),
    computation: (next, previous) =>
      next.value ?? (previous && previous.source.typeId === next.typeId ? previous.value : null),
  });

  /** Only the days that have a free start: a closed or full day is not worth a heading. */
  protected readonly openDays = computed(() => (this.days() ?? []).filter((day) => day.starts.length > 0));

  protected readonly pending = signal<PendingBooking | null>(null);
  protected readonly submitting = signal(false);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected onChooseType(type: ClientMeetingType): void {
    this.chosenTypeId.set(type.id);
    this.dayCount.set(DAYS_STEP);
    this.successMessage.set(null);
    this.errorMessage.set(null);
  }

  protected onMoreDays(): void {
    this.dayCount.update((count) => Math.min(count + DAYS_STEP, SCHEDULE_RANGE_MAX_DAYS));
  }

  protected onPick(date: string, start: string): void {
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.pending.set({ date, start });
  }

  protected onCancelPending(): void {
    if (!this.submitting()) {
      this.pending.set(null);
    }
  }

  protected onConfirm(): void {
    const type = this.selectedType();
    const booking = this.pending();

    if (!type || !booking || this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.api.bookOwnAppointment({ meetingTypeId: type.id, date: booking.date, start: booking.start }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.pending.set(null);
        this.refresh();
        void this.router.navigate(['../appointments'], {
          relativeTo: this.route,
          state: { message: 'התור נקבע.' },
        });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.pending.set(null);
        this.errorMessage.set(bookingErrorMessage(error));
        this.showFeedback();
        // The picture is out of date (taken start, type removed, closed day): load it again.
        this.refresh();
        this.types.reload();
      },
    });
  }

  /** The list is long: bring the success or error message into view, it sits above the start the Client pressed. */
  private showFeedback(): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector('.booking__status, .booking__error')?.scrollIntoView({ block: 'center' }),
      { injector: this.injector },
    );
  }

  private refresh(): void {
    this.today.set(israelToday());
    this.freeTimes.reload();
  }
}
