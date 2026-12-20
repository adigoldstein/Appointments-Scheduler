import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * The user's rating of one assistant reply (`request_id` is the reply's request). One row per request:
 * rating again replaces the row. The comment is the user's own text. No foreign key to users, like the log.
 */
@Entity({ name: 'assistant_feedback' })
@Index('UQ_assistant_feedback_request_id', ['requestId'], { unique: true })
@Index('IDX_assistant_feedback_rating', ['rating'])
export class AssistantFeedbackEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'request_id', type: 'uuid' })
  requestId!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  /** `like` or `dislike`. */
  @Column({ type: 'varchar', length: 16 })
  rating!: string;

  /** One of the reasons offered with a dislike, or null. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  reason!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  comment!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
