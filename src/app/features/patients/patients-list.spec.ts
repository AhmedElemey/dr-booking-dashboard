import { answer, flushDoctors, internals, setupPage, texts } from '../../../testing/phase2';
import { PatientRow } from '../../core/api/phase2.models';
import { Patients } from './patients';

/**
 * D-07: the patients list repeated the phone in the name column for a patient with no name, and a
 * bare "-" for the last visit on every row, which read as a broken column rather than "no visit yet".
 */
describe('Patients list rows', () => {
  const row = (over: Partial<PatientRow> = {}): PatientRow => ({
    id: 'p1',
    fullName: 'أحمد مصطفى',
    phone: '+201001234567',
    lastVisitAt: '2026-11-10T09:00:00Z',
    appointmentsCount: 3,
    noShowCount: 0,
    ...over,
  });

  async function open(rows: PatientRow[]) {
    const h = setupPage(Patients, { role: 'ClinicStaff', features: ['patientRecords'] });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients', rows);
    await h.settle();
    await h.settle();
    return h;
  }

  it('says the patient has no name instead of repeating the phone in the name column', async () => {
    const h = await open([row({ fullName: null })]);
    const cells = texts(h.el, 'tbody tr td');
    expect(cells[0]).toContain('No name');
    // The phone still has its own column.
    expect(cells[1]).toContain('+201001234567');
  });

  it('says there is no completed visit instead of a bare dash', async () => {
    const h = await open([row({ lastVisitAt: null, appointmentsCount: 0 })]);
    const cells = texts(h.el, 'tbody tr td');
    expect(cells[2]).toContain('No completed visit');
    expect(cells[2]).not.toBe('-');
  });

  it('still shows the date when there is one', async () => {
    const h = await open([row()]);
    const cells = texts(h.el, 'tbody tr td');
    expect(cells[2]).toContain('10 Nov');
    expect(cells[2]).not.toContain('No completed visit');
  });

  // Item 2 of the clinic requests: a clinic with several doctors can read one doctor's patients.
  it('narrows the list to the doctor picked and asks the API for that doctor', async () => {
    const h = setupPage(Patients, { role: 'ClinicStaff', features: ['patientRecords'] });
    h.fixture.detectChanges();
    flushDoctors(h.backend, [
      { id: 'd1', nameAr: 'د سارة', nameEn: 'Dr Sara' },
      { id: 'd2', nameAr: 'د منى', nameEn: 'Dr Mona' },
    ]);
    answer(h.backend, 'GET', '/dashboard/patients', [row()]);
    await h.settle();
    await h.settle();

    internals(h.fixture)['pickDoctor']('d1');
    h.fixture.detectChanges();

    const narrowed = h.backend.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/dashboard/patients') && r.params.get('doctorId') === 'd1',
    );
    narrowed.flush([row({ id: 'p2', fullName: 'منى فتحي' })]);
    await h.settle();

    expect(texts(h.el, 'tbody tr td')[0]).toContain('منى فتحي');
  });

  // A doctor's own list is already his patients, so the picker would only offer one answer.
  it('hides the doctor filter from a doctor', async () => {
    const h = setupPage(Patients, { role: 'Doctor', doctorId: 'd1', features: ['patientRecords'] });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients', [row()]);
    await h.settle();
    await h.settle();

    expect(h.el.textContent).not.toContain('Doctor');
  });

  it('keeps a long name whole in the title while the cell cuts it to one line', async () => {
    const longName = 'أحمد مصطفى عبد الرحمن '.repeat(10).trim();
    const h = await open([row({ fullName: longName })]);
    const link = h.el.querySelector('tbody tr td a.name') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe(longName);
    expect(link.getAttribute('title')).toBe(longName);
  });
});
