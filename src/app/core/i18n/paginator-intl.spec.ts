import { TestBed } from '@angular/core/testing';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { answer, setupPage } from '../../../testing/phase2';
import { provideTestTranslations } from '../../../testing/test-providers';
import { appConfig } from '../../app.config';
import { AdminClinics } from '../../features/admin/admin-clinics';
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
  // #86: the paginator entry point brings the component, its page-size select, the form field and the overlay with it.
  // Provided in app.config it landed in the initial bundle of every screen (856 kB against an 800 kB budget); it belongs
  // to the one screen that has a paginator, in that screen's lazy chunk.
  it('is not provided by the app config, where it would load for every screen', () => {
    const provider = (appConfig.providers as { provide?: unknown }[]).find(
      (entry) => entry?.provide === MatPaginatorIntl,
    );
    expect(provider).toBeUndefined();
  });

  it('is the paginator the clinics screen uses, in the dashboard language', async () => {
    const h = setupPage(AdminClinics, { lang: 'ar', role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/admin/clinics', {
      items: [
        {
          id: 'c1',
          nameAr: 'عيادة',
          nameEn: 'Clinic',
          addressAr: '',
          addressEn: '',
          city: 'Cairo',
          phone: '+20223456789',
          timezone: 'Africa/Cairo',
          isActive: true,
          showPrices: true,
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 3,
    });
    await h.settle();

    const label = h.el.querySelector('mat-paginator .mat-mdc-paginator-page-size-label')!;
    expect(label.textContent!.trim()).toBe('عناصر في الصفحة');
    const range = h.el.querySelector('mat-paginator .mat-mdc-paginator-range-label')!;
    expect(range.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      `${LRI}1${PDI} – ${LRI}3${PDI} من ${LRI}3${PDI}`,
    );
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
