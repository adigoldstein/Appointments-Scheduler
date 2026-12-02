import { Route } from '@angular/router';

export const featureClientRoutes: Route[] = [
  {
    path: '',
    title: 'סקירה כללית | Schedula',
    loadComponent: () => import('./pages/client-overview.page').then((m) => m.ClientOverviewPageComponent),
  },
  {
    path: 'book',
    title: 'קביעת תור | Schedula',
    loadComponent: () => import('./pages/client-booking.page').then((m) => m.ClientBookingPageComponent),
  },
  {
    path: 'appointments',
    title: 'התורים שלי | Schedula',
    loadComponent: () => import('./pages/client-appointments.page').then((m) => m.ClientAppointmentsPageComponent),
  },
];
