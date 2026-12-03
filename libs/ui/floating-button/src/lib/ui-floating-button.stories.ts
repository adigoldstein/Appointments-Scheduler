import type { Meta, StoryObj } from '@storybook/angular';
import { UiFloatingButtonComponent } from './ui-floating-button.component';

const meta: Meta<UiFloatingButtonComponent> = {
  title: 'UI/Floating button',
  component: UiFloatingButtonComponent,
  parameters: { layout: 'fullscreen' },
  args: { label: 'עוזר', icon: 'edit', disabled: false },
};

export default meta;

type Story = StoryObj<UiFloatingButtonComponent>;

export const Default: Story = {
  render: (args) => ({
    props: args,
    template: `<div dir="rtl" style="height: 12rem"><ui-floating-button [label]="label" [icon]="icon" [disabled]="disabled" /></div>`,
  }),
};

export const Disabled: Story = {
  args: { disabled: true },
  render: Default.render,
};
