export type ConsentTemplateId = 'general' | 'extraction' | 'anesthesia' | 'generalExam';

/** The dental forms: they belong to a clinic whose doctors work in a dental branch. */
export const CONSENT_TEMPLATES: ConsentTemplateId[] = ['general', 'extraction', 'anesthesia'];

/**
 * The form every other clinic signs. Its wording is a draft until Ahmed's lawyer reviews it, which the picker says
 * next to the name; the form itself is signed and stored like any other consent.
 */
export const GENERAL_CONSENT_TEMPLATES: ConsentTemplateId[] = ['generalExam'];

/** Splits text into lines no wider than `maxWidth`, by the measure function (explicit newlines kept). */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export interface ConsentImageInput {
  title: string;
  text: string;
  patientName: string;
  dateText: string;
  /** Clock time of signing, shown next to the date. */
  timeText: string;
  clinicName: string;
  /** The doctor when a doctor is signed in; the line is left out otherwise. */
  doctorName: string | null;
  /** The guardian who signs for a child patient; null when the patient signs. */
  guardianName: string | null;
  rtl: boolean;
  labels: {
    patient: string;
    date: string;
    time: string;
    doctor: string;
    guardian: string;
    signature: string;
  };
  /** Signature drawn by the patient, as a canvas to copy from; null when nothing was drawn. */
  signature: HTMLCanvasElement | null;
}

/** Renders the consent text, patient, date and signature into one PNG (A4-like, 1240 x 1754). */
export function renderConsentPng(input: ConsentImageInput): Promise<Blob> {
  const width = 1240;
  const margin = 90;
  const lineHeight = 44;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas unsupported'));
  const font = (size: number, weight = 400) =>
    `${weight} ${size}px system-ui, "Segoe UI", Tahoma, Arial, sans-serif`;
  ctx.font = font(30);
  const lines = wrapLines(input.text, width - margin * 2, (s) => ctx.measureText(s).width);
  const details: string[] = [
    `${input.labels.patient}: ${input.patientName}`,
    ...(input.guardianName ? [`${input.labels.guardian}: ${input.guardianName}`] : []),
    ...(input.doctorName ? [`${input.labels.doctor}: ${input.doctorName}`] : []),
    `${input.labels.date}: ${input.dateText}   ${input.labels.time}: ${input.timeText}`,
  ];
  const textTop = 350 + (details.length - 2) * 45;
  const height = Math.max(1754, textTop + lines.length * lineHeight + 420);
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#111';
  c.direction = input.rtl ? 'rtl' : 'ltr';
  c.textAlign = input.rtl ? 'right' : 'left';
  const x = input.rtl ? width - margin : margin;
  c.font = font(34, 700);
  c.fillText(input.clinicName, x, 100);
  c.font = font(46, 700);
  c.fillText(input.title, x, 175);
  c.font = font(28);
  c.fillStyle = '#444';
  details.forEach((line, i) => c.fillText(line, x, 245 + i * 45));
  c.fillStyle = '#111';
  c.font = font(30);
  let y = textTop;
  for (const line of lines) {
    c.fillText(line, x, y);
    y += lineHeight;
  }
  y += 60;
  const sigW = 480;
  const sigH = 200;
  const sigX = input.rtl ? width - margin - sigW : margin;
  if (input.signature) c.drawImage(input.signature, sigX, y, sigW, sigH);
  c.strokeStyle = '#111';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(sigX, y + sigH + 10);
  c.lineTo(sigX + sigW, y + sigH + 10);
  c.stroke();
  c.fillStyle = '#444';
  c.font = font(24);
  c.textAlign = 'center';
  c.fillText(input.labels.signature, sigX + sigW / 2, y + sigH + 48);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png'),
  );
}
