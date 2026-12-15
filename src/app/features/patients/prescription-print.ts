import { RecordEntry } from '../../core/api/phase2.models';
import { displayPhone, isPhoneText } from '../../core/format/phone';

/** Who a record is about: the family member it belongs to, else the account holder. */
export function recordSubjectName(
  patient: { fullName?: string | null; phone?: string | null } | undefined,
  members: { id: string; fullName: string }[],
  familyMemberId: string | null | undefined,
): string {
  if (familyMemberId) {
    const member = members.find((m) => m.id === familyMemberId);
    if (member?.fullName) return member.fullName;
  }
  return patient?.fullName || displayPhone(patient?.phone);
}

export interface PrescriptionLabels {
  title: string;
  patient: string;
  doctor: string;
  date: string;
  signature: string;
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** A self-contained printable page for one prescription entry (A4, RTL-aware). */
export function prescriptionHtml(
  entry: RecordEntry,
  patientName: string,
  dateText: string,
  lang: string,
  labels: PrescriptionLabels,
  clinicName = '',
): string {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const doctor = entry.doctorName || entry.authorName || '';
  const body = escapeHtml(entry.body ?? '');
  return `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(labels.title)} - ${escapeHtml(patientName)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: system-ui, "Segoe UI", Tahoma, Arial, sans-serif; color: #111; line-height: 1.5; }
  .clinic { font-size: 20px; font-weight: 700; margin: 0 0 6px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 16px 0; font-size: 14px; }
  .meta dt { color: #555; }
  .meta dd { margin: 0; font-weight: 600; }
  .rx { font-size: 34px; font-weight: 700; margin: 12px 0 4px; }
  h2 { font-size: 18px; margin: 0 0 8px; }
  .body { white-space: pre-wrap; font-size: 16px; min-height: 220px; border-block-start: 2px solid #111; padding-block-start: 12px; }
  .sign { margin-block-start: 60px; display: flex; justify-content: flex-end; }
  .sign div { min-width: 220px; border-block-start: 1px solid #111; padding-block-start: 4px; text-align: center; font-size: 13px; color: #555; }
</style>
</head>
<body>
${clinicName ? `<div class="clinic">${escapeHtml(clinicName)}</div>` : ''}
<h1>${escapeHtml(labels.title)}</h1>
<dl class="meta">
  <dt>${escapeHtml(labels.patient)}</dt><dd${isPhoneText(patientName) ? ' dir="ltr"' : ''}>${escapeHtml(patientName)}</dd>
  <dt>${escapeHtml(labels.doctor)}</dt><dd>${escapeHtml(doctor)}</dd>
  <dt>${escapeHtml(labels.date)}</dt><dd>${escapeHtml(dateText)}</dd>
</dl>
<div class="rx" dir="ltr">&#8478;</div>
<h2>${escapeHtml(entry.title)}</h2>
<div class="body">${body}</div>
<div class="sign"><div>${escapeHtml(labels.signature)}</div></div>
</body>
</html>`;
}

/** Opens the prescription in a new window and starts the print dialog. */
export function printPrescription(html: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}
