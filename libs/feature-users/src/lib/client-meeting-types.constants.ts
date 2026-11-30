import { GENERIC_ERROR_MESSAGE } from '@app/shared/utils';

/** Saving a Client's meeting types, by HTTP status; 0 is every other failure. */
export const CLIENT_MEETING_TYPES_FAILURE_MESSAGES: Readonly<Record<number, string>> = {
  0: GENERIC_ERROR_MESSAGE,
  400: 'אחד מסוגי הפגישה לא זמין',
  404: 'הלקוח לא נמצא',
};
