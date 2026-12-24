import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';

import { ProceduresApi } from '../../core/api/procedures.api';
import { ClinicProcedure } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { Counted } from '../../core/i18n/counted';
import { localized } from '../../core/i18n/localized';
import { egp } from '../../core/util/format';
import { ProcedureDialog } from './procedure-dialog';

/**
 * item 3: the clinic's price list. One price per treatment for the whole clinic, so every doctor quotes the same
 * number. The doctor reads it; the clinic admin adds and edits (the server refuses a doctor's write with 403), and
 * every change lands in the clinic's audit trail.
 */
@Component({
  selector: 'app-procedures',
  imports: [
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'procedures.title' | translate }}</h1>
        @if (canEdit()) {
          <button mat-flat-button type="button" (click)="open()">
            <mat-icon>add</mat-icon>{{ 'procedures.add' | translate }}
          </button>
        }
      </div>

      <p class="muted intro">{{ (canEdit() ? 'procedures.introAdmin' : 'procedures.introDoctor') | translate }}</p>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        <div class="toolbar">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
            <mat-label>{{ 'procedures.search' | translate }}</mat-label>
            <mat-icon matPrefix>search</mat-icon>
            <input matInput [value]="search()" (input)="search.set(value($event))" />
          </mat-form-field>
          @if (rows().length > 0) {
            <span class="muted small">{{ counted.text('treatments', rows().length) }}</span>
          }
        </div>

        @if (!loading() && rows().length === 0) {
          <p class="empty-state">{{ (search() ? 'procedures.noMatch' : 'procedures.empty') | translate }}</p>
        } @else if (rows().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'procedures.treatment' | translate }}</th>
                  <th scope="col">{{ 'procedures.price' | translate }}</th>
                  <th scope="col">{{ 'procedures.sortOrder' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.status' | translate }}</th>
                  @if (canEdit()) {
                    <th scope="col">
                      <span class="sr-only">{{ 'common.actions' | translate }}</span>
                    </th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (p of rows(); track p.id) {
                  <tr [class.inactive]="!p.isActive">
                    <td [attr.data-label]="'procedures.treatment' | translate">
                      <span dir="auto">{{ name(p) }}</span>
                      @if (other(p)) {
                        <span class="muted other" dir="auto">{{ other(p) }}</span>
                      }
                    </td>
                    <td class="num" [attr.data-label]="'procedures.price' | translate">
                      {{ price(p) }} {{ 'common.egp' | translate }}
                    </td>
                    <td class="num" [attr.data-label]="'procedures.sortOrder' | translate">
                      {{ p.sortOrder }}
                    </td>
                    <td [attr.data-label]="'agenda.col.status' | translate">
                      <span class="pill" [class.ok]="p.isActive">{{
                        (p.isActive ? 'procedures.onList' : 'procedures.stopped') | translate
                      }}</span>
                    </td>
                    @if (canEdit()) {
                      <td class="actions-cell">
                        <button
                          mat-icon-button
                          type="button"
                          [attr.aria-label]="'common.edit' | translate"
                          (click)="open(p)"
                        >
                          <mat-icon>edit</mat-icon>
                        </button>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .intro {
      margin: 0 0 12px;
      max-inline-size: 70ch;
    }
    /* The field and the count are two things, not one: the count keeps its own room beside the box. */
    .toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-block-end: 12px;
    }
    .search {
      inline-size: min(340px, 100%);
    }
    .toolbar .small {
      white-space: nowrap;
    }
    .other {
      display: block;
      font-size: 12px;
    }
    .actions-cell {
      text-align: end;
      white-space: nowrap;
    }
    @media (max-width: 700px) {
      td.num {
        white-space: normal;
      }
    }
  `,
})
export class Procedures {
  private readonly api = inject(ProceduresApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);
  protected readonly counted = inject(Counted);

  protected readonly all = signal<ClinicProcedure[]>([]);
  protected readonly loading = signal(true);
  protected readonly search = signal('');
  /** The price list is the clinic's money: the owner (or an admin he named) changes it, a doctor only reads it. */
  protected readonly canEdit = computed(() => this.auth.isClinicAdmin());

  protected readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.all().filter(
      (p) =>
        !q || p.nameAr.toLowerCase().includes(q) || p.nameEn.toLowerCase().includes(q),
    );
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.api.list().subscribe({
      next: (rows) => {
        this.all.set(rows);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** The name in the reader's language, with the other one beside it. */
  protected name(p: ClinicProcedure): string {
    return localized(this.languages.language(), p.nameAr, p.nameEn);
  }

  protected other(p: ClinicProcedure): string {
    const lang = this.languages.language();
    const other = lang === 'ar' ? p.nameEn : p.nameAr;
    return other === this.name(p) ? '' : other;
  }

  protected price(p: ClinicProcedure): string {
    return egp(p.priceEgp);
  }

  protected open(procedure?: ClinicProcedure): void {
    this.dialog
      .open(ProcedureDialog, { data: { procedure }, maxWidth: '96vw' })
      .afterClosed()
      .pipe(filter((saved): saved is ClinicProcedure => !!saved))
      .subscribe(() => {
        this.toast.success('procedures.saved');
        this.load();
      });
  }
}
