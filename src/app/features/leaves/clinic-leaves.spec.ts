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

describe('ClinicLeaves add form', () => {
  it('does not show the cleared doctor required error after a successful add', async () => {
    const { h, c } = open();
    const form = c['form'];
    form.patchValue({ doctorId: 'd1', fromDate: '2027-02-10', toDate: '2027-02-12', reason: '' });
    form.controls.doctorId.markAsTouched();
    c['add']();

    const post = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/dashboard/doctors/d1/leaves'));
    post.flush({
      id: 'l1', doctorId: 'd1', fromDate: '2027-02-10', toDate: '2027-02-12', reason: null, isActive: true,
      createdAt: '2027-01-01T09:00:00Z', createdByUserId: 'u1', cancelledAt: null, cancelledByUserId: null, cancelNote: null,
    });
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctor-leaves')).flush([]);
    await h.settle();

    expect(form.controls.doctorId.value).toBe('');
    expect(form.controls.doctorId.untouched).toBe(true);
    expect(h.el.querySelector('mat-form-field')?.textContent).not.toContain('This field is required');
  });

  it('still shows the required error after an invalid submit touches the doctor field', () => {
    const { h, c } = open();
    c['add']();
    h.fixture.detectChanges();
    expect(c['form'].controls.doctorId.touched).toBe(true);
    expect(h.el.querySelector('mat-form-field')?.textContent).toContain('This field is required');
  });
});
