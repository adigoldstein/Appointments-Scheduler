import type { Meta, StoryObj } from '@storybook/angular';
import { UiLogoComponent } from './ui-logo.component';

const meta: Meta<UiLogoComponent> = {
  title: 'UI/Logo',
  component: UiLogoComponent,
};

export default meta;

type Story = StoryObj<UiLogoComponent>;

export const Default: Story = {
  render: () => ({ template: `<ui-logo />` }),
};

/** The size is `--ui-logo-size`: header, login on a phone, login on a desktop, and the favicon size. */
export const Sizes: Story = {
  render: () => ({
    template: `
      <div style="align-items: end; display: flex; gap: 1.5rem">
        <ui-logo style="--ui-logo-size: 1rem" />
        <ui-logo style="--ui-logo-size: 1.75rem" />
        <ui-logo style="--ui-logo-size: 2.75rem" />
        <ui-logo style="--ui-logo-size: 4rem" />
      </div>
    `,
  }),
};
