import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { InventoryApi } from '../../core/api/inventory.api';
import { InventoryItem, InventoryMovementKind } from '../../core/api/inventory.models';
import { PermissionsService } from '../../core/auth/permissions.service';
import { ToastService } from '../../core/http/toast.service';

/**
 * inventory: what the clinic keeps on the shelf. The clinic types its own items; a movement is the only way the quantity
 * changes, and a purchase is the clinic admin's because it writes the money side too.
 */
@Component({
  selector: 'app-inventory',
  imports: [
    FormsModule,
    MatButton,
    MatCheckbox,
    MatFormField,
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
        <h1>{{ 'inventory.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'inventory.intro' | translate }}</p>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'inventory.search' | translate }}</mat-label>
          <input matInput [ngModel]="search()" (ngModelChange)="search.set($event)" />
        </mat-form-field>
        <mat-checkbox [ngModel]="lowOnly()" (ngModelChange)="lowOnly.set($event)">
          {{ 'inventory.lowOnly' | translate }}
        </mat-checkbox>
      </div>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (items().length === 0 && !loading()) {
          <p class="empty-state">{{ 'inventory.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'inventory.col.name' | translate }}</th>
                  <th scope="col">{{ 'inventory.col.unit' | translate }}</th>
                  <th scope="col">{{ 'inventory.col.quantity' | translate }}</th>
                  <th scope="col">{{ 'inventory.col.min' | translate }}</th>
                  <th scope="col">{{ 'inventory.col.state' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (item of items(); track item.id) {
                  <tr>
                    <td [attr.data-label]="'inventory.col.name' | translate">
                      <span dir="auto">{{ item.name }}</span>
                    </td>
                    <td [attr.data-label]="'inventory.col.unit' | translate">
                      {{ item.unit || '-' }}
                    </td>
                    <td class="num" [attr.data-label]="'inventory.col.quantity' | translate">
                      <strong>{{ item.quantity }}</strong>
                    </td>
                    <td class="num" [attr.data-label]="'inventory.col.min' | translate">
                      {{ item.minQuantity }}
                    </td>
                    <td [attr.data-label]="'inventory.col.state' | translate">
                      @if (item.isLow) {
                        <span class="pill bad">{{ 'inventory.low' | translate }}</span>
                      } @else {
                        <span class="pill ok">{{ 'inventory.ok' | translate }}</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <section class="panel form-panel">
        <h2>{{ 'inventory.addTitle' | translate }}</h2>
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.col.name' | translate }}</mat-label>
            <input matInput [ngModel]="name()" (ngModelChange)="name.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.col.unit' | translate }}</mat-label>
            <input matInput [ngModel]="unit()" (ngModelChange)="unit.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.opening' | translate }}</mat-label>
            <input matInput type="number" [ngModel]="opening()" (ngModelChange)="opening.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.col.min' | translate }}</mat-label>
            <input matInput type="number" [ngModel]="minQuantity()" (ngModelChange)="minQuantity.set($event)" />
          </mat-form-field>
          <button mat-flat-button type="button" [disabled]="busy() || !name().trim()" (click)="add()">
            {{ 'common.save' | translate }}
          </button>
        </div>
      </section>

      <section class="panel form-panel">
        <h2>{{ 'inventory.moveTitle' | translate }}</h2>
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.col.name' | translate }}</mat-label>
            <mat-select [ngModel]="moveItemId()" (ngModelChange)="moveItemId.set($event)">
              @for (item of items(); track item.id) {
                <mat-option [value]="item.id">{{ item.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.kind' | translate }}</mat-label>
            <mat-select [ngModel]="kind()" (ngModelChange)="kind.set($event)">
              @for (k of kinds; track k) {
                <mat-option [value]="k">{{ 'inventory.kindOf.' + k | translate }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.col.quantity' | translate }}</mat-label>
            <input matInput type="number" [ngModel]="moveQuantity()" (ngModelChange)="moveQuantity.set($event)" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'inventory.note' | translate }}</mat-label>
            <input matInput [ngModel]="moveNote()" (ngModelChange)="moveNote.set($event)" />
          </mat-form-field>
          <button mat-flat-button type="button" [disabled]="busy() || !moveItemId()" (click)="move()">
            {{ 'inventory.move' | translate }}
          </button>
        </div>
      </section>

      @if (canBuy()) {
        <section class="panel form-panel">
          <h2>{{ 'inventory.purchaseTitle' | translate }}</h2>
          <p class="muted">{{ 'inventory.purchaseHint' | translate }}</p>
          <div class="row">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'inventory.col.name' | translate }}</mat-label>
              <mat-select [ngModel]="buyItemId()" (ngModelChange)="buyItemId.set($event)">
                @for (item of items(); track item.id) {
                  <mat-option [value]="item.id">{{ item.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'inventory.col.quantity' | translate }}</mat-label>
              <input matInput type="number" [ngModel]="buyQuantity()" (ngModelChange)="buyQuantity.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'inventory.cost' | translate }}</mat-label>
              <input matInput type="number" [ngModel]="buyCost()" (ngModelChange)="buyCost.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'inventory.supplier' | translate }}</mat-label>
              <input matInput [ngModel]="buySupplier()" (ngModelChange)="buySupplier.set($event)" />
            </mat-form-field>
            <button mat-flat-button type="button" [disabled]="busy() || !buyItemId()" (click)="purchase()">
              {{ 'inventory.purchase' | translate }}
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
  `,
})
export class Inventory {
  private readonly api = inject(InventoryApi);
  private readonly permissions = inject(PermissionsService);
  private readonly toast = inject(ToastService);

  protected readonly kinds: InventoryMovementKind[] = ['In', 'Out', 'Adjustment'];
  /**
   * A purchase writes the clinic's money, so it asks for the matrix's expenses.edit, the same key the API checks
   * (Ahmed, Dec 20, 2026); the admin flag alone no longer decides it.
   */
  protected readonly canBuy = computed(() => this.permissions.can('expenses.edit'));

  protected readonly items = signal<InventoryItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly search = signal('');
  protected readonly lowOnly = signal(false);

  protected readonly name = signal('');
  protected readonly unit = signal('');
  protected readonly opening = signal(0);
  protected readonly minQuantity = signal(0);

  protected readonly moveItemId = signal('');
  protected readonly kind = signal<InventoryMovementKind>('Out');
  protected readonly moveQuantity = signal(1);
  protected readonly moveNote = signal('');

  protected readonly buyItemId = signal('');
  protected readonly buyQuantity = signal(1);
  protected readonly buyCost = signal(0);
  protected readonly buySupplier = signal('');

  constructor() {
    effect(() => {
      const query = { search: this.search(), lowOnly: this.lowOnly() };
      this.load(query);
    });
  }

  protected load(query = { search: this.search(), lowOnly: this.lowOnly() }): void {
    this.loading.set(true);
    this.api.items(query).subscribe({
      next: (rows) => {
        this.items.set(rows);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected add(): void {
    this.busy.set(true);
    this.api
      .create({
        name: this.name().trim(),
        unit: this.unit().trim() || null,
        quantity: Number(this.opening()) || 0,
        minQuantity: Number(this.minQuantity()) || 0,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.name.set('');
          this.unit.set('');
          this.opening.set(0);
          this.minQuantity.set(0);
          this.toast.success('inventory.added');
          this.load();
        },
        error: () => this.busy.set(false),
      });
  }

  protected move(): void {
    this.busy.set(true);
    this.api
      .move(this.moveItemId(), {
        kind: this.kind(),
        quantity: Number(this.moveQuantity()) || 0,
        note: this.moveNote().trim() || null,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.moveNote.set('');
          this.toast.success('inventory.moved');
          this.load();
        },
        error: () => {
          this.busy.set(false);
          this.load();
        },
      });
  }

  protected purchase(): void {
    this.busy.set(true);
    this.api
      .purchase(this.buyItemId(), {
        quantity: Number(this.buyQuantity()) || 0,
        totalCostEgp: Number(this.buyCost()) || 0,
        supplier: this.buySupplier().trim() || null,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.buySupplier.set('');
          this.toast.success('inventory.purchased');
          this.load();
        },
        error: () => {
          this.busy.set(false);
          this.load();
        },
      });
  }
}
