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

/**
 * "התראות" card of the Client's home page (Epic 7c): what the Provider booked, moved or cancelled,
 * newest first, 20 at a time. The Client's own inbox only. `refresh` changes when the page wants a reload.
 */
@Component({
  selector: 'feature-client-notifications-card',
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
  protected readonly groups = computed(() => groupNotificationsByDay(this.view()?.items ?? []));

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
