import { Injectable } from '@nestjs/common';
import { DATE_PATTERN, Role, TIME_OF_DAY_PATTERN, toMinutes } from '@app/shared/types';
import { AuthService } from '../../auth/auth.service';
import { AppointmentsService } from '../../scheduling/appointments/appointments.service';
import { AvailabilityService } from '../../scheduling/availability/availability.service';
import { CreateRecurringAppointmentDto } from '../../scheduling/dto/create-recurring-appointment.dto';
import { RecurringAppointmentsService } from '../../scheduling/recurring/recurring-appointments.service';
import { ScheduleSettingsService } from '../../scheduling/schedule-settings.service';
import { AssistantTool, ToolContext, ToolInputError } from '../assistant.types';
import { LabelKind } from '../label-mapper';
import { PendingActionStore } from '../pending-action.store';
import { hebrewWeekday, shortDate } from './client-tools';
import { proposeAction } from './propose';

/**
 * The Provider's tools: reads (phase B1) and proposals (phase B2). Each one calls an existing service
 * with the logged-in Provider's id. A proposal checks the request with the real service and stores it;
 * the write happens only when the Provider confirms it.
 */
@Injectable()
export class ProviderAssistantTools {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly recurring: RecurringAppointmentsService,
    private readonly settings: ScheduleSettingsService,
    private readonly auth: AuthService,
    private readonly appointments: AppointmentsService,
    private readonly pending: PendingActionStore,
  ) {}

  /** The Provider's active clients (real ids and display names). The caller decides what may be shown, and to whom. */
  async activeClients(userId: string): Promise<Array<{ id: string; name: string }>> {
    const page = await this.auth.listUsers({ status: 'active', limit: 50 }, { userId, role: Role.PROVIDER });

    return page.items.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }));
  }

  tools(): AssistantTool[] {
    return [
      this.getWeek(),
      this.listMeetingTypes(),
      this.findGaps(),
      this.listClients(),
      this.listSeries(),
      this.previewSeries(),
      this.proposeBooking(),
      this.proposeCancel(),
    ];
  }

  private getWeek(): AssistantTool {
    return {
      definition: {
        name: 'get_week',
        description:
          "The Provider's own schedule for a date range: per date, whether clients can book it, the working windows, and the appointments " +
          'with client labels (never names). Dates are YYYY-MM-DD (Israel time), times HH:MM.',
        input_schema: {
          type: 'object',
          properties: {
            from: { type: 'string', pattern: DATE_PATTERN.source, description: 'First date, YYYY-MM-DD' },
            to: { type: 'string', pattern: DATE_PATTERN.source, description: 'Last date, YYYY-MM-DD' },
          },
          required: ['from', 'to'],
          additionalProperties: false,
        },
      },
      run: async (input, { userId, labels }) => {
        const days = await this.availability.days(userId, {
          from: String(input['from']),
          to: String(input['to']),
        });

        return {
          days: days.map((day) => ({
            date: day.date,
            weekday: hebrewWeekday(day.date),
            open: day.open,
            windows: day.windows.map((window) => ({ start: window.start, end: window.end, extra: window.extra })),
            appointments: day.appointments.map((appointment) => ({
              label: labels.appointmentLabel(
                appointment.id,
                `${labels.clientLabel(appointment.client.id, appointment.client.name)}, ${appointment.meetingType.name}, ${hebrewWeekday(day.date)} ${shortDate(day.date)} ${appointment.start}`,
              ),
              client: labels.clientLabel(appointment.client.id, appointment.client.name),
              meetingType: appointment.meetingType.name,
              start: appointment.start,
              end: appointment.end,
              series: appointment.recurringRuleId !== null,
            })),
          })),
        };
      },
    };
  }

  private listMeetingTypes(): AssistantTool {
    return {
      definition: {
        name: 'list_meeting_types',
        description:
          "The Provider's meeting types, with a label and the length in minutes. Call this first: find_gaps and preview_series take the label.",
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
      },
      run: async (_input, { userId, labels }) => {
        const settings = await this.settings.getSettings(userId);

        return {
          meetingTypes: settings.meetingTypes.map((type) => ({
            label: labels.meetingTypeLabel(type.id, type.name),
            name: type.name,
            lengthMinutes: type.lengthMinutes,
          })),
        };
      },
    };
  }

  private findGaps(): AssistantTool {
    return {
      definition: {
        name: 'find_gaps',
        description:
          'Free start times on open dates for one meeting type, in the Provider\'s own schedule. ' +
          'meetingType is the label from list_meeting_types. Dates are YYYY-MM-DD, times HH:MM.',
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
        const meetingTypeId = resolveLabel(labels, 'meetingType', input['meetingType']);
        const days = await this.availability.freeTimes(userId, {
          from: String(input['from']),
          to: String(input['to']),
          meetingTypeId,
        });

        return { days: days.map((day) => ({ date: day.date, weekday: hebrewWeekday(day.date), starts: day.starts })) };
      },
    };
  }

  private listClients(): AssistantTool {
    return {
      definition: {
        name: 'list_clients',
        description: "The Provider's active clients, as labels. Names are not sent; use the label to refer to a client.",
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
      },
      run: async (_input, context) => {
        const clients = await this.activeClients(context.userId);

        return {
          clients: clients.map((client) => ({ label: context.labels.clientLabel(client.id, client.name) })),
        };
      },
    };
  }

  private listSeries(): AssistantTool {
    return {
      definition: {
        name: 'list_series',
        description: "The Provider's recurring rules (series): client label, meeting type, weekday (0 = Sunday), start time and dates.",
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
      },
      run: async (_input, { userId, labels }) => {
        const rules = await this.recurring.list(userId);

        return {
          series: rules.map((rule) => ({
            label: labels.labelFor('appointment', rule.id),
            client: labels.clientLabel(rule.client.id, rule.client.name),
            meetingType: rule.meetingType.name,
            weekday: rule.weekday,
            startTime: rule.startTime,
            startDate: rule.startDate,
            endDate: rule.endDate,
          })),
        };
      },
    };
  }

  private previewSeries(): AssistantTool {
    return {
      definition: {
        name: 'preview_series',
        description:
          'What a new series would book, date by date. Nothing is saved, and this tool does not create the series. ' +
          'client is a label from list_clients, meetingType a label from list_meeting_types. weekday: 0 = Sunday … 6 = Saturday.',
        input_schema: {
          type: 'object',
          properties: {
            client: { type: 'string', description: 'Label of the client, from list_clients' },
            meetingType: { type: 'string', description: 'Label of the meeting type, from list_meeting_types' },
            weekday: { type: 'integer', description: '0 = Sunday … 6 = Saturday' },
            startTime: { type: 'string', pattern: TIME_OF_DAY_PATTERN.source, description: 'Start time, HH:MM' },
            startDate: { type: 'string', pattern: DATE_PATTERN.source, description: 'First date, YYYY-MM-DD' },
            endDate: { type: 'string', pattern: DATE_PATTERN.source, description: 'Last date, YYYY-MM-DD (optional)' },
          },
          required: ['client', 'meetingType', 'weekday', 'startTime', 'startDate'],
          additionalProperties: false,
        },
      },
      run: async (input, { userId, labels }) => {
        const dto: CreateRecurringAppointmentDto = {
          clientId: resolveLabel(labels, 'client', input['client']),
          meetingTypeId: resolveLabel(labels, 'meetingType', input['meetingType']),
          weekday: Number(input['weekday']),
          startTime: String(input['startTime']),
          startDate: String(input['startDate']),
          endDate: input['endDate'] === undefined ? undefined : String(input['endDate']),
        };
        const preview = await this.recurring.preview(userId, dto);

        return { dates: preview.dates };
      },
    };
  }

  private proposeBooking(): AssistantTool {
    return {
      definition: {
        name: 'propose_booking',
        description:
          "Propose booking one appointment with one of the Provider's clients. This does NOT book anything: the server checks the proposal " +
          '(real date, allowed meeting type, free start, no clash with a recurring series) and stores it, and the Provider must press the ' +
          'confirm button. Returns a preview with actionId. Never tell the Provider the appointment is booked. ' +
          'client is the label from list_clients, meetingType the label from list_meeting_types; date and start must come from find_gaps results.',
        input_schema: {
          type: 'object',
          properties: {
            client: { type: 'string', description: 'Label of the client, from list_clients' },
            meetingType: { type: 'string', description: 'Label of the meeting type, from list_meeting_types' },
            date: { type: 'string', pattern: DATE_PATTERN.source, description: 'Date, YYYY-MM-DD' },
            start: { type: 'string', pattern: TIME_OF_DAY_PATTERN.source, description: 'Start time, HH:MM' },
          },
          required: ['client', 'meetingType', 'date', 'start'],
          additionalProperties: false,
        },
      },
      run: async (input, context) => {
        const clientId = resolveLabel(context.labels, 'client', input['client']);
        const meetingTypeId = resolveLabel(context.labels, 'meetingType', input['meetingType']);
        const date = String(input['date']);
        const start = String(input['start']);
        // Same checks as the real booking; throws the same errors, writes nothing.
        const checked = await this.appointments.previewCreate(context.userId, { clientId, meetingTypeId, date, start });

        return proposeAction(this.pending, context, { kind: 'provider-booking', clientId, meetingTypeId, date, start }, {
          kind: 'booking',
          date: checked.date,
          start: checked.start,
          meetingType: checked.meetingType.name,
          client: context.labels.clientLabel(checked.client.id, checked.client.name),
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
          "Propose cancelling one of the Provider's appointments. This does NOT cancel anything: the server checks the proposal " +
          "(the Provider's own, still booked, not started) and stores it, and the Provider must press the confirm button. " +
          'Returns a preview with actionId. Never tell the Provider the appointment is cancelled. ' +
          'appointment is the label from get_week (for example "תור 1"); call get_week first.',
        input_schema: {
          type: 'object',
          properties: {
            appointment: { type: 'string', description: 'Label of the appointment, from get_week' },
          },
          required: ['appointment'],
          additionalProperties: false,
        },
      },
      run: async (input, context) => {
        const appointmentId = resolveLabel(context.labels, 'appointment', input['appointment']);
        // Same checks as the real cancel; throws the same errors, writes nothing.
        const checked = await this.appointments.previewCancel(context.userId, appointmentId);

        return proposeAction(this.pending, context, { kind: 'provider-cancel', appointmentId }, {
          kind: 'cancel',
          date: checked.date,
          start: checked.start,
          meetingType: checked.meetingType.name,
          client: context.labels.clientLabel(checked.client.id, checked.client.name),
          otherDetails: {
            weekday: hebrewWeekday(checked.date),
            end: checked.end,
            lengthMinutes: toMinutes(checked.end) - toMinutes(checked.start),
          },
        });
      },
    };
  }
}

/** The label the model sent back, converted to the real id. A label this request never issued is refused. */
function resolveLabel(labels: ToolContext['labels'], kind: LabelKind, label: unknown): string {
  const id = typeof label === 'string' ? labels.resolve(kind, label) : null;

  if (!id) {
    throw new ToolInputError(`Unknown ${kind} label. Call the list tool first.`);
  }

  return id;
}
