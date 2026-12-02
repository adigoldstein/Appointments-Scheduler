import { Injectable, computed, inject } from '@angular/core';
import { SessionStore, homeRouteForRole } from '@app/shared/auth';
import { NAV_ITEMS_BY_ROLE, ROLE_LABELS, resolveNavPath } from '@app/shared/navigation';
import { Role } from '@app/shared/types';
import type { NavLink } from './shell-navigation.types';

/** What the shell's side nav shows. Only the shell uses it, so it lives next to it (ADR-0007). */
@Injectable({ providedIn: 'root' })
export class ShellNavigationService {
  private readonly session = inject(SessionStore);

  readonly userDisplayName = this.session.displayName;

  /** Under the name: the role for Provider/Admin; for a Client the Provider's business name (empty when unknown, never the role). */
  readonly userSubtitle = computed(() => {
    const user = this.session.user();

    if (!user) {
      return '';
    }

    if (user.role === Role.CLIENT) {
      return user.providerBusinessName ?? '';
    }

    return ROLE_LABELS[user.role];
  });

  /** The logged-in user's own area links; every role works on its own data only. */
  readonly links = computed<NavLink[]>(() => {
    const role = this.session.user()?.role;

    if (!role) {
      return [];
    }

    const baseUrl = homeRouteForRole(role);
    return NAV_ITEMS_BY_ROLE[role].map((item) => ({
      label: item.label,
      path: resolveNavPath(baseUrl, item),
    }));
  });
}
