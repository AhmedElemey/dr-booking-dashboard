/** DTO shapes for the endpoints the dashboard calls (spec section 4). */

export type Role = 'Patient' | 'Doctor' | 'ClinicStaff' | 'PlatformAdmin';
export type AppLang = 'ar' | 'en';
export type AppointmentStatus =
  'Pending' | 'Confirmed' | 'Cancelled' | 'Completed' | 'NoShow' | 'CheckedIn' | 'InProgress';
export type SlotStatus = 'Open' | 'Reserved' | 'Blocked';

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

/** RFC 7807 problem details with the stable machine `code`. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status: number;
  code?: string;
  /** With code FEATURE_DISABLED: the switched-off feature key. */
  feature?: string;
  /** With code COUPON_INVALID: why the coupon was refused. */
  reason?: string;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

// ---- Auth & profile -------------------------------------------------------

export interface CurrentUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: Role;
  preferredLanguage: AppLang;
  doctorId?: string | null;
  clinicId?: string | null;
  /** ClinicStaff only: a clinic admin may correct a closed visit's status. */
  isClinicAdmin?: boolean;
}

/**
 * One clinic this person may act for, and the role they hold there. The backend answers with every
 * membership at sign-in, on refresh and when a clinic is chosen, so the dashboard can offer the
 * choice without another round trip.
 */
export interface Membership {
  clinicId: string;
  clinicNameAr: string;
  clinicNameEn: string;
  role: Role;
  isClinicAdmin: boolean;
  doctorId?: string | null;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  isNewUser?: boolean;
  user: CurrentUser;
  memberships?: Membership[];
}

// ---- Dashboard appointments ----------------------------------------------

export interface DashboardAppointment {
  id: string;
  status: AppointmentStatus;
  slotId: string;
  startsAt: string;
  endsAt: string;
  startsAtLocal?: string;
  timezone: string;
  doctor: { id: string; name: string };
  patient: { id: string; fullName: string | null; phone: string };
  service?: { id: string; name: string; durationMinutes: number; priceEgp?: number | null } | null;
  patientNote?: string | null;
  cancelledBy?: 'Patient' | 'Clinic' | null;
  cancelReason?: string | null;

  // ---- phase 2 (always present from the API; only meaningful when the feature is on) ----
  /** familyAccounts: set when the visit is for a family member. `patient` is then the booker. */
  familyMember?: FamilyMemberRef | null;
  /** videoConsultation. */
  mode?: AppointmentMode;
  /** The price the clinic charges, recorded in cash at the desk whether online payments are on or not. */
  priceEgp?: number | null;
  discountEgp?: number | null;
  totalEgp?: number | null;
  paymentStatus?: PaymentStatus;
  /** Booking deposit: what the clinic asked for and what is paid online (the balance is settled at the clinic). */
  depositRequiredEgp?: number;
  depositPaidEgp?: number;
  /** insurance. */
  insurance?: AppointmentInsurance | null;
  /** reviews. */
  review?: { rating: number; comment?: string | null } | null;
  /** liveQueue: when the patient announced themselves at the clinic. */
  checkedInAt?: string | null;
  /** liveQueue: when the doctor started the visit. */
  startedAt?: string | null;
  /** Why the desk closed the visit as a no-show: the picklist answer and its own words. */
  noShowReason?: NoShowReason | null;
  noShowNote?: string | null;
  /** patientBlock: the clinic has this patient blocked right now and its block switch is on. The reason is the admin's. */
  blocked?: boolean;
  /** F1.2: the language the patient reads in, so the desk's WhatsApp reminder is worded in it. */
  patientLanguage?: string | null;
  /** followUpVisits: the doctor's follow-up — the days he asked for and the clinic-local date they fall on (F4). */
  followUpDays?: number | null;
  followUpOn?: string | null;
}

/**
 * followUpVisits: a visit whose doctor asked for the patient to come back, and who has no booking for it yet (F4.3).
 * `daysFromToday` is negative once the date has passed, so the screen reads "3 days late" without arithmetic.
 */
export interface DueBackVisit {
  id: string;
  doctorId: string;
  doctorName: string;
  patientUserId: string;
  patientName: string;
  patientPhone: string;
  dueBackOn: string;
  followUpDays?: number | null;
  daysFromToday: number;
  serviceId?: string | null;
  serviceName?: string | null;
  familyMember?: { id: string; fullName: string; relation: string } | null;
}

/** The desk's answer when a visit is closed as a no-show. The API stores the name; the labels are ours. */
export type NoShowReason =
  'Forgot' | 'Emergency' | 'Transport' | 'Cost' | 'RefusedTreatment' | 'Other';

export const NO_SHOW_REASONS: NoShowReason[] = [
  'Forgot',
  'Emergency',
  'Transport',
  'Cost',
  'RefusedTreatment',
  'Other',
];

export type AppointmentMode = 'InPerson' | 'Video';
export type PaymentStatus = 'Unpaid' | 'Pending' | 'Paid' | 'Refunded' | 'DepositPaid';
export type FamilyRelation = 'Child' | 'Spouse' | 'Parent' | 'Sibling' | 'Other';
export type InsuranceStatus = 'Pending' | 'Approved' | 'Rejected';

export interface FamilyMemberRef {
  id: string;
  fullName: string;
  relation: FamilyRelation;
}

export interface AppointmentInsurance {
  provider: { id: string; name: string };
  memberNumber: string;
  status: InsuranceStatus;
  note?: string | null;
}

export interface AppointmentQuery {
  doctorId?: string;
  status?: AppointmentStatus;
  from: string;
  to: string;
  page?: number;
  pageSize?: number;
}

export interface CreateAppointmentRequest {
  slotId: string;
  serviceId?: string | null;
  patientPhone: string;
  patientName: string;
  patientNote?: string | null;
  /** videoConsultation: omitted (in person) unless the doctor offers video. */
  mode?: AppointmentMode;
}

// ---- Doctors, services, slots --------------------------------------------

export interface Doctor {
  id: string;
  clinicId: string;
  /** The person behind the doctor: what removing their clinic access is addressed to. */
  userId?: string;
  specialtyId: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  bioAr?: string | null;
  bioEn?: string | null;
  photoUrl?: string | null;
  yearsExperience?: number | null;
  consultationFeeEgp?: number | null;
  isPublished: boolean;
  /**
   * The doctor's own switch: while it is on his fee and his services' prices are shown to patients. Off hides them
   * (the site and the app say «السعر عند العيادة») without touching booking; the clinic's and the platform's price
   * switches win over it.
   */
  showPrices?: boolean;
  /** videoConsultation. */
  offersVideo?: boolean;
  /** insurance: the providers this doctor accepts. */
  insuranceProviders?: { id: string; name: string }[];
}

export type UpdateDoctorRequest = Omit<
  Doctor,
  'id' | 'clinicId' | 'slug' | 'photoUrl' | 'insuranceProviders'
>;

/** Localized by the `Accept-Language` header (the API returns one `name`). */
export interface Specialty {
  id: string;
  name: string;
}

/**
 * Item 14: a clinic admin adds a doctor to his own clinic. The clinic is the session's and is never in the body; a phone
 * that already belongs to a doctor joins this clinic as a membership, and a new doctor starts unpublished.
 */
export interface CreateDoctorRequest {
  phone: string;
  nameAr: string;
  nameEn?: string;
  specialtyId: string;
  consultationFeeEgp?: number | null;
}

export interface Service {
  id: string;
  nameAr: string;
  nameEn: string;
  durationMinutes: number;
  priceEgp?: number | null;
  isActive: boolean;
}

export type ServiceRequest = Pick<
  Service,
  'nameAr' | 'nameEn' | 'durationMinutes' | 'priceEgp' | 'isActive'
>;

export interface Slot {
  id: string;
  doctorId: string;
  startsAt: string;
  endsAt: string;
  status: SlotStatus;
  /** Present on `Reserved` slots only. */
  appointmentId?: string | null;
  patientName?: string | null;
  patientPhone?: string | null;
}

export interface SlotQuery {
  from: string;
  to: string;
  status?: SlotStatus;
}

export interface CreateSlotRequest {
  startsAt: string;
  endsAt: string;
}

export type DayName =
  'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

/** `daysOfWeek` are English day names (the API serializes enums as strings). */
export interface BulkSlotsRequest {
  fromDate: string;
  toDate: string;
  daysOfWeek: DayName[];
  startTime: string;
  endTime: string;
  slotMinutes: number;
}

export interface BulkSlotsResult {
  created: number;
  skipped: number;
  skippedSlots?: { startsAt: string; endsAt: string; local: string; reason: string }[] | null;
}

export interface ApplyTemplateRequest {
  templateId: string;
  fromDate: string;
  toDate: string;
}

export interface DeleteSlotsResult {
  deleted: number;
  skippedReserved: number;
  /** Slots kept because a visit still points at them (backend #279): a slot with a visit is never deleted. */
  skippedWithVisit: number;
}

// ---- Clinic & admin -------------------------------------------------------

export interface Clinic {
  id: string;
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
  city: string;
  /** The governorate the clinic sits in, as the platform's place list names it. */
  region?: string;
  /** The platform's place list: the governorate and city rows the clinic points at (item 13). */
  governorateId?: string | null;
  cityId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone: string;
  timezone: string;
  isActive: boolean;
  /** When false, the public website and app hide consultation and service prices. */
  showPrices: boolean;
  /** True when one of the clinic's doctors works in a dental branch: only then do the chart and the dental consents show. */
  isDental?: boolean;
}

export type UpdateClinicRequest = Omit<Clinic, 'id' | 'timezone' | 'isActive'>;

/** One city or markaz of the platform's place list, from `GET /places`. */
export interface PlaceCity {
  id: string;
  name: string;
}

/** One governorate with its cities, named in the language the caller asked for. */
export interface PlaceGovernorate {
  id: string;
  name: string;
  cities: PlaceCity[];
}
export type CreateClinicRequest = Omit<UpdateClinicRequest, 'showPrices'> & { timezone?: string };

export interface AdminFeatureValue {
  effective: boolean;
  hasOverride: boolean;
}

export interface AdminClinicFeatures {
  clinicId: string;
  depositAmountEgp?: number | null;
  features: Record<string, AdminFeatureValue>;
}

export interface UpdateClinicFeaturesRequest {
  /** Keys to override (true/false) or reset to the deployment default (null). */
  features?: Record<string, boolean | null>;
  depositAmountEgp?: number;
  clearDepositAmountEgp?: boolean;
}

export interface CreateClinicUserRequest {
  phone: string;
  fullName: string;
  role: 'Doctor' | 'ClinicStaff';
  nameAr?: string;
  nameEn?: string;
  specialtyId?: string;
  isAdmin?: boolean;
}

export interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: Role;
  isActive: boolean;
  clinicId?: string | null;
  doctorId?: string | null;
  isAdmin?: boolean | null;
}

/** The OTP request answer when the backend runs with the dev-only reveal on; every other host sends no body. */
export interface OtpRequested {
  devOtp: string;
}

/** Where a doctor's verification stands, as his clinic sees it. `none` is a doctor who never sent his papers here. */
export type DoctorVerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

/**
 * The doctor's papers as this clinic sees them: the last submission sent from here, the console's reason when it was
 * refused, whether the badge is right now, and whether an approval no longer covers him because his data changed.
 */
export interface DoctorVerificationState {
  doctorId: string;
  doctorUserId: string;
  status: DoctorVerificationStatus;
  syndicateNumber: string | null;
  cardFileName: string | null;
  cardBytes: number | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  verified: boolean;
  needsReview: boolean;
}
