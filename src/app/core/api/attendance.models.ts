// Attendance (backend: Features/Attendance). Times are clinic wall-clock; lateness and absence are read off the entries
// against the schedule and are never money here.

/** One check-in and its check-out. `minutesWorked` is null while the entry is still open. */
export interface AttendanceEntry {
  id: string;
  workDate: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  minutesWorked: number | null;
  note: string | null;
}

/** One clinic-local day for one person: whether it was expected, and what happened on it. */
export interface AttendanceDay {
  workDate: string;
  scheduled: boolean;
  absent: boolean;
  lateMinutes: number;
  minutesWorked: number;
  entries: AttendanceEntry[];
}

/** A person's days in the range, with the totals the report shows. */
export interface StaffAttendance {
  staffMemberId: string;
  fullName: string;
  lateMinutes: number;
  minutesWorked: number;
  absentDays: number;
  days: AttendanceDay[];
}

/** When one person is expected at the clinic. Times are `HH:mm`; the mask names the working days. */
export interface WorkSchedule {
  id: string;
  effectiveFrom: string;
  startsAt: string;
  endsAt: string;
  graceMinutes: number;
  workDaysMask: number;
}

/** A schedule change starting from its own date. Every field is optional: what is left out keeps its value. */
export interface WorkScheduleRequest {
  startsAt?: string | null;
  endsAt?: string | null;
  graceMinutes?: number | null;
  workDaysMask?: number | null;
  effectiveFrom?: string | null;
}

export interface AttendanceQuery {
  from?: string;
  to?: string;
  staffMemberId?: string | null;
}
