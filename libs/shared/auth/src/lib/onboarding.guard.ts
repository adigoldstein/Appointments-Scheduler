import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionStore } from './session.store';

/** Sends the Provider's schedule pages to the business details form until onboarding is done. */
export const onboardingGuard: CanActivateFn = () =>
  inject(SessionStore).user()?.hasCompletedOnboarding
    ? true
    : inject(Router).createUrlTree(['/provider/settings']);
