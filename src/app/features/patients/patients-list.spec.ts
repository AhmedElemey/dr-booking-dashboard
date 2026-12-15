import { answer, setupPage, texts } from '../../../testing/phase2';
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

  it('keeps a long name whole in the title while the cell cuts it to one line', async () => {
    const longName = 'أحمد مصطفى عبد الرحمن '.repeat(10).trim();
    const h = await open([row({ fullName: longName })]);
    const link = h.el.querySelector('tbody tr td a.name') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe(longName);
    expect(link.getAttribute('title')).toBe(longName);
  });
});
