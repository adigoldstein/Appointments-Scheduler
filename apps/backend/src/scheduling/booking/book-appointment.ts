import { EntityManager } from 'typeorm';
import { fromIsraelTime } from '../availability/israel-time';
import { AppointmentEntity } from '../entities/appointment.entity';
import { AppointmentEventEntity } from '../entities/appointment-event.entity';
import type { BookAppointmentInput } from './booking.types';

/** Postgres error code for an exclusion-constraint violation (`EXC_appointments_no_overlap`). */
const EXCLUSION_VIOLATION = '23P01';

/**
 * The one place an appointment row is created (recurring rules now, Clients booking in Epic 5),
 * together with its `BOOKED` event.
 * It only writes: whether the time is free is decided by the caller from the free-time
 * calculation, and Postgres' exclusion constraint is the backstop that throws if two bookings
 * race for the same time (see `isOverlapViolation`). It must run inside a transaction, so the
 * caller can hold the Provider's schedule lock and undo a whole multi-date request.
 */
export async function bookAppointment(
  manager: EntityManager,
  input: BookAppointmentInput,
): Promise<AppointmentEntity> {
  if (!manager.queryRunner?.isTransactionActive) {
    throw new Error('bookAppointment must run inside a transaction');
  }

  const appointment = await manager.save(
    manager.create(AppointmentEntity, {
      providerId: input.providerId,
      clientId: input.clientId,
      meetingTypeId: input.meetingTypeId,
      recurringAppointmentId: input.recurringAppointmentId ?? null,
      startsAt: fromIsraelTime(input.date, input.startMinutes),
      // The end is converted on its own, so a meeting is right across a clock change too.
      endsAt: fromIsraelTime(input.date, input.startMinutes + input.lengthMinutes),
      status: 'BOOKED',
      createdBy: input.createdBy,
    }),
  );

  await manager.insert(AppointmentEventEntity, {
    appointmentId: appointment.id,
    providerId: appointment.providerId,
    kind: 'BOOKED',
    actorId: input.createdBy,
  });

  return appointment;
}

/** Whether an error is Postgres refusing an overlapping `BOOKED` appointment. */
export function isOverlapViolation(error: unknown): boolean {
  const driverError = (error as { driverError?: { code?: string } } | null)?.driverError;
  return driverError?.code === EXCLUSION_VIOLATION;
}
