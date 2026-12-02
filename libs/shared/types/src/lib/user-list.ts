import { IsraelLocality } from './israel-locality';

/** Row shape for the user-listing endpoint (a Provider's Clients for a Provider, the Providers for an Admin). */
export interface UserListItem {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  city: IsraelLocality | null;
  /** null means active */
  deactivatedAt: string | null;
}

/** Status filter for user listings; omitted = all users. */
export type UserStatusFilter = 'active' | 'inactive';

export const USER_STATUS_FILTERS: readonly UserStatusFilter[] = ['active', 'inactive'];

export interface PaginatedUsersResponse {
  items: UserListItem[];
  page: number;
  limit: number;
  total: number;
}

/** `GET /auth/users` query. Backend: `ListUsersQueryDto implements ListUsersQuery`. */
export interface ListUsersQuery {
  page?: number;
  limit?: number;
  /** Omitted = all users. */
  status?: UserStatusFilter;
  /** Case-insensitive match on first name, last name, full name, or email. */
  search?: string;
}
