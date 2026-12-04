import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { UiIconComponent } from '@app/ui/icons';

@Component({
  selector: 'ui-modal',
  standalone: true,
  imports: [CdkTrapFocus, UiIconComponent],
  templateUrl: './ui-modal.component.html',
  styleUrl: './ui-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiModalComponent {
  private readonly document = inject(DOCUMENT);

  readonly close = output<void>();
  readonly open = input(false);
  readonly title = input('חלון');

  protected readonly leaving = signal(false);

  handleBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.requestClose();
    }
  }

  /** Plays the exit animation, then tells the parent to close. Parents may remove the modal at once. */
  requestClose(): void {
    if (this.leaving()) {
      return;
    }
    this.leaving.set(true);
    setTimeout(() => {
      this.close.emit();
      this.leaving.set(false);
    }, this.exitDurationMs());
  }

  /** Reads --duration-exit from the design tokens, so the close waits exactly as long as the animation. */
  private exitDurationMs(): number {
    const raw = getComputedStyle(this.document.documentElement).getPropertyValue('--duration-exit').trim();
    const value = parseFloat(raw);
    if (!Number.isFinite(value)) {
      return 0;
    }
    return raw.endsWith('ms') ? value : value * 1000;
  }
}
