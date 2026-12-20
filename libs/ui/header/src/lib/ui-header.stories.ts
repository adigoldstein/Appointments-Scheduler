import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import { UiButtonComponent } from '@app/ui/button';
import { UiHeaderComponent } from './ui-header.component';

const meta: Meta<UiHeaderComponent> = {
  title: 'UI/Header',
  component: UiHeaderComponent,
  decorators: [moduleMetadata({ imports: [UiButtonComponent] })],
  args: {
    brand: 'Schedula',
    menuToggleLabel: 'פתיחת תפריט ניווט',
    menuExpanded: false,
    showMenuToggle: false,
  },
};

export default meta;

type Story = StoryObj<UiHeaderComponent>;

export const Default: Story = {
  render: (args) => ({
    props: args,
    template: `
      <ui-header [brand]="brand" [showMenuToggle]="showMenuToggle" [menuToggleLabel]="menuToggleLabel" [menuExpanded]="menuExpanded">
        <ui-button variant="secondary" size="sm">התנתקות</ui-button>
      </ui-header>
    `,
  }),
};

/** On a phone the menu is a drawer, so the header carries the toggle. */
export const WithMenuToggle: Story = {
  args: { showMenuToggle: true },
  render: Default.render,
};
