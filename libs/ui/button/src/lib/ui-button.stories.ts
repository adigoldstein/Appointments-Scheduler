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


/** Both variants side by side, with the danger tone: in the paper theme they share one shape. */
export const Pair: Story = {
  render: () => ({
    template: `
      <div style="display: flex; gap: 1rem; flex-wrap: wrap; align-items: center">
        <ui-button>שמירה</ui-button>
        <ui-button variant="secondary">ביטול</ui-button>
        <ui-button tone="danger">מחיקה</ui-button>
        <ui-button size="sm">קטן</ui-button>
        <ui-button variant="secondary" size="sm">קטן</ui-button>
        <ui-button [disabled]="true">מושבת</ui-button>
        <ui-button [loading]="true">טוען</ui-button>
        <ui-button variant="secondary" [loading]="true">טוען</ui-button>
        <ui-button tone="danger" [loading]="true">טוען</ui-button>
        <ui-button size="sm" [loading]="true">טוען</ui-button>
      </div>
    `,
  }),
};
