import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets the assistant's log be read as whole requests: three ids on `assistant_events`, one trace row
 * per chat request (`assistant_traces`) and one rating row per rated reply (`assistant_feedback`).
 * No foreign keys to users, like the log: a row outlives its user.
 */
export class AddAssistantTracesAndFeedback1779930000000 implements MigrationInterface {
  name = 'AddAssistantTracesAndFeedback1779930000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "assistant_events"
        ADD COLUMN "request_id" uuid,
        ADD COLUMN "conversation_id" uuid,
        ADD COLUMN "action_id" uuid
    `);
    await queryRunner.query('CREATE INDEX "IDX_assistant_events_request_id" ON "assistant_events" ("request_id")');
    await queryRunner.query('CREATE INDEX "IDX_assistant_events_action_id" ON "assistant_events" ("action_id")');

    await queryRunner.query(`
      CREATE TABLE "assistant_traces" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "request_id" uuid NOT NULL,
        "conversation_id" uuid,
        "user_id" uuid NOT NULL,
        "role" character varying(16) NOT NULL,
        "outcome" character varying(32) NOT NULL,
        "prompt_hash" character varying(64) NOT NULL,
        "messages" jsonb NOT NULL,
        "rounds" jsonb NOT NULL,
        "reply" text,
        "labels" jsonb NOT NULL,
        "input_tokens" integer NOT NULL,
        "output_tokens" integer NOT NULL,
        "duration_ms" integer NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assistant_traces_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_assistant_traces_request_id" ON "assistant_traces" ("request_id")');
    await queryRunner.query('CREATE INDEX "IDX_assistant_traces_conversation_id" ON "assistant_traces" ("conversation_id")');
    await queryRunner.query('CREATE INDEX "IDX_assistant_traces_created_at" ON "assistant_traces" ("created_at")');

    await queryRunner.query(`
      CREATE TABLE "assistant_feedback" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "request_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "rating" character varying(16) NOT NULL,
        "reason" character varying(32),
        "comment" character varying(500),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assistant_feedback_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_assistant_feedback_request_id" ON "assistant_feedback" ("request_id")');
    await queryRunner.query('CREATE INDEX "IDX_assistant_feedback_rating" ON "assistant_feedback" ("rating")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_assistant_feedback_rating"');
    await queryRunner.query('DROP INDEX "UQ_assistant_feedback_request_id"');
    await queryRunner.query('DROP TABLE "assistant_feedback"');

    await queryRunner.query('DROP INDEX "IDX_assistant_traces_created_at"');
    await queryRunner.query('DROP INDEX "IDX_assistant_traces_conversation_id"');
    await queryRunner.query('DROP INDEX "UQ_assistant_traces_request_id"');
    await queryRunner.query('DROP TABLE "assistant_traces"');

    await queryRunner.query('DROP INDEX "IDX_assistant_events_action_id"');
    await queryRunner.query('DROP INDEX "IDX_assistant_events_request_id"');
    await queryRunner.query(`
      ALTER TABLE "assistant_events"
        DROP COLUMN "action_id",
        DROP COLUMN "conversation_id",
        DROP COLUMN "request_id"
    `);
  }
}
