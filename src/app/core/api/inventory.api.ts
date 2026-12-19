import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf } from './paging';
import {
  InventoryItem,
  InventoryMovement,
  InventoryPurchase,
  NewInventoryItem,
  NewInventoryMovement,
  SaveInventoryItem,
} from './inventory.models';

/** inventory: what the clinic keeps on the shelf. Behind the clinic's own switch; the backend enforces it. */
@Injectable({ providedIn: 'root' })
export class InventoryApi {
  private readonly http = inject(HttpClient);

  items(query: { search?: string; lowOnly?: boolean } = {}): Observable<InventoryItem[]> {
    return this.http.get<InventoryItem[]>(apiUrl('/dashboard/inventory/items'), {
      params: paramsOf({ ...query }),
    });
  }

  create(body: NewInventoryItem): Observable<InventoryItem> {
    return this.http.post<InventoryItem>(apiUrl('/dashboard/inventory/items'), body);
  }

  update(id: string, body: SaveInventoryItem): Observable<InventoryItem> {
    return this.http.put<InventoryItem>(apiUrl(`/dashboard/inventory/items/${id}`), body);
  }

  move(id: string, body: NewInventoryMovement): Observable<InventoryItem> {
    return this.http.post<InventoryItem>(apiUrl(`/dashboard/inventory/items/${id}/movements`), body);
  }

  movements(id: string): Observable<InventoryMovement[]> {
    return this.http.get<InventoryMovement[]>(apiUrl(`/dashboard/inventory/items/${id}/movements`));
  }

  /** Clinic admin only: the money side of a purchase is the admin's, like every other expense. */
  purchase(id: string, body: InventoryPurchase): Observable<InventoryItem> {
    return this.http.post<InventoryItem>(apiUrl(`/dashboard/inventory/items/${id}/purchase`), body);
  }
}
