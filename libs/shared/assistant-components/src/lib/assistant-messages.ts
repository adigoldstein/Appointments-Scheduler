/** Every Hebrew text of the assistant (ADR-0006). The backend's English messages are never shown. */
export const ASSISTANT_TEXT = {
  launcherLabel: 'עוזר אישי',
  title: 'העוזר',
  close: 'סגירה',
  introTitle: 'במה אפשר לעזור?',
  introText: 'העוזר יכול לעזור לכם עם התורים שלכם:',
  introItems: [
    'לבדוק מתי יש שעות פנויות',
    'להציג את התורים שלכם',
    'להציע קביעת תור או ביטול תור. שום דבר לא קורה לפני שתאשרו בלחיצה.',
  ],
  logLabel: 'השיחה עם העוזר',
  newChat: 'שיחה חדשה',
  userSays: 'אתם:',
  assistantSays: 'העוזר:',
  inputLabel: 'הודעה לעוזר',
  inputPlaceholder: 'כתבו הודעה',
  send: 'שליחה',
  thinking: 'העוזר חושב…',
  atTime: 'בשעה',
  bookingCard: 'קביעת תור',
  cancelCard: 'ביטול תור',
  confirm: 'אישור',
  discard: 'ביטול',
  booked: 'התור נקבע.',
  cancelled: 'התור בוטל.',
  cardDone: 'בוצע',
  cardDiscarded: 'הבקשה בוטלה',
  limitReached: 'הגעתם למגבלה היומית של העוזר. נסו שוב מחר.',
  unavailable: 'העוזר לא זמין כרגע. נסו שוב מאוחר יותר.',
  actionFailed: 'לא הצלחנו לבצע את הבקשה. נסו שוב.',
  taken: 'השעה הזאת כבר נתפסה, בחרו שעה אחרת',
  notAvailable: 'השעה הזאת לא זמינה',
  tooLate: 'אי אפשר לבטל תור בתוך חלון הביטול. לביטול פנו למטפל.',
  cannotCancel: 'אי אפשר לבטל את התור הזה.',
  gone: 'הבקשה פגה או כבר טופלה',
  notFound: 'הבקשה לא נמצאה',
  ratingQuestion: 'האם התשובה עזרה?',
  like: 'התשובה עזרה',
  dislike: 'התשובה לא עזרה',
  ratingThanks: 'תודה על המשוב',
  addDetail: 'הוספת פירוט',
  detailThanks: 'תודה, זה עוזר לנו להשתפר',
  reasonsLabel: 'מה לא עבד?',
  /** The ids are the reasons of `ASSISTANT_FEEDBACK_REASONS` (@app/shared/types). */
  reasons: [
    { id: 'wrong_result', label: 'תוצאה שגויה' },
    { id: 'misunderstood', label: 'לא הבין אותי' },
    { id: 'wrong_action', label: 'הציע פעולה לא נכונה' },
    { id: 'slow', label: 'איטי מדי' },
    { id: 'other', label: 'אחר' },
  ],
  commentLabel: 'פירוט נוסף',
  commentPlaceholderLike: 'מה עבד טוב? מה זה חסך לכם? למשל: מצא מיד שעה פנויה, בלי לחפש ביומן.',
  commentPlaceholderDislike: 'מה היה שונה ממה שרציתם? למשל: ביקשתי תור ב-11:00 והוצע לי 12:00.',
  sendDetail: 'שליחה',
  closeDetail: 'סגירה',
} as const;

/** The Provider's copy: the same keys, with the Provider's own intro and rules (no cancellation window for the Provider). */
export const ASSISTANT_PROVIDER_TEXT = {
  ...ASSISTANT_TEXT,
  introText: 'העוזר יכול לעזור לכם עם הלוח והלקוחות שלכם:',
  introItems: [
    'להציג את הלוח ולבדוק שעות פנויות',
    'להציג את הלקוחות ואת התורים החוזרים',
    'להציע קביעת תור ללקוח או ביטול תור. שום דבר לא קורה לפני שתאשרו בלחיצה.',
  ],
  tooLate: 'אי אפשר לבטל תור שכבר התחיל.',
} as const;

/** Either wording: the Client's or the Provider's. */
export type AssistantCopy = typeof ASSISTANT_TEXT | typeof ASSISTANT_PROVIDER_TEXT;
