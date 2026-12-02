import { Route } from '@angular/router';
import { onboardingGuard } from '@app/shared/auth';
import { ProviderOverviewPageComponent } from './pages/provider-overview.page';
import { ProviderSettingsPageComponent } from './pages/provider-settings.page';

export const featureProviderRoutes: Route[] = [
  {
    path: 'settings',
    title: 'הגדרות | Schedula',
    component: ProviderSettingsPageComponent,
  },
  {
    path: '',
    canActivate: [onboardingGuard],
    children: [
      {
        path: '',
        title: 'סקירה כללית | Schedula',
        component: ProviderOverviewPageComponent,
      },
    ],
  },
];
