import type { Meta, StoryObj } from '@storybook/angular';
import { UiButtonComponent } from './ui-button.component';

const meta: Meta<UiButtonComponent> = {
  title: 'UI/Button',
  component: UiButtonComponent,
  args: {
    disabled: false,
    loading: false,
    size: 'md',
    type: 'button',
    variant: 'primary',
  },
};

export default meta;

type Story = StoryObj<UiButtonComponent>;

export const Primary: Story = {
  render: (args) => ({
    props: args,
    template: `<ui-button [variant]="variant" [size]="size" [disabled]="disabled" [loading]="loading">Book appointment</ui-button>`,
  }),
};

/** A primary button in the danger colour: for cancel and delete confirmations. */
export const Danger: Story = {
  args: {
    variant: 'primary',
    tone: 'danger',
  },
  render: (args) => ({
    props: args,
    template: `<ui-button [variant]="variant" [tone]="tone" [size]="size" [disabled]="disabled" [loading]="loading">Cancel appointment</ui-button>`,
  }),
};

export const Secondary: Story = {
  args: {
    variant: 'secondary',
  },
  render: Primary.render,
};

