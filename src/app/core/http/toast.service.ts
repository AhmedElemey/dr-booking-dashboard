import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';

import { FeaturesService } from '../config/features.service';
import {
  couponReasonKey,
  errorCode,
  errorMessageKey,
  problemOf,
  transitionDetailKey,
  validationMessages,
} from './error-codes';

const TOAST_DURATION_MS = 5000;
/** The most field messages one toast carries. */
const MAX_DETAILS = 3;
/** Long enough to read a code and type it, and the message can still be closed by hand. */
const REVEAL_DURATION_MS = 30000;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly translate = inject(TranslateService);
  private readonly features = inject(FeaturesService);

  success(key: string, params?: object): void {
    this.open(this.translate.instant(key, params), 'toast-success');
  }

  /**
   * A message the user has to read and act on, such as a code to type. It stays on screen far
   * longer than a normal toast so the value cannot disappear before it is used.
   */
  reveal(key: string, params?: object): void {
    this.open(this.translate.instant(key, params), 'toast-reveal', REVEAL_DURATION_MS);
  }

  /** Clears whatever is on screen: a reveal whose value has been used is noise after the next step. */
  dismiss(): void {
    this.snackBar.dismiss();
  }

  /** A client-side problem (not an API failure) shown in the error style. */
  failure(key: string): void {
    this.open(this.translate.instant(key), 'toast-error');
  }

  /** Shows the localized message for an API failure (keyed by its `code`). */
  error(error: unknown): void {
    const code = errorCode(error);
    if (code === 'FEATURE_DISABLED') {
      const feature = problemOf(error)?.feature;
      this.features.reportDisabled(feature);
      const name = this.translate.instant(`features.names.${feature}`);
      this.open(
        this.translate.instant(errorMessageKey(code), {
          feature: name.startsWith('features.names.') ? (feature ?? '') : name,
        }),
        'toast-error',
      );
      return;
    }
    if (code === 'INVALID_TRANSITION') {
      // The API says why (for example "The visit has not started yet."). Known reasons are shown
      // in the UI language; any other reason is shown as the API wrote it, when it is
      // in that language too.
      const detail = problemOf(error)?.detail;
      if (typeof detail === 'string' && detail.trim().length > 0) {
        const known = transitionDetailKey(detail);
        if (known) {
          const params = known.status
            ? { status: this.translate.instant(`status.${known.status}`) }
            : undefined;
          this.open(this.translate.instant(known.key, params), 'toast-error');
          return;
        }
        if (this.readable(detail)) {
          this.open(detail, 'toast-error');
          return;
        }
      }
    }
    const key = (code === 'COUPON_INVALID' && couponReasonKey(error)) || errorMessageKey(code);
    let message = this.translate.instant(key);
    if (code === 'VALIDATION_FAILED') {
      // The API names the offending field (e.g. "This date is already a holiday.").
      const details = validationMessages(error, Infinity)
        .filter((text) => this.readable(text))
        .slice(0, MAX_DETAILS);
      if (details.length > 0) message = `${message} ${details.join(' ')}`;
    }
    this.open(message, 'toast-error');
  }

  /**
   * Whether a text of the API's can stand in the interface as it is. Most of its field checks are written in English
   * only, and an Arabic screen shows its own general sentence rather than an English one beside it.
   */
  private readable(text: string): boolean {
    return this.translate.getCurrentLang() !== 'ar' || /\p{Script=Arabic}/u.test(text);
  }

  private open(message: string, panelClass: string, duration = TOAST_DURATION_MS): void {
    this.snackBar.open(message, this.translate.instant('common.close'), {
      duration,
      panelClass,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });
  }
}
