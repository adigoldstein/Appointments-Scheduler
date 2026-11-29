import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ADR-0009, Epic 4 step 6b: the append-only log of what happened to an appointment (booked,
 * cancelled). Appointments booked before this migration have no BOOKED event.
 */
export class AddAppointmentEvents1779900000000 implements MigrationInterface {
  name = 'AddAppointmentEvents1779900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "appointment_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "appointment_id" uuid NOT NULL,
        "provider_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "actor_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_appointment_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_appointment_events_kind" CHECK ("kind" IN ('BOOKED', 'CANCELLED')),
        CONSTRAINT "FK_appointment_events_appointment_id" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_appointment_events_provider_id" FOREIGN KEY ("provider_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_appointment_events_appointment_id" ON "appointment_events" ("appointment_id")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_appointment_events_appointment_id"');
    await queryRunner.query('DROP TABLE "appointment_events"');
  }
}
