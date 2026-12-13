import { makeId, todayValue, formatDate, readAttendanceStore, saveAttendanceStore, text } from "./storage.js";

const byId = (id) => document.getElementById(id);
const ALLOWED_STATUSES = ["Present", "Absent", "Late", "Excused", "Not Marked"];
let selectedSessionId = "";
let memberProvider = () => [];
let changeListener = () => {};
let selectedMemberRecordId = "";
let activeRollCallFilter = "all";

function getSession(store = readAttendanceStore()) {
  return store.sessions.find((session) => session.sessionId === selectedSessionId) ||
    store.sessions.find((session) => session.sessionId === store.currentSessionId) ||
    [...store.sessions].reverse().find((session) => ["Open", "Completed"].includes(session.status)) ||
    [...store.sessions].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0] ||
    null;
}

function memberRecordId(member) {
  return member.recordId || member.memberRecordId || member.membershipId || member.memberId || "";
}

function memberDisplayName(member) {
  return member.fullName || member.name || "Unnamed member";
}

function membershipId(member) {
  return member.membershipId || member.memberId || member.recordId || "—";
}

function normalizedStatus(member) {
  if (member.dispute && !member.dispute.resolvedAt) return "Under Review";
  const status = member.rollCallStatus || member.status || "Not Marked";
  if (status === "Provisionally Present") return "Present";
  if (status === "Provisionally Absent") return "Absent";
  return ALLOWED_STATUSES.includes(status) ? status : "Not Marked";
}

function hasSessionEditable(session) {
  return Boolean(session && session.status !== "Submitted");
}

function setNotice(message, isError = false) {
  const target = byId("attendanceTestDataNotice");
  if (!target) return;
  target.textContent = message;
  target.classList.toggle("error", isError);
}

function writeSession(store, session, action, detail = {}) {
  const audit = {
    auditId: makeId("audit"),
    action,
    actor: "Local browser user",
    actorUid: null,
    at: new Date().toISOString(),
    ...detail
  };
  session.auditTrail = Array.isArray(session.auditTrail) ? session.auditTrail : [];
  session.auditTrail.push(audit);
  store.auditTrail = Array.isArray(store.auditTrail) ? store.auditTrail : [];
  store.auditTrail.push({ ...audit, sessionId: session.sessionId });
  session.updatedAt = audit.at;
  saveAttendanceStore(store);
  try {
    changeListener();
    renderAttendance();
  } catch (error) {
    console.error("Attendance was saved locally, but related views could not refresh:", error);
    setNotice(`Attendance was saved locally, but a related view failed to refresh: ${error.message || "Unknown error"}`, true);
  }
}

function sessionMembers(session) {
  return Array.isArray(session?.members) ? session.members : [];
}

function sessionGuests(session) {
  return Array.isArray(session?.guests) ? session.guests : [];
}

function ensureMemberSnapshots(store, session) {
  session.members = sessionMembers(session);
  const byId = new Set(session.members.map(memberRecordId));
  for (const member of memberProvider()) {
    const id = memberRecordId(member);
    if (!id || byId.has(id)) continue;
    session.members.push({
      recordId: id,
      membershipId: membershipId(member),
      fullName: memberDisplayName(member),
      phone: member.phone || "",
      alternativePhone: member.alternativePhone || "",
      membershipStatus: member.membershipStatus || member.status || "",
      status: "Present",
      rollCallStatus: "Present",
      arrivalTime: "",
      remarks: "",
      attendanceHistory: [],
      addedAt: new Date().toISOString()
    });
    byId.add(id);
  }
  store.currentSessionId = session.sessionId;
}

function counts(session) {
  const members = sessionMembers(session);
  const guests = sessionGuests(session);
  const states = members.map(normalizedStatus);
  const present = states.filter((status) => status === "Present" || status === "Late").length;
  const absent = states.filter((status) => status === "Absent").length;
  const unmarked = states.filter((status) => status === "Not Marked" || status === "Under Review").length;
  const guestPresent = guests.filter((guest) => ["Present", "Late"].includes(guest.status || "Present")).length;
  const guestAbsent = guests.filter((guest) => guest.status === "Absent").length;
  return {
    members: members.length,
    present,
    absent,
    unmarked,
    review: states.filter((status) => status === "Under Review").length,
    guests: guests.length,
    guestPresent,
    guestAbsent,
    overallRate: members.length + guests.length
      ? Math.round(((present + guestPresent) / (members.length + guests.length)) * 100)
      : 0
  };
}

function updateOverview(session) {
  const allMembers = memberProvider();
  const store = readAttendanceStore();
  const currentCounts = session ? counts(session) : {
    members: allMembers.length, present: 0, absent: 0, unmarked: allMembers.length,
    review: 0, guests: 0, guestPresent: 0, guestAbsent: 0, overallRate: 0
  };
  text(byId("attendanceRegisteredCount"), allMembers.length);
  text(byId("attendancePresentCount"), currentCounts.present);
  text(byId("attendanceAbsentCount"), currentCounts.absent);
  text(byId("attendanceGuestCount"), currentCounts.guestPresent);
  text(byId("attendanceOverallPercent"), `${currentCounts.overallRate}%`);
  text(byId("attendanceUnmarkedCount"), currentCounts.unmarked);
  text(byId("attendancePresentPercent"), `${allMembers.length ? Math.round(currentCounts.present / allMembers.length * 100) : 0}% of registered members`);
  text(byId("attendanceAbsentPercent"), `${allMembers.length ? Math.round(currentCounts.absent / allMembers.length * 100) : 0}% of registered members`);
  text(byId("attendanceGuestPercent"), `${allMembers.length ? Math.round(currentCounts.guestPresent / allMembers.length * 100) : 0}% of registered members`);
  text(byId("attendanceUnmarkedPercent"), currentCounts.review ? `${currentCounts.review} under review` : "Attendance not yet accounted for");
  const period = byId("attendanceOverviewPeriod")?.value || "30";
  const cutoff = period === "all" ? 0 : Date.now() - Number(period) * 24 * 60 * 60 * 1000;
  const sessions = store.sessions.filter((item) => {
    const time = new Date(item.date || "").getTime();
    return Number.isFinite(time) && time >= cutoff;
  });
  const registrations = allMembers.filter((member) => {
    const time = new Date(member.registeredAt || member.dateJoined || "").getTime();
    return Number.isFinite(time) && time >= cutoff;
  }).length;
  const trends = {
    Registered: registrations,
    Present: sessions.reduce((sum, item) => sum + counts(item).present, 0),
    Absent: sessions.reduce((sum, item) => sum + counts(item).absent, 0),
    Guests: sessions.reduce((sum, item) => sum + counts(item).guestPresent, 0),
    Overall: sessions.reduce((sum, item) => sum + counts(item).present + counts(item).guestPresent, 0),
    Unmarked: sessions.reduce((sum, item) => sum + counts(item).unmarked, 0)
  };
  const maxTrend = Math.max(1, ...Object.values(trends));
  for (const [name, value] of Object.entries(trends)) {
    const chart = byId(`attendanceOverviewChart${name}`);
    if (chart) {
      chart.replaceChildren();
      const bar = document.createElement("span");
      bar.className = "attendance-overview-bar";
      bar.style.width = `${value ? Math.max(2, value / maxTrend * 100) : 0}%`;
      chart.append(bar);
      chart.setAttribute("aria-label", `${value} record instance${value === 1 ? "" : "s"} in the selected period`);
    }
  }
}

function updateSessionDetails(session) {
  text(byId("attendanceSessionId"), session?.sessionId || "No session selected");
  text(byId("attendanceSessionDate"), session ? formatDate(session.date) : "—");
  text(byId("attendanceSessionCongregation"), session?.congregation || "User-entered local record");
  text(byId("attendanceSessionOpened"), session?.openedAt ? new Date(session.openedAt).toLocaleString() : "—");
  text(byId("attendanceSessionClosed"), session?.closedAt ? new Date(session.closedAt).toLocaleString() : "—");
  text(byId("attendanceRecordedBy"), session?.recordedBy || "Local browser user");
  text(byId("attendanceSessionStatus"), session?.status || "Awaiting session");
  text(byId("rollCallDate"), session ? formatDate(session.date) : "No session date");
  text(byId("rollCallStatus"), session?.status || "No session open");
  text(byId("rollCallScope"), session?.congregation || "Local records are unassigned and unverified.");
  const openButton = byId("openAttendanceSessionButton");
  const continueButton = byId("continueAttendanceSessionButton");
  const completeButton = byId("completeAttendanceSessionButton");
  const submitButton = byId("submitAttendanceSessionButton");
  const isEditable = hasSessionEditable(session);
  const hasOpenSession = Boolean(session && ["Open", "Completed"].includes(session.status));
  if (openButton) openButton.disabled = hasOpenSession;
  if (continueButton) continueButton.disabled = !hasOpenSession;
  if (completeButton) completeButton.disabled = !session || session.status !== "Open";
  if (submitButton) submitButton.disabled = !session || session.status !== "Completed";
  for (const control of document.querySelectorAll(".attendance-session-date-picker input")) control.disabled = hasOpenSession;
  text(byId("attendanceMemberPaginationSummary"), `${sessionMembers(session).length} members`);
  byId("attendanceTestDataNotice")?.classList.remove("hidden");
  text(byId("attendanceScopeText"), "Local browser test data only. Congregation assignments are not verified.");
  text(byId("rollCallDataNotice"), isEditable ? "Local Storage only. Changes stay in this browser and are not sent to Firebase." : "This submitted session is read-only.");
}

function makeMemberTableRow(member, index, session) {
  const row = document.createElement("tr");
  const status = normalizedStatus(member);
  const editable = hasSessionEditable(session);
  const cells = [String(index + 1), membershipId(member), memberDisplayName(member)];
  for (const value of cells) {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.append(cell);
  }
  const statusCell = document.createElement("td");
  const select = document.createElement("select");
  select.setAttribute("aria-label", `Attendance for ${memberDisplayName(member)}`);
  for (const optionValue of ALLOWED_STATUSES) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = optionValue;
    option.selected = status === optionValue;
    select.append(option);
  }
  select.disabled = !editable || status === "Under Review";
  select.addEventListener("change", () => updateMemberStatus(memberRecordId(member), select.value));
  statusCell.append(select);
  row.append(statusCell);

  const arrivalCell = document.createElement("td");
  const arrival = document.createElement("input");
  arrival.type = "time";
  arrival.value = member.arrivalTime || "";
  arrival.disabled = !editable;
  arrival.setAttribute("aria-label", `Arrival time for ${memberDisplayName(member)}`);
  arrival.addEventListener("change", () => updateMemberField(memberRecordId(member), "arrivalTime", arrival.value));
  arrivalCell.append(arrival);
  row.append(arrivalCell);

  const remarksCell = document.createElement("td");
  const remarks = document.createElement("input");
  remarks.type = "text";
  remarks.maxLength = 250;
  remarks.value = member.remarks || "";
  remarks.disabled = !editable;
  remarks.setAttribute("aria-label", `Remarks for ${memberDisplayName(member)}`);
  remarks.addEventListener("change", () => updateMemberField(memberRecordId(member), "remarks", remarks.value));
  remarksCell.append(remarks);
  row.append(remarksCell);

  const actions = document.createElement("td");
  const details = document.createElement("button");
  details.type = "button";
  details.className = "secondary-button";
  details.textContent = "History";
  details.addEventListener("click", () => showMemberHistory(memberRecordId(member)));
  actions.append(details);
  row.append(actions);
  return row;
}

function getDisplayedMembers(session) {
  const members = session ? sessionMembers(session) : memberProvider().map((member) => ({
    ...member,
    status: "Not Marked",
    rollCallStatus: "Not Marked"
  }));
  const query = String(byId("attendanceMemberSearch")?.value || "").trim().toLowerCase();
  const filter = byId("attendanceMemberStatusFilter")?.value || "all";
  return members.filter((member) => {
    const status = normalizedStatus(member);
    const matchesSearch = !query || [memberDisplayName(member), membershipId(member), member.phone]
      .some((value) => String(value || "").toLowerCase().includes(query));
    return matchesSearch && (filter === "all" || status === filter);
  });
}

function renderMemberTable(session) {
  const body = byId("attendanceMemberRows");
  if (!body) return;
  const members = getDisplayedMembers(session);
  body.replaceChildren();
  members.forEach((member, index) => body.append(makeMemberTableRow(member, index, session)));
  if (members.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.textContent = "No matching member records are available.";
    row.append(cell);
    body.append(row);
  }
  text(byId("attendanceMemberPaginationSummary"), `${members.length} of ${sessionMembers(session).length || memberProvider().length} members`);
}

function renderGuestTable(session) {
  const body = byId("attendanceGuestRows");
  if (!body) return;
  const guests = sessionGuests(session);
  body.replaceChildren();
  guests.forEach((guest, index) => {
    const row = document.createElement("tr");
    [String(index + 1), guest.fullName, guest.phone, guest.invitedBy || "—", guest.firstTimeVisiting ? "Yes" : "No", guest.status || "Present", guest.memberMatchResult || "Not matched", guest.remarks || "—"]
      .forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value || "—";
        row.append(cell);
      });
    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "secondary-button";
    removeButton.textContent = "Remove";
    removeButton.disabled = !hasSessionEditable(session);
    removeButton.addEventListener("click", () => {
      if (!window.confirm(`Remove guest ${guest.fullName || ""} from this local session?`)) return;
      const store = readAttendanceStore();
      const current = store.sessions.find((item) => item.sessionId === session.sessionId);
      if (!current) return;
      current.guests = sessionGuests(current).filter((item) => item.guestId !== guest.guestId);
      writeSession(store, current, "guest_removed", { guestId: guest.guestId });
    });
    actionCell.append(removeButton);
    row.append(actionCell);
    body.append(row);
  });
  if (guests.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 9;
    cell.textContent = "No guests have been recorded for this session.";
    row.append(cell);
    body.append(row);
  }
  text(byId("attendanceGuestCountLabel"), `${guests.length} guest record${guests.length === 1 ? "" : "s"}`);
  const guestButton = byId("addAttendanceGuestButton");
  if (guestButton) guestButton.disabled = !hasSessionEditable(session);
  const openSessionButton = byId("attendanceGuestOpenSessionButton");
  if (openSessionButton) openSessionButton.classList.toggle("hidden", Boolean(session && hasSessionEditable(session)));
}

function renderRollCall(session) {
  const list = byId("rollCallMemberList");
  if (!list) return;
  const members = sessionMembers(session);
  const query = String(byId("rollCallSearch")?.value || "").trim().toLowerCase();
  const filtered = members.filter((member) => {
    const status = normalizedStatus(member);
    const matchesQuery = !query || [memberDisplayName(member), member.phone, membershipId(member)]
      .some((value) => String(value || "").toLowerCase().includes(query));
    return matchesQuery && (activeRollCallFilter === "all" || status === activeRollCallFilter);
  });
  list.replaceChildren();
  filtered.forEach((member) => {
    const status = normalizedStatus(member);
    const card = document.createElement("article");
    card.className = "roll-call-member-card";
    card.setAttribute("role", "listitem");
    const info = document.createElement("div");
    info.className = "roll-call-member-info";
    const name = document.createElement("strong");
    name.textContent = memberDisplayName(member);
    const contact = document.createElement("small");
    contact.textContent = `${membershipId(member)} · ${member.phone || "No phone recorded"}`;
    info.append(name, contact);
    const state = document.createElement("span");
    state.className = `roll-call-status roll-call-status-${status.toLowerCase().replace(/\s+/g, "-")}`;
    state.textContent = status;
    const controls = document.createElement("div");
    controls.className = "roll-call-member-actions";
    for (const nextStatus of ["Present", "Absent"]) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      const icon = nextStatus === "Present" ? "✓" : "✕";
      toggle.textContent = icon;
      toggle.title = nextStatus;
      toggle.setAttribute("aria-label", `${nextStatus} — ${memberDisplayName(member)}`);
      toggle.className = nextStatus === "Present" ? "roll-call-present-toggle" : "roll-call-absent-toggle";
      toggle.setAttribute("aria-pressed", String(status === nextStatus));
      toggle.disabled = !hasSessionEditable(session) || status === "Under Review";
      toggle.addEventListener("click", () => {
        const toggledStatus = status === nextStatus
          ? (nextStatus === "Present" ? "Absent" : "Present")
          : nextStatus;
        updateMemberStatus(memberRecordId(member), toggledStatus);
      });
      controls.append(toggle);
    }
    const details = document.createElement("button");
    details.type = "button";
    details.className = "roll-call-member-details-button";
    details.textContent = "Details";
    details.addEventListener("click", () => showMemberDetails(memberRecordId(member)));
    controls.append(details);
    card.append(info, state, controls);
    list.append(card);
  });
  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No members match this filter.";
    list.append(empty);
  }
  const tally = counts(session);
  text(byId("rollCallProvisionalCount"), tally.present);
  text(byId("rollCallAbsentCount"), tally.absent);
  text(byId("rollCallReviewCount"), tally.review);
  text(byId("rollCallTotalCount"), tally.members);
  text(byId("rollCallFilterAll"), tally.members);
  text(byId("rollCallFilterPresent"), tally.present);
  text(byId("rollCallFilterAbsent"), tally.absent);
  text(byId("rollCallFilterReview"), tally.review);
}

function updateMemberStatus(recordId, status) {
  if (!ALLOWED_STATUSES.includes(status)) return;
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || !hasSessionEditable(session)) {
    setNotice("Open or continue a session before changing attendance.", true);
    return;
  }
  const member = sessionMembers(session).find((item) => memberRecordId(item) === recordId);
  if (!member) return;
  if (member.dispute && !member.dispute.resolvedAt) {
    setNotice("Resolve the explicit attendance dispute before changing this member's status.", true);
    return;
  }
  const previous = normalizedStatus(member);
  member.status = status;
  member.rollCallStatus = status;
  member.attendanceHistory = Array.isArray(member.attendanceHistory) ? member.attendanceHistory : [];
  member.attendanceHistory.push({ status, previousStatus: previous, at: new Date().toISOString(), actor: "Local browser user" });
  writeSession(store, session, "attendance_status_changed", { memberId: recordId, previousStatus: previous, status });
  setNotice(`Attendance saved locally as ${status}.`);
}

function updateMemberField(recordId, field, value) {
  if (!["arrivalTime", "remarks"].includes(field)) return;
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || !hasSessionEditable(session)) return;
  const member = sessionMembers(session).find((item) => memberRecordId(item) === recordId);
  if (!member) return;
  member[field] = value;
  writeSession(store, session, `attendance_${field}_updated`, { memberId: recordId });
}

function showMemberDetails(recordId) {
  selectedMemberRecordId = recordId;
  const member = sessionMembers(getSession()).find((item) => memberRecordId(item) === recordId);
  if (!member) return;
  const container = byId("rollCallDetailsContent");
  if (!container) return;
  container.replaceChildren();
  const fields = [
    ["Name", memberDisplayName(member)],
    ["Membership ID", membershipId(member)],
    ["Phone", member.phone || "Not recorded"],
    ["Alternative phone", member.alternativePhone || "Not recorded"],
    ["Status", normalizedStatus(member)],
    ["Arrival time", member.arrivalTime || "Not recorded"],
    ["Remarks", member.remarks || "—"]
  ];
  const definition = document.createElement("dl");
  for (const [label, value] of fields) {
    const item = document.createElement("div");
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    item.append(term, description);
    definition.append(item);
  }
  container.append(definition);
  const dispute = document.createElement("div");
  dispute.className = "roll-call-dispute-summary";
  if (member.dispute && !member.dispute.resolvedAt) {
    const explanation = document.createElement("p");
    explanation.textContent = `Under review: ${member.dispute.reason || "No reason recorded"}`;
    dispute.append(explanation);
    const resolve = document.createElement("button");
    resolve.type = "button";
    resolve.className = "secondary-button";
    resolve.textContent = "Resolve dispute";
    resolve.disabled = !hasSessionEditable(getSession());
    resolve.addEventListener("click", () => resolveMemberDispute(recordId));
    dispute.append(resolve);
  } else {
    const raise = document.createElement("button");
    raise.type = "button";
    raise.className = "secondary-button";
    raise.textContent = "Raise attendance dispute";
    raise.disabled = !hasSessionEditable(getSession());
    raise.addEventListener("click", () => raiseMemberDispute(recordId));
    dispute.append(raise);
  }
  container.append(dispute);
  byId("rollCallMemberDetails")?.classList.add("is-open");
}

function raiseMemberDispute(recordId) {
  const reason = window.prompt("Describe the attendance discrepancy. Under Review is set only when a reason is entered.");
  if (!reason?.trim()) return;
  const responsiblePerson = window.prompt("Enter the name of the responsible person for this dispute:");
  if (!responsiblePerson?.trim()) return;
  const store = readAttendanceStore();
  const session = getSession(store);
  const member = sessionMembers(session).find((item) => memberRecordId(item) === recordId);
  if (!member || !hasSessionEditable(session)) return;
  const previousStatus = normalizedStatus(member);
  member.dispute = {
    memberId: recordId,
    sessionId: session.sessionId,
    reason: reason.trim().slice(0, 500),
    raisedAt: new Date().toISOString(),
    raisedBy: responsiblePerson.trim().slice(0, 120),
    resolvedAt: null
  };
  member.statusBeforeDispute = previousStatus;
  member.rollCallStatus = "Under Review";
  writeSession(store, session, "attendance_dispute_raised", { memberId: recordId, reason: member.dispute.reason });
  showMemberDetails(recordId);
}

function resolveMemberDispute(recordId) {
  const store = readAttendanceStore();
  const session = getSession(store);
  const member = sessionMembers(session).find((item) => memberRecordId(item) === recordId);
  if (!member?.dispute || member.dispute.resolvedAt || !hasSessionEditable(session)) return;
  const nextStatus = window.prompt("Resolve as Present, Absent, Late, Excused, or Not Marked:", member.statusBeforeDispute || "Present");
  if (!nextStatus || !ALLOWED_STATUSES.includes(nextStatus)) return;
  const resolvedBy = window.prompt("Enter the name of the person resolving this dispute:");
  if (!resolvedBy?.trim()) return;
  member.dispute.resolvedAt = new Date().toISOString();
  member.dispute.resolvedBy = resolvedBy.trim().slice(0, 120);
  member.status = nextStatus;
  member.rollCallStatus = nextStatus;
  member.attendanceHistory = Array.isArray(member.attendanceHistory) ? member.attendanceHistory : [];
  member.attendanceHistory.push({ status: nextStatus, at: member.dispute.resolvedAt, actor: "Local browser user", resolution: true });
  writeSession(store, session, "attendance_dispute_resolved", { memberId: recordId, status: nextStatus });
  showMemberDetails(recordId);
}

function showMemberHistory(recordId) {
  const session = getSession();
  const member = sessionMembers(session).find((item) => memberRecordId(item) === recordId);
  if (!member) return;
  const history = [];
  for (const item of readAttendanceStore().sessions) {
    const entry = sessionMembers(item).find((candidate) => memberRecordId(candidate) === recordId);
    if (entry) history.push({ date: item.date, status: normalizedStatus(entry), sessionId: item.sessionId });
  }
  const dialog = byId("attendanceHistoryDialog");
  const content = byId("attendanceHistoryDialogContent");
  if (!dialog || !content) return;
  content.replaceChildren();
  const heading = document.createElement("p");
  heading.textContent = `${memberDisplayName(member)} · ${membershipId(member)}`;
  const table = document.createElement("table");
  for (const [date, status, id] of [["Shabbat date", "Status", "Session"], ...history.map((item) => [formatDate(item.date), item.status, item.sessionId])]) {
    const row = document.createElement("tr");
    for (const value of [date, status, id]) {
      const cell = document.createElement(date === "Shabbat date" ? "th" : "td");
      cell.textContent = value;
      row.append(cell);
    }
    table.append(row);
  }
  content.append(heading, table);
  byId("attendanceHistoryDialogTitle").textContent = "Member Attendance History";
  dialog.showModal();
}

function renderSessionHistory() {
  const store = readAttendanceStore();
  const dialog = byId("attendanceSessionsDialog");
  const content = byId("attendanceSessionsDialogContent");
  if (!dialog || !content) return;
  content.replaceChildren();
  const sessions = [...store.sessions].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  if (!sessions.length) {
    content.textContent = "No saved sessions.";
  } else {
    const table = document.createElement("table");
    const header = document.createElement("tr");
    for (const label of ["Date", "Status", "Members", "Guests", "Action"]) {
      const cell = document.createElement("th");
      cell.textContent = label;
      header.append(cell);
    }
    table.append(header);
    for (const session of sessions) {
      const row = document.createElement("tr");
      for (const value of [formatDate(session.date), session.status || "Open", sessionMembers(session).length, sessionGuests(session).length]) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.append(cell);
      }
      const actionCell = document.createElement("td");
      const select = document.createElement("button");
      select.type = "button";
      select.textContent = "View";
      select.addEventListener("click", () => {
        selectedSessionId = session.sessionId;
        dialog.close();
        renderAttendance();
      });
      actionCell.append(select);
      row.append(actionCell);
      table.append(row);
    }
    content.append(table);
  }
  dialog.showModal();
}

function renderAttendance() {
  const store = readAttendanceStore();
  const session = getSession(store);
  selectedSessionId = session?.sessionId || "";
  updateSessionDetails(session);
  updateOverview(session);
  renderMemberTable(session);
  renderGuestTable(session);
  renderRollCall(session);
}

function openSession() {
  const store = readAttendanceStore();
  const unsettled = store.sessions.find((session) => ["Open", "Completed"].includes(session.status));
  if (unsettled) {
    setNotice("Submit the current session before opening another one.", true);
    return;
  }
  const date = byId("attendanceNewSessionDate")?.value || todayValue();
  if (store.sessions.some((session) => session.date === date)) {
    setNotice("A session already exists for that date. Select it from session history instead.", true);
    return;
  }
  const now = new Date().toISOString();
  const session = {
    sessionId: makeId("session"),
    date,
    congregation: "User-entered local records; assignment unverified",
    governorAreaId: null,
    congregationId: null,
    openedAt: now,
    closedAt: null,
    status: "Open",
    recordedBy: "Local browser user",
    recordedByUid: null,
    members: [],
    guests: [],
    auditTrail: []
  };
  ensureMemberSnapshots(store, session);
  store.sessions.push(session);
  store.currentSessionId = session.sessionId;
  selectedSessionId = session.sessionId;
  writeSession(store, session, "session_opened", { date });
  setNotice("New session opened. Members start as Present; all changes remain in this browser.");
}

function completeSession() {
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || session.status !== "Open") return;
  session.status = "Completed";
  session.closedAt = new Date().toISOString();
  writeSession(store, session, "session_completed");
  setNotice("Session marked completed. Review it and use Close and Submit to lock it.");
}

function submitSession() {
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || session.status !== "Completed") return;
  if (!window.confirm("Close and submit this local session? Submitted sessions cannot be edited.")) return;
  session.status = "Submitted";
  session.submittedAt = new Date().toISOString();
  session.submittedBy = "Local browser user";
  session.closedAt = session.closedAt || session.submittedAt;
  store.currentSessionId = "";
  writeSession(store, session, "session_submitted");
  setNotice("Session submitted and locked in this browser. No data was sent to Firebase.");
}

function continueSession() {
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || !["Open", "Completed"].includes(session.status)) return;
  if (session.status === "Completed") {
    session.status = "Open";
    session.closedAt = null;
    writeSession(store, session, "session_reopened");
    return;
  }
  selectedSessionId = session.sessionId;
  renderAttendance();
}

function markAllPresent() {
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || !hasSessionEditable(session)) return;
  for (const member of sessionMembers(session)) {
    if (member.dispute && !member.dispute.resolvedAt) continue;
    member.status = "Present";
    member.rollCallStatus = "Present";
  }
  writeSession(store, session, "all_members_marked_present");
}

function openOverviewDetails(metric) {
  const session = getSession();
  const dialog = byId("attendanceOverviewDetailDialog");
  const content = byId("attendanceOverviewDetailContent");
  if (!dialog || !content) return;
  const titleMap = {
    registered: "Registered member records",
    present: "Members present",
    absent: "Members absent",
    guests: "Guests present",
    overall: "Session attendance detail",
    unmarked: "Members not yet accounted for"
  };
  text(byId("attendanceOverviewDetailTitle"), titleMap[metric] || "Attendance details");
  text(byId("attendanceOverviewDetailDescription"), session ? `${formatDate(session.date)} · ${session.status}` : "No Shabbat session has been recorded.");
  const sessionSelect = byId("attendanceOverviewSessionSelect");
  if (sessionSelect) {
    sessionSelect.replaceChildren();
    for (const item of readAttendanceStore().sessions) {
      const option = document.createElement("option");
      option.value = item.sessionId;
      option.textContent = `${formatDate(item.date)} · ${item.status || "Open"}`;
      option.selected = item.sessionId === session?.sessionId;
      sessionSelect.append(option);
    }
    sessionSelect.onchange = () => {
      selectedSessionId = sessionSelect.value;
      renderAttendance();
      openOverviewDetails(metric);
    };
  }
  const selected = session ? sessionMembers(session) : [];
  let rows = [];
  if (metric === "registered") rows = memberProvider().map((member) => [membershipId(member), memberDisplayName(member), memberStatus(member)]);
  else if (metric === "guests") rows = sessionGuests(session).filter((guest) => ["Present", "Late"].includes(guest.status || "Present")).map((guest) => [guest.fullName, guest.phone, guest.status || "Present"]);
  else rows = selected.filter((member) => {
    const status = normalizedStatus(member);
    return metric === "overall" ? ["Present", "Late"].includes(status) : metric === "unmarked" ? ["Not Marked", "Under Review"].includes(status) : metric === "present" ? ["Present", "Late"].includes(status) : status.toLowerCase() === metric;
  }).map((member) => [membershipId(member), memberDisplayName(member), normalizedStatus(member)]);
  content.replaceChildren();
  const table = document.createElement("table");
  const head = document.createElement("tr");
  for (const label of ["Record", "Name", "Status"]) {
    const cell = document.createElement("th");
    cell.textContent = label;
    head.append(cell);
  }
  table.append(head);
  for (const values of rows) {
    const row = document.createElement("tr");
    values.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value || "—";
      row.append(cell);
    });
    table.append(row);
  }
  content.append(table);
  dialog.showModal();
}

function initializeTabs() {
  const tabs = [...document.querySelectorAll("[data-attendance-tab]")];
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const candidate of tabs) {
        const active = candidate === tab;
        candidate.classList.toggle("is-active", active);
        candidate.setAttribute("aria-selected", String(active));
        candidate.tabIndex = active ? 0 : -1;
      }
      for (const panel of document.querySelectorAll("[data-attendance-panel]")) {
        const active = panel.dataset.attendancePanel === tab.dataset.attendanceTab;
        panel.classList.toggle("hidden", !active);
        panel.setAttribute("aria-hidden", String(!active));
      }
    });
  }
}

export function initializeAttendance(getCurrentMembers, onChange = () => {}) {
  memberProvider = getCurrentMembers;
  changeListener = onChange;
  const wrapper = byId("chairmanAttendanceView");
  wrapper?.classList.remove("hidden");
  byId("genericAttendanceFallback")?.classList.add("hidden");
  byId("attendanceUnavailableNotice")?.classList.add("hidden");
  byId("attendanceDevelopmentContent")?.classList.remove("hidden");
  byId("attendanceNewSessionDate")?.setAttribute("value", todayValue());

  initializeTabs();
  byId("openAttendanceSessionButton")?.addEventListener("click", openSession);
  byId("continueAttendanceSessionButton")?.addEventListener("click", continueSession);
  byId("completeAttendanceSessionButton")?.addEventListener("click", completeSession);
  byId("submitAttendanceSessionButton")?.addEventListener("click", submitSession);
  byId("markAllMembersPresentButton")?.addEventListener("click", markAllPresent);
  byId("saveAttendanceButton")?.addEventListener("click", () => {
    const store = readAttendanceStore();
    const session = getSession(store);
    if (session && hasSessionEditable(session)) writeSession(store, session, "attendance_saved");
  });
  byId("attendanceMemberSearch")?.addEventListener("input", () => renderMemberTable(getSession()));
  byId("attendanceMemberStatusFilter")?.addEventListener("change", () => renderMemberTable(getSession()));
  byId("attendanceOverviewPeriod")?.addEventListener("change", () => renderAttendance());
  byId("rollCallSearch")?.addEventListener("input", () => renderRollCall(getSession()));
  document.querySelectorAll("[data-roll-call-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeRollCallFilter = button.dataset.rollCallFilter;
      document.querySelectorAll("[data-roll-call-filter]").forEach((candidate) => {
        candidate.classList.toggle("is-active", candidate === button);
        candidate.setAttribute("aria-pressed", String(candidate === button));
      });
      renderRollCall(getSession());
    });
  });
  byId("viewAttendanceSessionsButton")?.addEventListener("click", renderSessionHistory);
  byId("printAttendanceRegisterButton")?.addEventListener("click", () => window.print());
  byId("rollCallCloseDetails")?.addEventListener("click", () => byId("rollCallMemberDetails")?.classList.remove("is-open"));
  document.querySelectorAll("[data-overview-metric]").forEach((button) => {
    button.addEventListener("click", () => openOverviewDetails(button.dataset.overviewMetric));
  });
  byId("attendanceGuestOpenSessionButton")?.addEventListener("click", () => {
    byId("attendanceGuestDialog")?.close();
    openSession();
  });
  renderAttendance();
  window.addEventListener("storage", (event) => {
    if (event.key === "churchSystemLocalTestAttendance.v1") renderAttendance();
  });
  return { render: renderAttendance, getSession: () => getSession() };
}

export function addGuestToSession(guest) {
  const store = readAttendanceStore();
  const session = getSession(store);
  if (!session || !hasSessionEditable(session)) {
    throw new Error("Open a Shabbat session before adding a guest.");
  }
  session.guests = sessionGuests(session);
  const duplicate = session.guests.some((item) =>
    String(item.fullName || "").trim().toLowerCase() === guest.fullName.trim().toLowerCase() &&
    String(item.phone || "").replace(/\D/g, "") === guest.phone.replace(/\D/g, "")
  );
  if (duplicate) throw new Error("A guest with the same name and phone number is already recorded in this session.");
  session.guests.push(guest);
  writeSession(store, session, "guest_registered", { guestId: guest.guestId });
}

export function getCurrentAttendanceSession() {
  return getSession();
}

export function syncNewMembersToOpenSession() {
  const store = readAttendanceStore();
  const session = store.sessions.find((item) => item.status === "Open");
  if (!session) return;
  const before = sessionMembers(session).length;
  ensureMemberSnapshots(store, session);
  if (sessionMembers(session).length === before) return;
  writeSession(store, session, "new_members_added_to_open_session");
}
