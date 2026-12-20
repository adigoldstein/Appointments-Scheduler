import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * The assistant's log (see AssistantEventInput for the fields). No foreign key to users: a log row
 * outlives the user it is about, and it holds no personal text.
 */
@Entity({ name: 'assistant_events' })
@Index('IDX_assistant_events_created_at', ['createdAt'])
@Index('IDX_assistant_events_request_id', ['requestId'])
@Index('IDX_assistant_events_action_id', ['actionId'])
export class AssistantEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The chat request this row belongs to (the same id as its row in `assistant_traces`). Null on rows written before this column existed. */
  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  requestId!: string | null;

  /** The browser's id for one chat. Null when the request did not send one. */
  @Column({ name: 'conversation_id', type: 'uuid', nullable: true })
  conversationId!: string | null;

  /** The pending action a confirm or discard row is about. Null for every other kind. */
  @Column({ name: 'action_id', type: 'uuid', nullable: true })
  actionId!: string | null;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 16 })
  role!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: string;

  @Column({ type: 'varchar', length: 32 })
  outcome!: string;

  @Column({ name: 'tool_name', type: 'varchar', length: 64, nullable: true })
  toolName!: string | null;

  @Column({ name: 'http_status', type: 'integer', nullable: true })
  httpStatus!: number | null;

  @Column({ name: 'error_name', type: 'varchar', length: 64, nullable: true })
  errorName!: string | null;

  @Column({ name: 'stop_reason', type: 'varchar', length: 32, nullable: true })
  stopReason!: string | null;

  /** The block types, comma-separated (for example `thinking,text`). */
  @Column({ name: 'block_types', type: 'varchar', length: 128, nullable: true })
  blockTypes!: string | null;

  @Column({ name: 'tool_calls', type: 'integer', nullable: true })
  toolCalls!: number | null;

  @Column({ name: 'input_tokens', type: 'integer', nullable: true })
  inputTokens!: number | null;

  @Column({ name: 'output_tokens', type: 'integer', nullable: true })
  outputTokens!: number | null;

  @Column({ name: 'duration_ms', type: 'integer', nullable: true })
  durationMs!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
