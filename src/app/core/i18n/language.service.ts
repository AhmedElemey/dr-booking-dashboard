import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Direction, Directionality } from '@angular/cdk/bidi';
import { DateAdapter } from '@angular/material/core';
import { TranslateService } from '@ngx-translate/core';

import { FeaturesService } from '../config/features.service';

export type AppLanguage = 'ar' | 'en';

const LANGUAGE_KEY = 'drbooking.language';

/** The page title in the language that has just loaded, when the translation really has one. */
export function applyDocumentTitle(
  translate: Pick<TranslateService, 'instant'>,
  doc: { title: string },
): void {
  const title = translate.instant('app.title');
  if (title && title !== 'app.title') doc.title = title;
}

/** Separator for lists written into a sentence: the Arabic comma in Arabic, a plain comma in English. */
export function listSeparator(language: AppLanguage): string {
  return language === 'ar' ? '، ' : ', ';
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly directionality = inject(Directionality);
  private readonly features = inject(FeaturesService);
  private readonly dateAdapter = inject<DateAdapter<unknown>>(DateAdapter, { optional: true });

  readonly language = signal<AppLanguage>('ar');
  readonly direction = computed<Direction>(() => (this.language() === 'ar' ? 'rtl' : 'ltr'));
  /** List separator that follows the page language, for summaries built in code. */
  readonly listSeparator = computed(() => listSeparator(this.language()));

  constructor() {
    // englishLanguage off: the clinic is Arabic only, whatever was remembered or switched to.
    effect(() => {
      if (!this.features.englishLanguage() && this.language() !== 'ar') this.use('ar');
    });
  }

  /** The remembered language (a per-browser convenience), Arabic by default. */
  stored(): AppLanguage {
    if (!this.features.englishLanguage()) return 'ar';
    try {
      return localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  }

  use(language: AppLanguage) {
    this.language.set(language);
    this.document.documentElement.lang = language;
    this.document.documentElement.dir = this.direction();
    // Overlays (dialogs, menus, selects) read the root Directionality, which is otherwise
    // only sampled once at startup.
    this.directionality.valueSignal.set(this.direction());
    // Western digits in both languages (matches clinic-time.ts); day-first week layout.
    this.dateAdapter?.setLocale(language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // Storage unavailable: the choice just is not remembered.
    }
    const loaded = this.translate.use(language);
    // Callers (the header toggle among them) switch language without subscribing to the
    // returned stream, so the title is applied here; in a pipe it only ran for callers that
    // subscribed and the tab kept the previous language's title.
    loaded.subscribe(() => applyDocumentTitle(this.translate, this.document));
    return loaded;
  }

  toggle(): void {
    this.use(this.language() === 'ar' ? 'en' : 'ar');
  }
}
