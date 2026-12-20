import { componentWrapperDecorator } from '@storybook/angular';
import type { Preview } from '@storybook/angular';

/**
 * Every story sits in an RTL box, like the app. The "theme" toolbar switch (default: paper)
 * adds the `.paper` class that remaps the role tokens (ADR-0015), so components look here
 * as they do in the shell. "base" shows them without the theme.
 */
const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'paper', title: 'Paper diary' },
          { value: 'base', title: 'Base (no theme)' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'paper' },
  decorators: [
    componentWrapperDecorator(
      (story) =>
        `<div dir="rtl" [class.paper]="paper" [style.background]="paper ? 'var(--paper-sheet)' : 'transparent'" style="min-height: 8rem; padding: 1.5rem">${story}</div>`,
      ({ globals }) => ({ paper: globals['theme'] !== 'base' }),
    ),
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
