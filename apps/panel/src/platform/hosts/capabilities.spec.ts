import { describe, expect, it, vi } from "vitest";
import type { IdentityPort } from "../../ports/page-host";
import { resolveWriteAccess } from "./capabilities";

function identity(overrides: Partial<IdentityPort> = {}): IdentityPort {
  return {
    id: async () => "user-1",
    can: async () => false,
    ...overrides,
  };
}

describe("resolveWriteAccess", () => {
  it("reports unavailable identity as read-only", async () => {
    await expect(resolveWriteAccess(null)).resolves.toEqual({
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "identity-unavailable",
    });
  });

  it("requires both write permission and explicit owner evidence", async () => {
    const user = identity({
      can: vi.fn(async () => true),
      isOwner: vi.fn(async () => true),
      canEdit: vi.fn(async () => false),
    });

    await expect(resolveWriteAccess(user)).resolves.toEqual({
      state: "available",
      canWrite: true,
      role: "owner",
      permission: true,
    });
    expect(user.can).toHaveBeenCalledWith("data.write");
  });

  it("allows an editor with explicit edit evidence", async () => {
    const user = identity({
      can: async () => true,
      isOwner: async () => false,
      canEdit: async () => true,
    });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "available",
      canWrite: true,
      role: "editor",
      permission: true,
    });
  });

  it("allows an invited editor when the generic permission result is null", async () => {
    const user = identity({
      can: async () => null,
      isOwner: async () => false,
      canEdit: async () => true,
    });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "available",
      canWrite: true,
      role: "editor",
      permission: null,
    });
  });

  it("keeps viewers and commenters read-only despite a generic write result", async () => {
    const user = identity({
      can: async () => true,
      isOwner: async () => false,
      canEdit: async () => false,
    });

    await expect(resolveWriteAccess(user)).resolves.toEqual({
      state: "read-only",
      canWrite: false,
      permission: true,
      reason: "role-unverified",
    });
  });

  it("does not let role evidence override an explicit permission denial", async () => {
    const user = identity({
      can: async () => false,
      isOwner: async () => true,
      canEdit: async () => true,
    });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "permission-denied",
    });
  });

  it("fails closed when the permission lookup rejects", async () => {
    const user = identity({
      can: async () => {
        throw new Error("permission service unavailable");
      },
      canEdit: async () => true,
    });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "permission-check-failed",
    });
  });

  it("fails closed when the role cannot be verified", async () => {
    const user = identity({ can: async () => true });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "read-only",
      canWrite: false,
      permission: true,
      reason: "role-unverified",
    });
  });

  it("keeps a confirmed owner writable when the optional editor check fails", async () => {
    const user = identity({
      can: async () => true,
      isOwner: async () => true,
      canEdit: async () => {
        throw new Error("optional role check failed");
      },
    });

    await expect(resolveWriteAccess(user)).resolves.toMatchObject({
      state: "available",
      canWrite: true,
      role: "owner",
      permission: true,
    });
  });

  it("stops checking a superseded connection", async () => {
    const isOwner = vi.fn(async () => true);
    const canEdit = vi.fn(async () => true);
    const user = identity({ can: async () => true, isOwner, canEdit });
    const isCurrent = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);

    await expect(resolveWriteAccess(user, isCurrent)).resolves.toBeNull();
    expect(isOwner).not.toHaveBeenCalled();
    expect(canEdit).not.toHaveBeenCalled();
  });

  it("stops before the editor lookup when the connection changes during owner lookup", async () => {
    const canEdit = vi.fn(async () => true);
    const user = identity({
      can: async () => true,
      isOwner: async () => false,
      canEdit,
    });
    const isCurrent = vi
      .fn()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
      .mockReturnValue(false);

    await expect(resolveWriteAccess(user, isCurrent)).resolves.toBeNull();
    expect(canEdit).not.toHaveBeenCalled();
  });

  it("discards the resolution when the connection changes during editor lookup", async () => {
    const user = identity({
      can: async () => true,
      isOwner: async () => false,
      canEdit: async () => true,
    });
    const isCurrent = vi
      .fn()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
      .mockReturnValue(false);

    await expect(resolveWriteAccess(user, isCurrent)).resolves.toBeNull();
  });

  it("does not infer owner write access from a null generic permission", async () => {
    const user = identity({
      can: async () => null,
      isOwner: async () => true,
      canEdit: async () => false,
    });

    await expect(resolveWriteAccess(user)).resolves.toEqual({
      state: "read-only",
      canWrite: false,
      permission: null,
      reason: "role-unverified",
    });
  });
});
