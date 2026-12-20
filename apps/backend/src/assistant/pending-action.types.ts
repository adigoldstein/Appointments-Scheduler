import type { PendingActionPreview } from '@app/shared/types';

/** The exact, already-resolved inputs of a write. Real ids only: the model never supplies them. */
export type PendingActionData =
  | { kind: 'booking'; meetingTypeId: string; date: string; start: string }
  | { kind: 'cancel'; appointmentId: string }
  | { kind: 'provider-booking'; clientId: string; meetingTypeId: string; date: string; start: string }
  | { kind: 'provider-cancel'; appointmentId: string };

/** `processing` while a confirm is running (so a second click cannot start another write). */
export type PendingActionStatus = 'pending' | 'processing' | 'used' | 'discarded';

export interface PendingAction {
  id: string;
  userId: string;
  data: PendingActionData;
  preview: PendingActionPreview;
  /** The chat request that proposed it, and that request's chat. Null when the proposal had none (unit tests). */
  requestId: string | null;
  conversationId: string | null;
  createdAt: Date;
  expiresAt: Date;
  status: PendingActionStatus;
}

/** Why a known action of the caller cannot be used any more. */
export type PendingActionGoneReason = 'expired' | 'used' | 'discarded';

/** `missing` covers both an unknown id and another user's id (the caller must not tell them apart). */
export type PendingActionLookup =
  | { state: 'missing' }
  | { state: 'gone'; reason: PendingActionGoneReason }
  | { state: 'ready'; action: PendingAction };
