import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import {
  PlanDiscountRequest,
  PlanItemRequest,
  PlanMoney,
  PlanRequest,
  PlanStageRequest,
  PlanSummary,
  PlanUpdateRequest,
  TreatmentPlan,
} from './phase2.models';

/**
 * Item 10 of the clinic requests: the staged treatment plan. The doctor writes it from the chart, every line takes its
 * price from the clinic's price list at the moment it is written, and the server keeps the quote as it was.
 */
@Injectable({ providedIn: 'root' })
export class PlansApi {
  private readonly http = inject(HttpClient);

  private patientBase(userId: string): string {
    return apiUrl(`/dashboard/patients/${userId}/treatment-plans`);
  }

  private base(id: string): string {
    return apiUrl(`/dashboard/treatment-plans/${id}`);
  }

  /** The patient's plans (or a family member's), newest first, with what each totals. */
  list(userId: string, familyMemberId: string | null): Observable<PlanSummary[]> {
    const member = familyMemberId ? `?familyMemberId=${familyMemberId}` : '';
    return this.http.get<PlanSummary[]>(`${this.patientBase(userId)}${member}`);
  }

  get(id: string): Observable<TreatmentPlan> {
    return this.http.get<TreatmentPlan>(this.base(id));
  }

  /** The dialog that writes the plan shows a refusal itself, beside what was typed, so there is no toast for it. */
  create(userId: string, body: PlanRequest): Observable<TreatmentPlan> {
    return this.http.post<TreatmentPlan>(this.patientBase(userId), body, {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }

  update(id: string, body: PlanUpdateRequest): Observable<TreatmentPlan> {
    return this.http.put<TreatmentPlan>(this.base(id), body);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(this.base(id));
  }

  addStage(id: string, body: PlanStageRequest): Observable<TreatmentPlan> {
    return this.http.post<TreatmentPlan>(`${this.base(id)}/stages`, body);
  }

  updateStage(id: string, stageId: string, body: PlanStageRequest): Observable<TreatmentPlan> {
    return this.http.put<TreatmentPlan>(`${this.base(id)}/stages/${stageId}`, body);
  }

  removeStage(id: string, stageId: string): Observable<TreatmentPlan> {
    return this.http.delete<TreatmentPlan>(`${this.base(id)}/stages/${stageId}`);
  }

  addItem(id: string, stageId: string, body: PlanItemRequest): Observable<TreatmentPlan> {
    return this.http.post<TreatmentPlan>(`${this.base(id)}/stages/${stageId}/items`, body);
  }

  updateItem(id: string, stageId: string, itemId: string, body: PlanItemRequest): Observable<TreatmentPlan> {
    return this.http.put<TreatmentPlan>(`${this.base(id)}/stages/${stageId}/items/${itemId}`, body);
  }

  removeItem(id: string, stageId: string, itemId: string): Observable<TreatmentPlan> {
    return this.http.delete<TreatmentPlan>(`${this.base(id)}/stages/${stageId}/items/${itemId}`);
  }

  /** Puts a discount on the plan, or replaces the one it has. Clinic admin only; it comes off the unpaid installments. */
  setDiscount(id: string, body: PlanDiscountRequest): Observable<PlanMoney> {
    return this.http.post<PlanMoney>(`${this.base(id)}/discount`, body);
  }

  /** Clears the plan's discount and gives back exactly what it took. Clinic admin only. */
  clearDiscount(id: string): Observable<PlanMoney> {
    return this.http.delete<PlanMoney>(`${this.base(id)}/discount`);
  }
}
