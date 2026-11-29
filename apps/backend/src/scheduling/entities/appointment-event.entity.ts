import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { AppointmentEventKind } from '@app/shared/types';
import { User } from '../../auth/entities/user.entity';
import { AppointmentEntity } from './appointment.entity';

/**
 * One thing that happened to an appointment (ADR-0009): booked, or cancelled. An append-only log:
 * rows are only ever inserted, never updated or deleted (they go only when the appointment or its
 * Provider is deleted). `actor_id` is the real actor (ADR-0004), with no foreign key, like
 * `appointments.created_by`, so the log outlives the actor's account.
 */
@Entity({ name: 'appointment_events' })
@Index('IDX_appointment_events_appointment_id', ['appointmentId'])
@Check('CHK_appointment_events_kind', `"kind" IN ('BOOKED', 'CANCELLED')`)
export class AppointmentEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'appointment_id', type: 'uuid' })
  appointmentId: string;

  @ManyToOne(() => AppointmentEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'appointment_id', foreignKeyConstraintName: 'FK_appointment_events_appointment_id' })
  appointment: AppointmentEntity;

  @Column({ name: 'provider_id', type: 'uuid' })
  providerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'provider_id', foreignKeyConstraintName: 'FK_appointment_events_provider_id' })
  provider: User;

  @Column({ type: 'varchar', length: 16 })
  kind: AppointmentEventKind;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
