import { TestBed } from '@angular/core/testing';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { provideTestTranslations } from '../../../testing/test-providers';
import { appConfig } from '../../app.config';
import { LocalizedPaginatorIntl } from './paginator-intl';

const LRI = '\u2066';
const PDI = '\u2069';

function paginator(lang: 'ar' | 'en'): MatPaginatorIntl {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...provideTestTranslations(lang),
      { provide: MatPaginatorIntl, useClass: LocalizedPaginatorIntl },
    ],
  });
  return TestBed.inject(MatPaginatorIntl);
}

describe('LocalizedPaginatorIntl', () => {
  it("is the paginator the app installs, not Material's English default", () => {
    const provider = (appConfig.providers as { provide?: unknown; useClass?: unknown }[]).find(
      (entry) => entry?.provide === MatPaginatorIntl,
    );
    expect(provider?.useClass).toBe(LocalizedPaginatorIntl);
  });

  it('labels the page size in the dashboard language', () => {
    expect(paginator('en').itemsPerPageLabel).toBe('Items per page');
    expect(paginator('ar').itemsPerPageLabel).toBe('عناصر في الصفحة');
  });

  it('keeps the numbers in order inside an Arabic range', () => {
    const expected = `${LRI}1${PDI} – ${LRI}3${PDI}`;
    expect(paginator('en').getRangeLabel(0, 20, 3)).toBe(`${expected} of ${LRI}3${PDI}`);
    expect(paginator('ar').getRangeLabel(0, 20, 3)).toBe(`${expected} من ${LRI}3${PDI}`);
  });

  it('counts the range from the second page onwards', () => {
    expect(paginator('en').getRangeLabel(1, 20, 45)).toBe(
      `${LRI}21${PDI} – ${LRI}40${PDI} of ${LRI}45${PDI}`,
    );
  });

  it('says zero rather than one to zero when the list is empty', () => {
    expect(paginator('en').getRangeLabel(0, 20, 0)).toBe(`0 of ${LRI}0${PDI}`);
    expect(paginator('ar').getRangeLabel(0, 20, 0)).toBe(`0 من ${LRI}0${PDI}`);
  });

  it('follows a language change on an open paginator', async () => {
    const intl = paginator('en');
    expect(intl.itemsPerPageLabel).toBe('Items per page');
    await firstValueFrom(TestBed.inject(TranslateService).use('ar'));
    expect(intl.itemsPerPageLabel).toBe('عناصر في الصفحة');
    expect(intl.getRangeLabel(0, 20, 3)).toBe(`${LRI}1${PDI} – ${LRI}3${PDI} من ${LRI}3${PDI}`);
  });
});
