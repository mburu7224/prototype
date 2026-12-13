const ROLE_PERMISSIONS = {
  chairman: new Set([
    "members:read",
    "members:write",
    "member-contact:read",
    "attendance:read",
    "attendance:write",
    "guest:read",
    "guest:write",
    "leadership:read",
    "leadership:write",
    "reports:read"
  ]),
  vice_chairman: new Set([
    "attendance:read",
    "attendance:write",
    "guest:read",
    "guest:write"
  ]),
  observer: new Set([
    "attendance:read",
    "attendance:write",
    "guest:read",
    "guest:write"
  ]),
  governor: new Set([
    "members:read",
    "attendance:read",
    "guest:read",
    "leadership:area-read",
    "chairman:register"
  ])
};

const KNOWN_ROLES = new Set([...Object.keys(ROLE_PERMISSIONS), "local-development"]);
let accessContext = Object.freeze({ mode: "local-development", role: "local-development", scope: null });

export function configureDataAccessContext(context) {
  if (!context || !["local-development", "authenticated", "test-only"].includes(context.mode)) {
    throw new Error("A recognized access context is required before protected records can be used.");
  }
  if (!KNOWN_ROLES.has(context.role)) {
    throw new Error("The access context has an unrecognized role.");
  }
  const scope = context.scope && typeof context.scope === "object"
    ? {
        countryId: String(context.scope.countryId || ""),
        governorAreaId: String(context.scope.governorAreaId || ""),
        congregationId: String(context.scope.congregationId || "")
      }
    : null;
  if (context.mode === "test-only" && (
    context.role !== "chairman" ||
    context.testOnly !== true ||
    !scope?.governorAreaId ||
    !scope?.congregationId
  )) {
    throw new Error("A test-only Chairman context requires an explicitly marked assigned congregation.");
  }
  if (context.mode === "authenticated" && (
    !context.userId ||
    !scope?.governorAreaId ||
    (["chairman", "vice_chairman", "observer"].includes(context.role) && !scope.congregationId)
  )) {
    throw new Error("The authenticated role is missing its verified identity or assigned scope.");
  }
  accessContext = Object.freeze({
    mode: context.mode,
    role: context.role,
    position: String(context.position || ""),
    userId: String(context.userId || ""),
    fullName: String(context.fullName || ""),
    scope: scope ? Object.freeze(scope) : null,
    testOnly: context.testOnly === true
  });
  return accessContext;
}

export function getDataAccessContext() {
  return accessContext;
}

export function isRestrictedDataAccess() {
  return accessContext.mode !== "local-development";
}

export function hasPermission(permission) {
  if (accessContext.mode === "local-development") return true;
  return ROLE_PERMISSIONS[accessContext.role]?.has(permission) === true;
}

export function assertPermission(permission, recordScope) {
  if (!hasPermission(permission)) {
    throw new Error(`Access denied: the ${accessContext.role} role cannot ${permission.replace(":", " ")}.`);
  }
  if (!isRestrictedDataAccess()) return;

  const scope = accessContext.scope;
  if (!scope?.governorAreaId) {
    throw new Error("Access denied: no verified Governor Area is assigned to this account.");
  }
  if (accessContext.role === "governor") {
    if (recordScope?.governorAreaId && recordScope.governorAreaId !== scope.governorAreaId) {
      throw new Error("Access denied: the record is outside the assigned Governor Area.");
    }
    return;
  }
  if (!scope.congregationId || !recordScope?.congregationId || !recordScope?.governorAreaId ||
    recordScope.governorAreaId !== scope.governorAreaId ||
    recordScope.congregationId !== scope.congregationId) {
    throw new Error("Access denied: the record is outside the assigned congregation.");
  }
}

export function matchesAccessScope(record) {
  if (accessContext.mode === "local-development") {
    if (accessContext.role === "chairman" && !accessContext.scope?.congregationId) return false;
    return true;
  }
  const scope = accessContext.scope;
  if (!scope?.governorAreaId || record?.governorAreaId !== scope.governorAreaId) return false;
  if (scope.congregationId) return record?.congregationId === scope.congregationId;
  return accessContext.role === "governor";
}

export function filterByAccessScope(records) {
  return records.filter(matchesAccessScope);
}
