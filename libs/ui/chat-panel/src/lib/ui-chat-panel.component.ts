import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { UiButtonComponent } from '@app/ui/button';
import { UiIconComponent } from '@app/ui/icons';
import { markdownToHtml } from './ui-chat-markdown';
import type { UiChatMessage, UiChatTexts } from './ui-chat-panel.types';

/**
 * A chat as a modal dialog: the message list (one polite live region), cards for proposals that
 * need a confirmation, a text input and "send". Presentational: it calls no API; the page passes
 * the messages and texts in and handles `send`, `confirm` and `discard`.
 *
 * Focus: moves into the dialog on open (to the input), stays inside on Tab, and goes back to the
 * element that opened it on close. Escape and the close button emit `closed`.
 */
@Component({
  selector: 'ui-chat-panel',
  standalone: true,
  imports: [CdkTrapFocus, UiButtonComponent, UiIconComponent],
  templateUrl: './ui-chat-panel.component.html',
  styleUrls: ['./ui-chat-panel.component.scss', './ui-chat-panel-messages.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiChatPanelComponent {
  private readonly injector = inject(Injector);

  readonly messages = input.required<UiChatMessage[]>();
  readonly texts = input.required<UiChatTexts>();
  /** A reply is on its way: "send" is off and the `thinking` text shows. */
  readonly sending = input(false);
  /** The input is off (for example the daily limit was reached). */
  readonly inputDisabled = input(false);
  readonly maxLength = input(2000);

  readonly send = output<string>();
  readonly confirm = output<string>();
  readonly discard = output<string>();
  readonly closed = output<void>();
  /** "שיחה חדשה": the page empties the chat. */
  readonly reset = output<void>();

  protected readonly draft = signal('');

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  constructor() {
    // Keep the newest message in view.
    effect(() => {
      this.messages();
      this.sending();
      afterNextRender(
        () => {
          const element = this.log()?.nativeElement;

          if (element) {
            element.scrollTop = element.scrollHeight;
          }
        },
        { injector: this.injector },
      );
    });
  }

  protected onInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const text = this.draft().trim();

    if (!text || this.sending() || this.inputDisabled()) {
      return;
    }

    this.send.emit(text);
    this.draft.set('');
  }

  /** The assistant's reply as HTML (escaped first; see ui-chat-markdown.ts). */
  protected formatted(text: string): string {
    return markdownToHtml(text);
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
