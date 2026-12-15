import { describe, expect, test } from "vitest";

import { can, parseRole } from "./permissions";

describe("can", () => {
  test("members can read data but nothing else", () => {
    expect(can("member", "data:read")).toBe(true);
    expect(can("member", "data:import")).toBe(false);
    expect(can("member", "keys:manage")).toBe(false);
    expect(can("member", "audit:read")).toBe(false);
    expect(can("member", "members:manage")).toBe(false);
  });

  test.each(["admin", "owner"] as const)("%s can manage the workspace", (role) => {
    for (const permission of ["data:read", "data:import", "keys:manage", "audit:read", "members:manage"] as const) {
      expect(can(role, permission)).toBe(true);
    }
  });
});

describe("parseRole", () => {
  test.each([
    ["owner", "owner"],
    ["admin", "admin"],
    ["member", "member"],
    ["member,admin", "admin"],
    ["admin, owner", "owner"],
  ])("%j -> %s", (input, expected) => {
    expect(parseRole(input)).toBe(expected);
  });

  test.each([null, undefined, "", "superuser"])("falls back to least privilege for %j", (input) => {
    expect(parseRole(input)).toBe("member");
  });
});
