import type { ScheduleAppointment } from '@app/shared/types';

/** A drag that moves a booked appointment to another free start; the page asks the Provider first. */
export interface AppointmentMove {
  appointment: ScheduleAppointment;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`. */
  start: string;
}

/** The rectangle shown while dragging: the range being created, or where the moved block would land. */
export interface DragPreview {
  date: string;
  startMinutes: number;
  endMinutes: number;
  /** False = the time can't be used; the rectangle is drawn as refused. */
  valid: boolean;
  /** The moved appointment's client, shown inside the rectangle; empty for a new range. */
  label: string;
}

/** What is being dragged, from the press until release. */
export type GridDrag =
  | {
      kind: 'create';
      date: string;
      /** The cell (unit start) where the press happened. */
      anchorCell: number;
      pointerX: number;
      pointerY: number;
      active: boolean;
      column: HTMLElement;
    }
  | {
      kind: 'move';
      appointment: ScheduleAppointment;
      /** Minutes between the block's start and the pressed point, so the block follows the grip. */
      gripMinutes: number;
      pointerX: number;
      pointerY: number;
      active: boolean;
      column: HTMLElement;
    };
