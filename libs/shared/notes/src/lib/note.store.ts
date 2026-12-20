import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { Note, NoteState, NoteTone } from './note.store.types';

/** A success note goes away by itself; an error stays until it is closed (it must be read). */
const SUCCESS_MS = 6000;
/** At most this many at once: a newer one pushes the oldest out. */
const MAX_NOTES = 3;

/**
 * App-wide messages about the result of an action ("נשמר", "התור הוזז"), shown as sticky notes by
 * the shell (ADR-0015). A page calls `success(text)` or `error(text)` and forgets about it; the
 * note outlives the page, so it survives a navigation that follows the action.
 * `providedIn: 'root'`, one instance.
 */
export const NoteStore = signalStore(
  { providedIn: 'root' },
  withState<NoteState>({ notes: [], nextId: 1 }),
  withMethods((store) => {
    const dismiss = (id: number): void => {
      patchState(store, (state) => ({ notes: state.notes.filter((note) => note.id !== id) }));
    };

    const show = (tone: NoteTone, text: string): void => {
      const id = store.nextId();
      const note: Note = { id, tone, text };

      patchState(store, (state) => ({
        notes: [...state.notes, note].slice(-MAX_NOTES),
        nextId: state.nextId + 1,
      }));

      if (tone === 'success') {
        setTimeout(() => dismiss(id), SUCCESS_MS);
      }
    };

    return {
      success: (text: string): void => show('success', text),
      error: (text: string): void => show('error', text),
      dismiss,
    };
  }),
);
