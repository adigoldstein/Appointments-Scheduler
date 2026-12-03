import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatSidenavModule } from '@angular/material/sidenav';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { AssistantLauncherComponent, clearStoredHistory } from '@app/shared/assistant-components';
import { AuthApiService, SessionStore } from '@app/shared/auth';
import { Role } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiHeaderComponent } from '@app/ui/header';
import { ShellNavigationService } from './shell-navigation.service';

const DESKTOP_BREAKPOINT = '(min-width: 900px)';

/** App layout: side nav, header and the routed page. Layout state only; logic lives in services. */
@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    AssistantLauncherComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatSidenavModule,
    UiButtonComponent,
    UiHeaderComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly authApi = inject(AuthApiService);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);

  protected readonly navigation = inject(ShellNavigationService);

  protected readonly sidenavOpen = signal(false);

  /** The assistant is for Clients only (the floating button shows on every Client page). */
  protected readonly isClient = computed(() => this.session.user()?.role === Role.CLIENT);

  protected readonly isDesktop = toSignal(
    this.breakpointObserver.observe(DESKTOP_BREAKPOINT).pipe(map((state) => state.matches)),
    { initialValue: this.breakpointObserver.isMatched(DESKTOP_BREAKPOINT) },
  );

  protected toggleNav(): void {
    this.sidenavOpen.update((open) => !open);
  }

  protected onNavLinkClick(): void {
    if (!this.isDesktop()) {
      this.sidenavOpen.set(false);
    }
  }

  protected onLogout(): void {
    // The chat history must not outlive the session.
    clearStoredHistory();
    this.authApi
      .logout()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.router.navigateByUrl('/auth'));
  }
}
