import { NoteStore } from '@app/shared/notes';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, map, of, tap } from 'rxjs';
import { PaginatedUsersResponse, UserListItem } from '@app/shared/types';
import { ScheduleApiService } from '@app/shared/schedule';
import { UsersApiService } from '@app/shared/users';
import { SEARCH_DEBOUNCE_MS } from '@app/shared/utils';
import { UiBadgeComponent } from '@app/ui/badge';
import { UiButtonComponent } from '@app/ui/button';
import { UiIconComponent } from '@app/ui/icons';
import { UiInputComponent } from '@app/ui/input';
import { UiModalComponent } from '@app/ui/modal';
import { UiPaginationComponent } from '@app/ui/pagination';
import type {
  RowActionError,
  StatusFilter,
  UsersListMode,
  UsersListTexts,
} from './users-list.types';

const PAGE_SIZE = 20;

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : `${count} ${many}`);
const SKELETON_ROWS = [1, 2, 3, 4, 5];

export const STATUS_FILTER_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'הכל' },
  { value: 'active', label: 'פעילים' },
  { value: 'inactive', label: 'לא פעילים' },
];

/** The only differences between the two lists; the page itself is shared. */
const TEXTS: Readonly<Record<UsersListMode, UsersListTexts>> = {
  clients: {
    title: 'לקוחות',
    count: (total) => (total === 1 ? 'לקוח אחד' : `${total} לקוחות`),
    found: (total) => (total === 1 ? 'נמצא לקוח אחד' : `נמצאו ${total} לקוחות`),
    addLabel: 'הוספת לקוח',
    loading: 'טוען את רשימת הלקוחות',
    loadError: 'לא הצלחנו לטעון את רשימת הלקוחות.',
    emptyTitle: 'עדיין אין לקוחות',
    emptyBody: 'לקוחות שתוסיפו יופיעו כאן, ותוכלו לחפש, לסנן ולנהל אותם.',
    noResultsTitle: 'לא נמצאו לקוחות',
    noResultsBody: 'אין לקוחות שתואמים לחיפוש או לסינון שבחרתם.',
    paginationLabel: 'דפי רשימת הלקוחות',
    deactivateWarning: null,
    openItems: {
      appointments: (count) => plural(count, 'פגישה עתידית אחת', 'פגישות עתידיות'),
      appointmentsNote: 'נשארות ביומן. אפשר להזיז או לבטל אותן ידנית.',
      series: (count) => plural(count, 'סדרה פתוחה אחת', 'סדרות פתוחות'),
      seriesNote: 'לא תקבע תורים חדשים כשייפתחו תאריכים. לסיום הסדרה: "תורים חוזרים".',
    },
  },
  providers: {
    title: 'נותני שירות',
    count: (total) => (total === 1 ? 'נותן שירות אחד' : `${total} נותני שירות`),
    found: (total) => (total === 1 ? 'נמצא נותן שירות אחד' : `נמצאו ${total} נותני שירות`),
    addLabel: 'הוספת נותן שירות',
    loading: 'טוען את רשימת נותני השירות',
    loadError: 'לא הצלחנו לטעון את רשימת נותני השירות.',
    emptyTitle: 'עדיין אין נותני שירות',
    emptyBody: 'נותני שירות שתוסיפו יופיעו כאן, ותוכלו לחפש, לסנן ולנהל אותם.',
    noResultsTitle: 'לא נמצאו נותני שירות',
    noResultsBody: 'אין נותני שירות שתואמים לחיפוש או לסינון שבחרתם.',
    paginationLabel: 'דפי רשימת נותני השירות',
    // Deactivating a Provider also blocks every one of their Clients (Epic 3).
    deactivateWarning: 'גם כל הלקוחות של נותן השירות הזה לא יוכלו להתחבר עד שתפעילו אותו מחדש.',
    openItems: {
      appointments: (count) => plural(count, 'פגישה עתידית אחת של הלקוחות', 'פגישות עתידיות של הלקוחות'),
      appointmentsNote: 'נשארות כמו שהן. אף אחד לא יוכל להזיז או לבטל אותן עד שנותן השירות יופעל מחדש.',
      series: (count) => plural(count, 'סדרה פתוחה אחת', 'סדרות פתוחות'),
      seriesNote: 'לא יקבעו תורים חדשים בזמן ההשבתה.',
    },
  },
};

/** `0501234567` → `050-1234567`; anything else is shown as stored. */
function formatPhone(phone: string | null): string | null {
  return phone && /^05\d{8}$/.test(phone) ? `${phone.slice(0, 3)}-${phone.slice(3)}` : phone;
}

/**
 * A list of users with search, status filter, paging and deactivate / reactivate per row
 * (docs/plans/client-list.md). One page, two modes from the route data:
 * - `clients`: the logged-in Provider's own Clients, at /provider/clients.
 * - `providers`: the Admin's list of Providers, at /admin/providers.
 * The backend picks the scope from the logged-in user, so the page sends no role or Provider.
 * Deactivating asks for confirmation; reactivating doesn't.
 *
 * Each (search, status, page) response is cached until users change in this tab, so going back
 * to a combination already seen costs no request.
 */
@Component({
  selector: 'feature-users-list-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiIconComponent,
    UiInputComponent,
    UiModalComponent,
    UiPaginationComponent,
  ],
  templateUrl: './users-list.page.html',
  styleUrls: ['./users-list.page.scss', './users-list-rows.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersListPageComponent {
  private readonly usersApi = inject(UsersApiService);
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly router = inject(Router);
  private readonly notes = inject(NoteStore);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly mode: UsersListMode =
    this.route.snapshot.data['mode'] === 'providers' ? 'providers' : 'clients';
  protected readonly texts = TEXTS[this.mode];

  protected readonly statusOptions = STATUS_FILTER_OPTIONS;
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly formatPhone = formatPhone;

  protected readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly searchText = toSignal(
    this.searchControl.valueChanges.pipe(
      debounceTime(SEARCH_DEBOUNCE_MS),
      map((text) => text.trim()),
      distinctUntilChanged(),
    ),
    { initialValue: '' },
  );
  protected readonly statusFilter = signal<StatusFilter>('all');
  /** Back to page 1 whenever the search or the filter changes. */
  protected readonly page = linkedSignal({
    source: () => ({ search: this.searchText(), status: this.statusFilter() }),
    computation: () => 1,
  });

  private readonly cache = new Map<string, PaginatedUsersResponse>();

  protected readonly users = rxResource({
    params: () => ({ search: this.searchText(), status: this.statusFilter(), page: this.page() }),
    stream: ({ params }) => {
      const key = JSON.stringify(params);
      const cached = this.cache.get(key);

      if (cached) {
        return of(cached);
      }

      return this.usersApi
        .list({
          page: params.page,
          limit: PAGE_SIZE,
          search: params.search || undefined,
          status: params.status === 'all' ? undefined : params.status,
        })
        .pipe(tap((response) => this.cache.set(key, response)));
    },
  });

  protected readonly items = computed<readonly UserListItem[]>(
    () => this.users.value()?.items ?? [],
  );
  protected readonly total = computed(() => this.users.value()?.total ?? 0);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / PAGE_SIZE));
  protected readonly isFiltered = computed(
    () => this.searchText() !== '' || this.statusFilter() !== 'all',
  );

  protected readonly view = computed<'loading' | 'error' | 'empty' | 'no-results' | 'list'>(() => {
    if (this.users.error()) {
      return 'error';
    }

    if (!this.users.hasValue()) {
      return 'loading';
    }

    if (this.total() === 0) {
      return this.isFiltered() ? 'no-results' : 'empty';
    }

    return 'list';
  });

  protected readonly countLabel = computed(() =>
    this.isFiltered() ? this.texts.found(this.total()) : this.texts.count(this.total()),
  );

  constructor() {
    // Any add / (de)activation in this tab makes cached pages stale.
    this.usersApi.usersChanged$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.cache.clear();
      this.users.reload();
    });
  }

  protected onAdd(): void {
    this.router.navigateByUrl(
      this.mode === 'providers' ? '/admin/providers/new' : '/provider/clients/new',
    );
  }

  protected onClearFilters(): void {
    this.searchControl.setValue('');
    this.statusFilter.set('all');
  }

  protected onRetry(): void {
    this.users.reload();
  }

  /** The user whose deactivation waits for confirmation; null when the dialog is closed. */
  protected readonly confirmTarget = signal<UserListItem | null>(null);
  /**
   * What stays open for the user in the dialog (appointments, series). It is information, not a
   * gate: while it loads, or if it fails, deactivating stays possible.
   */
  protected readonly openItems = rxResource({
    params: () => this.confirmTarget()?.id,
    stream: ({ params }) => this.scheduleApi.getDeactivationSummary(params),
  });
  protected readonly hasOpenItems = computed(() => {
    const summary = this.openItems.hasValue() ? this.openItems.value() : null;
    return !!summary && (summary.futureAppointments > 0 || summary.openSeries > 0);
  });
  protected readonly confirmTitle = computed(() => {
    const user = this.confirmTarget();
    return user ? `להשבית את ${this.fullName(user)}?` : '';
  });
  /** The row whose action is running (its button shows a loading state). */
  protected readonly pendingUserId = signal<string | null>(null);
  protected readonly rowError = signal<RowActionError | null>(null);
  protected fullName(user: UserListItem): string {
    return `${user.firstName} ${user.lastName}`;
  }

  /** Opens the edit page; saving or cancelling there comes back to this list. */
  protected onEdit(user: UserListItem): void {
    void this.router.navigate([user.id, 'edit'], { relativeTo: this.route });
  }

  protected onAskDeactivate(user: UserListItem): void {
    this.rowError.set(null);
    this.confirmTarget.set(user);
  }

  protected onCancelDeactivate(): void {
    this.confirmTarget.set(null);
  }

  protected onConfirmDeactivate(): void {
    const user = this.confirmTarget();

    if (user) {
      this.setActive(user, false);
    }
  }

  protected onReactivate(user: UserListItem): void {
    this.setActive(user, true);
  }

  /** The list refreshes by itself afterwards: the API announces the change (usersChanged$). */
  private setActive(user: UserListItem, active: boolean): void {
    if (this.pendingUserId()) {
      return;
    }

    this.pendingUserId.set(user.id);
    this.rowError.set(null);

    this.usersApi
      .setDeactivated(user.id, !active)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pendingUserId.set(null);
          this.confirmTarget.set(null);
          this.notes.success(
            active
              ? `החשבון של ${this.fullName(user)} הופעל מחדש.`
              : `החשבון של ${this.fullName(user)} הושבת.`,
          );
        },
        error: (error: unknown) => {
          this.pendingUserId.set(null);
          this.confirmTarget.set(null);
          this.rowError.set({
            userId: user.id,
            message:
              error instanceof HttpErrorResponse && error.status === 403
                ? 'אין לך הרשאה לשנות את הסטטוס של משתמש זה.'
                : active
                  ? 'לא הצלחנו להפעיל מחדש. נסו שוב.'
                  : 'לא הצלחנו להשבית. נסו שוב.',
          });
        },
      });
  }
}
