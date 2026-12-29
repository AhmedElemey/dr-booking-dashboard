import { CanActivateFn, Data, Routes } from '@angular/router';

import { Role } from './core/api/models';
import {
  authGuard,
  clinicAccessGuard,
  clinicAdminGuard,
  guestGuard,
  homeRedirectGuard,
  multiClinicGuard,
  roleGuard,
} from './core/auth/guards';
import { featureGuard } from './core/config/feature.guard';
import { permissionGuard } from './core/auth/permission.guard';
import { FeatureKey } from './core/config/brand';
import { Shell } from './core/layout/shell';

const STAFF: Role[] = ['Doctor', 'ClinicStaff'];
const staffOnly = { canActivate: [roleGuard], data: { roles: STAFF } };

/**
 * The clinic's own screens: clinic staff, and a doctor who owns the clinic, while `feature` is switched on.
 * A plain doctor is stopped by `clinicAccessGuard`, not by his role.
 */
const clinicFeature = (feature: FeatureKey) => ({
  canActivate: [roleGuard, clinicAccessGuard, featureGuard(feature)],
  data: { roles: STAFF },
});
/**
 * Only the clinic admin, whatever the account role: reception is not an admin, and a doctor who owns the
 * clinic is one (issue #80).
 */
const clinicAdminFeature = (feature: FeatureKey) => ({
  canActivate: [roleGuard, clinicAdminGuard, featureGuard(feature)],
  data: { roles: STAFF },
});
/** Staff and doctors (a doctor sees only their own data) while `feature` is switched on. */
const staffFeature = (feature: FeatureKey) => ({
  canActivate: [roleGuard, featureGuard(feature)],
  data: { roles: STAFF },
});
/**
 * The clinic's matrix on top of the route's own rule: a member the owner refused the key cannot open the page, deep link
 * or not. It asks the server whatever the customPermissions switch says, so a clinic that never turns it on keeps the
 * role defaults the server answers with.
 */
const withPermission = (
  guard: { canActivate: CanActivateFn[]; data: Data },
  permission: Parameters<typeof permissionGuard>[0],
) => ({
  canActivate: [...guard.canActivate, permissionGuard(permission)],
  data: guard.data,
});

/** Clinic staff, platform admins, and a doctor who owns the clinic. */
const adminFeature = (feature: FeatureKey) => ({
  canActivate: [roleGuard, clinicAccessGuard, featureGuard(feature)],
  data: { roles: ['Doctor', 'ClinicStaff', 'PlatformAdmin'] satisfies Role[] },
});

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'choose-clinic',
    canActivate: [authGuard, multiClinicGuard],
    loadComponent: () => import('./features/auth/choose-clinic').then((m) => m.ChooseClinic),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
      {
        path: 'agenda',
        ...staffOnly,
        loadComponent: () => import('./features/appointments/agenda').then((m) => m.Agenda),
      },
      {
        path: 'appointments/new',
        ...staffOnly,
        loadComponent: () =>
          import('./features/new-appointment/new-appointment').then((m) => m.NewAppointment),
      },
      {
        path: 'doctors',
        ...staffOnly,
        loadComponent: () => import('./features/doctors/doctors-list').then((m) => m.DoctorsList),
      },
      {
        path: 'doctors/:id',
        ...staffOnly,
        loadComponent: () => import('./features/doctors/doctor-editor').then((m) => m.DoctorEditor),
      },
      {
        path: 'slots',
        ...staffOnly,
        loadComponent: () => import('./features/slots/slot-calendar').then((m) => m.SlotCalendar),
      },
      {
        path: 'holidays',
        ...clinicFeature('holidayCalendar'),
        loadComponent: () => import('./features/holidays/holidays').then((m) => m.Holidays),
      },
      {
        path: 'doctor-leaves',
        ...clinicAdminFeature('doctorLeave'),
        loadComponent: () => import('./features/leaves/clinic-leaves').then((m) => m.ClinicLeaves),
      },
      {
        path: 'working-hours',
        ...clinicFeature('workingHoursTemplates'),
        loadComponent: () =>
          import('./features/working-hours/working-hours').then((m) => m.WorkingHours),
      },
      {
        path: 'waiting-list',
        ...staffFeature('waitingList'),
        loadComponent: () =>
          import('./features/waiting-list/waiting-list').then((m) => m.WaitingList),
      },
      {
        path: 'queue',
        ...staffFeature('liveQueue'),
        loadComponent: () => import('./features/queue/queue').then((m) => m.Queue),
      },
      {
        path: 'payments',
        ...withPermission(staffOnly, 'payments.view'),
        loadComponent: () => import('./features/payments/payments').then((m) => m.Payments),
      },
      {
        path: 'insurance',
        ...adminFeature('insurance'),
        loadComponent: () =>
          import('./features/insurance/insurance-providers').then((m) => m.InsuranceProviders),
      },
      {
        path: 'patients',
        ...withPermission(staffFeature('patientRecords'), 'patients.view'),
        loadComponent: () => import('./features/patients/patients').then((m) => m.Patients),
      },
      {
        path: 'patients/import',
        ...clinicAdminFeature('patientImport'),
        loadComponent: () =>
          import('./features/patients/patient-import').then((m) => m.PatientImport),
      },
      {
        path: 'patient-blocks',
        ...clinicAdminFeature('patientBlock'),
        loadComponent: () =>
          import('./features/patient-blocks/patient-blocks').then((m) => m.PatientBlocks),
      },
      {
        path: 'patients/:id',
        ...staffFeature('patientRecords'),
        loadComponent: () =>
          import('./features/patients/patient-record').then((m) => m.PatientRecord),
      },
      {
        path: 'prescription-templates',
        // F3.3: a doctor's own templates behind the record write key; the server keeps them per (clinic, doctor).
        ...withPermission(staffFeature('prescriptionTemplates'), 'records.write'),
        loadComponent: () =>
          import('./features/prescription-templates/prescription-templates').then(
            (m) => m.PrescriptionTemplates,
          ),
      },
      {
        path: 'reviews',
        ...staffFeature('reviews'),
        loadComponent: () => import('./features/reviews/reviews').then((m) => m.Reviews),
      },
      {
        path: 'coupons',
        ...clinicAdminFeature('promotions'),
        loadComponent: () => import('./features/coupons/coupons').then((m) => m.Coupons),
      },
      {
        path: 'recall',
        ...clinicAdminFeature('recallCampaigns'),
        loadComponent: () => import('./features/recall/recall').then((m) => m.Recall),
      },
      {
        path: 'reports',
        ...withPermission(staffFeature('reports'), 'reports.bookings'),
        loadComponent: () => import('./features/reports/reports').then((m) => m.Reports),
      },
      {
        path: 'messages',
        ...adminFeature('whatsappReminders'),
        loadComponent: () => import('./features/messages/messages').then((m) => m.Messages),
      },
      {
        path: 'team',
        // Ahmed, Dec 19, 2026: the matrix decides this page, not the admin flag, so the owner can hand it to a member.
        canActivate: [roleGuard, featureGuard('teamManagement'), permissionGuard('team.view')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/team/team').then((m) => m.Team),
      },
      {
        // Not featureGuard'd on purpose: the switch takes the page out of the menu, and the page itself still opens so
        // the owner can set the matrix up before the switch is on. The server records the rows and applies them when
        // it is on, which is what the notice at the top of the page says.
        path: 'permissions',
        canActivate: [roleGuard, clinicAdminGuard],
        data: { roles: STAFF },
        loadComponent: () => import('./features/permissions/permissions').then((m) => m.Permissions),
      },
      {
        path: 'attendance',
        // Ahmed, Dec 19, 2026: the matrix decides this page, not the admin flag, so the owner can hand it to a member.
        canActivate: [roleGuard, featureGuard('teamManagement'), permissionGuard('team.view')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/attendance/attendance').then((m) => m.Attendance),
      },
      {
        path: 'lab-orders',
        // Ahmed, Dec 20, 2026: the lab is the clinic's matrix, not the admin flag, so lab.view decides the page.
        // A plain doctor holds lab.view by default and writes his own orders, so the page is not the whole clinic's:
        // it is staffFeature, not clinicFeature, and the API answers him only his own orders (Claude's review of #190).
        ...withPermission(staffFeature('labOrders'), 'lab.view'),
        loadComponent: () => import('./features/lab-orders/lab-orders').then((m) => m.LabOrders),
      },
      {
        path: 'inventory',
        // Ahmed, Dec 20, 2026: the shelf is the clinic's matrix, not the admin flag, so inventory.view decides it.
        ...withPermission(clinicFeature('inventory'), 'inventory.view'),
        loadComponent: () => import('./features/inventory/inventory').then((m) => m.Inventory),
      },
      {
        path: 'expenses',
        // Ahmed, Dec 19, 2026: the matrix decides this page, not the admin flag, so the owner can hand it to a member.
        canActivate: [roleGuard, featureGuard('clinicFinance'), permissionGuard('expenses.view')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/expenses/expenses').then((m) => m.Expenses),
      },
      {
        path: 'cash-close',
        // F7.2: the switch turns the screen on for a deployment, the matrix decides who counts the drawer. The reopen
        // inside the page is the clinic admin's, and the server refuses it for anyone else.
        canActivate: [roleGuard, featureGuard('cashClose'), permissionGuard('finance.cashClose')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/finance/cash-close').then((m) => m.CashClose),
      },
      {
        path: 'advances',
        // Ahmed, Dec 19, 2026: the matrix decides this page, not the admin flag, so the owner can hand it to a member.
        canActivate: [roleGuard, featureGuard('teamManagement'), permissionGuard('team.view')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/advances/advances').then((m) => m.Advances),
      },
      {
        path: 'payroll',
        // Ahmed, Dec 19, 2026: the matrix decides this page, not the admin flag, so the owner can hand it to a member.
        canActivate: [roleGuard, featureGuard('teamManagement'), permissionGuard('team.view')],
        data: { roles: STAFF },
        loadComponent: () => import('./features/payroll/payroll').then((m) => m.Payroll),
      },
      {
        path: 'procedures',
        ...withPermission(staffOnly, 'procedures.view'),
        loadComponent: () =>
          import('./features/procedures/procedures').then((m) => m.Procedures),
      },
      {
        path: 'clinic',
        ...staffOnly,
        loadComponent: () =>
          import('./features/clinic/clinic-settings').then((m) => m.ClinicSettings),
      },
      {
        path: 'admin/clinics',
        canActivate: [roleGuard],
        data: { roles: ['PlatformAdmin'] satisfies Role[] },
        loadComponent: () => import('./features/admin/admin-clinics').then((m) => m.AdminClinics),
      },
      {
        path: 'account',
        loadComponent: () => import('./features/auth/account').then((m) => m.Account),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
