import type { Meta, StoryObj } from '@storybook/angular';
import { UiNoteComponent } from './ui-note.component';

const meta: Meta<UiNoteComponent> = {
  title: 'UI/Note',
  component: UiNoteComponent,
  argTypes: {
    tone: { control: 'select', options: ['success', 'error'] },
  },
  args: { tone: 'success' },
};

export default meta;

type Story = StoryObj<UiNoteComponent>;

export const Success: Story = {
  render: (args) => ({
    props: args,
    template: `<ui-note [tone]="tone">התור של עדי בדיקה הוזז ל-21.12 בשעה 11:00.</ui-note>`,
  }),
};

export const Error: Story = {
  args: { tone: 'error' },
  render: Success.render,
};

/** The label says the tone in words; a caller can name the action instead. */
export const CustomLabel: Story = {
  render: () => ({
    template: `<ui-note label="נקבע">התור נקבע ל-21.12 בשעה 11:00.</ui-note>`,
  }),
};

/** As the shell stacks them: the newest at the bottom, each one tilted a little. */
export const Stacked: Story = {
  render: () => ({
    template: `
      <div style="display: flex; gap: 1.5rem; flex-wrap: wrap">
        <ui-note>התור נקבע ל-21.12 בשעה 11:00.</ui-note>
        <ui-note tone="error">לא הצלחנו להזיז את התור. נסו שוב.</ui-note>
      </div>
    `,
  }),
};
