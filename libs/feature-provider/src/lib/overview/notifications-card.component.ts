import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ScheduleApiService, israelToday } from '@app/shared/schedule';
import {
  groupNotificationsByDay,
  israelTimeOf,
  notificationDayLabel,
  notificationIcon,
} from '@app/shared/schedule-components';
import { UiEmptyComponent } from '@app/ui/empty';
import { UiButtonComponent } from '@app/ui/button';
import { UiCardComponent } from '@app/ui/card';
import { UiIconComponent } from '@app/ui/icons';
import { notificationText } from './notification-text';
import type { Observable } from 'rxjs';
import type { NotificationsView } from './notifications-card.types';

/** How many notifications show until "הצג את כל ההתראות" is pressed. */
const COLLAPSED_COUNT = 5;

/**
 * "התראות" card of the Provider's home page (Epic 7b): the Clients' bookings and cancellations,
 * newest first, 20 at a time. The Provider's own inbox only: the page does not show this card to an
 * Admin. `refresh` changes when the page wants a reload.
 */
@Component({
  selector: 'feature-provider-notifications-card',
  standalone: true,
  imports: [UiEmptyComponent, UiButtonComponent, UiCardComponent, UiIconComponent],
  templateUrl: './notifications-card.component.html',
  styleUrl: './notifications-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsCardComponent {
  private readonly scheduleApi = inject(ScheduleApiService);

  readonly refresh = input(0);

  protected readonly firstPage = rxResource({
    params: () => ({ refresh: this.refresh() }),
    stream: () => this.scheduleApi.listNotifications(),
  });

  /** What is on screen: the first page, then local changes (marked read, more loaded). */
  protected readonly view = linkedSignal<NotificationsView | null, NotificationsView | null>({
    source: () => (this.firstPage.hasValue() ? this.firstPage.value() : null),
    computation: (page) => page,
  });

  protected readonly busy = signal(false);
  protected readonly actionFailed = signal(false);

  protected readonly unreadCount = computed(() => this.view()?.unreadCount ?? 0);
  protected readonly unreadLabel = computed(() => `${this.unreadCount()} חדשות`);
  protected readonly text = notificationText;
  protected readonly icon = notificationIcon;

  /** The list, one group per Israel date the notifications were written on. */
  protected readonly expanded = signal(false);
  protected readonly canCollapse = computed(() => (this.view()?.items.length ?? 0) > COLLAPSED_COUNT);

  /** The notifications on screen: the first few, or all of them once expanded. */
  protected readonly visibleItems = computed(() => {
    const items = this.view()?.items ?? [];
    return this.expanded() ? items : items.slice(0, COLLAPSED_COUNT);
  });

  protected readonly groups = computed(() => groupNotificationsByDay(this.visibleItems()));

  protected toggleExpanded(): void {
    this.expanded.update((value) => !value);
  }

  protected dayLabel(date: string): string {
    return notificationDayLabel(date, israelToday());
  }

  protected time(item: { createdAt: string }): string {
    return israelTimeOf(item.createdAt);
  }

  protected onMarkRead(id: string): void {
    this.run(this.scheduleApi.markNotificationRead(id), () =>
      this.view.update((view) =>
        view
          ? {
              ...view,
              items: view.items.map((item) => (item.id === id ? { ...item, read: true } : item)),
              unreadCount: Math.max(0, view.unreadCount - 1),
            }
          : view,
      ),
    );
  }

  protected onMarkAllRead(): void {
    this.run(this.scheduleApi.markAllNotificationsRead(), () => this.firstPage.reload());
  }

  protected onLoadMore(): void {
    const cursor = this.view()?.nextCursor;

    if (!cursor) {
      return;
    }

    this.run(this.scheduleApi.listNotifications(cursor), (page) =>
      this.view.update((view) =>
        view
          ? { items: [...view.items, ...page.items], nextCursor: page.nextCursor, unreadCount: page.unreadCount }
          : view,
      ),
    );
  }

  private run<T>(call: Observable<T>, onDone: (result: T) => void): void {
    if (this.busy()) {
      return;
    }

    this.busy.set(true);
    this.actionFailed.set(false);
    call.subscribe({
      next: (result) => {
        this.busy.set(false);
        onDone(result);
      },
      error: () => {
        this.busy.set(false);
        this.actionFailed.set(true);
      },
    });
  }
}
