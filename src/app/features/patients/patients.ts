import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption } from '@angular/material/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSelect } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';

import { DoctorsApi } from '../../core/api/doctors.api';
import { Doctor } from '../../core/api/models';
import { PatientsApi } from '../../core/api/patients.api';
import { PageResult, PatientRow } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { PhonePipe } from '../../shared/phone.pipe';

/** patientRecords: searchable list of the patients who have visited the clinic. */
@Component({
  selector: 'app-patients',
  imports: [
    PhonePipe,
    FormsModule,
    RouterLink,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatOption,
    MatProgressBar,
    MatSelect,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'patients.title' | translate }}</h1>
        @if (canImport()) {
          <a mat-stroked-button routerLink="/patients/import">
            <mat-icon>upload_file</mat-icon>{{ 'patientImport.open' | translate }}
          </a>
        }
      </div>

      <form class="filters" role="search" (ngSubmit)="submit()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
          <mat-label>{{ 'patients.search' | translate }}</mat-label>
          <input
            matInput
            type="search"
            name="search"
            autocomplete="off"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
          />
          <mat-icon matSuffix aria-hidden="true">search</mat-icon>
        </mat-form-field>
        @if (showDoctorFilter()) {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'agenda.doctor' | translate }}</mat-label>
            <mat-select [value]="doctorId()" (selectionChange)="pickDoctor($event.value)">
              <mat-option value="">{{ 'common.all' | translate }}</mat-option>
              @for (d of doctors(); track d.id) {
                <mat-option [value]="d.id">{{ doctorName(d) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        <button mat-flat-button type="submit">{{ 'patients.searchAction' | translate }}</button>
      </form>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (result().items.length === 0 && !loading()) {
          <p class="empty-state">{{ 'patients.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'agenda.col.patient' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.phone' | translate }}</th>
                  <th scope="col">{{ 'patients.lastVisit' | translate }}</th>
                  <th scope="col">{{ 'patients.visits' | translate }}</th>
                  <th scope="col">{{ 'patients.noShows' | translate }}</th>
                  <th scope="col">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (p of result().items; track p.id) {
                  <tr>
                    <td [attr.data-label]="'agenda.col.patient' | translate">
                      @if (p.rosterOnly) {
                        <span
                          class="name plain"
                          dir="auto"
                          [title]="p.fullName || ('patients.noName' | translate)"
                          >{{
                          p.fullName || ('patients.noName' | translate)
                        }}</span>
                        <span
                          class="chip bad soft"
                          [title]="'patientImport.rosterHint' | translate"
                          >{{ 'patientImport.fromFile' | translate }}</span
                        >
                      } @else {
                        <a
                          class="name"
                          dir="auto"
                          [title]="p.fullName || ('patients.noName' | translate)"
                          [routerLink]="['/patients', p.id]"
                          >{{ p.fullName || ('patients.noName' | translate) }}</a
                        >
                      }
                      @if (p.noShowAlert) {
                        <span
                          class="chip bad"
                          [title]="
                            'patients.noShowAlertHint' | translate: { count: p.noShowInWindow ?? 0 }
                          "
                          >{{
                            'patients.noShowAlert' | translate: { count: p.noShowInWindow ?? 0 }
                          }}</span
                        >
                      }
                      @if (p.blocked) {
                        <span class="chip bad">{{ 'patients.blocked' | translate }}</span>
                      }
                    </td>
                    <td [attr.data-label]="'agenda.col.phone' | translate">
                      <span class="ltr-text">{{ p.phone | phone }}</span>
                    </td>
                    <td [attr.data-label]="'patients.lastVisit' | translate">
                      @if (p.lastVisitAt) {
                        {{ clinicTime.date(p.lastVisitAt) }}
                      } @else {
                        <span class="muted">{{ 'patients.noVisit' | translate }}</span>
                      }
                    </td>
                    <td class="num" [attr.data-label]="'patients.visits' | translate">
                      {{ p.appointmentsCount }}
                    </td>
                    <td class="num" [attr.data-label]="'patients.noShows' | translate">
                      {{ p.noShowCount }}
                    </td>
                    <td class="end">
                      @if (p.rosterOnly) {
                        @if (isClinicAdmin()) {
                          <button mat-stroked-button type="button" (click)="removeRoster(p)">
                            <mat-icon>person_remove</mat-icon
                            >{{ 'patientImport.remove' | translate }}
                          </button>
                        }
                      } @else {
                        <a mat-stroked-button [routerLink]="['/patients', p.id]">
                          <mat-icon>folder_open</mat-icon>{{ 'patients.open' | translate }}
                        </a>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (hasPages()) {
            <div class="pager">
              <button
                mat-icon-button
                type="button"
                [disabled]="page() <= 1"
                [attr.aria-label]="'agenda.previous' | translate"
                (click)="go(page() - 1)"
              >
                <mat-icon class="mirror">chevron_left</mat-icon>
              </button>
              <span class="num">{{ page() }}</span>
              <button
                mat-icon-button
                type="button"
                [disabled]="!hasNext()"
                [attr.aria-label]="'agenda.next' | translate"
                (click)="go(page() + 1)"
              >
                <mat-icon class="mirror">chevron_right</mat-icon>
              </button>
            </div>
          }
        }
      </section>
    </div>
  `,
  styles: `
    .search {
      flex: 1 1 320px;
      max-inline-size: 480px;
    }
    /* A long name takes two lines at most, then an ellipsis. One line cut a name that mixes Latin and Arabic from
       its start: the line runs left to right, and the Arabic part begins at the end that is cut. An unbounded cell stretched this table until every other column left the screen.
       Wide screens only: below 701px the row is a card and the name wraps there, the same
       way the queue's name cells behave. */
    @media (min-width: 701px) {
      .name {
        display: -webkit-inline-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        max-inline-size: 24ch;
        overflow: hidden;
        overflow-wrap: anywhere;
        vertical-align: middle;
      }
    }
    .chip.bad {
      display: inline-block;
      padding-block: 2px;
      padding-inline: 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      margin-inline-start: 8px;
      background: var(--ml-cancelled-bg, #fde7e7);
      color: var(--ml-cancelled, #b3261e);
    }
    .name {
      font-weight: 500;
      color: var(--mat-sys-primary);
      text-decoration: none;
    }
    .name.plain {
      color: inherit;
    }
    .chip.bad.soft {
      background: var(--mat-sys-surface-container-high, #eee);
      color: var(--mat-sys-on-surface-variant, #444);
    }
  `,
})
export class Patients {
  private readonly api = inject(PatientsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);
  protected readonly clinicTime = inject(ClinicTime);
  private readonly features = inject(FeaturesService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly draft = signal('');
  protected readonly search = signal('');
  protected readonly page = signal(1);
  // The doctor filter is for the people who see the whole clinic: a doctor's own list is already his patients.
  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly doctorId = signal('');
  protected readonly result = signal<PageResult<PatientRow>>({
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: 0,
  });
  protected readonly loading = signal(false);

  constructor() {
    // A doctor's list is already his patients, so only the people who see the whole clinic load the filter.
    if (this.auth.user()?.role !== 'Doctor') {
      this.doctorsApi.list().subscribe((d) => this.doctors.set(d));
    }
    // D2: signing out on this page sent one more list request with no token, which came back 401 and told the desk its
    // session had ended. The read is now closed while there is no session, and it asks for nothing on the way out.
    effect(() => {
      const search = this.search();
      const page = this.page();
      const doctorId = this.doctorId();
      if (this.auth.user() === null) return;
      untracked(() => this.load(search, page, doctorId));
    });
  }

  /** The import is the clinic admin's, and only while the clinic's patient-list switch is on. */
  protected canImport(): boolean {
    return this.features.isOn('patientImport') && this.isClinicAdmin();
  }

  protected isClinicAdmin(): boolean {
    return this.auth.user()?.isClinicAdmin === true;
  }

  /** Takes one person off the clinic's own list. Only that entry goes; the server writes it to the audit log. */
  protected removeRoster(row: PatientRow): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'patientImport.removeTitle',
          messageKey: 'patientImport.removeBody',
          confirmKey: 'patientImport.remove',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.removeRoster(row.id)),
      )
      .subscribe({
        next: () => {
          this.toast.success('patientImport.removedToast');
          this.reload();
        },
        error: (error) => this.toast.error(error),
      });
  }

  private reload(): void {
    this.load(this.search(), this.page(), this.doctorId());
  }

  private load(search: string, page: number, doctorId: string): void {
    this.loading.set(true);
    this.api.list(search, page, doctorId || null).subscribe({
      next: (result) => {
        this.result.set(result);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected submit(): void {
    this.page.set(1);
    this.search.set(this.draft().trim());
  }

  protected showDoctorFilter(): boolean {
    return this.auth.user()?.role !== 'Doctor' && this.doctors().length > 1;
  }

  protected pickDoctor(id: string): void {
    this.page.set(1);
    this.doctorId.set(id ?? '');
  }

  protected doctorName(d: Doctor): string {
    return localized(this.languages.language(), d.nameAr, d.nameEn);
  }

  protected hasPages(): boolean {
    return this.page() > 1 || this.hasNext();
  }

  protected hasNext(): boolean {
    const r = this.result();
    return r.pageSize > 0 && r.page * r.pageSize < r.totalCount;
  }

  protected go(page: number): void {
    this.page.set(page);
  }
}
