/** doctorLeave: one stretch of days a doctor is away from the clinic. Cancelled leaves keep their row. */
export interface DoctorLeave {
  id: string;
  doctorId: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
  isActive: boolean;
  createdByUserId: string;
  createdAt: string;
  cancelledByUserId: string | null;
  cancelledAt: string | null;
  cancelNote: string | null;
}

/** The same leave with the doctor it belongs to, for the clinic's own list of every doctor's leaves. */
export interface ClinicDoctorLeave {
  id: string;
  doctorId: string;
  doctorNameAr: string;
  doctorNameEn: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
  isActive: boolean;
  createdAt: string;
  cancelledAt: string | null;
  cancelNote: string | null;
}

export interface CreateDoctorLeaveRequest {
  fromDate: string;
  toDate: string;
  reason?: string | null;
}
