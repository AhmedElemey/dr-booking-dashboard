import { answer, setupPage, texts } from '../../../testing/phase2';
import { ClinicProcedure } from '../../core/api/phase2.models';
import { Procedures } from './procedures';

/**
 * item 3: the clinic's price list. The doctor reads it, the clinic admin changes it, and the price the doctor sees is
 * the clinic's own one price per treatment, not his own.
 */
describe('Procedure price list', () => {
  const row = (over: Partial<ClinicProcedure> = {}): ClinicProcedure => ({
    id: 'proc-1',
    nameAr: 'حشو تجميلي',
    nameEn: 'Composite filling',
    priceEgp: 700,
    isActive: true,
    sortOrder: 20,
    ...over,
  });

  async function open(rows: ClinicProcedure[], options: { doctor?: boolean } = {}) {
    const h = setupPage(Procedures, options.doctor
      ? { role: 'Doctor', doctorId: 'doc-sara' }
      : { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/procedures', rows);
    await h.settle();
    return h;
  }

  it('reads each treatment in the reader language with its price in pounds', async () => {
    const h = await open([row(), row({ id: 'proc-2', nameAr: 'خلع بسيط', nameEn: 'Simple extraction', priceEgp: 400, sortOrder: 40 })]);
    const cells = texts(h.el, 'tbody tr td');
    expect(cells[0]).toContain('Composite filling');
    expect(cells[0]).toContain('حشو تجميلي');
    expect(cells[1]).toContain('700');
    expect(cells[3]).toContain('Offered');
  });

  it('lets the clinic admin add and edit a treatment', async () => {
    const h = await open([row()]);
    const add = h.el.querySelector('.page-title button') as HTMLButtonElement;
    expect(add.textContent).toContain('Add treatment');
    expect(h.el.querySelector('tbody tr td.actions-cell button')).not.toBeNull();
  });

  it('gives the doctor no way to change the clinic prices', async () => {
    const h = await open([row()], { doctor: true });
    expect(h.el.querySelector('.page-title button')).toBeNull();
    expect(h.el.querySelector('tbody tr td.actions-cell')).toBeNull();
    expect(h.el.textContent).toContain('only the clinic admin changes them');
  });

  it('narrows the list by either name', async () => {
    const h = await open([
      row(),
      row({ id: 'proc-2', nameAr: 'خلع بسيط', nameEn: 'Simple extraction', priceEgp: 400 }),
    ]);
    const search = h.el.querySelector('input[type="text"], input:not([type])') as HTMLInputElement;
    search.value = 'خلع';
    search.dispatchEvent(new Event('input'));
    await h.settle();
    const rows = h.el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Simple extraction');
  });

  it('says a stopped treatment is off the list instead of hiding it', async () => {
    const h = await open([row({ isActive: false })]);
    expect(texts(h.el, 'tbody tr td')[3]).toContain('Stopped');
  });
});
