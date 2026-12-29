import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbar } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { LanguageToggle } from '../../shared/language-toggle';
import { PhonePipe } from '../../shared/phone.pipe';
import { Membership, Role } from '../api/models';
import { AuthService } from '../auth/auth.service';
import { PermissionKey, PermissionsService } from '../auth/permissions.service';
import { FeatureKey } from '../config/brand';
import { LanguageService } from '../i18n/language.service';
import { localized } from '../i18n/localized';
import { BrandService } from '../config/brand.service';
import { FeaturesService } from '../config/features.service';
import { ClinicTime } from '../time/clinic-time.service';

type NavGroup = 'today' | 'patients' | 'schedule' | 'money' | 'growth' | 'settings';

const GROUP_ORDER: NavGroup[] = ['today', 'patients', 'schedule', 'money', 'growth', 'settings'];

interface NavItem {
  group: NavGroup;
  labelKey: string;
  icon: string;
  link: string;
  roles: Role[];
  /** Hidden while this feature switch is off. */
  feature?: FeatureKey;
  /** Hidden for a clinic user who is not an admin. */
  clinicAdminOnly?: boolean;
  /** Hidden when the clinic's matrix does not give this member the key (the server refuses the page's calls anyway). */
  permission?: PermissionKey;
}

const STAFF_ROLES: Role[] = ['Doctor', 'ClinicStaff'];
const CLINIC_ROLES: Role[] = ['ClinicStaff'];
const ADMIN_ROLES: Role[] = ['ClinicStaff', 'PlatformAdmin'];

/** Application frame: side navigation, toolbar, account menu. Everything inside is signed in. */
@Component({
  selector: 'app-shell',
  imports: [
    PhonePipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbar,
    MatListModule,
    MatIcon,
    MatIconButton,
    MatButton,
    MatMenuModule,
    TranslatePipe,
    LanguageToggle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly clinicTime = inject(ClinicTime);
  protected readonly brand = inject(BrandService);
  protected readonly features = inject(FeaturesService);
  private readonly permissions = inject(PermissionsService);
  protected readonly languages = inject(LanguageService);

  protected readonly narrow = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 900px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  /** Phone widths: the toolbar keeps the icons and drops the words beside them. */
  protected readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 600px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  /** The narrowest phones (390 px): there is no room left for the brand word in the toolbar. */
  protected readonly tiny = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 430px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected readonly nav = computed<NavItem[]>(() => {
    const user = this.auth.user();
    if (!user) return [];
    const items: NavItem[] = [
      {
        labelKey: 'nav.agenda',
        icon: 'calendar_today',
        group: 'today',
        link: '/agenda',
        roles: STAFF_ROLES,
      },
      {
        labelKey: 'nav.newAppointment',
        icon: 'add_circle_outline',
        group: 'today',
        link: '/appointments/new',
        roles: STAFF_ROLES,
      },
      {
        labelKey: 'nav.slots',
        icon: 'event_available',
        group: 'schedule',
        link: '/slots',
        roles: STAFF_ROLES,
      },
      {
        labelKey: user.role === 'Doctor' ? 'nav.myProfile' : 'nav.doctors',
        icon: 'medical_services',
        group: 'schedule',
        link: user.role === 'Doctor' && user.doctorId ? `/doctors/${user.doctorId}` : '/doctors',
        roles: STAFF_ROLES,
      },
      // A doctor who owns the clinic manages the clinic's doctors, so he keeps "My profile" and gets the list
      // beside it (#80). A plain doctor sees only his own profile, as before.
      ...(user.role === 'Doctor' && this.auth.isClinicAdmin()
        ? [
            {
              labelKey: 'nav.doctors',
              icon: 'groups',
              group: 'schedule',
              link: '/doctors',
              roles: STAFF_ROLES,
            } satisfies NavItem,
          ]
        : []),
      {
        labelKey: 'nav.waitingList',
        icon: 'hourglass_top',
        group: 'today',
        link: '/waiting-list',
        roles: STAFF_ROLES,
        feature: 'waitingList',
      },
      {
        labelKey: 'nav.queue',
        icon: 'format_list_numbered',
        group: 'today',
        link: '/queue',
        roles: STAFF_ROLES,
        feature: 'liveQueue',
      },
      {
        labelKey: 'nav.patients',
        icon: 'folder_shared',
        group: 'patients',
        link: '/patients',
        permission: 'patients.view',
        roles: STAFF_ROLES,
        feature: 'patientRecords',
      },
      {
        labelKey: 'nav.patientBlocks',
        icon: 'block',
        group: 'patients',
        link: '/patient-blocks',
        roles: CLINIC_ROLES,
        feature: 'patientBlock',
        clinicAdminOnly: true,
      },
      {
        // F3.3: the doctor's own wording, so the record write key decides it, not the admin flag.
        labelKey: 'nav.prescriptionTemplates',
        icon: 'medication',
        group: 'patients',
        link: '/prescription-templates',
        permission: 'records.write',
        roles: STAFF_ROLES,
        feature: 'prescriptionTemplates',
      },
      {
        labelKey: 'nav.payments',
        icon: 'payments',
        group: 'money',
        link: '/payments',
        permission: 'payments.view',
        roles: STAFF_ROLES,
      },
      {
        labelKey: 'nav.reviews',
        icon: 'star_rate',
        group: 'patients',
        link: '/reviews',
        roles: STAFF_ROLES,
        feature: 'reviews',
      },
      {
        labelKey: 'nav.reports',
        icon: 'insights',
        group: 'growth',
        link: '/reports',
        permission: 'reports.bookings',
        roles: STAFF_ROLES,
        feature: 'reports',
      },
      {
        labelKey: 'nav.holidays',
        icon: 'beach_access',
        group: 'schedule',
        link: '/holidays',
        roles: CLINIC_ROLES,
        feature: 'holidayCalendar',
      },
      {
        labelKey: 'nav.doctorLeaves',
        icon: 'event_busy',
        group: 'schedule',
        link: '/doctor-leaves',
        roles: CLINIC_ROLES,
        feature: 'doctorLeave',
        // Every doctor's days away, and the bookings a leave runs into: the clinic admin's screen.
        clinicAdminOnly: true,
      },
      {
        labelKey: 'nav.workingHours',
        icon: 'schedule',
        group: 'schedule',
        link: '/working-hours',
        roles: CLINIC_ROLES,
        feature: 'workingHoursTemplates',
      },
      {
        labelKey: 'nav.insurance',
        icon: 'health_and_safety',
        group: 'money',
        link: '/insurance',
        roles: ADMIN_ROLES,
        feature: 'insurance',
      },
      {
        labelKey: 'nav.coupons',
        icon: 'sell',
        group: 'money',
        link: '/coupons',
        roles: CLINIC_ROLES,
        feature: 'promotions',
        // Coupons are money: the clinic admin's, not reception's (Ahmed's review of #135).
        clinicAdminOnly: true,
      },
      {
        labelKey: 'nav.labOrders',
        icon: 'science',
        group: 'money',
        link: '/lab-orders',
        // A doctor reads and writes his own lab orders; the stock below stays the clinic's, not his (Claude's review of #190).
        roles: STAFF_ROLES,
        feature: 'labOrders',
        permission: 'lab.view',
      },
      {
        labelKey: 'nav.inventory',
        icon: 'inventory_2',
        group: 'money',
        link: '/inventory',
        roles: CLINIC_ROLES,
        feature: 'inventory',
        permission: 'inventory.view',
      },
      {
        labelKey: 'nav.expenses',
        icon: 'receipt_long',
        group: 'money',
        link: '/expenses',
        permission: 'expenses.view',
        roles: CLINIC_ROLES,
        feature: 'clinicFinance',
      },
      {
        labelKey: 'nav.cashClose',
        icon: 'point_of_sale',
        group: 'money',
        link: '/cash-close',
        permission: 'finance.cashClose',
        roles: CLINIC_ROLES,
        feature: 'cashClose',
      },
      {
        labelKey: 'nav.advances',
        icon: 'savings',
        group: 'money',
        link: '/advances',
        permission: 'team.view',
        roles: CLINIC_ROLES,
        feature: 'teamManagement',
      },
      {
        labelKey: 'nav.payroll',
        icon: 'account_balance_wallet',
        group: 'money',
        link: '/payroll',
        permission: 'team.view',
        roles: CLINIC_ROLES,
        feature: 'teamManagement',
      },
      {
        labelKey: 'nav.recall',
        icon: 'campaign',
        group: 'growth',
        link: '/recall',
        roles: CLINIC_ROLES,
        feature: 'recallCampaigns',
        // A campaign messages the clinic's whole patient list: the clinic admin's, not reception's.
        clinicAdminOnly: true,
      },
      {
        labelKey: 'nav.messages',
        icon: 'forum',
        group: 'patients',
        link: '/messages',
        roles: ADMIN_ROLES,
        feature: 'whatsappReminders',
      },
      {
        labelKey: 'nav.team',
        icon: 'groups',
        group: 'settings',
        link: '/team',
        permission: 'team.view',
        roles: CLINIC_ROLES,
        feature: 'teamManagement',
      },
      {
        labelKey: 'nav.permissions',
        icon: 'admin_panel_settings',
        group: 'settings',
        link: '/permissions',
        roles: CLINIC_ROLES,
        feature: 'customPermissions',
        clinicAdminOnly: true,
      },
      {
        labelKey: 'nav.attendance',
        icon: 'schedule',
        group: 'settings',
        link: '/attendance',
        permission: 'team.view',
        roles: CLINIC_ROLES,
        feature: 'teamManagement',
        clinicAdminOnly: true,
      },
      {
        labelKey: 'nav.procedures',
        icon: 'price_list',
        group: 'settings',
        link: '/procedures',
        permission: 'procedures.view',
        roles: STAFF_ROLES,
      },
      {
        labelKey: 'nav.clinic',
        icon: 'apartment',
        group: 'settings',
        link: '/clinic',
        roles: STAFF_ROLES,
      },
      {
        labelKey: 'nav.adminClinics',
        icon: 'domain',
        group: 'settings',
        link: '/admin/clinics',
        roles: ['PlatformAdmin'],
      },
    ];
    const flags = this.features.features();
    // A doctor who owns the clinic sees the clinic's own screens, which are listed for clinic staff. The
    // account role alone would hide them from him, and a plain doctor must still not see them (issue #80).
    const isClinicAdmin = this.auth.isClinicAdmin();
    const clinicMember = (item: NavItem) => item.roles.includes('ClinicStaff');
    return items.filter(
      (item) =>
        (item.roles.includes(user.role) || (isClinicAdmin && clinicMember(item))) &&
        (!item.feature || flags[item.feature]) &&
        (!item.clinicAdminOnly || isClinicAdmin) &&
        // The clinic's matrix, which the server answers with the role defaults until the owner changes them.
        this.permissions.can(item.permission),
    );
  });

  /** The visible items under their group headers, in a fixed order; empty groups are dropped. */
  protected readonly navGroups = computed(() => {
    const items = this.nav();
    return GROUP_ORDER.map((group) => ({
      group,
      titleKey: `nav.groups.${group}`,
      items: items.filter((item) => item.group === group),
    })).filter((entry) => entry.items.length > 0);
  });

  /** The clinic this session answers for; empty for an account with a single membership. */
  protected readonly currentClinicName = computed(() => {
    const clinic = this.auth.currentClinic();
    return clinic
      ? localized(this.languages.language(), clinic.clinicNameAr, clinic.clinicNameEn)
      : '';
  });

  protected clinicName(membership: Membership): string {
    return localized(this.languages.language(), membership.clinicNameAr, membership.clinicNameEn);
  }

  /** Every screen behind the choice is clinic-scoped, so a switch reloads into the chosen clinic. */
  protected switchClinic(clinicId: string): void {
    if (clinicId === this.auth.user()?.clinicId) return;
    this.auth.chooseClinic(clinicId).subscribe({ next: () => window.location.assign('/') });
  }

  ngOnInit(): void {
    if (this.auth.role() !== 'PlatformAdmin') {
      this.clinicTime.load().subscribe();
      // The menu and the guards both ask the matrix; reading it here means the menu is right on the first draw.
      this.permissions.ensure().subscribe();
    }
  }

  protected logout(): void {
    this.auth.logout().subscribe();
  }
}
