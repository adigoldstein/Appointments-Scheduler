import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Epic 7 step 7a: in-app notifications, written in the same transaction as the appointment event.
 * No backfill. `appointment_id` cascades (a notification about a deleted appointment is
 * meaningless, and SET NULL would break the "about something" check); `recurring_appointment_id`
 * is SET NULL because removing a series is itself a notification, which keeps its `series` copy.
 */
export class AddNotifications1779910000000 implements MigrationInterface {
  name = 'AddNotifications1779910000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "recipient_id" uuid NOT NULL,
        "appointment_id" uuid,
        "recurring_appointment_id" uuid,
        "series" jsonb,
        "kind" character varying(16) NOT NULL,
        "actor_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "read_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_notifications_kind" CHECK ("kind" IN ('BOOKED', 'CANCELLED', 'CHANGED')),
        CONSTRAINT "CHK_notifications_subject" CHECK ("appointment_id" IS NOT NULL OR "recurring_appointment_id" IS NOT NULL OR "series" IS NOT NULL),
        CONSTRAINT "FK_notifications_recipient_id" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_notifications_appointment_id" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_notifications_recurring_appointment_id" FOREIGN KEY ("recurring_appointment_id") REFERENCES "recurring_appointments"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_notifications_recipient_read_created" ON "notifications" ("recipient_id", "read_at", "created_at")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_notifications_recipient_read_created"');
    await queryRunner.query('DROP TABLE "notifications"');
  }
}
