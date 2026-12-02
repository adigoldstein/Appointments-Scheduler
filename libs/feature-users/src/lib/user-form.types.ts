/**
 * Create: `client` (a Provider adds one of their own Clients), `provider` (an Admin adds a Provider).
 * Edit (route has `:userId`): `edit-client`, `edit-provider`.
 */
export type UserFormMode = 'client' | 'provider' | 'edit-client' | 'edit-provider';

/** Edit mode, before the form can be shown. Create mode is always `ready`. */
export type UserFormLoadState = 'loading' | 'ready' | 'not-found' | 'error';
