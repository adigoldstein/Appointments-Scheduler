/** `idle`: the buttons show; `busy`: a request is in flight; `done`, `discarded`, `closed`: the buttons are gone. */
export type UiChatCardState = 'idle' | 'busy' | 'done' | 'discarded' | 'closed';

/** A proposal under a message that waits for the user's "confirm" or "discard". */
export interface UiChatCard {
  id: string;
  /** The exact details, already formatted for the user. */
  details: string;
  state: UiChatCardState;
  /** The last refusal (shown inside the card). */
  note: string | null;
}

/** `normal`: an ordinary turn; `status`: a result (for example "done"); `error`: a failure. */
export type UiChatMessageTone = 'normal' | 'status' | 'error';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone: UiChatMessageTone;
  cards: UiChatCard[];
}

/** Every visible or announced text of the panel, so the page owns the language. */
export interface UiChatTexts {
  title: string;
  close: string;
  logLabel: string;
  userSays: string;
  assistantSays: string;
  inputLabel: string;
  inputPlaceholder: string;
  send: string;
  /** Shown (and announced) while `sending` is true. */
  thinking: string;
  confirm: string;
  discard: string;
  cardDone: string;
  cardDiscarded: string;
  introTitle: string;
  introText: string;
  introItems: readonly string[];
  /** The button that starts a new conversation (clears the chat). */
  newChat: string;
}
