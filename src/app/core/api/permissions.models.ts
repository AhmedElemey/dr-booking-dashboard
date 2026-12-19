/** One permission the clinic's owner can set: what it guards, and who holds it before he changes anything. */
export interface PermissionDefinition {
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

/** What one role of the clinic gets, with the built-in default beside it so the screen can show what it inherits. */
export interface RolePermissions {
  role: string;
  permissions: Record<string, boolean>;
  defaults: Record<string, boolean>;
}

/** One member's own rows: a key that is absent (null) means he follows his role. */
export interface MemberPermissions {
  userId: string;
  fullName: string | null;
  phone: string | null;
  role: string;
  isClinicAdmin: boolean;
  permissions: Record<string, boolean | null>;
}

export interface PermissionMatrix {
  enabled: boolean;
  catalog: PermissionDefinition[];
  roles: RolePermissions[];
  members: MemberPermissions[];
}
