import { GOVERNOR_AREAS } from "./data/governors.js";
import { readChairmanRegistry, saveChairmanRegistrationBundle } from "./leadership.js?v=20261207-chairman-registration-r2";
import { formatDate, makeId, readAttendanceStore, readMembers, todayValue } from "./storage.js";

const LOCAL_CONGREGATIONS_KEY = "churchSystemLocalTestCongregations.v1";
const LOCAL_PROPOSALS_KEY = "churchSystemGovernorLocalProposals.v1";
const byId = (id) => document.getElementById(id);
const filterState = new Map();
const congregationState = new Map();
const proposalFeedback = new Map();
const chairmanFormState = new Map();
const chairmanFeedback = new Map();

const VIEW_INFO = {
  "report-area": ["Area Reports", "Summary of available directory and local operational records for this Governor Area."],
  "report-village": ["Village Performance Report", "Compare each congregation and inspect its area-scoped membership and attendance."],
  "report-membership": ["Membership Reports", "Membership totals, status, registrations, and distribution by congregation."],
  "report-attendance": ["Shabbat Attendance Report", "Filter recorded sessions by congregation, session date, month, year, or date range."],
  "report-guests": ["Guest Report", "Guest records connected to scoped Shabbat sessions."],
  "leadership-all": ["Village Leadership", "Review explicit leadership appointments recorded for congregations in this area."],
  "leadership-appoint": ["Village Leadership Appointment", "Register and review Chairman appointments within this Governor Area."],
  "leadership-vacancies": ["Leadership Vacancy", "Show only vacancies explicitly recorded in operational data."],
  "leadership-directory": ["Leadership Directory", "Search recorded appointees by congregation and position."],
  "villages-all": ["All Villages", "Reference directory entries and any matching local registration records."],
  "villages-approved": ["Approved Villages", "Only operational records with an explicit approval status appear here."],
  "village-propose": ["Proposed New Village", "Save an area-scoped local proposal draft for later President review."],
  "village-directory": ["Village Directory", "Inspect a directory entry alongside any matching local records."],
  "membership-all": ["All Members in My Area", "Search members explicitly linked to this Governor Area."],
  "membership-village": ["Members by Village", "Choose a congregation to view only its explicitly linked member records."],
  "membership-changes": ["Membership Changes", "Recorded registrations and explicit membership history for this area."],
  "intelligence-villages": ["Village Performance", "Compare congregation-level member and attendance measures for this area."],
  "intelligence-attendance": ["Shabbat Attendance", "Area attendance trends calculated from recorded, scoped sessions."],
  "intelligence-growth": ["Membership Growth", "Registration trends calculated from dated, area-scoped member records."],
  "intelligence-monitoring": ["Area Monitoring", "Review pending matters found in local records for this area."],
  notifications: ["Area Notifications", "Notifications derived only from recorded local proposals, disputes, and incomplete sessions."],
  settings: ["Settings & Permissions", "Governor role boundaries and local prototype settings."]
};

function makeElement(tag, content = "", className = "") {
  const element = document.createElement(tag);
  if (content instanceof Node) element.append(content);
  else element.textContent = content === null || content === undefined || content === "" ? "—" : String(content);
  if (className) element.className = className;
  return element;
}

function makePanel(title, description = "") {
  const panel = makeElement("section", "", "governor-module-card");
  panel.append(makeElement("h3", title));
  if (description) panel.append(makeElement("p", description));
  return panel;
}

function addEmptyState(container, message) {
  container.append(makeElement("p", message, "governor-empty-state"));
}

function addNote(container, message) {
  container.append(makeElement("p", message, "governor-view-note"));
}

function addTable(container, headers, rows, emptyMessage) {
  const wrapper = makeElement("div", "", "governor-table-wrap");
  const table = makeElement("table", "", "governor-table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of headers) {
    const cell = makeElement("th", label);
    cell.scope = "col";
    headRow.append(cell);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = makeElement("td", emptyMessage);
    cell.colSpan = headers.length;
    row.append(cell);
    body.append(row);
  } else {
    for (const values of rows) {
      const row = document.createElement("tr");
      for (const value of values) {
        const cell = document.createElement("td");
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
        row.append(cell);
      }
      body.append(row);
    }
  }
  table.append(head, body);
  wrapper.append(table);
  container.append(wrapper);
  return table;
}

function makeButton(label, action, secondary = false) {
  const button = makeElement("button", label, `governor-table-action${secondary ? " secondary" : ""}`);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function addStats(container, items) {
  const grid = makeElement("div", "", "governor-stat-grid");
  for (const [label, value, note] of items) {
    const card = makeElement("article", "", "governor-stat-card");
    const details = document.createElement("div");
    details.append(makeElement("span", label));
    details.append(makeElement("strong", value));
    details.append(makeElement("small", note));
    card.append(details);
    grid.append(card);
  }
  container.append(grid);
}

function addSelectFilter(container, label, options, value, onChange) {
  const field = makeElement("label", "", "governor-module-filter");
  field.append(makeElement("span", label));
  const select = document.createElement("select");
  for (const optionData of options) {
    const option = makeElement("option", optionData.label);
    option.value = optionData.value;
    option.selected = option.value === value;
    select.append(option);
  }
  select.addEventListener("change", () => onChange(select.value));
  field.append(select);
  container.append(field);
  return select;
}

function addInputFilter(container, label, type, value, onChange) {
  const field = makeElement("label", "", "governor-module-filter");
  field.append(makeElement("span", label));
  const input = document.createElement("input");
  input.type = type;
  input.value = value || "";
  input.addEventListener("change", () => onChange(input.value));
  field.append(input);
  container.append(field);
  return input;
}

function addFilterBar(container) {
  const bar = makeElement("div", "", "governor-module-filters");
  container.append(bar);
  return bar;
}

function readLocalArray(key, childProperty, label) {
  let raw;
  try {
    raw = window.localStorage.getItem(key);
  } catch (error) {
    throw new Error(`${label} could not be read from browser storage.`, { cause: error });
  }
  if (raw === null) return { records: [], available: false };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${label} contains invalid JSON and was not changed.`, { cause: error });
  }
  const records = Array.isArray(parsed) ? parsed : parsed?.[childProperty];
  if (!Array.isArray(records) || records.some((record) => !record || typeof record !== "object" || Array.isArray(record))) {
    throw new Error(`${label} has an unsupported saved structure.`);
  }
  return { records, available: true };
}

function readSource(label, reader) {
  try {
    return { records: reader(), error: "" };
  } catch (error) {
    console.error(`${label} could not be loaded:`, error);
    return { records: [], error: `${label}: ${error.message || "Unknown storage error"}` };
  }
}

function congregationOwner(congregationId) {
  if (!congregationId) return null;
  for (const area of GOVERNOR_AREAS) {
    const congregation = area.congregations.find((item) => item.congregationId === congregationId);
    if (congregation) return area;
  }
  return null;
}

function recordBelongsToArea(record, area) {
  if (!record || typeof record !== "object") return false;
  const areaId = record.governorAreaId || "";
  const congregationId = record.congregationId || record.villageId || "";
  const owner = congregationOwner(congregationId);
  if (areaId && areaId !== area.governorAreaId) return false;
  if (owner && owner.governorAreaId !== area.governorAreaId) return false;
  return areaId === area.governorAreaId || owner?.governorAreaId === area.governorAreaId;
}

function recordCongregation(record, area) {
  const id = record?.congregationId || record?.villageId || "";
  if (id) return area.congregations.find((item) => item.congregationId === id) || null;
  if (record?.governorAreaId !== area.governorAreaId) return null;
  const name = record.currentCongregation || record.congregation || record.congregationName || record.villageName || "";
  const normalized = String(name).trim().toLocaleLowerCase();
  return area.congregations.find((item) => item.name.trim().toLocaleLowerCase() === normalized) || null;
}

function getAreaData(area) {
  const membersSource = readSource("Local member records", readMembers);
  const attendanceSource = readSource("Local attendance records", readAttendanceStore);
  const congregationSource = readSource("Local congregation records", () =>
    readLocalArray(LOCAL_CONGREGATIONS_KEY, "congregations", "Local congregation records"));
  const proposalSource = readSource("Local village proposals", () =>
    readLocalArray(LOCAL_PROPOSALS_KEY, "proposals", "Local village proposals"));
  const leadershipSource = readSource("Local Chairman and leadership records", readChairmanRegistry);
  const congregationData = congregationSource.records;
  const proposalData = proposalSource.records;
  const leadershipData = leadershipSource.records;
  const registeredCongregations = Array.isArray(congregationData?.records) ? congregationData.records : [];
  const members = membersSource.records.filter((record) => recordBelongsToArea(record, area));
  const sessions = (attendanceSource.records.sessions || []).filter((record) => recordBelongsToArea(record, area));
  const proposals = (Array.isArray(proposalData?.records) ? proposalData.records : [])
    .filter((record) => record.governorAreaId === area.governorAreaId);
  const scopedCongregations = registeredCongregations.filter((record) => recordBelongsToArea(record, area));
  const chairmanRegistrations = (leadershipData?.registrations || [])
    .filter((record) => recordBelongsToArea(record, area));
  const teamRegistrations = (leadershipData?.teamRegistrations || [])
    .filter((record) => recordBelongsToArea(record, area));
  const leadershipAppointments = (leadershipData?.appointments || [])
    .filter((record) => recordBelongsToArea(record, area));
  const accountPreparations = (leadershipData?.accountPreparations || [])
    .filter((record) => recordBelongsToArea(record, area));
  const errors = [
    membersSource.error,
    attendanceSource.error,
    congregationSource.error,
    proposalSource.error,
    leadershipSource.error
  ].filter(Boolean);
  return {
    members,
    sessions,
    congregationRecords: scopedCongregations,
    congregationStoreAvailable: Boolean(congregationData?.available),
    proposals,
    chairmanRegistrations,
    teamRegistrations,
    leadershipAppointments,
    accountPreparations,
    errors
  };
}

function sessionMembers(session) {
  return Array.isArray(session?.members) ? session.members : [];
}

function sessionGuests(session) {
  return Array.isArray(session?.guests) ? session.guests : [];
}

function memberStatus(member) {
  return String(member?.membershipStatus || member?.status || "Unspecified");
}

function memberName(member) {
  return member?.fullName || member?.name || "Unnamed member";
}

function memberId(member) {
  return member?.membershipId || member?.memberId || member?.recordId || member?.memberRecordId || "—";
}

function memberCongregation(member, area) {
  return recordCongregation(member, area);
}

function membersForCongregation(members, area, congregation) {
  return members.filter((member) => memberCongregation(member, area)?.congregationId === congregation.congregationId);
}

function sessionsForCongregation(sessions, area, congregation) {
  return sessions.filter((session) => recordCongregation(session, area)?.congregationId === congregation.congregationId);
}

function attendanceStatus(member) {
  if (member?.dispute && !member.dispute.resolvedAt) return "Under Review";
  const value = String(member?.rollCallStatus || member?.status || "Not Marked");
  if (value === "Provisionally Present") return "Present";
  if (value === "Provisionally Absent") return "Absent";
  return value;
}

function sessionCounts(session) {
  const statuses = sessionMembers(session).map(attendanceStatus);
  const guests = sessionGuests(session);
  const present = statuses.filter((status) => status === "Present" || status === "Late").length;
  const absent = statuses.filter((status) => status === "Absent").length;
  const underReview = statuses.filter((status) => status === "Under Review").length;
  const unmarked = statuses.filter((status) => status === "Not Marked").length;
  const guestPresent = guests.filter((guest) => ["Present", "Late"].includes(guest.status || "Present")).length;
  return {
    present,
    absent,
    underReview,
    unmarked,
    guests: guests.length,
    guestPresent,
    confirmedRate: present + absent ? Math.round((present / (present + absent)) * 100) : null
  };
}

function getAppointments(data, area) {
  const appointments = [];
  const add = (record, parent, source) => {
    const congregation = recordCongregation(parent, area);
    const position = record.position || record.title || record.roleName || "";
    const status = record.status || (record.vacant === true ? "Vacant" : "Recorded locally");
    if (!position || (record.active === false && status.toLowerCase() !== "replaced")) return;
    const name = record.fullName || record.name || parent.fullName || parent.name || "";
    const key = record.appointmentId || [
      parent.recordId || parent.memberId || parent.congregationId || "",
      congregation?.congregationId || "",
      position,
      name
    ].join("|");
    if (appointments.some((item) => item.key === key)) return;
    appointments.push({
      key,
      appointmentId: record.appointmentId || "",
      leadershipId: record.leadershipId || "",
      governorAreaId: record.governorAreaId || "",
      congregation: congregation?.name || "Unassigned congregation",
      congregationId: congregation?.congregationId || "",
      positionId: record.positionId || "",
      role: record.role || "",
      position,
      name: name || (record.vacant === true || status.toLowerCase() === "vacant" ? "Vacant" : "Name not recorded"),
      phone: record.phone || parent.phone || "",
      alternativePhone: record.alternativePhone || "",
      email: record.email || parent.email || "",
      gender: record.gender || "",
      identificationNumber: record.identificationNumber || "",
      photographDataUrl: record.photographDataUrl || "",
      appointmentDate: record.appointmentDate || "",
      testOnly: record.testOnly === true,
      status,
      updatedAt: record.updatedAt || record.appointedAt || record.createdAt || "",
      active: record.active,
      replacesAppointmentKey: record.replacesAppointmentKey || "",
      replacedByLeadershipId: record.replacedByLeadershipId || "",
      source
    });
  };

  for (const member of data.members) {
    const fields = [member.congregationLeadership, member.leadershipAppointment, member.leadershipAppointments];
    for (const field of fields) {
      const entries = Array.isArray(field) ? field : field && typeof field === "object" ? [field] : [];
      for (const appointment of entries) add(appointment, member, "Member record");
    }
  }
  for (const congregation of data.congregationRecords) {
    const fields = [congregation.leadership, congregation.appointments, congregation.leadershipAppointments];
    for (const field of fields) {
      const entries = Array.isArray(field) ? field : field && typeof field === "object" ? [field] : [];
      for (const appointment of entries) add(appointment, congregation, "Congregation record");
    }
  }
  const registrationsById = new Map(data.chairmanRegistrations.map((record) => [record.leadershipId, record]));
  const teamRegistrationsById = new Map(data.teamRegistrations.map((record) => [record.leadershipId, record]));
  for (const record of data.leadershipAppointments) {
    if (record.replacesAppointmentKey) {
      const replaced = appointments.find((item) => item.key === record.replacesAppointmentKey);
      if (replaced) {
        replaced.status = "Replaced";
        replaced.updatedAt = record.appointedAt || record.createdAt || replaced.updatedAt;
        replaced.replacedByLeadershipId = record.leadershipId;
      }
    }
    const registration = registrationsById.get(record.leadershipId) ||
      teamRegistrationsById.get(record.leadershipId);
    const joined = {
      ...record,
      fullName: registration?.fullName || record.fullName,
      phone: registration?.phone || record.phone,
      alternativePhone: registration?.alternativePhone || "",
      email: registration?.email || record.email,
      gender: registration?.gender || "",
      identificationNumber: registration?.identificationNumber || "",
      photographDataUrl: registration?.photographDataUrl || ""
    };
    add(joined, joined, "Governor Chairman registration");
  }
  return appointments;
}

function getVacancies(data, area) {
  const vacancies = [];
  const add = (record, parent) => {
    const status = String(record.status || "").toLowerCase();
    if (record.vacant !== true && !["vacant", "unfilled"].includes(status)) return;
    const congregation = recordCongregation(parent, area);
    const position = record.position || record.title || "";
    if (!position) return;
    vacancies.push({
      congregation: congregation?.name || "Unassigned congregation",
      position,
      status: record.status || "Vacant",
      updatedAt: record.updatedAt || record.createdAt || ""
    });
  };
  for (const member of data.members) {
    const fields = [member.congregationLeadership, member.leadershipAppointment, member.leadershipAppointments];
    for (const field of fields) {
      const entries = Array.isArray(field) ? field : field && typeof field === "object" ? [field] : [];
      for (const entry of entries) add(entry, member);
    }
  }
  for (const congregation of data.congregationRecords) {
    const fields = [congregation.leadership, congregation.appointments, congregation.leadershipAppointments, congregation.vacancies];
    for (const field of fields) {
      const entries = Array.isArray(field) ? field : field && typeof field === "object" ? [field] : [];
      for (const entry of entries) add(entry, congregation);
    }
  }
  return vacancies;
}

function guestsFromSessions(sessions, area) {
  return sessions.flatMap((session) => {
    const congregation = recordCongregation(session, area);
    return sessionGuests(session).map((guest) => ({
      ...guest,
      sessionId: session.sessionId || "",
      sessionDate: session.date || "",
      congregation: congregation?.name || "Unassigned congregation",
      congregationId: congregation?.congregationId || "",
      sessionStatus: session.status || "Unspecified"
    }));
  });
}

function areaSummary(area, data) {
  const active = data.members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
  const inactive = data.members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
  const registrations30Days = data.members.filter((member) => {
    const timestamp = new Date(member.registeredAt || member.dateJoined || "").getTime();
    return Number.isFinite(timestamp) && timestamp >= Date.now() - 30 * 24 * 60 * 60 * 1000;
  }).length;
  const appointments = getAppointments(data, area);
  const guests = guestsFromSessions(data.sessions, area);
  const sessions = [...data.sessions].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const latest = sessions[0] || null;
  const latestCounts = latest ? sessionCounts(latest) : null;
  const present = data.sessions.reduce((sum, session) => sum + sessionCounts(session).present, 0);
  const absent = data.sessions.reduce((sum, session) => sum + sessionCounts(session).absent, 0);
  const reviewed = data.sessions.reduce((sum, session) => sum + sessionCounts(session).underReview, 0);
  const proposals = data.proposals.filter((proposal) => !["approved", "rejected", "withdrawn"].includes(String(proposal.status || "").toLowerCase()));
  return {
    active,
    inactive,
    registrations30Days,
    appointments,
    guests,
    latest,
    latestCounts,
    present,
    absent,
    reviewed,
    attendanceRate: present + absent ? Math.round((present / (present + absent)) * 100) : null,
    proposals
  };
}

function matchingOperationalCongregations(area, data, congregation) {
  return data.congregationRecords.filter((record) =>
    recordCongregation(record, area)?.congregationId === congregation.congregationId
  );
}

function renderOverview(area, data) {
  const context = byId("governorAreaContext");
  if (context) context.textContent = `${area.name} · ${area.congregations.length} default directory entries`;
  const summary = areaSummary(area, data);
  const countText = (value) => String(value);
  const setText = (id, value) => {
    const target = byId(id);
    if (target) target.textContent = value;
  };
  setText("governorVillageCount", countText(area.congregations.length));
  setText("governorRegisteredCongregationCount", countText(data.congregationRecords.length));
  setText("governorMemberCount", countText(data.members.length));
  setText("governorActiveMemberCount", countText(summary.active));
  setText("governorInactiveMemberCount", countText(summary.inactive));
  setText("governorRecentRegistrationCount", countText(summary.registrations30Days));
  setText("governorLeadershipCount", countText(summary.appointments.length));
  setText("governorAttendanceRate", summary.attendanceRate === null ? "—" : `${summary.attendanceRate}%`);
  setText("governorGuestCount", countText(summary.guests.length));
  setText("governorAttendanceDate", summary.latest
    ? `${formatDate(summary.latest.date)} · ${summary.latest.status || "Unspecified session status"}`
    : "No scoped session available");
  setText("governorLatestAttendanceCount", summary.latestCounts ? String(summary.latestCounts.present) : "—");
  setText("governorLatestAttendanceLabel", summary.latestCounts
    ? `${summary.latestCounts.present} present · ${summary.latestCounts.absent} absent · ${summary.latestCounts.underReview} under review`
    : "No scoped session available");
  const notice = byId("governorScopeNotice");
  if (notice) {
    notice.textContent = `Prototype context: ${area.name}. Directory totals are reference entries; operational totals use only local records explicitly linked to this area or one of its congregation IDs.${data.errors.length ? ` ${data.errors.join(" ")}` : ""}`;
    notice.classList.toggle("error", data.errors.length > 0);
  }

  const rows = area.congregations.map((congregation) => {
    const operational = matchingOperationalCongregations(area, data, congregation);
    const members = membersForCongregation(data.members, area, congregation);
    const appointments = summary.appointments.filter((item) => item.congregationId === congregation.congregationId);
    const sessions = sessionsForCongregation(data.sessions, area, congregation);
    const attendance = sessions.reduce((sum, session) => sum + sessionCounts(session).present, 0);
    const status = operational.length > 1
      ? `${operational.length} local records`
      : operational.length
        ? operational[0].approvalStatus || operational[0].status || "Registered locally; approval unverified"
        : "Not registered in local store";
    return [
      congregation.name,
      String(members.length),
      String(appointments.length),
      String(sessions.length),
      String(attendance),
      status
    ];
  });
  const body = byId("governorVillageRows");
  if (body) {
    body.replaceChildren();
    for (const values of rows) {
      const row = document.createElement("tr");
      for (const value of values) row.append(makeElement("td", value));
      body.append(row);
    }
  }
  byId("governorVillageEmpty")?.classList.toggle("hidden", area.congregations.length > 0);
  const vacancies = getVacancies(data, area);
  const vacancyNotice = byId("governorVacancyEmpty");
  if (vacancyNotice) vacancyNotice.textContent = vacancies.length
    ? `${vacancies.length} explicitly recorded vacancy record(s) are available.`
    : "No explicit leadership vacancy records are available; empty positions are not inferred.";
  const vacancyList = byId("governorVacancyList");
  vacancyList?.replaceChildren();
  for (const vacancy of vacancies) {
    const item = makeElement("li", "");
    item.append(makeElement("span", `${vacancy.congregation} · ${vacancy.position}`));
    item.append(makeElement("small", vacancy.status));
    vacancyList?.append(item);
  }
  vacancyNotice?.classList.toggle("hidden", vacancies.length > 0);
}

function filterKey(area, view) {
  return `${area.governorAreaId}:${view}`;
}

function getFilters(area, view, defaults) {
  return { ...defaults, ...(filterState.get(filterKey(area, view)) || {}) };
}

function updateFilter(area, view, name, value) {
  const key = filterKey(area, view);
  filterState.set(key, { ...(filterState.get(key) || {}), [name]: value });
  renderGovernorModule(area, view);
}

function congregationOptions(area, includeAll = true) {
  return [
    ...(includeAll ? [{ value: "", label: "All congregations" }] : []),
    ...area.congregations.map((item) => ({ value: item.congregationId, label: item.name }))
  ];
}

function statsForMembers(area, data, members = data.members) {
  const active = members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
  const inactive = members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
  const recent = members.filter((member) => {
    const timestamp = new Date(member.registeredAt || member.dateJoined || "").getTime();
    return Number.isFinite(timestamp) && timestamp >= Date.now() - 30 * 24 * 60 * 60 * 1000;
  }).length;
  return [
    ["Members", members.length, "Area-scoped local records"],
    ["Active", active, "Status recorded as Active"],
    ["Inactive", inactive, "Status recorded as Inactive"],
    ["New registrations", recent, "Dated within the last 30 days"]
  ];
}

function renderAreaReport(container, area, data) {
  const summary = areaSummary(area, data);
  const panel = makePanel("Area summary", "Directory information and operational data are shown separately.");
  addStats(panel, [
    ["Default directory entries", area.congregations.length, "Reference directory; not proof of registration"],
    ["Registered congregation records", data.congregationRecords.length, "Local operational records only"],
    ["Members", data.members.length, "Records explicitly linked to this area"],
    ["Guests", summary.guests.length, "Guests in linked attendance sessions"],
    ["Attendance sessions", data.sessions.length, "Sessions explicitly linked to this area"],
    ["Leadership appointments", summary.appointments.length, "Explicit local appointment fields"]
  ]);
  addTable(panel, ["Area measure", "Value", "Data source"], [
    ["Active members", summary.active, "Member Local Storage"],
    ["Inactive members", summary.inactive, "Member Local Storage"],
    ["New registrations (30 days)", summary.registrations30Days, "Dated member records"],
    ["Confirmed attendance rate", summary.attendanceRate === null ? "—" : `${summary.attendanceRate}%`, "Present / (Present + Absent); excludes unmarked and review"],
    ["Unresolved attendance disputes", summary.reviewed, "Unresolved dispute records"],
    ["Pending proposals", summary.proposals.length, "Local Governor proposal drafts"]
  ], "No report measures are available.");
  const activity = membershipChanges(data, area).slice(0, 10);
  addTable(panel, ["Recent area activity", "Member", "Membership ID", "Congregation", "Date"],
    activity.map((item) => [item.type, item.member, item.membershipId, item.congregation, formatDate(item.date)]),
    "No dated registrations or explicit membership changes are available.");
  addNote(panel, "Counts are limited to the selected Governor Area. Default directory entries are not treated as registered congregations.");
  container.append(panel);
}

function performanceRows(area, data) {
  const appointments = getAppointments(data, area);
  return area.congregations.map((congregation) => {
    const members = membersForCongregation(data.members, area, congregation);
    const sessions = sessionsForCongregation(data.sessions, area, congregation);
    const present = sessions.reduce((sum, session) => sum + sessionCounts(session).present, 0);
    const absent = sessions.reduce((sum, session) => sum + sessionCounts(session).absent, 0);
    const guests = sessions.reduce((sum, session) => sum + sessionGuests(session).length, 0);
    return {
      congregation,
      members,
      sessions,
      appointments: appointments.filter((item) => item.congregationId === congregation.congregationId),
      present,
      absent,
      guests,
      rate: present + absent ? `${Math.round(present / (present + absent) * 100)}%` : "—"
    };
  });
}

function renderCongregationDetail(container, area, data, congregation, backAction) {
  const panel = makePanel(congregation.name, "Congregation detail is limited to matching local record IDs and this Governor Area.");
  panel.append(makeButton("Back to congregation list", backAction, true));
  const performance = performanceRows(area, data).find((item) => item.congregation.congregationId === congregation.congregationId);
  if (!performance) {
    addEmptyState(panel, "No performance information is available for this directory entry.");
    container.append(panel);
    return;
  }
  addStats(panel, [
    ["Members", performance.members.length, "Explicitly linked member records"],
    ["Leadership", performance.appointments.length, "Explicit appointments only"],
    ["Sessions", performance.sessions.length, "Explicitly linked sessions"],
    ["Confirmed attendance", performance.rate, "Unmarked and disputed records excluded"]
  ]);
  addTable(panel, ["Date", "Session status", "Present", "Absent", "Under Review", "Guests"],
    performance.sessions.map((session) => {
      const counts = sessionCounts(session);
      return [formatDate(session.date), session.status || "Unspecified", counts.present, counts.absent, counts.underReview, counts.guests];
    }),
    "No attendance sessions are registered for this congregation.");
  container.append(panel);
}

function renderVillagePerformance(container, area, data, view) {
  const state = getFilters(area, view, { congregationId: "" });
  const panel = makePanel(
    view === "report-village" ? "Congregation performance report" : "Area performance comparison",
    view === "report-village"
      ? "Select a congregation to inspect its local membership, leadership, attendance, and guest data."
      : "Compare actual local records across the default congregation directory; missing records are not estimated."
  );
  const rows = performanceRows(area, data);
  const filters = addFilterBar(panel);
  addSelectFilter(filters, "Congregation", congregationOptions(area), state.congregationId, (value) => updateFilter(area, view, "congregationId", value));
  const selected = rows.find((item) => item.congregation.congregationId === state.congregationId);
  addTable(panel, ["Congregation", "Members", "Leadership", "Sessions", "Present", "Absent", "Attendance rate", "Guests", "Details"],
    rows.map((item) => [
      item.congregation.name,
      item.members.length,
      item.appointments.length,
      item.sessions.length,
      item.present,
      item.absent,
      item.rate,
      item.guests,
      makeButton("Inspect", () => updateFilter(area, view, "congregationId", item.congregation.congregationId), true)
    ]),
    "No congregation directory entries are available for this area.");
  if (selected) renderCongregationDetail(panel, area, data, selected.congregation, () => updateFilter(area, view, "congregationId", ""));
  container.append(panel);
}

function renderMembershipReport(container, area, data) {
  const panel = makePanel("Membership by status and congregation", "All counts use member records explicitly linked to the selected area.");
  addStats(panel, statsForMembers(area, data));
  addTable(panel, ["Congregation", "Total", "Active", "Inactive", "Other status", "New (30 days)"],
    area.congregations.map((congregation) => {
      const members = membersForCongregation(data.members, area, congregation);
      const active = members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
      const inactive = members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
      const recent = members.filter((member) => {
        const timestamp = new Date(member.registeredAt || member.dateJoined || "").getTime();
        return Number.isFinite(timestamp) && timestamp >= Date.now() - 30 * 24 * 60 * 60 * 1000;
      }).length;
      return [congregation.name, members.length, active, inactive, members.length - active - inactive, recent];
    }),
    "No congregations exist in the default directory.");
  const changes = membershipChanges(data, area);
  addTable(panel, ["Membership activity", "Date", "Member", "Membership ID", "Congregation"],
    changes.map((item) => [item.type, formatDate(item.date), item.member, item.membershipId, item.congregation]),
    "No dated registrations or explicit membership changes are available.");
  container.append(panel);
}

function renderMembersTable(container, area, members, emptyMessage, includeContact = true) {
  const headers = includeContact
    ? ["Member", "Membership ID", "Congregation", "Status", "Date joined", "Phone", "Email"]
    : ["Member", "Membership ID", "Status", "Date joined"];
  const rows = members.map((member) => {
    const common = [memberName(member), memberId(member)];
    return includeContact
      ? [...common, memberCongregation(member, area)?.name || "Unassigned congregation", memberStatus(member), formatDate(member.dateJoined), member.phone || "—", member.email || "—"]
      : [...common, memberStatus(member), formatDate(member.dateJoined)];
  });
  addTable(container, headers, rows, emptyMessage);
}

function renderAllMembers(container, area, data) {
  const state = getFilters(area, "membership-all", { search: "", status: "", congregationId: "" });
  const panel = makePanel("Area member register", "Only members with a matching Governor Area or default congregation ID are included.");
  addStats(panel, statsForMembers(area, data));
  const filters = addFilterBar(panel);
  addInputFilter(filters, "Search name, ID, or contact", "search", state.search, (value) => updateFilter(area, "membership-all", "search", value));
  addSelectFilter(filters, "Status", [
    { value: "", label: "All statuses" },
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
    { value: "other", label: "Other / unspecified" }
  ], state.status, (value) => updateFilter(area, "membership-all", "status", value));
  addSelectFilter(filters, "Congregation", congregationOptions(area), state.congregationId, (value) => updateFilter(area, "membership-all", "congregationId", value));
  const query = state.search.trim().toLocaleLowerCase();
  const members = data.members.filter((member) => {
    const status = memberStatus(member).toLowerCase();
    const matchesStatus = !state.status ||
      (state.status === "other" ? !["active", "inactive"].includes(status) : status === state.status);
    const congregation = memberCongregation(member, area);
    const haystack = [memberName(member), memberId(member), member.phone, member.email].join(" ").toLocaleLowerCase();
    return matchesStatus &&
      (!state.congregationId || congregation?.congregationId === state.congregationId) &&
      (!query || haystack.includes(query));
  });
  renderMembersTable(panel, area, members, "No matching area-scoped member records are available.");
  container.append(panel);
}

function renderMembersByVillage(container, area, data) {
  const state = getFilters(area, "membership-village", { congregationId: "" });
  const selected = area.congregations.find((item) => item.congregationId === state.congregationId);
  if (selected) {
    const panel = makePanel(`${selected.name} members`, "Only member records linked to this congregation are shown.");
    panel.append(makeButton("Back to congregation list", () => updateFilter(area, "membership-village", "congregationId", ""), true));
    const members = membersForCongregation(data.members, area, selected);
    addStats(panel, [["Members", members.length, "Actual linked local member records"]]);
    renderMembersTable(panel, area, members, `No registered member records are linked to ${selected.name}.`, false);
    container.append(panel);
    return;
  }
  const panel = makePanel("Members by congregation", "Every default directory entry is listed. Counts include only actual, explicitly linked member records.");
  addTable(panel, ["Congregation", "Actual member count", "Action"],
    area.congregations.map((congregation) => {
      const count = membersForCongregation(data.members, area, congregation).length;
      return [congregation.name, count, makeButton("View members", () => updateFilter(area, "membership-village", "congregationId", congregation.congregationId))];
    }),
    "No congregation directory entries are available.");
  container.append(panel);
}

function membershipChanges(data, area) {
  const events = [];
  for (const member of data.members) {
    const congregation = memberCongregation(member, area)?.name || "Unassigned congregation";
    const history = [...(Array.isArray(member.membershipHistory) ? member.membershipHistory : []),
      ...(Array.isArray(member.changeHistory) ? member.changeHistory : [])];
    if (member.registeredAt || member.dateJoined) {
      events.push({
        date: member.registeredAt || member.dateJoined,
        type: "New registration",
        member: memberName(member),
        membershipId: memberId(member),
        congregation
      });
    }
    for (const item of history) {
      if (!item || typeof item !== "object") continue;
      events.push({
        date: item.changedAt || item.at || item.date || "",
        type: item.action || item.changeType || item.type || "Membership update",
        member: memberName(member),
        membershipId: memberId(member),
        congregation
      });
    }
  }
  return events.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function renderMembershipChanges(container, area, data) {
  const panel = makePanel("Recorded membership activity", "Registrations are shown from dated member records; other changes require explicit history entries.");
  const events = membershipChanges(data, area);
  addTable(panel, ["Date", "Change", "Member", "Membership ID", "Congregation"],
    events.map((item) => [formatDate(item.date), item.type, item.member, item.membershipId, item.congregation]),
    "No dated registrations or explicit membership change records are available.");
  container.append(panel);
}

function filteredSessions(area, view, data) {
  const state = getFilters(area, view, {
    congregationId: "",
    sessionId: "",
    month: "",
    year: "",
    startDate: "",
    endDate: "",
    status: ""
  });
  const sessions = data.sessions.filter((session) => {
    const congregation = recordCongregation(session, area);
    const date = String(session.date || "");
    return (!state.congregationId || congregation?.congregationId === state.congregationId) &&
      (!state.sessionId || session.sessionId === state.sessionId) &&
      (!state.month || date.startsWith(state.month)) &&
      (!state.year || date.startsWith(state.year)) &&
      (!state.startDate || date >= state.startDate) &&
      (!state.endDate || date <= state.endDate) &&
      (!state.status || String(session.status || "").toLowerCase() === state.status);
  });
  return sessions;
}

function addAttendanceFilters(panel, area, view, data) {
  const state = getFilters(area, view, { congregationId: "", sessionId: "", month: "", year: "", startDate: "", endDate: "", status: "" });
  const filters = addFilterBar(panel);
  const update = (key) => (value) => updateFilter(area, view, key, value);
  addSelectFilter(filters, "Congregation", congregationOptions(area), state.congregationId, update("congregationId"));
  addSelectFilter(filters, "Shabbat session", [
    { value: "", label: "All sessions" },
    ...data.sessions.map((session) => ({ value: session.sessionId, label: `${formatDate(session.date)} · ${session.status || "Unspecified"}` }))
  ], state.sessionId, update("sessionId"));
  addInputFilter(filters, "Month", "month", state.month, update("month"));
  addInputFilter(filters, "Year (YYYY)", "number", state.year, update("year"));
  addInputFilter(filters, "From", "date", state.startDate, update("startDate"));
  addInputFilter(filters, "To", "date", state.endDate, update("endDate"));
  addSelectFilter(filters, "Session status", [
    { value: "", label: "All statuses" },
    { value: "open", label: "Open" },
    { value: "completed", label: "Completed" },
    { value: "submitted", label: "Submitted" }
  ], state.status, update("status"));
}

function renderAttendanceReport(container, area, data, view = "report-attendance") {
  const panel = makePanel("Scoped Shabbat sessions", "Present/Late, Absent, Under Review, and unmarked entries are counted separately.");
  addAttendanceFilters(panel, area, view, data);
  const sessions = filteredSessions(area, view, data);
  const sessionTotals = sessions.map((session) => ({ session, counts: sessionCounts(session) }));
  const confirmedPresent = sessionTotals.reduce((sum, item) => sum + item.counts.present, 0);
  const confirmedAbsent = sessionTotals.reduce((sum, item) => sum + item.counts.absent, 0);
  const review = sessionTotals.reduce((sum, item) => sum + item.counts.underReview, 0);
  const guestCount = sessionTotals.reduce((sum, item) => sum + item.counts.guests, 0);
  addStats(panel, [
    ["Sessions", sessions.length, "Filtered, explicitly area-linked sessions"],
    ["Present / Late", confirmedPresent, "Confirmed attendance entries"],
    ["Absent", confirmedAbsent, "Confirmed absence entries"],
    ["Under Review", review, "Unresolved dispute records"],
    ["Guests", guestCount, "Guest entries in these sessions"]
  ]);
  addTable(panel, ["Date", "Congregation", "Session", "Present", "Absent", "Under Review", "Unmarked", "Guests", "Confirmed rate"],
    sessionTotals.map(({ session, counts }) => [
      formatDate(session.date),
      recordCongregation(session, area)?.name || "Unassigned congregation",
      session.status || "Unspecified",
      counts.present,
      counts.absent,
      counts.underReview,
      counts.unmarked,
      counts.guests,
      counts.confirmedRate === null ? "—" : `${counts.confirmedRate}%`
    ]),
    "No matching, explicitly scoped Shabbat sessions are available.");
  container.append(panel);
}

function renderGuestReport(container, area, data) {
  const view = "report-guests";
  const state = getFilters(area, view, { congregationId: "", sessionId: "", startDate: "", endDate: "" });
  const panel = makePanel("Guests in area sessions", "Guests are included only through an attendance session explicitly linked to this Governor Area.");
  const filters = addFilterBar(panel);
  addSelectFilter(filters, "Congregation", congregationOptions(area), state.congregationId, (value) => updateFilter(area, view, "congregationId", value));
  addSelectFilter(filters, "Shabbat session", [
    { value: "", label: "All sessions" },
    ...data.sessions.filter((session) => session.sessionId).map((session) => ({
      value: session.sessionId,
      label: `${formatDate(session.date)} · ${recordCongregation(session, area)?.name || "Unassigned congregation"}`
    }))
  ], state.sessionId, (value) => updateFilter(area, view, "sessionId", value));
  addInputFilter(filters, "From", "date", state.startDate, (value) => updateFilter(area, view, "startDate", value));
  addInputFilter(filters, "To", "date", state.endDate, (value) => updateFilter(area, view, "endDate", value));
  const guests = guestsFromSessions(data.sessions, area).filter((guest) =>
    (!state.congregationId || guest.congregationId === state.congregationId) &&
    (!state.sessionId || guest.sessionId === state.sessionId) &&
    (!state.startDate || String(guest.sessionDate) >= state.startDate) &&
    (!state.endDate || String(guest.sessionDate) <= state.endDate)
  );
  addStats(panel, [["Guest records", guests.length, "Actual guest entries in scoped sessions"]]);
  addTable(panel, ["Guest", "Contact", "Congregation", "Visit date", "Session", "Status", "First visit"],
    guests.map((guest) => [
      guest.fullName || "Name not recorded",
      guest.phone || guest.contactNumber || "—",
      guest.congregation,
      formatDate(guest.dateOfVisit || guest.sessionDate),
      guest.sessionStatus,
      guest.status || "Present",
      guest.firstTimeVisiting ? "Yes" : "No"
    ]),
    "No guest records are available in matching area sessions.");
  container.append(panel);
}

function isActiveChairman(appointment) {
  const status = String(appointment.status || "").trim().toLowerCase();
  return appointment.position.toLowerCase() === "chairman" &&
    appointment.name !== "Vacant" &&
    !["replaced", "inactive", "suspended", "terminated", "pending", "vacant", "unfilled"].includes(status);
}

function accountPreparationStatus(appointment, data) {
  const preparation = data.accountPreparations.find((record) => record.leadershipId === appointment.leadershipId);
  if (!preparation) return "No account-preparation record";
  const status = preparation.status === "awaiting-secure-provisioning"
    ? "Awaiting secure provisioning"
    : preparation.status === "provisioned"
      ? "Provisioned — verify Firebase account"
      : preparation.status === "active"
        ? "Active — verify authenticated account"
        : preparation.status || "Status not recorded";
  return preparation.testOnly ? `TEST ONLY — ${status}` : status;
}

function chairmanDetails(appointment, data) {
  const details = makeElement("details", "", "governor-chairman-details");
  details.append(makeElement("summary", "Inspect Chairman details"));
  const list = document.createElement("dl");
  const preparation = data.accountPreparations.find((record) => record.leadershipId === appointment.leadershipId);
  const entries = [
    ["Gender", appointment.gender || "Not recorded"],
    ["Alternative phone", appointment.alternativePhone || "Not recorded"],
    ["Identification number", appointment.identificationNumber || "Not recorded"],
    ["Appointment date", formatDate(appointment.appointmentDate || appointment.updatedAt)],
    ["Governor Area ID", appointment.governorAreaId],
    ["Congregation ID", appointment.congregationId],
    ["Leadership ID", appointment.leadershipId || "Not available"],
    ["Appointment ID", appointment.appointmentId || "Legacy record"],
    ["Record type", appointment.testOnly ? "TEST ONLY — NOT A REAL APPOINTMENT" : "Operational data not verified"],
    ["Account preparation ID", preparation?.accountPreparationId || "Not available"],
    ["Firebase user ID", preparation?.userId || "Not created"],
    ["Account status", accountPreparationStatus(appointment, data)]
  ];
  for (const [label, value] of entries) {
    list.append(makeElement("dt", label), makeElement("dd", value));
  }
  details.append(list);
  if (appointment.photographDataUrl) {
    const photo = document.createElement("img");
    photo.className = "governor-chairman-photo";
    photo.src = appointment.photographDataUrl;
    photo.alt = `Profile photograph of ${appointment.name}`;
    details.append(photo);
  }
  return details;
}

function readPhotograph(file) {
  if (!file) return Promise.resolve("");
  if (!file.type.startsWith("image/")) return Promise.reject(new Error("Choose an image file for the optional photograph."));
  if (file.size > 256 * 1024) return Promise.reject(new Error("The photograph must be 256 KB or smaller for browser-local storage."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")), { once: true });
    reader.addEventListener("error", () => reject(new Error("The selected photograph could not be read.")), { once: true });
    reader.readAsDataURL(file);
  });
}

function renderChairmanRegistrationForm(container, area, data, formState) {
  const replacement = formState.replacesAppointmentKey
    ? getAppointments(data, area).find((item) => item.key === formState.replacesAppointmentKey)
    : null;
  const panel = makePanel(
    replacement ? "Replace congregation Chairman" : "Register a congregation Chairman",
    "This creates local registration, appointment, and account-preparation records. It does not create a Firebase user or generate a password."
  );
  addNote(panel, "Development-only form: browser-local records are not encrypted or backed up. Do not enter real personal or identification information.");
  const closeButton = makeButton("Close registration form", () => {
    chairmanFormState.delete(area.governorAreaId);
    renderGovernorModule(area, "leadership-appoint");
  }, true);
  panel.append(closeButton);

  const form = makeElement("form", "", "governor-module-form");
  const addField = (labelText, control, fullRow = false) => {
    const label = makeElement("label", "", fullRow ? "full-row" : "");
    label.append(makeElement("span", labelText), control);
    form.append(label);
    return control;
  };
  const addInput = (label, name, type, options = {}) => {
    const input = document.createElement("input");
    input.name = name;
    input.type = type;
    input.required = Boolean(options.required);
    input.maxLength = options.maxLength || 160;
    if (options.autocomplete) input.autocomplete = options.autocomplete;
    if (options.readOnly) input.readOnly = true;
    if (options.value) input.value = options.value;
    if (options.accept) input.accept = options.accept;
    if (options.disabled) input.disabled = true;
    if (options.defaultValue) input.value = options.defaultValue;
    return addField(label, input, Boolean(options.fullRow));
  };
  const addSelect = (label, name, options, value, disabled = false, required = true) => {
    const select = document.createElement("select");
    select.name = name;
    select.required = required;
    select.disabled = disabled;
    for (const optionData of options) {
      const option = makeElement("option", optionData.label);
      option.value = optionData.value;
      option.selected = optionData.value === value;
      select.append(option);
    }
    return addField(label, select);
  };

  addInput("Full name", "fullName", "text", { required: true, autocomplete: "name", maxLength: 160 });
  addSelect("Gender", "gender", [
    { value: "", label: "Not specified" },
    { value: "Female", label: "Female" },
    { value: "Male", label: "Male" },
    { value: "Other", label: "Other" },
    { value: "Prefer not to say", label: "Prefer not to say" }
  ], "", false, false);
  addInput("Phone number", "phone", "tel", { required: true, autocomplete: "tel", maxLength: 40 });
  addInput("Alternative phone number", "alternativePhone", "tel", { autocomplete: "tel", maxLength: 40 });
  addInput("Email address", "email", "email", { required: true, autocomplete: "email", maxLength: 254 });
  addInput("Identification number (optional)", "identificationNumber", "text", { maxLength: 80, autocomplete: "off" });
  addInput("Profile photograph (optional, image up to 256 KB)", "photograph", "file", { accept: "image/*" });
  const testOnlyCheckbox = document.createElement("input");
  testOnlyCheckbox.type = "checkbox";
  testOnlyCheckbox.name = "testOnly";
  addField("Mark clearly as TEST ONLY — not a real Chairman", testOnlyCheckbox, true);
  addInput("Governor Area", "governorArea", "text", { value: area.name, readOnly: true });
  const congregationOptions = [
    { value: "", label: "Select a congregation in this area" },
    ...area.congregations.map((item) => ({ value: item.congregationId, label: item.name }))
  ];
  const congregationSelect = addSelect(
    "Congregation",
    "congregationId",
    congregationOptions,
    replacement?.congregationId || formState.congregationId || "",
    Boolean(replacement)
  );
  addInput("Leadership position", "position", "text", { value: "Chairman", readOnly: true });
  addInput("Appointment date", "appointmentDate", "date", { required: true, defaultValue: todayValue() });
  addInput("Appointment status", "appointmentStatus", "text", { value: "Active on registration", readOnly: true });

  if (replacement) {
    const reason = document.createElement("textarea");
    reason.name = "replacementReason";
    reason.required = true;
    reason.maxLength = 1000;
    addField("Reason for replacing the current Chairman", reason, true);
    addNote(panel, `The current appointment for ${replacement.congregation} will be retained in history as Replaced. No existing Firebase account will be disabled by this local workflow.`);
  }

  const formNotice = makeElement("p", "", "governor-view-note full-row");
  formNotice.setAttribute("role", "status");
  formNotice.setAttribute("aria-live", "polite");
  form.append(formNotice);
  const submit = makeElement("button", replacement ? "Save replacement Chairman" : "Register Chairman");
  submit.type = "submit";
  submit.className = "full-row";
  form.append(submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const formValue = (name) => String(form.elements.namedItem(name)?.value || "").trim();
    const selectedCongregationId = congregationSelect.value;
    const congregation = area.congregations.find((item) => item.congregationId === selectedCongregationId);
    if (!congregation || congregation.governorAreaId !== area.governorAreaId) {
      formNotice.textContent = "Select a congregation from this Governor Area directory.";
      formNotice.classList.add("error");
      return;
    }

    try {
      const currentData = getAreaData(area);
      const currentChairmen = getAppointments(currentData, area)
        .filter((item) => item.congregationId === congregation.congregationId && isActiveChairman(item));
      const showFormError = (message) => {
        formNotice.textContent = message;
        formNotice.classList.add("error");
      };
      if (currentChairmen.length > 1) {
        showFormError("Multiple active Chairman records exist. Review the current records before changing this congregation.");
        return;
      }
      if (replacement) {
        if (currentChairmen.length !== 1 || currentChairmen[0].key !== replacement.key) {
          showFormError("The Chairman appointment changed while this form was open. Refresh and review the current record.");
          return;
        }
        const previousPreparation = currentData.accountPreparations.find((item) =>
          item.leadershipId === replacement.leadershipId);
        if (previousPreparation?.userId ||
          ["provisioned", "active"].includes(String(previousPreparation?.status || "").toLowerCase())) {
          showFormError("This Chairman may have a provisioned account. Secure account revocation must be completed by a trusted backend before replacement.");
          return;
        }
      } else if (currentChairmen.length) {
        showFormError("An active Chairman is already registered for this congregation. Use the explicit replacement action.");
        return;
      }

      const createdAt = new Date().toISOString();
      const leadershipId = makeId("leadership");
      const email = formValue("email").toLocaleLowerCase();
      const registration = {
        registrationId: makeId("chairman-registration"),
        leadershipId,
        fullName: formValue("fullName"),
        gender: formValue("gender"),
        phone: formValue("phone"),
        alternativePhone: formValue("alternativePhone"),
        email,
        identificationNumber: formValue("identificationNumber"),
        photographDataUrl: await readPhotograph(form.elements.namedItem("photograph").files[0]),
        testOnly: form.elements.namedItem("testOnly").checked,
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        createdAt
      };
      const appointment = {
        appointmentId: makeId("appointment"),
        leadershipId,
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        position: "Chairman",
        appointmentDate: formValue("appointmentDate"),
        appointedAt: createdAt,
        createdAt,
        status: "Active",
        active: true,
        testOnly: form.elements.namedItem("testOnly").checked,
        replacesAppointmentKey: replacement?.key || "",
        replacementReason: replacement ? formValue("replacementReason") : ""
      };
      const accountPreparation = {
        accountPreparationId: makeId("account-preparation"),
        leadershipId,
        userId: null,
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        role: "chairman",
        email,
        status: "awaiting-secure-provisioning",
        initialCredentialStatus: "not-generated",
        requiresPasswordChange: true,
        testOnly: form.elements.namedItem("testOnly").checked,
        createdAt
      };
      saveChairmanRegistrationBundle({
        registration,
        appointment,
        accountPreparation,
        replacesAppointmentKey: replacement?.key || "",
        replacementReason: formValue("replacementReason")
      });
      chairmanFormState.delete(area.governorAreaId);
      chairmanFeedback.set(
        area.governorAreaId,
        `Saved ${registration.testOnly ? "TEST ONLY — " : ""}${registration.fullName} as the Chairman for ${congregation.name}. Local account preparation is awaiting secure provisioning; no Firebase account or password was created.`
      );
      renderGovernorModule(area, "leadership-appoint");
    } catch (error) {
      console.error("Chairman registration could not be saved:", error);
      formNotice.textContent = error.message || "Chairman registration could not be saved.";
      formNotice.classList.add("error");
    }
  });
  panel.append(form);
  container.append(panel);
}

function renderChairmanAppointments(container, area, data) {
  const view = "leadership-appoint";
  const state = getFilters(area, view, { search: "", status: "" });
  const appointments = getAppointments(data, area).filter((item) => item.position.toLowerCase() === "chairman");
  const formState = chairmanFormState.get(area.governorAreaId);
  const panel = makePanel(
    "Chairman registration by congregation",
    "Register the actual Chairman for each congregation. Rows use the Governor Area's official reference IDs; these local records do not verify approval or confer authenticated permissions."
  );
  const actions = makeElement("div", "", "governor-module-actions");
  actions.append(makeButton("+ Register Chairman", () => {
    chairmanFormState.set(area.governorAreaId, { congregationId: "", replacesAppointmentKey: "" });
    renderGovernorModule(area, view);
  }));
  panel.append(actions);
  const filters = addFilterBar(panel);
  addInputFilter(filters, "Search congregation, Chairman, email, or phone", "search", state.search, (value) =>
    updateFilter(area, view, "search", value));
  addSelectFilter(filters, "Appointment status", [
    { value: "", label: "All congregations" },
    { value: "appointed", label: "Chairman appointed" },
    { value: "vacant", label: "Vacant / no active appointment" }
  ], state.status, (value) => updateFilter(area, view, "status", value));

  const query = state.search.trim().toLocaleLowerCase();
  const congregations = area.congregations.filter((congregation) => {
    const entries = appointments.filter((item) => item.congregationId === congregation.congregationId);
    const active = entries.filter(isActiveChairman);
    const appointment = active[0] || entries[entries.length - 1];
    const isAppointed = active.length > 0;
    const matchesStatus = !state.status || (state.status === "appointed" ? isAppointed : !isAppointed);
    const searchText = [
      congregation.name,
      appointment?.name,
      appointment?.email,
      appointment?.phone
    ].join(" ").toLocaleLowerCase();
    return matchesStatus && (!query || searchText.includes(query));
  });
  const rows = congregations.map((congregation) => {
    const entries = appointments.filter((item) => item.congregationId === congregation.congregationId);
    const active = entries.filter(isActiveChairman);
    const current = active[0] || null;
    const latest = entries[entries.length - 1] || null;
    const detailsAppointment = current || latest;
    const status = active.length > 1
      ? "Review required — multiple active appointments"
      : current
        ? `${current.status}${current.testOnly ? " · TEST ONLY" : ""}`
        : "Vacant";
    const action = makeElement("div", "", "governor-module-actions");
    if (active.length > 1) {
      action.append(makeElement("span", "Resolve duplicate records before registering", "governor-status pending"));
    } else if (current) {
      action.append(makeButton("Replace Chairman", () => {
        chairmanFormState.set(area.governorAreaId, {
          congregationId: congregation.congregationId,
          replacesAppointmentKey: current.key
        });
        renderGovernorModule(area, view);
      }, true));
    } else {
      action.append(makeButton("+ Register Chairman", () => {
        chairmanFormState.set(area.governorAreaId, {
          congregationId: congregation.congregationId,
          replacesAppointmentKey: ""
        });
        renderGovernorModule(area, view);
      }, true));
    }
    return [
      congregation.name,
      current?.name || "Vacant",
      current?.email || "—",
      current?.phone || "—",
      status,
      current ? accountPreparationStatus(current, data) : "Not prepared",
      detailsAppointment ? chairmanDetails(detailsAppointment, data) : "—",
      action
    ];
  });
  addTable(panel, [
    "Congregation",
    "Chairman",
    "Email",
    "Phone",
    "Appointment status",
    "Account preparation",
    "Details / history",
    "Action"
  ], rows, "No congregations match these filters.");
  if (formState) {
    renderChairmanRegistrationForm(container, area, data, formState);
  }
  const feedback = chairmanFeedback.get(area.governorAreaId);
  if (feedback) addNote(panel, feedback);
  addNote(panel, "Account status is local-only. No password is generated or stored; a trusted Firebase Admin SDK backend is required to create users, assign roles, and securely issue initial credentials.");
  container.append(panel);

  const historyPanel = makePanel(
    "Chairman appointment history",
    "Replacements remain in history. Existing legacy leadership data is displayed but is not modified."
  );
  const historyRows = appointments
    .filter((item) => !query || [
      item.congregation,
      item.name,
      item.email,
      item.phone
    ].join(" ").toLocaleLowerCase().includes(query))
    .map((item) => [
      item.congregation,
      item.name,
      item.email,
      item.phone,
      formatDate(item.appointmentDate || item.updatedAt),
      item.status,
      accountPreparationStatus(item, data),
      chairmanDetails(item, data)
    ]);
  addTable(historyPanel, [
    "Congregation",
    "Chairman",
    "Email",
    "Phone",
    "Appointment date",
    "Status",
    "Account preparation",
    "Details"
  ], historyRows, "No Chairman appointment records are recorded for this Governor Area.");
  container.append(historyPanel);
}

function renderLeadershipAppointments(container, area, data, view) {
  if (view === "leadership-appoint") {
    renderChairmanAppointments(container, area, data);
    return;
  }
  const appointments = getAppointments(data, area);
  if (view === "leadership-all") {
    const state = getFilters(area, view, { congregationId: "" });
    const selected = area.congregations.find((item) => item.congregationId === state.congregationId);
    if (selected) {
      const panel = makePanel(`${selected.name} leadership`, "Only explicit appointment records linked to this congregation are shown.");
      panel.append(makeButton("Back to leadership list", () => updateFilter(area, view, "congregationId", ""), true));
      const entries = appointments.filter((item) => item.congregationId === selected.congregationId);
      addStats(panel, [["Recorded appointments", entries.length, "Actual local appointment records"]]);
      addTable(panel, ["Position", "Appointee", "Status", "Source"],
        entries.map((item) => [item.position, item.name, item.status, item.source]),
        `No leadership appointments are recorded for ${selected.name}.`);
      container.append(panel);
      return;
    }

    const panel = makePanel("Village leadership by congregation", "Select a congregation to inspect only its explicit leadership appointment records.");
    addTable(panel, ["Congregation", "Recorded appointments", "Positions and appointees", "Action"],
      area.congregations.map((congregation) => {
        const entries = appointments.filter((item) => item.congregationId === congregation.congregationId);
        return [
          congregation.name,
          entries.length,
          entries.map((item) => `${item.position}: ${item.name}`).join("; ") || "No explicit appointments recorded",
          makeButton("View leadership", () => updateFilter(area, view, "congregationId", congregation.congregationId), true)
        ];
      }),
      "No congregation directory entries are available.");
    container.append(panel);
    return;
  }

  const panel = makePanel("Appointment records", "Read-only review. Current Governor permissions do not enable appointment or removal actions.");
  container.append(panel);
}

function renderLeadershipVacancies(container, area, data) {
  const panel = makePanel("Explicit vacancy records", "A position is shown as vacant only when an operational record explicitly marks it vacant or unfilled.");
  const vacancies = getVacancies(data, area);
  addTable(panel, ["Congregation", "Position", "Status", "Updated"],
    vacancies.map((item) => [item.congregation, item.position, item.status, formatDate(item.updatedAt)]),
    "No explicit leadership vacancy records are available. Empty positions are not inferred from missing appointments.");
  container.append(panel);
}

function renderLeadershipDirectory(container, area, data) {
  const view = "leadership-directory";
  const state = getFilters(area, view, { congregationId: "", position: "" });
  const appointments = getAppointments(data, area);
  const positions = [...new Set(appointments.map((item) => item.position))].sort();
  const panel = makePanel("Area leadership directory", "The directory includes only explicit local appointment fields.");
  const filters = addFilterBar(panel);
  addSelectFilter(filters, "Congregation", congregationOptions(area), state.congregationId, (value) => updateFilter(area, view, "congregationId", value));
  addSelectFilter(filters, "Position", [
    { value: "", label: "All positions" },
    ...positions.map((position) => ({ value: position, label: position }))
  ], state.position, (value) => updateFilter(area, view, "position", value));
  const filtered = appointments.filter((item) =>
    (!state.congregationId || item.congregationId === state.congregationId) &&
    (!state.position || item.position === state.position)
  );
  addTable(panel, ["Congregation", "Position", "Name", "Phone", "Email", "Status"],
    filtered.map((item) => [item.congregation, item.position, item.name, item.phone, item.email, item.status]),
    "No leadership directory records match these filters.");
  container.append(panel);
}

function operationalRecordStatus(records) {
  if (!records.length) return "Not registered in local store";
  if (records.length > 1) return `${records.length} local records (review duplicates)`;
  const record = records[0];
  return record.approvalStatus || record.status || (record.active === false ? "Inactive" : "Registered locally; approval unverified");
}

function renderAllVillages(container, area, data) {
  const panel = makePanel("All directory entries", "This list comes from the default reference directory; registration and approval are separate operational facts.");
  addTable(panel, ["Congregation", "Directory ID", "Operational registration", "Approval status"],
    area.congregations.map((congregation) => {
      const records = matchingOperationalCongregations(area, data, congregation);
      return [
        congregation.name,
        congregation.congregationId,
        operationalRecordStatus(records),
        records.length === 1 ? records[0].approvalStatus || (records[0].approved === true ? "Approved" : "Not verified") : "Not verified"
      ];
    }),
    "No reference directory entries are available.");
  container.append(panel);
}

function isApproved(record) {
  return record.approved === true ||
    String(record.approvalStatus || "").toLowerCase() === "approved" ||
    String(record.status || "").toLowerCase() === "approved";
}

function renderApprovedVillages(container, area, data) {
  const panel = makePanel("Approved and proposed congregations", "Approval is shown only when explicitly recorded; pending local proposals are listed separately and are not approved.");
  const approved = data.congregationRecords.filter(isApproved);
  addTable(panel, ["Congregation", "Governor Area", "Approval status", "Approved at"],
    approved.map((record) => [
      recordCongregation(record, area)?.name || record.name || "Unmatched congregation record",
      area.name,
      record.approvalStatus || record.status || "Approved",
      formatDate(record.approvedAt || record.updatedAt)
    ]),
    "No explicitly approved congregation records are available in this browser.");
  const proposals = data.proposals.filter((proposal) =>
    !["approved", "rejected", "withdrawn"].includes(String(proposal.status || "").toLowerCase())
  );
  addTable(panel, ["Proposed congregation", "Status", "Reason", "Created"],
    proposals.map((proposal) => [
      proposal.requestedName || proposal.name || "Name not recorded",
      proposal.status || "Pending review",
      proposal.reason || "—",
      formatDate(proposal.createdAt)
    ]),
    "No pending proposals are recorded for this Governor Area.");
  container.append(panel);
}

function readProposals() {
  return readLocalArray(LOCAL_PROPOSALS_KEY, "proposals", "Local village proposals").records;
}

function saveProposals(records) {
  let raw;
  try {
    raw = window.localStorage.getItem(LOCAL_PROPOSALS_KEY);
    let payload = records;
    if (raw !== null) {
      const existing = JSON.parse(raw);
      if (!Array.isArray(existing) && existing && typeof existing === "object") {
        payload = { ...existing, proposals: records };
      }
    }
    window.localStorage.setItem(LOCAL_PROPOSALS_KEY, JSON.stringify(payload));
  } catch (error) {
    throw new Error(`The proposal draft could not be saved in this browser: ${error.message || "Storage unavailable"}`, { cause: error });
  }
}

function renderVillageProposal(container, area, data) {
  const panel = makePanel("New congregation proposal", "Save a local proposal draft. It is not sent to the President or approved by this screen.");
  const form = makeElement("form", "", "governor-module-form");
  const nameLabel = makeElement("label", "", "full-row");
  nameLabel.append(makeElement("span", "Proposed congregation name"));
  const nameInput = document.createElement("input");
  nameInput.name = "name";
  nameInput.required = true;
  nameInput.maxLength = 120;
  nameLabel.append(nameInput);
  const reasonLabel = makeElement("label", "", "full-row");
  reasonLabel.append(makeElement("span", "Reason for proposal"));
  const reasonInput = document.createElement("textarea");
  reasonInput.name = "reason";
  reasonInput.required = true;
  reasonInput.maxLength = 1000;
  reasonLabel.append(reasonInput);
  const submit = makeElement("button", "Save local proposal draft");
  submit.type = "submit";
  submit.className = "full-row";
  form.append(nameLabel, reasonLabel, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const reason = reasonInput.value.trim();
    if (!name || !reason) return;
    if (area.congregations.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      proposalFeedback.set(area.governorAreaId, `${name} already appears in the default directory; no proposal draft was saved.`);
      renderGovernorModule(area, "village-propose");
      return;
    }
    try {
      const proposals = readProposals();
      proposals.push({
        proposalId: makeId("local-proposal"),
        requestedName: name,
        reason,
        governorAreaId: area.governorAreaId,
        status: "Pending President review",
        localOnly: true,
        createdAt: new Date().toISOString()
      });
      saveProposals(proposals);
      proposalFeedback.set(area.governorAreaId, `Saved a local proposal draft for ${name}. It has not been sent to the President.`);
      renderGovernorModule(area, "village-propose");
    } catch (error) {
      console.error("Could not save Governor proposal:", error);
      proposalFeedback.set(area.governorAreaId, error.message || "Proposal draft could not be saved.");
      renderGovernorModule(area, "village-propose");
    }
  });
  panel.append(form);
  const feedback = proposalFeedback.get(area.governorAreaId);
  if (feedback) addNote(panel, feedback);
  addTable(panel, ["Proposed name", "Reason", "Status", "Created"],
    data.proposals.map((proposal) => [
      proposal.requestedName || proposal.name || "Name not recorded",
      proposal.reason || "—",
      proposal.status || "Draft",
      formatDate(proposal.createdAt)
    ]),
    "No local proposal drafts are recorded for this Governor Area.");
  addNote(panel, "A Governor may propose a congregation but cannot approve it. This browser-only draft is not a secure submission workflow.");
  container.append(panel);
}

function renderVillageDirectory(container, area, data) {
  const view = "village-directory";
  const state = getFilters(area, view, { congregationId: "" });
  const selected = area.congregations.find((item) => item.congregationId === state.congregationId);
  if (selected) {
    const panel = makePanel(selected.name, "Directory details and matching local counts. A directory entry is not itself a registration record.");
    panel.append(makeButton("Back to directory", () => updateFilter(area, view, "congregationId", ""), true));
    const operational = matchingOperationalCongregations(area, data, selected);
    const members = membersForCongregation(data.members, area, selected);
    const sessions = sessionsForCongregation(data.sessions, area, selected);
    const guests = guestsFromSessions(sessions, area);
    addStats(panel, [
      ["Operational records", operational.length, "Local congregation records"],
      ["Members", members.length, "Explicitly linked member records"],
      ["Attendance sessions", sessions.length, "Explicitly linked sessions"],
      ["Guests", guests.length, "Guest entries in scoped sessions"]
    ]);
    addTable(panel, ["Record", "Value"], [
      ["Directory ID", selected.congregationId],
      ["Governor Area", area.name],
      ["Registration", operationalRecordStatus(operational)],
      ["Approval", operational.length === 1 ? operational[0].approvalStatus || (operational[0].approved === true ? "Approved" : "Not verified") : "Not verified"]
    ], "No detail records are available.");
    container.append(panel);
    return;
  }
  const panel = makePanel("Governor Area directory", "Select an entry to inspect its exact directory ID and linked local operational records.");
  addTable(panel, ["Congregation", "Registration status", "Inspect"],
    area.congregations.map((congregation) => [
      congregation.name,
      operationalRecordStatus(matchingOperationalCongregations(area, data, congregation)),
      makeButton("Open", () => updateFilter(area, view, "congregationId", congregation.congregationId), true)
    ]),
    "No directory entries are available.");
  container.append(panel);
}

function renderMembershipGrowth(container, area, data) {
  const byMonth = new Map();
  for (const member of data.members) {
    const date = new Date(member.registeredAt || member.dateJoined || "");
    if (!Number.isFinite(date.getTime())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    byMonth.set(key, (byMonth.get(key) || 0) + 1);
  }
  const panel = makePanel("Dated registrations by month", "No growth curve is estimated from undated or unlinked member records.");
  addStats(panel, statsForMembers(area, data));
  addTable(panel, ["Month", "New member registrations"],
    [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)),
    "No dated, area-scoped member registrations are available.");
  const distribution = area.congregations.map((congregation) => [
    congregation.name,
    membersForCongregation(data.members, area, congregation).length
  ]);
  addTable(panel, ["Congregation", "Current linked member records"], distribution,
    "No default directory entries are available.");
  container.append(panel);
}

function renderAttendanceIntelligence(container, area, data) {
  const panel = makePanel("Attendance by month", "Counts come from linked sessions; unmarked and disputed entries are not included as confirmed attendance.");
  const months = new Map();
  for (const session of data.sessions) {
    const month = String(session.date || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const counts = sessionCounts(session);
    const current = months.get(month) || { sessions: 0, present: 0, absent: 0, review: 0, guests: 0 };
    current.sessions += 1;
    current.present += counts.present;
    current.absent += counts.absent;
    current.review += counts.underReview;
    current.guests += counts.guests;
    months.set(month, current);
  }
  addTable(panel, ["Month", "Sessions", "Present / Late", "Absent", "Under Review", "Guests", "Confirmed rate"],
    [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, counts]) => [
      month,
      counts.sessions,
      counts.present,
      counts.absent,
      counts.review,
      counts.guests,
      counts.present + counts.absent ? `${Math.round(counts.present / (counts.present + counts.absent) * 100)}%` : "—"
    ]),
    "No dated Shabbat sessions are available for this Governor Area.");
  container.append(panel);
}

function monitoringItems(area, data) {
  const items = [];
  for (const proposal of data.proposals) {
    if (["approved", "rejected", "withdrawn"].includes(String(proposal.status || "").toLowerCase())) continue;
    items.push({
      date: proposal.createdAt || "",
      type: "Proposal draft",
      item: proposal.requestedName || proposal.name || "Unnamed proposal",
      status: proposal.status || "Pending review"
    });
  }
  for (const session of data.sessions) {
    if (["Open", "Completed"].includes(session.status)) {
      items.push({
        date: session.date || "",
        type: "Incomplete Shabbat session",
        item: recordCongregation(session, area)?.name || "Unassigned congregation",
        status: session.status
      });
    }
    for (const member of sessionMembers(session)) {
      if (member.dispute && !member.dispute.resolvedAt) {
        items.push({
          date: session.date || "",
          type: "Attendance dispute",
          item: memberName(member),
          status: member.dispute.reason || "Reason not recorded"
        });
      }
    }
  }
  for (const vacancy of getVacancies(data, area)) {
    items.push({
      date: vacancy.updatedAt,
      type: "Recorded leadership vacancy",
      item: `${vacancy.congregation} · ${vacancy.position}`,
      status: vacancy.status
    });
  }
  return items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function notificationItems(area, data) {
  const items = monitoringItems(area, data);
  for (const change of membershipChanges(data, area)) {
    if (!change.date) continue;
    items.push({
      date: change.date,
      type: change.type,
      item: `${change.member} · ${change.congregation}`,
      status: change.membershipId
    });
  }
  for (const appointment of getAppointments(data, area)) {
    if (!appointment.updatedAt) continue;
    items.push({
      date: appointment.updatedAt,
      type: "Leadership appointment update",
      item: `${appointment.congregation} · ${appointment.position}: ${appointment.name}`,
      status: appointment.status
    });
  }
  return items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function renderAreaMonitoring(container, area, data) {
  const summary = areaSummary(area, data);
  const items = monitoringItems(area, data);
  const vacancies = getVacancies(data, area);
  const attendance = `${summary.present} present / ${summary.absent} absent`;
  const panel = makePanel("Area monitoring", "Only pending items found in linked local records are listed; no alerts are generated from missing data.");
  addStats(panel, [
    ["Congregation directory entries", area.congregations.length, "Reference entries"],
    ["Operational congregation records", data.congregationRecords.length, "Local records"],
    ["Registered members", data.members.length, `${summary.active} active · ${summary.inactive} inactive`],
    ["Leadership appointments", summary.appointments.length, "Explicit local appointment fields"],
    ["Shabbat attendance", attendance, `${data.sessions.length} scoped sessions`],
    ["Guests", summary.guests.length, "Guests in linked attendance sessions"],
    ["Pending proposal drafts", summary.proposals.length, "Awaiting external review"],
    ["Recorded vacancies", vacancies.length, "Explicit vacant or unfilled records"],
    ["Attendance disputes", summary.reviewed, "Unresolved records"],
    ["Pending matters", items.length, "Derived from recorded proposals, vacancies, disputes, and sessions"]
  ]);
  addTable(panel, ["Date", "Matter", "Record", "Status"], items.map((item) => [
    formatDate(item.date), item.type, item.item, item.status
  ]), "No pending matters are recorded for this area.");
  container.append(panel);
}

function renderNotifications(container, area, data) {
  const panel = makePanel("Area notifications", "Entries come from recorded proposals, dated membership activity, dated appointments, and attendance records. No separate notification service is connected.");
  const items = notificationItems(area, data);
  addTable(panel, ["Date", "Notification", "Related record", "Status"],
    items.map((item) => [formatDate(item.date), item.type, item.item, item.status]),
    "No area notifications are available in the local records.");
  container.append(panel);
}

function renderSettings(container, area) {
  const panel = makePanel("Governor settings and permissions", "This view documents role boundaries; it does not change accounts or permissions.");
  addTable(panel, ["Permission area", "Current prototype boundary"], [
    ["Geographic scope", `Selected Governor context: ${area.name}. Production access must use the authenticated Governor Area assignment.`],
    ["Congregation creation", "Not enabled for the Governor role."],
    ["Leadership appointments", "Review only. Appointment and removal actions are not enabled for the Governor role."],
    ["Village proposals", "A local draft may be saved for later President review; it is not transmitted or approved here."],
    ["Approval authority", "The President is responsible for approval. The Governor view has no approval control."],
    ["Other Governor Areas", "No records from another area are included by the local scope filters."],
    ["Authentication and rules", "Local development access does not verify identity. Firebase authentication and database rules were not changed."]
  ], "No permission information is available.");
  container.append(panel);
}

export function renderGovernorOverview(area) {
  const data = getAreaData(area);
  renderOverview(area, data);
}

export function renderGovernorModule(area, view) {
  const content = byId("governorModuleContent");
  const title = byId("governorModuleTitle");
  const description = byId("governorModuleDescription");
  const scope = byId("governorModuleScopeLabel");
  const notice = byId("governorModuleNotice");
  if (!content || !title || !description || !scope || !notice) return;

  const info = VIEW_INFO[view];
  if (!info) {
    content.replaceChildren();
    title.textContent = "Governor Workspace";
    description.textContent = "Select a Governor sidebar item to open its view.";
    scope.textContent = area.name;
    content.dataset.governorView = "";
    addEmptyState(content, "No Governor view is selected.");
    return;
  }
  const data = getAreaData(area);
  title.textContent = info[0];
  description.textContent = info[1];
  scope.textContent = area.name;
  content.dataset.governorView = view;
  notice.textContent = `${area.name} only. Operational records are included only when their area or congregation ID matches.${data.errors.length ? ` ${data.errors.join(" ")}` : ""}`;
  notice.classList.toggle("error", data.errors.length > 0);
  content.replaceChildren();

  switch (view) {
    case "report-area":
      renderAreaReport(content, area, data);
      break;
    case "report-village":
    case "intelligence-villages":
      renderVillagePerformance(content, area, data, view);
      break;
    case "report-membership":
      renderMembershipReport(content, area, data);
      break;
    case "report-attendance":
    case "intelligence-attendance":
      renderAttendanceReport(content, area, data, view);
      break;
    case "report-guests":
      renderGuestReport(content, area, data);
      break;
    case "leadership-all":
    case "leadership-appoint":
      renderLeadershipAppointments(content, area, data, view);
      break;
    case "leadership-vacancies":
      renderLeadershipVacancies(content, area, data);
      break;
    case "leadership-directory":
      renderLeadershipDirectory(content, area, data);
      break;
    case "villages-all":
      renderAllVillages(content, area, data);
      break;
    case "villages-approved":
      renderApprovedVillages(content, area, data);
      break;
    case "village-propose":
      renderVillageProposal(content, area, data);
      break;
    case "village-directory":
      renderVillageDirectory(content, area, data);
      break;
    case "membership-all":
      renderAllMembers(content, area, data);
      break;
    case "membership-village":
      renderMembersByVillage(content, area, data);
      break;
    case "membership-changes":
      renderMembershipChanges(content, area, data);
      break;
    case "intelligence-growth":
      renderMembershipGrowth(content, area, data);
      break;
    case "intelligence-monitoring":
      renderAreaMonitoring(content, area, data);
      break;
    case "notifications":
      renderNotifications(content, area, data);
      break;
    case "settings":
      renderSettings(content, area);
      break;
    default:
      content.append(makeElement("p", "This Governor view is not implemented.", "governor-empty-state"));
  }
}

export function refreshGovernorViews(area, view) {
  renderGovernorOverview(area);
  if (view && view !== "area-overview") renderGovernorModule(area, view);
}
