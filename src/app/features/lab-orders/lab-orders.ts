import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, distinctUntilChanged, map, of, Subject, switchMap } from 'rxjs';

import { DoctorsApi } from '../../core/api/doctors.api';
import { LabOrdersApi } from '../../core/api/lab-orders.api';
import { LabOrder, LabOrderStatus } from '../../core/api/lab-orders.models';
import { Doctor } from '../../core/api/models';
import { PatientRow } from '../../core/api/phase2.models';
import { PatientsApi } from '../../core/api/patients.api';
import { AuthService } from '../../core/auth/auth.service';
import { PermissionsService } from '../../core/auth/permissions.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { egp } from '../../core/util/format';
import { DateField } from '../../shared/date-field';

/**
 * labOrders: the work the clinic sent to a dental lab. The desk writes an order down, moves it along, and the clinic admin
 * can put its cost in the books once.
 */
@Component({
  selector: 'app-lab-orders',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatIcon,
    MatLabel,
    MatInput,
    MatOption,
    MatSelect,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'labOrders.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'labOrders.intro' | translate }}</p>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'labOrders.status' | translate }}</mat-label>
          <mat-select [ngModel]="status()" (ngModelChange)="status.set($event)">
            <mat-option value="">{{ 'common.all' | translate }}</mat-option>
            @for (s of statuses; track s) {
              <mat-option [value]="s">{{ 'labOrders.state.' + s | translate }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>

      @if (notLinked()) {
        <div class="panel notice" role="alert">
          <mat-icon aria-hidden="true">link_off</mat-icon>
          <p>{{ 'labOrders.error.notLinked' | translate }}</p>
        </div>
      } @else {
      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (orders().length === 0 && !loading()) {
          <p class="empty-state">{{ 'labOrders.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'labOrders.col.patient' | translate }}</th>
                  <th scope="col">{{ 'labOrders.col.work' | translate }}</th>
                  <th scope="col">{{ 'labOrders.col.tooth' | translate }}</th>
                  <th scope="col">{{ 'labOrders.col.lab' | translate }}</th>
                  <th scope="col">{{ 'labOrders.col.due' | translate }}</th>
                  <th scope="col">{{ 'labOrders.col.cost' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.status' | translate }}</th>
                  <th scope="col"><span class="sr-only">{{ 'common.actions' | translate }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (order of orders(); track order.id) {
                  <tr>
                    <td [attr.data-label]="'labOrders.col.patient' | translate">
                      <span dir="auto">{{ order.patientName || '-' }}</span>
                    </td>
                    <td [attr.data-label]="'labOrders.col.work' | translate">
                      <span dir="auto">{{ order.workType }}</span>
                    </td>
                    <td [attr.data-label]="'labOrders.col.tooth' | translate">{{ order.tooth || '-' }}</td>
                    <td [attr.data-label]="'labOrders.col.lab' | translate">{{ order.labName || '-' }}</td>
                    <td [attr.data-label]="'labOrders.col.due' | translate">{{ order.dueOn || '-' }}</td>
                    <td class="num" [attr.data-label]="'labOrders.col.cost' | translate">
                      {{ order.costEgp === null || order.costEgp === undefined ? '-' : egp(order.costEgp) }}
                    </td>
                    <td [attr.data-label]="'agenda.col.status' | translate">
                      <span class="pill" [class]="'pill ' + tone(order.status)">
                        {{ 'labOrders.state.' + order.status | translate }}
                      </span>
                    </td>
                    <td class="end">
                      @if (!canEdit()) {
                        <span class="muted">-</span>
                      }
                      @for (next of canEdit() ? nextStates(order) : []; track next) {
                        <button
                          mat-stroked-button
                          type="button"
                          [disabled]="busyId() === order.id"
                          (click)="advance(order, next)"
                        >
                          {{ 'labOrders.to.' + next | translate }}
                        </button>
                      }
                      @if (canEdit() && canRecordCost() && order.costEgp) {
                        <button
                          mat-stroked-button
                          type="button"
                          [disabled]="busyId() === order.id"
                          (click)="recordExpense(order)"
                        >
                          <mat-icon>receipt_long</mat-icon>{{ 'labOrders.recordCost' | translate }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
      }

      @if (canEdit() && !notLinked()) {
      <section class="panel form-panel">
        <h2>{{ 'labOrders.addTitle' | translate }}</h2>
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.searchPatient' | translate }}</mat-label>
            <input matInput [ngModel]="patientSearch()" (ngModelChange)="searchPatients($event)" />
            @if (patientSearchState() === 'loading') {
              <mat-hint role="status">{{ 'labOrders.searching' | translate }}</mat-hint>
            } @else if (patientSearchState() === 'empty') {
              <mat-hint role="status">{{ 'labOrders.noPatientsFound' | translate }}</mat-hint>
            } @else if (patientSearchState() === 'error') {
              <mat-hint role="alert">{{ 'labOrders.searchFailed' | translate }}</mat-hint>
            }
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.col.patient' | translate }}</mat-label>
            <mat-select [ngModel]="patientUserId()" (ngModelChange)="patientUserId.set($event)">
              @for (p of patients(); track p.id) {
                <mat-option [value]="p.id">{{ p.fullName || p.phone }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (!isDoctor()) {
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'labOrders.doctor' | translate }}</mat-label>
              <mat-select [ngModel]="doctorId()" (ngModelChange)="pickDoctor($event)">
                <mat-option [value]="null">{{ 'labOrders.noDoctor' | translate }}</mat-option>
                @for (d of doctors(); track d.id) {
                  <mat-option [value]="d.id">{{ doctorName(d) }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          }
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.col.work' | translate }}</mat-label>
            <input matInput [ngModel]="workType()" (ngModelChange)="workType.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.col.tooth' | translate }}</mat-label>
            <input matInput type="number" [ngModel]="tooth()" (ngModelChange)="tooth.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.col.lab' | translate }}</mat-label>
            <input matInput [ngModel]="labName()" (ngModelChange)="labName.set($event)" />
          </mat-form-field>
          <app-date-field
            [label]="'labOrders.col.due' | translate"
            subscriptSizing="dynamic"
            [ngModel]="dueOn()"
            (ngModelChange)="dueOn.set($event)"
          />
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'labOrders.col.cost' | translate }}</mat-label>
            <input matInput type="number" [ngModel]="cost()" (ngModelChange)="cost.set($event)" />
          </mat-form-field>
          <button
            mat-flat-button
            type="button"
            [disabled]="busy() || !patientUserId() || !workType().trim()"
            (click)="add()"
          >
            {{ 'common.save' | translate }}
          </button>
        </div>
      </section>
      }
    </div>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }
    .form-panel {
      margin-top: 16px;
    }
    .intro {
      margin-bottom: 12px;
    }
    .notice {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
    }
    .notice p {
      margin: 0;
    }
    .error {
      color: var(--mat-sys-error);
      margin: 8px 0 0;
    }
    .end button + button {
      margin-inline-start: 6px;
    }
  `,
})
export class LabOrders {
  private readonly api = inject(LabOrdersApi);
  private readonly patientsApi = inject(PatientsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionsService);
  private readonly toast = inject(ToastService);
  private readonly patientSearchTerms = new Subject<string>();
  private readonly languages = inject(LanguageService);

  protected readonly statuses: LabOrderStatus[] = ['Draft', 'Sent', 'Received', 'Fitted', 'Cancelled'];
  /**
   * Recording the cost writes the clinic's money, so it asks for the matrix's expenses.edit, the same key the API checks
   * (Ahmed, Dec 20, 2026); the admin flag alone no longer decides it.
   */
  protected readonly canRecordCost = computed(() => this.permissions.can('expenses.edit'));

  /** Writing an order, moving it and recording its cost are the matrix's lab.edit; the API checks the same key. */
  protected readonly canEdit = computed(() => this.permissions.can('lab.edit'));
  /**
   * A doctor who is not the clinic's admin: his orders are his own, so the form never names a doctor and the API fills in
   * his name (the owner's decision, 29 Dec 2026).
   */
  protected readonly isDoctor = computed(
    () => this.auth.role() === 'Doctor' && !this.auth.isClinicAdmin(),
  );

  protected readonly orders = signal<LabOrder[]>([]);
  protected readonly patients = signal<PatientRow[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly status = signal<LabOrderStatus | ''>('');

  /** The doctors the desk and the clinic admin may name on an order. */
  protected readonly doctors = signal<Doctor[]>([]);
  /** The doctor named on the order; empty is allowed, so the order carries no doctor. */
  protected readonly doctorId = signal<string | null>(null);
  /** The API refused with 403: this account is not linked to a doctor, so it cannot read or write the clinic's orders. */
  protected readonly notLinked = signal(false);

  protected readonly patientSearch = signal('');
  protected readonly patientSearchState = signal<'idle' | 'loading' | 'results' | 'empty' | 'error'>('idle');
  protected readonly patientUserId = signal('');
  protected readonly workType = signal('');
  protected readonly tooth = signal<number | null>(null);
  protected readonly labName = signal('');
  protected readonly dueOn = signal('');
  protected readonly cost = signal<number | null>(null);

  constructor() {
    effect(() => {
      const query = { status: this.status() };
      this.load(query);
    });
    this.patientSearchTerms
      .pipe(
        map((term) => term.trim()),
        distinctUntilChanged(),
        switchMap((term) => {
          this.patients.set([]);
          this.patientUserId.set('');
          if (!term) {
            this.patientSearchState.set('idle');
            return of({ items: [], error: false, term });
          }
          this.patientSearchState.set('loading');
          return this.patientsApi.list(term).pipe(
            map((page) => ({ items: page.items, error: false, term })),
            catchError(() => of({ items: [], error: true, term })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ items, error, term }) => {
        if (term !== this.patientSearch().trim()) return;
        if (error) {
          this.patientSearchState.set('error');
          return;
        }
        this.patients.set(items);
        this.patientSearchState.set(term ? (items.length ? 'results' : 'empty') : 'idle');
      });
    // Only the desk and the clinic admin name a doctor; a doctor's own orders carry his name from the API.
    if (!this.isDoctor()) {
      this.doctorsApi.list().subscribe((rows) => this.doctors.set(rows));
    }
  }

  protected pickDoctor(id: string | null): void {
    this.doctorId.set(id);
  }

  protected doctorName(d: Doctor): string {
    return localized(this.languages.language(), d.nameAr, d.nameEn);
  }

  protected load(query = { status: this.status() }): void {
    this.loading.set(true);
    // The refusal is read here so a doctor whose account is not linked hears what is wrong, not a generic failure.
    this.api.list(query, { skipErrorToast: true }).subscribe({
      next: (rows) => {
        this.orders.set(rows);
        this.notLinked.set(false);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        // Only a doctor's 403 means "your account is not linked to a doctor"; the desk hears the API's own reason.
        if (this.isDoctor() && this.isForbidden(error)) {
          this.notLinked.set(true);
          return;
        }
        this.toast.error(error);
      },
    });
  }

  private isForbidden(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 403;
  }

  protected searchPatients(term: string): void {
    this.patientSearch.set(term);
    this.patientSearchTerms.next(term);
  }

  /** The two moves a desk makes from here: to the lab, and back. The rest are done where the work happens. */
  protected nextStates(order: LabOrder): LabOrderStatus[] {
    return order.status === 'Draft'
      ? ['Sent', 'Cancelled']
      : order.status === 'Sent'
        ? ['Received', 'Cancelled']
        : order.status === 'Received'
          ? ['Fitted']
          : [];
  }

  protected tone(status: LabOrderStatus): string {
    return { Draft: '', Sent: 'info', Received: 'warn', Fitted: 'ok', Cancelled: 'bad' }[status];
  }

  protected egp = egp;

  protected advance(order: LabOrder, status: LabOrderStatus): void {
    this.busyId.set(order.id);
    this.api.setStatus(order.id, status).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success('labOrders.moved');
        this.load();
      },
      error: () => {
        this.busyId.set(null);
        this.load();
      },
    });
  }

  protected recordExpense(order: LabOrder): void {
    this.busyId.set(order.id);
    this.api.recordExpense(order.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success('labOrders.costRecorded');
      },
      error: () => this.busyId.set(null),
    });
  }

  protected add(): void {
    // A doctor never names a doctor: the API puts his own name on the order. The desk may name one or leave it empty.
    const doctorId = this.isDoctor() ? null : this.doctorId();
    this.busy.set(true);
    this.api
      .create(
        {
          patientUserId: this.patientUserId(),
          doctorId,
          workType: this.workType().trim(),
          tooth: this.tooth() === null ? null : Number(this.tooth()),
          labName: this.labName().trim() || null,
          dueOn: this.dueOn() || null,
          costEgp: this.cost() === null ? null : Number(this.cost()),
        },
        { skipErrorToast: true },
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.workType.set('');
          this.tooth.set(null);
          this.cost.set(null);
          this.toast.success('labOrders.added');
          this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          // A doctor the clinic has not linked gets the reason; anything else keeps the API's own words.
          if (this.isDoctor() && this.isForbidden(error)) {
            this.notLinked.set(true);
            return;
          }
          this.toast.error(error);
        },
      });
  }
}
