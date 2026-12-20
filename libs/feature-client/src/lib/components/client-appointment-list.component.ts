import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { shortDate, timeRange, weekdayShortName } from '@app/shared/schedule-components';
import type { ScheduleAppointment } from '@app/shared/types';
import { UiEmptyComponent } from '@app/ui/empty';
import { UiButtonComponent } from '@app/ui/button';
import { UiIconComponent } from '@app/ui/icons';

/** The Client's own meetings as rows: date, time and meeting type. Presentational; asks to cancel via an event. */
@Component({
  selector: 'feature-client-appointment-list',
  standalone: true,
  imports: [UiEmptyComponent, UiButtonComponent, UiIconComponent],
  templateUrl: './client-appointment-list.component.html',
  styleUrl: './client-appointment-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAppointmentListComponent {
  readonly appointments = input.required<readonly ScheduleAppointment[]>();
  /** Shown instead of the list when there are no meetings. */
  readonly emptyText = input.required<string>();
  /** How many rows to display from the start of the list. Default: all of them. */
  readonly visibleCount = input(Number.POSITIVE_INFINITY);
  /** Whether each row has a "ביטול" button (the upcoming list). */
  readonly cancellable = input(false);
  /** Emitted with the row whose "ביטול" was pressed. */
  readonly cancelRequested = output<ScheduleAppointment>();
  /** Emitted when "טען עוד" is pressed. */
  readonly loadMore = output<void>();

  protected readonly visibleAppointments = computed(() =>
    this.appointments().slice(0, this.visibleCount()),
  );
  protected readonly hasMore = computed(() => this.visibleCount() < this.appointments().length);

  protected readonly weekdayShortName = weekdayShortName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;
}
