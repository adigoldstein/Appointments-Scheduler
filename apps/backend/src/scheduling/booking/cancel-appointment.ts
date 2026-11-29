import { EntityManager } from 'typeorm';
import { AppointmentEntity } from '../entities/appointment.entity';
import { AppointmentEventEntity } from '../entities/appointment-event.entity';

/**
 * The one place an appointment is cancelled (ADR-0009): the row is marked `CANCELLED`, which frees
 * its time, and a `CANCELLED` event records the real actor. The row is never deleted. It only
 * writes; the caller decides that the cancel is allowed. Must run inside a transaction.
 */
export async function cancelAppointment(
  manager: EntityManager,
  appointment: Pick<AppointmentEntity, 'id' | 'providerId'>,
  actorId: string,
): Promise<void> {
  if (!manager.queryRunner?.isTransactionActive) {
    throw new Error('cancelAppointment must run inside a transaction');
  }

  await manager.update(AppointmentEntity, { id: appointment.id }, { status: 'CANCELLED' });
  await manager.insert(AppointmentEventEntity, {
    appointmentId: appointment.id,
    providerId: appointment.providerId,
    kind: 'CANCELLED',
    actorId,
  });
}
