export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export type Permission = "data:read" | "data:import" | "keys:manage" | "audit:read" | "members:manage" | "dashboards:manage" | "alerts:manage";

const MEMBER_PERMISSIONS: readonly Permission[] = ["data:read"];
const ADMIN_PERMISSIONS: readonly Permission[] = [
  ...MEMBER_PERMISSIONS,
  "data:import",
  "keys:manage",
  "audit:read",
  "members:manage",
  "dashboards:manage",
  "alerts:manage",
];

const GRANTS: Record<Role, readonly Permission[]> = {
  member: MEMBER_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
  owner: ADMIN_PERMISSIONS,
};

export const can = (role: Role, permission: Permission): boolean => GRANTS[role].includes(permission);

/**
 * Better Auth stores roles as a comma separated string ("admin,member"). The most
 * powerful known role wins; anything unrecognised falls back to the least privilege.
 */
export function parseRole(value: string | null | undefined): Role {
  const held = (value ?? "").split(",").map((r) => r.trim());
  return ROLES.find((role) => held.includes(role)) ?? "member";
}
