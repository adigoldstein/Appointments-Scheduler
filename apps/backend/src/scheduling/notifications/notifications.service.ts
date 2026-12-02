import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull } from 'typeorm';
import {
  MarkAllReadResponse,
  NotificationItem,
  NotificationsPage,
  NotificationsQuery,
  Role,
  toTimeOfDay,
} from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { ProviderSettings } from '../../provider-settings/entities/provider-settings.entity';
import { toLocalBooking } from '../availability/availability-data';
import { AppointmentEntity } from '../entities/appointment.entity';
import { NotificationEntity } from '../entities/notification.entity';
import { DEFAULT_NOTIFICATIONS_PAGE_SIZE, NOTIFICATION_FEED_DAYS } from './notifications.constants';
import type { NotificationCursor } from './notifications.types';

const DAY_MS = 24 * 60 * 60 * 1000;
const POSTGRES_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reading and marking the logged-in user's own notifications (Epic 7). Every query is scoped to `userId`. */
@Injectable()
export class NotificationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The last 30 days, newest first, paged by the (created_at, id) of the last item. */
  async list(userId: string, query: NotificationsQuery): Promise<NotificationsPage> {
    const manager = this.dataSource.manager;
    const limit = query.limit ?? DEFAULT_NOTIFICATIONS_PAGE_SIZE;
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
    const since = new Date(Date.now() - NOTIFICATION_FEED_DAYS * DAY_MS);
    const recipient = await manager.findOneOrFail(User, { where: { id: userId } });

    const builder = manager
      .createQueryBuilder(NotificationEntity, 'n')
      // The text keeps Postgres' microseconds, which a JavaScript Date would round off.
      .addSelect('"n"."created_at"::text', 'created_text')
      .where('"n"."recipient_id" = :userId', { userId })
      .andWhere('"n"."created_at" >= :since', { since })
      .orderBy('"n"."created_at"', 'DESC')
      .addOrderBy('"n"."id"', 'DESC')
      .limit(limit + 1);

    if (cursor) {
      builder.andWhere('("n"."created_at", "n"."id") < (:cursorTime::timestamptz, :cursorId::uuid)', {
        cursorTime: cursor.createdAt,
        cursorId: cursor.id,
      });
    }

    const { entities, raw } = await builder.getRawAndEntities<{ created_text: string }>();
    const hasMore = entities.length > limit;
    const page = entities.slice(0, limit);
    const last = page.length - 1;
    const nextCursor = hasMore ? encodeCursor({ createdAt: raw[last].created_text, id: page[last].id }) : null;

    const unreadCount = await manager
      .createQueryBuilder(NotificationEntity, 'n')
      .where('"n"."recipient_id" = :userId', { userId })
      .andWhere('"n"."read_at" IS NULL')
      .andWhere('"n"."created_at" >= :since', { since })
      .getCount();

    return { items: await this.toItems(page, recipient), nextCursor, unreadCount };
  }

  /** Marks one of the user's own notifications read; another user's or a missing one is the same 404. */
  async markRead(userId: string, notificationId: string): Promise<void> {
    const manager = this.dataSource.manager;

    if (!(await manager.exists(NotificationEntity, { where: { id: notificationId, recipientId: userId } }))) {
      throw new NotFoundException('Notification not found');
    }

    await manager.update(
      NotificationEntity,
      { id: notificationId, recipientId: userId, readAt: IsNull() },
      { readAt: new Date() },
    );
  }

  async markAllRead(userId: string): Promise<MarkAllReadResponse> {
    const result = await this.dataSource.manager.update(
      NotificationEntity,
      { recipientId: userId, readAt: IsNull() },
      { readAt: new Date() },
    );

    return { updated: result.affected ?? 0 };
  }

  private async toItems(rows: NotificationEntity[], recipient: User): Promise<NotificationItem[]> {
    if (rows.length === 0) {
      return [];
    }

    const manager = this.dataSource.manager;
    const appointmentIds = rows.flatMap((row) => (row.appointmentId ? [row.appointmentId] : []));
    const loaded =
      appointmentIds.length === 0
        ? []
        : await manager.find(AppointmentEntity, {
            where: { id: In(appointmentIds) },
            relations: { client: true, meetingType: true },
          });
    const appointments = new Map(loaded.map((appointment) => [appointment.id, appointment]));
    const isClient = recipient.role === Role.CLIENT;
    const providerName = isClient ? await this.providerNameOf(recipient.providerId) : '';

    return rows.map((row): NotificationItem => {
      const appointment = row.appointmentId ? appointments.get(row.appointmentId) : undefined;
      const clientName = appointment
        ? `${appointment.client.firstName} ${appointment.client.lastName}`
        : (row.series?.clientName ?? '');
      const item: NotificationItem = {
        id: row.id,
        kind: row.kind,
        read: row.readAt !== null,
        createdAt: row.createdAt.toISOString(),
        otherPartyName: isClient ? providerName : clientName,
      };

      if (appointment) {
        const { date, range } = toLocalBooking(appointment);
        item.appointment = {
          id: appointment.id,
          date,
          start: toTimeOfDay(range.start),
          end: toTimeOfDay(range.end),
          meetingType: { id: appointment.meetingTypeId, name: appointment.meetingType.name },
        };
      }

      if (row.series) {
        item.series = { id: row.recurringAppointmentId, ...row.series };
      }

      return item;
    });
  }

  /** The Provider's business name when there is one, else the Provider's own name. */
  private async providerNameOf(providerId: string | null): Promise<string> {
    if (!providerId) {
      return '';
    }

    const manager = this.dataSource.manager;
    const settings = await manager.findOne(ProviderSettings, { where: { providerId } });

    if (settings?.businessName?.trim()) {
      return settings.businessName.trim();
    }

    const provider = await manager.findOne(User, { where: { id: providerId } });
    return provider ? `${provider.firstName} ${provider.lastName}` : '';
  }
}

function encodeCursor(cursor: NotificationCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

/** An invalid cursor is the caller's mistake (400), never a 500 from the database. */
function decodeCursor(value: string): NotificationCursor {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<NotificationCursor>;

    if (
      typeof parsed.createdAt === 'string' &&
      POSTGRES_TIMESTAMP.test(parsed.createdAt) &&
      typeof parsed.id === 'string' &&
      UUID.test(parsed.id)
    ) {
      return { createdAt: parsed.createdAt, id: parsed.id };
    }
  } catch {
    // Falls through to the 400 below.
  }

  throw new BadRequestException('Invalid cursor');
}
