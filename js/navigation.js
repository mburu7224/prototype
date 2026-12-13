const byId = (id) => document.getElementById(id);

const SCREEN_ACCESS = {
  founder: ["dashboard", "national-team", "governor-areas", "congregations", "main-members", "shabbat-attendance", "visitors", "reports", "administration", "overseer"],
  president: ["dashboard", "governor-areas", "congregations", "main-members", "reports", "overseer", "notifications", "president-settings"],
  governor: ["dashboard", "governor-module"],
  chairman: ["dashboard", "main-members", "register-member", "shabbat-attendance", "visitors", "reports", "leadership-team", "settings"],
  overseer: ["overseer"]
};

const GOVERNOR_VIEW_LABELS = {
  "report-area": "Area Reports",
  "report-village": "Village Performance Report",
  "report-membership": "Membership Reports",
  "report-attendance": "Shabbat Attendance Report",
  "report-guests": "Guest Report",
  "leadership-all": "Village Leadership",
  "leadership-appoint": "Village Leadership Appointment",
  "leadership-vacancies": "Leadership Vacancy",
  "leadership-directory": "Leadership Directory",
  "villages-all": "All Villages",
  "villages-approved": "Approved Villages",
  "village-propose": "Proposed New Village",
  "village-directory": "Village Directory",
  "membership-all": "All Members in My Area",
  "membership-village": "Members by Village",
  "membership-changes": "Membership Changes",
  "intelligence-villages": "Village Performance",
  "intelligence-attendance": "Shabbat Attendance",
  "intelligence-growth": "Membership Growth",
  "intelligence-monitoring": "Area Monitoring",
  notifications: "Area Notifications",
  settings: "Governor Settings"
};

function showScreen(screenName, route) {
  const allowed = SCREEN_ACCESS[route] || [];
  if (!allowed.includes(screenName)) return;
  const screen = byId(`screen-${screenName}`);
  if (!screen) return;
  document.querySelectorAll(".dashboard-screen").forEach((item) => item.classList.toggle("hidden", item !== screen));
  const activeGovernorLink = route === "governor"
    ? document.querySelector(".governor-nav-link.active")
    : null;
  document.querySelectorAll(".nav-button[data-screen]").forEach((button) => {
    const active = route === "governor" && button.classList.contains("governor-nav-link")
      ? button === activeGovernorLink
      : button.dataset.screen === screenName;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (route === "chairman") {
    byId("chairmanDashboardHome")?.classList.toggle("hidden", screenName !== "dashboard");
  }
  if (route === "governor") {
    byId("governorDashboardHome")?.classList.toggle("hidden", screenName !== "dashboard");
    const view = activeGovernorLink?.dataset.governorView;
    if (view) {
      const label = GOVERNOR_VIEW_LABELS[view] || "Governor Workspace";
      if (screenName === "governor-module") {
        const title = byId("governorModuleTitle");
        if (title) title.textContent = label;
        const description = byId("governorModuleDescription");
        if (description) description.textContent = "Local development view only. No assigned Governor Area or village records are verified or loaded.";
        const scope = byId("governorModuleScopeLabel");
        if (scope) scope.textContent = "LOCAL — UNASSIGNED";
        const panel = byId("governorModuleContent");
        if (panel) panel.dataset.view = view || "";
      }
      document.dispatchEvent(new CustomEvent("governor-view-changed", { detail: { view: view || "", label } }));
    }
  }
  if (screenName === "overseer") {
    const overview = byId("screen-overseer");
    overview?.scrollIntoView({ block: "start" });
  }
  byId("dashboardSidebarToggle") && (byId("dashboardSidebarToggle").checked = false);
}

function configureNavigation(route) {
  const allowed = SCREEN_ACCESS[route] || [];
  byId("governorNavigation")?.classList.toggle("hidden", route !== "governor");
  document.querySelectorAll(".nav-group").forEach((group) => {
    const buttons = [...group.querySelectorAll(".nav-button[data-screen]")];
    for (const button of buttons) {
      const screen = button.dataset.screen;
      const show = route !== "governor" && allowed.includes(screen);
      button.classList.toggle("hidden", !show);
    }
    const visible = buttons.some((button) => !button.classList.contains("hidden"));
    group.classList.toggle("hidden", route === "governor" || !visible);
  });
  document.querySelectorAll(".governor-nav-link").forEach((button) => {
    button.classList.toggle("hidden", route !== "governor");
  });
  document.querySelectorAll(".governor-nav-group").forEach((group) => {
    const trigger = group.querySelector(".governor-nav-trigger");
    const submenu = trigger ? byId(trigger.getAttribute("aria-controls")) : null;
    if (!trigger || !submenu) return;
    trigger.addEventListener("click", () => {
      const expanded = trigger.getAttribute("aria-expanded") === "true";
      trigger.setAttribute("aria-expanded", String(!expanded));
      submenu.classList.toggle("hidden", expanded);
    });
  });
  document.querySelectorAll(".nav-button[data-screen]").forEach((button) => {
    if (button.dataset.navigationReady) return;
    button.dataset.navigationReady = "true";
    button.addEventListener("click", () => {
      const target = button.dataset.screen;
      if (route === "governor" && button.classList.contains("governor-nav-link")) {
        document.querySelectorAll(".governor-nav-link").forEach((item) => item.classList.toggle("active", item === button));
      }
      showScreen(target, route);
    });
  });
  document.querySelectorAll("[data-governor-open]").forEach((button) => {
    if (button.dataset.governorActionReady) return;
    button.dataset.governorActionReady = "true";
    button.addEventListener("click", () => {
      const view = button.dataset.governorOpen;
      const navButton = document.querySelector(`.governor-nav-link[data-governor-view="${view}"]`);
      navButton?.click();
      if (!navButton) showScreen("governor-module", "governor");
    });
  });
  document.querySelectorAll(".chairman-function-card[data-screen], .chairman-view-all[data-screen]").forEach((button) => {
    if (button.dataset.navigationReady) return;
    button.dataset.navigationReady = "true";
    button.addEventListener("click", () => showScreen(button.dataset.screen, route));
  });
  document.querySelectorAll("[data-scroll-target]").forEach((button) => {
    if (button.dataset.scrollReady) return;
    button.dataset.scrollReady = "true";
    button.addEventListener("click", () => byId(button.dataset.scrollTarget)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  });
  document.querySelectorAll(".dashboard-switcher-menu a").forEach((link) => {
    link.addEventListener("click", () => {
      byId("dashboardSwitcherMenu")?.classList.add("hidden");
      byId("dashboardSwitcherButton")?.setAttribute("aria-expanded", "false");
    });
  });
}

function showLocalRole(route) {
  byId("governorSelectionContainer")?.classList.toggle("hidden", route !== "governor");
  const titles = {
    founder: "Founder Dashboard",
    president: "President Dashboard",
    governor: "Governor Dashboard",
    chairman: "Chairman Dashboard",
    overseer: "Overseer Area"
  };
  const title = titles[route] || "Dashboard";
  text(byId("roleName"), `LOCAL DEVELOPMENT — ${title.toUpperCase()}`);
  text(byId("locationName"), "No role, identity, or geographical assignment is verified.");
  text(byId("roleDashboardTitle"), title);
  text(byId("roleDashboardScope"), "Local development mode · no assigned scope verified");
  text(byId("roleDashboardSummary"), "This page is available for local interface development only. No Firebase authentication identity or administrator role has been verified.");
  text(byId("roleDashboardLabel"), "LOCAL DEVELOPMENT");
  text(byId("roleDashboardLimit"), "Production authentication and role checks remain enabled outside localhost.");
  text(byId("accessMessage"), "Development access is limited to this local browser. Do not enter real personal data.");
  const welcome = byId("chairmanWelcomeHeading");
  if (welcome) welcome.textContent = "Chairman Dashboard — Local Development";
  text(byId("chairmanWelcomeScope"), "Local browser records only · no congregation assignment verified");
  text(byId("chairmanWelcomeContext"), "Develop the existing Chairman workspace with browser-local records. No role is being impersonated.");
  text(byId("chairmanReportsScope"), "Local browser records only. Congregation assignments are not verified.");
  text(byId("chairmanConnectionStatus"), "Local browser storage · not connected to Firebase");
  const footer = document.querySelector(".footer-note");
  if (footer) footer.textContent = "Local development preview only · no administrator is authenticated";
  const scopeBadge = document.querySelector(".chairman-functions .live-label");
  if (scopeBadge) scopeBadge.textContent = "LOCAL DEVELOPMENT";
  text(byId("governorAreaContext"), "No verified Governor Area is assigned in local development.");
  text(byId("governorScopeNotice"), "No area-scoped village records are available. Local development access does not grant village approval or appointment permissions.");
  text(byId("adminDirectoryMessage"), "Administrator records are not loaded in local development.");
  text(byId("adminOversightAppointmentsMessage"), "No verified Founder session is available; saved appointments were not loaded.");
  text(byId("nationalAppointmentsMessage"), "No verified Founder session is available; national appointments were not loaded.");
  text(byId("overseerAppointmentsMessage"), "No verified Overseer identity is available in local development; appointments were not loaded.");
  const oversightDirectory = byId("overseerAppointmentDirectory");
  if (oversightDirectory) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Local development does not load or verify Overseer appointments.";
    oversightDirectory.replaceChildren(empty);
  }
  byId("roleDashboardCard")?.classList.toggle("hidden", route === "chairman" || route === "governor" || route === "overseer");
  ["nationalOverviewSection", "systemModulesSection", "localDashboardNotice"].forEach((id) => {
    byId(id)?.classList.toggle("hidden", ["chairman", "governor", "overseer"].includes(route));
  });
  byId("sharedLocalRecordsSummary")?.classList.add("hidden");
  document.querySelector(".dashboard-footnote")?.classList.toggle("hidden", ["chairman", "governor", "overseer"].includes(route));
  byId("chairmanHeaderActions")?.classList.remove("hidden");
  text(byId("chairmanHeaderName"), "Local Development");
  text(byId("chairmanProfilePopoverName"), "Local Development");
  text(byId("chairmanProfilePopoverPosition"), "No authenticated role");
  text(byId("chairmanProfilePopoverEmail"), "Local browser only");
  byId("chairmanProfilePopoverName")?.classList.remove("hidden");
  byId("chairmanProfilePopoverPosition")?.classList.remove("hidden");
  byId("chairmanProfilePopoverEmail")?.classList.remove("hidden");
  byId("profileLoginAction")?.classList.add("hidden");
  byId("chairmanProfileSignOutButton")?.classList.add("hidden");
  byId("founderRoleSwitcher")?.classList.add("hidden");
  byId("localDevelopmentBanner")?.classList.remove("hidden");
  byId("dashboardView")?.classList.remove("hidden");
  ["authView", "verificationView", "accessDeniedView"].forEach((id) => byId(id)?.classList.add("hidden"));
  configureNavigation(route);
  const initialScreen = route === "overseer" ? "overseer" :
    window.location.hash === "#/overseer" && route === "founder" ? "overseer" : "dashboard";
  showScreen(initialScreen, route);
  const active = document.querySelector(`.nav-button[data-screen="${initialScreen}"]`);
  active?.classList.add("active");
  window.addEventListener("hashchange", () => {
    if (route !== "founder") return;
    showScreen(window.location.hash === "#/overseer" ? "overseer" : "dashboard", route);
  });
}

function configureHeaderInteractions() {
  const switchButton = byId("dashboardSwitcherButton");
  const menu = byId("dashboardSwitcherMenu");
  switchButton?.addEventListener("click", () => {
    const expanded = switchButton.getAttribute("aria-expanded") === "true";
    switchButton.setAttribute("aria-expanded", String(!expanded));
    menu?.classList.toggle("hidden", expanded);
  });
  document.addEventListener("click", (event) => {
    if (!menu || !switchButton || menu.contains(event.target) || switchButton.contains(event.target)) return;
    menu.classList.add("hidden");
    switchButton.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    menu?.classList.add("hidden");
    switchButton?.setAttribute("aria-expanded", "false");
    byId("dashboardIdentityPopover")?.classList.add("hidden");
    byId("chairmanProfilePopover")?.classList.add("hidden");
    switchButton?.focus();
  });
  byId("dashboardIdentityButton")?.addEventListener("click", () => {
    const popover = byId("dashboardIdentityPopover");
    popover?.classList.toggle("hidden");
    byId("dashboardIdentityButton")?.setAttribute("aria-expanded", String(!popover?.classList.contains("hidden")));
  });
  byId("chairmanProfileButton")?.addEventListener("click", () => {
    const popover = byId("chairmanProfilePopover");
    popover?.classList.toggle("hidden");
    byId("chairmanProfileButton")?.setAttribute("aria-expanded", String(!popover?.classList.contains("hidden")));
  });
}

function text(element, value) {
  if (element) element.textContent = value === null || value === undefined ? "—" : String(value);
}

export function initializeNavigation(route) {
  configureHeaderInteractions();
  showLocalRole(route);
}

export function openScreen(screenName, route) {
  showScreen(screenName, route);
}
