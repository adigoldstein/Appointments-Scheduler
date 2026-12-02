import { Route } from '@angular/router';
import { ShellComponent } from '@app/feature-shell';
import { authGuard, onboardingGuard } from '@app/shared/auth';
import { Role } from '@app/shared/types';

// Each role works on its own area only (docs/adr/0010-role-scoped-data.md): an Admin manages
// Providers, a Provider works on their own schedule and Clients, a Client on their own pages.
// The exact-role authGuard on each top-level area is the only access check the routes need.
const providerArea = () =>
  import('@app/feature-provider').then((m) => m.featureProviderRoutes);
const clientArea = () =>
  import('@app/feature-client').then((m) => m.featureClientRoutes);
const userFormPage = () =>
  import('@app/feature-users').then((m) => m.featureUserFormRoutes);
const usersListPage = () =>
  import('@app/feature-users').then((m) => m.featureUsersListRoutes);
const scheduleSettingsPage = () =>
  import('@app/feature-schedule').then((m) => m.featureScheduleSettingsRoutes);
const scheduleRecurringPage = () =>
  import('@app/feature-schedule').then((m) => m.featureScheduleRecurringRoutes);
const scheduleWeekPage = () =>
  import('@app/feature-schedule').then((m) => m.featureScheduleWeekRoutes);

export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'auth',
  },
  {
    path: 'auth',
    loadChildren: () =>
      import('@app/feature-auth').then((m) => m.featureAuthRoutes),
  },
  {
    path: '',
    component: ShellComponent,
    children: [
      {
        path: 'admin',
        canActivate: [authGuard],
        data: { role: Role.ADMIN },
        children: [
          {
            path: 'providers/new',
            data: { mode: 'provider' },
            loadChildren: userFormPage,
          },
          {
            path: 'providers/:userId/edit',
            data: { mode: 'edit-provider' },
            loadChildren: userFormPage,
          },
          {
            path: 'providers',
            data: { mode: 'providers' },
            loadChildren: usersListPage,
          },
          // The Admin's home is the Providers list: an Admin manages Providers and nothing else.
          { path: '', pathMatch: 'full', redirectTo: 'providers' },
        ],
      },
      {
        path: 'provider',
        canActivate: [authGuard],
        data: { role: Role.PROVIDER },
        children: [
          {
            path: 'clients/new',
            data: { mode: 'client' },
            loadChildren: userFormPage,
          },
          {
            path: 'clients/:userId/edit',
            data: { mode: 'edit-client' },
            loadChildren: userFormPage,
          },
          { path: 'clients', data: { mode: 'clients' }, loadChildren: usersListPage },
          {
            path: 'schedule',
            canActivate: [onboardingGuard],
            loadChildren: scheduleWeekPage,
          },
          {
            path: 'recurring',
            canActivate: [onboardingGuard],
            loadChildren: scheduleRecurringPage,
          },
          {
            path: 'schedule-settings',
            canActivate: [onboardingGuard],
            loadChildren: scheduleSettingsPage,
          },
          { path: '', loadChildren: providerArea },
        ],
      },
      {
        path: 'client',
        canActivate: [authGuard],
        data: { role: Role.CLIENT },
        loadChildren: clientArea,
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'auth',
  },
];
