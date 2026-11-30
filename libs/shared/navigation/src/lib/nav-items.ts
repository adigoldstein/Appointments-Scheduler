import { Role } from '@app/shared/types';
import type { NavItem } from './nav-items.types';

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  [Role.ADMIN]: 'מנהל מערכת',
  [Role.PROVIDER]: 'נותן שירות',
  [Role.CLIENT]: 'לקוח',
};

/** Nav per area (the pages on screen), not per logged-in role — an Admin acting for a Provider sees the Provider nav. */
export const NAV_ITEMS_BY_AREA: Readonly<Record<Role, readonly NavItem[]>> = {
  [Role.ADMIN]: [
    { label: 'סקירה כללית', path: '' },
    { label: 'נותני שירות', path: 'providers' },
    { label: 'הוספת משתמש', path: 'users/new' },
  ],
  [Role.PROVIDER]: [
    { label: 'סקירה כללית', path: '' },
    { label: 'יומן', path: 'schedule' },
    { label: 'תורים חוזרים', path: 'recurring' },
    { label: 'לקוחות', path: 'clients' },
    { label: 'הוספת לקוח', path: 'clients/new' },
    { label: 'הגדרות תורים', path: 'schedule-settings' },
    { label: 'פרטי העסק', path: 'settings' },
  ],
  [Role.CLIENT]: [
    { label: 'סקירה כללית', path: '' },
    { label: 'קביעת תור', path: 'book' },
    { label: 'התורים שלי', path: 'appointments' },
  ],
};

export function resolveNavPath(areaBaseUrl: string, item: NavItem): string {
  return item.path ? `${areaBaseUrl}/${item.path}` : areaBaseUrl;
}
