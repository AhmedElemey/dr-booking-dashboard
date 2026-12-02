export type ConsentTemplateId = 'general' | 'extraction' | 'anesthesia';

export const CONSENT_TEMPLATES: ConsentTemplateId[] = ['general', 'extraction', 'anesthesia'];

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
  rtl: boolean;
  labels: { patient: string; date: string; signature: string };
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
  const height = Math.max(1754, 360 + lines.length * lineHeight + 420);
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#111';
  c.direction = input.rtl ? 'rtl' : 'ltr';
  c.textAlign = input.rtl ? 'right' : 'left';
  const x = input.rtl ? width - margin : margin;
  c.font = font(46, 700);
  c.fillText(input.title, x, 130);
  c.font = font(28);
  c.fillStyle = '#444';
  c.fillText(`${input.labels.patient}: ${input.patientName}`, x, 200);
  c.fillText(`${input.labels.date}: ${input.dateText}`, x, 245);
  c.fillStyle = '#111';
  c.font = font(30);
  let y = 330;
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
