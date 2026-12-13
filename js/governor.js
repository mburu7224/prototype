import { GOVERNOR_AREAS, getGovernorArea } from "./data/governors.js";
import { renderGovernorModule, renderGovernorOverview } from "./governor-views.js?v=20261213-directory-r1";

const TESTING_SELECTION_KEY = "churchSystemGovernorPrototypeSelection.v1";
const byId = (id) => document.getElementById(id);
let selectedAreaId = "";
let selectedView = "area-overview";

function readSelectionId() {
  try {
    const savedId = window.localStorage.getItem(TESTING_SELECTION_KEY);
    return getGovernorArea(savedId)?.governorAreaId || GOVERNOR_AREAS[0].governorAreaId;
  } catch (error) {
    console.error("Governor prototype selection could not be loaded:", error);
    return GOVERNOR_AREAS[0].governorAreaId;
  }
}

function saveSelectionId(governorAreaId) {
  try {
    window.localStorage.setItem(TESTING_SELECTION_KEY, governorAreaId);
    return true;
  } catch (error) {
    console.error("Governor prototype selection could not be saved:", error);
    return false;
  }
}

export function initializeGovernorDashboard() {
  const container = byId("governorSelectionContainer");
  const button = byId("governorSelectionButton");
  const menu = byId("governorSelectionMenu");
  if (!container || !button || !menu) return;

  if (container.dataset.governorDashboardReady === "true") return;
  container.dataset.governorDashboardReady = "true";
  container.classList.remove("hidden");
  menu.replaceChildren();

  const renderContext = (governorAreaId) => {
    const area = getGovernorArea(governorAreaId);
    if (!area) return;
    selectedAreaId = area.governorAreaId;
    const saved = saveSelectionId(area.governorAreaId);
    button.innerHTML = 'Select Governor <span aria-hidden="true">▾</span>';
    button.setAttribute("aria-label", `Select Governor. Currently viewing ${area.name}`);
    button.setAttribute("aria-expanded", "false");
    for (const option of menu.querySelectorAll(".governor-selection-option")) {
      if (option.dataset.governorAreaId === area.governorAreaId) {
        option.setAttribute("aria-current", "true");
      } else {
        option.removeAttribute("aria-current");
      }
    }
    renderGovernorOverview(area);
    if (selectedView !== "area-overview") renderGovernorModule(area, selectedView);
    if (!saved) {
      const notice = byId("governorScopeNotice");
      if (notice) notice.textContent += " The selected Governor could not be saved in browser storage.";
    }
    document.dispatchEvent(new CustomEvent("governor-area-changed", {
      detail: { governorAreaId: area.governorAreaId, congregationIds: area.congregations.map((item) => item.congregationId) }
    }));
  };

  for (const area of GOVERNOR_AREAS) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "governor-selection-option";
    item.role = "menuitem";
    item.textContent = area.name;
    item.dataset.governorAreaId = area.governorAreaId;
    item.addEventListener("click", () => {
      renderContext(area.governorAreaId);
      menu.classList.add("hidden");
      button.setAttribute("aria-expanded", "false");
    });
    menu.append(item);
  }

  selectedAreaId = readSelectionId();
  button.addEventListener("click", () => {
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    menu.classList.toggle("hidden", expanded);
  });
  document.addEventListener("click", (event) => {
    if (menu.contains(event.target) || button.contains(event.target) || container.contains(event.target)) return;
    menu.classList.add("hidden");
    button.setAttribute("aria-expanded", "false");
  });

  document.addEventListener("governor-view-changed", (event) => {
    selectedView = event.detail?.view || "area-overview";
    const area = getGovernorArea(selectedAreaId);
    if (!area) return;
    if (selectedView === "area-overview") renderGovernorOverview(area);
    else renderGovernorModule(area, selectedView);
  });
  window.addEventListener("storage", (event) => {
    if ([null, "churchSystemLocalTestMembers.v1", "churchSystemLocalTestAttendance.v1",
      "churchSystemLocalTestCongregations.v1", "churchSystemGovernorLocalProposals.v1",
      "churchSystemLocalTestChairmanRegistrations.v1", "churchSystemLocalTestLeadershipAppointments.v1",
      "churchSystemLocalTestAccountPreparations.v1"].includes(event.key)) {
      const area = getGovernorArea(selectedAreaId);
      if (!area) return;
      renderGovernorOverview(area);
      if (selectedView !== "area-overview") renderGovernorModule(area, selectedView);
    }
  });
  renderContext(selectedAreaId);
}
