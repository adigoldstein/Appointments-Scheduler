import { EntityManager } from 'typeorm';
import { NotificationEntity } from '../entities/notification.entity';
import type { NotifyClientInput, NotifyClientOfSeriesInput, NotifyProviderInput } from './notifications.types';

/**
 * Who is told what (Epic 7). The ONE rule, written here only: a notification goes to the OTHER
 * side of the actor. A Client's action tells the Provider; the Provider's or an Admin's action
 * (an Admin counts as the Provider's side) tells the Client. Nobody is told about their own
 * action. The shared booking and cancelling code does not call these: only the caller knows who
 * the recipient is, and an edit (cancel + book) must make ONE `CHANGED`, not two rows. They only
 * write, and must run in the same transaction as the event.
 */

/** A Client booked or cancelled: the Provider is told. */
export function notifyProvider(manager: EntityManager, input: NotifyProviderInput): Promise<void> {
  return insert(manager, input.providerId, input.actorId, input.kind, { appointmentId: input.appointmentId });
}

/** The Provider or an Admin booked, cancelled or changed one meeting: the Client is told. */
export function notifyClient(manager: EntityManager, input: NotifyClientInput): Promise<void> {
  return insert(manager, input.clientId, input.actorId, input.kind, { appointmentId: input.appointmentId });
}

/** The Provider or an Admin set up or removed a whole series: ONE notification for the Client, not one per date. */
export function notifyClientOfSeries(manager: EntityManager, input: NotifyClientOfSeriesInput): Promise<void> {
  return insert(manager, input.clientId, input.actorId, input.kind, {
    recurringAppointmentId: input.recurringAppointmentId,
    series: input.series,
  });
}

async function insert(
  manager: EntityManager,
  recipientId: string,
  actorId: string,
  kind: NotificationEntity['kind'],
  subject: Partial<Pick<NotificationEntity, 'appointmentId' | 'recurringAppointmentId' | 'series'>>,
): Promise<void> {
  if (recipientId === actorId) {
    return;
  }

  await manager.insert(NotificationEntity, { recipientId, actorId, kind, ...subject });
}
