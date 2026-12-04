import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { UiCardTitleLevel } from './ui-card.types';

@Component({
  selector: 'ui-card',
  standalone: true,
  templateUrl: './ui-card.component.html',
  styleUrl: './ui-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiCardComponent {
  readonly subtitle = input<string | null>(null);
  readonly title = input<string | null>(null);
  // Use 'h1' when the card's title is the page's own heading; otherwise it stays a section heading.
  readonly titleLevel = input<UiCardTitleLevel>('h2');
}
