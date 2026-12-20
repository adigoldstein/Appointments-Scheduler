import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, MoreThan } from 'typeorm';
import { Role, type DeactivationSummary } from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { AuthenticatedUserPayload } from '../../auth/interfaces';
import { israelNow } from '../availability/israel-time';
import { AppointmentEntity } from '../entities/appointment.entity';
import { RecurringAppointmentEntity } from '../entities/recurring-appointment.entity';

/**
 * The counts behind the "deactivate" dialog (ADR-0003: deactivating leaves appointments and
 * series as they are). Asked by whoever may deactivate the target, with the same reach: an Admin
 * for a Provider, a Provider for one of their own Clients. Anything else is "not found", the same
 * answer as a user that doesn't exist (tenant isolation). Only counts leave the schedule, never
 * a row, so an Admin learns nothing about who booked what (ADR-0010).
 */
@Injectable()
export class DeactivationSummaryService {
  constructor(private readonly dataSource: DataSource) {}

  async summarize(actor: AuthenticatedUserPayload, userId: string): Promise<DeactivationSummary> {
    const manager = this.dataSource.manager;
    const target = await manager.findOne(User, { where: { id: userId } });

    if (!target || !this.mayAsk(actor, target)) {
      throw new NotFoundException('User not found');
    }

    // A Client's own appointments and series, or everything of a Provider's.
    const owner = target.role === Role.PROVIDER ? { providerId: target.id } : { clientId: target.id };
    const { today } = israelNow();

    const futureAppointments = await manager.count(AppointmentEntity, {
      where: { ...owner, status: 'BOOKED', startsAt: MoreThan(new Date()) },
    });
    const openSeries = await manager
      .createQueryBuilder(RecurringAppointmentEntity, 'rule')
      .where(target.role === Role.PROVIDER ? 'rule.providerId = :id' : 'rule.clientId = :id', { id: target.id })
      .andWhere('(rule.endDate IS NULL OR rule.endDate >= :today)', { today })
      .getCount();

    return { futureAppointments, openSeries };
  }

  private mayAsk(actor: AuthenticatedUserPayload, target: User): boolean {
    if (actor.userId === target.id) {
      return false;
    }

    if (actor.role === Role.ADMIN) {
      return target.role === Role.PROVIDER;
    }

    return actor.role === Role.PROVIDER && target.role === Role.CLIENT && target.providerId === actor.userId;
  }
}
