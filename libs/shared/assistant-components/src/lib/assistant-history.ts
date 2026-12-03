import { ASSISTANT_MAX_MESSAGES } from '@app/shared/types';
import type { ChatMessage } from './assistant.types';

const STORAGE_KEY = 'schedula.assistant.history';

interface StoredHistory {
  userId: string;
  messages: ChatMessage[];
}

/** The chat history lives in sessionStorage only (it is gone when the tab closes). Every access is guarded: the chat works without it. */
export function readHistory(userId: string | undefined): ChatMessage[] {
  if (!userId) {
    return [];
  }

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<StoredHistory>) : null;

    if (stored?.userId !== userId || !Array.isArray(stored.messages)) {
      return [];
    }

    return stored.messages
      .filter((message) => typeof message?.text === 'string' && Array.isArray(message.cards))
      .slice(-ASSISTANT_MAX_MESSAGES);
  } catch {
    return [];
  }
}

/** Logout: nothing of the chat stays in the tab. */
export function clearStoredHistory(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing was saved.
  }
}

/** Keeps the last 12 messages. A card that was mid-request is saved as waiting again. */
export function writeHistory(userId: string | undefined, messages: ChatMessage[]): void {
  try {
    if (!userId || messages.length === 0) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }

    const kept = messages.slice(-ASSISTANT_MAX_MESSAGES).map((message) => ({
      ...message,
      cards: message.cards.map((card) => (card.state === 'busy' ? { ...card, state: 'idle' as const } : card)),
    }));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, messages: kept } satisfies StoredHistory));
  } catch {
    // Storage unavailable: the chat still works until the page is reloaded.
  }
}
