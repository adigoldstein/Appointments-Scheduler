import { Route } from '@angular/router';
import { onboardingGuard } from '@app/shared/auth';
import { ProviderOverviewPageComponent } from './pages/provider-overview.page';
import { ProviderSettingsPageComponent } from './pages/provider-settings.page';

export const featureProviderRoutes: Route[] = [
  {
    path: 'settings',
    component: ProviderSettingsPageComponent,
  },
  {
    path: '',
    canActivate: [onboardingGuard],
    children: [
      {
        path: '',
        component: ProviderOverviewPageComponent,
      },
    ],
  },
];
