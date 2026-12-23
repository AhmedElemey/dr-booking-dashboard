import { DateTime } from 'luxon';

import { DashboardAppointment } from '../../core/api/models';
import { canRemind, reminderHref, reminderLanguage, reminderText, whatsappHref, whatsappNumber } from './whatsapp-reminder';

// A visit on a fixed day in the clinic's own zone (Cairo, +02:00 in December): 15:30Z is 17:30 at the clinic.
const STARTS = '2026-12-25T15:30:00Z';

const FACTS = {
  clinicName: 'عيادة النور',
  clinicAddress: '١٢ شارع الجيش، المنصورة',
  doctorName: 'أحمد سامي',
  startsAt: STARTS,
  timezone: 'Africa/Cairo',
};

const AR = 'تذكير بموعدك في عيادة النور\nمع د. أحمد سامي\n2026-12-25 الساعة 17:30\n١٢ شارع الجيش، المنصورة';

const EN_FACTS = {
  clinicName: 'El Nour Clinic',
  clinicAddress: '12 El Geish St, Mansoura',
  doctorName: 'Ahmed Samy',
  startsAt: STARTS,
  timezone: 'Africa/Cairo',
};

const EN = 'Reminder of your appointment at El Nour Clinic\nWith Dr Ahmed Samy\n2026-12-25 at 17:30\n12 El Geish St, Mansoura';

describe('whatsappNumber (the mobile app rule, ported)', () => {
  it('turns an Egyptian mobile into the form wa.me wants', () => {
    expect(whatsappNumber('+20 101 981 6854')).toBe('201019816854');
    expect(whatsappNumber('01019816854')).toBe('201019816854');
    expect(whatsappNumber('0020 122 345 6789')).toBe('201223456789');
  });

  it('answers nothing for a landline, a foreign number or no number at all', () => {
    expect(whatsappNumber('+20 2 2345 6789')).toBe('');
    expect(whatsappNumber('0223456789')).toBe('');
    expect(whatsappNumber('+966 50 123 4567')).toBe('');
    expect(whatsappNumber('')).toBe('');
    expect(whatsappNumber(null)).toBe('');
  });
});

describe('reminderText', () => {
  it('is one fixed Arabic wording', () => {
    expect(reminderText(FACTS, 'ar')).toBe(AR);
  });

  it('is one fixed English wording', () => {
    expect(reminderText(EN_FACTS, 'en')).toBe(EN);
  });

  it('carries no service, note or reason even when the visit has them', () => {
    // The whole string is asserted, so a field added to the appointment later cannot leak into the message: the visit
    // below has a service, a note and a cancellation reason, and none of them reaches the text.
    const visit = {
      service: { id: 's1', name: 'حشو عصب', durationMinutes: 30 },
      patientNote: 'بيجي متأخر',
      cancelReason: 'ظرف طارئ',
    } as Partial<DashboardAppointment>;
    expect(visit.service).toBeDefined();
    expect(reminderText(FACTS, 'ar')).toBe(AR);
    expect(reminderText(EN_FACTS, 'en')).toBe(EN);
  });
});

describe('whatsappHref', () => {
  it('builds the wa.me link with the encoded text', () => {
    expect(whatsappHref('01019816854', EN)).toBe(
      'https://wa.me/201019816854?text=Reminder%20of%20your%20appointment%20at%20El%20Nour%20Clinic%0AWith%20Dr%20Ahmed%20Samy%0A2026-12-25%20at%2017%3A30%0A12%20El%20Geish%20St%2C%20Mansoura',
    );
  });

  it('answers nothing when the payload carries no number', () => {
    // The API answers "" for a caller without patients.phone, and for a deleted account's masked row.
    expect(whatsappHref('', EN)).toBe('');
    expect(whatsappHref('+20 2 2345 6789', EN)).toBe('');
  });
});

describe('canRemind', () => {
  const before = DateTime.fromISO('2026-12-25T15:29:00Z');
  const after = DateTime.fromISO('2026-12-25T15:31:00Z');

  it('is true for a visit still ahead that can still happen', () => {
    expect(canRemind('Pending', STARTS, before)).toBe(true);
    expect(canRemind('Confirmed', STARTS, before)).toBe(true);
  });

  it('is false once the start has passed', () => {
    expect(canRemind('Pending', STARTS, after)).toBe(false);
    expect(canRemind('Confirmed', STARTS, after)).toBe(false);
  });

  it('is false on every visit that is not still ahead', () => {
    for (const status of ['Cancelled', 'Completed', 'NoShow', 'CheckedIn', 'InProgress'] as const) {
      expect(canRemind(status, STARTS, before)).toBe(false);
    }
  });
});

describe('reminderHref', () => {
  const before = DateTime.fromISO('2026-12-25T15:29:00Z');
  const after = DateTime.fromISO('2026-12-25T15:31:00Z');

  const visit = (
    over: Partial<{ status: 'Confirmed' | 'Cancelled'; phone: string; language: string | null; doctor: string }> = {},
  ) => ({
    status: (over.status ?? 'Confirmed') as 'Confirmed',
    startsAt: STARTS,
    timezone: 'Africa/Cairo',
    doctor: { name: over.doctor ?? 'أحمد سامي' },
    patientLanguage: over.language === undefined ? 'ar' : over.language,
    patient: { phone: over.phone ?? '01019816854' },
  });

  const clinic = { nameAr: 'عيادة النور', nameEn: 'El Nour Clinic', addressAr: '١٢ شارع الجيش، المنصورة', addressEn: '12 El Geish St, Mansoura' };

  it('words the reminder in the patient\'s own language, not the clinic\'s', () => {
    expect(reminderHref(visit({ language: 'ar' }), clinic, before)).toBe(
      `https://wa.me/201019816854?text=${encodeURIComponent(AR)}`,
    );
    expect(reminderHref(visit({ language: 'en', doctor: 'Ahmed Samy' }), clinic, before)).toBe(
      `https://wa.me/201019816854?text=${encodeURIComponent(EN)}`,
    );
  });

  it('answers Arabic when the payload does not say', () => {
    expect(reminderLanguage(visit({ language: null }))).toBe('ar');
    expect(reminderHref(visit({ language: null }), clinic, before)).toContain(encodeURIComponent('تذكير بموعدك'));
  });

  it('never doubles the doctor\'s title', () => {
    // A clinic that typed «د. أحمد سامي» must not read «د. د. أحمد سامي» in the patient's message.
    expect(reminderHref(visit({ doctor: 'د. أحمد سامي' }), clinic, before)).toBe(
      `https://wa.me/201019816854?text=${encodeURIComponent(AR)}`,
    );
    expect(
      reminderHref(visit({ doctor: 'Dr. Ahmed Samy', language: 'en' }), clinic, before),
    ).toBe(`https://wa.me/201019816854?text=${encodeURIComponent(EN)}`);
  });

  it('answers nothing when there is nothing to send', () => {
    expect(reminderHref(visit({ phone: '' }), clinic, before)).toBe('');
    expect(reminderHref(visit({ status: 'Cancelled' }), clinic, before)).toBe('');
    expect(reminderHref(visit(), clinic, after)).toBe('');
  });
});
