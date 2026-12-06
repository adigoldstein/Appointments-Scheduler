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

/** Full width and full height at 375px. */
export const Phone: Story = {
  args: { messages: [question, proposal] },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
};
