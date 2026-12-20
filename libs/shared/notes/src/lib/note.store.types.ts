export type NoteTone = 'success' | 'error';

/** One message waiting on screen. */
export interface Note {
  readonly id: number;
  readonly tone: NoteTone;
  readonly text: string;
}

export interface NoteState {
  notes: readonly Note[];
  nextId: number;
}
