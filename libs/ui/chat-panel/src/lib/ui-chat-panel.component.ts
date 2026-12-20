import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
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
import type {
  UiChatMessage,
  UiChatRateDetailEvent,
  UiChatRateEvent,
  UiChatRatingValue,
  UiChatTexts,
} from './ui-chat-panel.types';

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
  styleUrls: [
    './ui-chat-panel.component.scss',
    './ui-chat-panel-messages.component.scss',
    './ui-chat-panel-rating.component.scss',
  ],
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
  /** The longest optional comment under a rating, in characters. */
  readonly commentMaxLength = input(500);

  readonly send = output<string>();
  /** A thumb was pressed under a reply. The page saves the rating at once. */
  readonly rate = output<UiChatRateEvent>();
  /** "שליחה" in the reason and comment area. */
  readonly rateDetail = output<UiChatRateDetailEvent>();
  readonly confirm = output<string>();
  readonly discard = output<string>();
  readonly closed = output<void>();
  /** "שיחה חדשה": the page empties the chat. */
  readonly reset = output<void>();

  protected readonly draft = signal('');
  /** The reply whose reason and comment area is open (one at a time), and what was typed or picked in it. */
  protected readonly detailFor = signal<string | null>(null);
  protected readonly reason = signal<string | null>(null);
  protected readonly comment = signal('');

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  /** How many messages there are. The log follows this, not the messages themselves: a rating or a card changing a message must not scroll. */
  private readonly messageCount = computed(() => this.messages().length);

  constructor() {
    // Keep the newest message in view: when a message is added, or the "thinking" dots come and go.
    effect(() => {
      this.messageCount();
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

    // The reason and comment area opens under an old reply: bring it into view (and nothing else moves).
    effect(() => {
      if (this.detailFor() === null) {
        return;
      }

      afterNextRender(
        () => this.log()?.nativeElement.querySelector('.ui-chat__detail')?.scrollIntoView({ block: 'nearest' }),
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

  /** A thumb: tells the page, and opens the reason and comment area (unless it was already sent). */
  protected onRate(message: UiChatMessage, value: UiChatRatingValue): void {
    if (message.rating?.value !== value) {
      this.rate.emit({ messageId: message.id, value });
    }

    if (message.rating && !message.rating.detailDone) {
      this.openDetail(message.id);
      // Reasons belong to a dislike only.
      if (value === 'like') {
        this.reason.set(null);
      }
    }
  }

  protected openDetail(messageId: string): void {
    if (this.detailFor() !== messageId) {
      this.reason.set(null);
      this.comment.set('');
    }

    this.detailFor.set(messageId);
  }

  protected closeDetail(): void {
    this.detailFor.set(null);
  }

  /** A chip: picking the one that is on picks nothing. */
  protected pickReason(id: string): void {
    this.reason.update((current) => (current === id ? null : id));
  }

  protected onComment(event: Event): void {
    this.comment.set((event.target as HTMLTextAreaElement).value);
  }

  /** There is something to send: a reason or a comment. */
  protected canSendDetail(): boolean {
    return this.reason() !== null || this.comment().trim() !== '';
  }

  protected onSendDetail(event: Event, message: UiChatMessage): void {
    event.preventDefault();

    if (!this.canSendDetail()) {
      return;
    }

    this.rateDetail.emit({
      messageId: message.id,
      reason: message.rating?.value === 'dislike' ? this.reason() : null,
      comment: this.comment().trim(),
    });
    this.closeDetail();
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
