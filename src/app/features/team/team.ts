import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { PageResult } from '../../core/api/phase2.models';
import { TeamApi } from '../../core/api/team.api';
import { StaffMember, StaffStatus } from '../../core/api/team.models';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp } from '../../core/util/format';
import { StaffDialog } from './staff-dialog';
import { StaffEndDialog } from './staff-end-dialog';
import { StaffHistoryDrawer } from './staff-history-drawer';
import { StaffLinkDialog } from './staff-link-dialog';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';
import { PhonePipe } from '../../shared/phone.pipe';

/** teamManagement: the clinic's staff records. Clinic admin only. */
@Component({
  selector: 'app-team',
  imports: [
    PhonePipe,
    FormsModule,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatOption,
    MatSelect,
    MatProgressBar,
    StaffHistoryDrawer,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'team.title' | translate }}</h1>
        <button mat-flat-button type="button" (click)="add()">
          <mat-icon>person_add</mat-icon>{{ 'team.add' | translate }}
        </button>
      </div>
      <p class="muted intro">{{ 'team.intro' | translate }}</p>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
          <mat-label>{{ 'team.search' | translate }}</mat-label>
          <input
            matInput
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="apply()"
          />
          <mat-icon matSuffix>search</mat-icon>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'agenda.status' | translate }}</mat-label>
          <mat-select [value]="status()" (selectionChange)="status.set($event.value); apply()">
            <mat-option value="">{{ 'common.all' | translate }}</mat-option>
            <mat-option value="Active">{{ 'team.statuses.Active' | translate }}</mat-option>
            <mat-option value="Left">{{ 'team.statuses.Left' | translate }}</mat-option>
          </mat-select>
        </mat-form-field>
      </div>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (rows().length === 0 && !loading()) {
          <p class="empty-state">{{ 'team.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'team.fullName' | translate }}</th>
                  <th scope="col">{{ 'team.jobTitle' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.phone' | translate }}</th>
                  <th scope="col">{{ 'team.salary' | translate }}</th>
                  <th scope="col">{{ 'team.hiredOn' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.status' | translate }}</th>
                  <th scope="col">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (s of rows(); track s.id) {
                  <tr>
                    <td [attr.data-label]="'team.fullName' | translate">
                      <span dir="auto">{{ s.fullName }}</span>
                      @if (s.membershipId) {
                        <div class="muted small">{{ 'team.linked' | translate }}</div>
                      } @else {
                        <div class="muted small">{{ 'team.notLinked' | translate }}</div>
                      }
                    </td>
                    <td [attr.data-label]="'team.jobTitle' | translate">
                      <span dir="auto">{{ s.jobTitle }}</span>
                    </td>
                    <td [attr.data-label]="'agenda.col.phone' | translate">
                      @if (s.phone) {
                        <span class="ltr-text">{{ s.phone | phone }}</span>
                      } @else {
                        <span class="muted">-</span>
                      }
                    </td>
                    <td [attr.data-label]="'team.salary' | translate">
                      <span class="ltr-text">{{ money(s.monthlySalaryEgp) }}</span>
                      {{ 'common.egp' | translate }}
                    </td>
                    <td [attr.data-label]="'team.hiredOn' | translate">
                      {{ clinicTime.keyLabel(s.hiredOn, 'ccc d LLL yyyy') }}
                      @if (s.endedOn) {
                        <div class="muted small">
                          {{ 'team.endedOn' | translate }}
                          {{ clinicTime.keyLabel(s.endedOn, 'ccc d LLL yyyy') }}
                        </div>
                      }
                    </td>
                    <td [attr.data-label]="'agenda.col.status' | translate">
                      <span class="pill" [class]="'pill ' + (s.status === 'Active' ? 'ok' : '')">{{
                        'team.statuses.' + s.status | translate
                      }}</span>
                    </td>
                    <td class="end">
                      <button
                        mat-icon-button
                        type="button"
                        [attr.aria-label]="'common.edit' | translate"
                        [title]="'common.edit' | translate"
                        (click)="edit(s)"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                      <button
                        mat-icon-button
                        type="button"
                        [attr.aria-label]="
                          (s.membershipId ? 'team.unlink' : 'team.link') | translate
                        "
                        [title]="(s.membershipId ? 'team.unlink' : 'team.link') | translate"
                        (click)="link(s)"
                      >
                        <mat-icon>{{ s.membershipId ? 'link_off' : 'link' }}</mat-icon>
                      </button>
                      @if (s.membershipId) {
                        <button
                          mat-icon-button
                          type="button"
                          [disabled]="busyId() === s.id"
                          [attr.aria-label]="'team.removeAccess' | translate"
                          [title]="'team.removeAccess' | translate"
                          (click)="removeAccess(s)"
                        >
                          <mat-icon>person_off</mat-icon>
                        </button>
                      }
                      @if (s.status === 'Active') {
                        <button
                          mat-icon-button
                          type="button"
                          [attr.aria-label]="'team.end' | translate"
                          [title]="'team.end' | translate"
                          (click)="end(s)"
                        >
                          <mat-icon>event_busy</mat-icon>
                        </button>
                      } @else {
                        <button
                          mat-icon-button
                          type="button"
                          [disabled]="busyId() === s.id"
                          [attr.aria-label]="'team.reactivate' | translate"
                          [title]="'team.reactivate' | translate"
                          (click)="reactivate(s)"
                        >
                          <mat-icon>undo</mat-icon>
                        </button>
                      }
                      <button
                        mat-icon-button
                        type="button"
                        [attr.aria-label]="'team.history' | translate"
                        [title]="'team.history' | translate"
                        (click)="openHistory(s)"
                      >
                        <mat-icon>history</mat-icon>
                      </button>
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

    @if (historyOf(); as member) {
      <app-staff-history-drawer [member]="member" (closed)="historyOf.set(null)" />
    }
  `,
  styles: `
    .intro {
      margin-block: -8px 16px;
    }
    .small {
      font-size: 12px;
    }
    .search {
      flex: 1 1 320px;
    }
  `,
})
export class Team {
  private readonly api = inject(TeamApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  protected readonly clinicTime = inject(ClinicTime);

  protected readonly search = signal('');
  protected readonly status = signal<StaffStatus | ''>('');
  protected readonly page = signal(1);
  protected readonly rows = signal<StaffMember[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly historyOf = signal<StaffMember | null>(null);
  private readonly reload = signal(0);

  constructor() {
    effect(() => {
      const query = { status: this.status(), q: this.search() };
      const page = this.page();
      this.reload();
      this.loading.set(true);
      this.api.list(query, page).subscribe({
        next: (result: PageResult<StaffMember>) => {
          this.rows.set(result.items);
          this.total.set(result.totalCount);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    });
  }

  protected apply(): void {
    this.page.set(1);
    this.reload.update((n) => n + 1);
  }

  protected go(page: number): void {
    this.page.set(page);
  }

  protected hasNext(): boolean {
    return this.page() * 20 < this.total();
  }

  protected hasPages(): boolean {
    return this.total() > 20;
  }

  protected money(value: number): string {
    return egp(value);
  }

  protected add(): void {
    this.dialog
      .open(StaffDialog, { data: {}, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((saved?: StaffMember) => {
        if (saved) {
          this.apply();
          this.toast.success('team.saved');
        }
      });
  }

  protected edit(member: StaffMember): void {
    this.dialog
      .open(StaffDialog, { data: { member }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((saved?: StaffMember) => {
        if (saved) {
          this.apply();
          this.toast.success('team.saved');
        }
      });
  }

  protected link(member: StaffMember): void {
    if (member.membershipId) {
      this.busyId.set(member.id);
      this.api.unlink(member.id).subscribe({
        next: () => {
          this.busyId.set(null);
          this.apply();
          this.toast.success('team.unlinked');
        },
        error: () => this.busyId.set(null),
      });
      return;
    }

    this.dialog
      .open(StaffLinkDialog, { data: { member }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((linked?: StaffMember) => {
        if (linked) {
          this.apply();
          this.toast.success('team.linkedSaved');
        }
      });
  }

  /**
   * Takes someone's login off the clinic, which is not the same as ending their work: the record, the salary and the
   * history stay. The API refuses a doctor who still has patients booked, and its message carries the count.
   */
  protected removeAccess(member: StaffMember): void {
    const data: ConfirmDialogData = {
      titleKey: 'team.removeAccessTitle',
      messageKey: 'team.removeAccessMessage',
      messageParams: { name: member.fullName },
      confirmKey: 'team.removeAccess',
      destructive: true,
    };
    this.dialog
      .open(ConfirmDialog, { data, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((confirmed?: boolean) => {
        if (!confirmed) return;
        this.busyId.set(member.id);
        this.api.removeMembership(member.id).subscribe({
          next: () => {
            this.busyId.set(null);
            this.apply();
            this.toast.success('team.removeAccessDone');
          },
          error: (error: unknown) => {
            this.busyId.set(null);
            this.toast.error(error);
          },
        });
      });
  }

  protected end(member: StaffMember): void {
    this.dialog
      .open(StaffEndDialog, { data: { member }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((ended?: StaffMember) => {
        if (ended) {
          this.apply();
          this.toast.success('team.ended');
        }
      });
  }

  protected reactivate(member: StaffMember): void {
    this.busyId.set(member.id);
    this.api.reactivate(member.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.apply();
        this.toast.success('team.reactivated');
      },
      error: () => this.busyId.set(null),
    });
  }

  protected openHistory(member: StaffMember): void {
    this.historyOf.set(member);
  }
}
