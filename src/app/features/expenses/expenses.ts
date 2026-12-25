import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { ExpensesApi } from '../../core/api/expenses.api';
import { Expense, ExpenseCategory, MoneyOut } from '../../core/api/expenses.models';
import { isForbidden } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp, numOrNull } from '../../core/util/format';
import { MAX_AMOUNT_LABEL, overLimit } from '../../core/validators/amount';
import { DateField } from '../../shared/date-field';

/** clinicFinance: what the clinic spent and what left it. Clinic admin only, and the backend enforces the same. */
@Component({
  selector: 'app-expenses',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatLabel,
    MatInput,
    MatOption,
    MatProgressBar,
    MatSelect,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'expenses.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'expenses.intro' | translate }}</p>

      <div class="filters">
        <app-date-field
          [label]="'expenses.from' | translate"
          [ngModel]="from()"
          (ngModelChange)="from.set($event); load()"
        />
        <app-date-field
          [label]="'expenses.to' | translate"
          [ngModel]="to()"
          (ngModelChange)="to.set($event); load()"
        />
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'expenses.category' | translate }}</mat-label>
          <mat-select [value]="categoryId()" (selectionChange)="categoryId.set($event.value); load()">
            <mat-option [value]="null">{{ 'expenses.allCategories' | translate }}</mat-option>
            @for (category of categories(); track category.id) {
              <mat-option [value]="category.id">{{ category.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'expenses.status' | translate }}</mat-label>
          <mat-select [value]="status()" (selectionChange)="status.set($event.value); load()">
            <mat-option [value]="null">{{ 'expenses.allStatuses' | translate }}</mat-option>
            <mat-option value="Recorded">{{ 'expenses.recorded' | translate }}</mat-option>
            <mat-option value="Voided">{{ 'expenses.voided' | translate }}</mat-option>
          </mat-select>
        </mat-form-field>
      </div>

      @if (moneyOut(); as money) {
        <section class="panel">
          <h2>{{ 'expenses.moneyOut' | translate }}</h2>
          <p class="muted">{{ 'expenses.moneyOutHint' | translate }}</p>
          <div class="tiles">
            <div class="tile">
              <span class="tile-label">{{ 'expenses.advances' | translate }}</span>
              <span class="tile-value">{{ egp(money.advancesEgp) }}</span>
              <span class="muted">{{ money.advanceCount }}</span>
            </div>
            <div class="tile">
              <span class="tile-label">{{ 'expenses.payslips' | translate }}</span>
              <span class="tile-value">{{ egp(money.payslipsEgp) }}</span>
              <span class="muted">{{ money.payslipCount }}</span>
            </div>
            <div class="tile">
              <span class="tile-label">{{ 'expenses.spent' | translate }}</span>
              <span class="tile-value">{{ egp(money.expensesEgp) }}</span>
              <span class="muted">{{ money.expenseCount }}</span>
            </div>
            <div class="tile total">
              <span class="tile-label">{{ 'expenses.total' | translate }}</span>
              <span class="tile-value">{{ egp(money.totalEgp) }}</span>
            </div>
          </div>

          @if (money.expensesByCategory.length > 0) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'expenses.byCategory' | translate }}</th>
                    <th scope="col">{{ 'expenses.count' | translate }}</th>
                    <th scope="col">{{ 'expenses.amount' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (line of money.expensesByCategory; track line.categoryId) {
                    <tr>
                      <td [attr.data-label]="'expenses.byCategory' | translate">{{ line.name }}</td>
                      <td [attr.data-label]="'expenses.count' | translate">{{ line.count }}</td>
                      <td [attr.data-label]="'expenses.amount' | translate">{{ egp(line.totalEgp) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }

          @if (money.months.length > 0) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'expenses.month' | translate }}</th>
                    <th scope="col">{{ 'expenses.advances' | translate }}</th>
                    <th scope="col">{{ 'expenses.payslips' | translate }}</th>
                    <th scope="col">{{ 'expenses.spent' | translate }}</th>
                    <th scope="col">{{ 'expenses.total' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (month of money.months; track month.month) {
                    <tr>
                      <td [attr.data-label]="'expenses.month' | translate">{{ time.keyLabel(month.month + '-01', 'MM/yyyy') }}</td>
                      <td [attr.data-label]="'expenses.advances' | translate">{{ egp(month.advancesEgp) }}</td>
                      <td [attr.data-label]="'expenses.payslips' | translate">{{ egp(month.payslipsEgp) }}</td>
                      <td [attr.data-label]="'expenses.spent' | translate">{{ egp(month.expensesEgp) }}</td>
                      <td [attr.data-label]="'expenses.total' | translate">{{ egp(month.totalEgp) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (denied()) {
          <p class="empty-state" role="alert">{{ 'common.unauthorized' | translate }}</p>
        } @else if (rows().length === 0 && !loading()) {
          <p class="empty-state">{{ 'expenses.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'expenses.date' | translate }}</th>
                  <th scope="col">{{ 'expenses.category' | translate }}</th>
                  <th scope="col">{{ 'expenses.note' | translate }}</th>
                  <th scope="col">{{ 'expenses.amount' | translate }}</th>
                  <th scope="col">{{ 'expenses.status' | translate }}</th>
                  <th scope="col"><span class="sr-only">{{ 'expenses.actions' | translate }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td [attr.data-label]="'expenses.date' | translate">{{ time.keyLabel(row.spentOn, 'dd/MM/yyyy') }}</td>
                    <td [attr.data-label]="'expenses.category' | translate">{{ row.categoryName }}</td>
                    <td [attr.data-label]="'expenses.note' | translate">
                      {{ row.note || '-' }}
                      @if (row.isAutomatic) {
                        <span class="muted"> — {{ 'expenses.automatic' | translate }}</span>
                      }
                      @if (row.voidedReason) {
                        <span class="muted"> — {{ row.voidedReason }}</span>
                      }
                    </td>
                    <td [attr.data-label]="'expenses.amount' | translate">{{ egp(row.amountEgp) }} {{ 'common.egp' | translate }}</td>
                    <td [attr.data-label]="'expenses.status' | translate">{{ (row.status === 'Voided' ? 'expenses.voided' : 'expenses.recorded') | translate }}</td>
                    <td class="row-actions">
                      @if (row.status === 'Recorded' && !row.isAutomatic) {
                        <button mat-button type="button" (click)="openVoid(row)">
                          {{ 'expenses.void' | translate }}
                        </button>
                      }
                      @if (row.status === 'Recorded' && !row.isAutomatic) {
                        <button mat-button type="button" (click)="pickFile(row)">
                          {{ 'expenses.uploadReceipt' | translate }}
                        </button>
                      }
                      @if (row.hasReceipt) {
                        <button mat-button type="button" (click)="download(row)">
                          {{ 'expenses.downloadReceipt' | translate }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="muted">{{ 'expenses.total' | translate }}: {{ total() }}</p>
        }
      </section>

      <input
        #fileInput
        type="file"
        hidden
        accept="application/pdf,image/jpeg,image/png"
        (change)="uploadReceipt(fileInput)"
      />

      @if (voiding(); as row) {
        <section class="panel">
          <h2>{{ 'expenses.voidTitle' | translate }} — {{ row.categoryName }}</h2>
          <div class="filters">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
              <mat-label>{{ 'expenses.voidReason' | translate }}</mat-label>
              <input matInput [ngModel]="voidReason()" (ngModelChange)="voidReason.set($event)" />
            </mat-form-field>
          </div>
          <div class="row-actions">
            <button
              mat-flat-button
              type="button"
              [disabled]="voidReason().trim() === ''"
              (click)="saveVoid()"
            >
              {{ 'common.save' | translate }}
            </button>
            <button mat-button type="button" (click)="voiding.set(null)">
              {{ 'common.cancel' | translate }}
            </button>
          </div>
        </section>
      }

      <section class="panel">
        <h2>{{ 'expenses.recordTitle' | translate }}</h2>
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'expenses.amount' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="0"
              step="0.01"
              [ngModel]="draft().amount"
              (ngModelChange)="patch({ amount: numOrNull($event) })"
            />
            @if (amountTooLarge()) {
              <mat-hint class="amount-limit">{{ 'common.amountLimit' | translate: { amount: maxAmountLabel } }}</mat-hint>
            }
          </mat-form-field>
          <app-date-field
            [label]="'expenses.date' | translate"
            [ngModel]="draft().spentOn"
            (ngModelChange)="patch({ spentOn: $event })"
          />
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'expenses.category' | translate }}</mat-label>
            <mat-select [value]="draft().categoryId" (selectionChange)="patch({ categoryId: $event.value })">
              @for (category of spendableCategories(); track category.id) {
                <mat-option [value]="category.id">{{ category.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
            <mat-label>{{ 'expenses.note' | translate }}</mat-label>
            <input matInput [ngModel]="draft().note" (ngModelChange)="patch({ note: $event })" />
          </mat-form-field>
        </div>
        <div class="row-actions">
          <button mat-flat-button type="button" [disabled]="!canSave() || saving()" (click)="save()">
            {{ 'common.save' | translate }}
          </button>
        </div>
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
            <mat-label>{{ 'expenses.newCategory' | translate }}</mat-label>
            <input matInput [ngModel]="newCategory()" (ngModelChange)="newCategory.set($event)" />
          </mat-form-field>
          <button mat-button type="button" [disabled]="newCategory().trim() === ''" (click)="addCategory()">
            {{ 'expenses.addCategory' | translate }}
          </button>
        </div>
      </section>
    </div>
  `,
  styles: `
    /* D5: an amount over the API's limit reads as a refusal under the field, not as a hint. */
    .amount-limit {
      color: var(--ml-noshow, #b3261e);
    }

    .tiles {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin: 12px 0 16px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 160px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--mat-sys-surface-container, #f4f2ff);
    }
    .tile.total {
      font-weight: 600;
    }
    .tile-label {
      font-size: 12px;
      opacity: 0.8;
    }
    .tile-value {
      font-size: 20px;
    }
    .row-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    .note {
      min-width: 260px;
    }
  `,
})
export class Expenses {
  private readonly api = inject(ExpensesApi);
  private loadSeq = 0;
  private readonly toast = inject(ToastService);
  protected readonly time = inject(ClinicTime);

  protected readonly rows = signal<Expense[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  /** The API refused the list for this member: the page says «غير مصرح» instead of an empty table. */
  protected readonly denied = signal(false);
  protected readonly saving = signal(false);
  protected readonly categories = signal<ExpenseCategory[]>([]);
  protected readonly moneyOut = signal<MoneyOut | null>(null);

  protected readonly from = signal(this.monthStart());
  protected readonly to = signal(this.time.today());
  protected readonly categoryId = signal<string | null>(null);
  protected readonly status = signal<string | null>(null);

  protected readonly voiding = signal<Expense | null>(null);
  protected readonly voidReason = signal('');
  protected readonly newCategory = signal('');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private picked: Expense | null = null;

  protected readonly draft = signal<ExpenseDraft>({
    amount: null,
    spentOn: this.time.today(),
    categoryId: null,
    note: '',
  });

  protected readonly egp = egp;
  protected readonly numOrNull = numOrNull;

  /**
   * The salaries category belongs to payroll: a payslip writes that row, so the form does not offer it. It is a system
   * category, and the backend names it in Arabic ("مرتبات"), so the flag decides this, never the name.
   */
  protected spendableCategories(): ExpenseCategory[] {
    return this.categories().filter((category) => !category.isSystem);
  }

  protected readonly maxAmountLabel = MAX_AMOUNT_LABEL;

  /** D5: the API refuses an amount over a million, so the field says so before the form is sent. */
  protected amountTooLarge(): boolean {
    return overLimit(this.draft().amount);
  }

  protected canSave(): boolean {
    const draft = this.draft();
    return (
      draft.amount !== null &&
      draft.amount > 0 &&
      !this.amountTooLarge() &&
      draft.categoryId !== null &&
      draft.spentOn !== ''
    );
  }

  constructor() {
    this.api.categories().subscribe({
      next: (categories) => this.categories.set(categories),
    });
    this.load();
  }

  protected load(): void {
    const query = {
      from: this.from(),
      to: this.to(),
      categoryId: this.categoryId(),
      status: this.status(),
    };

    // Filters can change faster than the answers arrive; only the newest request may write the screen.
    const seq = ++this.loadSeq;

    this.loading.set(true);
    this.api.list(query).subscribe({
      next: (page) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.rows.set(page.items);
        this.total.set(page.totalCount);
        this.loading.set(false);
      },
      error: (error) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.loading.set(false);
        // A member without expenses.view is refused here; the page says so instead of showing an empty list.
        if (isForbidden(error)) {
          this.denied.set(true);
          return;
        }
        this.toast.error(error);
      },
    });

    this.api.moneyOut(this.from(), this.to()).subscribe({
      next: (money) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.moneyOut.set(money);
      },
      // A range the backend refuses (more than 24 months) must say so instead of leaving the summary blank.
      error: (error) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.moneyOut.set(null);
        // The same refusal already reads on the page; a second toast on top of it is noise.
        if (isForbidden(error)) {
          this.denied.set(true);
          return;
        }
        this.toast.error(error);
      },
    });
  }

  protected patch(change: Partial<ExpenseDraft>): void {
    this.draft.set({ ...this.draft(), ...change });
  }

  protected save(): void {
    if (!this.canSave() || this.saving()) {
      return;
    }

    const draft = this.draft();
    this.saving.set(true);
    this.api
      .create({
        categoryId: draft.categoryId,
        amountEgp: draft.amount,
        spentOn: draft.spentOn,
        note: draft.note.trim() === '' ? null : draft.note.trim(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.success('expenses.saved');
          this.draft.set({ amount: null, spentOn: this.time.today(), categoryId: null, note: '' });
          this.load();
        },
        error: (error) => {
          this.saving.set(false);
          this.toast.error(error);
        },
      });
  }

  protected openVoid(row: Expense): void {
    this.voidReason.set('');
    this.voiding.set(row);
  }

  protected saveVoid(): void {
    const row = this.voiding();
    const reason = this.voidReason().trim();
    if (!row || reason === '') {
      return;
    }

    this.api.void(row.id, reason).subscribe({
      next: () => {
        this.toast.success('expenses.voidSaved');
        this.voiding.set(null);
        this.load();
      },
      error: (error) => this.toast.error(error),
    });
  }

  /** Remembers which row the picker is for, then opens it. */
  protected pickFile(row: Expense): void {
    this.picked = row;
    this.fileInput()?.nativeElement.click();
  }

  protected uploadReceipt(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    const row = this.picked;
    if (!file || !row) {
      return;
    }

    this.api.uploadReceipt(row.id, file).subscribe({
      next: () => {
        this.toast.success('expenses.receiptSaved');
        this.load();
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected download(row: Expense): void {
    this.api.downloadReceipt(row.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected addCategory(): void {
    const name = this.newCategory().trim();
    if (name === '') {
      return;
    }

    this.api.createCategory(name).subscribe({
      next: (category) => {
        this.toast.success('expenses.categorySaved');
        this.newCategory.set('');
        this.categories.update((list) => [...list, category]);
        this.patch({ categoryId: category.id });
      },
      error: (error) => this.toast.error(error),
    });
  }

  private monthStart(): string {
    return `${this.time.today().slice(0, 8)}01`;
  }
}

interface ExpenseDraft {
  amount: number | null;
  spentOn: string;
  categoryId: string | null;
  note: string;
}
