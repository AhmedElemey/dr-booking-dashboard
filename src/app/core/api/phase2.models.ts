/** DTOs for the phase 2 endpoints (docs/FEATURES-PHASE2.md). Money is decimal EGP. */

import { AppointmentStatus, DashboardAppointment, DayName, FamilyRelation, Paged } from './models';

export type { Paged };

/** Lists that are paged on the wire may arrive as `{items}` or as a bare array; accept both. */
export type MaybePaged<T> = T[] | Paged<T> | { items: T[]; totalCount?: number };

export interface PageResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

// ---- medical record access log ----

/** What a logged access was about: the record itself, one entry, a file, the medical info, the chart, a prescription or a consent. */
export type RecordAccessResource =
  | 'PatientRecord'
  | 'Entry'
  | 'Attachment'
  | 'MedicalInfo'
  | 'Chart'
  | 'Prescription'
  | 'Consent'
  | 'TreatmentPlan';

/** What was done to it. */
export type RecordAccessAction =
  'Viewed' | 'Created' | 'Updated' | 'Deleted' | 'Uploaded' | 'Replaced' | 'Downloaded';

/** One row of the append-only trail: who touched the record, what they touched, and when. */
export interface RecordAccessRow {
  id: string;
  resource: RecordAccessResource;
  resourceId: string;
  actorUserId: string;
  actorName: string | null;
  action: RecordAccessAction;
  createdAt: string;
}

// ---- holidays ----

export type HolidaySource = 'Manual' | 'EgyptPublic';

export interface Holiday {
  id: string;
  clinicId: string;
  date: string;
  nameAr: string;
  nameEn: string;
  source: HolidaySource;
}

export interface CreateHolidayRequest {
  clinicId: string;
  date: string;
  nameAr: string;
  nameEn: string;
}

export interface ImportHolidaysResult {
  created: number;
  skipped: number;
}

// ---- working-hours templates ----

export interface TemplateRule {
  dayOfWeek: DayName;
  start: string;
  end: string;
}

export interface WorkingHoursTemplate {
  id: string;
  clinicId?: string;
  name: string;
  slotMinutes: number;
  rules: TemplateRule[];
}

export type WorkingHoursTemplateRequest = Pick<
  WorkingHoursTemplate,
  'name' | 'slotMinutes' | 'rules'
>;

// ---- waiting list ----

export type WaitingStatus = 'Waiting' | 'Notified' | 'Booked' | 'Cancelled' | 'Expired';

export interface WaitingListEntry {
  id: string;
  patient: { id: string; fullName: string | null; phone: string };
  familyMember?: { id: string; fullName: string; relation: FamilyRelation } | null;
  doctor: { id: string; name: string };
  date: string;
  serviceId?: string | null;
  status: WaitingStatus;
  notifiedAt?: string | null;
  createdAt: string;
}

export interface WaitingListQuery {
  doctorId?: string;
  date?: string;
  status?: WaitingStatus | '';
}

// ---- payments ----

export type PaymentRecordStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded' | 'Cancelled';
export type PaymentMethod = 'Online' | 'Cash' | 'InstaPay' | 'Wallet';

export interface DashboardPayment {
  id: string;
  appointmentId: string;
  amountEgp: number;
  status: PaymentRecordStatus;
  method: PaymentMethod;
  provider?: string | null;
  providerRef?: string | null;
  createdAt: string;
  paidAt?: string | null;
  refundedAt?: string | null;
  patient?: { id: string; fullName: string | null; phone?: string } | null;
  doctor?: { id: string; name: string } | null;
  startsAt?: string | null;
  /** The transfer number the desk typed for an InstaPay or wallet payment. */
  transactionRef?: string | null;
  /** Who took the money at the desk. */
  recordedByUserId?: string | null;
  /** What the clinic has already given back of this payment, and what is left of it. */
  refundedEgp?: number;
  remainingEgp?: number;
}

/** One treatment-plan installment payment as listed on the dashboard Payments screen. */
export interface DashboardPlanPayment {
  id: string;
  planId: string;
  planTitle: string;
  installmentId: string;
  installmentNumber: number;
  patientId: string;
  familyMemberId: string | null;
  patientName: string;
  doctor: { id: string; name: string } | null;
  amountEgp: number;
  method: 'Cash' | 'InstaPay' | 'Wallet';
  referenceNumber: string | null;
  /** Clinic-local calendar day; deliberately has no time. */
  paidOn: string;
  status: 'Recorded' | 'Cancelled';
}

/** What one patient owes: everything the visits charge, what was paid, and the difference. */
export interface PatientBalance {
  userId: string;
  fullName: string;
  phone: string;
  totalEgp: number;
  paidEgp: number;
  remainingEgp: number;
}

export interface PaymentsQuery {
  from: string;
  to: string;
  status?: PaymentRecordStatus | '';
  doctorId?: string;
}

// ---- insurance ----

export interface InsuranceProvider {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
}

export type InsuranceProviderRequest = Pick<InsuranceProvider, 'nameAr' | 'nameEn' | 'isActive'>;

// ---- patients ----

export interface PatientRow {
  id: string;
  fullName: string | null;
  phone: string;
  lastVisitAt?: string | null;
  appointmentsCount: number;
  /** Q4: how often the patient did not show up (the clinic sees this; there is no booking block). */
  noShowCount: number;
  /** The clinic's no-show rule, sent only while its switch is on: the count inside the window and the red badge. */
  noShowInWindow?: number | null;
  noShowAlert?: boolean | null;
  /** patientBlock: the clinic has this patient blocked right now, sent only while its block switch is on. */
  blocked?: boolean | null;
  /** patientImport: a person the clinic wrote down who has no visit here yet. The id is the roster row's, and the file does not open. */
  rosterOnly?: boolean | null;
}

/** F6.2: the four states a row of an imported file can be in. Nothing about whether the phone has an account. */
export type PatientImportState = 'willBeAdded' | 'duplicateInFile' | 'alreadyInYourList' | 'invalid';

export interface PatientImportRow {
  row: number;
  name: string;
  phone: string;
  state: PatientImportState;
  /** Which cell of an invalid row failed; null on every other row. */
  reason?: 'invalidName' | 'invalidPhone' | null;
}

export interface PatientImportResult {
  saved: boolean;
  counts: {
    willBeAdded: number;
    duplicateInFile: number;
    alreadyInYourList: number;
    invalid: number;
  };
  rows: PatientImportRow[];
}

/** One no-show the clinic's count is made of: the day of the visit, the doctor and the desk's reason. */
export interface PatientNoShow {
  appointmentId: string;
  date: string;
  doctorName: string;
  reason?: string | null;
  note?: string | null;
}

export interface FamilyMember {
  id: string;
  fullName: string;
  relation: FamilyRelation;
  dateOfBirth?: string | null;
  gender?: 'Male' | 'Female' | null;
}

export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface MedicalInfo {
  bloodType?: string | null;
  allergies?: string | null;
  chronicConditions?: string | null;
  medications?: string | null;
  updatedAt?: string | null;
}

export type RecordKind =
  | 'Note'
  | 'Diagnosis'
  | 'Prescription'
  | 'Attachment'
  | 'Consent'
  /** A photo or scan of an x-ray: JPG, PNG or PDF only, no DICOM (item 6). */
  | 'Xray'
  /** A recorded voice note on the visit or the patient record (item 4). */
  | 'VoiceNote';

export interface RecordEntry {
  id: string;
  appointmentId?: string | null;
  doctorId?: string | null;
  doctorName?: string | null;
  authorUserId?: string;
  authorName?: string | null;
  familyMemberId?: string | null;
  kind: RecordKind;
  title: string;
  body?: string | null;
  attachmentUrl?: string | null;
  visibleToPatient: boolean;
  /** Set by the server on a consent for a child: the guardian signed it. */
  signedByGuardian?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface RecordRequest {
  kind: RecordKind;
  title: string;
  body?: string | null;
  visibleToPatient: boolean;
  appointmentId?: string | null;
  familyMemberId?: string | null;
}

export const TOOTH_CONDITIONS = [
  'Caries',
  'Filling',
  'Crown',
  'RootCanal',
  'Implant',
  'Bridge',
  'Veneer',
  'Sealant',
  'Fracture',
  'Missing',
  'Extracted',
  'Other',
] as const;
export type ToothCondition = (typeof TOOTH_CONDITIONS)[number];
export type ToothStatus = 'Planned' | 'InProgress' | 'Done';

/** One finding or treatment on a tooth (FDI number). The newest entry per tooth is its current state. */
export interface ToothEntry {
  id: string;
  tooth: number;
  surfaces: string | null;
  condition: ToothCondition;
  status: ToothStatus;
  note: string | null;
  familyMemberId?: string | null;
  appointmentId?: string | null;
  doctorId?: string | null;
  authorUserId?: string;
  authorName?: string | null;
  /** The price-list line this work is billed as, when the doctor picked one. */
  procedureId?: string | null;
  /** The treatment's name in the reader's language, as the server resolved it. */
  procedureName?: string | null;
  /** What the treatment cost when the entry was written: a snapshot, not today's list price. */
  priceEgp?: number | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ToothEntryRequest {
  tooth: number;
  surfaces: string | null;
  condition: ToothCondition;
  status: ToothStatus;
  note: string | null;
  familyMemberId?: string | null;
  /** The priced treatment this entry is, when the doctor picked one from the clinic's price list. */
  procedureId?: string | null;
}

/**
 * One treatment on the clinic's price list (item 3). The clinic prices it once for all its doctors; the tooth entry
 * keeps the price it was recorded with, so a later change never rewrites an old visit.
 */
export interface ClinicProcedure {
  id: string;
  nameAr: string;
  nameEn: string;
  priceEgp: number;
  /** False when the clinic stopped offering it: the row stays so old visits keep their name. */
  isActive: boolean;
  sortOrder: number;
}

/** What the clinic sends for one treatment; every field is optional on update and keeps its stored value. */
export interface ClinicProcedureRequest {
  nameAr?: string | null;
  nameEn?: string | null;
  priceEgp?: number | null;
  isActive?: boolean | null;
  sortOrder?: number | null;
}

export interface PatientAppointment {
  id: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt?: string;
  timezone?: string;
  doctor: { id: string; name: string };
  service?: { id: string; name: string } | null;
  familyMember?: DashboardAppointment['familyMember'];
}

export interface PatientDetail {
  patient: { id: string; fullName: string | null; phone: string };
  /** Q4: how often the patient did not show up. */
  noShowCount: number;
  /** The clinic's no-show rule, sent only while its switch is on. */
  noShowInWindow?: number | null;
  noShowAlert?: boolean | null;
  noShowsInWindow?: PatientNoShow[] | null;
  familyMembers: FamilyMember[];
  medicalInfo: MedicalInfo | null;
  appointments: PatientAppointment[];
  records: RecordEntry[];
}

// ---- reviews ----

export type ReviewStatus = 'Published' | 'Hidden';

export interface DashboardReview {
  id: string;
  appointmentId?: string;
  doctor: { id: string; name: string };
  /** Flat patient name, as the API sends it. */
  patientName?: string | null;
  rating: number;
  comment?: string | null;
  status: ReviewStatus;
  reply?: string | null;
  repliedAt?: string | null;
  createdAt: string;
}

export interface ReviewsQuery {
  doctorId?: string;
  status?: ReviewStatus | '';
  page?: number;
}

// ---- coupons ----

export type DiscountType = 'Percent' | 'Fixed';

export interface Coupon {
  id: string;
  clinicId?: string | null;
  code: string;
  titleAr: string;
  titleEn: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  discountType: DiscountType;
  value: number;
  maxDiscountEgp?: number | null;
  validFrom: string;
  validTo: string;
  maxRedemptions?: number | null;
  perPatientLimit: number;
  doctorId?: string | null;
  serviceId?: string | null;
  isPublic: boolean;
  isActive: boolean;
  /** The code works on a patient's first booking only (backend #287): a cancelled or rejected booking does not count. */
  firstBookingOnly?: boolean;
  redemptionsCount: number;
  createdAt?: string;
}

/** Where one of the clinic's coupons stands with the home screen. Null when it was never sent for it. */
export type HomeOfferState = 'Pending' | 'Approved' | 'Hidden';

export interface ClinicOffer {
  couponId: string;
  code: string;
  homeState: HomeOfferState | null;
  requestedAt?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  bannerUrl?: string | null;
  /** The console's reason when it turned the offer down. */
  decisionNote?: string | null;
  decidedAt?: string | null;
}

export type CouponRequest = Omit<Coupon, 'id' | 'clinicId' | 'redemptionsCount' | 'createdAt'>;

export interface CouponRedemption {
  couponId?: string;
  appointmentId: string;
  patientUserId?: string;
  patientName?: string | null;
  discountEgp: number;
  createdAt: string;
}

// ---- recall campaigns ----

export type RecallChannel = 'Auto' | 'Sms' | 'WhatsApp' | 'Push';
export type RecallMode = 'OneOff' | 'Recurring';

export interface RecallCampaign {
  id: string;
  clinicId?: string;
  name: string;
  messageAr: string;
  messageEn: string;
  channel: RecallChannel;
  monthsSinceLastVisit: number;
  doctorId?: string | null;
  serviceId?: string | null;
  mode: RecallMode;
  isActive: boolean;
  lastRunAt?: string | null;
  createdAt?: string;
}

export type RecallCampaignRequest = Omit<
  RecallCampaign,
  'id' | 'clinicId' | 'lastRunAt' | 'createdAt'
>;

export interface RecallPreview {
  audienceCount: number;
  sample: { name: string; phone: string; lastVisitAt?: string | null }[];
}

export interface RecallSendResult {
  sent: number;
  failed: number;
  skipped: number;
}

export interface RecallSend {
  id: string;
  campaignId?: string;
  patientUserId?: string;
  patientName?: string | null;
  channel: 'Push' | 'Sms' | 'WhatsApp';
  status: 'Sent' | 'Failed' | 'Skipped';
  sentAt: string;
}

// ---- reports ----

export type GroupBy = 'Day' | 'Week' | 'Month';

export interface ReportQuery {
  from: string;
  to: string;
  doctorId?: string;
  groupBy: GroupBy;
}

export interface BookingsReport {
  totals: {
    booked: number;
    completed: number;
    cancelled: number;
    noShow: number;
    cancellationRate: number;
  };
  series: {
    period: string;
    booked: number;
    completed: number;
    cancelled: number;
    noShow: number;
  }[];
  byDoctor: { doctorId: string; name: string; booked: number; completed: number }[];
  byService: { serviceId?: string; name: string; booked: number; completed: number }[];
  bySource: { patient: number; staff: number };
  /** How patients said they found the clinic. Sent to the clinic admin only, and only while referralSource is on. */
  byReferralSource?: { source: string; count: number }[] | null;
}

export interface RevenueReport {
  totals: {
    expectedEgp: number;
    collectedEgp: number;
    onlineEgp: number;
    cashEgp: number;
    /** The two ways the desk takes money that are not a card: InstaPay and a wallet. */
    instaPayEgp: number;
    walletEgp: number;
    discountsEgp: number;
    refundsEgp: number;
    /** Treatment-plan instalments, kept apart from the visits' money: they are the same three ways in. */
    planCashEgp?: number;
    planInstaPayEgp?: number;
    planWalletEgp?: number;
  };
  series: {
    period: string;
    expectedEgp: number;
    collectedEgp: number;
    refundsEgp?: number;
    planCashEgp?: number;
    planInstaPayEgp?: number;
    planWalletEgp?: number;
  }[];
  byDoctor: {
    /** Null on the one row that holds the money belonging to no doctor: a desk payment kept on the patient. */
    doctorId: string | null;
    name: string | null;
    expectedEgp: number;
    collectedEgp: number;
    planCashEgp?: number;
    planInstaPayEgp?: number;
    planWalletEgp?: number;
  }[];
}

// ---- open visits ----

/**
 * A visit the clinic never closed (backend #288): still checked in or in progress from an earlier day, or confirmed
 * with its day gone by and no check-in. Nothing closes one of these on its own; reception opens it and closes it, or
 * records a no-show.
 */
export interface OpenVisit {
  id: string;
  doctorId: string;
  doctorName: string;
  patientUserId: string;
  /** The account holder the visit is booked under. */
  patientName: string;
  /** The family member the visit is for, when it is not the account holder himself (backend #288). */
  familyMember?: { id: string; fullName: string; relation: FamilyRelation } | null;
  patientPhone: string;
  startsAt: string;
  status: 'CheckedIn' | 'InProgress' | 'Confirmed';
  serviceId?: string | null;
  serviceName?: string | null;
}

// ---- messages ----

export type MessageChannel = 'Push' | 'Sms' | 'WhatsApp';

export interface OutboundMessage {
  id: string;
  channel: MessageChannel;
  to: string;
  userId?: string | null;
  kind: string;
  body: string;
  status: 'Sent' | 'Failed';
  providerRef?: string | null;
  error?: string | null;
  createdAt: string;
}

export interface MessagesQuery {
  channel?: MessageChannel | '';
  from?: string;
  to?: string;
  page?: number;
}

export interface VideoLink {
  joinUrl: string;
  opensAt: string;
  closesAt: string;
}

// ---- live queue ----

/** liveQueue: one row of today's queue: the visit and its 1-based position. */
export interface DashboardQueueEntry {
  appointment: DashboardAppointment;
  position: number;
}

/** Where a treatment plan stands. A draft is still being written; an active plan is what the patient agreed to. */
export type TreatmentPlanStatus = 'Draft' | 'Active' | 'Completed' | 'Cancelled';

/** One line of a plan: a treatment from the clinic's price list, on a tooth or on the mouth as a whole. */
export interface PlanItem {
  id: string;
  stageId: string;
  procedureId: string;
  nameAr: string;
  nameEn: string;
  /** What one of this treatment cost when the line was written: a later price change never re-prices a quote. */
  priceEgp: number;
  quantity: number;
  lineTotalEgp: number;
  tooth: number | null;
  surfaces: string | null;
  note: string | null;
}

export interface PlanStage {
  id: string;
  title: string;
  note: string | null;
  sortOrder: number;
  subtotalEgp: number;
  items: PlanItem[];
}

export interface TreatmentPlan {
  id: string;
  patientUserId: string;
  familyMemberId: string | null;
  doctorId: string | null;
  doctorName: string | null;
  title: string;
  note: string | null;
  status: TreatmentPlanStatus;
  /** What the patient owes for the plan: the lines minus the admin's discount. */
  totalEgp: number;
  stages: PlanStage[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  /** What the lines add up to before the discount. Absent from an older server. */
  grossTotalEgp?: number;
  discountEgp?: number;
  discountPercent?: number | null;
  discountReason?: string | null;
  discountAt?: string | null;
}

/** One plan as the patient's list reads it, without its stages. */
export interface PlanSummary {
  id: string;
  title: string;
  status: TreatmentPlanStatus;
  totalEgp: number;
  stageCount: number;
  itemCount: number;
  createdAt: string;
  discountEgp?: number;
}

export interface PlanItemRequest {
  procedureId: string;
  quantity?: number | null;
  tooth?: number | null;
  surfaces?: string | null;
  note?: string | null;
}

export interface PlanStageRequest {
  title: string;
  note?: string | null;
  sortOrder?: number | null;
  items?: PlanItemRequest[];
}

export interface PlanRequest {
  title: string;
  note?: string | null;
  familyMemberId?: string | null;
  doctorId?: string | null;
  stages?: PlanStageRequest[];
}

export interface PlanUpdateRequest {
  title?: string | null;
  note?: string | null;
  status?: TreatmentPlanStatus | null;
}

/** How the clinic took plan money: cash, InstaPay or a wallet. Nothing is collected online. */
export type PlanPaymentMethod = 'Cash' | 'InstaPay' | 'Wallet';

/** A recorded payment keeps its row: a mistake is cancelled with a reason, never erased. */
export type PlanPaymentStatus = 'Recorded' | 'Cancelled';

/** Money the clinic took against one installment of a plan. */
export interface PlanPayment {
  id: string;
  amountEgp: number;
  method: PlanPaymentMethod;
  referenceNumber: string | null;
  paidOn: string;
  note: string | null;
  status: PlanPaymentStatus;
  recordedByUserId: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledByUserId: string | null;
  cancelReason: string | null;
}

export interface PlanInstallment {
  id: string;
  sortOrder: number;
  amountEgp: number;
  dueOn: string;
  note: string | null;
  paidEgp: number;
  remainingEgp: number;
  payments: PlanPayment[];
  /** How much of this installment the plan's discount took off; the amount is already net of it. */
  discountEgp?: number;
}

/** A plan's money: what it totals, what the schedule asks for, what is paid and what is left. */
export interface PlanMoney {
  planId: string;
  totalEgp: number;
  scheduledEgp: number;
  paidEgp: number;
  remainingEgp: number;
  installments: PlanInstallment[];
  grossTotalEgp?: number;
  discountEgp?: number;
  discountPercent?: number | null;
}

/** The clinic's cap on plan discounts, and the platform's ceiling above it. */
export interface PlanDiscountCap {
  maxPercent: number;
  platformMaxPercent: number;
}

export interface PlanDiscountRequest {
  percent: number;
  reason: string;
}

export interface PlanPaymentRequest {
  amountEgp: number;
  method?: PlanPaymentMethod;
  referenceNumber?: string | null;
  paidOn?: string | null;
  note?: string | null;
}
