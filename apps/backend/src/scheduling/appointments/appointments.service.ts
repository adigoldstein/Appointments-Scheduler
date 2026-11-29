import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { cancelAppointment } from '../booking/cancel-appointment';
import { AppointmentEntity } from '../entities/appointment.entity';
import { requireSettings } from '../provider-settings-access';

/**
 * Cancelling one appointment as the Provider (ADR-0009, step 6b): no cancellation window (that is
 * the Client's own cancel, Epic 6). Takes the already-resolved target Provider (ADR-0004).
 */
@Injectable()
export class AppointmentsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  cancel(providerId: string, actorId: string, appointmentId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await requireSettings(manager, providerId, true);
      // Another Provider's appointment is "not found", the same as one that doesn't exist.
      const appointment = await manager.findOne(AppointmentEntity, { where: { id: appointmentId, providerId } });

      if (!appointment) {
        throw new NotFoundException('Appointment not found');
      }

      if (appointment.status === 'CANCELLED') {
        throw new ConflictException('The appointment is already cancelled');
      }

      if (appointment.startsAt.getTime() <= Date.now()) {
        throw new ConflictException('The appointment has already started');
      }

      await cancelAppointment(manager, appointment, actorId);
    });
  }
}
