import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { Membership } from '../../core/api/models';
import { roleKey } from '../../core/auth/role-key';
import { AuthService } from '../../core/auth/auth.service';
import { homeFor } from '../../core/auth/guards';
import { BrandService } from '../../core/config/brand.service';
import { errorCode, errorMessageKey } from '../../core/http/error-codes';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { LanguageToggle } from '../../shared/language-toggle';

/**
 * The clinic a session answers for. An account with memberships in more than one clinic lands here
 * after signing in: every screen behind this choice is clinic-scoped, so the choice is made before
 * anything loads. The token pair from `POST /auth/clinic` replaces the one from sign-in.
 */
@Component({
  selector: 'app-choose-clinic',
  imports: [MatButton, MatIcon, MatProgressSpinner, TranslatePipe, LanguageToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './choose-clinic.html',
  styleUrl: './choose-clinic.scss',
})
export class ChooseClinic {
  protected readonly roleKey = roleKey;
  protected readonly auth = inject(AuthService);
  protected readonly brand = inject(BrandService);
  protected readonly languages = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** The clinic being opened, so only its own button shows progress. */
  protected readonly busy = signal<string | null>(null);
  protected readonly errorKey = signal<string | null>(null);

  protected name(membership: Membership): string {
    return localized(this.languages.language(), membership.clinicNameAr, membership.clinicNameEn);
  }

  protected isCurrent(membership: Membership): boolean {
    return membership.clinicId === this.auth.user()?.clinicId;
  }

  protected choose(membership: Membership): void {
    if (this.busy()) return;
    this.busy.set(membership.clinicId);
    this.errorKey.set(null);
    this.auth.chooseClinic(membership.clinicId).subscribe({
      next: (user) => {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        void this.router.navigateByUrl(
          returnUrl?.startsWith('/') ? returnUrl : homeFor(user.role),
        );
      },
      error: (error: unknown) => {
        this.busy.set(null);
        this.errorKey.set(errorMessageKey(errorCode(error)));
      },
    });
  }
}
