import {
  DEVELOPMENT_MODE_AUTO_LAUNCH,
  DEVELOPMENT_MODE_AUTO_LAUNCH_PAGE,
  DEVELOPMENT_MODE_ENABLED
} from "../monitoring-config.js";

const ROLE_PAGES = new Set(["founder.html", "president.html", "governor.html", "chairman.html"]);
const ROUTES = {
  "founder.html": "founder",
  "president.html": "president",
  "governor.html": "governor",
  "chairman.html": "chairman"
};

function isLoopbackHost() {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
}

function routeFromLocation() {
  const page = window.location.pathname.split("/").pop().toLowerCase();
  if (ROUTES[page]) return ROUTES[page];
  if (window.location.hash === "#/overseer") return "overseer";
  return "";
}

async function mountSharedDashboard() {
  const mount = document.getElementById("dashboardMount");
  if (!mount) throw new Error("The dashboard mount element is missing.");
  const response = await fetch(new URL("./index.html", window.location.href), { cache: "no-store" });
  if (!response.ok) throw new Error(`The shared dashboard could not be loaded (HTTP ${response.status}).`);
  const template = new DOMParser().parseFromString(await response.text(), "text/html");
  const shell = template.querySelector(".page-shell");
  if (!shell) throw new Error("The shared dashboard template does not contain its application shell.");
  mount.replaceWith(document.importNode(shell, true));
}

function showStartupError(error) {
  console.error("The application could not start:", error);
  const message = document.getElementById("message");
  if (message) {
    message.textContent = `The application could not start. ${error.message || "Review the browser console for details."}`;
    message.className = "message error";
  }
  const notice = document.getElementById("accessMessage");
  if (notice) {
    notice.textContent = `Dashboard initialization failed: ${error.message || "Unknown error"}`;
    notice.classList.add("error");
  }
}

async function initializeLocalDashboard(route) {
  if (ROLE_PAGES.has(window.location.pathname.split("/").pop().toLowerCase())) {
    await mountSharedDashboard();
  }
  const { initializeNavigation } = await import("./navigation.js?v=20261213-president-r2");
  initializeNavigation(route);
  if (route === "chairman") {
    const { initializeChairmanDashboard } = await import("./chairman.js");
    initializeChairmanDashboard();
  }
  if (route === "governor") {
    const { initializeGovernorDashboard } = await import("./governor.js?v=20261213-directory-r1");
    initializeGovernorDashboard();
  }
  if (route === "president") {
    const { initializePresidentDashboard } = await import("./president.js?v=20261213-president-r2");
    initializePresidentDashboard();
  }
}

async function initializeApplication() {
  const localDevelopment = DEVELOPMENT_MODE_ENABLED && DEVELOPMENT_MODE_AUTO_LAUNCH && isLoopbackHost();
  const route = routeFromLocation();

  if (localDevelopment && route) {
    await initializeLocalDashboard(route);
    return;
  }

  const page = window.location.pathname.split("/").pop().toLowerCase();
  if (localDevelopment && !route && (page === "" || page === "index.html") && DEVELOPMENT_MODE_AUTO_LAUNCH) {
    const configuredPage = DEVELOPMENT_MODE_AUTO_LAUNCH_PAGE.toLowerCase();
    const destination = ROLE_PAGES.has(configuredPage) ? configuredPage : "chairman.html";
    window.location.replace(new URL(destination, window.location.href).href);
    return;
  }

  const { initializeAuthentication } = await import("./authentication.js");
  await initializeAuthentication();
}

initializeApplication().catch(showStartupError);
