import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { NotificationKind } from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import type { NotificationSeriesCopy } from '../notifications/notifications.types';
import { AppointmentEntity } from './appointment.entity';
import { RecurringAppointmentEntity } from './recurring-appointment.entity';

/**
 * One thing the recipient should know (Epic 7), written in the same transaction as the
 * appointment event. About one meeting (`appointment_id`) or one series (`recurring_appointment_id`
 * plus a `series` copy). `actor_id` is the real actor, with no foreign key, like the event log.
 */
@Entity({ name: 'notifications' })
@Index('IDX_notifications_recipient_read_created', ['recipientId', 'readAt', 'createdAt'])
@Check('CHK_notifications_kind', `"kind" IN ('BOOKED', 'CANCELLED', 'CHANGED')`)
@Check(
  'CHK_notifications_subject',
  '"appointment_id" IS NOT NULL OR "recurring_appointment_id" IS NOT NULL OR "series" IS NOT NULL',
)
export class NotificationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'recipient_id', type: 'uuid' })
  recipientId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipient_id', foreignKeyConstraintName: 'FK_notifications_recipient_id' })
  recipient!: User;

  @Column({ name: 'appointment_id', type: 'uuid', nullable: true })
  appointmentId!: string | null;

  @ManyToOne(() => AppointmentEntity, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'appointment_id', foreignKeyConstraintName: 'FK_notifications_appointment_id' })
  appointment!: AppointmentEntity | null;

  @Column({ name: 'recurring_appointment_id', type: 'uuid', nullable: true })
  recurringAppointmentId!: string | null;

  @ManyToOne(() => RecurringAppointmentEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'recurring_appointment_id',
    foreignKeyConstraintName: 'FK_notifications_recurring_appointment_id',
  })
  recurringAppointment!: RecurringAppointmentEntity | null;

  /** A copy of the series as it was when written, so it can still be shown after the series is removed. */
  @Column({ type: 'jsonb', nullable: true })
  series!: NotificationSeriesCopy | null;

  @Column({ type: 'varchar', length: 16 })
  kind!: NotificationKind;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt!: Date | null;
}
