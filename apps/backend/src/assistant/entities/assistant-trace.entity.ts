import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { TraceLabel, TraceMessage, TraceRound } from '../assistant-trace.types';

/**
 * One row per chat request: the turns the user sent, every model round with its tool calls, the final
 * reply, and what each label stood for. It holds real names (the user's own data, in the same database),
 * so it is read only by the owner, through the report script. No foreign key to users: a row outlives its user.
 */
@Entity({ name: 'assistant_traces' })
@Index('UQ_assistant_traces_request_id', ['requestId'], { unique: true })
@Index('IDX_assistant_traces_conversation_id', ['conversationId'])
@Index('IDX_assistant_traces_created_at', ['createdAt'])
export class AssistantTraceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'request_id', type: 'uuid' })
  requestId!: string;

  /** The browser's id for one chat (it changes on "שיחה חדשה"). Null when the request did not send one. */
  @Column({ name: 'conversation_id', type: 'uuid', nullable: true })
  conversationId!: string | null;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 16 })
  role!: string;

  /** `ok`, or why the request failed (the same words as the request's row in `assistant_events`). */
  @Column({ type: 'varchar', length: 32 })
  outcome!: string;

  /** SHA-256 of the system prompt, to tell which version of the prompt a request ran with. */
  @Column({ name: 'prompt_hash', type: 'varchar', length: 64 })
  promptHash!: string;

  @Column({ type: 'jsonb' })
  messages!: TraceMessage[];

  @Column({ type: 'jsonb' })
  rounds!: TraceRound[];

  /** The final text the browser got. Null when the request failed. */
  @Column({ type: 'text', nullable: true })
  reply!: string | null;

  /** Label -> what it stood for, for example `"לקוח 3": { kind: 'client', id, name }`. */
  @Column({ type: 'jsonb' })
  labels!: Record<string, TraceLabel>;

  @Column({ name: 'input_tokens', type: 'integer' })
  inputTokens!: number;

  @Column({ name: 'output_tokens', type: 'integer' })
  outputTokens!: number;

  @Column({ name: 'duration_ms', type: 'integer' })
  durationMs!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
