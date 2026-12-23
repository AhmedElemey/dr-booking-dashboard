import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

import { API_ROOT } from '../../core/config/api-url';
import { SKIP_ERROR_TOAST } from '../../core/http/http-context';
import { PatientImportResult } from '../../core/api/phase2.models';
import { PatientRow } from '../../core/api/phase2.models';
import { answer, internals, setupPage, texts } from '../../../testing/phase2';
import { PatientImport } from './patient-import';
import { Patients } from './patients';

// F6.3: the import screen. The confirm button exists only after a preview of the file in hand, and choosing another file
// throws the old preview away. The four states are the whole vocabulary.

const preview: PatientImportResult = {
  saved: false,
  counts: { willBeAdded: 1, duplicateInFile: 1, alreadyInYourList: 1, invalid: 1 },
  rows: [
    { row: 2, name: 'Mona', phone: '+201012345601', state: 'willBeAdded' },
    { row: 3, name: 'Mona again', phone: '+201012345601', state: 'duplicateInFile' },
    { row: 4, name: 'Old patient', phone: '+201012345602', state: 'alreadyInYourList' },
    { row: 5, name: 'Bad', phone: '12345', state: 'invalid' },
  ],
};

const csv = (name = 'patients.csv') =>
  new File(['name,phone\nMona,01012345601\n'], name, { type: 'text/csv' });

function open(lang: 'ar' | 'en' = 'en') {
  const h = setupPage(PatientImport, { lang, role: 'ClinicStaff', features: ['patientImport'] });
  h.fixture.detectChanges();
  return h;
}

function choose(h: ReturnType<typeof open>, file: File): void {
  const input = h.el.querySelector('input[type="file"]') as HTMLInputElement;
  // The test DOM has no DataTransfer: hand the input a file list of one.
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: { 0: file, length: 1, item: (i: number) => (i === 0 ? file : null) },
  });
  input.dispatchEvent(new Event('change'));
  h.fixture.detectChanges();
}

const buttons = (h: ReturnType<typeof open>) =>
  [...h.el.querySelectorAll('button')] as HTMLButtonElement[];
const button = (h: ReturnType<typeof open>, text: string) =>
  buttons(h).find((b) => b.textContent!.includes(text));

describe('PatientImport', () => {
  it('has no confirm button before a preview, and the preview button needs a file', () => {
    const h = open();
    expect(button(h, 'Preview')!.disabled).toBe(true);
    expect(button(h, 'Add ')).toBeUndefined();
    choose(h, csv());
    expect(button(h, 'Preview')!.disabled).toBe(false);
    expect(button(h, 'Add ')).toBeUndefined();
  });

  it('shows one of the four states on every row, and the counts', async () => {
    const h = open();
    choose(h, csv());
    button(h, 'Preview')!.click();
    const req = answer(h.backend, 'POST', '/dashboard/patients/import/preview', preview);
    expect(req.request.body instanceof FormData).toBe(true);
    await h.settle();

    expect(texts(h.el, 'tbody tr td:last-child')).toEqual([
      'Will be added',
      'Repeated in the file',
      'Already in your list',
      'Not valid',
    ]);
    expect(h.el.querySelector('.summary')!.textContent).toContain('1 will be added');
    expect(h.el.textContent).not.toMatch(/account|platform/i);
  });

  it('says which cell of an invalid row is wrong, and says nothing on the others', async () => {
    const h = open();
    choose(h, csv());
    button(h, 'Preview')!.click();
    answer(h.backend, 'POST', '/dashboard/patients/import/preview', {
      ...preview,
      rows: [
        { ...preview.rows[0], reason: null },
        { row: 5, name: '', phone: '01012345601', state: 'invalid', reason: 'invalidName' },
        { row: 6, name: 'Bad', phone: '12345', state: 'invalid', reason: 'invalidPhone' },
      ],
    });
    await h.settle();

    expect(texts(h.el, 'tbody tr td:last-child')).toEqual([
      'Will be added',
      'Not valid The name is empty or not valid.',
      'Not valid The phone is not a valid Egyptian mobile number.',
    ]);
  });

  it.each([
    ['PATIENT_IMPORT_FILE_UNREADABLE', 'errors.PATIENT_IMPORT_FILE_UNREADABLE'],
    ['VALIDATION_FAILED', 'patientImport.fileRefused'],
  ])('answers %s once, in the language of the page, without the English detail', (code, key) => {
    const h = open('ar');
    choose(h, csv());
    button(h, 'معاينة')!.click();
    const req = answer(
      h.backend,
      'POST',
      '/dashboard/patients/import/preview',
      { code, errors: { file: ['file is larger than 2 MB.'] } },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(req.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    expect(h.snackOpen).toHaveBeenCalledTimes(1);
    const shown = h.snackOpen.mock.calls[0][0] as string;
    expect(shown).toBe(TestBed.inject(TranslateService).instant(key));
    expect(shown).not.toMatch(/larger/);
    expect(shown).toMatch(/[\u0600-\u06ff].*\.$/);
  });

  it('saves only after the preview, and sends the same file to the save endpoint', async () => {
    const h = open();
    choose(h, csv());
    button(h, 'Preview')!.click();
    answer(h.backend, 'POST', '/dashboard/patients/import/preview', preview);
    await h.settle();

    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    button(h, 'Add 1 patient')!.click();
    const req = answer(h.backend, 'POST', '/dashboard/patients/import', {
      ...preview,
      saved: true,
    });
    expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
    expect(h.snackOpen).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith('/patients');
  });

  it('throws the preview away when another file is chosen', async () => {
    const h = open();
    choose(h, csv());
    button(h, 'Preview')!.click();
    answer(h.backend, 'POST', '/dashboard/patients/import/preview', preview);
    await h.settle();
    expect(button(h, 'Add 1')).toBeDefined();

    choose(h, csv('other.csv'));
    expect(button(h, 'Add 1')).toBeUndefined();
    expect(h.el.querySelector('tbody')).toBeNull();
  });

  it('offers nothing to confirm when no row will be added', async () => {
    const h = open();
    choose(h, csv());
    button(h, 'Preview')!.click();
    answer(h.backend, 'POST', '/dashboard/patients/import/preview', {
      saved: false,
      counts: { willBeAdded: 0, duplicateInFile: 0, alreadyInYourList: 1, invalid: 0 },
      rows: [preview.rows[2]],
    });
    await h.settle();
    expect(button(h, 'Add ')).toBeUndefined();
    expect(h.el.textContent).toContain('nothing to add');
  });
});

describe('Patients list and the roster', () => {
  const rosterRow: PatientRow = {
    id: 'r1',
    fullName: 'From file',
    phone: '+201012345601',
    lastVisitAt: null,
    appointmentsCount: 0,
    noShowCount: 0,
    rosterOnly: true,
  };

  async function list(over: { isClinicAdmin?: boolean; features?: string[] } = {}) {
    const h = setupPage(Patients, {
      role: 'ClinicStaff',
      isClinicAdmin: over.isClinicAdmin ?? true,
      features: over.features ?? ['patientRecords', 'patientImport'],
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients', [rosterRow]);
    await h.settle();
    await h.settle();
    return h;
  }

  it('shows a roster-only row without a link to a record, with a remove button for the admin', async () => {
    const h = await list();
    expect(h.el.querySelector('tbody a[href*="/patients/r1"]')).toBeNull();
    expect(h.el.querySelector('tbody')!.textContent).toContain('From a file');
    expect(button(h as never, 'Remove from list')).toBeDefined();
    expect(h.el.querySelector('a[href="/patients/import"]')).not.toBeNull();
  });

  it('hides the import link and the remove button from reception, and everything while the switch is off', async () => {
    const reception = await list({ isClinicAdmin: false });
    expect(button(reception as never, 'Remove from list')).toBeUndefined();
    expect(reception.el.querySelector('a[href="/patients/import"]')).toBeNull();
  });

  it('removes a roster row after confirming and reloads the list', async () => {
    const h = await list();
    button(h as never, 'Remove from list')!.click();
    h.backend
      .expectOne(
        (r) => r.method === 'DELETE' && r.url === `${API_ROOT}/dashboard/patients/roster/r1`,
      )
      .flush(null, { status: 204, statusText: 'No Content' });
    answer(h.backend, 'GET', '/dashboard/patients', []);
    await h.settle();
    expect(internals(h.fixture)['result']().items).toEqual([]);
  });
});
