import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { UiLogoComponent } from '@app/ui/logo';

@Component({
  selector: 'ui-header',
  standalone: true,
  imports: [UiLogoComponent],
  templateUrl: './ui-header.component.html',
  styleUrl: './ui-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiHeaderComponent {
  readonly brand = input.required<string>();
  readonly showMenuToggle = input(false, { transform: booleanAttribute });
  readonly menuToggleLabel = input.required<string>();
  readonly menuExpanded = input(false, { transform: booleanAttribute });
  readonly menuControlsId = input<string | null>(null);

  readonly menuToggle = output<void>();
}
