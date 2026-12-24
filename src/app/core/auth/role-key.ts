import { Role } from '../api/models';

/**
 * The translation key for what a person is in a clinic. A clinic admin signs in with the staff role plus a flag, so
 * the role alone would call the person who runs the clinic an employee. A doctor who owns the clinic stays a doctor.
 */
export function roleKey(person: { role: Role; isClinicAdmin?: boolean }): string {
  return person.role === 'ClinicStaff' && person.isClinicAdmin
    ? 'roles.ClinicAdmin'
    : 'roles.' + person.role;
}
