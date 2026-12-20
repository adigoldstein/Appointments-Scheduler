import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { UiEmptyIcon } from './ui-empty.types';

/**
 * "Nothing here" state: a small ink drawing and a short sentence (the text is projected). The
 * drawing is decoration (`aria-hidden`); the sentence carries the meaning. Colours come from role
 * tokens, so the paper theme turns it into ink with a marker stroke (ADR-0015).
 */
@Component({
  selector: 'ui-empty',
  standalone: true,
  templateUrl: './ui-empty.component.html',
  styleUrl: './ui-empty.component.scss',
  host: { class: 'ui-empty' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiEmptyComponent {
  readonly icon = input.required<UiEmptyIcon>();
}
