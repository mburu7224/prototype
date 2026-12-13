import { formatDate, readMembers, readAttendanceStore, downloadCsv, text } from "./storage.js";

const byId = (id) => document.getElementById(id);
let latestChairmanRows = [];
let latestAttendanceRows = [];

function memberStatus(member) {
  return member.membershipStatus || member.status || "Unspecified";
}

function sessionMembers(session) {
  return Array.isArray(session.members) ? session.members : [];
}

function sessionGuests(session) {
  return Array.isArray(session.guests) ? session.guests : [];
}

function statusOf(member) {
  if (member.dispute && !member.dispute.resolvedAt) return "Under Review";
  const status = member.rollCallStatus || member.status || "Not Marked";
  if (status === "Provisionally Present") return "Present";
  if (status === "Provisionally Absent") return "Absent";
  return status;
}

function getChairmanDateRange() {
  const period = byId("chairmanReportPeriod")?.value || "this-year";
  const now = new Date();
  let start;
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (period === "this-month") start = new Date(now.getFullYear(), now.getMonth(), 1);
  else if (period === "last-month") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (period === "last-year") {
    start = new Date(now.getFullYear() - 1, 0, 1);
    end = new Date(now.getFullYear(), 0, 1);
  } else if (period === "custom") {
    const startValue = byId("chairmanReportStartDate")?.value;
    const endValue = byId("chairmanReportEndDate")?.value;
    if (!startValue || !endValue || startValue > endValue) return { error: "Select a valid custom date range." };
    start = new Date(`${startValue}T00:00:00`);
    end = new Date(`${endValue}T23:59:59`);
  } else start = new Date(now.getFullYear(), 0, 1);
  return { start, end, label: byId("chairmanReportPeriod")?.selectedOptions[0]?.textContent || "This Year" };
}

function withinRange(value, range) {
  const time = new Date(value || "").getTime();
  return Number.isFinite(time) && time >= range.start.getTime() && time <= range.end.getTime();
}

function setTableRows(tbody, rows, emptyMessage, columns = 2) {
  if (!tbody) return;
  tbody.replaceChildren();
  if (rows.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columns;
    cell.textContent = emptyMessage;
    row.append(cell);
    tbody.append(row);
    return;
  }
  for (const values of rows) {
    const row = document.createElement("tr");
    values.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
      row.append(cell);
    });
    tbody.append(row);
  }
}

function addBars(target, values, label) {
  if (!target) return;
  target.replaceChildren();
  if (values.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No saved records in this period.";
    target.append(empty);
    return;
  }
  const max = Math.max(1, ...values.map((entry) => entry.value));
  const list = document.createElement("div");
  list.className = "local-report-bars";
  for (const item of values) {
    const row = document.createElement("div");
    row.className = "local-report-bar-row";
    const title = document.createElement("span");
    title.textContent = item.label;
    const track = document.createElement("span");
    track.className = "local-report-bar-track";
    const bar = document.createElement("span");
    bar.style.width = `${Math.max(1, item.value / max * 100)}%`;
    track.append(bar);
    const value = document.createElement("strong");
    value.textContent = String(item.value);
    row.append(title, track, value);
    list.append(row);
  }
  list.setAttribute("aria-label", label);
  target.append(list);
}

function renderMembershipCharts(members, range) {
  const byMonth = new Map();
  for (const member of members) {
    const date = new Date(member.registeredAt || member.dateJoined || "");
    if (!Number.isFinite(date.getTime()) || !withinRange(date, range)) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    byMonth.set(key, (byMonth.get(key) || 0) + 1);
  }
  addBars(byId("chairmanMembershipGrowthChart"), [...byMonth.entries()].sort().map(([label, value]) => ({ label, value })), "Member registrations by month");
  const active = members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
  const inactive = members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
  addBars(byId("chairmanMemberStatusChart"), [{ label: "Active", value: active }, { label: "Inactive", value: inactive }].filter((entry) => entry.value > 0), "Active and inactive members");
}

function renderChairmanReport() {
  const members = readMembers();
  const range = getChairmanDateRange();
  const message = byId("chairmanReportFilterMessage");
  if (range.error) {
    text(message, range.error);
    message?.classList.remove("hidden");
    return;
  }
  message?.classList.add("hidden");
  const inRange = members.filter((member) => withinRange(member.registeredAt || member.dateJoined, range));
  const active = members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
  const inactive = members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
  text(byId("chairmanReportTotalMembers"), members.length);
  text(byId("chairmanReportActiveMembers"), active);
  text(byId("chairmanReportInactiveMembers"), inactive);
  text(byId("chairmanReportNewRegistrations"), inRange.length);
  text(byId("chairmanGrowthPeriodLabel"), range.label);
  text(byId("chairmanReportsScope"), "Local browser records only. Congregation assignments are not verified.");
  text(byId("chairmanReportsDataNotice"), "These figures use only browser-local member and attendance records. They are not live or verified congregation reports.");
  renderMembershipCharts(members, range);

  const category = byId("chairmanReportCategory")?.value || "membership-register";
  const categoryTitle = byId("chairmanReportCategory")?.selectedOptions[0]?.textContent || category;
  const rows = [];
  const memberRows = inRange;
  const sessions = readAttendanceStore().sessions.filter((session) => withinRange(session.date, range));
  if (category === "membership-register") {
    rows.push(["Membership ID", "Full Name", "Gender", "Phone", "Status", "Occupation", "Date Joined"]);
    for (const member of members) rows.push([member.membershipId || member.memberId || member.recordId, member.fullName || member.name, member.gender, member.phone, memberStatus(member), member.occupation, member.dateJoined]);
  } else if (category === "new-registrations") {
    rows.push(["Membership ID", "Full Name", "Phone", "Date Joined"]);
    for (const member of memberRows) rows.push([member.membershipId || member.memberId || member.recordId, member.fullName || member.name, member.phone, member.dateJoined]);
  } else if (category === "member-status") {
    rows.push(["Status", "Count"], ["Active", active], ["Inactive", inactive], ["Other / unspecified", members.length - active - inactive]);
  } else if (category === "occupation") {
    rows.push(["Occupation", "Count"]);
    const occupations = new Map();
    for (const member of members) occupations.set(member.occupation || "Unspecified", (occupations.get(member.occupation || "Unspecified") || 0) + 1);
    for (const [occupation, count] of occupations) rows.push([occupation, count]);
  } else if (category === "membership-growth") {
    rows.push(["Month", "New registrations"]);
    const counts = new Map();
    for (const member of memberRows) {
      const date = new Date(member.registeredAt || member.dateJoined || "");
      if (!Number.isFinite(date.getTime())) continue;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const [month, count] of [...counts.entries()].sort()) rows.push([month, count]);
  } else {
    rows.push(["Session date", "Session status", "Members present", "Members absent", "Guests"]);
    for (const session of sessions) {
      const present = sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length;
      const absent = sessionMembers(session).filter((member) => statusOf(member) === "Absent").length;
      rows.push([session.date, session.status, present, absent, sessionGuests(session).length]);
    }
  }
  latestChairmanRows = rows;
  text(byId("chairmanGeneratedReportTitle"), categoryTitle);
  text(byId("chairmanGeneratedReportPeriod"), range.label);
  text(byId("chairmanReportExportTitle"), categoryTitle);
  text(byId("chairmanGeneratedReportMessage"), `Showing ${Math.max(0, rows.length - 1)} data row(s) from local browser records.`);
  setTableRows(
    byId("chairmanReportResultRows"),
    rows.slice(1).map((row) => [row[0], row.slice(1).join(" · ")]),
    "No matching records are available.",
    2
  );
}

function populateSessionFilter() {
  const select = byId("attendanceReportSessionSelect");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  for (const session of readAttendanceStore().sessions) {
    const option = document.createElement("option");
    option.value = session.sessionId;
    option.textContent = `${formatDate(session.date)} · ${session.status || "Open"}`;
    select.append(option);
  }
  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
}

function attendanceRange() {
  const store = readAttendanceStore();
  const period = byId("attendanceReportPeriod")?.value || "all";
  let sessions = [...store.sessions];
  if (period === "session") {
    const id = byId("attendanceReportSessionSelect")?.value;
    sessions = sessions.filter((session) => session.sessionId === id);
  } else if (period === "month") {
    const value = byId("attendanceReportMonth")?.value;
    if (!value) return { error: "Choose a reporting month." };
    sessions = sessions.filter((session) => String(session.date || "").startsWith(value));
  } else if (period === "year") {
    const year = String(byId("attendanceReportYear")?.value || "");
    if (!/^\d{4}$/.test(year)) return { error: "Enter a four-digit reporting year." };
    sessions = sessions.filter((session) => String(session.date || "").startsWith(year));
  } else if (period === "custom") {
    const start = byId("attendanceReportStartDate")?.value;
    const end = byId("attendanceReportEndDate")?.value;
    if (!start || !end || start > end) return { error: "Select a valid custom date range." };
    sessions = sessions.filter((session) => session.date >= start && session.date <= end);
  }
  const status = byId("attendanceReportSessionStatus")?.value || "all";
  if (status !== "all") sessions = sessions.filter((session) => session.status === status);
  return { sessions };
}

function renderAttendanceReport() {
  populateSessionFilter();
  const result = attendanceRange();
  text(byId("attendanceReportFilterMessage"), result.error || "Browser-local records only; unmarked and disputed attendance is excluded from confirmed rates.");
  const sessions = result.sessions || [];
  const members = readMembers();
  const allSessions = readAttendanceStore().sessions;
  const present = sessions.reduce((sum, session) => sum + sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length, 0);
  const absent = sessions.reduce((sum, session) => sum + sessionMembers(session).filter((member) => statusOf(member) === "Absent").length, 0);
  const unaccounted = sessions.reduce((sum, session) => sum + sessionMembers(session).filter((member) => ["Not Marked", "Under Review"].includes(statusOf(member))).length, 0);
  const guests = sessions.reduce((sum, session) => sum + sessionGuests(session).length, 0);
  const guestsPresent = sessions.reduce((sum, session) => sum + sessionGuests(session).filter((guest) => ["Present", "Late"].includes(guest.status || "Present")).length, 0);
  const sessionDates = sessions.map((session) => session.date).filter(Boolean).sort();
  const firstSessionDate = sessionDates[0];
  const lastSessionDate = sessionDates[sessionDates.length - 1];
  const newMembers = firstSessionDate && lastSessionDate
    ? members.filter((member) => {
      const joined = String(member.registeredAt || member.dateJoined || "").slice(0, 10);
      return joined >= firstSessionDate && joined <= lastSessionDate;
    }).length
    : 0;
  const rate = present + absent ? Math.round(present / (present + absent) * 100) : 0;
  text(byId("attendanceReportRegisteredCount"), members.length);
  text(byId("attendanceReportNewMemberCount"), newMembers);
  text(byId("attendanceReportPresentCount"), present);
  text(byId("attendanceReportAbsentCount"), absent);
  text(byId("attendanceReportUnaccountedCount"), unaccounted);
  text(byId("attendanceReportGuestRecordCount"), guests);
  text(byId("attendanceReportGuestCount"), guestsPresent);
  text(byId("attendanceReportTotalAttendanceCount"), present + guestsPresent);
  text(byId("attendanceReportAveragePercent"), `${rate}%`);

  const attendanceBars = sessions.map((session) => ({
    label: formatDate(session.date),
    value: sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length
  }));
  addBars(byId("attendanceReportTrendChart"), attendanceBars, "Present members by session");
  addBars(byId("attendanceReportStatusChart"), sessions.map((session) => ({
    label: formatDate(session.date),
    value: sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length +
      sessionGuests(session).filter((guest) => ["Present", "Late"].includes(guest.status || "Present")).length
  })), "Attendance instances by session");
  const registrationBars = members.reduce((map, member) => {
    const date = new Date(member.registeredAt || member.dateJoined || "");
    if (Number.isFinite(date.getTime())) {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, new Map());
  addBars(byId("attendanceReportMembershipChart"), [...registrationBars.entries()].sort().map(([label, value]) => ({ label, value })), "Member registrations by month");

  const detailRows = [["Session", "Status", "Present", "Absent", "Unaccounted", "Guests"]];
  for (const session of sessions) {
    detailRows.push([
      formatDate(session.date),
      session.status || "Open",
      sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length,
      sessionMembers(session).filter((member) => statusOf(member) === "Absent").length,
      sessionMembers(session).filter((member) => ["Not Marked", "Under Review"].includes(statusOf(member))).length,
      sessionGuests(session).length
    ]);
  }
  const emphasis = byId("attendanceQuickReportSelect")?.value || "daily";
  let reportRows = detailRows;
  if (emphasis === "guests") {
    reportRows = [["Session", "Guest", "Phone", "Status"]];
    for (const session of sessions) {
      for (const guest of sessionGuests(session)) reportRows.push([formatDate(session.date), guest.fullName, guest.phone, guest.status || "Present"]);
    }
  } else if (emphasis === "absentees") {
    reportRows = [["Session", "Membership ID", "Member", "Status"]];
    for (const session of sessions) {
      for (const member of sessionMembers(session).filter((item) => statusOf(item) === "Absent")) {
        reportRows.push([formatDate(session.date), member.membershipId || member.memberId || member.recordId, member.fullName || member.name, "Absent"]);
      }
    }
  } else if (emphasis === "member-history") {
    reportRows = [["Session", "Membership ID", "Member", "Status"]];
    for (const session of sessions) {
      for (const member of sessionMembers(session)) {
        reportRows.push([formatDate(session.date), member.membershipId || member.memberId || member.recordId, member.fullName || member.name, statusOf(member)]);
      }
    }
  } else if (emphasis === "comparison") {
    reportRows = [["Session", "Present", "Absent", "Unaccounted", "Guests", "Confirmed rate"]];
    for (const session of sessions) {
      const sessionStatuses = sessionMembers(session).map(statusOf);
      const sessionPresent = sessionStatuses.filter((status) => ["Present", "Late"].includes(status)).length;
      const sessionAbsent = sessionStatuses.filter((status) => status === "Absent").length;
      const denominator = sessionPresent + sessionAbsent;
      reportRows.push([
        formatDate(session.date),
        sessionPresent,
        sessionAbsent,
        sessionStatuses.filter((status) => ["Not Marked", "Under Review"].includes(status)).length,
        sessionGuests(session).length,
        denominator ? `${Math.round(sessionPresent / denominator * 100)}%` : "—"
      ]);
    }
  } else if (emphasis === "congregation") {
    reportRows = [
      ["Summary", "Result"],
      ["Sessions in report", sessions.length],
      ["Registered members", members.length],
      ["Member present instances", present],
      ["Member absent instances", absent],
      ["Guest records", guests],
      ["Guests present", guestsPresent],
      ["Confirmed attendance rate", `${rate}%`]
    ];
  }
  latestAttendanceRows = reportRows;
  const container = byId("attendanceQuickReportResult");
  if (container) {
    container.replaceChildren();
    if (result.error) {
      container.textContent = result.error;
    } else if (!sessions.length) {
      container.textContent = "No Shabbat sessions match the selected report filters.";
    } else {
      const table = document.createElement("table");
      for (const [index, values] of reportRows.entries()) {
        const row = document.createElement("tr");
        values.forEach((value) => {
          const cell = document.createElement(index === 0 ? "th" : "td");
          cell.textContent = String(value ?? "—");
          row.append(cell);
        });
        table.append(row);
      }
      container.append(table);
    }
  }
  const completed = allSessions.filter((session) => session.status === "Submitted");
  const rates = completed.map((session) => {
    const states = sessionMembers(session).map(statusOf);
    const denominator = states.filter((status) => ["Present", "Late", "Absent"].includes(status)).length;
    return denominator ? states.filter((status) => ["Present", "Late"].includes(status)).length / denominator : null;
  }).filter((value) => value !== null);
  const sorted = [...rates].sort((a, b) => a - b);
  text(byId("attendanceHighestSession"), rates.length ? `${Math.round(sorted[sorted.length - 1] * 100)}%` : "No submitted sessions");
  text(byId("attendanceLowestSession"), rates.length ? `${Math.round(sorted[0] * 100)}%` : "No submitted sessions");
  text(byId("attendanceMonthlyAverage"), rates.length ? `${Math.round(rates.reduce((sum, value) => sum + value, 0) / rates.length * 100)}%` : "No submitted sessions");
  addBars(byId("attendanceAnalyticsChart"), completed.map((session) => ({
    label: formatDate(session.date),
    value: sessionMembers(session).filter((member) => ["Present", "Late"].includes(statusOf(member))).length
  })), "Attendance in submitted sessions");
}

export function initializeReports() {
  byId("chairmanReportsView")?.classList.remove("hidden");
  byId("genericReportsFallback")?.classList.add("hidden");
  byId("generateChairmanReportButton")?.addEventListener("click", renderChairmanReport);
  byId("chairmanReportPeriod")?.addEventListener("change", () => {
    byId("chairmanReportCustomDates")?.classList.toggle("hidden", byId("chairmanReportPeriod")?.value !== "custom");
    renderChairmanReport();
  });
  byId("chairmanReportCategory")?.addEventListener("change", renderChairmanReport);
  byId("chairmanReportPdfButton")?.addEventListener("click", () => window.print());
  byId("chairmanReportPrintButton")?.addEventListener("click", () => window.print());
  byId("chairmanReportExcelButton")?.addEventListener("click", () => {
    if (!latestChairmanRows.length) renderChairmanReport();
    if (latestChairmanRows.length) downloadCsv("chairman-report.csv", latestChairmanRows);
  });
  document.querySelectorAll("[data-chairman-report]").forEach((button) => {
    button.addEventListener("click", () => {
      const selector = byId("chairmanReportCategory");
      if (selector) selector.value = button.dataset.chairmanReport;
      renderChairmanReport();
    });
  });
  byId("attendanceReportPeriod")?.addEventListener("change", () => {
    const period = byId("attendanceReportPeriod").value;
    byId("attendanceReportSessionControl")?.classList.toggle("hidden", period !== "session");
    byId("attendanceReportMonthControl")?.classList.toggle("hidden", period !== "month");
    byId("attendanceReportYearControl")?.classList.toggle("hidden", period !== "year");
    byId("attendanceReportCustomDates")?.classList.toggle("hidden", period !== "custom");
    populateSessionFilter();
  });
  byId("viewAttendanceQuickReportButton")?.addEventListener("click", renderAttendanceReport);
  byId("exportAttendanceReportButton")?.addEventListener("click", () => {
    renderAttendanceReport();
    if (latestAttendanceRows.length) downloadCsv("shabbat-attendance-report.csv", latestAttendanceRows);
  });
  byId("printAttendanceReportButton")?.addEventListener("click", () => window.print());
  ["attendanceReportSessionSelect", "attendanceReportMonth", "attendanceReportYear", "attendanceReportStartDate", "attendanceReportEndDate", "attendanceReportSessionStatus", "attendanceQuickReportSelect"]
    .forEach((id) => byId(id)?.addEventListener("change", renderAttendanceReport));
  ["chairmanReportStartDate", "chairmanReportEndDate"].forEach((id) => byId(id)?.addEventListener("change", renderChairmanReport));
  renderChairmanReport();
  renderAttendanceReport();
}

export function refreshReports() {
  renderChairmanReport();
  renderAttendanceReport();
}
