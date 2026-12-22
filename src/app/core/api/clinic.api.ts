import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { Clinic, PlaceGovernorate, UpdateClinicRequest } from './models';

@Injectable({ providedIn: 'root' })
export class ClinicApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Clinic> {
    return this.http.get<Clinic>(apiUrl('/dashboard/clinic'));
  }

  update(body: UpdateClinicRequest): Observable<Clinic> {
    return this.http.put<Clinic>(apiUrl('/dashboard/clinic'), body);
  }

  /**
   * The platform's place list, in the language the console session is reading: the governorates and the cities inside
   * them, so the owner picks the clinic's place from the same rows the console uses (item 13).
   */
  places(): Observable<PlaceGovernorate[]> {
    return this.http.get<PlaceGovernorate[]>(apiUrl('/places'));
  }

  /** The dental switches this clinic owns, with the value in force for it. Clinic admin only. */
  dentalFeatures(): Observable<ClinicFeature[]> {
    return this.http.get<ClinicFeature[]>(apiUrl('/dashboard/clinic/features'));
  }

  /** Open or close the clinic's own dental switches; the API keeps an audit row for each change. */
  setDentalFeatures(features: Record<string, boolean>): Observable<ClinicFeature[]> {
    return this.http.put<ClinicFeature[]>(apiUrl('/dashboard/clinic/features'), { features });
  }

  /** The clinic's no-show rule and how many patients are over it right now. Clinic admin only. */
  noShowPolicy(): Observable<NoShowPolicy> {
    return this.http.get<NoShowPolicy>(apiUrl('/dashboard/settings/no-show'));
  }

  /** Save the rule: limit 1..20 and window 1..24; the API keeps an audit row for each change. */
  saveNoShowPolicy(policy: {
    limit: number;
    windowMonths: number;
    autoBlock: boolean;
  }): Observable<NoShowPolicy> {
    return this.http.put<NoShowPolicy>(apiUrl('/dashboard/settings/no-show'), policy);
  }

  /** The most a treatment-plan discount may take off a plan at this clinic. Clinic admin only. */
  planDiscountCap(): Observable<PlanDiscountCapSetting> {
    return this.http.get<PlanDiscountCapSetting>(apiUrl('/dashboard/settings/plan-discount'));
  }

  /** Save the cap, 0 to 50 percent; the API keeps an audit row for each change. */
  savePlanDiscountCap(maxPercent: number): Observable<PlanDiscountCapSetting> {
    return this.http.put<PlanDiscountCapSetting>(apiUrl('/dashboard/settings/plan-discount'), { maxPercent });
  }
}

/** The clinic admin's cap on plan discounts, in percent. */
export interface PlanDiscountCapSetting {
  maxPercent: number;
  platformMaxPercent: number;
}

/** The clinic's no-show rule: how many no-shows in the window put a patient on the red list, and the automatic block. */
export interface NoShowPolicy {
  limit: number;
  windowMonths: number;
  autoBlock: boolean;
  patientsOverLimit: number;
}

/** One switch the clinic owns: the dental parts it opens and closes for itself. */
export interface ClinicFeature {
  key: string;
  enabled: boolean;
  /** True when the platform set this switch for the clinic: the clinic reads it but cannot change it. */
  pinned: boolean;
}
