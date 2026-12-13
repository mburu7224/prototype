import {
  assertPermission,
  filterByAccessScope,
  getDataAccessContext,
  isRestrictedDataAccess,
  matchesAccessScope
} from "./permissions.js";

export const MEMBER_STORAGE_KEY = "churchSystemLocalTestMembers.v1";
export const ATTENDANCE_STORAGE_KEY = "churchSystemLocalTestAttendance.v1";

function readJson(key) {
  let raw;
  try {
    raw = window.localStorage.getItem(key);
  } catch (error) {
    throw new Error(`Browser storage is unavailable for ${key}.`, { cause: error });
  }
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Saved browser data in ${key} is invalid JSON and was not changed.`, { cause: error });
  }
}

function readMembersRaw() {
  const stored = readJson(MEMBER_STORAGE_KEY);
  if (stored === null) return [];
  const members = Array.isArray(stored) ? stored : stored.members;
  if (!Array.isArray(members)) {
    throw new Error(`Saved member data in ${MEMBER_STORAGE_KEY} has an unsupported structure.`);
  }
  if (members.some((member) => !member || typeof member !== "object" || Array.isArray(member))) {
    throw new Error(`Saved member data in ${MEMBER_STORAGE_KEY} contains an unsupported record; no data was changed.`);
  }
  return members;
}

export function readMembers() {
  assertPermission("members:read");
  return filterByAccessScope(readMembersRaw());
}

export function readAttendanceMembers() {
  assertPermission("attendance:read");
  const context = getDataAccessContext();
  const members = filterByAccessScope(readMembersRaw());
  if (["observer", "vice_chairman"].includes(context.role) && context.mode !== "local-development") {
    return members.map((member) => ({
      recordId: member.recordId || member.memberRecordId || member.membershipId || member.memberId || "",
      membershipId: member.membershipId || member.memberId || member.recordId || "",
      fullName: member.fullName || member.name || "Unnamed member",
      membershipStatus: member.membershipStatus || member.status || ""
    }));
  }
  return members;
}

export function saveMembers(members) {
  assertPermission("members:write");
  const current = readMembersRaw();
  const context = getDataAccessContext();
  if (isRestrictedDataAccess()) {
    for (const member of members) assertPermission("members:write", member);
    const retained = current.filter((member) => !matchesAccessScope(member));
    const existing = readJson(MEMBER_STORAGE_KEY);
    const payload = Array.isArray(existing)
      ? [...retained, ...members]
      : { ...(existing && typeof existing === "object" ? existing : { version: 1 }), members: [...retained, ...members] };
    try {
      window.localStorage.setItem(MEMBER_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      throw new Error("Member records could not be saved to this browser.", { cause: error });
    }
    return;
  }
  if (context.mode !== "local-development") {
    throw new Error("Member records could not be saved because the access context is invalid.");
  }
  const existing = readJson(MEMBER_STORAGE_KEY);
  const payload = Array.isArray(existing)
    ? members
    : { ...(existing && typeof existing === "object" ? existing : { version: 1 }), members };
  try {
    window.localStorage.setItem(MEMBER_STORAGE_KEY, JSON.stringify(payload));
  } catch (error) {
    throw new Error("Member records could not be saved to this browser.", { cause: error });
  }
}

function readAttendanceStoreRaw() {
  const stored = readJson(ATTENDANCE_STORAGE_KEY);
  if (stored === null) return { version: 1, sessions: [], awayAttendance: [], auditTrail: [] };
  if (!stored || typeof stored !== "object" || Array.isArray(stored) || !Array.isArray(stored.sessions)) {
    throw new Error(`Saved attendance data in ${ATTENDANCE_STORAGE_KEY} has an unsupported structure.`);
  }
  if (stored.sessions.some((session) => !session || typeof session !== "object" || Array.isArray(session))) {
    throw new Error(`Saved attendance data in ${ATTENDANCE_STORAGE_KEY} contains an unsupported session; no data was changed.`);
  }
  return stored;
}

export function readAttendanceStore() {
  assertPermission("attendance:read");
  const store = readAttendanceStoreRaw();
  if (!isRestrictedDataAccess()) return store;
  const sessions = filterByAccessScope(store.sessions);
  const scopedSessionIds = new Set(sessions.map((session) => session.sessionId));
  return {
    ...store,
    sessions,
    currentSessionId: scopedSessionIds.has(store.currentSessionId) ? store.currentSessionId : "",
    auditTrail: (store.auditTrail || []).filter((entry) => scopedSessionIds.has(entry.sessionId))
  };
}

export function saveAttendanceStore(store) {
  if (!store || !Array.isArray(store.sessions)) {
    throw new Error("Attendance records were not saved because the session data is invalid.");
  }
  assertPermission("attendance:write");
  if (isRestrictedDataAccess()) {
    const original = readAttendanceStoreRaw();
    const incomingIds = new Set();
    for (const session of store.sessions) {
      assertPermission("attendance:write", session);
      if (!session.sessionId || incomingIds.has(session.sessionId)) {
        throw new Error("Attendance records were not saved because session IDs must be unique.");
      }
      incomingIds.add(session.sessionId);
      if (original.sessions.some((item) => item.sessionId === session.sessionId && !matchesAccessScope(item))) {
        throw new Error("Access denied: an attendance session belongs to another assignment.");
      }
    }
    const existingScoped = original.sessions.filter(matchesAccessScope);
    if (existingScoped.some((session) => !incomingIds.has(session.sessionId))) {
      throw new Error("Attendance history cannot be deleted from this role.");
    }
    const scopedIds = new Set(store.sessions.map((session) => session.sessionId));
    if ((store.auditTrail || []).some((entry) => !scopedIds.has(entry.sessionId))) {
      throw new Error("Access denied: audit entries must belong to the assigned congregation.");
    }
    if (store.currentSessionId && !scopedIds.has(store.currentSessionId)) {
      throw new Error("Access denied: the selected Shabbat session is outside the assigned congregation.");
    }
    const retainedSessions = original.sessions.filter((session) => !matchesAccessScope(session));
    const retainedAuditTrail = (original.auditTrail || []).filter((entry) =>
      !existingScoped.some((session) => session.sessionId === entry.sessionId));
    const currentSessionId = store.currentSessionId ||
      (original.sessions.some((session) => session.sessionId === original.currentSessionId && !matchesAccessScope(session))
        ? original.currentSessionId
        : "");
    const merged = {
      ...original,
      ...store,
      sessions: [...retainedSessions, ...store.sessions],
      currentSessionId,
      auditTrail: [...retainedAuditTrail, ...(store.auditTrail || [])]
    };
    try {
      window.localStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(merged));
    } catch (error) {
      throw new Error("Attendance records could not be saved to this browser.", { cause: error });
    }
    return;
  }
  try {
    window.localStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(store));
  } catch (error) {
    throw new Error("Attendance records could not be saved to this browser.", { cause: error });
  }
}

export function makeId(prefix) {
  const suffix = typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
  return `${prefix}-${suffix}`;
}

export function localDateTimeValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function todayValue() {
  return localDateTimeValue().slice(0, 10);
}

export function formatDate(value, options = { year: "numeric", month: "short", day: "numeric" }) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(undefined, options).format(date);
}

export function text(element, value) {
  if (element) element.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
}

export function escapeCsv(value) {
  let raw = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(raw)) raw = `'${raw}`;
  return `"${raw.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
