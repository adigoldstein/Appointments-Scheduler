import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { ActingContextStore } from '@app/shared/acting-context';
import type { ScheduleAppointment } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiModalComponent } from '@app/ui/modal';
import { shortDate, timeRange, weekdayShortName } from '@app/shared/schedule-components';

/**
 * Shown when a change to the hours is refused (HTTP 409, decision 5): lists the bookings that
 * would fall outside the new hours and links to the weekly view, where the Provider cancels
 * them. Nothing was saved, so the caller keeps the user's edits on screen. Rendered only while
 * open (the caller wraps it in `@defer`).
 */
@Component({
  selector: 'feature-schedule-shrink-blocked-dialog',
  standalone: true,
  imports: [UiButtonComponent, UiModalComponent],
  templateUrl: './shrink-blocked-dialog.component.html',
  styleUrl: './shrink-blocked-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShrinkBlockedDialogComponent {
  private readonly router = inject(Router);
  private readonly actingContext = inject(ActingContextStore);

  readonly appointments = input.required<readonly ScheduleAppointment[]>();
  /** True when the caller keeps the user's unsaved edits on screen (the weekly hours form). */
  readonly keepsEdits = input(false, { transform: booleanAttribute });
  readonly closed = output<void>();

  protected readonly weekdayShortName = weekdayShortName;
  protected readonly shortDate = shortDate;
  protected readonly timeRange = timeRange;
  protected readonly calendarUrl = computed(() => `${this.actingContext.providerBaseUrl() ?? '/provider'}/schedule`);

  protected onGoToCalendar(): void {
    this.closed.emit();
    void this.router.navigateByUrl(this.calendarUrl());
  }
}
