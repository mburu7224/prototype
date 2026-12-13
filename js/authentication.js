import { auth, database } from "../firebase.js";
import {
  DEVELOPMENT_MODE_ALLOWED_EMAIL,
  DEVELOPMENT_MODE_AUTO_LAUNCH,
  DEVELOPMENT_MODE_ENABLED,
  FOUNDER_MONITORING_ENABLED
} from "../monitoring-config.js";
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import {
  ref,
  get,
  runTransaction,
  set,
  remove
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-database.js";

export async function initializeAuthentication() {
const isLocalDevelopmentHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
const LOCAL_DEVELOPMENT_ACCESS_ENABLED = DEVELOPMENT_MODE_ENABLED && isLocalDevelopmentHost;
const ROLE_DASHBOARD_PAGES = {
  "founder.html": "founder",
  "president.html": "president",
  "governor.html": "governor",
  "chairman.html": "chairman"
};
const currentPage = window.location.pathname.split("/").pop().toLowerCase();
const IS_ROLE_DASHBOARD_PAGE = Object.hasOwn(ROLE_DASHBOARD_PAGES, currentPage);
let isFounderMonitoring = false;

if (IS_ROLE_DASHBOARD_PAGE) {
  const mount = document.getElementById("dashboardMount");
  try {
    const response = await fetch("index.html", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Could not load the shared dashboard template (${response.status}).`);
    }
    const template = new DOMParser().parseFromString(await response.text(), "text/html");
    const sharedDashboard = template.querySelector(".page-shell");
    if (!mount || !sharedDashboard) {
      throw new Error("The shared dashboard template is missing its page shell.");
    }
    mount.replaceWith(sharedDashboard);
  } catch (error) {
    console.error("The shared dashboard could not be loaded:", error);
    if (mount) {
      mount.innerHTML = `<section class="auth-panel"><h2>Dashboard unavailable</h2><p class="muted">${error.message}</p><a href="index.html">Return to administrator sign in</a></section>`;
    }
    throw error;
  }
}

const signInForm = document.getElementById("signInForm");
const authView = document.getElementById("authView");
const verificationView = document.getElementById("verificationView");
const accessDeniedView = document.getElementById("accessDeniedView");
const dashboardView = document.getElementById("dashboardView");
const messageBox = document.getElementById("message");

if (LOCAL_DEVELOPMENT_ACCESS_ENABLED && DEVELOPMENT_MODE_AUTO_LAUNCH) {
  authView.classList.add("hidden");
  verificationView.classList.remove("hidden");
  document.getElementById("verificationMessage").textContent =
    "Opening the Founder dashboard in temporary Development Mode. Login and live data access are disabled.";
}

let verifiedRoleRoute = "";
let existingFounder = null;
let isFounderTestingMode = false;
let isFounderTestingPreview = false;
let isDevelopmentMode = false;
const DEVELOPMENT_MODE_SESSION_KEY = "churchSystemDevelopmentPreviewUid";

function clearDevelopmentModeSession() {
  try {
    sessionStorage.removeItem(DEVELOPMENT_MODE_SESSION_KEY);
  } catch (error) {
    console.error("Development preview state could not be cleared:", error);
  }
}

const APPOINTMENT_GROUPS = [
  {
    id: "oversight",
    title: "Oversight leadership — four seats including the existing Founder",
    description: "The existing Founder occupies Permanent Overseer 1. Register only Permanent Overseer 2, Permanent Overseer 3, and the separate read-only Overseer Area Viewer.",
    founderSeat: {
      id: "permanent_overseer_1",
      position: "Permanent Overseer 1",
      role: "founder"
    },
    positions: [
      { id: "permanent_overseer_2", position: "Permanent Overseer 2", role: "permanent_overseer" },
      { id: "permanent_overseer_3", position: "Permanent Overseer 3", role: "permanent_overseer" },
      { id: "overseer_viewer", position: "Overseer Area Viewer", role: "overseer_viewer" }
    ]
  },
  {
    id: "national",
    title: "National organisation — separate five positions",
    description: "These five national positions are separate from the four oversight seats. National Viewers are read-only and distinct from the Overseer Area Viewer.",
    positions: [
      { id: "president", position: "President", role: "president" },
      { id: "vice_president", position: "Vice President", role: "vice_president" },
      { id: "national_viewer_1", position: "National Viewer 1", role: "national_viewer" },
      { id: "national_viewer_2", position: "National Viewer 2", role: "national_viewer" },
      { id: "national_viewer_3", position: "National Viewer 3", role: "national_viewer" }
    ]
  }
];

function showMessage(message, type = "") {
  messageBox.textContent = message;
  messageBox.className = `message ${type}`;
}

function friendlyError(error) {
  const code = error?.code || "";
  const messages = {
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/user-not-found": "No account was found for this email address.",
    "auth/wrong-password": "The password is incorrect.",
    "auth/too-many-requests": "Too many attempts. Please wait a while and try again.",
    "auth/network-request-failed": "A network problem prevented sign-in. Check your internet connection.",
    "PERMISSION_DENIED": "Firebase blocked access to the administrator record. Check the project's Realtime Database access settings."
  };
  return messages[code] || error?.message || "Something went wrong. Please try again.";
}

const ROLE_DEFINITIONS = {
  founder: {
    route: "founder",
    label: "Founder",
    title: "Founder dashboard",
    summary: "Original project setup authority. The Founder is not automatically a President, Governor, or congregation leader.",
    responsibilities: [
      "National leadership appointment and system handover actions are not enabled.",
      "Governor Area creation is unavailable until secure Firebase write rules are in place."
    ],
    limit: "The Founder appointment structure is capped at eight people total, including the original Founder. Separate national and local roles are not counted as Founder positions."
  },
  permanent_overseer: {
    route: "overseer",
    label: "Permanent Overseer",
    title: "Permanent Overseer dashboard",
    summary: "One of three equal Permanent Overseers with system-wide oversight responsibilities.",
    responsibilities: [
      "Sensitive leadership changes require three independent Permanent Overseer approvals.",
      "The proposal and approval workflow is not connected; no approval controls are enabled."
    ],
    limit: "This position has the same authority as the other two Permanent Overseer positions."
  },
  overseer_area_viewer: {
    route: "overseer-viewer",
    label: "Overseer Area Viewer — read-only",
    title: "Overseer Area Viewer dashboard",
    summary: "Separate fourth Overseer-area position. Intended for viewing Overseer information only.",
    responsibilities: [
      "Cannot add, edit, delete, appoint, approve, reject, or change information.",
      "This dashboard does not load protected Overseer records until read-only Firebase rules are implemented."
    ],
    limit: "No administrative controls are available to this viewer."
  },
  president: {
    route: "president",
    label: "President",
    title: "President dashboard",
    summary: "National leadership role with responsibility for the national and international youth administration.",
    responsibilities: [
      "Governor Area creation and Governor appointment are not enabled.",
      "National directories and membership information are not loaded in this foundation."
    ],
    limit: "President controls require narrowly scoped, verified Firebase rules before they can be enabled."
  },
  vice_president: {
    route: "vice-president",
    label: "Vice President",
    title: "Vice President dashboard",
    summary: "Assists the President with responsibilities explicitly assigned to this position.",
    responsibilities: [
      "This role is not automatically treated as President.",
      "No President-only management controls are available."
    ],
    limit: "Specific Vice President permissions must be approved and enforced in Firebase before access is enabled."
  },
  national_viewer: {
    route: "national-viewer",
    label: "National Viewer — read-only",
    title: "National Viewer dashboard",
    summary: "One of three distinct National Viewer positions with intended read-only national scope across all countries.",
    responsibilities: [
      "May view the same national information as the President once national read rules are implemented.",
      "Cannot add, edit, delete, appoint, approve, or change records."
    ],
    limit: "National Viewers are separate from the Overseer Area Viewer."
  },
  governor: {
    route: "governor",
    label: "Governor",
    title: "Governor dashboard",
    summary: "Governor-area leadership scoped to the assigned country and Governor Area.",
    requiredScope: ["countryId", "governorAreaId"],
    responsibilities: [
      "Congregation creation and local-leader appointment are not enabled.",
      "Area-scoped records cannot be loaded with the current database rules."
    ],
    limit: "No access to other Governors’ areas is granted by this interface."
  },
  vice_governor: {
    route: "vice-governor",
    label: "Vice Governor",
    title: "Vice Governor dashboard",
    summary: "Governor Area team role scoped to the assigned country and Governor Area.",
    requiredScope: ["countryId", "governorAreaId"],
    responsibilities: [
      "This role has only the responsibilities explicitly assigned to it.",
      "No Governor-only management controls are available."
    ],
    limit: "Area-specific permissions are not enabled."
  },
  chairman: {
    route: "chairman",
    label: "Congregation Chairman",
    title: "Chairman dashboard",
    summary: "Local congregation leadership scoped to the assigned congregation.",
    requiredScope: ["countryId", "governorAreaId", "congregationId"],
    responsibilities: [
      "Member registration, directory access, editing, and removal are not enabled.",
      "Youth members do not receive website administrator accounts."
    ],
    limit: "The congregation capacity is 150 members; secure registration and atomic capacity enforcement are not implemented."
  },
  vice_chairman: {
    route: "vice-chairman",
    label: "Congregation Vice Chairman",
    title: "Vice Chairman dashboard",
    summary: "Local congregation leadership with the same intended member boundary as the Chairman.",
    requiredScope: ["countryId", "governorAreaId", "congregationId"],
    responsibilities: [
      "Member registration, directory access, editing, and removal are not enabled.",
      "This role cannot manage another congregation."
    ],
    limit: "The congregation capacity is 150 members; secure registration and atomic capacity enforcement are not implemented."
  }
};

const REQUIRED_ADMIN_SCOPE = {
  countryId: "country",
  governorAreaId: "Governor Area",
  congregationId: "congregation"
};

function normalizedToken(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function resolveVerifiedRole(admin) {
  if (!admin || admin.active !== true) {
    return { error: "Your administrator account is inactive or its record is missing. Administrative access has been denied." };
  }

  const role = normalizedToken(admin.role);
  const position = normalizedToken(admin.position);
  let definition;

  if (role === "founder") {
    definition = ROLE_DEFINITIONS.founder;
  } else if (
    ["permanent_overseer", "overseer"].includes(role) &&
    ["permanent_overseer_1", "permanent_overseer_2", "permanent_overseer_3"].includes(position)
  ) {
    definition = ROLE_DEFINITIONS.permanent_overseer;
  } else if (
    ["overseer_area_viewer", "overseer_viewer"].includes(role) ||
    (role === "overseer" && position === "overseer_area_viewer")
  ) {
    definition = ROLE_DEFINITIONS.overseer_area_viewer;
  } else if (role === "president") {
    definition = ROLE_DEFINITIONS.president;
  } else if (role === "vice_president") {
    definition = ROLE_DEFINITIONS.vice_president;
  } else if (
    role === "national_viewer" && ["national_viewer_1", "national_viewer_2", "national_viewer_3"].includes(position)
  ) {
    definition = ROLE_DEFINITIONS.national_viewer;
  } else if (role === "governor") {
    definition = ROLE_DEFINITIONS.governor;
  } else if (role === "vice_governor") {
    definition = ROLE_DEFINITIONS.vice_governor;
  } else if (role === "chairman") {
    definition = ROLE_DEFINITIONS.chairman;
  } else if (role === "vice_chairman") {
    definition = ROLE_DEFINITIONS.vice_chairman;
  } else {
    return {
      error: role === "hq_admin" || role === "lower_hq_admin"
        ? "This account has a legacy administrator role that does not map to the approved leadership hierarchy. Administrative access is denied until its role and scope are reviewed."
        : "Your account has no recognized active Stage 3 role. A verified administrator must review its assignment."
    };
  }

  if (definition.requiredScope) {
    for (const field of definition.requiredScope) {
      if (!String(admin[field] || "").trim()) {
        return { error: `Your ${definition.label} record is missing its assigned ${REQUIRED_ADMIN_SCOPE[field]} ID. Administrative access has been denied.` };
      }
    }
  }

  const assignedScope = [
    admin.countryName || admin.countryId,
    admin.governorAreaName || admin.governorAreaId,
    admin.congregationName || admin.congregationId
  ].filter(Boolean);

  return {
    definition,
    assignedScope: assignedScope.join(" · ") || "National project scope",
    fullName: admin.fullName || ""
  };
}

function appointmentPath(groupId, positionId) {
  const path = `leadership/${groupId}/appointments/${positionId}`;
  return isFounderTestingMode ? `${founderTestingRoot()}/data/${path}` : path;
}

function founderTestingRoot(uid = auth.currentUser?.uid) {
  if (!uid) throw new Error("A verified Firebase Authentication UID is required for Founder testing.");
  return `founderTesting/${uid}`;
}

function renderAppointmentSlot(groupId, position, record, isFounderSeat = false, canAppoint = true) {
  const occupied = isFounderSeat || Boolean(record);
  const occupantName = isFounderSeat
    ? isFounderTestingMode
      ? "Founder test seat"
      : existingFounder?.fullName || existingFounder?.email || "Existing Founder"
    : record?.fullName || "";
  const occupantEmail = isFounderSeat
    ? isFounderTestingMode ? "" : existingFounder?.email
    : record?.email;
  const accountSetup = isFounderSeat
    ? isFounderTestingMode
      ? "Test data only — no Authentication account"
      : "Existing account — unchanged"
    : record?.testOnly === true
      ? "Test data only — no Authentication account"
    : record?.accountSetupStatus === "pending_manual_setup"
      ? "Pending manual Firebase Authentication setup"
      : record
        ? "Review account setup status"
        : "Not appointed";
  const statusLabel = isFounderSeat ? "EXISTING FOUNDER" : occupied ? "OCCUPIED" : "AVAILABLE";
  const action = occupied || !canAppoint
    ? `<span class="appointment-status ${isFounderSeat ? "active" : ""}">${statusLabel}</span>`
    : `<button class="secondary-button compact-button" type="button" data-appoint-group="${groupId}" data-appoint-position="${position.id}">Register ${escapeHtml(position.position)}</button>`;

  return `
    <article class="appointment-position-card ${occupied ? "occupied" : ""} ${position.role === "overseer_viewer" ? "viewer-position" : ""}">
      <div class="appointment-position-heading">
        <strong>${escapeHtml(position.position)}</strong>
        <span class="appointment-status ${occupied ? "occupied" : "available"}">${statusLabel}</span>
      </div>
      ${occupied
        ? `<p>${escapeHtml(occupantName)}</p>
           ${occupantEmail ? `<small>${escapeHtml(occupantEmail)}</small>` : ""}
           <small>${escapeHtml(accountSetup)}</small>`
        : `<p>No appointment record is saved for this fixed position.</p>`}
      ${action}
    </article>`;
}

function bindAppointmentButtons(container) {
  container.querySelectorAll("[data-appoint-position]").forEach((button) => {
    button.addEventListener("click", () => {
      const group = APPOINTMENT_GROUPS.find((item) => item.id === button.dataset.appointGroup);
      const position = group?.positions.find((item) => item.id === button.dataset.appointPosition);
      if (group && position) openAppointmentForm(group, position);
    });
  });
}

function openAppointmentForm(group, position) {
  const panel = document.getElementById("appointmentFormPanel");
  const form = document.getElementById("appointmentForm");
  form.reset();
  form.dataset.group = group.id;
  form.dataset.position = position.id;
  document.getElementById("appointmentFormTitle").textContent = `Register ${position.position}`;
  document.getElementById("appointmentFormSubtitle").textContent =
    `Fixed appointment slot: ${position.position}. The role and position are assigned by the system.`;
  document.getElementById("appointmentDate").value = new Date().toISOString().slice(0, 10);
  document.getElementById("appointmentActive").value = "true";
  document.getElementById("appointmentAccountSetup").value =
    "Pending manual Firebase Authentication setup";
  const message = document.getElementById("appointmentFormMessage");
  message.textContent = "";
  message.className = "message";
  panel.classList.remove("hidden");
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  document.getElementById("appointmentFullName").focus();
}

function renderAppointmentGroup(group, records, targetId) {
  const container = document.getElementById(targetId);
  if (!container) return;
  const canAppoint = targetId === "oversightPositionDirectory" || targetId === "nationalPositionCards";
  const positions = group.founderSeat
    ? [group.founderSeat, ...group.positions]
    : group.positions;
  container.innerHTML = positions.map((position) => {
    const isFounderSeat = position.id === "permanent_overseer_1";
    return renderAppointmentSlot(
      group.id,
      position,
      isFounderSeat ? existingFounder : records?.[position.id],
      isFounderSeat,
      canAppoint
    );
  }).join("");
  bindAppointmentButtons(container);
}

async function loadAppointmentGroup(group) {
  const targetIds = group.id === "oversight"
    ? ["oversightPositionDirectory", "overseerAppointmentDirectory"]
    : ["nationalPositionCards"];
  const messageIds = group.id === "oversight"
    ? ["adminOversightAppointmentsMessage", "overseerAppointmentsMessage"]
    : ["nationalAppointmentsMessage"];
  const messages = messageIds.map((id) => document.getElementById(id)).filter(Boolean);

  if (isDevelopmentMode) {
    targetIds.forEach((id) => renderAppointmentGroup(group, {}, id));
    messages.forEach((message) => {
      message.textContent =
        "Development preview only. Appointment records are not loaded, and Firebase writes are disabled.";
      message.classList.remove("error");
    });
    return true;
  }

  if (messages.length) {
    messages.forEach((message) => {
      message.textContent = "Loading saved appointment positions from Realtime Database…";
      message.classList.remove("error");
    });
  }
  targetIds.forEach((id) => {
    const container = document.getElementById(id);
    if (container) container.innerHTML = '<div class="notice">Loading saved appointment positions…</div>';
  });

  try {
    const appointmentDirectoryPath = isFounderTestingMode
      ? `${founderTestingRoot()}/data/leadership/${group.id}/appointments`
      : `leadership/${group.id}/appointments`;
    const snapshot = await get(ref(database, appointmentDirectoryPath));
    const records = snapshot.exists() ? snapshot.val() : {};
    targetIds.forEach((id) => renderAppointmentGroup(group, records, id));
    messages.forEach((message) => {
      message.textContent = isFounderTestingMode
        ? `TEST DATA — ${group.id === "oversight" ? "Oversight" : "National"} test positions loaded from your Founder testing path.`
        : `${group.id === "oversight" ? "Oversight" : "National"} positions loaded from Realtime Database.`;
      message.classList.remove("error");
    });
  } catch (error) {
    console.error(`Could not load ${group.title}:`, error);
    if (messages.length) {
      messages.forEach((message) => {
          message.textContent =
            "Saved positions could not be loaded. The proposed database rules must be reviewed and published by the project owner before this directory can read data.";
          message.classList.add("error");
      });
    }
    targetIds.forEach((id) => {
      const container = document.getElementById(id);
      if (container) {
        container.innerHTML = `<div class="notice error">Saved ${group.id === "oversight" ? "oversight" : "national"} positions could not be loaded. Review and publish the proposed database rules before using appointment controls.</div>`;
      }
    });
    return false;
  }
  return true;
}

function renderDevelopmentDashboard(user) {
  isDevelopmentMode = true;
  isFounderMonitoring = false;
  isFounderTestingMode = false;
  isFounderTestingPreview = false;
  existingFounder = null;
  verifiedRoleRoute = "";

  configureDashboardNavigation("founder");
  configureDashboardContent("founder", "Unavailable in Development Mode");
  renderRoleDashboardDetails(
    ROLE_DEFINITIONS.founder,
    "Interface preview only. No Founder role or live administrator access has been granted.",
    "DEVELOPMENT MODE"
  );
  document.getElementById("dashboardView").classList.remove("hidden");
  document.getElementById("authView").classList.add("hidden");
  document.getElementById("verificationView").classList.add("hidden");
  document.getElementById("accessDeniedView").classList.add("hidden");
  document.getElementById("welcomeName").textContent =
    `Development Preview — ${user?.email || "login disabled"}`;
  document.getElementById("roleName").textContent =
    "Development Mode — no administrator role verified";
  document.getElementById("locationName").textContent =
    "Live organisational data is unavailable";
  document.getElementById("accessMessage").textContent =
    "DEVELOPMENT MODE — NOT LIVE ADMINISTRATOR ACCESS. Interface interactions are available; Firebase organisational data and database actions are disabled.";
  document.querySelector(".dashboard-header h2").textContent =
    "Founder Dashboard — Development Mode";
  document.title = "Founder Dashboard — Development Mode";

  document.getElementById("developmentModeBanner").classList.remove("hidden");
  document.getElementById("developmentModeNotice").textContent =
    DEVELOPMENT_MODE_AUTO_LAUNCH
      ? "LOGIN TEMPORARILY DISABLED. This is an interface preview only; no administrator role is assumed, Firebase organisational data is not loaded, and database actions are disabled."
      : "Interface preview only. Firebase organisational data is not loaded, and database actions are disabled.";
  document.getElementById("founderTestingBanner").classList.add("hidden");
  document.getElementById("founderMonitoringBanner").classList.add("hidden");
  document.getElementById("founderTestingControls").classList.add("hidden");
  document.getElementById("founderRoleSwitcher").classList.add("hidden");
  document.getElementById("adminManagementSection").classList.remove("hidden");
  document.getElementById("nonFounderAdminMessage").classList.add("hidden");
  document.getElementById("signOutButton").classList.remove("hidden");
  document.getElementById("founderTestingSignOutButton").classList.add("hidden");
  document.getElementById("adminDirectoryMessage").textContent =
    "Development preview only. Administrator records are not loaded.";
  document.getElementById("adminDirectory").replaceChildren();
  document.getElementById("nationalPositionDirectory").classList.add("hidden");
  document.getElementById("appointmentFormPanel").classList.add("hidden");
  activateScreen("dashboard");
}

async function enterDevelopmentModeIfRequested(user) {
  if (!LOCAL_DEVELOPMENT_ACCESS_ENABLED) {
    clearDevelopmentModeSession();
    return false;
  }

  let requestedUid;
  try {
    requestedUid = sessionStorage.getItem(DEVELOPMENT_MODE_SESSION_KEY);
  } catch (error) {
    console.error("Development preview state could not be read:", error);
    return false;
  }
  if (!requestedUid) return false;

  try {
    await user.reload();
    await user.getIdToken(true);
    const currentUser = auth.currentUser;
    if (
      currentUser?.uid !== requestedUid ||
      currentUser.emailVerified !== true ||
      currentUser.email?.toLowerCase() !== DEVELOPMENT_MODE_ALLOWED_EMAIL.toLowerCase()
    ) {
      clearDevelopmentModeSession();
      return false;
    }

    renderDevelopmentDashboard(currentUser);
    return true;
  } catch (error) {
    console.error("Development preview authentication refresh failed:", error);
    clearDevelopmentModeSession();
    return false;
  }
}

async function loadAppointmentDirectories() {
  await loadAppointmentGroup(APPOINTMENT_GROUPS[0]);
  const nationalSection = document.getElementById("nationalPositionDirectory");
  if (!nationalSection.classList.contains("hidden")) {
    await loadAppointmentGroup(APPOINTMENT_GROUPS[1]);
  }
}

async function saveLeadershipAppointment(event) {
  event.preventDefault();
  if (isDevelopmentMode) {
    const message = document.getElementById("appointmentFormMessage");
    message.textContent =
      "Development Mode is interface-only. The form was not saved to Firebase or any database.";
    message.className = "message error";
    return;
  }
  if (verifiedRoleRoute !== "founder" || (isFounderMonitoring && !isFounderTestingMode)) {
    showMessage("Founder appointment actions are unavailable in read-only monitoring mode.", "error");
    return;
  }
  const form = event.currentTarget;
  const group = APPOINTMENT_GROUPS.find((item) => item.id === form.dataset.group);
  const position = group?.positions.find((item) => item.id === form.dataset.position);
  if (!group || !position) {
    showMessage("Select an available fixed leadership position before saving.", "error");
    return;
  }

  const photographNotSaved = document.getElementById("appointmentPhoto").files.length > 0;

  const button = document.getElementById("saveAppointmentButton");
  const message = document.getElementById("appointmentFormMessage");
  const uid = auth.currentUser?.uid;
  if (!uid) {
    message.textContent = "Your Founder session is no longer active. Sign in again before saving.";
    message.className = "message error";
    return;
  }

  const appointment = {
    appointmentId: position.id,
    role: position.role,
    position: position.position,
    fullName: document.getElementById("appointmentFullName").value.trim(),
    phone: document.getElementById("appointmentPhone").value.trim(),
    email: document.getElementById("appointmentEmail").value.trim(),
    appointmentDate: document.getElementById("appointmentDate").value,
    active: document.getElementById("appointmentActive").value === "true",
    accountSetupStatus: "pending_manual_setup",
    appointedByUid: uid,
    createdAt: Date.now()
  };
  if (isFounderTestingMode) appointment.testOnly = true;

  button.disabled = true;
  message.textContent = isFounderTestingMode
    ? "Saving simulated appointment in the Founder testing database…"
    : "Saving appointment to Realtime Database…";
  message.className = "message";

  try {
    const result = await runTransaction(
      ref(database, appointmentPath(group.id, position.id)),
      (currentData) => currentData === null ? appointment : undefined,
      { applyLocally: false }
    );

    if (!result.committed) {
      message.textContent =
        "This fixed position has already been occupied. Refresh the directory to view the saved appointment.";
      message.className = "message error";
      await loadAppointmentGroup(group);
      return;
    }

    const reloaded = await loadAppointmentGroup(group);
    message.textContent = isFounderTestingMode
      ? reloaded
        ? `TEST DATA — NOT REAL ORGANISATION DATA. Simulated appointment saved only under your Founder testing path. No Authentication account was created.${photographNotSaved ? " The optional photograph was not uploaded." : ""}`
        : `Test appointment was saved only under your Founder testing path, but the test position list could not be reloaded.${photographNotSaved ? " The optional photograph was not uploaded." : ""}`
      : reloaded
        ? `Appointment request saved and retrieved from Realtime Database.${photographNotSaved ? " The optional photograph was not uploaded." : ""} No Firebase Authentication account or password was created. The project owner must provision the account and administrator record manually before dashboard access is available.`
        : `Appointment request was saved in Realtime Database, but the position list could not be reloaded. Refresh the directory before proceeding.${photographNotSaved ? " The optional photograph was not uploaded." : ""} No Firebase Authentication account or password was created.`;
    message.className = reloaded ? "message success" : "message error";
    if (group.id === "national") {
      document.getElementById("nationalAppointmentsMessage").textContent =
        isFounderTestingMode
          ? "TEST DATA — simulated national appointment stored only in the Founder testing path. No Authentication account was created."
          : "National appointment request saved and reloaded. No Authentication account or password was created; owner provisioning remains pending.";
    }
    form.reset();
    form.classList.add("hidden");
  } catch (error) {
    console.error("Leadership appointment could not be saved:", error);
    message.textContent =
      error?.code === "PERMISSION_DENIED" || error?.code === "permission-denied"
        ? "Firebase denied this appointment. Ask the project owner to review and publish the proposed narrow leadership rules; no record was saved."
        : `The appointment could not be saved. ${friendlyError(error)}`;
    message.className = "message error";
  } finally {
    button.disabled = false;
  }
}

function showAccessDenied(message, offerDevelopmentMode = false) {
  authView.classList.add("hidden");
  verificationView.classList.add("hidden");
  dashboardView.classList.add("hidden");
  accessDeniedView.classList.remove("hidden");
  document.getElementById("accessDeniedMessage").textContent = message;
  const canOfferDevelopmentMode =
    offerDevelopmentMode &&
    LOCAL_DEVELOPMENT_ACCESS_ENABLED &&
    typeof auth.currentUser?.email === "string" &&
    auth.currentUser.email?.toLowerCase() === DEVELOPMENT_MODE_ALLOWED_EMAIL.toLowerCase();
  document.getElementById("developmentModeButton")
    ?.classList.toggle("hidden", !canOfferDevelopmentMode);
  verifiedRoleRoute = "";
}

function redirectToRole(route) {
  const expectedHash = `#/${route}`;
  if (window.location.hash !== expectedHash) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${expectedHash}`);
  }
}

function renderRoleDashboard(verifiedRole) {
  const { definition, assignedScope, fullName } = verifiedRole;
  const targetPage = dashboardPageForRole(definition.route);
  const pageDashboardRoute = ROLE_DASHBOARD_PAGES[currentPage];

  if (!IS_ROLE_DASHBOARD_PAGE && targetPage) {
    window.location.replace(targetPage);
    return false;
  }
  if (IS_ROLE_DASHBOARD_PAGE && !targetPage) {
    window.location.replace("index.html");
    return false;
  }

  const isFounder = definition.route === "founder";
  isFounderMonitoring = isFounder
    && FOUNDER_MONITORING_ENABLED
    && !isFounderTestingMode
    && pageDashboardRoute !== "founder";
  isFounderTestingPreview = isFounder
    && isFounderTestingMode
    && pageDashboardRoute !== "founder";
  const isFounderDashboardPreview = isFounderMonitoring || isFounderTestingPreview;
  if (IS_ROLE_DASHBOARD_PAGE && !isFounderDashboardPreview && targetPage !== currentPage) {
    window.location.replace(targetPage);
    return false;
  }

  verifiedRoleRoute = definition.route;
  if (!IS_ROLE_DASHBOARD_PAGE) redirectToRole(definition.route);
  activateScreen("dashboard");

  document.getElementById("welcomeName").textContent = fullName || auth.currentUser?.email || definition.label;
  document.getElementById("roleName").textContent = definition.label;
  document.getElementById("locationName").textContent = assignedScope;
  document.getElementById("accessMessage").textContent = isFounderTestingMode
    ? `FOUNDER TESTING MODE — VIEWING ${pageDashboardRoute.toUpperCase()} DASHBOARD. All test operations are isolated under your Founder UID.`
    : isFounderMonitoring
      ? `FOUNDER MONITORING MODE — VIEWING ${pageDashboardRoute.toUpperCase()} DASHBOARD. Your authenticated identity, UID, and registered role remain Founder. This view is read-only.`
    : `Your authenticated account has an active ${definition.label} record. Dashboard data and management actions remain limited to the Firebase permissions currently configured for this project.`;
  const dashboardLabel =
    isFounderTestingMode
      ? "FOUNDER TESTING MODE"
      : isFounderMonitoring
      ? "FOUNDER MONITORING MODE"
      : definition.route === "overseer-viewer" || definition.route === "national-viewer"
      ? "READ-ONLY ROLE"
      : "ROLE VERIFIED";
  const displayDefinition = isFounderDashboardPreview
    ? ROLE_DEFINITIONS[pageDashboardRoute]
    : definition;
  const dashboardHeaderName = IS_ROLE_DASHBOARD_PAGE
    ? pageDashboardRoute.charAt(0).toUpperCase() + pageDashboardRoute.slice(1)
    : definition.label;
  document.querySelector(".dashboard-header h2").textContent = `${dashboardHeaderName} Dashboard`;
  document.title = isFounderMonitoring
    ? `${dashboardHeaderName} Dashboard — Founder Monitoring`
    : isFounderTestingMode
      ? `${dashboardHeaderName} Dashboard — Founder Testing`
    : `${dashboardHeaderName} Dashboard`;
  renderRoleDashboardDetails(
    displayDefinition,
    isFounderTestingPreview
      ? "Founder testing preview — authenticated role and permissions remain Founder."
      : isFounderMonitoring
      ? `Founder monitoring only — authenticated role and permissions remain Founder.`
      : `Assigned scope: ${assignedScope}`,
    dashboardLabel
  );
  configureDashboardNavigation(displayDefinition.route);
  configureDashboardContent(pageDashboardRoute, assignedScope);

  const monitoringBanner = document.getElementById("founderMonitoringBanner");
  document.getElementById("developmentModeBanner").classList.add("hidden");
  if (isFounderMonitoring && !isFounderTestingMode) {
    monitoringBanner.classList.remove("hidden");
    document.getElementById("founderMonitoringMessage").textContent =
      `FOUNDER MONITORING MODE — VIEWING ${displayDefinition.label.toUpperCase()} DASHBOARD`;
  } else {
    monitoringBanner.classList.add("hidden");
  }
  const testingBanner = document.getElementById("founderTestingBanner");
  const testingControls = document.getElementById("founderTestingControls");
  const testingModeActive = definition.route === "founder" && isFounderTestingMode;
  testingBanner.classList.toggle("hidden", !testingModeActive);
  testingControls.classList.toggle("hidden", !testingModeActive);
  document.getElementById("signOutButton").classList.toggle("hidden", testingModeActive);
  document.getElementById("founderTestingSignOutButton").classList.toggle("hidden", !testingModeActive);
  if (testingModeActive) {
    document.getElementById("founderTestingDashboardName").textContent =
      `FOUNDER TESTING MODE — VIEWING ${pageDashboardRoute.toUpperCase().replace(".HTML", "")} DASHBOARD`;
    document.getElementById("founderControlSelect").value = currentPage;
  }

  const adminSection = document.getElementById("adminManagementSection");
  const nonFounderMessage = document.getElementById("nonFounderAdminMessage");
  const roleSwitcher = document.getElementById("founderRoleSwitcher");
  if (definition.route === "founder" && pageDashboardRoute === "founder") {
    adminSection?.classList.remove("hidden");
    nonFounderMessage?.classList.add("hidden");
    roleSwitcher?.classList.toggle("hidden", isFounderTestingMode);
  } else {
    adminSection?.classList.add("hidden");
    nonFounderMessage?.classList.toggle("hidden", definition.route === "founder");
    roleSwitcher?.classList.add("hidden");
  }
  const founderDashboardSelect = document.getElementById("founderDashboardSelect");
  if (founderDashboardSelect) founderDashboardSelect.value = "founder.html";

  authView.classList.add("hidden");
  verificationView.classList.add("hidden");
  accessDeniedView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  return true;
}

function dashboardPageForRole(route) {
  if (route === "founder") return "founder.html";
  if (["president", "vice-president", "national-viewer"].includes(route)) return "president.html";
  if (["governor", "vice-governor"].includes(route)) return "governor.html";
  if (["chairman", "vice-chairman"].includes(route)) return "chairman.html";
  return "";
}

function configureDashboardContent(pageRoute, assignedScope) {
  if (!IS_ROLE_DASHBOARD_PAGE) return;

  const isNationalDashboard = ["founder", "president"].includes(pageRoute);
  document.getElementById("nationalOverviewSection").classList.toggle("hidden", !isNationalDashboard);
  document.getElementById("systemModulesSection").classList.toggle("hidden", !isNationalDashboard);

  const localNotice = document.getElementById("localDashboardNotice");
  const isLocalDashboard = ["governor", "chairman"].includes(pageRoute);
  localNotice.classList.toggle("hidden", !isLocalDashboard);
  if (isLocalDashboard) {
    const heading = pageRoute === "governor" ? "Governor Area overview" : "Congregation overview";
    document.getElementById("localDashboardHeading").textContent = heading;
    document.getElementById("localDashboardScope").textContent = isFounderTestingPreview
      ? "Founder testing preview only; the Founder does not inherit local roles or permissions."
      : isFounderMonitoring
      ? "Founder monitoring preview only; the Founder does not inherit local roles or permissions."
      : `Verified assignment: ${assignedScope}.`;
    document.getElementById("localDashboardUnavailable").textContent = isFounderTestingPreview
      ? `No ${pageRoute === "governor" ? "Governor Area" : "congregation"} records are connected. Testing does not use another administrator's scope or expose live local data.`
      : isFounderMonitoring
      ? `Records for this ${pageRoute === "governor" ? "Governor Area" : "congregation"} are not connected in this project stage. No local administrator's scope is assumed.`
      : `Records for this ${pageRoute === "governor" ? "Governor Area" : "congregation"} are not connected in this project stage. No other administrator's scope is loaded.`;
  }
}

function configureDashboardNavigation(route) {
  if (!IS_ROLE_DASHBOARD_PAGE) return;

  const screensByRoute = {
    founder: ["dashboard", "national-team", "governor-areas", "congregations", "main-members", "shabbat-attendance", "visitors", "reports", "administration", "overseer"],
    president: ["dashboard", "national-team", "governor-areas", "congregations", "reports"],
    "vice-president": ["dashboard", "national-team", "governor-areas", "congregations", "reports"],
    "national-viewer": ["dashboard", "national-team", "governor-areas", "congregations", "reports"],
    governor: ["dashboard", "congregations", "main-members", "shabbat-attendance", "visitors", "reports"],
    "vice-governor": ["dashboard", "reports"],
    chairman: ["dashboard", "main-members", "shabbat-attendance", "visitors", "reports"],
    "vice-chairman": ["dashboard", "reports"]
  };
  const allowedScreens = screensByRoute[route] || ["dashboard"];
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("hidden", !allowedScreens.includes(button.dataset.screen));
  });
}

function renderRoleDashboardDetails(definition, scope, label = "ROLE PREVIEW") {
  document.getElementById("roleDashboardTitle").textContent = definition.title;
  document.getElementById("roleDashboardScope").textContent = scope;
  document.getElementById("roleDashboardSummary").textContent = definition.summary;
  document.getElementById("roleDashboardResponsibilities").replaceChildren(
    ...definition.responsibilities.map((responsibility) => {
      const item = document.createElement("p");
      item.textContent = responsibility;
      return item;
    })
  );
  document.getElementById("roleDashboardLimit").textContent = definition.limit;
  document.getElementById("roleDashboardLabel").textContent = label;
}

async function loadAdministratorDashboard(user) {
  authView.classList.add("hidden");
  accessDeniedView.classList.add("hidden");
  dashboardView.classList.add("hidden");
  verificationView.classList.remove("hidden");
  document.getElementById("verificationMessage").textContent =
    "Checking the authenticated UID against its Realtime Database administrator record…";

  if (IS_ROLE_DASHBOARD_PAGE && currentPage === "founder.html") {
    if (await enterDevelopmentModeIfRequested(user)) return;
  }

  let emailVerifiedConfirmed = false;
  try {
    await user.reload();
    await user.getIdToken(true);

    if (auth.currentUser?.emailVerified !== true) {
      showAccessDenied("Verify your email address through Firebase Authentication before accessing administrator dashboards.", true);
      return;
    }
    emailVerifiedConfirmed = true;

    const snapshot = await get(ref(database, `administrators/${user.uid}`));
    if (!snapshot.exists()) {
      showAccessDenied("You are signed in, but there is no administrator record for this Firebase Authentication UID. Administrative access has been denied.", true);
      return;
    }

    const verifiedRole = resolveVerifiedRole(snapshot.val());
    if (verifiedRole.error) {
      showAccessDenied(verifiedRole.error, true);
      return;
    }

    existingFounder = {
      ...snapshot.val(),
      uid: user.uid,
      email: snapshot.val()?.email || user.email || ""
    };
    isFounderTestingMode = false;
    if (verifiedRole.definition.route === "founder") {
      try {
        const testingSession = await get(ref(database, `${founderTestingRoot(user.uid)}/session`));
        const session = testingSession.exists() ? testingSession.val() : null;
        isFounderTestingMode = session?.active === true && session?.startedByUid === user.uid;
      } catch (error) {
        console.error("Founder testing mode could not be verified:", error);
        showMessage(
          "Founder testing mode is unavailable. The project owner must review and publish the separate Founder testing rules.",
          "error"
        );
      }
    }
    if (!renderRoleDashboard(verifiedRole)) return;
    if (verifiedRole.definition.route === "founder" && currentPage === "founder.html") {
      await loadAdminDirectory();
      await loadAppointmentDirectories();
    } else if (["overseer", "overseer-viewer"].includes(verifiedRole.definition.route)) {
      await loadAppointmentGroup(APPOINTMENT_GROUPS[0]);
    }
  } catch (error) {
    console.error("Administrator record verification failed:", error);
    showAccessDenied(
      `Firebase Authentication succeeded, but the administrator record could not be verified. Check current Realtime Database read permissions and the database URL. ${friendlyError(error)}`,
      emailVerifiedConfirmed
    );
    showMessage(friendlyError(error), "error");
  }
}


function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function readableRole(admin) {
  const role = String(admin.role || "").toLowerCase();
  const position = admin.position || "Administrator";
  if (role === "founder") return "Founder";
  if (role === "hq_admin") return `Headquarters — ${position}`;
  if (role === "lower_hq_admin") return `Lower Headquarters — ${position}`;
  return "Unrecognized role";
}

async function loadAdminDirectory() {
  const section = document.getElementById("adminManagementSection");
  const message = document.getElementById("adminDirectoryMessage");
  const directory = document.getElementById("adminDirectory");
  if (!section || !message || !directory) return;

  if (isDevelopmentMode) {
    message.textContent =
      "Development preview only. Administrator records are not loaded, and Firebase access is disabled.";
    directory.replaceChildren();
    return;
  }

  message.textContent = isFounderTestingMode
    ? "Loading simulated administrator registrations from your Founder testing path…"
    : "Loading administrator records from Realtime Database…";
  directory.innerHTML = "";

  try {
    const directoryPath = isFounderTestingMode
      ? `${founderTestingRoot()}/data/leadership`
      : "administrators";
    const snapshot = await get(ref(database, directoryPath));
    if (!snapshot.exists()) {
      message.textContent = isFounderTestingMode
        ? "No simulated test registrations have been saved."
        : "No administrator records were found.";
      return;
    }

    const rawRecords = snapshot.val();
    const records = isFounderTestingMode
      ? Object.entries(rawRecords).flatMap(([groupId, groupData]) =>
        Object.entries(groupData?.appointments || {}).map(([positionId, appointment]) => [
          `test-${groupId}-${positionId}`,
          { ...appointment, testOnly: true }
        ])
      )
      : Object.entries(rawRecords);
    const rows = records.map(([uid, admin]) => {
      const active = admin?.active === true;
      return `
        <article class="admin-record">
          <div class="admin-record-main">
            <strong>${escapeHtml(admin?.fullName || "Name not provided")}</strong>
            <span>${escapeHtml(readableRole(admin || {}))}</span>
            <small>${escapeHtml(admin?.email || "Email not provided")}</small>
            ${admin?.testOnly ? "<small>TEST DATA — NO AUTHENTICATION ACCOUNT</small>" : ""}
            ${admin?.locationId ? `<small>Assigned location: ${escapeHtml(admin.locationId)}</small>` : ""}
          </div>
          <div class="admin-record-meta">
            <span class="admin-state ${admin?.testOnly ? "inactive" : active ? "active" : "inactive"}">${admin?.testOnly ? "TEST ONLY" : active ? "ACTIVE" : "INACTIVE"}</span>
            <small>${admin?.testOnly ? "No Firebase UID" : `UID ending: ${escapeHtml(String(uid).slice(-6))}`}</small>
          </div>
        </article>`;
    });

    directory.innerHTML = rows.join("");
    message.textContent = isFounderTestingMode
      ? `${rows.length} simulated test registration${rows.length === 1 ? "" : "s"} found. TEST DATA — NOT REAL ORGANISATION DATA.`
      : `${rows.length} administrator record${rows.length === 1 ? "" : "s"} found. This is a read-only directory.`;
  } catch (error) {
    console.error("Administrator directory could not be loaded:", error);
    message.textContent = "The administrator directory could not be read. Check the current Realtime Database permissions.";
    directory.innerHTML = "";
  }
}

signInForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const button = signInForm.querySelector('button[type="submit"]');
  button.disabled = true;
  showMessage("Connecting to Firebase Authentication…");

  try {
    await signInWithEmailAndPassword(auth, email, password);
    showMessage("Sign-in successful. Checking your administrator record…", "success");
  } catch (error) {
    showMessage(friendlyError(error), "error");
  } finally {
    button.disabled = false;
  }
});


document.getElementById("refreshAdminDirectory")?.addEventListener("click", async () => {
  const button = document.getElementById("refreshAdminDirectory");
  button.disabled = true;
  try {
    await loadAdminDirectory();
  } finally {
    button.disabled = false;
  }
});

document.getElementById("appointmentForm").addEventListener("submit", saveLeadershipAppointment);
document.getElementById("cancelAppointmentButton").addEventListener("click", () => {
  document.getElementById("appointmentForm").reset();
  document.getElementById("appointmentFormPanel").classList.add("hidden");
});
document.getElementById("createNationalOrganisation").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const section = document.getElementById("nationalPositionDirectory");
  const opening = section.classList.contains("hidden");
  section.classList.toggle("hidden", !opening);
  button.setAttribute("aria-expanded", String(opening));
  if (opening) {
    await loadAppointmentGroup(APPOINTMENT_GROUPS[1]);
  }
});

async function signOutCurrentUser() {
  try {
    await signOut(auth);
    clearDevelopmentModeSession();
    if (IS_ROLE_DASHBOARD_PAGE) {
      window.location.replace("index.html");
    } else {
      showMessage("You have signed out.", "success");
    }
  } catch (error) {
    showMessage(friendlyError(error), "error");
  }
}

async function startFounderTesting() {
  if (isDevelopmentMode) {
    showMessage("Founder testing requires a verified Founder administrator record. Development Mode has no database access.", "error");
    return;
  }
  const uid = auth.currentUser?.uid;
  const destination = document.getElementById("founderDashboardSelect")?.value;
  if (verifiedRoleRoute !== "founder" || !uid || !Object.hasOwn(ROLE_DASHBOARD_PAGES, destination)) {
    showMessage("Only the authenticated Founder can start a testing session.", "error");
    return;
  }

  const button = document.getElementById("startFounderTestingButton");
  button.disabled = true;
  showMessage("Verifying Founder testing access with Realtime Database…");
  try {
    await set(ref(database, `${founderTestingRoot(uid)}/session`), {
      active: true,
      targetDashboard: destination,
      startedByUid: uid,
      startedAt: Date.now()
    });
    window.location.assign(destination);
  } catch (error) {
    console.error("Founder testing mode could not be started:", error);
    showMessage(
      error?.code === "PERMISSION_DENIED" || error?.code === "permission-denied"
        ? "Firebase denied Founder testing access. The project owner must review and publish the separate testing-path rules; no live data was changed."
        : `Founder testing mode could not be started. ${friendlyError(error)}`,
      "error"
    );
    button.disabled = false;
  }
}

async function resetFounderTestingData() {
  if (isDevelopmentMode) {
    showMessage("Reset is unavailable in Development Mode. No testing or organisational database was accessed.", "error");
    return;
  }
  if (verifiedRoleRoute !== "founder" || !isFounderTestingMode || !auth.currentUser?.uid) {
    showMessage("Only the authenticated Founder in testing mode can reset Founder test data.", "error");
    return;
  }
  if (!window.confirm("Delete only your Founder testing data? Live organisation data will not be changed.")) {
    return;
  }

  const button = document.getElementById("resetFounderTestingButton");
  button.disabled = true;
  try {
    await remove(ref(database, `${founderTestingRoot()}/data`));
    await loadAdministratorDashboard(auth.currentUser);
    showMessage("Founder testing data was reset. No live organisation data was changed.", "success");
  } catch (error) {
    console.error("Founder test data could not be reset:", error);
    showMessage(
      error?.code === "PERMISSION_DENIED" || error?.code === "permission-denied"
        ? "Firebase denied the test-data reset. Only the separate Founder testing path was targeted; no live data was changed."
        : `Founder test data could not be reset. ${friendlyError(error)}`,
      "error"
    );
  } finally {
    button.disabled = false;
  }
}

document.getElementById("signOutButton").addEventListener("click", signOutCurrentUser);
document.getElementById("founderTestingSignOutButton")?.addEventListener("click", signOutCurrentUser);
document.getElementById("deniedSignOutButton").addEventListener("click", signOutCurrentUser);
document.getElementById("developmentModeButton")?.addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const deniedMessage = document.getElementById("accessDeniedMessage");
  const user = auth.currentUser;
  if (
    !LOCAL_DEVELOPMENT_ACCESS_ENABLED ||
    !user ||
    user.email?.toLowerCase() !== DEVELOPMENT_MODE_ALLOWED_EMAIL.toLowerCase()
  ) {
    deniedMessage.textContent = DEVELOPMENT_MODE_ENABLED
      ? "Development Mode is available only to the configured developer account."
      : "Development Mode is disabled.";
    return;
  }

  button.disabled = true;
  try {
    await user.reload();
    await user.getIdToken(true);
    const currentUser = auth.currentUser;
    if (
      !currentUser ||
      currentUser.email?.toLowerCase() !== DEVELOPMENT_MODE_ALLOWED_EMAIL.toLowerCase()
    ) {
      button.classList.add("hidden");
      deniedMessage.textContent =
        "Firebase could not confirm the configured developer account. Development Mode was not opened.";
      return;
    }
    if (currentUser.emailVerified !== true) {
      deniedMessage.textContent =
        "Verify your email address through Firebase Authentication first. Development Mode does not bypass email verification or grant live administrator access.";
      return;
    }
    sessionStorage.setItem(DEVELOPMENT_MODE_SESSION_KEY, currentUser.uid);
    window.location.assign("founder.html");
  } catch (error) {
    console.error("Could not start the Development Mode preview:", error);
    deniedMessage.textContent =
      `Development Mode could not refresh Firebase Authentication. ${friendlyError(error)}`;
  } finally {
    button.disabled = false;
  }
});
document.getElementById("founderDashboardSelect")?.addEventListener("change", (event) => {
  if (verifiedRoleRoute !== "founder" || !FOUNDER_MONITORING_ENABLED || isFounderTestingMode) {
    event.currentTarget.value = "founder.html";
    return;
  }
  const destination = event.currentTarget.value;
  if (Object.hasOwn(ROLE_DASHBOARD_PAGES, destination)) {
    window.location.assign(destination);
  }
});
document.getElementById("startFounderTestingButton")?.addEventListener("click", startFounderTesting);
document.getElementById("resetFounderTestingButton")?.addEventListener("click", resetFounderTestingData);
document.getElementById("founderControlSelect")?.addEventListener("change", (event) => {
  if (verifiedRoleRoute !== "founder" || !isFounderTestingMode) {
    event.currentTarget.value = currentPage;
    return;
  }
  const destination = event.currentTarget.value;
  if (Object.hasOwn(ROLE_DASHBOARD_PAGES, destination)) {
    window.location.assign(destination);
  }
});
document.getElementById("returnToFounderDashboard")?.addEventListener("click", () => {
  if (verifiedRoleRoute === "founder") window.location.assign("founder.html");
});

function activateScreen(screenName) {
  if (isFounderMonitoring && ["administration", "overseer"].includes(screenName)) {
    showMessage("Founder administration actions are unavailable in monitoring mode.", "error");
    return;
  }
  if (IS_ROLE_DASHBOARD_PAGE && !document.querySelector(`.nav-button[data-screen="${screenName}"]:not(.hidden)`)) {
    showMessage("This section is not available in the current dashboard.", "error");
    return;
  }
  if (
    screenName === "overseer" &&
    !isDevelopmentMode &&
    !["founder", "overseer", "overseer-viewer"].includes(verifiedRoleRoute)
  ) {
    showMessage("The Overseer Area is not available for this administrator role.", "error");
    return;
  }

  const activeScreen = document.getElementById(`screen-${screenName}`);
  if (!activeScreen) return;

  document.querySelectorAll(".dashboard-screen").forEach((screen) => {
    screen.classList.toggle("hidden", screen !== activeScreen);
  });
  document.querySelectorAll(".nav-button").forEach((button) => {
    const isActive = button.dataset.screen === screenName;
    button.classList.toggle("active", isActive);
    if (isActive) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });
}

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => activateScreen(button.dataset.screen));
});

document.querySelectorAll("[data-detail-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    const detail = document.getElementById(button.dataset.detailToggle);
    if (!detail) return;

    const expanded = button.getAttribute("aria-expanded") === "true";
    detail.classList.toggle("hidden", expanded);
    button.setAttribute("aria-expanded", String(!expanded));
    if (!expanded) detail.focus();
  });
});

document.querySelectorAll("[data-scroll-target]").forEach((button) => {
  button.addEventListener("click", () => {
    const target = document.getElementById(button.dataset.scrollTarget);
    if (!target) return;

    target.scrollIntoView({ behavior: "smooth", block: "start" });
    target.querySelector("h3")?.focus();
  });
});

window.addEventListener("hashchange", () => {
  if (!IS_ROLE_DASHBOARD_PAGE && verifiedRoleRoute && window.location.hash !== `#/${verifiedRoleRoute}`) {
    redirectToRole(verifiedRoleRoute);
  }
});

onAuthStateChanged(auth, async (user) => {
  if (LOCAL_DEVELOPMENT_ACCESS_ENABLED && DEVELOPMENT_MODE_AUTO_LAUNCH) {
    verifiedRoleRoute = "";
    isDevelopmentMode = true;
    clearDevelopmentModeSession();
    if (currentPage !== "founder.html") {
      window.location.replace("founder.html");
      return;
    }
    renderDevelopmentDashboard(user);
    return;
  }

  if (!user) {
    verifiedRoleRoute = "";
    isFounderTestingMode = false;
    isDevelopmentMode = false;
    clearDevelopmentModeSession();
    authView.classList.remove("hidden");
    verificationView.classList.add("hidden");
    accessDeniedView.classList.add("hidden");
    dashboardView.classList.add("hidden");
    activateScreen("dashboard");
    if (IS_ROLE_DASHBOARD_PAGE) window.location.replace("index.html");
    return;
  }
  isDevelopmentMode = false;
  activateScreen("dashboard");
  await loadAdministratorDashboard(user);
});
}