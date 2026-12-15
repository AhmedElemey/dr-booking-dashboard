import { RecordEntry } from '../../core/api/phase2.models';
import { escapeHtml, prescriptionHtml, recordSubjectName } from './prescription-print';

const labels = {
  title: 'Prescription',
  patient: 'Patient',
  doctor: 'Doctor',
  date: 'Date',
  signature: 'Signature',
};

const entry: RecordEntry = {
  id: 'r1',
  kind: 'Prescription',
  title: 'Amoxicillin <500mg>',
  body: 'Take 1 tablet 3x daily & rest',
  doctorName: 'Dr. Mona',
  visibleToPatient: true,
  createdAt: '2026-12-01T10:00:00Z',
};

describe('prescription print', () => {
  it('escapes html', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });

  it('builds an escaped, direction-aware page', () => {
    const html = prescriptionHtml(entry, 'Sara <b>', '1 Dec 2026', 'ar', labels);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('Amoxicillin &lt;500mg&gt;');
    expect(html).toContain('Take 1 tablet 3x daily &amp; rest');
    expect(html).toContain('Sara &lt;b&gt;');
    expect(html).not.toContain('<b>');
    expect(html).toContain('Dr. Mona');
  });

  it('prints the clinic name when given, escaped', () => {
    const html = prescriptionHtml(entry, 'Sara', 'd', 'en', labels, 'Noor <Clinic>');
    expect(html).toContain('Noor &lt;Clinic&gt;');
    expect(prescriptionHtml(entry, 'Sara', 'd', 'en', labels)).not.toContain('class="clinic"');
  });

  it('uses ltr for English and falls back to the author name', () => {
    const html = prescriptionHtml(
      { ...entry, doctorName: null, authorName: 'Front desk' },
      'Sara',
      'd',
      'en',
      labels,
    );
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('Front desk');
  });

  it('names the family member a record belongs to, not the account holder', () => {
    const patient = { fullName: 'Holder', phone: '0100' };
    const members = [{ id: 'm1', fullName: 'Child One' }];
    expect(recordSubjectName(patient, members, 'm1')).toBe('Child One');
    expect(recordSubjectName(patient, members, null)).toBe('Holder');
    expect(recordSubjectName(patient, members, 'unknown')).toBe('Holder');
    expect(recordSubjectName({ phone: '0100' }, [], undefined)).toBe('0100');
  });

  it('prints a patient with no name as a +20 number, isolated from the page direction', () => {
    const subject = recordSubjectName({ fullName: null, phone: '01012345678' }, [], null);
    expect(subject).toBe('+201012345678');
    const html = prescriptionHtml(entry, subject, '1 Dec 2026', 'ar', labels);
    // The sheet is RTL: a bare number would take the page's direction and drag its + to the wrong end.
    expect(html).toContain('<dd dir="ltr">+201012345678</dd>');
    // A name keeps the page's own direction.
    expect(prescriptionHtml(entry, 'Sara', '1 Dec 2026', 'ar', labels)).toContain('<dd>Sara</dd>');
  });
});
