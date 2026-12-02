import { Injectable } from '@nestjs/common';
import { DATE_PATTERN, PendingActionPreview, TIME_OF_DAY_PATTERN, toMinutes, weekdayOf } from '@app/shared/types';
import { ClientScheduleService } from '../../scheduling/client/client-schedule.service';
import { AssistantTool, ToolContext, ToolInputError } from '../assistant.types';
import { looksLikeId } from '../label-mapper';
import { PendingActionStore } from '../pending-action.store';
import { PendingActionData } from '../pending-action.types';

const HEBREW_WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function hebrewWeekday(date: string): string {
  return HEBREW_WEEKDAYS[weekdayOf(date)];
}

/**
 * The Client's READ tools (phase A1). Each one calls the existing Client service with the logged-in
 * user's id, so every rule (own Provider, allowed types, open dates, lead time) stays where it is.
 * Results are compact and use labels instead of names and ids (see LabelMapper).
 *
 * The two WRITE tools (phase A2) never write: they run the same checks as the real endpoint
 * (`previewBooking` / `previewCancel`), store a pending action and return its preview. The write
 * happens only when the user confirms it (AssistantActionsService).
 */
@Injectable()
export class ClientAssistantTools {
  constructor(
    private readonly schedule: ClientScheduleService,
    private readonly pending: PendingActionStore,
  ) {}

  tools(): AssistantTool[] {
    return [
      this.getFreeTimes(),
      this.listMeetingTypes(),
      this.listMyAppointments(),
      this.proposeBooking(),
      this.proposeCancel(),
    ];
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

  private proposeBooking(): AssistantTool {
    return {
      definition: {
        name: 'propose_booking',
        description:
          'Propose booking one appointment for the logged-in client. This does NOT book anything: the server checks the proposal ' +
          '(open date, allowed meeting type, free start time) and stores it, and the client must press the confirm button. ' +
          'Returns a preview with actionId. Never tell the client the appointment is booked. ' +
          'meetingType is the label from list_meeting_types; date and start must come from get_free_times results.',
        input_schema: {
          type: 'object',
          properties: {
            meetingType: { type: 'string', description: 'Label of the meeting type, from list_meeting_types' },
            date: { type: 'string', pattern: DATE_PATTERN.source, description: 'Date, YYYY-MM-DD' },
            start: { type: 'string', pattern: TIME_OF_DAY_PATTERN.source, description: 'Start time, HH:MM' },
          },
          required: ['meetingType', 'date', 'start'],
          additionalProperties: false,
        },
      },
      run: async (input, context) => {
        const asked = input['meetingType'] as string;
        // A label this request issued, or (an id the server accepts as is: the service still checks it is allowed).
        const meetingTypeId = context.labels.resolve('meetingType', asked) ?? (looksLikeId(asked) ? asked : null);

        if (!meetingTypeId) {
          throw new ToolInputError(`Unknown meeting type "${asked}". Call list_meeting_types and use one of its labels.`);
        }

        const date = input['date'] as string;
        const start = input['start'] as string;
        // Same checks as the real booking; throws the same errors, writes nothing.
        const checked = await this.schedule.previewBooking(context.userId, { meetingTypeId, date, start });

        return this.propose(context, { kind: 'booking', meetingTypeId, date, start }, {
          kind: 'booking',
          date: checked.date,
          start: checked.start,
          meetingType: checked.meetingType.name,
          otherDetails: {
            weekday: hebrewWeekday(checked.date),
            end: checked.end,
            lengthMinutes: checked.meetingType.lengthMinutes,
          },
        });
      },
    };
  }

  private proposeCancel(): AssistantTool {
    return {
      definition: {
        name: 'propose_cancel',
        description:
          "Propose cancelling one of the logged-in client's own appointments. This does NOT cancel anything: the server checks the " +
          'proposal (it is the client\'s own, still booked, not started, outside the cancellation window) and stores it, and the client ' +
          'must press the confirm button. Returns a preview with actionId. Never tell the client the appointment is cancelled. ' +
          'appointment is the label from list_my_appointments (for example "תור 1"); call list_my_appointments first.',
        input_schema: {
          type: 'object',
          properties: {
            appointment: { type: 'string', description: 'Label of the appointment, from list_my_appointments' },
          },
          required: ['appointment'],
          additionalProperties: false,
        },
      },
      run: async (input, context) => {
        const asked = input['appointment'] as string;
        // Labels only: the model never supplies a real appointment id.
        const appointmentId = context.labels.resolve('appointment', asked);

        if (!appointmentId) {
          throw new ToolInputError(`Unknown appointment "${asked}". Call list_my_appointments and use one of its labels.`);
        }

        // Same checks as the real cancel; throws the same errors, writes nothing.
        const checked = await this.schedule.previewCancel(context.userId, appointmentId);

        return this.propose(context, { kind: 'cancel', appointmentId }, {
          kind: 'cancel',
          date: checked.date,
          start: checked.start,
          meetingType: checked.meetingType.name,
          otherDetails: {
            weekday: hebrewWeekday(checked.date),
            end: checked.end,
            lengthMinutes: toMinutes(checked.end) - toMinutes(checked.start),
          },
        });
      },
    };
  }

  /** Stores the pending action (once per identical proposal in this request) and answers the model with the preview. */
  private propose(
    context: ToolContext,
    data: PendingActionData,
    preview: Omit<PendingActionPreview, 'actionId'>,
  ): Record<string, unknown> {
    const same = context.proposals.find(
      (known) => known.kind === preview.kind && known.date === preview.date && known.start === preview.start,
    );
    const stored = same ?? this.pending.create(context.userId, data, preview).preview;

    if (!same) {
      context.proposals.push(stored);
    }

    return {
      ...stored,
      status: 'awaiting_user_confirmation',
      note: 'Nothing has been done yet. The client must press the confirm button; tell them so, and do not say it is done.',
    };
  }
}
