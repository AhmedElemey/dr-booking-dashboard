import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { AppLanguage, LanguageService } from './language.service';

/**
 * Which of a noun's forms goes with a number. Arabic has five that matter here: 1, 2, 3 to 10, 11 to 99, and the
 * rest. Every noun carries all five in both files, so the two languages keep the same keys. Zero reads as the rest.
 */
export function countForm(language: AppLanguage, count: number): string {
  const form = new Intl.PluralRules(language === 'ar' ? 'ar-EG' : 'en').select(count);
  return form === 'zero' ? 'other' : form;
}

/** A number with its noun in the right form: "4 مرضى", "15 مريضًا", "4 patients". */
@Injectable({ providedIn: 'root' })
export class Counted {
  private readonly translate = inject(TranslateService);
  private readonly languages = inject(LanguageService);

  /** `noun` is a key under `counted` in the translation files. */
  text(noun: 'patients' | 'stages' | 'lines' | 'days' | 'slots' | 'treatments', count: number): string {
    return this.translate.instant(`counted.${noun}.${countForm(this.languages.language(), count)}`, {
      count,
    });
  }
}
