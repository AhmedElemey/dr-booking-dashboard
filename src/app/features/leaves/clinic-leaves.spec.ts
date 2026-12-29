import { internals, setupPage } from '../../../testing/phase2';
import { ClinicLeaves } from './clinic-leaves';

function open() {
  const h = setupPage(ClinicLeaves, { role: 'ClinicStaff', isClinicAdmin: true, features: ['doctorLeave'] });
  h.fixture.detectChanges();
  h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctors')).flush([
    { id: 'd1', nameAr: 'د. سارة', nameEn: 'Dr Sara', isActive: true },
  ]);
  h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctor-leaves')).flush([]);
  return { h, c: internals(h.fixture) };
}

function submitAddForm(h: ReturnType<typeof open>['h']): void {
  h.el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  h.fixture.detectChanges();
}

describe('ClinicLeaves add form', () => {
  it('clears the doctor error state after a successful submitted add', async () => {
    const { h, c } = open();
    const form = c['form'];
    form.patchValue({ doctorId: 'd1', fromDate: '2027-02-10', toDate: '2027-02-12', reason: '' });
    h.fixture.detectChanges();

    submitAddForm(h);
    expect(c['formDirective'].submitted).toBe(true);

    const post = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/dashboard/doctors/d1/leaves'));
    post.flush({
      id: 'l1',
      doctorId: 'd1',
      fromDate: '2027-02-10',
      toDate: '2027-02-12',
      reason: null,
      isActive: true,
      createdAt: '2027-01-01T09:00:00Z',
      createdByUserId: 'u1',
      cancelledAt: null,
      cancelledByUserId: null,
      cancelNote: null,
    });
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctor-leaves')).flush([]);
    await h.settle();

    const doctorField = h.el.querySelector('mat-form-field');
    expect(form.controls.doctorId.value).toBe('');
    expect(form.controls.doctorId.untouched).toBe(true);
    expect(c['formDirective'].submitted).toBe(false);
    expect(doctorField?.textContent).not.toContain('This field is required');
    expect(doctorField?.classList.contains('mat-form-field-invalid')).toBe(false);
  });

  it('shows the required error state after an invalid form submission', () => {
    const { h, c } = open();
    submitAddForm(h);

    const doctorField = h.el.querySelector('mat-form-field');
    expect(c['form'].controls.doctorId.touched).toBe(true);
    expect(doctorField?.textContent).toContain('This field is required');
    expect(doctorField?.classList.contains('mat-form-field-invalid')).toBe(true);
  });
});
