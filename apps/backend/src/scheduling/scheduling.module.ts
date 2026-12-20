import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProviderSettingsModule } from '../provider-settings/provider-settings.module';
import { AppointmentsController } from './appointments/appointments.controller';
import { AppointmentsService } from './appointments/appointments.service';
import { DeactivationSummaryController } from './deactivation-summary/deactivation-summary.controller';
import { DeactivationSummaryService } from './deactivation-summary/deactivation-summary.service';
import { AvailabilityController } from './availability/availability.controller';
import { AvailabilityService } from './availability/availability.service';
import { ClientMeetingTypesController } from './client/client-meeting-types.controller';
import { ClientMeetingTypesService } from './client/client-meeting-types.service';
import { ClientScheduleController } from './client/client-schedule.controller';
import { ClientScheduleService } from './client/client-schedule.service';
import { AppointmentEntity } from './entities/appointment.entity';
import { AppointmentEventEntity } from './entities/appointment-event.entity';
import { ClientMeetingTypeEntity } from './entities/client-meeting-type.entity';
import { NotificationEntity } from './entities/notification.entity';
import { ExtraWindowEntity } from './entities/extra-window.entity';
import { MeetingTypeEntity } from './entities/meeting-type.entity';
import { RecurringAppointmentEntity } from './entities/recurring-appointment.entity';
import { WeeklyWindowEntity } from './entities/weekly-window.entity';
import { NotificationsController } from './notifications/notifications.controller';
import { NotificationsService } from './notifications/notifications.service';
import { RecurringAppointmentsController } from './recurring/recurring-appointments.controller';
import { RecurringAppointmentsService } from './recurring/recurring-appointments.service';
import { ScheduleSettingsController } from './schedule-settings.controller';
import { ScheduleSettingsService } from './schedule-settings.service';

/** Scheduling (ADR-0009, Epic 4): appointment settings and availability. */
@Module({
  imports: [
    // Registers the entities (autoLoadEntities); the service works through the DataSource's
    // EntityManager, so it can lock and use transactions.
    TypeOrmModule.forFeature([
      MeetingTypeEntity,
      WeeklyWindowEntity,
      ClientMeetingTypeEntity,
      ExtraWindowEntity,
      AppointmentEntity,
      AppointmentEventEntity,
      RecurringAppointmentEntity,
      NotificationEntity,
    ]),
    ProviderSettingsModule,
  ],
  controllers: [
    ScheduleSettingsController,
    AvailabilityController,
    RecurringAppointmentsController,
    AppointmentsController,
    ClientScheduleController,
    ClientMeetingTypesController,
    NotificationsController,
    DeactivationSummaryController,
  ],
  providers: [ScheduleSettingsService, AvailabilityService, RecurringAppointmentsService, AppointmentsService, ClientScheduleService, ClientMeetingTypesService, NotificationsService, DeactivationSummaryService],
  exports: [ScheduleSettingsService, ClientScheduleService, AvailabilityService, RecurringAppointmentsService, AppointmentsService],
})
export class SchedulingModule {}
