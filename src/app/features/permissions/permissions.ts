import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslatePipe } from '@ngx-translate/core';

import { PermissionsApi } from '../../core/api/permissions.api';
import { MemberPermissions, PermissionDefinition, PermissionMatrix } from '../../core/api/permissions.models';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';

/** What one member's row says about a key: nothing (he follows his role), allowed, or refused. */
type MemberState = 'inherit' | 'allow' | 'deny';

/**
 * customPermissions: the clinic's own matrix. The owner sets what each role and each member may see and do; today's
 * rules are the default, and the server is the one that checks. Clinic admin only.
 */
@Component({
  selector: 'app-permissions',
  imports: [MatFormField, MatLabel, MatIcon, MatOption, MatSelect, MatProgressBar, MatSlideToggle, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'permissions.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'permissions.intro' | translate }}</p>

      @if (matrix(); as m) {
        @if (!m.enabled) {
          <section class="panel notice">
            <mat-icon>info</mat-icon>
            <div>
              <strong>{{ 'permissions.off.title' | translate }}</strong>
              <p class="muted">{{ 'permissions.off.body' | translate }}</p>
            </div>
          </section>
        }

        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'permissions.role' | translate }}</mat-label>
            <mat-select [value]="role()" (selectionChange)="role.set($event.value)">
              @for (row of m.roles; track row.role) {
                <mat-option [value]="row.role">{{ 'permissions.roles.' + row.role | translate }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'permissions.memberLabel' | translate }}</mat-label>
            <mat-select [value]="memberId()" (selectionChange)="memberId.set($event.value)">
              <mat-option value="">{{ 'permissions.member.none' | translate }}</mat-option>
              @for (person of m.members; track person.userId) {
                <mat-option [value]="person.userId">{{ nameOf(person) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        @if (member(); as person) {
          @if (person.isClinicAdmin) {
            <section class="panel notice">
              <mat-icon>verified_user</mat-icon>
              <div>
                <strong>{{ 'permissions.admin.title' | translate }}</strong>
                <p class="muted">{{ 'permissions.admin.body' | translate }}</p>
              </div>
            </section>
          }
        }

        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }

        @for (group of groups(); track group.key) {
          <section class="panel">
            <h2>{{ 'permissions.groups.' + group.key | translate }}</h2>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'permissions.col.permission' | translate }}</th>
                    <th scope="col">{{ 'permissions.col.role' | translate }}</th>
                    @if (member()) {
                      <th scope="col">{{ 'permissions.col.member' | translate }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (permission of group.permissions; track permission.key) {
                    <tr>
                      <td>
                        <div>{{ labelOf(permission) }}</div>
                        <div class="muted small">{{ descriptionOf(permission) }}</div>
                      </td>
                      <td>
                        <mat-slide-toggle
                          [checked]="roleHas(permission.key)"
                          [disabled]="saving()"
                          (change)="setRole(permission.key, $event.checked)"
                        />
                      </td>
                      @if (member(); as person) {
                        <td>
                          @if (person.isClinicAdmin) {
                            <span class="muted small">{{ 'permissions.admin.always' | translate }}</span>
                          } @else {
                            <mat-form-field appearance="outline" subscriptSizing="dynamic">
                              <mat-select
                                [value]="memberState(permission.key)"
                                [disabled]="saving()"
                                (selectionChange)="setMember(permission.key, $event.value)"
                              >
                                <mat-option value="inherit">{{ 'permissions.state.inherit' | translate }}</mat-option>
                                <mat-option value="allow">{{ 'permissions.state.allow' | translate }}</mat-option>
                                <mat-option value="deny">{{ 'permissions.state.deny' | translate }}</mat-option>
                              </mat-select>
                            </mat-form-field>
                          }
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @if (m.members.length === 0) {
          <p class="empty-state">{{ 'permissions.emptyMembers' | translate }}</p>
        }
      }
    </div>
  `,
  styles: [
    `
      .notice {
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }
      .notice p {
        margin: 4px 0 0;
      }
      .small {
        font-size: 0.85em;
      }
      h2 {
        margin: 0 0 12px;
        font-size: 1rem;
      }
    `,
  ],
})
export class Permissions implements OnInit {
  private readonly api = inject(PermissionsApi);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);

  readonly matrix = signal<PermissionMatrix | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly role = signal('Doctor');
  readonly memberId = signal('');

  readonly member = computed<MemberPermissions | null>(() => {
    const id = this.memberId();
    return this.matrix()?.members.find((m) => m.userId === id) ?? null;
  });

  readonly groups = computed(() => {
    const matrix = this.matrix();
    if (!matrix) {
      return [];
    }

    const byGroup = new Map<string, PermissionDefinition[]>();
    for (const permission of matrix.catalog) {
      const list = byGroup.get(permission.group) ?? [];
      list.push(permission);
      byGroup.set(permission.group, list);
    }

    return [...byGroup.entries()].map(([key, permissions]) => ({ key, permissions }));
  });

  ngOnInit(): void {
    this.load();
  }

  labelOf(permission: PermissionDefinition): string {
    return localized(this.language.language(), permission.nameAr, permission.nameEn);
  }

  descriptionOf(permission: PermissionDefinition): string {
    return localized(this.language.language(), permission.descriptionAr, permission.descriptionEn);
  }

  nameOf(person: MemberPermissions): string {
    return person.fullName || person.phone || person.userId;
  }

  roleHas(key: string): boolean {
    const row = this.matrix()?.roles.find((r) => r.role === this.role());
    return row?.permissions[key] ?? false;
  }

  memberState(key: string): MemberState {
    const value = this.member()?.permissions[key];
    return value === true ? 'allow' : value === false ? 'deny' : 'inherit';
  }

  setRole(key: string, allowed: boolean): void {
    this.saving.set(true);
    this.api.setRole(this.role(), { [key]: allowed }).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('permissions.saved');
        this.load();
      },
      error: () => this.saving.set(false),
    });
  }

  setMember(key: string, state: MemberState): void {
    const person = this.member();
    if (!person) {
      return;
    }

    this.saving.set(true);
    this.api.setMember(person.userId, { [key]: state === 'inherit' ? null : state === 'allow' }).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('permissions.saved');
        this.load();
      },
      error: () => this.saving.set(false),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.api.matrix().subscribe({
      next: (matrix) => {
        this.matrix.set(matrix);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
