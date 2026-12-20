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

/** The two ratings a reply can get. */
export type UiChatRatingValue = 'like' | 'dislike';

/**
 * The rating row under an assistant reply. A message without `rating` has no row (the user's own
 * messages, results and errors). `value` is null until the user rates; `detailDone` is true once the
 * reason and comment were sent, so the "add detail" button is gone.
 */
export interface UiChatRating {
  value: UiChatRatingValue | null;
  detailDone: boolean;
}

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone: UiChatMessageTone;
  cards: UiChatCard[];
  rating?: UiChatRating | null;
}

/** One chip of the reasons offered with a dislike. `id` is what `rateDetail` sends back. */
export interface UiChatReasonOption {
  id: string;
  label: string;
}

/** What the "rate" output sends: the message and the thumb that was pressed. */
export interface UiChatRateEvent {
  messageId: string;
  value: UiChatRatingValue;
}

/** What the "rateDetail" output sends: the reason chip (dislike only) and the comment, both optional. */
export interface UiChatRateDetailEvent {
  messageId: string;
  reason: string | null;
  comment: string;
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
  /** The question beside the thumbs under a reply. */
  ratingQuestion: string;
  /** The accessible names of the two thumbs. */
  like: string;
  dislike: string;
  /** Shown after a thumb was pressed. */
  ratingThanks: string;
  /** Opens the reason and comment area again, after it was closed without sending. */
  addDetail: string;
  /** Shown after the reason and comment were sent. */
  detailThanks: string;
  /** The heading of the reason chips (dislike only), and the chips. */
  reasonsLabel: string;
  reasons: readonly UiChatReasonOption[];
  commentLabel: string;
  /** The placeholder of the comment box, by the rating that is on: a like asks what worked, a dislike what was different. */
  commentPlaceholderLike: string;
  commentPlaceholderDislike: string;
  sendDetail: string;
  closeDetail: string;
}
