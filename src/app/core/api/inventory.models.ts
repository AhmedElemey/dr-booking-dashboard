export type InventoryMovementKind = 'In' | 'Out' | 'Adjustment';

/** One thing on the clinic's shelf. `isLow` is the clinic's own threshold, answered by the API. */
export interface InventoryItem {
  id: string;
  name: string;
  unit?: string | null;
  quantity: number;
  minQuantity: number;
  isLow: boolean;
  isActive: boolean;
  updatedAt: string;
}

/** One movement of one item: stock in, stock out, or a count that corrects the quantity. */
export interface InventoryMovement {
  id: string;
  kind: InventoryMovementKind;
  quantity: number;
  balanceAfter: number;
  appointmentId?: string | null;
  note?: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface NewInventoryItem {
  name: string;
  unit?: string | null;
  quantity: number;
  minQuantity: number;
}

export interface SaveInventoryItem {
  name: string;
  unit?: string | null;
  minQuantity: number;
  isActive?: boolean;
}

export interface NewInventoryMovement {
  kind: InventoryMovementKind;
  quantity: number;
  appointmentId?: string | null;
  note?: string | null;
}

/** A purchase: the stock comes in and one expense lands in the clinic's materials category. */
export interface InventoryPurchase {
  quantity: number;
  totalCostEgp: number;
  supplier?: string | null;
  spentOn?: string | null;
  note?: string | null;
}
