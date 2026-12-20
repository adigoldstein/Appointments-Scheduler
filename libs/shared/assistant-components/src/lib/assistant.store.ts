import { effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import { SessionStore } from '@app/shared/auth';
import { ScheduleApiService } from '@app/shared/schedule';
import {
  ASSISTANT_FEEDBACK_REASONS,
  ASSISTANT_MAX_MESSAGES,
  type AssistantFeedbackRating,
  type AssistantFeedbackReason,
  type AssistantFeedbackRequest,
  type PendingActionPreview,
} from '@app/shared/types';
import { AssistantApiService } from './assistant-api.service';
import { actionFailure, sendFailure } from './assistant-errors';
import { readConversationId, readHistory, writeHistory } from './assistant-history';
import { ASSISTANT_TEXT } from './assistant-messages';
import type { ActionCard, AssistantState, ChatMessage, ChatMessageKind, ChatRating } from './assistant.types';

let nextId = 0;

const newMessage = (
  role: ChatMessage['role'],
  text: string,
  kind: ChatMessageKind = 'normal',
  cards: ActionCard[] = [],
  requestId?: string,
): ChatMessage => ({
  id: `${Date.now()}-${nextId++}`,
  role,
  text,
  kind,
  cards,
  // A reply from the server can be rated, under the id of the request that made it.
  ...(requestId === undefined ? {} : { requestId, rating: { value: null, detailDone: false } }),
});

/** A fresh id for a chat. Null where the browser cannot make one: the id is optional for the server. */
const newConversationId = (): string | null => globalThis.crypto?.randomUUID?.() ?? null;

/** A reason the panel sent back, if it is one the server accepts. */
const asReason = (value: string | null): AssistantFeedbackReason | null =>
  ASSISTANT_FEEDBACK_REASONS.find((reason) => reason === value) ?? null;

/**
 * The Client's chat with the assistant (ADR-0007): the messages, the request in flight and the
 * daily-limit flag. The history is kept in sessionStorage (last 12) and cleared on logout. The
 * server stores nothing between requests, so each request carries the last 12 real turns. Each
 * reply can be rated (👍/👎, then an optional reason and comment), saved under its request id.
 */
export const AssistantStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _api: inject(AssistantApiService),
    _schedule: inject(ScheduleApiService),
    _session: inject(SessionStore),
  })),
  withState<AssistantState>(() => ({
    messages: readHistory(inject(SessionStore).user()?.id),
    conversationId: readConversationId(inject(SessionStore).user()?.id) ?? newConversationId(),
    sending: false,
    limitReached: false,
    generation: 0,
  })),
  withMethods((store) => {
    const patchCard = (actionId: string, change: Partial<ActionCard>): void =>
      patchState(store, (state) => ({
        messages: state.messages.map((message) => ({
          ...message,
          cards: message.cards.map((card) =>
            card.preview.actionId === actionId ? { ...card, ...change } : card,
          ),
        })),
      }));

    const append = (message: ChatMessage): void =>
      patchState(store, (state) => ({ messages: [...state.messages, message] }));

    const findMessage = (messageId: string): ChatMessage | undefined =>
      store.messages().find((message) => message.id === messageId);

    const patchRating = (messageId: string, rating: ChatRating): void =>
      patchState(store, (state) => ({
        messages: state.messages.map((message) => (message.id === messageId ? { ...message, rating } : message)),
      }));

    const findCard = (actionId: string): ActionCard | undefined =>
      store
        .messages()
        .flatMap((message) => message.cards)
        .find((card) => card.preview.actionId === actionId);

    return {
      /** Sends the user's text with the last 12 real turns. Does nothing while a request is in flight or after the limit. */
      send(rawText: string): void {
        const text = rawText.trim();

        if (!text || store.sending() || store.limitReached()) {
          return;
        }

        append(newMessage('user', text));
        patchState(store, { sending: true });

        const generation = store.generation();
        const turns = store
          .messages()
          .filter((message) => message.kind === 'normal' && message.text.trim() !== '')
          .slice(-ASSISTANT_MAX_MESSAGES)
          .map(({ role, text: turnText }) => ({ role, text: turnText }));

        const conversationId = store.conversationId();

        store._api.sendMessages({ messages: turns, ...(conversationId ? { conversationId } : {}) }).subscribe({
          next: (reply) => {
            if (store.generation() !== generation) {
              return;
            }

            const cards = reply.pendingActions.map((preview: PendingActionPreview) => ({
              preview,
              state: 'idle' as const,
              note: null,
            }));
            append(newMessage('assistant', reply.reply, 'normal', cards, reply.requestId));
            patchState(store, { sending: false });
          },
          error: (error: unknown) => {
            if (store.generation() !== generation) {
              return;
            }

            const failure = sendFailure(error);
            append(newMessage('assistant', failure.text, 'error'));
            patchState(store, { sending: false, ...(failure.limit ? { limitReached: true } : {}) });
          },
        });
      },

      /** The "אישור" button: runs the stored action. A refusal that did not consume it leaves the card for a retry. */
      confirm(actionId: string): void {
        const card = findCard(actionId);

        if (!card || card.state !== 'idle') {
          return;
        }

        patchCard(actionId, { state: 'busy', note: null });
        const generation = store.generation();

        store._api.confirmAction(actionId).subscribe({
          next: (result) => {
            if (store.generation() !== generation) {
              return;
            }

            patchCard(actionId, { state: 'done', note: null });
            append(
              newMessage(
                'assistant',
                result.status === 'booked' ? ASSISTANT_TEXT.booked : ASSISTANT_TEXT.cancelled,
                'status',
              ),
            );
            // Same invalidation as the normal screens: ScheduleStore and the open pages drop their data.
            store._schedule.notifyChange();
          },
          error: (error: unknown) => {
            if (store.generation() !== generation) {
              return;
            }

            const failure = actionFailure(error, card.preview.kind);
            patchCard(actionId, { state: failure.retry ? 'idle' : 'closed', note: failure.text });
          },
        });
      },

      /** The "ביטול" button: throws the proposal away on the server; nothing was written. */
      discard(actionId: string): void {
        const card = findCard(actionId);

        if (!card || card.state !== 'idle') {
          return;
        }

        patchCard(actionId, { state: 'busy', note: null });
        const generation = store.generation();

        store._api.discardAction(actionId).subscribe({
          next: () => {
            if (store.generation() === generation) {
              patchCard(actionId, { state: 'discarded', note: null });
            }
          },
          error: (error: unknown) => {
            if (store.generation() !== generation) {
              return;
            }

            const failure = actionFailure(error, card.preview.kind);
            patchCard(actionId, { state: failure.retry ? 'idle' : 'closed', note: failure.text });
          },
        });
      },

      /**
       * A thumb under a reply. Saves the rating at once. If the server refuses, the thumb goes back
       * to how it was (the user is not shown an error for a rating). A new thumb reopens the
       * reason and comment, because the server replaces the whole rating.
       */
      rate(messageId: string, value: AssistantFeedbackRating): void {
        const message = findMessage(messageId);
        const previous = message?.rating;

        if (!message?.requestId || !previous || previous.value === value) {
          return;
        }

        patchRating(messageId, { value, detailDone: false });
        const generation = store.generation();

        store._api.saveFeedback(message.requestId, { rating: value }).subscribe({
          error: () => {
            if (store.generation() === generation) {
              patchRating(messageId, previous);
            }
          },
        });
      },

      /** "שליחה" in the reason and comment area: saves them with the rating that is on. Without a success, "add detail" comes back. */
      rateDetail(messageId: string, reasonId: string | null, comment: string): void {
        const message = findMessage(messageId);
        const rating = message?.rating;

        if (!message?.requestId || !rating?.value) {
          return;
        }

        const reason = rating.value === 'dislike' ? asReason(reasonId) : null;
        const body: AssistantFeedbackRequest = {
          rating: rating.value,
          ...(reason ? { reason } : {}),
          ...(comment ? { comment } : {}),
        };
        const generation = store.generation();

        store._api.saveFeedback(message.requestId, body).subscribe({
          next: () => {
            if (store.generation() === generation) {
              patchRating(messageId, { value: rating.value, detailDone: true });
            }
          },
        });
      },

      /** "שיחה חדשה": empties the chat and drops a response still on its way. The daily limit stays as it was. */
      reset(): void {
        patchState(store, (state) => ({
          messages: [],
          conversationId: newConversationId(),
          sending: false,
          generation: state.generation + 1,
        }));
      },

      /** Empties the chat (logout). A response still on its way is dropped. */
      clear(): void {
        patchState(store, (state) => ({
          messages: [],
          conversationId: newConversationId(),
          sending: false,
          limitReached: false,
          generation: state.generation + 1,
        }));
      },
    };
  }),
  withHooks({
    onInit(store) {
      // Logout (from anywhere) or another user: no history stays behind.
      effect(() => {
        if (!store._session.user()) {
          untracked(() => store.clear());
        }
      });

      effect(() => writeHistory(store._session.user()?.id, store.messages(), store.conversationId()));
    },
  }),
);
