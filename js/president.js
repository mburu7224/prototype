import { GOVERNOR_AREAS } from "./data/governors.js";
import { readMembers, readAttendanceStore, formatDate } from "./storage.js";
import { readChairmanRegistry } from "./leadership.js";

const byId = (id) => document.getElementById(id);
const LOCAL_CONGREGATIONS_KEY = "churchSystemLocalTestCongregations.v1";

function readJson(key) {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error(`${key} contains invalid JSON:`, error);
    return null;
  }
}

function operationalCongregations() {
  const stored = readJson(LOCAL_CONGREGATIONS_KEY);
  const records = Array.isArray(stored) ? stored : stored?.congregations;
  return Array.isArray(records) ? records.filter((record) => record && typeof record === "object") : [];
}

function congregationById(id) {
  if (!id) return null;
  for (const area of GOVERNOR_AREAS) {
    const congregation = area.congregations.find((item) => item.congregationId === id);
    if (congregation) return { area, congregation };
  }
  return null;
}

function memberLocation(member) {
  if (member.congregationId) {
    const direct = congregationById(member.congregationId);
    if (direct) return direct;
  }
  const name = String(member.currentCongregation || member.congregation || member.congregationName || "").trim().toLocaleLowerCase();
  if (name) {
    for (const area of GOVERNOR_AREAS) {
      const congregation = area.congregations.find((item) => item.name.toLocaleLowerCase() === name);
      if (congregation) return { area, congregation };
    }
  }
  if (member.governorAreaId) {
    const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === member.governorAreaId);
    if (area) return { area, congregation: null };
  }
  return { area: null, congregation: null };
}

function safeText(value) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeStatGrid(items) {
  const grid = makeElement("div", "stat-grid president-stat-grid");
  for (const item of items) {
    const card = makeElement("article", "stat-card");
    card.append(makeElement("span", "", item.label), makeElement("strong", "", String(item.value)), makeElement("small", "", item.note));
    grid.append(card);
  }
  return grid;
}

function makeTable(headers, rows, emptyMessage) {
  const wrap = makeElement("div", "president-table-wrap");
  const table = makeElement("table", "president-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((header) => headRow.append(makeElement("th", "", header)));
  thead.append(headRow);
  const tbody = document.createElement("tbody");
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = makeElement("td", "", emptyMessage);
    cell.colSpan = headers.length;
    row.append(cell);
    tbody.append(row);
  } else {
    rows.forEach((values) => {
      const row = document.createElement("tr");
      values.forEach((value) => {
        const cell = document.createElement("td");
        if (value instanceof Node) cell.append(value);
        else cell.textContent = safeText(value);
        row.append(cell);
      });
      tbody.append(row);
    });
  }
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function getData() {
  const members = readMembers();
  const attendance = readAttendanceStore();
  const sessions = Array.isArray(attendance.sessions) ? attendance.sessions : [];
  const guests = sessions.flatMap((session) =>
    (Array.isArray(session.guests) ? session.guests : []).map((guest) => ({
      ...guest,
      sessionId: session.sessionId,
      sessionDate: session.date,
      sessionCongregation: session.congregation,
      governorAreaId: session.governorAreaId,
      congregationId: session.congregationId
    }))
  );
  let leadership;
  try {
    leadership = readChairmanRegistry();
  } catch (error) {
    console.error("Leadership records could not be read:", error);
    leadership = { registrations: [], teamRegistrations: [], appointments: [], accountPreparations: [] };
  }
  const memberRows = members.map((member) => {
    const location = memberLocation(member);
    return {
      member,
      area: location.area,
      congregation: location.congregation
    };
  });
  return { members, memberRows, sessions, guests, leadership, operationalCongregations: operationalCongregations() };
}

function activeAppointments(data) {
  return data.leadership.appointments.filter((appointment) =>
    appointment.status === "Active" || appointment.active === true);
}

function appointedChairman(congregationId, data) {
  return activeAppointments(data).find((appointment) =>
    appointment.congregationId === congregationId &&
    (appointment.position === "Chairman" || appointment.positionId === "chairman"));
}

function chairmanName(appointment, data) {
  if (!appointment) return "";
  const registration = data.leadership.registrations.find((item) => item.leadershipId === appointment.leadershipId);
  return registration?.fullName || appointment.fullName || appointment.name || "";
}

function membershipCount(congregationId, areaId, data) {
  return data.memberRows.filter(({ member, congregation, area }) =>
    congregationId
      ? congregation?.congregationId === congregationId
      : member.governorAreaId === areaId || area?.governorAreaId === areaId
  ).length;
}

function sessionLocation(session) {
  if (session.congregationId) {
    const direct = congregationById(session.congregationId);
    if (direct) return direct;
  }
  const name = String(session.congregation || "").trim().toLocaleLowerCase();
  for (const area of GOVERNOR_AREAS) {
    const congregation = area.congregations.find((item) => item.name.toLocaleLowerCase() === name);
    if (congregation) return { area, congregation };
  }
  if (session.governorAreaId) {
    const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === session.governorAreaId);
    if (area) return { area, congregation: null };
  }
  return { area: null, congregation: null };
}

function renderDashboard() {
  const data = getData();
  const activeChairmen = activeAppointments(data).filter((appointment) =>
    appointment.position === "Chairman" || appointment.positionId === "chairman");
  const activeVice = activeAppointments(data).filter((appointment) =>
    appointment.position === "Vice Chairman" || appointment.positionId === "vice_chairman");
  const activeObservers = activeAppointments(data).filter((appointment) =>
    ["Observer 1", "Observer 2", "Observer 3", "observer_1", "observer_2", "observer_3"]
      .includes(appointment.position || appointment.positionId));

  const national = byId("nationalOverviewSection");
  if (national) {
    national.replaceChildren(
      makeElement("div", "section-heading"),
    );
    const heading = national.firstElementChild;
    const copy = makeElement("div");
    copy.append(makeElement("h3", "", "National overview"), makeElement("p", "muted", "Calculated from shared local operational records."));
    heading.append(copy, makeElement("span", "live-label", "LOCAL DATA"));
    national.append(makeStatGrid([
      { label: "Governor Areas", value: GOVERNOR_AREAS.length, note: "Default reference directory" },
      { label: "Congregations", value: GOVERNOR_AREAS.reduce((sum, area) => sum + area.congregations.length, 0), note: "Default reference directory" },
      { label: "Registered Members", value: data.members.length, note: "Shared member records" },
      { label: "Active Chairmen", value: activeChairmen.length, note: "Explicit active appointments" },
      { label: "Vice Chairmen", value: activeVice.length, note: "Explicit active appointments" },
      { label: "Data-entry Observers", value: activeObservers.length, note: "Explicit active appointments" },
      { label: "Shabbat Records", value: data.sessions.length, note: "Saved attendance sessions" },
      { label: "Guest Records", value: data.guests.length, note: "Saved guest entries" }
    ]));
  }

  const modules = byId("systemModulesSection");
  if (modules) {
    modules.replaceChildren();
    const heading = makeElement("div", "section-heading");
    const copy = makeElement("div");
    copy.append(makeElement("h3", "", "National performance"), makeElement("p", "muted", "Use real records only."));
    heading.append(copy);
    modules.append(heading);
    const grid = makeElement("div", "president-performance-grid");
    const areaRows = GOVERNOR_AREAS.map((area) => ({
      label: area.name.replace(" Governor", ""),
      value: membershipCount(null, area.governorAreaId, data)
    })).sort((a, b) => b.value - a.value);
    grid.append(makeBarPanel("Membership by Governor area", areaRows));
    const present = data.sessions.reduce((sum, session) =>
      sum + (session.members || []).filter((member) => ["Present", "Late"].includes(member.rollCallStatus || member.status)).length, 0);
    const absent = data.sessions.reduce((sum, session) =>
      sum + (session.members || []).filter((member) => (member.rollCallStatus || member.status) === "Absent").length, 0);
    grid.append(makeBarPanel("Attendance totals", [
      { label: "Present / Late", value: present },
      { label: "Absent", value: absent },
      { label: "Guest entries", value: data.guests.length }
    ]));
    modules.append(grid);
  }
  byId("roleDashboardLimit")?.replaceChildren(document.createTextNode("National read access is local-prototype access only. No member, leader or attendance record is modified."));
}

function makeBarPanel(title, rows) {
  const panel = makeElement("section", "president-chart-panel");
  panel.append(makeElement("h4", "", title));
  const max = Math.max(1, ...rows.map((row) => row.value));
  for (const row of rows) {
    const entry = makeElement("div", "president-chart-row");
    const label = makeElement("span", "", row.label);
    const track = makeElement("span", "president-chart-track");
    const bar = makeElement("span", "president-chart-bar");
    bar.style.width = `${Math.max(row.value ? 3 : 0, row.value / max * 100)}%`;
    track.append(bar);
    entry.append(label, track, makeElement("strong", "", String(row.value)));
    panel.append(entry);
  }
  return panel;
}

function renderGovernorAreas() {
  const data = getData();
  const container = byId("presidentGovernorAreasContent");
  if (!container) return;
  container.replaceChildren();
  const filters = makeElement("div", "president-filter-bar");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search Governor area";
  search.className = "president-search";
  filters.append(search);
  container.append(filters);
  const detail = makeElement("section", "president-detail-panel");
  detail.id = "presidentGovernorAreaDetail";
  detail.hidden = true;
  container.append(detail);

  const draw = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const rows = GOVERNOR_AREAS
      .filter((area) => !query || area.name.toLocaleLowerCase().includes(query))
      .map((area) => {
        const appointments = activeAppointments(data).filter((appointment) => appointment.governorAreaId === area.governorAreaId);
        const chairmen = appointments.filter((appointment) => appointment.position === "Chairman" || appointment.positionId === "chairman");
        const governorAppointment = appointments.find((appointment) => appointment.position === "Governor");
        const assignedGovernors = governorAppointment ? chairmanName(governorAppointment, data) : "Not recorded";
        const operationalCongregations = data.operationalCongregations.filter((record) =>
          record.governorAreaId === area.governorAreaId ||
          area.congregations.some((item) => item.congregationId === (record.congregationId || record.villageId)));
        const members = membershipCount(null, area.governorAreaId, data);
        const button = makeElement("button", "secondary-button compact-button", "View area");
        button.type = "button";
        button.addEventListener("click", () => renderGovernorAreaDetail(area, data));
        return [
          area.name,
          assignedGovernors,
          area.congregations.length,
          members,
          operationalCongregations.length,
          chairmen.length === 1 ? "1 active Chairman" : `${chairmen.length} active Chairmen`,
          button
        ];
      });
    const old = container.querySelector(".president-table-wrap");
    old?.remove();
    container.insertBefore(makeTable(
      ["Governor area", "Assigned Governor", "Default congregations", "Members", "Operational records", "Chairmen", "Details"],
      rows,
      "No Governor areas match this search."
    ), detail);
  };
  search.addEventListener("input", draw);
  draw();
}

function renderGovernorAreaDetail(area, data) {
  const detail = byId("presidentGovernorAreaDetail");
  if (!detail) return;
  detail.hidden = false;
  detail.replaceChildren();
  detail.append(makeElement("h4", "", area.name), makeElement("p", "muted", "Default directory entries remain separate from operational records."));

  const rows = area.congregations.map((congregation) => {
    const chairman = appointedChairman(congregation.congregationId, data);
    const members = membershipCount(congregation.congregationId, null, data);
    const sessions = data.sessions.filter((session) => sessionLocation(session).congregation?.congregationId === congregation.congregationId);
    const guests = data.guests.filter((guest) => {
      const location = sessionLocation({ congregationId: guest.congregationId, governorAreaId: guest.governorAreaId, congregation: guest.sessionCongregation });
      return location.congregation?.congregationId === congregation.congregationId;
    });
    return [
      congregation.name,
      chairman ? chairmanName(chairman, data) : "Vacant",
      members,
      sessions.length,
      guests.length
    ];
  });
  detail.append(makeTable(
    ["Congregation", "Chairman", "Members", "Shabbat sessions", "Guests"],
    rows,
    "No congregations are listed for this area."
  ));
  detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderCongregations() {
  const data = getData();
  const container = byId("presidentCongregationsContent");
  if (!container) return;
  container.replaceChildren();
  const filters = makeElement("div", "president-filter-bar");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search congregation";
  search.className = "president-search";
  const areaSelect = document.createElement("select");
  areaSelect.append(new Option("All Governor areas", ""));
  GOVERNOR_AREAS.forEach((area) => areaSelect.append(new Option(area.name, area.governorAreaId)));
  filters.append(search, areaSelect);
  container.append(filters);
  const detail = makeElement("section", "president-detail-panel");
  detail.id = "presidentCongregationDetail";
  detail.hidden = true;
  container.append(detail);
  const draw = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const areaId = areaSelect.value;
    const rows = GOVERNOR_AREAS
      .filter((area) => !areaId || area.governorAreaId === areaId)
      .flatMap((area) => area.congregations
        .filter((congregation) => !query || congregation.name.toLocaleLowerCase().includes(query))
        .map((congregation) => {
          const chairman = appointedChairman(congregation.congregationId, data);
          const members = membershipCount(congregation.congregationId, null, data);
          const sessions = data.sessions.filter((session) => sessionLocation(session).congregation?.congregationId === congregation.congregationId);
          const button = makeElement("button", "secondary-button compact-button", "View details");
          button.type = "button";
          button.addEventListener("click", () => renderCongregationDetail(area, congregation, data));
          return [congregation.name, area.name, chairman ? chairmanName(chairman, data) : "Vacant", members, sessions.length, button];
        }));
    const old = container.querySelector(".president-table-wrap");
    old?.remove();
    container.insertBefore(makeTable(
      ["Congregation", "Governor area", "Chairman", "Members", "Shabbat sessions", "Details"],
      rows,
      "No congregations match these filters."
    ), detail);
  };
  search.addEventListener("input", draw);
  areaSelect.addEventListener("change", draw);
  draw();
}

function renderCongregationDetail(area, congregation, data) {
  const detail = byId("presidentCongregationDetail");
  if (!detail) return;
  detail.hidden = false;
  detail.replaceChildren();
  const chairman = appointedChairman(congregation.congregationId, data);
  const members = data.memberRows.filter((row) => row.congregation?.congregationId === congregation.congregationId);
  const sessions = data.sessions.filter((session) => sessionLocation(session).congregation?.congregationId === congregation.congregationId);
  const guests = data.guests.filter((guest) => guest.congregationId === congregation.congregationId ||
    String(guest.sessionCongregation || "").toLocaleLowerCase() === congregation.name.toLocaleLowerCase());
  detail.append(
    makeElement("h4", "", congregation.name),
    makeElement("p", "muted", `${area.name} · Chairman: ${chairman ? chairmanName(chairman, data) : "Vacant"}`),
  );
  detail.append(makeStatGrid([
    { label: "Registered members", value: members.length, note: "Shared member records" },
    { label: "Shabbat sessions", value: sessions.length, note: "Local attendance records" },
    { label: "Guest records", value: guests.length, note: "Local guest records" }
  ]));
  detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function memberId(member) {
  return member.membershipId || member.memberId || member.recordId || "—";
}

function renderMembers() {
  const data = getData();
  const container = byId("presidentMembersContent");
  const unavailable = byId("presidentMembersUnavailable");
  if (!container) return;
  container.replaceChildren();
  unavailable.hidden = data.members.length > 0;
  if (!data.members.length) {
    unavailable.hidden = false;
    unavailable.innerHTML = "<strong>No registered members</strong><p>No shared member records are currently available.</p>";
  } else {
    unavailable.hidden = true;
  }

  const filters = makeElement("div", "president-filter-bar");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search name, membership ID or phone";
  search.className = "president-search";
  const areaSelect = document.createElement("select");
  areaSelect.append(new Option("All Governor areas", ""));
  GOVERNOR_AREAS.forEach((area) => areaSelect.append(new Option(area.name, area.governorAreaId)));
  const congregationSelect = document.createElement("select");
  congregationSelect.append(new Option("All congregations", ""));
  const statusSelect = document.createElement("select");
  ["", "Active", "Inactive"].forEach((status) => statusSelect.append(new Option(status || "All statuses", status)));
  filters.append(search, areaSelect, congregationSelect, statusSelect);
  container.append(filters);

  const detail = makeElement("section", "president-detail-panel");
  detail.hidden = true;
  container.append(detail);

  const refreshCongregations = () => {
    const previous = congregationSelect.value;
    congregationSelect.replaceChildren(new Option("All congregations", ""));
    const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === areaSelect.value);
    (area ? area.congregations : GOVERNOR_AREAS.flatMap((item) => item.congregations)).forEach((congregation) =>
      congregationSelect.append(new Option(congregation.name, congregation.congregationId)));
    congregationSelect.value = [...congregationSelect.options].some((option) => option.value === previous) ? previous : "";
  };
  refreshCongregations();
  areaSelect.addEventListener("change", () => {
    refreshCongregations();
    draw();
  });

  const draw = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const areaId = areaSelect.value;
    const congregationId = congregationSelect.value;
    const status = statusSelect.value;
    const rows = data.memberRows
      .filter(({ member, area, congregation }) => {
        const memberName = String(member.fullName || member.name || "").toLocaleLowerCase();
        const id = String(memberId(member)).toLocaleLowerCase();
        const phone = String(member.phone || "").toLocaleLower();
        const matchesQuery = !query || memberName.includes(query) || id.includes(query) || phone.includes(query);
        const matchesArea = !areaId || area?.governorAreaId === areaId;
        const matchesCongregation = !congregationId || congregation?.congregationId === congregationId;
        const memberStatus = String(member.membershipStatus || member.status || "").toLocaleLowerCase();
        const matchesStatus = !status || memberStatus === status.toLocaleLowerCase();
        return matchesQuery && matchesArea && matchesCongregation && matchesStatus;
      })
      .map(({ member, area, congregation }) => {
        const button = makeElement("button", "secondary-button compact-button", "Profile");
        button.type = "button";
        button.addEventListener("click", () => {
          detail.hidden = false;
          detail.replaceChildren(
            makeElement("h4", "", member.fullName || member.name || "Unnamed member"),
            makeElement("p", "muted", `Membership ID: ${memberId(member)} · ${congregation?.name || "Congregation unverified"} · ${area?.name || "Governor area unverified"}`)
          );
          detail.append(makeStatGrid([
            { label: "Status", value: member.membershipStatus || member.status || "Unspecified", note: "Recorded status" },
            { label: "Phone", value: member.phone || "Not recorded", note: "Primary contact" },
            { label: "Date joined", value: formatDate(member.dateJoined || member.registeredAt), note: "Recorded date" }
          ]));
          detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
        return [
          member.fullName || member.name || "Unnamed member",
          memberId(member),
          congregation?.name || member.currentCongregation || "Unverified",
          area?.name || "Unverified",
          member.phone || "—",
          member.membershipStatus || member.status || "Unspecified",
          formatDate(member.dateJoined),
          button
        ];
      });
    const old = container.querySelector(".president-table-wrap");
    old?.remove();
    container.insertBefore(makeTable(
      ["Full name", "Membership ID", "Congregation", "Governor area", "Phone", "Status", "Date joined", "Details"],
      rows,
      "No members match these filters."
    ), detail);
  };
  search.addEventListener("input", draw);
  congregationSelect.addEventListener("change", draw);
  statusSelect.addEventListener("change", draw);
  draw();
}

function renderNotifications() {
  const data = getData();
  const container = byId("presidentNotificationsContent");
  if (!container) return;
  container.replaceChildren();
  const notices = [];
  data.sessions.forEach((session) => {
    if (["Open", "Completed"].includes(session.status)) {
      const location = sessionLocation(session);
      notices.push({
        title: `Shabbat session ${session.status.toLocaleLowerCase()}`,
        detail: `${location.congregation?.name || session.congregation || "Unverified congregation"} · ${formatDate(session.date)}`
      });
    }
    (Array.isArray(session.members) ? session.members : []).forEach((member) => {
      if (member.dispute && !member.dispute.resolvedAt) {
        notices.push({
          title: "Attendance dispute under review",
          detail: `${member.fullName || member.name || "Member"} · ${member.dispute.reason || "Reason not recorded"}`
        });
      }
    });
  });
  for (const appointment of activeAppointments(data)) {
    if (!appointment.appointmentDate) {
      notices.push({
        title: "Leadership appointment needs review",
        detail: `${appointment.position || "Leadership position"} · Appointment date not recorded`
      });
    }
  }
  if (!notices.length) {
    container.append(makeElement("div", "empty-state"));
    container.lastElementChild.append(
      makeElement("strong", "", "No national notifications"),
      makeElement("p", "", "No open sessions, unresolved disputes, or incomplete explicit appointments are currently recorded.")
    );
    return;
  }
  for (const notice of notices) {
    const card = makeElement("article", "president-detail-panel");
    card.append(makeElement("h4", "", notice.title), makeElement("p", "muted", notice.detail));
    container.append(card);
  }
}

function renderSettings() {
  const container = byId("presidentSettingsContent");
  if (!container) return;
  container.replaceChildren();
  const panel = makeElement("section", "president-detail-panel");
  panel.append(
    makeElement("h4", "", "President prototype settings"),
    makeElement("p", "muted", "Local development access is enabled for this browser only."),
    makeElement("p", "muted", "Default directory: browser-local JavaScript reference data."),
    makeElement("p", "muted", "Operational records: shared browser Local Storage."),
    makeElement("p", "muted", "Firebase Authentication, security rules, credentials and database accounts were not changed.")
  );
  container.append(panel);
}

function renderReports() {
  const data = getData();
  const container = byId("presidentReportsContent");
  if (!container) return;
  container.replaceChildren();
  const controls = makeElement("div", "president-filter-bar");
  const category = document.createElement("select");
  [
    ["membership", "National Membership Report"],
    ["area", "Governor Area Performance Report"],
    ["congregation", "Congregation Performance Report"],
    ["attendance", "Shabbat Attendance Report"],
    ["guests", "Guest Report"],
    ["leadership", "Leadership Report"],
    ["growth", "Membership Growth Report"],
    ["changes", "Membership Changes Report"]
  ].forEach(([value, label]) => category.append(new Option(label, value)));
  const areaSelect = document.createElement("select");
  areaSelect.append(new Option("All Governor areas", ""));
  GOVERNOR_AREAS.forEach((area) => areaSelect.append(new Option(area.name, area.governorAreaId)));
  const start = document.createElement("input");
  start.type = "date";
  const end = document.createElement("input");
  end.type = "date";
  controls.append(makeElement("label", "president-control-label", "Report"), category, makeElement("label", "president-control-label", "Governor area"), areaSelect, start, end);
  container.append(controls);
  const result = makeElement("section", "president-report-result");
  container.append(result);

  const draw = () => {
    result.replaceChildren();
    const selectedArea = areaSelect.value;
    let memberRows = data.memberRows.filter(({ area }) => !selectedArea || area?.governorAreaId === selectedArea);
    let sessions = data.sessions.filter((session) => {
      if (!selectedArea) return true;
      return sessionLocation(session).area?.governorAreaId === selectedArea;
    });
    if (start.value || end.value) {
      memberRows = memberRows.filter(({ member }) => {
        const date = String(member.registeredAt || member.dateJoined || "").slice(0, 10);
        return (!start.value || date >= start.value) && (!end.value || date <= end.value);
      });
      sessions = sessions.filter((session) =>
        (!start.value || session.date >= start.value) && (!end.value || session.date <= end.value));
    }

    let title = category.selectedOptions[0].textContent;
    let headers = [];
    let rows = [];
    if (category.value === "membership" || category.value === "growth") {
      headers = ["Governor area", "Congregation", "Membership ID", "Member", "Status", "Date joined"];
      rows = memberRows.map(({ member, area, congregation }) => [
        area?.name || "Unverified", congregation?.name || member.currentCongregation || "Unverified",
        memberId(member), member.fullName || member.name, member.membershipStatus || member.status || "Unspecified",
        formatDate(member.dateJoined)
      ]);
    } else if (category.value === "area") {
      headers = ["Governor area", "Members", "Sessions", "Guests", "Active Chairmen"];
      rows = GOVERNOR_AREAS.filter((area) => !selectedArea || area.governorAreaId === selectedArea).map((area) => [
        area.name,
        membershipCount(null, area.governorAreaId, data),
        sessions.filter((session) => sessionLocation(session).area?.governorAreaId === area.governorAreaId).length,
        data.guests.filter((guest) => {
          const location = sessionLocation({ congregationId: guest.congregationId, governorAreaId: guest.governorAreaId, congregation: guest.sessionCongregation });
          return location.area?.governorAreaId === area.governorAreaId;
        }).length,
        activeAppointments(data).filter((appointment) => appointment.governorAreaId === area.governorAreaId &&
          (appointment.position === "Chairman" || appointment.positionId === "chairman")).length
      ]);
    } else if (category.value === "congregation") {
      headers = ["Congregation", "Governor area", "Members", "Sessions", "Guests"];
      rows = GOVERNOR_AREAS.filter((area) => !selectedArea || area.governorAreaId === selectedArea).flatMap((area) =>
        area.congregations.map((congregation) => [
          congregation.name,
          area.name,
          membershipCount(congregation.congregationId, null, data),
          sessions.filter((session) => sessionLocation(session).congregation?.congregationId === congregation.congregationId).length,
          data.guests.filter((guest) => String(guest.sessionCongregation || "").toLocaleLowerCase() === congregation.name.toLocaleLowerCase() ||
            guest.congregationId === congregation.congregationId).length
        ]));
    } else if (category.value === "attendance") {
      headers = ["Session date", "Congregation", "Governor area", "Status", "Present / Late", "Absent", "Guests"];
      rows = sessions.map((session) => {
        const location = sessionLocation(session);
        const members = Array.isArray(session.members) ? session.members : [];
        return [
          formatDate(session.date),
          location.congregation?.name || session.congregation || "Unverified",
          location.area?.name || "Unverified",
          session.status || "Open",
          members.filter((member) => ["Present", "Late"].includes(member.rollCallStatus || member.status)).length,
          members.filter((member) => (member.rollCallStatus || member.status) === "Absent").length,
          (session.guests || []).length
        ];
      });
    } else if (category.value === "guests") {
      headers = ["Guest", "Phone", "Session date", "Congregation", "Governor area", "Status"];
      rows = data.guests
        .filter((guest) => !selectedArea || sessionLocation({
          congregationId: guest.congregationId,
          governorAreaId: guest.governorAreaId,
          congregation: guest.sessionCongregation
        }).area?.governorAreaId === selectedArea)
        .filter((guest) => (!start.value || String(guest.sessionDate || "").slice(0, 10) >= start.value) &&
          (!end.value || String(guest.sessionDate || "").slice(0, 10) <= end.value))
        .map((guest) => {
          const location = sessionLocation({ congregationId: guest.congregationId, governorAreaId: guest.governorAreaId, congregation: guest.sessionCongregation });
          return [guest.fullName, guest.phone, formatDate(guest.sessionDate), location.congregation?.name || guest.sessionCongregation || "Unverified", location.area?.name || "Unverified", guest.status || "Present"];
        });
    } else if (category.value === "leadership") {
      headers = ["Governor area", "Congregation", "Position", "Name", "Status", "Appointment date"];
      rows = activeAppointments(data)
        .filter((appointment) => !selectedArea || appointment.governorAreaId === selectedArea)
        .map((appointment) => {
          const location = congregationById(appointment.congregationId);
          const registration = [...data.leadership.registrations, ...data.leadership.teamRegistrations]
            .find((item) => item.leadershipId === appointment.leadershipId);
          return [
            location?.area.name || "Unverified",
            location?.congregation.name || "Unverified",
            appointment.position || appointment.positionId,
            registration?.fullName || appointment.fullName || "Name not recorded",
            appointment.status || "Active",
            formatDate(appointment.appointmentDate)
          ];
        });
    } else if (category.value === "changes") {
      headers = ["Date", "Membership ID", "Member", "Congregation", "Governor area", "Change"];
      rows = memberRows.map(({ member, area, congregation }) => [
        formatDate(member.registeredAt || member.dateJoined),
        memberId(member),
        member.fullName || member.name,
        congregation?.name || member.currentCongregation || "Unverified",
        area?.name || "Unverified",
        "Membership record registered"
      ]);
    }
    result.append(makeElement("h4", "", title));
    result.append(makeTable(headers, rows, "No records match this report."));
  };
  category.addEventListener("change", draw);
  areaSelect.addEventListener("change", draw);
  start.addEventListener("change", draw);
  end.addEventListener("change", draw);
  draw();
}

export function initializePresidentDashboard() {
  byId("genericReportsFallback")?.classList.add("hidden");
  byId("chairmanReportsView")?.classList.add("hidden");
  byId("presidentReportsView")?.removeAttribute("hidden");
  renderDashboard();
  renderGovernorAreas();
  renderCongregations();
  renderMembers();
  renderReports();
  renderNotifications();
  renderSettings();
  window.addEventListener("storage", () => {
    renderDashboard();
    renderGovernorAreas();
    renderCongregations();
    renderMembers();
    renderReports();
    renderNotifications();
    renderSettings();
  });
}
