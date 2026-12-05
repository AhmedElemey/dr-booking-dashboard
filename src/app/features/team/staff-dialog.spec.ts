import { staffRequest } from './staff-dialog';

describe('staffRequest', () => {
  const typed = {
    fullName: 'Mona Fathy',
    jobTitle: 'Assistant',
    phone: '+201000000000',
    monthlySalaryEgp: 5200,
    hiredOn: '2026-01-04',
    notes: 'Evenings only',
  };

  it('trims what was typed', () => {
    expect(staffRequest({ ...typed, fullName: '  Mona Fathy ', phone: ' +201000000000 ', notes: ' Evenings only ' })).toEqual(
      typed,
    );
  });

  // The backend reads null as "leave this field alone", so a cleared field sent as null is a clear that never happens.
  it('sends an empty string for a cleared phone or notes, never null', () => {
    const body = staffRequest({ ...typed, phone: '', notes: '' });

    expect(body.phone).toBe('');
    expect(body.notes).toBe('');
  });

  it('treats whitespace as cleared', () => {
    const body = staffRequest({ ...typed, phone: '   ', notes: '  ' });

    expect(body.phone).toBe('');
    expect(body.notes).toBe('');
  });

  it('leaves a missing salary or hiring date empty', () => {
    const body = staffRequest({ ...typed, monthlySalaryEgp: null, hiredOn: null });

    expect(body.monthlySalaryEgp).toBeNull();
    expect(body.hiredOn).toBeNull();
  });
});
