import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ADR-0009, Epic 4 step 6a: recurring rules, and the link from an appointment back to the rule
 * that booked it (null for a one-off booking).
 */
export class AddRecurringAppointments1779890000000 implements MigrationInterface {
  name = 'AddRecurringAppointments1779890000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "recurring_appointments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "provider_id" uuid NOT NULL,
        "client_id" uuid NOT NULL,
        "meeting_type_id" uuid NOT NULL,
        "weekday" smallint NOT NULL,
        "start_time" time NOT NULL,
        "start_date" date NOT NULL,
        "end_date" date NULL,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_recurring_appointments_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_recurring_appointments_weekday" CHECK ("weekday" BETWEEN 0 AND 6),
        CONSTRAINT "CHK_recurring_appointments_dates" CHECK ("end_date" IS NULL OR "end_date" >= "start_date"),
        CONSTRAINT "FK_recurring_appointments_provider_id" FOREIGN KEY ("provider_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_recurring_appointments_client_id" FOREIGN KEY ("client_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_recurring_appointments_meeting_type_id" FOREIGN KEY ("meeting_type_id") REFERENCES "meeting_types"("id") ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_recurring_appointments_provider_id" ON "recurring_appointments" ("provider_id")',
    );

    await queryRunner.query('ALTER TABLE "appointments" ADD "recurring_appointment_id" uuid NULL');
    await queryRunner.query(
      'ALTER TABLE "appointments" ADD CONSTRAINT "FK_appointments_recurring_appointment_id" FOREIGN KEY ("recurring_appointment_id") REFERENCES "recurring_appointments"("id") ON DELETE SET NULL',
    );
    await queryRunner.query(
      'CREATE INDEX "IDX_appointments_recurring_appointment_id" ON "appointments" ("recurring_appointment_id")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_appointments_recurring_appointment_id"');
    await queryRunner.query(
      'ALTER TABLE "appointments" DROP CONSTRAINT "FK_appointments_recurring_appointment_id"',
    );
    await queryRunner.query('ALTER TABLE "appointments" DROP COLUMN "recurring_appointment_id"');
    await queryRunner.query('DROP TABLE "recurring_appointments"');
  }
}
