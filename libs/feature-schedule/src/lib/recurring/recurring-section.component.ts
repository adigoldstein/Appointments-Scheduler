import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService, israelToday } from '@app/shared/schedule';
import type {
  CreateRecurringAppointmentResponse,
  MeetingType,
  RecurringAppointment,
  WeeklyWindow,
} from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { UiModalComponent } from '@app/ui/modal';
import { httpStatus, toScheduleErrorMessage } from '../common/schedule-errors';
import { ruleRange, ruleWhen } from '../common/schedule-labels';
import { RecurringRuleDialogComponent } from './recurring-rule-dialog.component';

/**
 * "תורים קבועים" (plan step 6c): the Provider's recurring rules, adding one (a deferred dialog
 * with a preview before saving) and deleting one (the server first says how many future
 * appointments would be cancelled; past ones stay). Works on the Provider on screen.
 */
@Component({
  selector: 'feature-schedule-recurring-section',
  standalone: true,
  imports: [RecurringRuleDialogComponent, UiButtonComponent, UiCardComponent, UiModalComponent],
  templateUrl: './recurring-section.component.html',
  styleUrl: './recurring-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringSectionComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly meetingTypes = input.required<readonly MeetingType[]>();
  readonly weeklyWindows = input.required<readonly WeeklyWindow[]>();
  readonly timeUnitMinutes = input.required<number>();

  protected readonly rules = rxResource({
    params: () => ({ providerId: this.actingContext.providerIdForRequest() }),
    stream: ({ params }) => this.scheduleApi.listRecurring(params.providerId),
  });
  protected readonly list = computed(() => (this.rules.hasValue() ? this.rules.value() : []));

  protected readonly ruleWhen = ruleWhen;
  protected readonly ruleRange = ruleRange;

  /** A rule needs working hours and a meeting type to point at. */
  protected readonly canAdd = computed(() => this.weeklyWindows().length > 0 && this.meetingTypes().length > 0);

  protected readonly today = signal(israelToday());
  protected readonly addOpen = signal(false);
  protected readonly statusMessage = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  /** The rule whose removal preview is loading (its button shows the spinner). */
  protected readonly previewingId = signal<string | null>(null);
  /** The rule to delete, once the server said how many future appointments go with it. */
  protected readonly deleteTarget = signal<{ rule: RecurringAppointment; count: number } | null>(null);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  protected onOpenAdd(): void {
    this.statusMessage.set(null);
    this.actionError.set(null);
    this.today.set(israelToday());
    this.addOpen.set(true);
  }

  protected onCreated(result: CreateRecurringAppointmentResponse): void {
    const booked = result.dates.filter((date) => date.outcome === 'booked').length;
    const skipped = result.dates.filter((date) => date.outcome === 'skipped' && date.reason !== 'not_yet_open').length;
    this.addOpen.set(false);
    this.statusMessage.set(
      `התור החוזר של ${result.rule.client.name} נשמר. נקבעו ${booked} תורים` +
        (skipped > 0 ? `, ולא נקבעו ${skipped} (התאריכים התפוסים או שמחוץ לשעות הפעילות).` : '.'),
    );
    this.rules.reload();
  }

  /** Asks the server what deleting would cancel, then the confirmation popup opens. */
  protected onAskDelete(rule: RecurringAppointment): void {
    if (this.previewingId()) {
      return;
    }

    this.statusMessage.set(null);
    this.actionError.set(null);
    this.deleteError.set(null);
    this.previewingId.set(rule.id);
    this.scheduleApi
      .getRecurringRemovalPreview(rule.id, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.previewingId.set(null);
          this.deleteTarget.set({ rule, count: preview.count });
        },
        error: (error: unknown) => {
          this.previewingId.set(null);
          this.actionError.set(toScheduleErrorMessage(error));

          if (httpStatus(error) === 404) {
            this.rules.reload();
          }
        },
      });
  }

  /** Not while the DELETE is on its way: its outcome must land in the open popup. */
  protected onCancelDelete(): void {
    if (!this.deleting()) {
      this.deleteTarget.set(null);
    }
  }

  protected onConfirmDelete(): void {
    const target = this.deleteTarget();

    if (!target || this.deleting()) {
      return;
    }

    this.deleting.set(true);
    this.deleteError.set(null);
    this.scheduleApi
      .deleteRecurring(target.rule.id, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.deleting.set(false);
          this.deleteTarget.set(null);
          this.statusMessage.set(
            result.cancelled === 0
              ? 'התור החוזר נמחק.'
              : `התור החוזר נמחק, ו${result.cancelled === 1 ? 'תור עתידי אחד בוטל' : `-${result.cancelled} תורים עתידיים בוטלו`}.`,
          );
          this.rules.reload();
        },
        error: (error: unknown) => {
          this.deleting.set(false);
          this.deleteError.set(toScheduleErrorMessage(error));

          if (httpStatus(error) === 404) {
            this.rules.reload();
          }
        },
      });
  }
}
