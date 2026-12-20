import type { UserStatusFilter } from '@app/shared/types';

export type StatusFilter = 'all' | UserStatusFilter;

/** `clients`: the logged-in Provider's own Clients. `providers`: the Admin's list of Providers. */
export type UsersListMode = 'clients' | 'providers';

/** Everything that reads differently between the two modes. */
export interface UsersListTexts {
  title: string;
  count: (total: number) => string;
  found: (total: number) => string;
  addLabel: string;
  loading: string;
  loadError: string;
  emptyTitle: string;
  emptyBody: string;
  noResultsTitle: string;
  noResultsBody: string;
  paginationLabel: string;
  /** Extra sentence in the deactivate confirmation, or null. */
  deactivateWarning: string | null;
  /** The deactivate dialog's summary of what stays open (appointments and series). */
  openItems: DeactivateOpenItemsTexts;
}

export interface DeactivateOpenItemsTexts {
  appointments: (count: number) => string;
  appointmentsNote: string;
  series: (count: number) => string;
  seriesNote: string;
}

/** A failed deactivate / reactivate, shown on that user's row. */
export interface RowActionError {
  userId: string;
  message: string;
}

