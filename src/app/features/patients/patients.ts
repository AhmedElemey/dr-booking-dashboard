import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption } from '@angular/material/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSelect } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { DoctorsApi } from '../../core/api/doctors.api';
import { Doctor } from '../../core/api/models';
import { PatientsApi } from '../../core/api/patients.api';
import { PageResult, PatientRow } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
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
                      <a
                        class="name"
                        dir="auto"
                        [title]="p.fullName || ('patients.noName' | translate)"
                        [routerLink]="['/patients', p.id]"
                        >{{ p.fullName || ('patients.noName' | translate) }}</a
                      >
                      @if (p.noShowAlert) {
                        <span
                          class="chip bad"
                          [title]="'patients.noShowAlertHint' | translate: { count: p.noShowInWindow ?? 0 }"
                          >{{ 'patients.noShowAlert' | translate: { count: p.noShowInWindow ?? 0 } }}</span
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
                      <a mat-stroked-button [routerLink]="['/patients', p.id]">
                        <mat-icon>folder_open</mat-icon>{{ 'patients.open' | translate }}
                      </a>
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
    /* A long name stays on one line and is cut with an ellipsis, as the queue does (#87):
       an unbounded cell stretched this table until every other column left the screen.
       Wide screens only: below 701px the row is a card and the name wraps there, the same
       way the queue's name cells behave. */
    @media (min-width: 701px) {
      .name {
        display: inline-block;
        max-inline-size: 18ch;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        vertical-align: bottom;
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
  `,
})
export class Patients {
  private readonly api = inject(PatientsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);
  protected readonly clinicTime = inject(ClinicTime);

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
    effect(() => {
      const search = this.search();
      const page = this.page();
      const doctorId = this.doctorId();
      this.loading.set(true);
      this.api.list(search, page, doctorId || null).subscribe({
        next: (result) => {
          this.result.set(result);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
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
