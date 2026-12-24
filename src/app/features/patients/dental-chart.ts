import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';

import { PatientsApi } from '../../core/api/patients.api';
import { TOOTH_CONDITIONS, ToothCondition, ToothEntry, ToothStatus } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { PermissionsService } from '../../core/auth/permissions.service';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { egp } from '../../core/util/format';
import { ToothDialog } from './tooth-dialog';

const range = (from: number, to: number): number[] =>
  from <= to
    ? Array.from({ length: to - from + 1 }, (_, i) => from + i)
    : Array.from({ length: from - to + 1 }, (_, i) => from - i);

/** FDI layout: the patient's right is on the left of the screen, whatever the page direction. */
export const ADULT_UPPER = [...range(18, 11), ...range(21, 28)];
export const ADULT_LOWER = [...range(48, 41), ...range(31, 38)];
export const CHILD_UPPER = [...range(55, 51), ...range(61, 65)];
export const CHILD_LOWER = [...range(85, 81), ...range(71, 75)];

export const CONDITION_COLORS: Record<ToothCondition, string> = {
  Caries: '#c62828',
  Filling: '#1565c0',
  Crown: '#b8860b',
  RootCanal: '#6a1b9a',
  Implant: '#00695c',
  Bridge: '#ef6c00',
  Veneer: '#3949ab',
  Sealant: '#2e7d32',
  Fracture: '#ad1457',
  Missing: '#757575',
  Extracted: '#424242',
  Other: '#5d4037',
};

/** The plan's state of a tooth, which is what the chart is read for: what is planned, what is under way, what is done. */
export const STATUS_COLORS: Record<ToothStatus, string> = {
  Planned: '#9aa0a6',
  InProgress: '#d99b1c',
  Done: '#73a89a',
};

export const TOOTH_STATUS_ORDER: ToothStatus[] = ['Planned', 'InProgress', 'Done'];

/**
 * How a tooth is painted. The colour follows the plan's state, not the treatment type: a finished filling and a
 * finished crown read the same on the chart, and the type is named in the tooth's own list.
 */
export function toothPaint(status: ToothStatus): { fill: string; stroke: string; dash: string | null } {
  const color = STATUS_COLORS[status];
  switch (status) {
    case 'Done':
      return { fill: color, stroke: color, dash: null };
    case 'InProgress':
      return { fill: `${color}66`, stroke: color, dash: null };
    default:
      return { fill: `${color}1f`, stroke: color, dash: '4 3' };
  }
}

/** The latest entry of each tooth: the entries arrive newest first. */
export function currentByTooth(entries: ToothEntry[]): Map<number, ToothEntry> {
  const map = new Map<number, ToothEntry>();
  for (const e of entries) if (!map.has(e.tooth)) map.set(e.tooth, e);
  return map;
}

/** patientRecords: the dental chart of one patient, tooth by tooth, with each tooth's history. */
@Component({
  selector: 'app-dental-chart',
  imports: [MatButton, MatIconButton, MatIcon, MatSlideToggle, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel box chart" aria-labelledby="chart-h">
      <div class="head">
        <h2 id="chart-h">{{ 'chart.title' | translate }}</h2>
        <mat-slide-toggle [checked]="showChild()" (change)="showChild.set($event.checked)">
          {{ 'chart.showChild' | translate }}
        </mat-slide-toggle>
      </div>

      <div class="arches" dir="ltr">
        @for (set of arches(); track set.key) {
          <div class="arch" [attr.aria-label]="'chart.' + set.key | translate" role="group">
            @for (n of set.teeth; track n) {
              <button
                type="button"
                class="tooth"
                [class.selected]="selected() === n"
                [class.dim]="dim(n)"
                [class.mid]="isMid(set.teeth, n)"
                [attr.aria-pressed]="selected() === n"
                [attr.aria-label]="label(n)"
                (click)="select(n)"
              >
                <span class="num">{{ n }}</span>
                <svg viewBox="0 0 40 48" class="crown" aria-hidden="true">
                  <path
                    class="shape"
                    [style.fill]="fill(n)"
                    [style.stroke]="stroke(n)"
                    [attr.stroke-dasharray]="dash(n)"
                    d="M8 6c4-4 9-3 12-1 3-2 8-3 12 1 5 5 3 15 1 22-1 6-2 16-5 16-3 0-3-9-8-9s-5 9-8 9c-3 0-4-10-5-16-2-7-4-17 1-22z"
                  />
                  @if (isGone(n)) {
                    <path d="M8 8L32 40M32 8L8 40" class="cross" />
                  }
                </svg>
                @if (current().get(n); as e) {
                  <span class="surf">{{ e.surfaces || '&nbsp;' }}</span>
                } @else {
                  <span class="surf">&nbsp;</span>
                }
              </button>
            }
          </div>
        }
      </div>

      <div class="plan-bar">
        <mat-slide-toggle [checked]="plannedOnly()" (change)="plannedOnly.set($event.checked)">
          {{ 'chart.plannedOnly' | translate }}
        </mat-slide-toggle>
        <span class="muted small">{{ 'chart.plannedCount' | translate: { count: plannedCount() } }}</span>
      </div>

      <ul class="legend" aria-label="legend">
        @for (st of statuses; track st) {
          <li>
            <span class="swatch" [style.background]="statusColors[st]"></span>
            {{ 'chart.statuses.' + st | translate }}
          </li>
        }
      </ul>

      @if (selected(); as tooth) {
        <div class="detail">
          <div class="detail-head">
            <h3>{{ 'chart.toothN' | translate: { tooth } }}</h3>
            @if (canWrite()) {
              <button mat-flat-button type="button" (click)="open(tooth)">
                <mat-icon>add</mat-icon>{{ 'chart.add' | translate }}
              </button>
            }
          </div>
          @if (history().length === 0) {
            <p class="muted">{{ 'chart.noHistory' | translate }}</p>
          }
          @for (e of history(); track e.id; let first = $first) {
            <article class="item">
              <span class="swatch big" [style.background]="colors[e.condition]"></span>
              <div class="content">
                <div class="line">
                  <strong>{{ 'chart.conditions.' + e.condition | translate }}</strong>
                  @if (e.surfaces) {
                    <span class="pill info" dir="ltr">{{ e.surfaces }}</span>
                  }
                  <span class="pill" [class.ok]="e.status === 'Done'">{{
                    'chart.statuses.' + e.status | translate
                  }}</span>
                  @if (first) {
                    <span class="pill info">{{ 'chart.current' | translate }}</span>
                  }
                  @if (e.procedureName) {
                    <span class="pill" dir="auto">{{ e.procedureName }}</span>
                  }
                  @if (e.priceEgp !== null && e.priceEgp !== undefined) {
                    <span class="pill info ltr-text"
                      >{{ money(e.priceEgp) }} {{ 'common.egp' | translate }}</span
                    >
                  }
                </div>
                @if (e.note) {
                  <p class="note" dir="auto">{{ e.note }}</p>
                }
                <div class="muted small">
                  {{ clinicTime.date(e.createdAt) }}
                  @if (e.authorName) {
                    · <span dir="auto">{{ e.authorName }}</span>
                  }
                </div>
              </div>
              @if (canEdit(e)) {
                <span class="row-actions">
                  <button
                    mat-icon-button
                    type="button"
                    [attr.aria-label]="'common.edit' | translate"
                    (click)="open(tooth, e)"
                  >
                    <mat-icon>edit</mat-icon>
                  </button>
                  <button
                    mat-icon-button
                    type="button"
                    [attr.aria-label]="'common.delete' | translate"
                    (click)="remove(e)"
                  >
                    <mat-icon>delete_outline</mat-icon>
                  </button>
                </span>
              }
            </article>
          }
        </div>
      } @else {
        <p class="muted hint">{{ 'chart.pickTooth' | translate }}</p>
      }
    </section>
  `,
  styles: `
    .box {
      padding: 20px;
      overflow: visible;
      margin-block-end: 16px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    h2 {
      margin: 0 0 12px;
      font: var(--mat-sys-title-medium);
    }
    h3 {
      margin: 0;
      font: var(--mat-sys-title-small);
    }
    .arches {
      display: grid;
      gap: 6px;
      overflow-x: auto;
      padding-block-end: 4px;
    }
    .arch {
      display: flex;
      justify-content: center;
      gap: 3px;
      min-inline-size: max-content;
      margin-inline: auto;
    }
    .arch + .arch {
      border-block-start: 1px dashed var(--mat-sys-outline-variant);
      padding-block-start: 6px;
    }
    .tooth {
      display: flex;
      flex-direction: column;
      align-items: center;
      inline-size: 44px;
      padding: 2px 0;
      border: 1px solid transparent;
      border-radius: 10px;
      background: transparent;
      cursor: pointer;
      color: var(--mat-sys-on-surface);
    }
    .tooth.mid {
      margin-inline-end: 10px;
    }
    .tooth:hover {
      background: var(--mat-sys-surface-container);
    }
    .tooth.selected {
      border-color: var(--mat-sys-primary);
      background: var(--mat-sys-primary-container);
    }
    .tooth:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 1px;
    }
    .num {
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--mat-sys-on-surface-variant);
    }
    .crown {
      inline-size: 32px;
      block-size: 38px;
    }
    .shape {
      stroke-width: 2;
    }
    .cross {
      stroke: #424242;
      stroke-width: 3;
      stroke-linecap: round;
    }
    .surf {
      font-size: 10px;
      font-weight: 600;
      min-block-size: 14px;
      letter-spacing: 1px;
      color: var(--mat-sys-on-surface-variant);
    }
    .plan-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin-block-start: 12px;
    }
    .tooth.dim {
      opacity: 0.32;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      list-style: none;
      margin: 12px 0 0;
      padding: 0;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .swatch {
      display: inline-block;
      inline-size: 10px;
      block-size: 10px;
      border-radius: 3px;
      margin-inline-end: 4px;
      vertical-align: -1px;
      &.dashed {
        background: transparent;
        border: 1.5px dashed var(--mat-sys-on-surface-variant);
      }
      &.big {
        inline-size: 12px;
        block-size: 12px;
        margin-block-start: 5px;
        flex: none;
      }
    }
    .detail {
      margin-block-start: 16px;
      padding-block-start: 12px;
      border-block-start: 1px solid var(--mat-sys-outline-variant);
    }
    .detail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-block-end: 8px;
    }
    .item {
      display: flex;
      gap: 12px;
      padding-block: 10px;
      border-block-start: 1px solid var(--mat-sys-outline-variant);
    }
    .content {
      flex: 1;
      min-inline-size: 0;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .note {
      margin: 4px 0;
      white-space: pre-wrap;
    }
    .small {
      font-size: 12px;
    }
    .hint {
      margin: 12px 0 0;
    }
    @media (max-width: 700px) {
      .arch {
        flex-wrap: wrap;
        min-inline-size: 0;
        max-inline-size: 330px;
      }
      .tooth.mid {
        margin-inline-end: 0;
      }
      .tooth {
        inline-size: 36px;
      }
      .crown {
        inline-size: 26px;
        block-size: 32px;
      }
    }
  `,
})
export class DentalChart {
  private readonly api = inject(PatientsApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionsService);
  protected readonly clinicTime = inject(ClinicTime);

  readonly userId = input.required<string>();
  /** '' = the account holder; otherwise a family member id. */
  readonly memberId = input<string | null>(null);

  protected readonly conditions = TOOTH_CONDITIONS;
  protected readonly statuses = TOOTH_STATUS_ORDER;
  protected readonly statusColors = STATUS_COLORS;
  protected readonly colors = CONDITION_COLORS;
  protected readonly entries = signal<ToothEntry[]>([]);
  protected readonly selected = signal<number | null>(null);
  protected readonly showChild = signal(false);
  protected readonly current = computed(() => currentByTooth(this.entries()));
  protected readonly history = computed(() => {
    const tooth = this.selected();
    return tooth === null ? [] : this.entries().filter((e) => e.tooth === tooth);
  });
  protected readonly arches = computed(() => {
    const sets = [
      { key: 'upper', teeth: ADULT_UPPER },
      { key: 'lower', teeth: ADULT_LOWER },
    ];
    return this.showChild()
      ? [
          { key: 'childUpper', teeth: CHILD_UPPER },
          ...sets.slice(0, 1),
          ...sets.slice(1),
          { key: 'childLower', teeth: CHILD_LOWER },
        ]
      : sets;
  });
  /**
   * Writing the chart is `chart.edit`'s, not the seat's: the API hands that key to a doctor and to nobody else, so the
   * add button, the pencil and the bin follow the permission and not the role (Ahmed, Dec 21, 2026).
   */
  protected readonly canWrite = computed(() => this.permissions.can('chart.edit'));

  constructor() {
    // The shell asks for the member's keys too; ensure() shares the one request, so asking here costs nothing and the
    // chart is never left guessing when it is opened on its own.
    this.permissions.ensure().subscribe();

    effect(() => {
      this.userId();
      this.memberId();
      this.selected.set(null);
      this.reload();
    });
  }

  private reload(): void {
    this.api.chart(this.userId(), this.memberId() || null).subscribe({
      next: (entries) => {
        this.entries.set(entries);
        if (entries.some((e) => e.tooth >= 50)) this.showChild.set(true);
      },
    });
  }

  protected isMid(teeth: number[], n: number): boolean {
    const i = teeth.indexOf(n);
    return (teeth.length === 16 && i === 7) || (teeth.length === 10 && i === 4);
  }

  protected isGone(n: number): boolean {
    const c = this.current().get(n)?.condition;
    return c === 'Missing' || c === 'Extracted';
  }

  protected fill(n: number): string {
    const e = this.current().get(n);
    return e ? toothPaint(e.status).fill : '#fdfdfb';
  }

  protected stroke(n: number): string {
    const e = this.current().get(n);
    return e ? toothPaint(e.status).stroke : '#9aa0a6';
  }

  protected dash(n: number): string | null {
    const e = this.current().get(n);
    return e ? toothPaint(e.status).dash : null;
  }

  /** Teeth with planned work, so the desk can read what is still ahead without hunting for the dashed outlines. */
  protected readonly plannedCount = computed(
    () => [...this.current().values()].filter((e) => e.status === 'Planned').length,
  );

  protected readonly plannedOnly = signal(false);

  protected dim(n: number): boolean {
    if (!this.plannedOnly()) return false;
    return this.current().get(n)?.status !== 'Planned';
  }

  protected label(n: number): string {
    const e = this.current().get(n);
    return e ? `${n} ${e.condition} ${e.status}` : `${n}`;
  }

  protected select(n: number): void {
    this.selected.set(this.selected() === n ? null : n);
  }

  /** `chart.edit`, and only on the entry this member wrote: the API refuses another doctor's entry as well as the
   *  desk's, so the pencil and the bin stay off what it would refuse. */
  protected canEdit(e: ToothEntry): boolean {
    return this.canWrite() && e.authorUserId === this.auth.user()?.id;
  }

  /** The price the entry was written with, not today's list price. */
  protected money(value: number): string {
    return egp(value);
  }

  protected open(tooth: number, entry?: ToothEntry): void {
    this.dialog
      .open(ToothDialog, {
        data: {
          userId: this.userId(),
          familyMemberId: this.memberId() || null,
          tooth,
          entry,
        },
        maxWidth: '96vw',
      })
      .afterClosed()
      .pipe(filter((saved) => saved === true))
      .subscribe(() => {
        this.toast.success('chart.saved');
        this.reload();
      });
  }

  protected remove(entry: ToothEntry): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'chart.deleteTitle',
          messageKey: 'chart.deleteMessage',
          messageParams: { tooth: entry.tooth },
          confirmKey: 'common.delete',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.deleteToothEntry(entry.id)),
      )
      .subscribe(() => {
        this.toast.success('chart.deleted');
        this.reload();
      });
  }
}
