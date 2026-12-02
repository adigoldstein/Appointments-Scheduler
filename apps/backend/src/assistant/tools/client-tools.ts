import { Injectable } from '@nestjs/common';
import { DATE_PATTERN, weekdayOf } from '@app/shared/types';
import { ClientScheduleService } from '../../scheduling/client/client-schedule.service';
import { AssistantTool, ToolInputError } from '../assistant.types';
import { looksLikeId } from '../label-mapper';

const HEBREW_WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function hebrewWeekday(date: string): string {
  return HEBREW_WEEKDAYS[weekdayOf(date)];
}

/**
 * The Client's READ tools (phase A1). Each one calls the existing Client service with the logged-in
 * user's id, so every rule (own Provider, allowed types, open dates, lead time) stays where it is.
 * Results are compact and use labels instead of names and ids (see LabelMapper).
 */
@Injectable()
export class ClientAssistantTools {
  constructor(private readonly schedule: ClientScheduleService) {}

  tools(): AssistantTool[] {
    return [this.getFreeTimes(), this.listMeetingTypes(), this.listMyAppointments()];
  }

  private getFreeTimes(): AssistantTool {
    return {
      definition: {
        name: 'get_free_times',
        description:
          "Free start times for one meeting type, per date, in the logged-in client's own provider's schedule. " +
          'Only open dates and times the client may book are returned. Dates are YYYY-MM-DD (Israel time), times HH:MM. ' +
          'meetingType is the label from list_meeting_types (for example "סוג פגישה 1"); call list_meeting_types first.',
        input_schema: {
          type: 'object',
          properties: {
            from: { type: 'string', pattern: DATE_PATTERN.source, description: 'First date, YYYY-MM-DD' },
            to: { type: 'string', pattern: DATE_PATTERN.source, description: 'Last date, YYYY-MM-DD' },
            meetingType: { type: 'string', description: 'Label of the meeting type, from list_meeting_types' },
          },
          required: ['from', 'to', 'meetingType'],
          additionalProperties: false,
        },
      },
      run: async (input, { userId, labels }) => {
        const asked = input['meetingType'] as string;
        // A label this request issued, or (an id the server accepts as is: the service still checks it is allowed).
        const meetingTypeId = labels.resolve('meetingType', asked) ?? (looksLikeId(asked) ? asked : null);

        if (!meetingTypeId) {
          throw new ToolInputError(`Unknown meeting type "${asked}". Call list_meeting_types and use one of its labels.`);
        }

        const days = await this.schedule.freeTimes(userId, {
          from: input['from'] as string,
          to: input['to'] as string,
          meetingTypeId,
        });

        return {
          days: days
            .filter((day) => day.starts.length > 0)
            .map((day) => ({ date: day.date, weekday: hebrewWeekday(day.date), starts: day.starts })),
        };
      },
    };
  }

  private listMeetingTypes(): AssistantTool {
    return {
      definition: {
        name: 'list_meeting_types',
        description: 'The meeting types the logged-in client may book, each with a label to use in other tools and its length in minutes.',
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
      },
      run: async (_input, { userId, labels }) => {
        const types = await this.schedule.meetingTypes(userId);

        return {
          meetingTypes: types.map((type) => ({
            label: labels.labelFor('meetingType', type.id),
            name: type.name,
            lengthMinutes: type.lengthMinutes,
          })),
        };
      },
    };
  }

  private listMyAppointments(): AssistantTool {
    return {
      definition: {
        name: 'list_my_appointments',
        description:
          "The logged-in client's own booked appointments. scope 'upcoming' (oldest first) or 'past' (newest first). Dates are YYYY-MM-DD, times HH:MM.",
        input_schema: {
          type: 'object',
          properties: {
            scope: { type: 'string', enum: ['upcoming', 'past'], description: 'upcoming or past' },
          },
          required: ['scope'],
          additionalProperties: false,
        },
      },
      run: async (input, { userId, labels }) => {
        const rows = await this.schedule.appointments(userId, input['scope'] as 'upcoming' | 'past');

        return {
          appointments: rows.map((row) => ({
            label: labels.labelFor('appointment', row.id),
            client: labels.clientLabel(row.client.id, row.client.name),
            date: row.date,
            weekday: hebrewWeekday(row.date),
            start: row.start,
            end: row.end,
            meetingType: row.meetingType.name,
          })),
        };
      },
    };
  }
}
