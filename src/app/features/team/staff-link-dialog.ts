import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { TeamApi } from '../../core/api/team.api';
import { LinkableMembership, StaffMember } from '../../core/api/team.models';
import { PhonePipe } from '../../shared/phone.pipe';

export interface StaffLinkDialogData {
  member: StaffMember;
}

/** Point a staff record at the account this person signs in with. Closes with the linked record. */
@Component({
  selector: 'app-staff-link-dialog',
  imports: [PhonePipe,MatDialogModule, MatButton, MatProgressBar, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'team.linkTitle' | translate }}</h2>
    <mat-dialog-content>
      <p class="muted">{{ 'team.linkIntro' | translate: { name: data.member.fullName } }}</p>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      } @else if (people().length === 0) {
        <p class="empty-state">{{ 'team.noLinkable' | translate }}</p>
      } @else {
        <ul class="people">
          @for (p of people(); track p.membershipId) {
            <li>
              <button
                mat-stroked-button
                type="button"
                class="person"
                [disabled]="saving()"
                (click)="choose(p)"
              >
                <span dir="auto">{{ p.fullName || '-' }}</span>
                {{ ' ' }}<span class="ltr-text muted">{{ p.phone | phone }}</span>
                <span class="pill info">{{ 'roles.' + p.role | translate }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .people {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
      max-height: 50vh;
      overflow: auto;
    }
    .person {
      width: 100%;
      justify-content: flex-start;
      gap: 12px;
    }
    .person span:first-child {
      flex: 1;
      text-align: start;
    }
  `,
})
export class StaffLinkDialog {
  protected readonly data = inject<StaffLinkDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<StaffLinkDialog, StaffMember>>(MatDialogRef);
  private readonly api = inject(TeamApi);

  protected readonly people = signal<LinkableMembership[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);

  constructor() {
    this.api.linkable().subscribe({
      next: (people) => {
        this.people.set(people);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected choose(person: LinkableMembership): void {
    this.saving.set(true);
    this.api.link(this.data.member.id, person.membershipId).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.ref.close(saved);
      },
      error: () => this.saving.set(false),
    });
  }
}
