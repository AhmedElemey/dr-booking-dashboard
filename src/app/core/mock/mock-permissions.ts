import { ApiError, Handler } from './mock-core';
import type { MockBackend } from './mock-backend';
import { CLINIC_ID } from './mock-data';
import { MockMember } from './mock-data-phase2';

/**
 * customPermissions for the demo build: the catalog the API publishes, the clinic's own rows per role and per member,
 * and the same resolution the server does (admin floor, then the member's row, then the role's row, then the default).
 * The screen only draws; this fake backend is the one "enforcing" in the demo.
 */

interface MockPermission {
  key: string;
  group: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  doctorDefault: boolean;
  staffDefault: boolean;
  adminHas: boolean;
}

const permission = (
  key: string,
  group: string,
  nameAr: string,
  nameEn: string,
  descriptionAr: string,
  descriptionEn: string,
  doctorDefault: boolean,
  staffDefault: boolean,
  adminHas = true,
): MockPermission => ({
  key,
  group,
  nameAr,
  nameEn,
  descriptionAr,
  descriptionEn,
  doctorDefault,
  staffDefault,
  adminHas,
});

/** Mirrors the backend's PermissionCatalog, key for key. */
export const PERMISSION_CATALOG: MockPermission[] = [
  permission('patients.view', 'patients', 'عرض المرضى', 'View patients',
    'فتح قائمة المرضى وملف المريض.', "Open the patient list and a patient's page.", true, true),
  permission('patients.phone', 'patients', 'عرض رقم المريض', "View the patient's number",
    'عرض رقم هاتف المريض وزر تذكير واتساب.', "See the patient's phone number and the WhatsApp reminder button.", true, true),
  permission('medicalInfo.edit', 'records', 'تعديل البيانات الطبية', 'Edit medical info',
    'حفظ فصيلة الدم والحساسية والحالات المزمنة في ملف المريض.', "Save blood type, allergies and chronic conditions on the patient's file.", true, true),
  permission('records.write', 'records', 'كتابة سجل طبي', 'Write record entries',
    'إضافة سجل في الملف الطبي وتعديله وحذفه وإرفاق ملف به.', 'Add, edit and delete a medical record entry and attach a file to it.', true, false, false),
  permission('accessLog.view', 'records', 'سجل الاطلاع على الملف الطبي', 'Read the access log',
    'عرض من فتح الملف الطبي ومتى.', 'See who opened the medical file, and when.', false, false),
  permission('chart.view', 'chart', 'عرض مخطط الأسنان', 'View the dental chart',
    'فتح مخطط الأسنان.', 'Open the dental chart.', true, true),
  permission('chart.edit', 'chart', 'تعديل مخطط الأسنان', 'Edit the dental chart',
    'تسجيل الأسنان والحالات عليها.', 'Record teeth and their conditions.', true, false, false),
  permission('payments.view', 'payments', 'عرض المدفوعات', 'View payments',
    'فتح قائمة المدفوعات.', 'Open the payments list.', true, true),
  permission('payments.record', 'payments', 'تسجيل دفعة', 'Record a payment',
    'تسجيل أن المريض دفع نقدًا أو عبر إنستاباي أو بمحفظة.', 'Record that a patient paid, in cash, by InstaPay or by wallet.', true, true),
  permission('payments.refund', 'payments', 'رد مبلغ', 'Refund a payment',
    'رد مبلغ إلى المريض.', 'Give a patient money back.', false, false),
  permission('expenses.view', 'expenses', 'عرض المصاريف', 'View expenses',
    'فتح المصاريف وتقرير الخارج من العيادة.', 'Open the expenses and the money-out report.', false, false),
  permission('expenses.edit', 'expenses', 'تسجيل مصروف', 'Record an expense',
    'تسجيل مصروف وإلغاؤه.', 'Record an expense, and void one.', false, false),
  permission('reports.bookings', 'reports', 'تقرير الحجوزات', 'Bookings report',
    'فتح تقرير الحجوزات وتنزيله.', 'Open and download the bookings report.', true, true),
  permission('reports.revenue', 'reports', 'تقرير الإيراد', 'Revenue report',
    'فتح تقرير الإيراد وتنزيله.', 'Open and download the revenue report.', false, false),
  permission('team.view', 'team', 'عرض الفريق', 'View the team',
    'فتح سجلات الموظفين والرواتب.', 'Open the staff records and their salaries.', false, false),
  permission('team.edit', 'team', 'إدارة الفريق', 'Manage the team',
    'إضافة موظف وتعديله وإنهاء عمله وربط حسابه.', 'Add a staff member, edit one, end one and link an account.', false, false),
  permission('procedures.view', 'procedures', 'عرض أسعار الإجراءات', 'View procedure prices',
    'فتح قائمة أسعار الإجراءات.', 'Open the procedure price list.', true, true),
  permission('procedures.edit', 'procedures', 'تعديل أسعار الإجراءات', 'Edit procedure prices',
    'إضافة إجراء وتعديل سعره وتعطيله.', 'Add a procedure, change its price and switch it off.', false, false),
  permission('lab.view', 'lab', 'عرض طلبات المعمل', 'View lab orders',
    'فتح طلبات المعامل وحالة كل طلب.', 'Open the lab orders and where each one stands.', true, true),
  permission('lab.edit', 'lab', 'إدارة طلبات المعمل', 'Manage lab orders',
    'كتابة طلب معمل وتعديله وتغيير حالته.', 'Write a lab order, change it and move it along.', true, true),
  permission('inventory.view', 'inventory', 'عرض المخزون', 'View the stock',
    'فتح المخزون وحركته.', 'Open the stock and its movements.', false, true),
  permission('inventory.edit', 'inventory', 'إدارة المخزون', 'Manage the stock',
    'إضافة صنف وتعديله والصرف منه وتسجيل حركة.', 'Add an item, change it, take from it and record a movement.', false, true),
  permission('finance.cashClose', 'finance', 'إغلاق صندوق اليوم', 'Close the cash box',
    'عدّ النقد في الدرج في نهاية اليوم وإغلاق الصندوق، ومقارنته بما توقعه النظام.', 'Count the drawer at the end of the day, close it, and compare it with what the system expected.', false, false),
];

const ROLES = ['Doctor', 'ClinicStaff'] as const;

const defaultFor = (role: string, key: string): boolean => {
  const definition = PERMISSION_CATALOG.find((p) => p.key === key);
  if (!definition) return false;
  return role === 'Doctor' ? definition.doctorDefault : definition.staffDefault;
};

const defaultsOf = (role: string): Record<string, boolean> =>
  Object.fromEntries(PERMISSION_CATALOG.map((p) => [p.key, defaultFor(role, p.key)]));

/**
 * The demo clinic's owner is a working doctor (د. سارة حسن), and the account the demo signs in with (منى) is the
 * manager who administers the clinic too. Both hold every permission, which is the case Ahmed asked for.
 */
const OWNER_DOCTOR = 'u-doc';
const MANAGER = 'u-staff';
const isAdmin = (member: MockMember) => member.userId === OWNER_DOCTOR || member.userId === MANAGER;

/** A member's row for one key: nothing (he follows his role), true, or false. */
const memberRow = (backend: MockBackend, userId: string, key: string): boolean | null =>
  backend.state.p2.permissionMembers[userId]?.[key] ?? null;

const roleRow = (backend: MockBackend, role: string, key: string): boolean | null =>
  backend.state.p2.permissionRoles[role]?.[key] ?? null;

/** The server's resolution: the admin holds everything his floor carries, then the member, then the role, then default. */
const effective = (backend: MockBackend, member: MockMember, key: string): boolean => {
  const definition = PERMISSION_CATALOG.find((p) => p.key === key);
  if (isAdmin(member) && definition?.adminHas !== false) return true;
  const own = memberRow(backend, member.userId, key);
  if (own !== null) return own;
  const role = roleRow(backend, member.role, key);
  if (role !== null) return role;
  return defaultFor(member.role, key);
};

/** Whether the clinic switched the feature on: the demo defaults it on, and the platform admin can turn it off. */
export const permissionsEnabled = (backend: MockBackend): boolean => {
  const stored = (() => {
    try {
      const raw = localStorage.getItem('drbooking.mockFeatureOverrides');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  })();
  return (
    stored['customPermissions'] ?? backend.state.adminFlags[CLINIC_ID]?.overrides['customPermissions'] ?? true
  );
};

const matrix = (backend: MockBackend) => ({
  enabled: permissionsEnabled(backend),
  catalog: PERMISSION_CATALOG,
  roles: ROLES.map((role) => ({
    role,
    permissions: Object.fromEntries(
      PERMISSION_CATALOG.map((p) => [p.key, roleRow(backend, role, p.key) ?? defaultFor(role, p.key)]),
    ),
    defaults: defaultsOf(role),
  })),
  members: backend.state.p2.members.map((member: MockMember) => ({
    userId: member.userId,
    fullName: member.fullName,
    phone: member.phone,
    role: member.role,
    isClinicAdmin: isAdmin(member),
    permissions: Object.fromEntries(PERMISSION_CATALOG.map((p) => [p.key, memberRow(backend, member.userId, p.key)])),
  })),
});

const memberOrThrow = (backend: MockBackend, userId: string): MockMember => {
  const member = backend.state.p2.members.find((m) => m.userId === userId);
  if (!member) throw new ApiError(404, 'NOT_FOUND');
  return member;
};

export function permissionsRoutes(backend: MockBackend): [string, RegExp, Handler][] {
  const writeRow = (target: Record<string, Record<string, boolean | null>>, owner: string, body: Record<string, unknown>) => {
    const sent = (body['permissions'] ?? {}) as Record<string, boolean | null>;
    const row = (target[owner] ??= {});
    for (const [key, value] of Object.entries(sent)) {
      if (!PERMISSION_CATALOG.some((p) => p.key === key)) throw new ApiError(400, 'VALIDATION_FAILED');
      if (value === null) delete row[key];
      else row[key] = value;
    }
  };

  return [
    [
      'GET',
      /^\/dashboard\/permissions$/,
      () => matrix(backend),
    ],
    [
      'GET',
      /^\/dashboard\/permissions\/me$/,
      (ctx) => {
        const member =
          ctx.role === 'doctor'
            ? backend.state.p2.members.find((m: MockMember) => m.userId === OWNER_DOCTOR)
            : backend.state.p2.members.find((m: MockMember) => m.userId === MANAGER);
        if (!member) throw new ApiError(404, 'NOT_FOUND');
        return PERMISSION_CATALOG.filter((p) => effective(backend, member, p.key)).map((p) => p.key);
      },
    ],
    [
      'PUT',
      /^\/dashboard\/permissions\/roles\/([^/]+)$/,
      (ctx) => {
        if (ctx.role !== 'staff') throw new ApiError(403, 'FORBIDDEN');
        const role = decodeURIComponent(ctx.params[0]);
        if (!ROLES.includes(role as (typeof ROLES)[number])) throw new ApiError(404, 'NOT_FOUND');
        writeRow(backend.state.p2.permissionRoles, role, ctx.body);
        return {
          role,
          permissions: Object.fromEntries(
            PERMISSION_CATALOG.map((p) => [p.key, roleRow(backend, role, p.key) ?? defaultFor(role, p.key)]),
          ),
          defaults: defaultsOf(role),
        };
      },
    ],
    [
      'PUT',
      /^\/dashboard\/permissions\/members\/([^/]+)$/,
      (ctx) => {
        if (ctx.role !== 'staff') throw new ApiError(403, 'FORBIDDEN');
        const userId = decodeURIComponent(ctx.params[0]);
        const member = memberOrThrow(backend, userId);
        writeRow(backend.state.p2.permissionMembers, userId, ctx.body);
        return {
          userId: member.userId,
          fullName: member.fullName,
          phone: member.phone,
          role: member.role,
          isClinicAdmin: isAdmin(member),
          permissions: Object.fromEntries(PERMISSION_CATALOG.map((p) => [p.key, memberRow(backend, userId, p.key)])),
        };
      },
    ],
  ];
}

export type { MockPermission };
