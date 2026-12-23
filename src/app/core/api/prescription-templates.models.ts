/** One drug line of a prescription template, exactly as the doctor saved it. */
export interface PrescriptionTemplateItem {
  drug: string;
  dose?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
}

/** A doctor's own template: a name and the lines one tap puts into a prescription. Never a patient, never a visit. */
export interface PrescriptionTemplate {
  id: string;
  name: string;
  items: PrescriptionTemplateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionTemplateItemRequest {
  drug: string;
  dose?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
}

export interface PrescriptionTemplateRequest {
  name: string;
  items: PrescriptionTemplateItemRequest[];
}

/** One drug line as the doctor reads it: the drug first, then whatever he filled in. */
export function prescriptionLineText(item: PrescriptionTemplateItem): string {
  return [item.drug, item.dose, item.frequency, item.duration, item.instructions]
    .filter((part): part is string => !!part)
    .join(' - ');
}

/**
 * The whole template as the text one tap puts into a prescription: one drug per line. A template is a wording, not a
 * record, so this is the only thing that crosses into the prescription body; the prescription itself is saved through
 * the existing record endpoint with its consent, access log and audit.
 */
export function prescriptionTemplateText(items: PrescriptionTemplateItem[]): string {
  return items.map(prescriptionLineText).join('\n');
}
