import { roleKey } from './role-key';

describe('roleKey', () => {
  it('names reception with the admin flag a clinic admin', () => {
    expect(roleKey({ role: 'ClinicStaff', isClinicAdmin: true })).toBe('roles.ClinicAdmin');
    expect(roleKey({ role: 'ClinicStaff', isClinicAdmin: false })).toBe('roles.ClinicStaff');
    expect(roleKey({ role: 'ClinicStaff' })).toBe('roles.ClinicStaff');
  });

  it('keeps a doctor who owns the clinic a doctor', () => {
    expect(roleKey({ role: 'Doctor', isClinicAdmin: true })).toBe('roles.Doctor');
  });
});
