import ar from '../../../../public/i18n/ar.json';
import en from '../../../../public/i18n/en.json';
import { answer, internals, setupPage } from '../../../testing/phase2';
import { PermissionMatrix } from '../../core/api/permissions.models';
import { PERMISSION_CATALOG } from '../../core/mock/mock-permissions';
import { Permissions } from './permissions';

const catalog = [
  {
    key: 'patients.view',
    group: 'patients',
    nameAr: 'رؤية المرضى',
    nameEn: 'See patients',
    descriptionAr: 'قائمة المرضى وملفاتهم',
    descriptionEn: 'The patient list and their files',
    doctorDefault: true,
    staffDefault: true,
    adminHas: true,
  },
  {
    key: 'records.write',
    group: 'records',
    nameAr: 'كتابة السجلات',
    nameEn: 'Write records',
    descriptionAr: 'إدخال في سجل العيادة',
    descriptionEn: 'Entries in the clinic record',
    doctorDefault: true,
    staffDefault: false,
    adminHas: false,
  },
];

const matrix: PermissionMatrix = {
  enabled: true,
  catalog,
  roles: [
    {
      role: 'Doctor',
      permissions: { 'patients.view': true, 'records.write': true },
      defaults: { 'patients.view': true, 'records.write': true },
    },
    {
      role: 'ClinicStaff',
      permissions: { 'patients.view': true, 'records.write': false },
      defaults: { 'patients.view': true, 'records.write': false },
    },
  ],
  members: [
    {
      userId: 'u-doctor',
      fullName: 'Dr Mona Fathy',
      phone: '+201000000002',
      role: 'Doctor',
      isClinicAdmin: false,
      permissions: { 'patients.view': true, 'records.write': null },
    },
    {
      userId: 'u-owner',
      fullName: 'Dr Ahmed Elelemy',
      phone: '+201019816854',
      role: 'Doctor',
      isClinicAdmin: true,
      permissions: { 'patients.view': null, 'records.write': null },
    },
  ],
};

describe('Permissions', () => {
  // PERMISSION_CATALOG mirrors the API's catalogue key for key, so a group added there needs its title here.
  it('has a title in both languages for every group of the catalogue', () => {
    const groups = [...new Set(PERMISSION_CATALOG.map((p) => p.group))];
    expect(groups).toContain('finance');
    for (const group of groups) {
      expect((ar.permissions.groups as Record<string, string>)[group], `ar: ${group}`).toBeTruthy();
      expect((en.permissions.groups as Record<string, string>)[group], `en: ${group}`).toBeTruthy();
    }
  });

  it('draws the clinic matrix grouped by area, with each role on its current value', async () => {
    const h = setupPage(Permissions);
    h.fixture.detectChanges();

    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    expect(h.el.textContent).toContain('See patients');
    expect(h.el.textContent).toContain('Write records');
    expect(h.el.textContent).toContain('Patients');
    expect(h.el.textContent).toContain('Medical file');
    expect(h.el.querySelectorAll('mat-slide-toggle').length).toBe(2);
    expect(internals(h.fixture)['roleHas']('patients.view')).toBe(true);
    expect(h.el.textContent).not.toContain('Custom permissions are off');
  });

  // The owner can be a working doctor: one account holds both roles, and his own rows stay what an admin holds.
  it('says the owner keeps his rights instead of offering to narrow them', async () => {
    const h = setupPage(Permissions);
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    internals(h.fixture)['memberId'].set('u-owner');
    await h.settle();

    expect(h.el.textContent).toContain('holds every permission');
    expect(h.el.textContent).toContain('Every permission');
    expect(h.el.textContent).not.toContain('Follows the role');
  });

  it('shows what one member has of his own, and clears it back to his role', async () => {
    const h = setupPage(Permissions);
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    internals(h.fixture)['memberId'].set('u-doctor');
    await h.settle();

    const screen = internals(h.fixture);
    expect(screen['memberState']('patients.view')).toBe('allow');
    expect(screen['memberState']('records.write')).toBe('inherit');

    screen['setMember']('patients.view', 'inherit');
    const put = h.backend.expectOne(
      (r) => r.method === 'PUT' && r.url.endsWith('/dashboard/permissions/members/u-doctor'),
    );
    expect(put.request.body).toEqual({ permissions: { 'patients.view': null } });
    put.flush({ ...matrix.members[0], permissions: { 'patients.view': null, 'records.write': null } });
    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('saves a role toggle for the role in the picker', async () => {
    const h = setupPage(Permissions);
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    internals(h.fixture)['role'].set('ClinicStaff');
    await h.settle();
    internals(h.fixture)['setRole']('records.write', true);

    const put = h.backend.expectOne(
      (r) => r.method === 'PUT' && r.url.endsWith('/dashboard/permissions/roles/ClinicStaff'),
    );
    expect(put.request.body).toEqual({ permissions: { 'records.write': true } });
    put.flush(matrix.roles[1]);
    answer(h.backend, 'GET', '/dashboard/permissions', matrix);
    await h.settle();

    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('says the feature is off when the clinic switched it off, and still shows the matrix', async () => {
    const h = setupPage(Permissions);
    h.fixture.detectChanges();

    answer(h.backend, 'GET', '/dashboard/permissions', { ...matrix, enabled: false });
    await h.settle();

    expect(h.el.textContent).toContain('Custom permissions are off');
    expect(h.el.textContent).toContain('See patients');
  });
});
