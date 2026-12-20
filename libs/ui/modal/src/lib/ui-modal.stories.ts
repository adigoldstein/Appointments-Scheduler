import type { Meta, StoryObj } from '@storybook/angular';
import { UiModalComponent } from './ui-modal.component';

const meta: Meta<UiModalComponent> = {
  title: 'UI/Modal',
  component: UiModalComponent,
  args: {
    open: true,
    title: 'Confirm booking',
  },
};

export default meta;

type Story = StoryObj<UiModalComponent>;

export const Default: Story = {
  render: (args) => ({
    props: args,
    template: `
      <ui-modal [open]="open" [title]="title">
        <p>This modal uses Angular CDK focus trapping internally.</p>
      </ui-modal>
    `,
  }),
};

// Inside a `.paper` page (ADR-0015) the same modal becomes a slip: tape, paper shadow, printed double rule.
export const Paper: Story = {
  render: (args) => ({
    props: args,
    template: `
      <div class="paper">
        <ui-modal [open]="open" [title]="title">
          <p>The paper palette and the slip decoration come from the surrounding .paper class.</p>
        </ui-modal>
      </div>
    `,
  }),
};
