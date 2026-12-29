import { TestBed } from '@angular/core/testing';

import { internals, setupPage } from '../../../testing/phase2';
import { PHASE2_FEATURE_KEYS } from '../config/brand';
import { AuthService } from '../auth/auth.service';
import { PermissionsService } from '../auth/permissions.service';
import { Shell } from './shell';

describe('Shell navigation (phase 2)', () => {
  const user = (role: string, isClinicAdmin = false) => ({
    id: 'u',
    phone: '+20',
    fullName: 'U',
    role,
    preferredLanguage: 'en',
    clinicId: 'c1',
    isClinicAdmin,
    doctorId: role === 'Doctor' ? 'd1' : null,
  });
  const links = (role: string, on: string[] = [], isClinicAdmin = false) => {
    const h = setupPage(Shell, { features: on });
    TestBed_auth(h).user.set(user(role, isClinicAdmin) as never);
    return (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
  };
  const TestBed_auth = (h: ReturnType<typeof setupPage>) =>
    (h.fixture.componentInstance as unknown as { auth: AuthService }).auth;

  it('hides every phase 2 page while the features are off, except the cash payments screen', () => {
    const l = links('ClinicStaff');
    for (const path of [
      '/holidays',
      '/working-hours',
      '/waiting-list',
      '/insurance',
      '/patients',
      '/reviews',
      '/coupons',
      '/recall',
      '/reports',
      '/messages',
    ]) {
      expect(l).not.toContain(path);
    }
    expect(l).toContain('/agenda');
    // D-11: cash is not an online payment, so the clinic keeps its payments screen either way.
    expect(l).toContain('/payments');
  });

  it('shows them for the clinic admin when all are on', () => {
    const l = links('ClinicStaff', [...PHASE2_FEATURE_KEYS], true);
    for (const path of [
      '/holidays',
      '/working-hours',
      '/waiting-list',
      '/payments',
      '/insurance',
      '/patients',
      '/reviews',
      '/coupons',
      '/recall',
      '/reports',
      '/messages',
    ]) {
      expect(l).toContain(path);
    }
  });

  it('shows patient blocks only to clinic admins while the switch is on', () => {
    const navLinks = (role: string, on: string[], isAdmin: boolean) => {
      TestBed.resetTestingModule();
      return links(role, on, isAdmin);
    };
    expect(navLinks('ClinicStaff', ['patientBlock'], false)).not.toContain('/patient-blocks');
    expect(navLinks('ClinicStaff', ['patientBlock'], true)).toContain('/patient-blocks');
    expect(navLinks('Doctor', ['patientBlock'], true)).toContain('/patient-blocks');
    expect(navLinks('Doctor', ['patientBlock'], false)).not.toContain('/patient-blocks');
    expect(navLinks('ClinicStaff', [], true)).not.toContain('/patient-blocks');
  });

  // Coupons and recall campaigns are the clinic admin's on the API (backend #135): reception keeps the rest of the
  // staff pages but must not be offered a page that answers 403.
  it('keeps coupons and recall campaigns away from reception', () => {
    const l = links('ClinicStaff', [...PHASE2_FEATURE_KEYS]);
    expect(l).not.toContain('/coupons');
    expect(l).not.toContain('/recall');
    for (const path of ['/holidays', '/waiting-list', '/patients', '/messages']) {
      expect(l).toContain(path);
    }
  });

  it('keeps clinic-only pages away from doctors', () => {
    const l = links('Doctor', [...PHASE2_FEATURE_KEYS]);
    expect(l).toContain('/patients');
    expect(l).toContain('/reports');
    for (const path of ['/holidays', '/coupons', '/recall', '/working-hours']) {
      expect(l).not.toContain(path);
    }
  });

  // A doctor who owns the clinic administers it too (#80): the membership flag decides, not the account role.
  it('shows the clinic screens to a doctor who owns the clinic', () => {
    const l = links('Doctor', [...PHASE2_FEATURE_KEYS, 'clinicFinance'], true);
    for (const path of [
      '/holidays',
      '/working-hours',
      '/team',
      '/attendance',
      '/expenses',
      '/advances',
      '/payroll',
      '/coupons',
      '/recall',
      '/messages',
      '/insurance',
    ]) {
      expect(l).toContain(path);
    }
    // His own screens are still his: the agenda, his patients, his profile.
    for (const path of ['/agenda', '/patients']) expect(l).toContain(path);
  });

  it('keeps the clinic screens away from a doctor who is not an admin', () => {
    const l = links('Doctor', [...PHASE2_FEATURE_KEYS, 'clinicFinance'], false);
    for (const path of [
      '/team',
      '/attendance',
      '/expenses',
      '/advances',
      '/payroll',
      '/coupons',
      '/recall',
      '/messages',
      '/insurance',
      '/holidays',
      '/working-hours',
    ]) {
      expect(l).not.toContain(path);
    }
    expect(l).toContain('/agenda');
  });

  // #80: he keeps "My profile" and gets the clinic's doctors list beside it; a plain doctor keeps only his profile.
  it('gives a doctor who owns the clinic the doctors list as well as his profile', () => {
    const l = links('Doctor', [...PHASE2_FEATURE_KEYS], true);
    expect(l).toContain('/doctors/d1');
    expect(l).toContain('/doctors');
  });

  it('keeps a plain doctor on his own profile only', () => {
    const l = links('Doctor', [...PHASE2_FEATURE_KEYS], false);
    expect(l).toContain('/doctors/d1');
    expect(l).not.toContain('/doctors');
  });

  // customPermissions: the matrix is the owner's screen, and it is off until the clinic turns the switch on.
  it('offers the permissions screen to the clinic admin with its switch on', () => {
    expect(links('ClinicStaff', ['customPermissions'], true)).toContain('/permissions');
  });

  it('keeps the permissions screen away from reception', () => {
    expect(links('ClinicStaff', ['customPermissions'], false)).not.toContain('/permissions');
  });

  it('keeps the permissions screen hidden while the switch is off', () => {
    expect(links('ClinicStaff', [], true)).not.toContain('/permissions');
  });

  // Ahmed, Dec 19, 2026: the menu reads the clinic's matrix before the customPermissions switch is ever turned on. The
  // server answers with the role defaults until the owner changes them, so a clinic that never opens the screen sees
  // exactly what it saw before.
  it('hides the pages the clinic matrix refuses and keeps the rest', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'clinicFinance'] });
    TestBed_auth(h).user.set(user('ClinicStaff', true) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['patients.view', 'reports.bookings']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).toContain('/patients');
    expect(l).toContain('/reports');
    expect(l).not.toContain('/payments');
    expect(l).not.toContain('/expenses');
    expect(l).not.toContain('/team');
    expect(l).not.toContain('/procedures');
  });

  // Ahmed, Dec 19, 2026: the owner can hand a page to a member, so the admin flag no longer decides team, expenses,
  // advances or payroll. The matrix does, and a member holding expenses.view sees the expenses page.
  it('shows the expenses page to a staff member the owner gave expenses.view', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'clinicFinance'] });
    TestBed_auth(h).user.set(user('ClinicStaff', false) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['expenses.view']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).toContain('/expenses');
    // The pages he was not given stay away, admin or not.
    expect(l).not.toContain('/team');
    expect(l).not.toContain('/advances');
    expect(l).not.toContain('/payroll');
  });

  // Ahmed, Dec 20, 2026: the lab is the clinic's matrix, not the admin flag: a member the owner gave lab.view sees the
  // page, and the item is gone when he was not given it.
  it('shows the lab orders page to the member the matrix gives lab.view', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'labOrders'] });
    TestBed_auth(h).user.set(user('ClinicStaff', false) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['lab.view']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).toContain('/lab-orders');
  });

  // A doctor writes his own lab orders, so the page is his too; the stock below stays the clinic's (Claude's review of #190).
  it('shows the lab orders page to a plain doctor with lab.view, and never the stock', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'labOrders', 'inventory'] });
    TestBed_auth(h).user.set(user('Doctor', false) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(
      new Set(['lab.view', 'inventory.view']),
    );

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).toContain('/lab-orders');
    expect(l).not.toContain('/inventory');
  });

  it('hides the lab orders page when the matrix does not give lab.view', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'labOrders'] });
    TestBed_auth(h).user.set(user('ClinicStaff', true) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['patients.view']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).not.toContain('/lab-orders');
  });

  // Ahmed, Dec 20, 2026: the shelf is the clinic's matrix, not the admin flag: a member the owner gave inventory.view
  // sees the page, and the item is gone when he was not given it.
  it('shows the shelf to the member the matrix gives inventory.view', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'inventory'] });
    TestBed_auth(h).user.set(user('ClinicStaff', false) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['inventory.view']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).toContain('/inventory');
  });

  it('hides the shelf when the matrix does not give inventory.view', () => {
    const h = setupPage(Shell, { features: [...PHASE2_FEATURE_KEYS, 'inventory'] });
    TestBed_auth(h).user.set(user('ClinicStaff', true) as never);
    (internals(h.fixture)['permissions'] as PermissionsService).keys.set(new Set(['patients.view']));

    const l = (internals(h.fixture)['nav']() as { link: string }[]).map((i) => i.link);
    expect(l).not.toContain('/inventory');
  });

  it('turns a single page on with its own switch only', () => {
    const l = links('ClinicStaff', ['holidayCalendar']);
    expect(l).toContain('/holidays');
    expect(l).not.toContain('/coupons');
  });

  const groups = (role: string, on: string[] = []) => {
    const h = setupPage(Shell, { features: on });
    TestBed_auth(h).user.set(user(role) as never);
    return internals(h.fixture)['navGroups']() as { group: string; items: { link: string }[] }[];
  };

  it('groups the menu under ordered headers', () => {
    const all = groups('ClinicStaff', [...PHASE2_FEATURE_KEYS]);
    expect(all.map((g) => g.group)).toEqual([
      'today',
      'patients',
      'schedule',
      'money',
      'growth',
      'settings',
    ]);
    expect(all[0].items.map((i) => i.link)).toEqual([
      '/agenda',
      '/appointments/new',
      '/waiting-list',
      '/queue',
    ]);
  });

  it('hides a group header when it has no visible items', () => {
    const bare = groups('ClinicStaff');
    // "money" stays: the cash payments screen is there whatever the online switches say (D-11).
    expect(bare.map((g) => g.group)).toEqual(['today', 'schedule', 'money', 'settings']);
  });
});
