import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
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
import { ScheduleApiService } from '@app/shared/schedule';
import { shortDate, weekdayName } from '@app/shared/schedule-components';
import type {
  BookingSeriesClash,
  CreateAppointmentRequest,
  MeetingType,
  ScheduleAppointment,
  UserListItem,
} from '@app/shared/types';
import { UsersApiService } from '@app/shared/users';
import { debouncedSearch } from '@app/shared/utils';
import { UiAutocompleteComponent, UiAutocompleteOption } from '@app/ui/autocomplete';
import { UiButtonComponent } from '@app/ui/button';
import { UiModalComponent } from '@app/ui/modal';
import { bookingClashes, toBookingErrorMessage } from '../common/schedule-errors';
import type { NewAppointmentPrefill } from './new-appointment.types';

/** How many Clients the autocomplete lists at once. */
const CLIENT_OPTION_LIMIT = 10;

function toClientOption(user: UserListItem): UiAutocompleteOption {
  return { id: user.id, label: `${user.firstName} ${user.lastName}`, description: user.email };
}

/**
 * "תור חדש" (plan step 8, ADR-0009): the Provider books one meeting for one of their Clients, on
 * any date, also beyond "open until". The server decides whether the time is free. If the
 * booking would take a date of a recurring series that isn't booked yet, the server answers 409
 * with the list: the dialog then shows it and asks to continue, and sends the same booking again
 * with `confirm`. Rendered only while open (the page wraps it in `@defer`).
 */
@Component({
  selector: 'feature-schedule-new-appointment-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, UiAutocompleteComponent, UiButtonComponent, UiModalComponent],
  templateUrl: './new-appointment-dialog.component.html',
  styleUrl: './new-appointment-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewAppointmentDialogComponent implements OnInit {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly prefill = input.required<NewAppointmentPrefill>();
  readonly meetingTypes = input.required<readonly MeetingType[]>();
  /** The saved time unit: the start time moves in steps of it. */
  readonly timeUnitMinutes = input.required<number>();
  readonly today = input.required<string>();
  /** Set to edit this appointment: the form starts with its values and saving calls PATCH. */
  readonly editing = input<ScheduleAppointment | null>(null);
  readonly closed = output<void>();
  readonly created = output<ScheduleAppointment>();
  /** The edited appointment was saved (as a new row: the answer has the new id). */
  readonly updated = output<ScheduleAppointment>();

  protected readonly weekdayName = weekdayName;
  protected readonly shortDate = shortDate;
  protected readonly timeStepSeconds = computed(() => this.timeUnitMinutes() * 60);

  readonly form = new FormGroup({
    client: new FormControl<UiAutocompleteOption | null>(null),
    meetingTypeId: new FormControl('', { nonNullable: true }),
    date: new FormControl('', { nonNullable: true }),
    start: new FormControl('', { nonNullable: true }),
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly clientQuery = signal('');
  protected readonly clientSearch = debouncedSearch(
    this.clientQuery,
    (search) =>
      this.usersApi
        .list({
          status: 'active',
          search,
          limit: CLIENT_OPTION_LIMIT,
        })
        .pipe(map((response) => response.items.map(toClientOption))),
  );

  protected readonly submitted = signal(false);
  /** Whether the meeting-type list is open: drives the chevron. */
  protected readonly meetingTypeOpen = signal(false);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  /** The click that ends a choice also reaches the select; ignoring it stops the list reopening. */
  private meetingTypeClickIgnored = false;

  protected onMeetingTypeClick(): void {
    if (this.meetingTypeClickIgnored) {
      return;
    }
    this.meetingTypeOpen.update((open) => !open);
  }

  /** Escape closes only an open list; it must not also close the dialog. */
  protected onMeetingTypeEscape(event: Event): void {
    if (this.meetingTypeOpen()) {
      event.stopPropagation();
    }
    this.meetingTypeOpen.set(false);
  }

  protected onMeetingTypeChosen(): void {
    this.meetingTypeOpen.set(false);
    this.meetingTypeClickIgnored = true;
    setTimeout(() => (this.meetingTypeClickIgnored = false), 200);
  }

  /** A click anywhere outside the field closes the list (the native list is an overlay). */
  @HostListener('document:click', ['$event.target'])
  protected onDocumentClick(target: EventTarget | null): void {
    if (!(target instanceof Node)) {
      return;
    }
    if (this.meetingTypeOpen() && !this.elementRef.nativeElement.contains(target)) {
      this.meetingTypeOpen.set(false);
    }
  }

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Set when the server listed series clashes: the dialog then asks to continue instead of the form. */
  protected readonly clashes = signal<readonly BookingSeriesClash[] | null>(null);
  /** The time the clash list is about (the form is hidden meanwhile). */
  protected readonly requestedStart = signal('');
  private request: CreateAppointmentRequest | null = null;

  /** The first problem with what's filled in, shown after a try. */
  protected readonly problem = computed(() => {
    const { client, meetingTypeId, date, start } = this.value();

    if (!client) {
      return 'בחרו לקוח.';
    }

    if (!meetingTypeId) {
      return 'בחרו סוג פגישה.';
    }

    if (!date) {
      return 'בחרו תאריך.';
    }

    if (date < this.today()) {
      return 'התאריך לא יכול להיות בעבר.';
    }

    if (!start) {
      return 'בחרו שעת התחלה.';
    }

    return null;
  });

  ngOnInit(): void {
    const prefill = this.prefill();
    const types = this.meetingTypes();
    const editing = this.editing();
    // An edited appointment keeps its own type; if that type was removed, the Provider must pick one.
    const typeId = types.some((type) => type.id === prefill.meetingTypeId)
      ? prefill.meetingTypeId
      : editing
        ? ''
        : (types[0]?.id ?? '');
    this.form.patchValue({
      client: editing ? { id: editing.client.id, label: editing.client.name } : null,
      meetingTypeId: typeId,
      date: prefill.date,
      start: prefill.start,
    });
  }

  protected onClientChange(client: UiAutocompleteOption | null): void {
    this.form.controls.client.setValue(client);
  }

  protected onSubmit(): void {
    this.submitted.set(true);
    this.error.set(null);

    if (this.problem() || this.saving()) {
      return;
    }

    const { client, meetingTypeId, date, start } = this.form.getRawValue();
    this.send({ clientId: (client as UiAutocompleteOption).id, meetingTypeId, date, start });
  }

  /** The Provider approved the clashes: the same booking again, now with `confirm`. */
  protected onConfirmClashes(): void {
    if (this.request && !this.saving()) {
      this.send({ ...this.request, confirm: true });
    }
  }

  protected onBackToForm(): void {
    if (!this.saving()) {
      this.error.set(null);
      this.clashes.set(null);
    }
  }

  private send(request: CreateAppointmentRequest): void {
    this.request = { clientId: request.clientId, meetingTypeId: request.meetingTypeId, date: request.date, start: request.start };
    this.saving.set(true);
    const editing = this.editing();
    (editing
      ? this.scheduleApi.updateAppointment(editing.id, request)
      : this.scheduleApi.createAppointment(request)
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (appointment) => {
          this.saving.set(false);
          (editing ? this.updated : this.created).emit(appointment);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const clashes = request.confirm ? null : bookingClashes(error);

          if (clashes) {
            this.requestedStart.set(request.start);
            this.clashes.set(clashes);
            return;
          }

          // Back to the form with the reason: the Provider can change the time.
          this.clashes.set(null);
          this.error.set(toBookingErrorMessage(error));
        },
      });
  }
}
