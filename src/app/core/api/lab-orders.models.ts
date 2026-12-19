export type LabOrderStatus = 'Draft' | 'Sent' | 'Received' | 'Fitted' | 'Cancelled';

/** Work the clinic sent to a dental lab, as the desk reads it. */
export interface LabOrder {
  id: string;
  patientUserId: string;
  patientName: string;
  doctorId?: string | null;
  doctorName?: string | null;
  appointmentId?: string | null;
  tooth?: number | null;
  workType: string;
  labName?: string | null;
  dueOn?: string | null;
  status: LabOrderStatus;
  costEgp?: number | null;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewLabOrder {
  patientUserId: string;
  doctorId?: string | null;
  tooth?: number | null;
  workType: string;
  labName?: string | null;
  dueOn?: string | null;
  costEgp?: number | null;
  note?: string | null;
}
