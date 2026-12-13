import { GOVERNOR_AREAS } from "./data/governors.js";
import {
  assertPermission,
  filterByAccessScope,
  getDataAccessContext,
  hasPermission
} from "./permissions.js";
import { formatDate, makeId, text, todayValue } from "./storage.js";

const POSITIONS = [
  { id: "chairman", label: "Chairman", registrar: "Governor" },
  { id: "vice_chairman", label: "Vice Chairman", registrar: "Chairman", role: "vice_chairman" },
  { id: "observer_1", label: "Observer 1", registrar: "Chairman", role: "observer" },
  { id: "observer_2", label: "Observer 2", registrar: "Chairman", role: "observer" },
  { id: "observer_3", label: "Observer 3", registrar: "Chairman", role: "observer" }
];
const byId = (id) => document.getElementById(id);
const REGISTRATION_COLLECTION = {
  key: "churchSystemLocalTestChairmanRegistrations.v1",
  property: "registrations",
  label: "Chairman registration records"
};
const TEAM_REGISTRATION_COLLECTION = {
  key: "churchSystemLocalTestTeamLeaderRegistrations.v1",
  property: "registrations",
  label: "Congregation team-leader registration records"
};
const APPOINTMENT_COLLECTION = {
  key: "churchSystemLocalTestLeadershipAppointments.v1",
  property: "appointments",
  label: "Leadership appointment records"
};
const ACCOUNT_COLLECTION = {
  key: "churchSystemLocalTestAccountPreparations.v1",
  property: "accountPreparations",
  label: "Account preparation records"
};
let selectedTeamPosition = "";
let teamFormState = null;
let leadershipFeedback = "";

function readCollection(collection) {
  let raw;
  try {
    raw = window.localStorage.getItem(collection.key);
  } catch (error) {
    throw new Error(`${collection.label} could not be read from browser storage.`, { cause: error });
  }
  if (raw === null) return { raw, records: [], wrapper: null };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${collection.label} contains invalid JSON and was not changed.`, { cause: error });
  }
  const records = Array.isArray(parsed) ? parsed : parsed?.[collection.property];
  if (!Array.isArray(records) || records.some((record) => !record || typeof record !== "object" || Array.isArray(record))) {
    throw new Error(`${collection.label} has an unsupported saved structure.`);
  }
  return { raw, records, wrapper: Array.isArray(parsed) ? null : parsed };
}

function serializeCollection(collection, snapshot, records) {
  return JSON.stringify(snapshot.wrapper === null
    ? records
    : { ...snapshot.wrapper, [collection.property]: records });
}

function commitCollections(collections, label) {
  const written = [];
  try {
    for (const item of collections) {
      const serialized = serializeCollection(item.definition, item.snapshot, item.records);
      window.localStorage.setItem(item.definition.key, serialized);
      written.push({ ...item, serialized });
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const item of written.reverse()) {
      try {
        if (window.localStorage.getItem(item.definition.key) !== item.serialized) {
          throw new Error(`${item.definition.label} changed concurrently and was not overwritten during rollback.`);
        }
        if (item.snapshot.raw === null) window.localStorage.removeItem(item.definition.key);
        else window.localStorage.setItem(item.definition.key, item.snapshot.raw);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    const details = rollbackErrors.length
      ? " Some previous records could not be restored; inspect browser storage before continuing."
      : "";
    throw new Error(`${label} could not be saved to this browser.${details}`, { cause: error });
  }
}

export function readChairmanRegistry() {
  const context = getDataAccessContext();
  assertPermission(context.role === "governor" ? "leadership:area-read" : "leadership:read");
  const registrations = readCollection(REGISTRATION_COLLECTION).records;
  const teamRegistrations = readCollection(TEAM_REGISTRATION_COLLECTION).records;
  const appointments = readCollection(APPOINTMENT_COLLECTION).records;
  const accountPreparations = readCollection(ACCOUNT_COLLECTION).records;
  return {
    registrations: filterByAccessScope(registrations),
    teamRegistrations: filterByAccessScope(teamRegistrations),
    appointments: filterByAccessScope(appointments),
    accountPreparations: filterByAccessScope(accountPreparations)
  };
}

export function resolveLocalChairmanPreview() {
  const registrations = readCollection(REGISTRATION_COLLECTION).records;
  const appointments = readCollection(APPOINTMENT_COLLECTION).records;
  const activeTestChairmen = appointments.filter((appointment) =>
    appointment.position === "Chairman" &&
    appointment.status === "Active" &&
    appointment.testOnly === true &&
    Boolean(appointment.governorAreaId && appointment.congregationId)
  );
  if (activeTestChairmen.length !== 1) {
    return {
      mode: "local-development",
      role: "chairman",
      assignmentError: activeTestChairmen.length
        ? "More than one TEST ONLY Chairman is active. The local Chairman preview requires exactly one test assignment."
        : "No assigned congregation is available. Register a TEST ONLY Chairman from the Governor view to exercise this preview."
    };
  }
  const appointment = activeTestChairmen[0];
  const registration = registrations.find((item) =>
    item.leadershipId === appointment.leadershipId &&
    item.governorAreaId === appointment.governorAreaId &&
    item.congregationId === appointment.congregationId &&
    item.testOnly === true
  );
  const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === appointment.governorAreaId);
  const congregation = area?.congregations.find((item) => item.congregationId === appointment.congregationId);
  if (!registration || !congregation || congregation.governorAreaId !== appointment.governorAreaId) {
    return {
      mode: "local-development",
      role: "chairman",
      assignmentError: "The TEST ONLY Chairman record does not match the reference directory. No team appointments are available."
    };
  }
  return {
    mode: "test-only",
    role: "chairman",
    userId: "",
    fullName: registration.fullName,
    scope: {
      governorAreaId: appointment.governorAreaId,
      congregationId: appointment.congregationId
    },
    testOnly: true
  };
}

export function saveChairmanRegistrationBundle(bundle) {
  if (!bundle || typeof bundle !== "object") {
    throw new Error("Chairman registration details are missing.");
  }
  const { registration, appointment, accountPreparation, replacesAppointmentKey, replacementReason } = bundle;
  if (!registration || !appointment || !accountPreparation) {
    throw new Error("Chairman registration, appointment, and account-preparation details are all required.");
  }
  const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === registration?.governorAreaId);
  const congregation = area?.congregations.find((item) => item.congregationId === registration?.congregationId);
  if (!area || !congregation || congregation.governorAreaId !== registration.governorAreaId) {
    throw new Error("The selected congregation is not part of this Governor Area.");
  }
  assertPermission("chairman:register", {
    governorAreaId: area.governorAreaId,
    congregationId: congregation.congregationId
  });
  if (
    !registration.registrationId ||
    !registration.leadershipId ||
    !appointment.appointmentId ||
    !accountPreparation.accountPreparationId ||
    !accountPreparation.leadershipId ||
    appointment.leadershipId !== registration.leadershipId ||
    accountPreparation.leadershipId !== registration.leadershipId ||
    appointment.governorAreaId !== area.governorAreaId ||
    accountPreparation.governorAreaId !== area.governorAreaId ||
    appointment.congregationId !== congregation.congregationId ||
    accountPreparation.congregationId !== congregation.congregationId ||
    accountPreparation.role !== "chairman" ||
    accountPreparation.status !== "awaiting-secure-provisioning" ||
    accountPreparation.userId !== null ||
    accountPreparation.initialCredentialStatus !== "not-generated" ||
    !accountPreparation.email?.trim() ||
    accountPreparation.email?.trim().toLocaleLowerCase() !== registration.email?.trim().toLocaleLowerCase() ||
    appointment.position !== "Chairman" ||
    appointment.status !== "Active" ||
    !appointment.appointmentDate ||
    !registration.fullName?.trim() ||
    !registration.phone?.trim() ||
    !registration.email?.trim() ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registration.email.trim())
  ) {
    throw new Error("The Chairman registration, appointment, or account-preparation record is incomplete or inconsistent.");
  }
  if ("password" in accountPreparation || "initialPassword" in accountPreparation || "credential" in accountPreparation) {
    throw new Error("Passwords and credentials must not be stored in local records.");
  }

  const registrationSnapshot = readCollection(REGISTRATION_COLLECTION);
  const teamRegistrationSnapshot = readCollection(TEAM_REGISTRATION_COLLECTION);
  const appointmentSnapshot = readCollection(APPOINTMENT_COLLECTION);
  const accountSnapshot = readCollection(ACCOUNT_COLLECTION);
  const normalizedEmail = registration.email.trim().toLocaleLowerCase();
  if ([...registrationSnapshot.records, ...teamRegistrationSnapshot.records]
    .some((record) => String(record.email || "").trim().toLocaleLowerCase() === normalizedEmail)) {
    throw new Error("This email already has a leadership registration. Review the existing appointment instead of creating a duplicate account record.");
  }
  if ([...registrationSnapshot.records, ...teamRegistrationSnapshot.records].some((record) =>
    record.registrationId === registration.registrationId || record.leadershipId === registration.leadershipId)) {
    throw new Error("This leadership registration ID already exists. No records were saved.");
  }

  let appointments = appointmentSnapshot.records;
  const activeAppointments = appointments.filter((record) =>
    record.governorAreaId === area.governorAreaId &&
    record.congregationId === congregation.congregationId &&
    record.status === "Active"
  );
  if (activeAppointments.length > 1) {
    throw new Error("Multiple active Chairman appointments already exist for this congregation. Review them before registering another.");
  }
  if (activeAppointments.length && activeAppointments[0].appointmentId !== replacesAppointmentKey) {
    throw new Error("An active Chairman is already registered for this congregation. Use the explicit replacement action.");
  }
  if (!activeAppointments.length && replacesAppointmentKey && appointments.some((record) =>
    record.appointmentId === replacesAppointmentKey && record.status !== "Active"
  )) {
    throw new Error("The appointment selected for replacement is no longer active. Refresh the list and review its current status.");
  }
  if (activeAppointments.length) {
    if (!replacementReason?.trim()) {
      throw new Error("A reason is required to replace the current Chairman.");
    }
    const replaced = activeAppointments[0];
    appointments = appointments.map((record) => record.appointmentId === replaced.appointmentId
      ? {
          ...record,
          status: "Replaced",
          active: false,
          replacedAt: appointment.appointedAt,
          replacedByLeadershipId: appointment.leadershipId,
          replacementReason: replacementReason.trim()
        }
      : record);
  }

  if (appointmentSnapshot.records.some((record) =>
    record.appointmentId === appointment.appointmentId || record.leadershipId === appointment.leadershipId)) {
    throw new Error("This appointment ID already exists. No records were saved.");
  }
  if (accountSnapshot.records.some((record) =>
    record.accountPreparationId === accountPreparation.accountPreparationId || record.leadershipId === accountPreparation.leadershipId)) {
    throw new Error("This account-preparation ID already exists. No records were saved.");
  }

  commitCollections([
    { definition: REGISTRATION_COLLECTION, snapshot: registrationSnapshot, records: [...registrationSnapshot.records, registration] },
    { definition: APPOINTMENT_COLLECTION, snapshot: appointmentSnapshot, records: [...appointments, appointment] },
    { definition: ACCOUNT_COLLECTION, snapshot: accountSnapshot, records: [...accountSnapshot.records, accountPreparation] }
  ], "Chairman registration records");
}

export async function saveTeamLeaderAppointmentBundle(bundle) {
  if (!bundle || typeof bundle !== "object") {
    throw new Error("Leadership registration details are missing.");
  }
  const { registration, appointment, accountPreparation, replacesAppointmentKey, replacementReason } = bundle;
  const actor = getDataAccessContext();
  if (actor.role !== "chairman" || actor.mode === "local-development") {
    throw new Error("Only a Chairman with an assigned congregation can appoint congregation leaders.");
  }
  const scope = actor.scope;
  assertPermission("leadership:write", {
    governorAreaId: registration?.governorAreaId,
    congregationId: registration?.congregationId
  });
  const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === scope.governorAreaId);
  const congregation = area?.congregations.find((item) => item.congregationId === scope.congregationId);
  const position = POSITIONS.find((item) => item.id === appointment?.positionId && item.id !== "chairman");
  if (!area || !congregation || !position) {
    throw new Error("The assigned congregation or selected leadership position is invalid.");
  }
  if (
    registration?.governorAreaId !== scope.governorAreaId ||
    registration?.congregationId !== scope.congregationId ||
    appointment?.governorAreaId !== scope.governorAreaId ||
    appointment?.congregationId !== scope.congregationId ||
    accountPreparation?.governorAreaId !== scope.governorAreaId ||
    accountPreparation?.congregationId !== scope.congregationId
  ) {
    throw new Error("Access denied: the Chairman cannot appoint leaders outside the assigned congregation.");
  }
  if (
    !registration.registrationId ||
    !registration.leadershipId ||
    !appointment.appointmentId ||
    appointment.leadershipId !== registration.leadershipId ||
    accountPreparation?.leadershipId !== registration.leadershipId ||
    !accountPreparation.accountPreparationId ||
    registration.position !== position.label ||
    appointment.position !== position.label ||
    appointment.role !== position.role ||
    appointment.positionId !== position.id ||
    appointment.status !== "Active" ||
    appointment.active !== true ||
    !appointment.appointmentDate ||
    !registration.fullName?.trim() ||
    !registration.phone?.trim() ||
    !registration.email?.trim() ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registration.email.trim()) ||
    accountPreparation.role !== position.role ||
    accountPreparation.position !== position.label ||
    accountPreparation.status !== "awaiting-secure-provisioning" ||
    accountPreparation.userId !== null ||
    accountPreparation.initialCredentialStatus !== "not-generated" ||
    accountPreparation.email?.trim().toLocaleLowerCase() !== registration.email.trim().toLocaleLowerCase() ||
    registration.testOnly !== (actor.mode === "test-only") ||
    appointment.testOnly !== registration.testOnly ||
    accountPreparation.testOnly !== registration.testOnly
  ) {
    throw new Error("The team-member registration, appointment, or account-preparation record is incomplete or inconsistent.");
  }
  if ("password" in accountPreparation || "initialPassword" in accountPreparation || "credential" in accountPreparation) {
    throw new Error("Passwords and credentials must not be stored in local records.");
  }

  const chairmanSnapshot = readCollection(REGISTRATION_COLLECTION);
  const teamSnapshot = readCollection(TEAM_REGISTRATION_COLLECTION);
  const appointmentSnapshot = readCollection(APPOINTMENT_COLLECTION);
  const accountSnapshot = readCollection(ACCOUNT_COLLECTION);
  const allRegistrations = [...chairmanSnapshot.records, ...teamSnapshot.records];
  const email = registration.email.trim().toLocaleLowerCase();
  if (allRegistrations.some((record) => String(record.email || "").trim().toLocaleLowerCase() === email)) {
    throw new Error("This email already has a leadership registration. Use a unique email for each individual account.");
  }
  if (allRegistrations.some((record) =>
    record.registrationId === registration.registrationId || record.leadershipId === registration.leadershipId) ||
    appointmentSnapshot.records.some((record) =>
      record.appointmentId === appointment.appointmentId || record.leadershipId === appointment.leadershipId) ||
    accountSnapshot.records.some((record) =>
      record.accountPreparationId === accountPreparation.accountPreparationId || record.leadershipId === accountPreparation.leadershipId)) {
    throw new Error("A leadership, appointment, or account-preparation ID already exists. No records were saved.");
  }

  let appointments = appointmentSnapshot.records;
  const active = appointments.filter((record) =>
    record.governorAreaId === scope.governorAreaId &&
    record.congregationId === scope.congregationId &&
    record.positionId === position.id &&
    record.status === "Active"
  );
  if (active.length > 1) {
    throw new Error(`Multiple active ${position.label} appointments exist. Review them before continuing.`);
  }
  if (active.length && active[0].appointmentId !== replacesAppointmentKey) {
    throw new Error(`${position.label} is already appointed. Use the explicit replacement action.`);
  }
  if (!active.length && replacesAppointmentKey) {
    throw new Error("The appointment selected for replacement is no longer active. Refresh the Leadership Team.");
  }
  if (active.length) {
    if (!replacementReason?.trim()) throw new Error("A reason is required before replacing an appointed leader.");
    const previous = active[0];
    appointments = appointments.map((record) => record.appointmentId === previous.appointmentId
      ? {
          ...record,
          status: "Replaced",
          active: false,
          replacedAt: appointment.appointedAt,
          replacedByLeadershipId: appointment.leadershipId,
          replacementReason: replacementReason.trim()
        }
      : record);
  }

  commitCollections([
    { definition: TEAM_REGISTRATION_COLLECTION, snapshot: teamSnapshot, records: [...teamSnapshot.records, registration] },
    { definition: APPOINTMENT_COLLECTION, snapshot: appointmentSnapshot, records: [...appointments, appointment] },
    { definition: ACCOUNT_COLLECTION, snapshot: accountSnapshot, records: [...accountSnapshot.records, accountPreparation] }
  ], "Congregation leadership records");
}

export function renderLeadership() {
  const container = byId("leadershipTeamList");
  if (!container) return;
  const formContainer = byId("leadershipTeamForm");
  if (!formContainer) return;
  container.replaceChildren();
  formContainer.replaceChildren();
  const actor = getDataAccessContext();
  const assignment = actor.scope;
  if (!assignment?.governorAreaId || !assignment?.congregationId) {
    text(byId("leadershipTeamNotice"), actor.assignmentError || "No verified congregation assignment is available. The leadership roster and appointment actions are unavailable.");
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Assignment unavailable — positions cannot be verified or changed.";
    container.append(empty);
    return;
  }
  assertPermission("leadership:read", assignment);
  const area = GOVERNOR_AREAS.find((item) => item.governorAreaId === assignment.governorAreaId);
  const congregation = area?.congregations.find((item) => item.congregationId === assignment.congregationId);
  if (!congregation) {
    text(byId("leadershipTeamNotice"), "The verified congregation assignment does not match the reference directory; leadership records are unavailable.");
    return;
  }
  const registry = readChairmanRegistry();
  const registrationsById = new Map([
    ...registry.registrations,
    ...registry.teamRegistrations
  ].map((record) => [record.leadershipId, record]));
  const appointments = registry.appointments
    .filter((appointment) => appointment.governorAreaId === area.governorAreaId &&
      appointment.congregationId === congregation.congregationId);
  text(byId("leadershipTeamNotice"), actor.mode === "test-only"
    ? `TEST ONLY — viewing ${congregation.name}, ${area.name}. This is a local simulation, not an authenticated Chairman account.`
    : `${area.name} · ${congregation.name}. Position, assignment, and account status are local records and do not verify Firebase permissions.`);

  const historyByPosition = new Map();
  for (const position of POSITIONS) {
    const matching = appointments
      .filter((appointment) => appointment.positionId === position.id ||
        (!appointment.positionId && appointment.position === position.label))
      .sort((left, right) => String(right.appointedAt || right.createdAt || "").localeCompare(String(left.appointedAt || left.createdAt || "")));
    const active = matching.filter((appointment) => appointment.status === "Active");
    const current = active.length === 1 ? active[0] : null;
    historyByPosition.set(position.id, matching);
    const card = document.createElement("article");
    card.className = "leadership-team-card";
    const title = document.createElement("h4");
    title.textContent = position.label;
    const responsible = document.createElement("small");
    responsible.textContent = `Registered by ${position.registrar}`;
    card.append(title, responsible);
    if (active.length > 1) {
      const warning = document.createElement("p");
      warning.className = "error";
      warning.textContent = "Multiple active appointments — review required";
      card.append(warning);
    } else if (!current) {
      const vacant = document.createElement("p");
      vacant.textContent = "Vacant";
      card.append(vacant);
    } else {
      const person = registrationsById.get(current.leadershipId) || current;
      const details = document.createElement("dl");
      for (const [label, value] of [
        ["Name", person.fullName || current.fullName || "Name not recorded"],
        ["Phone", person.phone || current.phone || "Not recorded"],
        ["Email", person.email || current.email || "Not recorded"],
        ["Appointment date", formatDate(current.appointmentDate)],
        ["Account status", accountStatus(current, registry)],
        ["Appointment status", current.status]
      ]) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = value;
        details.append(term, description);
      }
      if (person.photographDataUrl) {
        const photo = document.createElement("img");
        photo.className = "leadership-team-photo";
        photo.src = person.photographDataUrl;
        photo.alt = `Photograph of ${person.fullName || position.label}`;
        card.append(photo);
      }
      card.append(details);
    }
    if (position.id !== "chairman" && hasPermission("leadership:write") && actor.role === "chairman") {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "secondary-button compact-button";
      action.textContent = current ? `Replace ${position.label}` : `Register ${position.label}`;
      action.addEventListener("click", () => {
        teamFormState = {
          positionId: position.id,
          replacesAppointmentKey: current?.appointmentId || ""
        };
        renderLeadership();
        formContainer.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      card.append(action);
    }
    if (matching.length) {
      const history = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Appointment history";
      const historyList = document.createElement("ul");
      for (const entry of matching) {
        const registration = registrationsById.get(entry.leadershipId) || entry;
        const item = document.createElement("li");
        const reason = entry.replacementReason ? ` · Reason: ${entry.replacementReason}` : "";
        item.textContent = `${registration.fullName || entry.fullName || "Name not recorded"} · ${entry.status || "Status not recorded"} · ${formatDate(entry.appointmentDate)}${reason}`;
        historyList.append(item);
      }
      history.append(summary, historyList);
      card.append(history);
    }
    container.append(card);
  }

  formContainer.hidden = !teamFormState;
  if (teamFormState) renderTeamLeaderForm(formContainer, area, congregation, historyByPosition);
  if (leadershipFeedback) {
    const message = document.createElement("p");
    message.className = "small-note";
    message.setAttribute("role", "status");
    message.textContent = leadershipFeedback;
    formContainer.append(message);
  }
}

function accountStatus(appointment, registry) {
  const preparation = registry.accountPreparations.find((record) => record.leadershipId === appointment.leadershipId);
  if (!preparation) return "No account-preparation record";
  if (preparation.testOnly) return "TEST ONLY — no Firebase account";
  return preparation.status === "awaiting-secure-provisioning"
    ? "Awaiting secure provisioning — no Firebase account"
    : preparation.status || "Status not recorded";
}

function renderTeamLeaderForm(container, area, congregation, historyByPosition) {
  const formState = teamFormState;
  const position = POSITIONS.find((item) => item.id === formState?.positionId);
  if (!position || position.id === "chairman") return;
  const previous = formState.replacesAppointmentKey
    ? historyByPosition.get(position.id)?.find((item) => item.appointmentId === formState.replacesAppointmentKey)
    : null;
  if (formState.replacesAppointmentKey && (!previous || previous.status !== "Active")) {
    teamFormState = null;
    throw new Error("The selected leader is no longer active. Refresh the Leadership Team before replacing anyone.");
  }
  const panel = document.createElement("section");
  panel.className = "leadership-registration-panel";
  const heading = document.createElement("h4");
  heading.textContent = previous ? `Replace ${position.label}` : `Register ${position.label}`;
  const context = getDataAccessContext();
  const description = document.createElement("p");
  description.textContent = context.mode === "test-only"
    ? "TEST ONLY form — the assigned congregation is inherited from the active TEST ONLY Chairman record."
    : "The Governor Area and congregation are inherited from your authenticated Chairman assignment and cannot be changed.";
  panel.append(heading, description);

  const form = document.createElement("form");
  form.className = "leadership-registration-form";
  const addField = (labelText, control, fullRow = false) => {
    const label = document.createElement("label");
    if (fullRow) label.className = "full-row";
    const labelElement = document.createElement("span");
    labelElement.textContent = labelText;
    label.append(labelElement, control);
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
    return addField(label, input, Boolean(options.fullRow));
  };
  const addSelect = (label, name, options) => {
    const select = document.createElement("select");
    select.name = name;
    for (const [value, labelText] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = labelText;
      select.append(option);
    }
    return addField(label, select);
  };

  addInput("Full name", "fullName", "text", { required: true, autocomplete: "name" });
  addSelect("Gender", "gender", [
    ["", "Not specified"],
    ["Female", "Female"],
    ["Male", "Male"],
    ["Other", "Other"],
    ["Prefer not to say", "Prefer not to say"]
  ]);
  addInput("Phone number", "phone", "tel", { required: true, autocomplete: "tel", maxLength: 40 });
  addInput("Alternative phone number", "alternativePhone", "tel", { autocomplete: "tel", maxLength: 40 });
  addInput("Email address (required for individual account provisioning)", "email", "email", {
    required: true,
    autocomplete: "email",
    maxLength: 254
  });
  addInput("Photograph (optional, image up to 256 KB)", "photograph", "file", { accept: "image/*" });
  addInput("Governor Area", "governorArea", "text", { value: area.name, readOnly: true });
  addInput("Congregation", "congregation", "text", { value: congregation.name, readOnly: true });
  addInput("Leadership position", "position", "text", { value: position.label, readOnly: true });
  addInput("Appointment date", "appointmentDate", "date", { required: true, value: todayValue() });
  if (previous) {
    const reason = document.createElement("textarea");
    reason.name = "replacementReason";
    reason.required = true;
    reason.maxLength = 1000;
    addField("Reason for replacement", reason, true);
  }
  const message = document.createElement("p");
  message.className = "small-note full-row";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  form.append(message);
  const actions = document.createElement("div");
  actions.className = "full-row leadership-form-actions";
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "primary-button";
  submit.textContent = previous ? `Replace ${position.label}` : `Register ${position.label}`;
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary-button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => {
    teamFormState = null;
    renderLeadership();
  });
  actions.append(submit, cancel);
  form.append(actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    const value = (name) => String(form.elements.namedItem(name)?.value || "").trim();
    try {
      const createdAt = new Date().toISOString();
      const leadershipId = makeId("leadership");
      const email = value("email").toLocaleLowerCase();
      const isTestOnly = context.mode === "test-only";
      const registration = {
        registrationId: makeId("leader-registration"),
        leadershipId,
        position: position.label,
        fullName: value("fullName"),
        gender: value("gender"),
        phone: value("phone"),
        alternativePhone: value("alternativePhone"),
        email,
        photographDataUrl: await readPhotograph(form.elements.namedItem("photograph").files[0]),
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        createdAt,
        testOnly: isTestOnly
      };
      const appointment = {
        appointmentId: makeId("appointment"),
        leadershipId,
        positionId: position.id,
        position: position.label,
        role: position.role,
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        appointmentDate: value("appointmentDate"),
        appointedAt: createdAt,
        createdAt,
        status: "Active",
        active: true,
        testOnly: isTestOnly,
        replacesAppointmentKey: previous?.appointmentId || "",
        replacementReason: previous ? value("replacementReason") : ""
      };
      const accountPreparation = {
        accountPreparationId: makeId("account-preparation"),
        leadershipId,
        userId: null,
        role: position.role,
        position: position.label,
        governorAreaId: area.governorAreaId,
        congregationId: congregation.congregationId,
        email,
        status: "awaiting-secure-provisioning",
        initialCredentialStatus: "not-generated",
        requiresPasswordChange: true,
        testOnly: isTestOnly,
        createdAt
      };
      await saveTeamLeaderAppointmentBundle({
        registration,
        appointment,
        accountPreparation,
        replacesAppointmentKey: previous?.appointmentId || "",
        replacementReason: value("replacementReason")
      });
      leadershipFeedback = `${isTestOnly ? "TEST ONLY — " : ""}${registration.fullName} registered as ${position.label}. No Firebase account or password was created; secure provisioning is pending.`;
      teamFormState = null;
      renderLeadership();
    } catch (error) {
      console.error("Congregation leader could not be registered:", error);
      message.textContent = error.message || "The leadership appointment could not be saved.";
      message.classList.add("error");
      submit.disabled = false;
    }
  });
  panel.append(form);
  container.append(panel);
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

export function initializeLeadership(context = getDataAccessContext()) {
  if (context.mode !== getDataAccessContext().mode || context.role !== getDataAccessContext().role) {
    throw new Error("Leadership view access context does not match the verified dashboard role.");
  }
  renderLeadership();
}
