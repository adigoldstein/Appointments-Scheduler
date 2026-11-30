import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActingContextStore } from '@app/shared/acting-context';
import { ScheduleApiService } from '@app/shared/schedule';
import { MeetingTypesListComponent } from '@app/shared/schedule-components';
import { ClientMeetingTypeOption } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { CLIENT_MEETING_TYPES_FAILURE_MESSAGES } from './client-meeting-types.constants';

/**
 * "סוגי פגישות מותרים" on a Client's edit page (Epic 5c): which of the Provider's meeting types the
 * Client may book themselves. Loads with GET and saves the whole set with PUT; the list itself is
 * the shared presentational component.
 */
@Component({
  selector: 'feature-client-meeting-types-section',
  standalone: true,
  imports: [MeetingTypesListComponent, UiButtonComponent, UiCardComponent],
  templateUrl: './client-meeting-types-section.component.html',
  styleUrl: './client-meeting-types-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientMeetingTypesSectionComponent {
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly actingContext = inject(ActingContextStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly clientId = input.required<string>();

  protected readonly options = rxResource({
    params: () => this.clientId(),
    stream: ({ params: clientId }) =>
      this.scheduleApi.getClientMeetingTypes(clientId, this.actingContext.providerIdForRequest()),
  });
  /** What the page shows: the loaded list, replaced by the server's answer after a save. */
  private readonly saved = signal<ClientMeetingTypeOption[] | null>(null);
  protected readonly items = computed(() =>
    this.saved() ?? (this.options.hasValue() ? this.options.value() : []),
  );
  private readonly selectedIds = signal<string[] | null>(null);

  protected readonly saving = signal(false);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected onChanged(ids: string[]): void {
    this.selectedIds.set(ids);
    this.successMessage.set(null);
    this.errorMessage.set(null);
  }

  protected onRetry(): void {
    this.saved.set(null);
    this.options.reload();
  }

  protected onSave(): void {
    if (this.saving()) {
      return;
    }

    const meetingTypeIds =
      this.selectedIds() ?? this.items().filter((item) => item.allowed).map((item) => item.id);

    this.saving.set(true);
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.scheduleApi
      .replaceClientMeetingTypes(this.clientId(), { meetingTypeIds }, this.actingContext.providerIdForRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.saving.set(false);
          this.saved.set(list);
          this.selectedIds.set(null);
          this.successMessage.set('סוגי הפגישות נשמרו.');
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          this.errorMessage.set(
            CLIENT_MEETING_TYPES_FAILURE_MESSAGES[status] ?? CLIENT_MEETING_TYPES_FAILURE_MESSAGES[0],
          );
        },
      });
  }
}
