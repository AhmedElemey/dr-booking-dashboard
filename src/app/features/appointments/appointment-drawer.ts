import { DateTime } from 'luxon';

import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSelect } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observer, filter, map, switchMap } from 'rxjs';

import { AppointmentsApi } from '../../core/api/appointments.api';
import { AuthService } from '../../core/auth/auth.service';
import { DoctorsApi } from '../../core/api/doctors.api';
import { InsuranceApi } from '../../core/api/insurance.api';
import {
  DashboardAppointment,
  NO_SHOW_REASONS,
  NoShowReason,
  PaymentStatus,
  Slot,
} from '../../core/api/models';
import { PaymentsApi } from '../../core/api/payments.api';
import { PatientBlocksApi } from '../../core/api/patient-blocks.api';
import { FeaturesService } from '../../core/config/features.service';
import { egp } from '../../core/util/format';
import { Rating } from '../../shared/rating';
import { ToastService } from '../../core/http/toast.service';
import { isolatePhone } from '../../core/format/phone';
import { Clock } from '../../core/time/clock';
import { addDays, todayKey } from '../../core/time/clinic-time';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { futureSlots } from '../../core/time/future-slots';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';
import { Drawer } from '../../shared/drawer';
import { SlotPicker } from '../../shared/slot-picker';
import { StatusChip } from '../../shared/status-chip';
import { PhonePipe } from '../../shared/phone.pipe';
import {
  MarkPaidDialog,
  MarkPaidDialogData,
  MarkPaidDialogResult,
} from '../../shared/mark-paid-dialog';
import { availableActions } from './appointment-actions';
import { reminderHref as buildReminderHref } from './whatsapp-reminder';

/** Only https links are opened (the host link comes from the API; defence in depth). */
export function isHttpsUrl(value: string | null | undefined): boolean {
  try {
    return !!value && new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

type Mode = 'view' | 'cancel' | 'reschedule' | 'reject' | 'correct' | 'noShow' | 'complete';

/**
 * How long until the patient comes back. "Not now" is the default so today's flow is unchanged for anyone who ignores
 * the picker; the custom option takes 1 to 365 days, which is the range the API accepts (F4).
 */
export type FollowUpChoice = 'none' | '7' | '14' | '30' | 'custom';

export const FOLLOW_UP_CHOICES: readonly FollowUpChoice[] = ['none', '7', '14', '30', 'custom'];

/** Appointment detail with every status action: approve/reject (Pending), reschedule, cancel (with reason), complete, no-show. */
@Component({
  selector: 'app-appointment-drawer',
  imports: [
    PhonePipe,
    FormsModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatOption,
    MatProgressSpinner,
    MatSelect,
    TranslatePipe,
    Drawer,
    SlotPicker,
    StatusChip,
    Rating,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './appointment-drawer.html',
  styleUrl: './appointment-drawer.scss',
})
export class AppointmentDrawer implements OnInit {
  private readonly api = inject(AppointmentsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly clock = inject(Clock);
  private readonly translate = inject(TranslateService);
  private readonly paymentsApi = inject(PaymentsApi);
  private readonly insuranceApi = inject(InsuranceApi);
  private readonly blocksApi = inject(PatientBlocksApi);
  private readonly auth = inject(AuthService);
  protected readonly features = inject(FeaturesService);
  protected readonly clinicTime = inject(ClinicTime);

  /** The WhatsApp reminder for this visit, or '' when there is none (see the agenda's copy of the rule). */
  protected reminder(a: DashboardAppointment): string {
    const clinic = this.clinicTime.clinic();
    return clinic ? buildReminderHref(a, clinic, DateTime.fromMillis(this.clinicTime.now())) : '';
  }
  /** A number inside a translated sentence has no element to isolate it, so it carries its own isolate characters. */
  protected readonly isolatePhone = isolatePhone;

  readonly appointmentId = input.required<string>();
  /** Emitted after any successful change so the parent can refresh its list. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  protected readonly appointment = signal<DashboardAppointment | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  /**
   * A cancelled or rejected visit whose payment is still recorded as Paid: the patient's money is with the clinic and
   * nobody has said otherwise. Derived from the appointment itself, so it is there after every refresh, not only in
   * the session that cancelled the visit.
   */
  protected readonly refundOutstanding = computed(() => {
    const a = this.appointment();
    if (!a || a.status !== 'Cancelled') return false;
    return a.paymentStatus === 'Paid' || a.paymentStatus === 'DepositPaid';
  });
  /**
   * The clinic's no-show rule blocked this account itself: the drawer says so on a no-show, so nobody looks for the
   * block by hand. Only an automatic block reads here; a block the clinic placed is the patient file's business.
   */
  protected readonly autoBlocked = signal(false);
  protected readonly mode = signal<Mode>('view');
  protected cancelReason = '';
  protected rejectReason = '';
  protected insuranceNote = '';
  protected correctReason = '';
  protected readonly correctTarget = signal<'Completed' | 'NoShow' | null>(null);
  // The no-show form: the desk picks a reason and may add its own words.
  protected readonly noShowReasons = NO_SHOW_REASONS;
  protected noShowReason: NoShowReason | null = null;
  protected noShowNote = '';
  // The close step: how long until the patient comes back, or nothing at all (F4).
  protected readonly followUpChoices = FOLLOW_UP_CHOICES;
  protected followUpChoice: FollowUpChoice = 'none';
  protected followUpCustomDays: number | null = null;

  protected readonly openSlots = signal<Slot[]>([]);
  /** True until the availability request answers: an empty list before then is not "no slots". */
  protected readonly slotsLoading = signal(false);
  /** The availability request failed: say so and offer a retry, instead of an empty list. */
  protected readonly slotsError = signal(false);
  protected readonly targetSlot = signal<Slot | null>(null);
  private slotsDoctorId: string | null = null;

  protected readonly actions = computed(() => {
    const a = this.appointment();
    if (!a) return null;
    const actions = availableActions(a.status, a.startsAt, a.endsAt, this.clock.now());
    // Only a clinic admin or the visit's own doctor may correct a closed visit (the server enforces it too).
    return this.canCorrect() ? actions : { ...actions, correct: null };
  });
  private readonly canCorrect = computed(
    () => this.auth.role() === 'Doctor' || this.auth.user()?.isClinicAdmin === true,
  );
  protected readonly hasAnyAction = computed(() => {
    const actions = this.actions();
    return (
      !!actions &&
      (Object.values(actions).some(Boolean) || this.canCheckIn() || this.canStartVisit())
    );
  });

  /**
   * liveQueue: the doctor announces his own patient and starts the visit from the dialog, the same
   * two steps the clinic has on the queue screen (D-03). Check-in opens on the day of the visit,
   * which is the rule the API applies; a doctor can only reach his own appointments anyway.
   */
  protected readonly canCheckIn = computed(() => {
    const a = this.appointment();
    return (
      !!a &&
      this.auth.role() === 'Doctor' &&
      this.features.isOn('liveQueue') &&
      a.status === 'Confirmed' &&
      this.clinicTime.dateKey(a.startsAt, a.timezone) === todayKey(a.timezone, this.clock.now())
    );
  });

  /** liveQueue: a checked-in visit is the doctor's to start (CheckedIn to InProgress). */
  protected readonly canStartVisit = computed(() => {
    const a = this.appointment();
    return (
      !!a &&
      this.auth.role() === 'Doctor' &&
      this.features.isOn('liveQueue') &&
      a.status === 'CheckedIn'
    );
  });
  protected readonly heading = computed(() => this.translate.instant('drawer.title'));

  /** Whether a "Mark paid" (cash) action applies. */
  protected readonly canMarkPaid = computed(() => {
    const a = this.appointment();
    const status: PaymentStatus = a?.paymentStatus ?? 'Unpaid';
    return (
      !!a &&
      // Cash changes hands at the desk: the patient is in the clinic, so the visit is checked in, under way or done.
      (a.status === 'CheckedIn' || a.status === 'InProgress' || a.status === 'Completed') &&
      (status === 'Unpaid' || status === 'Pending' || status === 'DepositPaid') &&
      (a.totalEgp ?? 0) > 0
    );
  });

  /**
   * A refund is the clinic admin's call: the API answers 403 to a receptionist and to the visit's own
   * doctor, so the button is not offered to either.
   */
  protected readonly canRefund = computed(
    () =>
      this.auth.isClinicAdmin() &&
      ['Paid', 'DepositPaid'].includes(this.appointment()?.paymentStatus ?? ''),
  );

  /**
   * A deposit is paid online, so this only means anything while online payments are on; the rest
   * is settled at the clinic in cash, which the clinic records either way.
   */
  protected readonly depositBalance = computed(() => {
    const a = this.appointment();
    return a && this.features.isOn('onlinePayments') && (a.depositPaidEgp ?? 0) > 0
      ? Math.max(0, (a.totalEgp ?? 0) - (a.depositPaidEgp ?? 0))
      : null;
  });

  protected readonly showVideoJoin = computed(() => {
    const a = this.appointment();
    return !!a && a.mode === 'Video' && a.status === 'Confirmed';
  });

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.get(this.appointmentId()).subscribe({
      next: (appointment) => {
        this.appointment.set(appointment);
        this.loading.set(false);
        this.readBlockState(appointment);
      },
      error: () => {
        this.loading.set(false);
        this.closed.emit();
      },
    });
  }

  // ---- actions ----

  /** Approve a Pending booking: straight through, no confirm dialog (nothing is lost). */
  protected approve(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api.approve(appointment.id).subscribe(this.afterChange('drawer.approved'));
  }

  protected startReject(): void {
    this.rejectReason = '';
    this.mode.set('reject');
  }

  /** liveQueue: Confirmed to CheckedIn (the clinic's "تسجيل وصول" on the queue screen). */
  protected checkIn(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api.checkIn(appointment.id).subscribe(this.afterChange('queue.checkedIn'));
  }

  /** liveQueue: CheckedIn to InProgress (the clinic's "بدء الزيارة" on the queue screen). */
  protected startVisit(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api.start(appointment.id).subscribe(this.afterChange('queue.started'));
  }

  protected submitReject(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api
      .reject(appointment.id, this.rejectReason.trim())
      .subscribe(this.afterChangeAskingRefund('drawer.rejected', appointment));
  }

  protected confirmAndRun(kind: 'complete' | 'noShow', titleKey: string, messageKey: string): void {
    const appointment = this.appointment();
    if (!appointment) return;
    const data: ConfirmDialogData = { titleKey, messageKey, confirmKey: titleKey };
    this.dialog
      .open(ConfirmDialog, { data })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => {
          this.busy.set(true);
          return kind === 'complete'
            ? this.api.complete(appointment.id)
            : this.api.noShow(appointment.id);
        }),
      )
      .subscribe(this.afterChange('drawer.updated'));
  }

  /**
   * Closing the visit. With the follow-up switch on the desk picks when the patient comes back, in the same call that
   * closes the visit; with it off the old confirm-then-close flow stands exactly as it was (F4).
   */
  protected startComplete(): void {
    if (!this.features.isOn('followUpVisits')) {
      this.confirmAndRun('complete', 'drawer.complete', 'drawer.completeConfirm');
      return;
    }
    this.followUpChoice = 'none';
    this.followUpCustomDays = null;
    this.mode.set('complete');
  }

  /** The days to send, or null when the desk chose "no follow-up" or left the custom field empty. */
  protected followUpDays(): number | null {
    if (this.followUpChoice === 'none') return null;
    if (this.followUpChoice === 'custom') {
      const days = this.followUpCustomDays;
      if (days == null || !Number.isFinite(days)) return null;
      const whole = Math.trunc(days);
      return whole >= 1 && whole <= 365 ? whole : null;
    }
    return Number(this.followUpChoice);
  }

  protected submitComplete(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api
      .complete(appointment.id, this.followUpDays())
      .subscribe(this.afterChange('drawer.updated'));
  }

  /** The desk records why the patient did not turn up, so the file and the reports can say it. */
  protected startNoShow(): void {
    this.noShowReason = null;
    this.noShowNote = '';
    this.mode.set('noShow');
  }

  protected submitNoShow(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api
      .noShow(appointment.id, this.noShowReason, this.noShowNote)
      .subscribe(this.afterChange('drawer.updated'));
  }

  protected startCorrect(target: 'Completed' | 'NoShow'): void {
    this.correctTarget.set(target);
    this.correctReason = '';
    this.mode.set('correct');
  }

  protected submitCorrect(): void {
    const appointment = this.appointment();
    const target = this.correctTarget();
    if (!appointment || !target) return;
    this.busy.set(true);
    this.api
      .correctStatus(appointment.id, target, this.correctReason.trim())
      .subscribe(this.afterChange('drawer.corrected'));
  }

  protected startCancel(): void {
    this.cancelReason = '';
    this.mode.set('cancel');
  }

  protected submitCancel(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api
      .cancel(appointment.id, this.cancelReason.trim())
      .subscribe(this.afterChangeAskingRefund('drawer.cancelled', appointment));
  }

  /**
   * A visit that was paid and is now cancelled or rejected leaves the patient's money with the clinic, so the desk is
   * asked whether it went back. Answering yes opens the usual refund dialog (a cash refund is logged with its reason);
   * answering not yet keeps the payment as it is and marks it on the drawer, so a cancelled visit never reads as a
   * settled Paid one without anyone looking.
   */
  private askRefundIfPaid(was: DashboardAppointment): void {
    const paid = was.paymentStatus === 'Paid' || was.paymentStatus === 'DepositPaid';
    if (!paid || (was.totalEgp ?? 0) <= 0) return;
    const data: ConfirmDialogData = {
      titleKey: 'drawer.refundQuestionTitle',
      messageKey: 'drawer.refundQuestionMessage',
      messageParams: { amount: egp(was.totalEgp) },
      confirmKey: 'drawer.refundQuestionYes',
      cancelKey: 'drawer.refundQuestionNo',
    };
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, { data })
      .afterClosed()
      .subscribe((refunded) => {
        // "Not yet" needs nothing stored: the cancelled visit keeps its Paid payment, and the drawer derives the
        // outstanding mark from that, so it is still there after a refresh.
        if (refunded === true) this.refundFor(was);
      });
  }

  /** The same change handler, plus the refund question the cancelled visit earns. */
  private afterChangeAskingRefund(
    successKey: string,
    was: DashboardAppointment,
  ): Partial<Observer<unknown>> {
    const base = this.afterChange(successKey);
    return {
      ...base,
      next: (value: unknown) => {
        (base.next as ((v: unknown) => void) | undefined)?.(value);
        this.askRefundIfPaid(was);
      },
    };
  }

  protected startReschedule(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.mode.set('reschedule');
    this.targetSlot.set(null);
    this.loadOpenSlots(appointment.doctor.id);
  }

  private loadOpenSlots(doctorId: string): void {
    const today = this.clinicTime.today();
    this.slotsDoctorId = doctorId;
    this.slotsLoading.set(true);
    this.slotsError.set(false);
    this.openSlots.set([]);
    this.doctorsApi
      .slots(doctorId, { from: today, to: addDays(today, 13), status: 'Open' })
      .subscribe({
        next: (slots) => {
          // The availability answer starts at the beginning of today, so it still holds the slots
          // that have already gone; offering one of those fails with "this slot's time has passed".
          this.openSlots.set(futureSlots(slots, this.clock.now()));
          this.slotsLoading.set(false);
        },
        error: () => {
          this.slotsLoading.set(false);
          // A failed request is not "no open slots": the fortnight may be full of them.
          this.slotsError.set(true);
        },
      });
  }

  /** Asks for the same doctor's open slots again after a failed request. */
  protected retrySlots(): void {
    const doctorId = this.slotsDoctorId ?? this.appointment()?.doctor.id;
    if (doctorId) this.loadOpenSlots(doctorId);
  }

  protected submitReschedule(): void {
    const appointment = this.appointment();
    const target = this.targetSlot();
    if (!appointment || !target) return;
    this.busy.set(true);
    this.api
      .reschedule(appointment.id, target.id)
      .subscribe(this.afterChange('drawer.rescheduled'));
  }

  protected back(): void {
    this.mode.set('view');
  }

  /** Shared observer: toast + refresh on success; resync with the server on failure. */
  private afterChange(successKey: string): Partial<Observer<unknown>> {
    return {
      next: () => {
        this.busy.set(false);
        this.mode.set('view');
        this.toast.success(successKey);
        this.refetch();
      },
      error: () => {
        this.busy.set(false);
        // The slot or status may have changed under us (SLOT_TAKEN, INVALID_TRANSITION).
        const current = this.appointment();
        if (this.mode() === 'reschedule' && current) this.loadOpenSlots(current.doctor.id);
        this.refetch();
      },
    };
  }

  /** Reloads the detail (the action endpoints' bodies are not relied upon) and tells the parent. */
  private refetch(): void {
    this.api.get(this.appointmentId()).subscribe((fresh) => {
      this.appointment.set(fresh);
      this.readBlockState(fresh);
      this.changed.emit();
    });
  }

  /**
   * Asks the clinic's patient blocks whether this visit's no-show blocked the account by itself. Nothing is asked
   * unless the visit is a no-show and the clinic has patient blocking on: a clinic without it has no block to show,
   * and a booking that is not a no-show cannot have earned one.
   */
  private readBlockState(appointment: DashboardAppointment): void {
    this.autoBlocked.set(false);
    if (appointment.status !== 'NoShow' || !this.features.isOn('patientBlock')) return;
    this.blocksApi.state(appointment.patient.id).subscribe({
      next: (state) => this.autoBlocked.set(state.blocked && state.source === 'AutoNoShow'),
      // The switch can be off on the server, or the patient may not be this clinic's: either way there is no line.
      error: () => this.autoBlocked.set(false),
    });
  }

  // ---- phase 2 actions ----

  protected money(value: number | null | undefined): string {
    return egp(value);
  }

  /** videoConsultation: opens the host link; the API refuses (VIDEO_NOT_OPEN) outside the window. */
  protected joinVideo(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.api.video(appointment.id).subscribe({
      next: (link) => {
        this.busy.set(false);
        if (isHttpsUrl(link.joinUrl)) window.open(link.joinUrl, '_blank', 'noopener');
        else this.toast.failure('drawer.videoLinkInvalid');
      },
      error: () => this.busy.set(false),
    });
  }

  protected markPaid(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    // How the money came in is the desk's answer, not a guess: cash, InstaPay or wallet, with the transfer number if any.
    this.dialog
      .open<MarkPaidDialog, MarkPaidDialogData, MarkPaidDialogResult | null>(MarkPaidDialog, {
        data: {},
      })
      .afterClosed()
      .pipe(
        filter((answer): answer is MarkPaidDialogResult => !!answer && typeof answer === 'object'),
        switchMap((answer) => {
          this.busy.set(true);
          return this.paymentsApi.markPaid(appointment.id, answer);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.toast.success('drawer.paidMarked');
          this.appointment.set(updated);
          this.changed.emit();
        },
        error: () => {
          this.busy.set(false);
          this.refetch();
        },
      });
  }

  /** A cash refund is logged with the person and the reason, so the reason is asked for and required. */
  protected refund(): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.refundFor(appointment);
  }

  private refundFor(appointment: DashboardAppointment): void {
    const data: ConfirmDialogData = {
      titleKey: 'payments.refundTitle',
      messageKey: 'drawer.refundMessage',
      messageParams: { amount: egp(appointment.totalEgp) },
      confirmKey: 'payments.refund',
      destructive: true,
      reason: { labelKey: 'drawer.refundReason', required: true },
    };
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean | string>(ConfirmDialog, { data })
      .afterClosed()
      .pipe(
        filter(
          (reason): reason is string => typeof reason === 'string' && reason.trim().length > 0,
        ),
        switchMap((reason) => {
          this.busy.set(true);
          return this.paymentIdOf(appointment).pipe(map((paymentId) => ({ paymentId, reason })));
        }),
        switchMap(({ paymentId, reason }) => {
          if (!paymentId) throw new Error('payment-not-found');
          return this.paymentsApi.refund(paymentId, reason.trim());
        }),
      )
      .subscribe({
        ...this.afterChange('drawer.refunded'),
        error: (e) => {
          this.busy.set(false);
          if (e instanceof Error) this.toast.failure('drawer.paymentNotFound');
          this.refetch();
        },
      });
  }

  /**
   * The API's appointment payload has no payment id, so look the Paid payment up. `from`/`to`
   * filter on the payment's creation date, which is normally close to the visit.
   */
  private paymentIdOf(a: DashboardAppointment) {
    const day = this.clinicTime.dateKey(a.startsAt, a.timezone);
    return this.paymentsApi
      .list({ from: addDays(day, -365), to: addDays(day, 60), status: 'Paid' })
      .pipe(map((page) => page.items.find((p) => p.appointmentId === a.id)?.id ?? null));
  }

  protected decideInsurance(status: 'Approved' | 'Rejected'): void {
    const appointment = this.appointment();
    if (!appointment) return;
    this.busy.set(true);
    this.insuranceApi
      .decide(appointment.id, status, this.insuranceNote.trim() || null)
      .subscribe(
        this.afterChange(
          status === 'Approved' ? 'drawer.insuranceApproved' : 'drawer.insuranceRejected',
        ),
      );
  }
}
