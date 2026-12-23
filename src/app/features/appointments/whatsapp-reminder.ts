import { DateTime } from 'luxon';

import { AppointmentStatus } from '../../core/api/models';
import { AppLanguage } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';

/**
 * The WhatsApp reminder the desk sends from the agenda or the visit drawer (F1.2). Everything here is a pure function so
 * the wording and the link can be asserted against a fixed string: the message carries the clinic, the doctor, the
 * appointment in clinic time and the clinic's address, and nothing else — no service, no note, no reason, no diagnosis.
 */

export interface ReminderFacts {
  clinicName: string;
  clinicAddress: string;
  doctorName: string;
  /** The visit's start, as the API gives it: an instant. */
  startsAt: string;
  /** The clinic's own zone, so the patient reads the time the clinic means. */
  timezone: string;
}

/**
 * An Egyptian mobile in the form `wa.me` wants, or `''` for anything else. Ported from the mobile app's
 * `whatsappNumber()` (`clinic_screen.dart`), including its rule that a landline or a foreign number yields no link
 * rather than a broken one.
 */
export function whatsappNumber(phone: string | null | undefined): string {
  const digits = (phone ?? '').replace(/[^0-9]/g, '');
  const match = /^(?:0020|20|0)?(1[0125]\d{8})$/.exec(digits);
  return match ? `20${match[1]}` : '';
}

/**
 * The one wording, in the patient's language. A fixed numeric date and 24-hour time in the clinic's zone: unambiguous in
 * both languages and the same string in a test as on the phone.
 */
export function reminderText(facts: ReminderFacts, language: AppLanguage): string {
  const start = DateTime.fromISO(facts.startsAt, { zone: 'utc' }).setZone(facts.timezone);
  const date = start.toFormat('yyyy-MM-dd');
  const time = start.toFormat('HH:mm');
  return language === 'ar'
    ? `تذكير بموعدك في ${facts.clinicName}\nمع د. ${facts.doctorName}\n${date} الساعة ${time}\n${facts.clinicAddress}`
    : `Reminder of your appointment at ${facts.clinicName}\nWith Dr ${facts.doctorName}\n${date} at ${time}\n${facts.clinicAddress}`;
}

/** The link, or `''` when there is no number to send to. */
export function whatsappHref(phone: string | null | undefined, text: string): string {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : '';
}

/**
 * Only a visit that is still ahead: Pending or Confirmed with a start in the future. A visit that was cancelled,
 * completed or marked a no-show never carries the action, and neither does one whose start has passed.
 */
export function canRemind(status: AppointmentStatus, startsAt: string, now: DateTime): boolean {
  if (status !== 'Pending' && status !== 'Confirmed') {
    return false;
  }

  return DateTime.fromISO(startsAt) > now;
}

/** The visit as the reminder reads it: the fields the appointment payload already carries. */
export interface ReminderVisit {
  status: AppointmentStatus;
  startsAt: string;
  timezone: string;
  doctor: { name: string };
  /** The patient's own language, top-level on the payload (backend #304); absent means Arabic. */
  patientLanguage?: string | null;
  /** The number, and the name the row shows. */
  patient: { phone: string };
}

/** The clinic as the reminder reads it: the two names and the two addresses the clinic screen already has. */
export interface ReminderClinic {
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
}

/** The patient's language, and Arabic when the payload does not say. */
export function reminderLanguage(visit: ReminderVisit): AppLanguage {
  return visit.patientLanguage === 'en' ? 'en' : 'ar';
}

/** The doctor's name without the title the message adds itself, so «د. أحمد» never reads «د. د. أحمد». */
export function doctorNameFor(doctorName: string, language: AppLanguage): string {
  const trimmed = doctorName.trim();
  const withoutArabic = trimmed.replace(/^د\.\s*/u, '');
  const withoutEnglish = withoutArabic.replace(/^dr\.?\s+/i, '');
  return language === 'ar' ? withoutArabic : withoutEnglish;
}

/**
 * The link the agenda row and the drawer both open, or `''` when there is nothing to send: a visit that is not still
 * ahead, or a payload with no number (the API answers `''` to a caller without `patients.phone`).
 */
export function reminderHref(visit: ReminderVisit, clinic: ReminderClinic, now: DateTime): string {
  if (!canRemind(visit.status, visit.startsAt, now)) {
    return '';
  }

  const language = reminderLanguage(visit);
  const facts: ReminderFacts = {
    clinicName: localized(language, clinic.nameAr, clinic.nameEn),
    clinicAddress: localized(language, clinic.addressAr, clinic.addressEn),
    doctorName: doctorNameFor(visit.doctor.name, language),
    startsAt: visit.startsAt,
    timezone: visit.timezone,
  };
  return whatsappHref(visit.patient.phone, reminderText(facts, language));
}
