import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The Schedula mark: a yellow sticky note with a folded corner and an ink S. Decorative
 * (`aria-hidden`): the name is always written next to it. Size comes from `--ui-logo-size`, so a
 * page can scale it with a media query. Colours are the paper tokens, with the same values as
 * fallbacks outside `.paper`; the favicon file repeats them as plain hex (it cannot read tokens).
 */
@Component({
  selector: 'ui-logo',
  standalone: true,
  templateUrl: './ui-logo.component.html',
  styleUrl: './ui-logo.component.scss',
  host: { class: 'ui-logo' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiLogoComponent {}
