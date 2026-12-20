import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import { UiCardComponent } from '@app/ui/card';
import { UiEmptyComponent } from './ui-empty.component';

const meta: Meta<UiEmptyComponent> = {
  title: 'UI/Empty state',
  component: UiEmptyComponent,
  argTypes: {
    icon: { control: 'select', options: ['calendar', 'mail', 'day', 'repeat', 'list', 'clock'] },
  },
  args: { icon: 'calendar' },
  decorators: [moduleMetadata({ imports: [UiCardComponent] })],
};

export default meta;

type Story = StoryObj<UiEmptyComponent>;

export const Default: Story = {
  render: (args) => ({
    props: args,
    template: `<ui-empty [icon]="icon">אין לכם תורים קרובים.</ui-empty>`,
  }),
};

/** The six drawings, each with the sentence the app shows. */
export const AllIcons: Story = {
  render: () => ({
    template: `
      <div style="display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr))">
        <ui-empty icon="calendar">אין לכם תורים קרובים.</ui-empty>
        <ui-empty icon="mail">אין התראות חדשות.</ui-empty>
        <ui-empty icon="day">אין פגישות.</ui-empty>
        <ui-empty icon="repeat">אין תורים חוזרים.</ui-empty>
        <ui-empty icon="list">עדיין אין סוגי פגישות.</ui-empty>
        <ui-empty icon="clock">אין שעות פנויות בימים הקרובים.</ui-empty>
      </div>
    `,
  }),
};

/** Inside a card, as on the overview page. */
export const InCard: Story = {
  render: () => ({
    template: `
      <ui-card title="התראות">
        <ui-empty icon="mail">אין התראות חדשות.</ui-empty>
      </ui-card>
    `,
  }),
};
