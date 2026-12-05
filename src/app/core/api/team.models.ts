// The clinic team (backend: Features/Team). Salary is a stored number: nothing here computes or pays anything.

export type StaffStatus = 'Active' | 'Left';

export interface StaffMember {
  id: string;
  fullName: string;
  jobTitle: string;
  phone: string | null;
  monthlySalaryEgp: number;
  hiredOn: string;
  endedOn: string | null;
  status: StaffStatus;
  membershipId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffRequest {
  fullName?: string;
  jobTitle?: string;
  phone?: string | null;
  monthlySalaryEgp?: number | null;
  hiredOn?: string | null;
  notes?: string | null;
}

export interface EndStaffRequest {
  endedOn: string;
  reason?: string | null;
}

/** A membership of this clinic that no staff record points at yet. */
export interface LinkableMembership {
  membershipId: string;
  userId: string;
  fullName: string;
  phone: string;
  role: 'Doctor' | 'ClinicStaff';
}

export interface SalaryHistoryEntry {
  id: string;
  effectiveFrom: string;
  monthlySalaryEgp: number;
  changedByUserId: string;
  createdAt: string;
}

export interface StaffAuditEntry {
  id: string;
  actorUserId: string;
  action: string;
  reason: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
}

export interface StaffQuery {
  status?: StaffStatus | '';
  q?: string;
}
