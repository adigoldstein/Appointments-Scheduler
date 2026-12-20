import type { Meta, StoryObj } from '@storybook/angular';
import { UiChatPanelComponent } from './ui-chat-panel.component';
import type { UiChatMessage, UiChatTexts } from './ui-chat-panel.types';

const texts: UiChatTexts = {
  title: 'העוזר',
  close: 'סגירה',
  logLabel: 'השיחה עם העוזר',
  newChat: 'שיחה חדשה',
  userSays: 'אתם:',
  assistantSays: 'העוזר:',
  inputLabel: 'הודעה לעוזר',
  inputPlaceholder: 'כתבו הודעה',
  send: 'שליחה',
  thinking: 'העוזר חושב…',
  confirm: 'אישור',
  discard: 'ביטול',
  cardDone: 'בוצע',
  cardDiscarded: 'הבקשה בוטלה',
  introTitle: 'במה אפשר לעזור?',
  introText: 'העוזר יכול לעזור לכם עם התורים שלכם:',
  introItems: ['לבדוק מתי יש שעות פנויות', 'להציג את התורים שלכם', 'להציע קביעת תור או ביטול תור'],
  ratingQuestion: 'האם התשובה עזרה?',
  like: 'התשובה עזרה',
  dislike: 'התשובה לא עזרה',
  ratingThanks: 'תודה על המשוב',
  addDetail: 'הוספת פירוט',
  detailThanks: 'תודה, זה עוזר לנו להשתפר',
  reasonsLabel: 'מה לא עבד?',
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
};

const question: UiChatMessage = {
  id: '1',
  role: 'user',
  text: 'תקבע לי תור ביום שלישי בשתיים',
  tone: 'normal',
  cards: [],
};

const proposal: UiChatMessage = {
  id: '2',
  role: 'assistant',
  text: 'מצאתי שעה פנויה. לאשר?',
  tone: 'normal',
  cards: [{ id: 'a1', details: 'קביעת תור: פגישת ייעוץ, יום שלישי 8.12 בשעה 14:00', state: 'idle', note: null }],
};

const reply = (rating: UiChatMessage['rating']): UiChatMessage => ({
  id: '4',
  role: 'assistant',
  text: 'מצאתי את יוני כהן. יש לו תור ביום שלישי בשעה 14:00.',
  tone: 'normal',
  cards: [],
  rating,
});

const meta: Meta<UiChatPanelComponent> = {
  title: 'UI/Chat panel',
  component: UiChatPanelComponent,
  parameters: { layout: 'fullscreen' },
  args: { messages: [], texts, sending: false, inputDisabled: false, maxLength: 2000 },
  render: (args) => ({
    props: args,
    template: `<div dir="rtl"><ui-chat-panel [messages]="messages" [texts]="texts" [sending]="sending" [inputDisabled]="inputDisabled" [maxLength]="maxLength" /></div>`,
  }),
};

export default meta;

type Story = StoryObj<UiChatPanelComponent>;

export const Empty: Story = {};

export const ConversationWithPendingAction: Story = { args: { messages: [question, proposal] } };

export const Loading: Story = { args: { messages: [question], sending: true } };

export const ErrorMessage: Story = {
  args: {
    messages: [
      question,
      { id: '3', role: 'assistant', text: 'העוזר לא זמין כרגע. נסו שוב מאוחר יותר.', tone: 'error', cards: [] },
    ],
  },
};

export const DailyLimitReached: Story = {
  args: {
    messages: [
      question,
      { id: '3', role: 'assistant', text: 'הגעתם למגבלה היומית של העוזר. נסו שוב מחר.', tone: 'error', cards: [] },
    ],
    inputDisabled: true,
  },
};

/** A reply that can be rated: the question and the two thumbs. */
export const ReplyToRate: Story = {
  args: { messages: [question, reply({ value: null, detailDone: false })] },
};

/** After a thumb was pressed: the thumb stays filled in, with thanks and a button for more detail. */
export const Rated: Story = {
  args: { messages: [question, reply({ value: 'dislike', detailDone: false })] },
};

/** After a like: no reason chips, and a placeholder that asks what worked. Open the area with "הוספת פירוט". */
export const RatedLike: Story = {
  args: { messages: [question, reply({ value: 'like', detailDone: false })] },
};

/** After the reason and comment were sent. */
export const RatedWithDetail: Story = {
  args: { messages: [question, reply({ value: 'dislike', detailDone: true })] },
};

/** Full width and full height at 375px. */
export const Phone: Story = {
  args: { messages: [question, proposal] },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
};
