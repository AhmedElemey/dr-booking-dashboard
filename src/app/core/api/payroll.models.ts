// Advances and payslips (backend: Features/Team). Money is decimal EGP, days are clinic-local date keys, and a month is
// the calendar month in clinic time. Nothing here pays anything: payroll is recorded, then marked paid by hand.

export type AdvanceStatus = 'Open' | 'Closed' | 'Cancelled';

/** Money handed to someone before it was earned, and what is left of it after the instalments payroll took. */
export interface Advance {
  id: string;
  staffMemberId: string;
  staffName: string;
  amountEgp: number;
  givenOn: string;
  reason: string | null;
  status: AdvanceStatus;
  repaidEgp: number;
  outstandingEgp: number;
  cancelledAt: string | null;
  cancelledReason: string | null;
  createdByUserId: string;
  createdAt: string;
}

/** A new advance: who it went to, how much, the day it was handed over, and why. */
export interface CreateAdvance {
  staffMemberId: string | null;
  amountEgp: number | null;
  givenOn: string | null;
  reason: string | null;
}

export interface AdvanceQuery {
  staffMemberId?: string | null;
  status?: string | null;
  from?: string;
  to?: string;
}

/** What one person still owes the clinic, for the payroll month and for ending someone's work. */
export interface AdvanceBalance {
  staffMemberId: string;
  staffName: string;
  staffStatus: string;
  outstandingEgp: number;
}

export type PayslipStatus = 'Draft' | 'Finalized' | 'Paid';
export type PayslipPaymentMethod = 'Cash' | 'Transfer';
export type PayslipLineKind = 'Bonus' | 'Deduction';

/** One bonus or deduction on a payslip, with the reason the admin wrote. A cancelled line stays, and the sums skip it. */
export interface PayslipLine {
  id: string;
  kind: PayslipLineKind;
  amountEgp: number;
  reason: string;
  createdByUserId: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledReason: string | null;
}

/** One instalment this payslip took off an advance. */
export interface PayslipInstalment {
  advanceId: string;
  amountEgp: number;
  takenOn: string;
}

/**
 * One month's salary for one person. `netEgp` is base plus bonuses minus deductions minus the advance instalment, and is
 * zero until the payslip is finalized.
 */
export interface Payslip {
  id: string;
  staffMemberId: string;
  staffName: string;
  jobTitle: string;
  periodYear: number;
  periodMonth: number;
  baseSalaryEgp: number;
  bonusEgp: number;
  deductionEgp: number;
  advanceInstalmentEgp: number;
  netEgp: number;
  status: PayslipStatus;
  notes: string | null;
  finalizedAt: string | null;
  paidOn: string | null;
  paymentMethod: PayslipPaymentMethod | null;
  paidAt: string | null;
  reopenedAt: string | null;
  reopenedReason: string | null;
  lines: PayslipLine[];
  instalments: PayslipInstalment[];
  createdByUserId: string;
  createdAt: string;
}

export interface PayslipQuery {
  staffMemberId?: string | null;
  status?: string | null;
  year?: number | null;
  month?: number | null;
}

export interface CreatePayslip {
  staffMemberId: string | null;
  year: number | null;
  month: number | null;
  notes: string | null;
}

export interface AddPayslipLine {
  kind: PayslipLineKind | null;
  amountEgp: number | null;
  reason: string;
}

export interface MarkPayslipPaid {
  paidOn: string | null;
  method: PayslipPaymentMethod | null;
}

/**
 * What the month's attendance says before any deduction is entered. A suggestion only: nothing is deducted by itself,
 * and the deduction is a line the admin adds with a reason.
 */
export interface PayslipSuggestion {
  staffMemberId: string;
  staffName: string;
  periodYear: number;
  periodMonth: number;
  baseSalaryEgp: number;
  scheduledDays: number;
  absentDays: number;
  lateMinutes: number;
  minutesWorked: number;
  suggestedDeductionEgp: number;
  outstandingAdvanceEgp: number;
  /**
   * A code for the sentence under the figures, which this screen words itself. The backend used to send a finished
   * English sentence, which an Arabic screen then showed in English. Absent on an older backend, so `note` stays as the
   * fallback.
   */
  noteCode: string | null;
  /** The finished sentence, kept for a backend that does not send a code yet. */
  note: string;
}
