import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import {
  ASSISTANT_PROVIDER_TEXT,
  ASSISTANT_TEXT,
  AssistantLauncherComponent,
  clearStoredHistory,
} from '@app/shared/assistant-components';
import { AuthApiService, SessionStore } from '@app/shared/auth';
import { NoteStore } from '@app/shared/notes';
import { Role } from '@app/shared/types';
import { UiButtonComponent } from '@app/ui/button';
import { UiHeaderComponent } from '@app/ui/header';
import { UiNoteComponent } from '@app/ui/note';
import { ShellNavigationService } from './shell-navigation.service';

const DESKTOP_BREAKPOINT = '(min-width: 900px)';

/** App layout: side nav, header and the routed page. Layout state only; logic lives in services. */
@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    AssistantLauncherComponent,
    CdkTrapFocus,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    UiButtonComponent,
    UiHeaderComponent,
    UiNoteComponent,
  ],
  host: { class: 'paper' },
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly authApi = inject(AuthApiService);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);

  protected readonly navigation = inject(ShellNavigationService);
  protected readonly notes = inject(NoteStore);

  protected readonly sidenavOpen = signal(false);

  /** On a phone the menu is a drawer over the page; on a desktop it is part of the layout. */
  protected readonly drawerOpen = computed(() => !this.isDesktop() && this.sidenavOpen());
  protected readonly navVisible = computed(() => this.isDesktop() || this.sidenavOpen());

  /** The element that had focus when the drawer opened; it gets focus back when the drawer closes. */
  private opener: HTMLElement | null = null;

  /** The assistant is for Clients and Providers (its own tools each); the floating button shows on every page of theirs. */
  protected readonly hasAssistant = computed(() => {
    const role = this.session.user()?.role;
    return role === Role.CLIENT || role === Role.PROVIDER;
  });

  protected readonly assistantCopy = computed(() =>
    this.session.user()?.role === Role.PROVIDER ? ASSISTANT_PROVIDER_TEXT : ASSISTANT_TEXT,
  );

  protected readonly isDesktop = toSignal(
    this.breakpointObserver.observe(DESKTOP_BREAKPOINT).pipe(map((state) => state.matches)),
    { initialValue: this.breakpointObserver.isMatched(DESKTOP_BREAKPOINT) },
  );

  protected toggleNav(): void {
    if (this.sidenavOpen()) {
      this.closeNav();
      return;
    }
    this.opener = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
    this.sidenavOpen.set(true);
  }

  protected closeNav(): void {
    if (!this.sidenavOpen()) {
      return;
    }
    this.sidenavOpen.set(false);
    this.opener?.focus();
    this.opener = null;
  }

  protected onNavLinkClick(): void {
    if (!this.isDesktop()) {
      // The link was clicked, so the page changes: focus goes to the new page, not back to the toggle.
      this.opener = null;
      this.closeNav();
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
