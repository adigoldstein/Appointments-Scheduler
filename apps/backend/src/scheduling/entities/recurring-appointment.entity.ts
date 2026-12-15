import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../auth/entities/user.entity';
import { MeetingTypeEntity } from './meeting-type.entity';

/**
 * A recurring rule (ADR-0009): "this Client, every <weekday> at <time>, this meeting type". The
 * `BOOKED` appointment rows it produces point back to it (`appointments.recurring_appointment_id`).
 */
@Entity({ name: 'recurring_appointments' })
@Index('IDX_recurring_appointments_provider_id', ['providerId'])
@Check('CHK_recurring_appointments_weekday', '"weekday" BETWEEN 0 AND 6')
@Check('CHK_recurring_appointments_dates', '"end_date" IS NULL OR "end_date" >= "start_date"')
export class RecurringAppointmentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'provider_id', type: 'uuid' })
  providerId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'provider_id', foreignKeyConstraintName: 'FK_recurring_appointments_provider_id' })
  provider!: User;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'client_id', foreignKeyConstraintName: 'FK_recurring_appointments_client_id' })
  client!: User;

  @Column({ name: 'meeting_type_id', type: 'uuid' })
  meetingTypeId!: string;

  /** NO ACTION: a meeting type used by a rule can't be deleted (it's archived instead). */
  @ManyToOne(() => MeetingTypeEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'meeting_type_id',
    foreignKeyConstraintName: 'FK_recurring_appointments_meeting_type_id',
  })
  meetingType!: MeetingTypeEntity;

  /** 0 = Sunday … 6 = Saturday. */
  @Column({ type: 'smallint' })
  weekday!: number;

  /** Postgres `time`, read back as `HH:MM:SS`. */
  @Column({ name: 'start_time', type: 'time' })
  startTime!: string;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: string | null;

  /** Who created the rule (the real actor); its appointments are booked in this name. */
  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
