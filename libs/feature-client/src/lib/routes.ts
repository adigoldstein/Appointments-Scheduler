import { Route } from '@angular/router';

export const featureClientRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/client-overview.page').then((m) => m.ClientOverviewPageComponent),
  },
  {
    path: 'book',
    loadComponent: () => import('./pages/client-booking.page').then((m) => m.ClientBookingPageComponent),
  },
  {
    path: 'appointments',
    loadComponent: () => import('./pages/client-appointments.page').then((m) => m.ClientAppointmentsPageComponent),
  },
];
