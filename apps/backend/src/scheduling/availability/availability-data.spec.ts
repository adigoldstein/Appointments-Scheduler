import type { AppointmentEntity } from '../entities/appointment.entity';
import { toScheduleAppointment } from './availability-data';
import type { LocalBooking } from './availability.types';

/** The fields the mapper reads; the rest of the entity is not needed here. */
function booking(recurringAppointmentId: string | null): LocalBooking {
  const appointment = {
    id: 'appt-1',
    clientId: 'client-1',
    meetingTypeId: 'type-1',
    recurringAppointmentId,
    client: { firstName: 'דנה', lastName: 'לוי' },
    meetingType: { name: 'פגישה של 60 דקות' },
  } as unknown as AppointmentEntity;

  return { appointment, date: '2026-12-03', range: { start: 9 * 60, end: 10 * 60 } };
}

describe('toScheduleAppointment', () => {
  it('carries the recurring rule id of a series appointment', () => {
    const result = toScheduleAppointment(booking('rule-7'));

    expect(result.recurringRuleId).toBe('rule-7');
  });

  it('returns null for a one-off appointment', () => {
    const result = toScheduleAppointment(booking(null));

    expect(result.recurringRuleId).toBeNull();
  });

  it('keeps the existing fields of the appointment', () => {
    const result = toScheduleAppointment(booking(null));

    expect(result).toEqual({
      id: 'appt-1',
      date: '2026-12-03',
      start: '09:00',
      end: '10:00',
      client: { id: 'client-1', name: 'דנה לוי' },
      meetingType: { id: 'type-1', name: 'פגישה של 60 דקות' },
      recurringRuleId: null,
    });
  });
});
