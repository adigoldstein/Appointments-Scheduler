import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { UiNoteTone } from './ui-note.types';

/**
 * A short message about the result of an action ("saved", "couldn't move"). Presentational: the
 * caller decides where it sits and when it goes away. In the paper theme it is a square sticky
 * note with a folded corner (ADR-0015). The label says the tone in words, so it never relies on
 * colour alone; an error is announced at once (`alert`), a success politely (`status`).
 */
@Component({
  selector: 'ui-note',
  standalone: true,
  templateUrl: './ui-note.component.html',
  styleUrl: './ui-note.component.scss',
  host: {
    '[class]': '"ui-note ui-note--" + tone()',
    '[attr.role]': 'tone() === "error" ? "alert" : "status"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiNoteComponent {
  readonly tone = input<UiNoteTone>('success');
  /** Replaces the default label ("עודכן" / "שגיאה"). */
  readonly label = input<string | null>(null);
  readonly closeLabel = input('סגירת ההודעה');

  readonly closed = output<void>();

  protected readonly shownLabel = computed(
    () => this.label() ?? (this.tone() === 'error' ? 'שגיאה' : 'עודכן'),
  );
}
