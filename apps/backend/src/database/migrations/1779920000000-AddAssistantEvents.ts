import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The assistant's log: one row per request, model call, tool call, confirm, discard or refused
 * limit check. No message text is stored. No foreign key to users, so a row outlives its user.
 */
export class AddAssistantEvents1779920000000 implements MigrationInterface {
  name = 'AddAssistantEvents1779920000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "assistant_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "role" character varying(16) NOT NULL,
        "kind" character varying(16) NOT NULL,
        "outcome" character varying(32) NOT NULL,
        "tool_name" character varying(64),
        "http_status" integer,
        "error_name" character varying(64),
        "stop_reason" character varying(32),
        "block_types" character varying(128),
        "tool_calls" integer,
        "input_tokens" integer,
        "output_tokens" integer,
        "duration_ms" integer,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assistant_events_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE INDEX "IDX_assistant_events_created_at" ON "assistant_events" ("created_at")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_assistant_events_created_at"');
    await queryRunner.query('DROP TABLE "assistant_events"');
  }
}
