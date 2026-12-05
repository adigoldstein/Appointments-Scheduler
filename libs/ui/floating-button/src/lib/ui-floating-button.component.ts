import { ChangeDetectionStrategy, Component, ElementRef, booleanAttribute, input, output, viewChild } from '@angular/core';
import { UiIconComponent, type UiIconName } from '@app/ui/icons';

/**
 * A round-cornered button fixed to the bottom end of the screen (bottom left in RTL), above the
 * page. Presentational: the page decides what a press does. Its visible label is its name.
 */
@Component({
  selector: 'ui-floating-button',
  standalone: true,
  imports: [UiIconComponent],
  templateUrl: './ui-floating-button.component.html',
  styleUrl: './ui-floating-button.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiFloatingButtonComponent {
  readonly label = input.required<string>();
  readonly icon = input.required<UiIconName>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Set to "dialog" when the button opens one. */
  readonly haspopup = input<'dialog' | null>(null);
  readonly expanded = input<boolean | null>(null);
  /** "pill" is the plain button; "glow" is the same pill with a gradient that breathes and grows on hover. */
  readonly variant = input<'pill' | 'glow'>('pill');
  readonly pressed = output<void>();

  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  /** Puts the focus back on the button (after the dialog it opened was closed). */
  focus(): void {
    this.button().nativeElement.focus();
  }
}
