import { ChangeDetectionStrategy, Component, computed, input, inject, signal, viewChild } from '@angular/core';
import { UiChatPanelComponent, type UiChatMessage } from '@app/ui/chat-panel';
import { UiFloatingButtonComponent } from '@app/ui/floating-button';
import { ASSISTANT_TEXT, type AssistantCopy } from './assistant-messages';
import { cardDetails } from './assistant-card-details';
import { AssistantStore } from './assistant.store';

/**
 * The assistant (Client or Provider): wires the floating button and the chat panel (both
 * presentational, from libs/ui) to the assistant store. The page passes its own copy. The panel is
 * loaded only when the button is pressed (`@defer`); the button itself is always there.
 */
@Component({
  selector: 'assistant-launcher',
  standalone: true,
  imports: [UiChatPanelComponent, UiFloatingButtonComponent],
  templateUrl: './assistant-launcher.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantLauncherComponent {
  protected readonly store = inject(AssistantStore);
  /** The Client's or the Provider's wording (`ASSISTANT_TEXT` or `ASSISTANT_PROVIDER_TEXT`). */
  readonly copy = input<AssistantCopy>(ASSISTANT_TEXT);
  protected get text(): AssistantCopy {
    return this.copy();
  }
  protected readonly opened = signal(false);

  private readonly button = viewChild.required<UiFloatingButtonComponent>('launcher');

  /** The store's messages in the panel's shape. */
  protected readonly messages = computed<UiChatMessage[]>(() =>
    this.store.messages().map((message) => ({
      id: message.id,
      role: message.role,
      text: message.text,
      tone: message.kind,
      rating: message.rating ?? null,
      cards: message.cards.map((card) => ({
        id: card.preview.actionId,
        details: cardDetails(card.preview),
        state: card.state,
        note: card.note,
      })),
    })),
  );

  protected onClosed(): void {
    this.opened.set(false);
    // The panel is removed from the page, so put the focus back on the button explicitly.
    this.button().focus();
  }
}
