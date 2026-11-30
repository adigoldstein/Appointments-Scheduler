import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { ClientMeetingTypeOption } from '@app/shared/types';

/**
 * A Client's meeting types (Epic 5c). Presentational: it never calls an API.
 *
 * - `items`: the types, each with `allowed` (the Client may book it).
 * - `editable` (default false): false lists only the allowed types as plain text; true shows a
 *   checkbox per type, checked when allowed.
 * - `changed`: emits the full list of selected ids after every checkbox toggle (editable only).
 *   The page keeps that list and saves it; when it passes a new `items`, the checkboxes reset to it.
 */
@Component({
  selector: 'shared-meeting-types-list',
  standalone: true,
  templateUrl: './meeting-types-list.component.html',
  styleUrl: './meeting-types-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingTypesListComponent {
  readonly items = input.required<readonly ClientMeetingTypeOption[]>();
  readonly editable = input(false);
  readonly changed = output<string[]>();

  private readonly selected = linkedSignal(
    () => new Set(this.items().filter((item) => item.allowed).map((item) => item.id)),
  );

  /** Read-only shows the allowed ones only. */
  protected readonly visible = computed(() =>
    this.editable() ? this.items() : this.items().filter((item) => item.allowed),
  );

  protected isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  protected onToggle(id: string, checked: boolean): void {
    const next = new Set(this.selected());

    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }

    this.selected.set(next);
    // Keep the list in the Provider's display order.
    this.changed.emit(this.items().map((item) => item.id).filter((itemId) => next.has(itemId)));
  }
}
