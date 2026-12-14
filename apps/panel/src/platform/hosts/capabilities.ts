import type {
  IdentityPort,
  WriteAccessResolution,
} from "../../ports/page-host";

/** Resolve write access using explicit permission and role evidence. */
export async function resolveWriteAccess(
  identity: IdentityPort | null,
  isCurrent: () => boolean = () => true,
): Promise<WriteAccessResolution | null> {
  if (!isCurrent()) return null;
  if (!identity) {
    return {
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "identity-unavailable",
    };
  }

  let permission: boolean | null | undefined;
  let permissionCheckFailed = false;
  try {
    permission = await identity.can("data.write");
  } catch {
    permissionCheckFailed = true;
  }
  if (!isCurrent()) return null;
  // The collection reader uses null to select serialized polling for invited
  // viewers. Preserve that distinction while normalizing missing values to false.
  const collectionPermission = permission === null ? null : permission === true;

  let isOwner = false;
  try {
    isOwner =
      typeof identity.isOwner === "function" &&
      (await identity.isOwner()) === true;
  } catch {
    // Optional role evidence remains false when its check fails.
  }
  if (!isCurrent()) return null;

  let canEdit = false;
  try {
    canEdit =
      typeof identity.canEdit === "function" &&
      (await identity.canEdit()) === true;
  } catch {
    // Optional role evidence remains false when its check fails.
  }
  if (!isCurrent()) return null;

  if (permission === true && isOwner) {
    return {
      state: "available",
      canWrite: true,
      role: "owner",
      permission: true,
    };
  }
  if ((permission === true || permission === null) && canEdit) {
    return {
      state: "available",
      canWrite: true,
      role: "editor",
      permission: collectionPermission,
    };
  }
  if (permissionCheckFailed) {
    return {
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "permission-check-failed",
    };
  }
  if (permission === false) {
    return {
      state: "read-only",
      canWrite: false,
      permission: false,
      reason: "permission-denied",
    };
  }
  return {
    state: "read-only",
    canWrite: false,
    permission: collectionPermission,
    reason: "role-unverified",
  };
}
