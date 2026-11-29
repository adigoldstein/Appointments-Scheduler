import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { map } from 'rxjs';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService } from '@app/shared/schedule';
import {
  CreateRecurringAppointmentRequest,
  CreateRecurringAppointmentResponse,
  MeetingType,
  RecurringPreviewResponse,
  UserListItem,
  WeeklyWindow,
} from '@app/shared/types';
import { UsersApiService } from '@app/shared/users';
import { debouncedSearch } from '@app/shared/utils';
import { UiAutocompleteComponent, UiAutocompleteOption } from '@app/ui/autocomplete';
import { UiButtonComponent } from '@app/ui/button';
import { UiModalComponent } from '@app/ui/modal';
import { shortDate, weekdayShortName } from '../calendar/calendar-format';
import { toScheduleErrorMessage } from '../common/schedule-errors';
import { SKIP_REASON_LABELS } from '../common/schedule-labels';
import { WEEKDAY_NAMES } from '../settings/schedule-settings.constants';

/** How many Clients the autocomplete lists at once. */
const CLIENT_OPTION_LIMIT = 10;

function toClientOption(user: UserListItem): UiAutocompleteOption {
  return { id: user.id, label: `${user.firstName} ${user.lastName}`, description: user.email };
}

/**
 * "תור קבוע" (plan step 6c, ADR-0009): a rule of the form "Dana, every Wednesday at 15:00". Two
 * steps: the form, then the server's preview (which dates would be booked, which skipped and
 * why; nothing saved), and only then "שמירה". Rendered only while open (the caller wraps it in
 * `@defer`).
 */
@Component({
  selector: 'feature-schedule-recurring-rule-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, UiAutocompleteComponent, UiButtonComponent, UiModalComponent],
  templateUrl: './recurring-rule-dialog.component.html',
  styleUrl: './recurring-rule-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringRuleDialogComponent implements OnInit {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly actingContext = inject(ActingContextStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly meetingTypes = input.required<readonly MeetingType[]>();
  readonly weeklyWindows = input.required<readonly WeeklyWindow[]>();
  /** The saved time unit: the start time moves in steps of it. */
  readonly timeUnitMinutes = input.required<number>();
  readonly today = input.required<string>();
  readonly closed = output<void>();
  readonly created = output<CreateRecurringAppointmentResponse>();

  protected readonly weekdayShortName = weekdayShortName;
  protected readonly shortDate = shortDate;
  protected readonly skipLabels = SKIP_REASON_LABELS;

  /** Only weekdays that have working hours: the server refuses a rule on any other. */
  protected readonly weekdays = computed(() =>
    [...new Set(this.weeklyWindows().map((window) => window.weekday))]
      .sort((a, b) => a - b)
      .map((weekday) => ({ weekday, name: WEEKDAY_NAMES[weekday] })),
  );
  protected readonly timeStepSeconds = computed(() => this.timeUnitMinutes() * 60);

  readonly form = new FormGroup({
    client: new FormControl<UiAutocompleteOption | null>(null),
    meetingTypeId: new FormControl('', { nonNullable: true }),
    weekday: new FormControl('', { nonNullable: true }),
    startTime: new FormControl('', { nonNullable: true }),
    startDate: new FormControl('', { nonNullable: true }),
    endDate: new FormControl('', { nonNullable: true }),
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly clientQuery = signal('');
  protected readonly clientSearch = debouncedSearch(
    this.clientQuery,
    (search) =>
      this.usersApi
        .list({
          providerId: this.actingContext.providerIdForRequest() ?? undefined,
          status: 'active',
          search,
          limit: CLIENT_OPTION_LIMIT,
        })
        .pipe(map((response) => response.items.map(toClientOption))),
    { dependsOn: () => this.actingContext.providerIdForRequest() },
  );

  protected readonly submitted = signal(false);
  protected readonly loadingPreview = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Set once the server previewed the rule; the dialog then shows the result instead of the form. */
  protected readonly preview = signal<RecurringPreviewResponse | null>(null);
  private request: CreateRecurringAppointmentRequest | null = null;

  /** The first problem with what's filled in, shown after a try. */
  protected readonly problem = computed(() => {
    const { client, meetingTypeId, weekday, startTime, startDate, endDate } = this.value();

    if (!client) {
      return 'בחרו לקוח.';
    }

    if (!meetingTypeId) {
      return 'בחרו סוג פגישה.';
    }

    if (weekday === '' || weekday === undefined) {
      return 'בחרו יום בשבוע.';
    }

    if (!startTime) {
      return 'בחרו שעת התחלה.';
    }

    if (!startDate) {
      return 'בחרו תאריך התחלה.';
    }

    if (startDate < this.today()) {
      return 'תאריך ההתחלה לא יכול להיות בעבר.';
    }

    if (endDate && endDate < startDate) {
      return 'תאריך הסיום חייב להיות אחרי תאריך ההתחלה.';
    }

    return null;
  });

  protected readonly booked = computed(() =>
    (this.preview()?.dates ?? []).filter((date) => date.outcome === 'booked'),
  );
  protected readonly skipped = computed(() =>
    (this.preview()?.dates ?? []).filter((date) => date.outcome === 'skipped' && date.reason !== 'not_yet_open'),
  );
  /** Dates after "open until": booked automatically when the period is opened. */
  protected readonly later = computed(() =>
    (this.preview()?.dates ?? []).filter((date) => date.reason === 'not_yet_open'),
  );

  ngOnInit(): void {
    this.form.controls.meetingTypeId.setValue(this.meetingTypes()[0]?.id ?? '');
  }

  protected onClientChange(client: UiAutocompleteOption | null): void {
    this.form.controls.client.setValue(client);
  }

  protected onPreview(): void {
    this.submitted.set(true);
    this.error.set(null);

    if (this.problem() || this.loadingPreview()) {
      return;
    }

    const { client, meetingTypeId, weekday, startTime, startDate, endDate } = this.form.getRawValue();
    const request: CreateRecurringAppointmentRequest = {
      clientId: (client as UiAutocompleteOption).id,
      meetingTypeId,
      weekday: Number(weekday),
      startTime,
      startDate,
      ...(endDate ? { endDate } : {}),
    };

    this.loadingPreview.set(true);
    this.scheduleApi
      .previewRecurring(request, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.loadingPreview.set(false);
          this.request = request;
          this.preview.set(preview);
        },
        error: (error: unknown) => {
          this.loadingPreview.set(false);
          this.error.set(toScheduleErrorMessage(error));
        },
      });
  }

  protected onBackToForm(): void {
    if (!this.saving()) {
      this.error.set(null);
      this.preview.set(null);
    }
  }

  protected onSave(): void {
    if (!this.request || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.scheduleApi
      .createRecurring(this.request, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.created.emit(result);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(toScheduleErrorMessage(error));
        },
      });
  }
}
